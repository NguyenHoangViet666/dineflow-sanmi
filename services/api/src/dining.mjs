import { createHash } from 'node:crypto';
import { audit, selectSessions, sessionView } from './operations.mjs';
import { invalid, conflict, missing, forbidden, reasonFor, stations, version } from './catalog.mjs';

const hash = payload => createHash('sha256').update(JSON.stringify(payload)).digest('hex');
const final = item => ['canceled','served'].includes(item.state);
const replayConflict = () => conflict('Mã yêu cầu đã dùng cho nội dung khác.');

function checkKey(key) {
  if (typeof key !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(key)) throw invalid('Thiếu hoặc sai mã yêu cầu.');
}

const itemQuery = `SELECT i.id, i.menu_item_id AS menuItemId, i.name, i.price_vnd AS priceVnd, i.note,
  i.ticket_id AS ticketId, t.station_code AS stationCode, i.state, i.version, i.issue_reason AS issueReason,
  t.batch_id AS batchId, b.session_id AS sessionId, b.created_at_ms AS created, s.table_code AS tableCode,
  c.id AS requestId, c.reason, e.name AS requestedBy
  FROM order_items i
  JOIN kitchen_tickets t ON t.id=i.ticket_id JOIN order_batches b ON b.id=t.batch_id
  JOIN dining_sessions s ON s.id=b.session_id
  LEFT JOIN cancellation_requests c ON c.pending_item=i.id LEFT JOIN employees e ON e.id=c.requested_by`;

function itemView({ requestId, reason, requestedBy, batchId, sessionId, created, tableCode, ...item }) {
  return { ...item, cancellation: requestId ? { id: requestId, reason, requestedBy } : null };
}

function group(rows, kitchen = false) {
  const groups = new Map();
  for (const row of rows) {
    const { sessionId, tableCode, batchId, ticketId, created } = row;
    const id = kitchen ? ticketId : batchId;
    if (!groups.has(id)) groups.set(id, {
      id, ...(kitchen ? { sessionId, tableCode, batchId } : {}),
      createdAt: new Date(created).toISOString(), items: [],
    });
    groups.get(id).items.push(itemView(row));
  }
  return [...groups.values()];
}

async function session(tx, id, actor) {
  const row = await tx.get(selectSessions + ' WHERE s.id=? AND s.released_at_ms IS NULL', [id]);
  if (!row || (actor.role === 'waiter' && row.waiter_id !== actor.id)) throw missing();
  return sessionView(row);
}

async function detail(tx, current) {
  const rows = await tx.all(itemQuery + ' WHERE b.session_id=? ORDER BY b.id,i.id', [current.id]);
  const bill = await tx.get(`SELECT id,total_vnd AS totalVnd,status,version FROM bills
    WHERE session_id=? AND status<>'void'`, [current.id]);
  return { ...current, batches: group(rows), bill: bill ?? null };
}

async function stage(tx, id, status) {
  await tx.run(`INSERT INTO service_state (session_id,stage,version) VALUES (?,?,2)
    ON DUPLICATE KEY UPDATE stage=?,version=version+1`, [id, status, status]);
}

async function ticket(tx, batchId, stationCode) {
  const { insertId } = await tx.run(`INSERT INTO kitchen_tickets (batch_id,station_code)
    VALUES (?,?) ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id)`, [batchId, stationCode]);
  return insertId;
}

async function batch(tx, id) {
  return group(await tx.all(itemQuery + ' WHERE b.id=? ORDER BY i.id', [id]))[0];
}

