import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createApp } from '../src/app.mjs';
import { createCatalog } from '../src/catalog.mjs';
import { createDiningRoutes } from '../src/dining.mjs';
import { createMenuCatalog } from '../src/menu.mjs';
import { createOperationsService } from '../src/operations.mjs';
import { createReservationService } from '../src/reservations.mjs';
import { createTestDatabase } from './mysql-fixture.mjs';

const menu = createMenuCatalog(fileURLToPath(new URL('../../../apps/customer-web/public/home/', import.meta.url)));
const clock = () => new Date('2026-12-13T10:50:00Z');
const password = 'test-week4-only';
const order = '/waiter/sessions/1/order-batches';
const bill = '/cashier/sessions/1/billing-request';
const payments = '/cashier/bills/1/payments';
const cash = { expectedVersion: 1, method: 'cash', tenderedVnd: 1000000 };

async function setup(t) {
  const { database, connect } = await createTestDatabase(t);
  const tokens = {};
  async function serve(db) {
    const catalog = await createCatalog(db, menu);
    const operations = await createOperationsService({ database: db, clock, demoPassword: password });
    const reservations = createReservationService({ database: db, clock });
    const server = createApp({ operations, reservations, dining: createDiningRoutes(db, catalog, clock), menu: catalog.publicMenu });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    return async function request(user, path, body, expected = 200, key, method = body ? 'POST' : 'GET') {
      if (user && !tokens[user]) tokens[user] = (await operations.auth.login({ username: user, password })).token;
      const result = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1' + path, {
        method, body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', ...(user && { Authorization: 'Bearer ' + tokens[user] }),
          ...(key && { 'Idempotency-Key': key }) },
      });
      const json = await result.json();
      if (expected === null) return result.status;
      assert.equal(result.status, expected, user + ' ' + path + ' ' + JSON.stringify(json));
      return json;
    };
  }
  const api = await serve(database);
  const walk = { guests: 2, waiterId: 'demo-waiter', tableCode: 'B01' };
  const start = () => api('receptionist','/reception/walk-ins',walk,201,'walk-1');
  const { items } = await api('waiter','/waiter/menu');
  const dish = (name, note = '') => {
    const item = items.find(row => row.id === 'dish-' + name);
    assert.ok(item);
    return { menuItemId: item.id, note, expectedPriceVnd: item.price };
  };
  const payload = { expectedSessionVersion: 1, items: [dish('bulgogi')] };
  const open = async () => {
    await start();
    return (await api('waiter', order, payload, 201, 'batch1')).batch.items[0];
  };
  const patch = (actor, path, data, status) => api(actor,path,data,status,undefined,'PATCH');
  const cook = (item, state, status, reason) => patch('kitchen','/kitchen/stations/' + item.stationCode + '/items/' + item.id,
    { state, expectedVersion: item.version, reason },status).then(x => x.item);
  const serveItem = (item, status) => api('waiter','/waiter/sessions/1/items/' + item.id + '/serve',
    { expectedVersion: item.version },status).then(x => x.item);
  const deliver = async item => serveItem(await cook(await cook(item,'preparing'),'ready'));
  const cancel = (item, status) => api('waiter','/waiter/sessions/1/items/' + item.id + '/cancellation-requests',
    { expectedVersion: item.version, reason: 'Khách đổi món' },status).then(x => x.item);
  const settle = async () => {
    await deliver(await open());
    return (await api('cashier',bill,{ expectedVersion: 2 })).session.bill;
  };
  const detail = () => api('waiter','/waiter/sessions/1').then(x => x.session);
  return { api, peer: async () => serve(await connect()), database, dish, items, payload, walk, start, open, patch,
    cook, serveItem, deliver, cancel, settle, detail };
}

