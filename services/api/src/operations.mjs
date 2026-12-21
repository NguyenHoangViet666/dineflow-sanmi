import { createHash } from 'node:crypto';
import { createEmployeeAuth } from './employee-auth.mjs';
import { calendarDate, CLEANUP_MINUTES, localDate, normalizeCode, SERVICE_MINUTES } from './reservations.mjs';
import { serviceError } from './service-error.mjs';

const minute = 60_000;
const defaultOccupancy = (SERVICE_MINUTES + CLEANUP_MINUTES) * minute;
const scheduleWrite = { lockSchedule: true };
const invalid = message => serviceError(400, 'INVALID_INPUT', message);
const notFound = message => serviceError(404, 'NOT_FOUND', message);

export const selectSessions = `
  SELECT s.*, e.name AS waiter_name, ss.stage, ss.version FROM dining_sessions AS s
  LEFT JOIN service_state AS ss ON ss.session_id = s.id
  LEFT JOIN employees AS e ON e.id = s.waiter_id
`;
const openTableSessions = `
  SELECT 1 FROM dining_sessions AS s
  WHERE s.table_code = t.code AND s.released_at_ms IS NULL
`;
const overlappingReservations = `
  SELECT 1 FROM reservations AS r
  WHERE r.table_code = t.code
    AND (:excludedCode IS NULL OR r.code <> :excludedCode)
    AND r.status IN ('confirmed', 'needs-attention', 'checked-in')
    AND NOT EXISTS (SELECT 1 FROM dining_sessions finished WHERE finished.reservation_code = r.code AND finished.released_at_ms IS NOT NULL)
    AND r.starts_at_ms < :endsAt
    AND (r.occupied_until_ms > :now OR r.status IN ('confirmed', 'needs-attention'))
`;

function staffReservation(row, now) {
  const late = row.status === 'confirmed' && now > row.starts_at_ms + row.late_minutes * minute;
  return {
    code: row.code,
    name: row.name,
    date: row.date,
    time: row.time,
    guests: row.guests,
    status: late ? 'needs-attention' : row.status,
    tableCode: row.table_code,
    lateDecision: row.late_decision,
  };
}

export function sessionView(row) {
  return {
    id: row.id,
    tableCode: row.table_code,
    guests: row.guests ?? 0,
    reservationCode: row.reservation_code,
    status: row.stage ?? 'open',
    version: row.version ?? 1,
    waiter: row.waiter_id === null ? null : { id: row.waiter_id, name: row.waiter_name },
    openedAt: new Date(row.starts_at_ms).toISOString(),
  };
}

function optionalTable(value) {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{1,24}$/.test(value.trim())) {
    throw invalid('Mã bàn không hợp lệ.');
  }
  return value.trim().toUpperCase();
}

function waiterIdFrom(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) {
    throw invalid('Chọn bồi bàn đang hoạt động.');
  }
  return value;
}

function actualGuests(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw invalid('Nhập số khách thực tế hợp lệ.');
  return value;
}