async function submit({ tx, actor, current, data, key, record, now }) {
  checkKey(key);
  if (!Array.isArray(data.items) || !data.items.length || data.items.length > 60) throw invalid('Chọn từ 1 đến 60 suất.');
  const items = data.items.map(value => {
    const { menuItemId, expectedPriceVnd, expectedProductVersion, note = '' } = value ?? {};
    if (typeof menuItemId !== 'string' || !Number.isSafeInteger(expectedPriceVnd) ||
        typeof note !== 'string' || note.length > 240) throw invalid('Kiểm tra món, giá và ghi chú tối đa 240 ký tự.');
    // Clients before week 5 did not send a product version. Preserve their replay hashes.
    if (expectedProductVersion !== undefined &&
        (!Number.isSafeInteger(expectedProductVersion) || expectedProductVersion < 1)) throw invalid('Sai phiên bản món.');
    return { menuItemId, expectedPriceVnd, note: note.trim(), expectedProductVersion };
  });
  const digest = hash({ items, version: data.expectedSessionVersion });
  const prior = await tx.get('SELECT * FROM order_batches WHERE session_id=? AND request_key=?', [current.id, key]);
  if (prior) {
    if (prior.waiter_id !== actor.id || prior.request_hash !== digest) throw replayConflict();
    return [200, { batch: await batch(tx, prior.id) }];
  }
  if (current.status !== 'open') throw conflict('Phiên đã khóa gọi món.');
  version(current.version, data.expectedSessionVersion);
  const { insertId: id } = await tx.run(`INSERT INTO order_batches
    (session_id,waiter_id,request_key,request_hash,created_at_ms) VALUES (?,?,?,?,?)`,
  [current.id, actor.id, key, digest, now]);
  const targets = new Map();
  for (const item of items) {
    const dish = await tx.get(`SELECT m.*, k.accepting FROM menu_items m
      JOIN kitchen_stations k ON k.code=m.station_code WHERE m.id=? FOR SHARE`, [item.menuItemId]);
    if (!dish || dish.availability !== 'available') throw conflict('Món đã hết hoặc không còn trên thực đơn.');
    if (!dish.accepting) throw conflict('Trạm đã ngừng nhận món ' + dish.name + '.');
    if (dish.price !== item.expectedPriceVnd) throw conflict('Giá món ' + dish.name + ' đã thay đổi.');
    if (item.expectedProductVersion !== undefined && item.expectedProductVersion !== dish.version) {
      throw conflict('Thông tin món hoặc trạm của ' + dish.name + ' đã thay đổi. Hãy xem lại.');
    }
    if (!targets.has(dish.station_code)) targets.set(dish.station_code, await ticket(tx, id, dish.station_code));
    await tx.run('INSERT INTO order_items (ticket_id,menu_item_id,name,price_vnd,note) VALUES (?,?,?,?,?)',
      [targets.get(dish.station_code), dish.id, dish.name, dish.price, item.note]);
  }
  await stage(tx, current.id, 'open');
  await record('submit-order', current.id, { batchId: id, tickets: [...targets.values()] });
  return [201, { batch: await batch(tx, id) }];
}

async function updateItem({ tx, actor, data, record }, { id, action, sessionId, stationCode }) {
  const request = action === 'decide'
    ? await tx.get('SELECT * FROM cancellation_requests WHERE id=?', [id]) : null;
  if (action === 'decide' && !request) throw missing();
  const row = await tx.get(itemQuery + ' WHERE i.id=?', [request?.item_id ?? id]);
  if (!row || (sessionId && sessionId !== row.sessionId)) throw missing();
  if (actor.role === 'kitchen') {
    if (!(await stations(tx, actor.id)).some(s => s.code === stationCode)) throw forbidden();
    if (row.stationCode !== stationCode) throw missing();
  }
  if (request && (request.decision || request.item_version !== row.version)) throw conflict('Yêu cầu đã hết hiệu lực.');
  const current = await session(tx, row.sessionId, actor);
  version(row.version, request ? data.expectedItemVersion : data.expectedVersion);
  if (current.status === 'cleaning' || final(row)) throw conflict('Suất đã kết thúc.');
  if (row.requestId && !request) throw conflict('Suất đang chờ duyệt hủy.');
  let { state, issueReason, ticketId } = row;
  let status = 200;
  const changes = { itemId: row.id, from: state, station: row.stationCode };
  switch (action) {
    case 'kitchen': {
      if (!((state === 'pending' && data.state === 'preparing') ||
        (state === 'preparing' && data.state === 'ready') ||
        (['pending','preparing','ready'].includes(state) && data.state === 'issue'))) {
        throw conflict('Không thể chuyển trạng thái chế biến.');
      }
      state = data.state;
      if (state === 'issue') issueReason = changes.reason = reasonFor(data.reason);
      break;
    }
    case 'serve':
      if (state !== 'ready') throw conflict('Suất chưa sẵn sàng phục vụ.');
      state = 'served';
      break;
    case 'transfer': {
      if (state !== 'pending') throw conflict('Chỉ chuyển được suất chưa chế biến.');
      const target = (await stations(tx)).find(s => s.code === data.stationCode);
      if (!target?.accepting || target.code === row.stationCode) throw conflict('Chọn trạm khác đang nhận món.');
      changes.reason = reasonFor(data.reason);
      changes.toStation = target.code;
      changes.oldTicketId = ticketId;
      ticketId = await ticket(tx, row.batchId, target.code);
      break;
    }
    case 'cancel':
      changes.reason = reasonFor(data.reason);
      if (state === 'pending') state = 'canceled';
      else {
        const result = await tx.run(`INSERT INTO cancellation_requests
          (item_id,requested_by,reason,item_version) VALUES (?,?,?,?)`, [row.id, actor.id, changes.reason, row.version + 1]);
        changes.requestId = result.insertId;
        status = 201;
      }
      break;
    case 'decide':
      if (request.requested_by === actor.id) throw forbidden();
      if (!['approve','reject'].includes(data.decision)) throw invalid('Chọn duyệt hoặc từ chối.');
      changes.reason = reasonFor(data.reason);
      changes.requestId = request.id;
      changes.decision = data.decision;
      await tx.run('UPDATE cancellation_requests SET decision=?,decided_by=?,decision_reason=? WHERE id=?',
        [data.decision, actor.id, changes.reason, request.id]);
      if (data.decision === 'approve') state = 'canceled';
      break;
    default: throw missing();
  }
  await tx.run('UPDATE order_items SET state=?,issue_reason=?,ticket_id=?,version=version+1 WHERE id=?',
    [state, issueReason, ticketId, row.id]);
  await record(action, current.id, { ...changes, state, ticketId });
  if (current.status === 'billing' && ['served','canceled'].includes(state)) await prepareBill(tx, current.id);
  return [status, { item: itemView(await tx.get(itemQuery + ' WHERE i.id=?', [row.id])) }];
}