test('AC-SRS-005/006 two batches, separate portions, three station tickets and one MySQL bill', async t => {
  const { api, database, dish, start, deliver } = await setup(t);
  await start();
  const first = [dish('bulgogi','Ít cay'),dish('bulgogi','Không hành'),dish('ga-cung-bao'),dish('ramen'),dish('nuoc-khoang')];
  const { batch } = await api('waiter',order,{ expectedSessionVersion: 1, items: first },201,'A');
  assert.deepEqual(batch.items.map(i => i.stationCode), ['HOT','HOT','HOT','NOODLE','BAR']);
  assert.equal(new Set(batch.items.map(i => i.ticketId)).size,3);
  assert.deepEqual(batch.items.map(i => i.note),first.map(i => i.note));
  const second = await api('waiter',order,{ expectedSessionVersion: 2,items: [dish('ramen')] },201,'B');
  const all = [...batch.items,...second.batch.items];
  for (const item of all) await deliver(item);
  const result = await api('cashier',bill,{ expectedVersion: 3 });
  assert.equal(result.session.bill.totalVnd,all.reduce((sum,i) => sum + i.priceVnd,0));
  assert.equal((await database.get('SELECT COUNT(*) AS n FROM bill_lines')).n,6);
  assert.equal((await database.get('SELECT COUNT(*) AS n FROM bills')).n,1);
});

test('AC-SRS-007/013 station isolation, transition order and waiter ownership', async t => {
  const { api, open, cook, patch, serveItem } = await setup(t);
  const item = await open();
  await api('kitchen2','/kitchen/stations/BAR/tickets',undefined,403);
  assert.equal((await api('kitchen2','/kitchen/stations/HOT/tickets')).tickets.length,1);
  await patch('kitchen','/kitchen/stations/BAR/items/1',{expectedVersion:1,state:'preparing'},404);
  await patch('waiter','/kitchen/stations/HOT/items/1',{expectedVersion:1,state:'preparing'},403);
  await cook(item,'ready',409);
  await serveItem(item,409);
  const preparing = await cook(item,'preparing');
  await cook(item,'preparing',409);
  const ready = await cook(preparing,'ready');
  await cook(ready,'served',409);
  await api('waiter2','/waiter/sessions/1/items/1/serve',{expectedVersion:3},404);
  assert.equal((await serveItem(ready)).state,'served');
  await serveItem(ready,409);
  assert.equal((await api('kitchen','/kitchen/stations/HOT/tickets')).tickets.length,0);
});

test('AC-SRS-008 request replay via different pools, lookup and reassignment', async t => {
  const { api, start, payload, peer, database, patch } = await setup(t);
  await start();
  const other = await peer();
  const calls = await Promise.all([api,other].map(fn => fn('waiter',order,payload,null,'send1')));
  assert.deepEqual(calls.sort(),[200,201]);
  assert.equal((await api('waiter',order+'/requests/send1')).batch.id,1);
  await api('waiter',order+'/requests/unknown',undefined,404);
  await api('waiter',order,{ ...payload, items: [...payload.items,...payload.items] },409,'send1');
  await patch('receptionist','/reception/sessions/1/assignment',{waiterId:'demo-waiter-2'});
  await api('waiter',order,payload,404,'send1');
  await api('waiter',order+'/requests/send1',undefined,404);
  assert.equal((await database.get('SELECT COUNT(*) AS n FROM order_batches')).n,1);
});

test('R-19 stopped station rejects whole batch, prior ticket remains actionable', async t => {
  const { api, open, dish, patch, deliver, database } = await setup(t);
  const item = await open();
  const stop = { expectedVersion:1, accepting:false, reason:'Vệ sinh bếp' };
  await patch('manager','/management/stations/HOT',stop);
  await patch('manager','/management/stations/HOT',stop,409);
  await api('waiter',order,{expectedSessionVersion:2,items:[dish('ramen'),dish('bulgogi')]},409,'retry');
  for (const table of ['order_batches','kitchen_tickets','order_items']) {
    assert.equal((await database.get('SELECT COUNT(*) AS n FROM ' + table)).n,1);
  }
  await deliver(item);
});

test('AC-SRS-011 updated menu visible to customers, previous price immutable after reconnect', async t => {
  const { api, open, items, patch, payload, peer, deliver } = await setup(t);
  const first = await open();
  const food = items.find(i => i.id === first.menuItemId);
  const edit = { expectedVersion:1, price:food.price+10000, availability:'available',stationCode:'HOT' };
  await patch('manager','/management/menu-items/'+food.id,edit);
  const other = await peer();
  assert.equal((await other(null,'/menu')).categories[0].items.find(i => i.id === food.id).price,edit.price);
  await api('waiter',order,{ ...payload,expectedSessionVersion:2 },409,'stale');
  await deliver(first);
  assert.equal((await api('cashier',bill,{expectedVersion:2})).session.bill.totalVnd,food.price);
});