export async function audit(tx, actorId, action, { reservationCode = null, sessionId = null, now, ...details }) {
  await tx.run(`
    INSERT INTO staff_actions (actor_id, action, reservation_code, session_id, details_json, occurred_at_ms)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [actorId, action, reservationCode, sessionId, JSON.stringify(details), now]);
}

const availableWaiter = "active = 1 AND role = 'waiter' AND must_change_password = 0 AND (locked_until_ms IS NULL OR locked_until_ms <= ?)";

async function assertWaiterIsActive(tx, id, now) {
  const waiter = await tx.get('SELECT id FROM employees WHERE id = ? AND ' + availableWaiter + ' FOR SHARE', [id, now]);
  if (!waiter) throw serviceError(409, 'WAITER_UNAVAILABLE', 'Bồi bàn không còn khả dụng.');
}

async function getReservation(tx, value) {
  const code = normalizeCode(value);
  if (!code) throw invalid('Mã đặt bàn không hợp lệ.');
  const row = await tx.get('SELECT * FROM reservations WHERE code = ?', [code]);
  if (!row) throw notFound('Không tìm thấy lượt đặt bàn.');
  return row;
}

async function availableTable(tx, { requested, preferred = null, guests, now, endsAt, excludedCode = null }) {
  const table = await tx.get(`
    SELECT t.code FROM dining_tables AS t
    WHERE t.active = 1 AND t.capacity >= :guests
      AND (:requested IS NULL OR t.code = :requested)
      AND NOT EXISTS (${openTableSessions})
      AND NOT EXISTS (${overlappingReservations})
    ORDER BY (t.code = :preferred) DESC, t.capacity, t.code
    LIMIT 1
  `, { requested, preferred, guests, now, endsAt, excludedCode });
  if (!table) {
    throw serviceError(409, 'TABLE_UNAVAILABLE', 'Không còn bàn đủ chỗ và trống trong thời gian phục vụ dự kiến.');
  }
  return table.code;
}

function insertSession(tx, values) {
  const { reservationCode = null, requestKey = null, requestHash = null, ...remaining } = values;
  return tx.run(`
    INSERT INTO dining_sessions (
      table_code, starts_at_ms, occupied_until_ms, reservation_code, opened_by,
      waiter_id, guests, request_key, request_hash
    ) VALUES (:tableCode, :now, :endsAt, :reservationCode, :actorId, :waiterId, :guests, :requestKey, :requestHash)
  `, { ...remaining, reservationCode, requestKey, requestHash });
}

async function openSession(executor, id) {
  const session = await executor.get(selectSessions + ' WHERE s.id = ? AND s.released_at_ms IS NULL', [id]);
  if (!session) throw notFound('Không tìm thấy phiên đang mở.');
  return session;
}

export async function createOperationsService({ database: db, clock = () => new Date(), demoPassword } = {}) {
  if (!db) throw new Error('Operations require a database');
  const auth = await createEmployeeAuth(db, clock, demoPassword);

  async function overview(date) {
    const timestamp = clock();
    const now = timestamp.getTime();
    const selectedDate = date ?? localDate(timestamp);
    if (calendarDate(selectedDate) === null) throw invalid('Ngày phải có dạng YYYY-MM-DD.');

    return db.transaction(async tx => {
      const reservations = await tx.all('SELECT * FROM reservations WHERE date = ? ORDER BY starts_at_ms, code', [
        selectedDate,
      ]);
      const tables = await tx.all(`
        SELECT t.code, t.capacity,
          CASE
            WHEN EXISTS (SELECT 1 FROM dining_sessions s JOIN service_state ss ON ss.session_id = s.id
              WHERE s.table_code = t.code AND s.released_at_ms IS NULL AND ss.stage = 'cleaning') THEN 'cleaning'
            WHEN EXISTS (${openTableSessions}) THEN 'occupied'
            WHEN EXISTS (${overlappingReservations}) THEN 'reserved'
            ELSE 'available'
          END AS status
        FROM dining_tables AS t WHERE t.active = 1
        ORDER BY t.code
      `, { now, endsAt: now + defaultOccupancy, excludedCode: null });
      const waiters = await tx.all('SELECT id, name FROM employees WHERE ' + availableWaiter + ' ORDER BY name, id', [now]);
      const sessions = await tx.all(selectSessions + ' WHERE s.released_at_ms IS NULL ORDER BY s.starts_at_ms, s.id');
      return {
        date: selectedDate,
        reservations: reservations.map(row => staffReservation(row, now)),
        tables,
        waiters,
        sessions: sessions.map(sessionView),
      };
    }, { readOnly: true });
  }

  async function checkIn(payload, actorId) {
    const requested = optionalTable(payload.tableCode);
    const guests = actualGuests(payload.guests);
    const waiterId = waiterIdFrom(payload.waiterId);
    return db.transaction(async tx => {
      const timestamp = clock();
      const now = timestamp.getTime();
      const reservation = await getReservation(tx, payload.reservationCode);
      const existing = await tx.get(selectSessions + ' WHERE s.reservation_code = ? AND s.released_at_ms IS NULL', [
        reservation.code,
      ]);
      if (existing) return { session: sessionView(existing), replayed: true };
      if (reservation.date !== localDate(timestamp) || !['confirmed', 'needs-attention'].includes(reservation.status)) {
        throw serviceError(409, 'CHECK_IN_NOT_ALLOWED', 'Chỉ nhận khách cho lượt đặt còn hiệu lực trong ngày.');
      }

      await assertWaiterIsActive(tx, waiterId, clock().getTime());
      const reservationDuration = (reservation.service_minutes + reservation.cleanup_minutes) * minute;
      const endsAt = Math.max(now + reservationDuration, reservation.occupied_until_ms);
      const tableCode = await availableTable(tx, {
        requested, preferred: reservation.table_code, guests, now, endsAt, excludedCode: reservation.code,
      });
      const reservationCode = reservation.code;
      const { insertId: sessionId } = await insertSession(tx, {
        tableCode, now, endsAt, reservationCode, actorId, waiterId, guests,
      });
      await tx.run("UPDATE reservations SET table_code = ?, status = 'checked-in', late_decision = NULL WHERE code = ?", [
        tableCode, reservationCode,
      ]);
      await audit(tx, actorId, 'check-in', {
        reservationCode, sessionId, now, waiterId, guests, tableCode, originalTableCode: reservation.table_code,
      });
      return { session: sessionView(await openSession(tx, sessionId)), replayed: false };
    }, scheduleWrite);
  }

  async function walkIn(payload, requestKey, actorId) {
    if (typeof requestKey !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(requestKey)) {
      throw invalid('Thiếu hoặc sai mã yêu cầu mở phiên.');
    }
    const requested = optionalTable(payload.tableCode);
    const guests = actualGuests(payload.guests);
    const waiterId = waiterIdFrom(payload.waiterId);
    const requestHash = createHash('sha256').update(JSON.stringify({ requested, guests, waiterId })).digest('hex');
    return db.transaction(async tx => {
      const prior = await tx.get(selectSessions + ' WHERE s.opened_by = ? AND s.request_key = ?', [actorId, requestKey]);
      if (prior) {
        if (prior.request_hash !== requestHash) throw serviceError(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu đã dùng cho thông tin khác.');
        if (prior.released_at_ms !== null) throw serviceError(409, 'SESSION_CLOSED', 'Phiên của yêu cầu này đã đóng.');
        return { session: sessionView(prior), replayed: true };
      }
      await assertWaiterIsActive(tx, waiterId, clock().getTime());
      const now = clock().getTime();
      const endsAt = now + defaultOccupancy;
      const tableCode = await availableTable(tx, { requested, guests, now, endsAt });
      const { insertId: sessionId } = await insertSession(tx, {
        tableCode, now, endsAt, actorId, waiterId, guests, requestKey, requestHash,
      });
      await audit(tx, actorId, 'walk-in', { sessionId, now, waiterId, guests, tableCode });
      return { session: sessionView(await openSession(tx, sessionId)), replayed: false };
    }, scheduleWrite);
  }

  async function lateDecision(code, payload, actorId) {
    const { decision } = payload;
    const reason = typeof payload.reason === 'string' ? payload.reason.trim() : '';
    if (!['hold', 'cancel'].includes(decision) || !reason || reason.length > 240) {
      throw invalid('Chọn cách xử lý và nhập lý do từ 1 đến 240 ký tự.');
    }
    return db.transaction(async tx => {
      const now = clock().getTime();
      const reservation = await getReservation(tx, code);
      const view = staffReservation(reservation, now);
      if (decision === 'cancel' && view.status === 'canceled') {
        const previous = await tx.get(
          "SELECT 1 FROM staff_actions WHERE action = 'late-cancel' AND reservation_code = ? LIMIT 1",
          [reservation.code],
        );
        if (previous) return view;
      }
      if (view.status !== 'needs-attention') {
        throw serviceError(409, 'LATE_DECISION_NOT_ALLOWED', 'Lượt đặt hiện chưa cần xử lý đến muộn.');
      }
      if (decision === 'hold' && view.lateDecision === 'hold') return view;
      if (decision === 'hold') {
        await tx.run("UPDATE reservations SET status = 'needs-attention', late_decision = 'hold' WHERE code = ?", [
          reservation.code,
        ]);
      } else {
        await tx.run("UPDATE reservations SET status = 'canceled', canceled_at_ms = ?, late_decision = NULL WHERE code = ?", [
          now, reservation.code,
        ]);
      }
      await audit(tx, actorId, 'late-' + decision, { reservationCode: reservation.code, now, reason });
      return staffReservation(await getReservation(tx, reservation.code), now);
    }, scheduleWrite);
  }

  async function assign(id, payload, actorId) {
    const waiterId = waiterIdFrom(payload.waiterId);
    return db.transaction(async tx => {
      const session = await openSession(tx, id);
      if (session.stage === 'cleaning') {
        throw serviceError(409, 'SESSION_CLOSED', 'Bàn đang chờ dọn, không thể đổi người phụ trách.');
      }
      await assertWaiterIsActive(tx, waiterId, clock().getTime());
      if (session.waiter_id === waiterId) return sessionView(session);
      await tx.run(`INSERT INTO service_state (session_id,version) VALUES (?,2)
        ON DUPLICATE KEY UPDATE version=version+1`, [id]);
      await tx.run('UPDATE dining_sessions SET waiter_id = ? WHERE id = ?', [waiterId, id]);
      await audit(tx, actorId, 'assign', {
        sessionId: id, reservationCode: session.reservation_code, now: clock().getTime(),
        previousWaiterId: session.waiter_id, waiterId,
      });
      return sessionView(await openSession(tx, id));
    }, scheduleWrite);
  }

  return {
    auth, overview, checkIn, walkIn, lateDecision, assign,
    async waiterSessions(waiterId) {
      const sessions = await db.all(selectSessions + ' WHERE s.waiter_id = ? AND s.released_at_ms IS NULL ORDER BY s.starts_at_ms, s.id', [
        waiterId,
      ]);
      return sessions.map(sessionView);
    },
    async waiterSession(id, waiterId) {
      const session = await db.get(selectSessions + ' WHERE s.id = ? AND s.waiter_id = ? AND s.released_at_ms IS NULL', [
        id, waiterId,
      ]);
      if (!session) throw notFound('Không tìm thấy phiên được phân công.');
      return sessionView(session);
    },
  };
}