// Only create an amount due when all portions are resolved. A void bill can be
// recomputed under the same ID. Its previous version cannot be used to pay.
async function prepareBill(tx, id) {
  const rows = await tx.all(itemQuery + ' WHERE b.session_id=?', [id]);
  if (!rows.every(final)) return;
  const served = rows.filter(row => row.state === 'served');
  if (!served.length) return;
  const total = served.reduce((sum, item) => sum + item.priceVnd, 0);
  const existing = await tx.get('SELECT id,status FROM bills WHERE session_id=?', [id]);
  let billId = existing?.id;
  if (!existing) {
    billId = (await tx.run("INSERT INTO bills (session_id,total_vnd,status) VALUES (?,?,'pending')", [id, total])).insertId;
  } else {
    if (existing.status !== 'void') throw conflict('Hóa đơn đã được lập.');
    await tx.run("UPDATE bills SET status='pending',total_vnd=?,version=version+1 WHERE id=?", [total, billId]);
    await tx.run('DELETE FROM bill_lines WHERE bill_id=?', [billId]);
  }
  for (const item of served) await tx.run('INSERT INTO bill_lines (bill_id,item_id) VALUES (?,?)', [billId, item.id]);
}

async function changeSession({ tx, current, data, record, now, actor }, action) {
  const { id, status } = current;
  if (action === 'billing' && status === 'billing') {
    return [200, { session: await detail(tx, current) }];
  }
  version(current.version, data.expectedVersion);
  const details = {};
  if (action === 'billing' && status === 'open') {
    await stage(tx, id, 'billing');
    await prepareBill(tx, id);
  } else if (action === 'reopen' && status === 'billing') {
    details.reason = reasonFor(data.reason);
    await tx.run("UPDATE bills SET status='void',version=version+1 WHERE session_id=? AND status='pending'", [id]);
    await stage(tx, id, 'open');
  } else if (action === 'no-charge' && status !== 'cleaning') {
    details.reason = reasonFor(data.reason);
    const unpaid = await tx.get(itemQuery + " WHERE b.session_id=? AND i.state<>'canceled' LIMIT 1", [id]);
    if (unpaid) throw conflict('Phiên còn suất phải xử lý hoặc phải thu tiền.');
    await stage(tx, id, 'cleaning');
  } else if (action === 'cleaned' && status === 'cleaning') {
    await stage(tx, id, 'closed');
    await tx.run('UPDATE dining_sessions SET released_at_ms=? WHERE id=?', [now, id]);
    await record(action, id, { tableCode: current.tableCode });
    return [200, { tableCode: current.tableCode }];
  } else {
    throw conflict('Phiên không ở trạng thái cho phép thao tác này.');
  }
  await record(action, id, details);
  return [200, { session: await detail(tx, await session(tx, id, actor)) }];
}