test('FR-ORD-004/005 validate portions, sold-out items, key, version and note length', async t => {
  const { api, start, items, payload, dish, detail } = await setup(t);
  await start();
  await api('waiter',order,payload,400);
  for (const portions of [[],[null],Array(61).fill(payload.items[0]),[dish('ramen','x'.repeat(241))]]) {
    await api('waiter',order,{ ...payload,items:portions },400,'check');
  }
  const sold = items.find(i => i.availability === 'sold-out');
  await api('waiter',order,{...payload,items:[{menuItemId:sold.id,expectedPriceVnd:sold.price}]},409,'check');
  await api('waiter',order,{ ...payload,expectedSessionVersion:2 },409,'check');
  assert.equal((await detail()).batches.length,0);
  const itemsAtLimit = Array.from({ length: 60 }, () => dish('ramen','ế'.repeat(240)));
  const { batch } = await api('waiter',order,{ ...payload,items:itemsAtLimit },201,'at-limit');
  assert.equal(batch.items.length,60);
  assert.equal(batch.items[59].note,itemsAtLimit[59].note);
});

test('R-20 reroute pending portion once with audit, no duplication after preparation', async t => {
  const { api, open, patch, cook, database } = await setup(t);
  await open();
  const data = { expectedVersion:1,stationCode:'NOODLE',reason:'Đổi trạm' };
  const { item } = await patch('manager','/management/items/1/station',data);
  assert.equal(item.stationCode,'NOODLE');
  assert.equal((await api('kitchen','/kitchen/stations/HOT/tickets')).tickets.length,0);
  assert.equal((await api('kitchen','/kitchen/stations/NOODLE/tickets')).tickets[0].items.length,1);
  await cook(item,'preparing');
  await patch('manager','/management/items/1/station',{...data,expectedVersion:3,stationCode:'HOT'},409);
  const audit = await database.get("SELECT actor_id,details_json FROM staff_actions WHERE action='transfer'");
  assert.equal(audit.actor_id,'demo-manager');
  assert.equal(JSON.parse(audit.details_json).oldTicketId,1);
});

test('AC-SRS-010/014 cancellation approval and rejection, direct cancellation excluded from total', async t => {
  const { api, start, dish, patch, cook, cancel, deliver, detail } = await setup(t);
  await start();
  const { batch } = await api('waiter',order,{expectedSessionVersion:1,items:[dish('ramen'),dish('bulgogi'),dish('ramen')]},201,'A');
  const [a,b,c] = batch.items;
  assert.equal((await cancel(a)).state,'canceled');
  const waiting = await cancel(await cook(b,'preparing'),201);
  await cook(waiting,'ready',409);
  const path = '/management/cancellation-requests/1';
  const data = {expectedItemVersion:waiting.version,decision:'reject',reason:'Đã làm gần xong'};
  await patch('waiter',path,data,403);
  await patch('manager',path,{...data,expectedItemVersion:1},409);
  const rejected = (await patch('manager',path,data)).item;
  assert.equal(rejected.cancellation,null);
  await patch('manager',path,data,409);
  const waitingAgain = await cancel(await cook(rejected,'ready'),201);
  await patch('manager','/management/cancellation-requests/2',{...data,expectedItemVersion:waitingAgain.version,decision:'approve'});
  await deliver(c);
  await api('waiter','/waiter/sessions/1/billing-request',{expectedVersion:2});
  assert.equal((await detail()).bill.totalVnd,c.priceVnd);
});

test('R-21 issue blocks billing, locks new orders until resolved, no zero bill', async t => {
  const { api, open, cook, cancel, patch, detail, payload, database } = await setup(t);
  const item = await open();
  await cook(item,'issue',400);
  const issue = await cook(item,'issue',200,'Thiếu nguyên liệu');
  assert.equal(issue.issueReason,'Thiếu nguyên liệu');
  const result = await api('cashier',bill,{expectedVersion:2});
  assert.equal(result.session.bill,null);
  assert.deepEqual(await api('cashier',bill,{expectedVersion:2}),result);
  assert.equal((await database.get("SELECT COUNT(*) n FROM staff_actions WHERE action='billing'")).n,1);
  await api('waiter',order,{...payload,expectedSessionVersion:3},409,'locked');
  const close = {expectedVersion:3,reason:'Khách không chọn món khác'};
  await api('manager','/management/sessions/1/close-without-payment',close,409);
  const request = await cancel(issue,201);
  await patch('manager','/management/cancellation-requests/1',{expectedItemVersion:request.version,decision:'approve',reason:'Bếp hết nguyên liệu'});
  await api('manager','/management/sessions/1/close-without-payment',close);
  assert.equal((await detail()).status,'cleaning');
  for (const table of ['bills','payments']) assert.equal((await database.get('SELECT COUNT(*) AS n FROM '+table)).n,0);
});

test('FR-BIL-006 billing cancellation voids old bill, reopen and recalculate', async t => {
  const { api, settle, payload, detail, deliver } = await setup(t);
  const first = await settle();
  await api('cashier',bill+'/cancel',{expectedVersion:3},400);
  await api('cashier',bill+'/cancel',{expectedVersion:3,reason:'Gọi thêm'});
  assert.equal((await detail()).bill,null);
  await api('cashier',payments,cash,409,'old');
  const { batch } = await api('waiter',order,{...payload,expectedSessionVersion:4},201,'batch2');
  await api('cashier',bill,{expectedVersion:5});
  assert.equal((await detail()).bill,null);
  await deliver(batch.items[0]);
  const next = (await detail()).bill;
  assert.equal(next.id,first.id);
  assert.equal(next.totalVnd,first.totalVnd * 2);
  await api('cashier',payments,cash,409,'old');
  await api('cashier',payments,{...cash,expectedVersion:next.version},201,'ok');
});

test('AC-SRS-009/015 concurrent cash payments across two pools and change', async t => {
  const { api, settle, peer, database } = await setup(t);
  const { totalVnd } = await settle();
  const other = await peer();
  await api('cashier',payments,{ ...cash,tenderedVnd:totalVnd-1 },400,'low');
  const results = await Promise.all([api,other].map((fn,i) => fn('cashier',payments,cash,null,'pay'+i)));
  assert.deepEqual([...results].sort(),[201,409]);
  const key = 'pay'+results.indexOf(201);
  const { payment } = await api('cashier',payments,cash,200,key);
  assert.equal(payment.changeVnd,1000000-totalVnd);
  await api('cashier',payments,{ ...cash,tenderedVnd:totalVnd },409,key);
  assert.equal((await database.get('SELECT COUNT(*) AS n FROM payments')).n,1);
  await api('cashier',bill+'/cancel',{expectedVersion:4,reason:'Hủy'},409);
});

test('AC-SRS-015/020 verified manual transfer, linked complaint preserves paid bill', async t => {
  const { api, settle, database } = await setup(t);
  await settle();
  const data = { method:'transfer',expectedVersion:1,transferVerified:false };
  await api('cashier',payments,data,400,'code');
  const path = '/cashier/bills/1/complaints';
  await api('cashier',path,{reason:'Kiểm tra'},409);
  const { payment } = await api('cashier',payments,{...data,transferVerified:true},201,'code');
  assert.equal(payment.changeVnd,0);
  const before = await database.get('SELECT * FROM bills WHERE id=1');
  assert.equal(before.status,'paid');
  await api('cashier',path,{reason:'Kiểm tra lại số suất'},201);
  assert.deepEqual(await database.get('SELECT * FROM bills WHERE id=1'),before);
  assert.equal((await database.get('SELECT bill_id FROM complaints')).bill_id,before.id);
});