async function financial({ tx, data, actor, key, record, now }, id, action) {
  const bill = await tx.get('SELECT * FROM bills WHERE id=? FOR UPDATE', [id]);
  if (!bill) throw missing();
  if (action === 'complaint') {
    if (bill.status !== 'paid') throw conflict('Chỉ tiếp nhận khiếu nại cho hóa đơn đã thanh toán.');
    const reason = reasonFor(data.reason);
    const { insertId } = await tx.run('INSERT INTO complaints (bill_id,actor_id,reason,created_at_ms) VALUES (?,?,?,?)',
      [id, actor.id, reason, now]);
    await record(action, bill.session_id, { billId: id, complaintId: insertId, reason });
    return [201, { id: insertId }];
  }
  checkKey(key);
  const { method, expectedVersion, tenderedVnd, transferVerified } = data;
  const digest = hash({ id, expectedVersion, method, tenderedVnd, transferVerified });
  const prior = await tx.get('SELECT * FROM payments WHERE cashier_id=? AND request_key=?', [actor.id, key]);
  const amountVnd = bill.total_vnd;
  if (prior) {
    if (prior.request_hash !== digest) throw replayConflict();
    return [200, { payment: { id: prior.id, billId: id, amountVnd, changeVnd: prior.change_vnd, method } }];
  }
  version(bill.version, expectedVersion);
  const current = await session(tx, bill.session_id, actor);
  if (bill.status !== 'pending' || current.status !== 'billing') throw conflict('Hóa đơn không còn chờ thanh toán.');
  if (method === 'cash') {
    if (!Number.isSafeInteger(tenderedVnd) || tenderedVnd < amountVnd) throw invalid('Tiền khách đưa chưa đủ hoặc sai định dạng.');
  } else if (method === 'transfer') {
    if (transferVerified !== true) throw invalid('Cần đối chiếu giao dịch chuyển khoản.');
  } else throw invalid('Phương thức thanh toán không hợp lệ.');
  const cash = method === 'cash' ? tenderedVnd : null;
  const changeVnd = cash === null ? 0 : cash - amountVnd;
  const { insertId } = await tx.run(`INSERT INTO payments
    (bill_id,cashier_id,method,amount_vnd,tendered_vnd,change_vnd,request_key,request_hash,paid_at_ms)
    VALUES (?,?,?,?,?,?,?,?,?)`, [id, actor.id, method, amountVnd, cash, changeVnd, key, digest, now]);
  await tx.run("UPDATE bills SET status='paid',version=version+1 WHERE id=?", [id]);
  await stage(tx, current.id, 'cleaning');
  const payment = { id: insertId, billId: id, amountVnd, changeVnd, method };
  await record('payment', current.id, payment);
  return [201, { payment }];
}