test('AC-SRS-016/017 no charge, only assigned waiter releases table and permits next walk-in', async t => {
  const { api, start, walk, database } = await setup(t);
  await start();
  const path = '/waiter/sessions/1/confirm-cleaned';
  const close = '/cashier/sessions/1/close-without-payment';
  await api('waiter',path,{expectedVersion:1},409);
  await api('cashier',close,{expectedVersion:1,reason:' '},400);
  await api('cashier',close,{expectedVersion:1,reason:'Khách rời bàn'});
  const status = async () => (await api('receptionist','/reception/overview')).tables[0].status;
  assert.equal(await status(),'cleaning');
  await api('receptionist','/reception/sessions/1/assignment',{waiterId:'demo-waiter-2'},409,undefined,'PATCH');
  await api('receptionist','/reception/walk-ins',walk,409,'next');
  await api('waiter2',path,{expectedVersion:2},404);
  await api('waiter',path,{expectedVersion:2});
  assert.equal(await status(),'available');
  await api('receptionist','/reception/walk-ins',walk,201,'next');
  assert.equal((await database.get('SELECT COUNT(*) AS n FROM bills')).n,0);
});

test('R-29 cleaned check-in releases its reservation interval without losing booking history', async t => {
  const { api, walk } = await setup(t);
  const guest = {name:'Khách SANMI',phone:'0901234567',date:'2026-12-13',time:'18:00',guests:2};
  const { reservation } = await api(null,'/reservations',guest,201,'book');
  await api('receptionist','/reception/check-in',{...walk,reservationCode:reservation.code},201);
  await api('manager','/management/sessions/1/close-without-payment',{expectedVersion:1,reason:'Rời bàn sớm'});
  await api('waiter','/waiter/sessions/1/confirm-cleaned',{expectedVersion:2});
  await api('receptionist','/reception/walk-ins',walk,201,'next');
  const lookup = await api(null,'/reservations/lookup',{code:reservation.code,phone:guest.phone});
  assert.equal(lookup.reservation.status,'checked-in');
});

test('FR-TAB-005 a locked or flagged waiter cannot take a new assignment', async t => {
  const { api, start, database, patch } = await setup(t);
  await start();
  const nextWaiter = { waiterId: 'demo-waiter-2' };
  const action = '/reception/sessions/1/assignment';
  await database.run("UPDATE employees SET locked_until_ms=? WHERE id=?", [clock().getTime()+60000,nextWaiter.waiterId]);
  const list = await api('receptionist','/reception/overview');
  assert.equal(list.waiters.some(w => w.id === nextWaiter.waiterId),false);
  await patch('receptionist',action,nextWaiter,409);
  await database.run("UPDATE employees SET locked_until_ms=NULL,must_change_password=1 WHERE id=?", [nextWaiter.waiterId]);
  await patch('receptionist',action,nextWaiter,409);
  await database.run("UPDATE employees SET must_change_password=0 WHERE id=?", [nextWaiter.waiterId]);
  assert.equal((await patch('receptionist',action,nextWaiter)).session.waiter.id,nextWaiter.waiterId);
});

test('W5-06 FR-ORD-010 a station change at the same price rolls back the entire stale draft', async t => {
  const { api, database, items, dish, start, patch, detail } = await setup(t);
  await start();
  const product = items.find(p => p.id === 'dish-bulgogi');
  const path = '/management/menu-items/' + product.id;
  const old = { ...dish('bulgogi'), expectedProductVersion: product.version };
  const data = { expectedSessionVersion: 1, items:[dish('ramen'), old] };
  const { item } = await patch('manager', path, { expectedVersion: product.version, price: product.price,
    stationCode: 'NOODLE', availability: 'available' });
  await api('waiter', order, data, 409, 'stale');
  for (const table of ['order_batches','order_items','kitchen_tickets']) {
    assert.equal((await database.get('SELECT COUNT(*) n FROM ' + table)).n, 0);
  }
  assert.equal((await detail()).version, 1);
  old.expectedProductVersion = item.version;
  const { batch } = await api('waiter', order, data, 201, 'reviewed');
  assert.deepEqual(batch.items.map(p => p.stationCode), ['NOODLE', 'NOODLE']);
});

test('W5-07 AC-SRS-008 recovered request keeps its original key, product version and batch after menu change', async t => {
  const { api, items, payload, start, patch, peer, detail } = await setup(t);
  await start();
  const product = items.find(p => p.id === 'dish-bulgogi');
  payload.items[0].expectedProductVersion = product.version;
  const { batch } = await api('waiter', order, payload, 201, 'resume-key');
  await patch('manager', '/management/menu-items/' + product.id, { expectedVersion: product.version,
    price: product.price + 10000, stationCode: 'HOT', availability: 'available' });
  const fresh = await peer();
  assert.deepEqual((await fresh('waiter', order + '/requests/resume-key')).batch, batch);
  assert.deepEqual((await fresh('waiter', order, payload, 200, 'resume-key')).batch, batch);
  payload.items[0].expectedProductVersion++;
  await fresh('waiter', order, payload, 409, 'resume-key');
  assert.equal((await detail()).batches.length, 1);
});