export function createDiningRoutes(db, catalog, clock = () => new Date()) {
  const routes = [];
  // All commands lock the same schedule row as check-in and reassignment.
  // A role-specific read sees one consistent snapshot, never an uncommitted ticket.
  function route(role, method, suffix, run, bodyLimit) {
    const path = new RegExp('^/api/v1/' + role + '/' + suffix + '$');
    const body = method !== 'GET';
    routes.push({
      role: role === 'management' ? 'manager' : role, method, path, body, bodyLimit,
      result: ({ employee: actor, payload: data, req, url }) => db.transaction(async tx => {
        const now = clock().getTime();
        const params = path.exec(url.pathname).slice(1);
        const record = (action, sessionId, values) => audit(tx, actor.id, action, { sessionId, now, ...values });
        return run({ tx, actor, data, now, key: req.headers['idempotency-key'], record }, ...params);
      }, body ? { lockSchedule: true } : { readOnly: true }),
    });
  }
  const read = fn => async (...args) => [200, await fn(...args)];
  const assigned = fn => async (ctx, id, ...args) => {
    ctx.current = await session(ctx.tx, Number(id), ctx.actor);
    return fn(ctx, ...args);
  };
  // FR-CORE-002. The assignment and actionable events share one committed snapshot.
  route('waiter', 'GET', 'live', read(async ({ tx, actor }) => {
    const sessions = await tx.all(selectSessions +
      ' WHERE s.waiter_id=? AND s.released_at_ms IS NULL ORDER BY s.starts_at_ms,s.id', [actor.id]);
    const events = sessions.length ? await tx.all(`
      SELECT a.id AS eventId, a.occurred_at_ms AS occurred, i.id AS entityId, i.version,
             i.name, i.state, s.id AS sessionId, s.table_code AS tableCode, t.station_code AS stationCode
      FROM dining_sessions s
      JOIN order_batches b ON b.session_id=s.id
      JOIN kitchen_tickets t ON t.batch_id=b.id
      JOIN order_items i ON i.ticket_id=t.id
      JOIN staff_actions a ON a.session_id=s.id AND a.action='kitchen'
        AND a.details_json->>'$.itemId'=CAST(i.id AS CHAR)
        AND a.details_json->>'$.state'=i.state
      LEFT JOIN cancellation_requests c ON c.pending_item=i.id
      WHERE s.waiter_id=? AND s.released_at_ms IS NULL AND c.id IS NULL
        AND i.state IN ('ready','preparing','issue')
      ORDER BY a.id DESC`, [actor.id]) : [];
    const types = { ready: 'OrderItemReady', preparing: 'OrderItemPreparing', issue: 'OrderItemNeedsResolution' };
    return { sessions: sessions.map(sessionView), events: events.map(({ occurred, state, ...event }) => ({
      ...event, type: types[state], occurredAt: new Date(occurred).toISOString(),
    })) };
  }));
  const sid = 'sessions/([1-9][0-9]{0,14})';
  const number = '([1-9][0-9]{0,14})';
  const code = '([A-Z]{1,16})';
  for (const role of ['waiter','management']) route(role, 'GET', 'menu', read(({ tx }) => catalog.menu(tx)));
  route('waiter', 'GET', sid, assigned(read(async ({ tx, current }) => ({ session: await detail(tx, current) }))));
  route('waiter', 'POST', sid + '/order-batches', assigned(submit), 128 * 1024);
  route('waiter', 'GET', sid + '/order-batches/requests/([A-Za-z0-9._-]{1,128})',
    assigned(read(async ({ tx, current, actor }, key) => {
      const row = await tx.get('SELECT id FROM order_batches WHERE session_id=? AND waiter_id=? AND request_key=?',
        [current.id, actor.id, key]);
      if (!row) throw missing();
      return { batch: await batch(tx, row.id) };
    })));
  for (const [suffix, action] of [['serve','serve'],['cancellation-requests','cancel']]) {
    route('waiter', 'POST', sid + '/items/' + number + '/' + suffix,
      (ctx, id, item) => updateItem(ctx, { sessionId: Number(id), id: Number(item), action }));
  }
  route('kitchen', 'GET', 'stations', read(async ({ tx, actor }) => ({ stations: await stations(tx, actor.id) })));
  route('kitchen', 'GET', 'stations/' + code + '/tickets', read(async ({ tx, actor }, station) => {
    if (!(await stations(tx, actor.id)).some(s => s.code === station)) throw forbidden();
    const rows = await tx.all(itemQuery + ` WHERE t.station_code=? AND s.released_at_ms IS NULL
      ORDER BY b.id,i.id`, [station]);
    const tickets = group(rows, true).filter(t => !t.items.every(final));
    return { tickets, events: tickets.map(ticket => ({
      eventId: 'ticket-' + ticket.id, type: 'OrderBatchSubmitted', entityId: ticket.batchId,
      version: 1, stationCode: station, occurredAt: ticket.createdAt,
    })) };
  }));
  route('kitchen', 'PATCH', 'stations/' + code + '/items/' + number,
    (ctx, stationCode, id) => updateItem(ctx, { stationCode, id: Number(id), action: 'kitchen' }));
  route('management', 'PATCH', 'cancellation-requests/' + number,
    (ctx, id) => updateItem(ctx, { id: Number(id), action: 'decide' }));
  route('management', 'PATCH', 'items/' + number + '/station',
    (ctx, id) => updateItem(ctx, { id: Number(id), action: 'transfer' }));
  for (const [path, change] of [['stations/' + code, 'editStation'], ['menu-items/([a-z0-9-]+)', 'editProduct']]) {
    route('management', 'PATCH', path, read(async ({ tx, record, data }, id) => {
      const result = await catalog[change](tx, id, data);
      await record(change, null, { id, reason: data.reason, ...result });
      return result;
    }));
  }
  for (const [role, path] of [['management','overview'], ['cashier','sessions']]) {
    route(role, 'GET', path, read(async ({ tx }) => {
      const active = await tx.all(selectSessions + ' WHERE s.released_at_ms IS NULL ORDER BY s.id');
      const sessions = [];
      for (const row of active) sessions.push(await detail(tx, sessionView(row)));
      return { sessions };
    }));
  }
  for (const [roles, suffix, action] of [
    [['waiter','cashier'], 'billing-request','billing'],
    [['cashier'], 'billing-request/cancel','reopen'],
    [['cashier','management'], 'close-without-payment','no-charge'],
    [['waiter'], 'confirm-cleaned','cleaned'],
  ]) {
    for (const role of roles) route(role, 'POST', sid + '/' + suffix, assigned(ctx => changeSession(ctx, action)));
  }
  for (const [suffix, action] of [['payments','pay'], ['complaints','complaint']]) {
    route('cashier', 'POST', 'bills/' + number + '/' + suffix, (ctx, id) => financial(ctx, Number(id), action));
  }
  return routes;
}