test('W5-08 FR-ORD-010 reject invalid draft versions and deny a former waiter after reassignment', async t => {
  const { api, payload, start, patch, detail } = await setup(t);
  await start();
  for (const bad of [0, null, 1.5, '1']) {
    payload.items[0].expectedProductVersion = bad;
    await api('waiter', order, payload, 400, 'invalid-product-version');
  }
  assert.equal((await detail()).batches.length, 0);
  payload.items[0].expectedProductVersion = 1;
  await patch('receptionist','/reception/sessions/1/assignment',{ waiterId:'demo-waiter-2' });
  await api('waiter', order, payload, 404, 'lost-assignment');
  assert.equal((await api('waiter2','/waiter/sessions/1')).session.batches.length,0);
});

test('W7-01 FR-CORE-002 EX-24 independent stations and repeatable ready events', async t => {
  const { api, start, dish, cook, serveItem } = await setup(t);
  await start();
  const body = { expectedSessionVersion: 1, items: [dish('bulgogi'),dish('ramen')] };
  const { batch } = await api('waiter',order,body,201,'week7');
  const hot = () => api('kitchen2','/kitchen/stations/HOT/tickets');
  const live = async () => (await api('waiter','/waiter/live')).events;
  assert.deepEqual(await live(), []);
  const ticket = (await hot()).events[0];
  assert.equal(ticket.entityId,batch.id);
  assert.equal(ticket.stationCode,'HOT');
  await api('waiter',order,body,200,'week7');
  assert.deepEqual((await hot()).events,[ticket]);
  await api('kitchen2','/kitchen/stations/NOODLE/tickets',undefined,403);
  const first = await cook(batch.items[0],'preparing');
  await cook(batch.items[1],'preparing');
  const done = await cook(first,'ready');
  const snapshot = await live();
  assert.deepEqual(snapshot.map(e => e.type),['OrderItemReady','OrderItemPreparing']);
  assert.equal(snapshot[0].entityId,done.id);
  assert.equal(snapshot[0].version,done.version);
  assert.ok(Date.parse(snapshot[0].occurredAt));
  assert.deepEqual(await live(),snapshot);
  await serveItem(done);
  assert.deepEqual(await live(),snapshot.slice(1));
  assert.deepEqual((await hot()).events,[]);
});

test('W7-02 R-34 waiter permissions follow assignment, including unresolved issues', async t => {
  const { api, open, cook, patch } = await setup(t);
  await cook(await open(),'issue',200,'Hết nguyên liệu');
  const live = user => api(user,'/waiter/live');
  const before = await live('waiter');
  assert.equal(before.events[0].type,'OrderItemNeedsResolution');
  assert.deepEqual(await live('waiter2'),{sessions:[],events:[]});
  await api('cashier','/waiter/live',undefined,403);
  await api(null,'/waiter/live',undefined,401);
  await patch('receptionist','/reception/sessions/1/assignment',{waiterId:'demo-waiter-2'});
  assert.deepEqual(await live('waiter'),{sessions:[],events:[]});
  assert.deepEqual((await live('waiter2')).events,before.events);
});

test('W7-03 R-34 no dirty reads during an uncommitted serve, rollback keeps the alert', async t => {
  const { api, open, cook, database } = await setup(t);
  const done = await cook(await cook(await open(),'preparing'),'ready');
  const read = async () => (await api('waiter','/waiter/live')).events;
  const events = await read();
  assert.equal(events.length,1);
  await assert.rejects(database.transaction(async tx => {
    await tx.run("UPDATE order_items SET state='served' WHERE id=?",[done.id]);
    assert.deepEqual(await read(),events);
    throw Error('intentional rollback');
  }), /intentional rollback/);
  assert.deepEqual(await read(),events);
});
