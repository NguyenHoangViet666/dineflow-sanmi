import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const LOCAL_UTC_OFFSET = '+07:00';
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const BOOKING_WINDOW_DAYS = 30;
const SLOT_MINUTES = 30;
const SERVICE_MINUTES = 90;
const CLEANUP_MINUTES = 15;
const LATE_MINUTES = 15;
const SERVICE_HOURS = [
  ['11:30', '15:30'],
  ['17:30', '22:00'],
];
const DEFAULT_TABLES = [
  { code: 'B01', capacity: 2 },
  { code: 'B02', capacity: 2 },
  { code: 'B03', capacity: 4 },
  { code: 'B04', capacity: 4 },
  { code: 'B05', capacity: 6 },
  { code: 'B06', capacity: 8 },
];
const MIGRATION_NAME = '001-reservations';
const MIGRATION_SQL = readFileSync(new URL('./migrations/001-reservations.sql', import.meta.url), 'utf8');
const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const BUSINESS_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function toMinuteOfDay(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

function timeLabel(minuteOfDay) {
  const hours = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
  const minutes = String(minuteOfDay % 60).padStart(2, '0');
  return hours + ':' + minutes;
}

const TIME_SLOTS = [];
for (const [opens, closes] of SERVICE_HOURS) {
  const lastStart = toMinuteOfDay(closes) - SERVICE_MINUTES - CLEANUP_MINUTES;
  for (let minute = toMinuteOfDay(opens); minute <= lastStart; minute += SLOT_MINUTES) {
    TIME_SLOTS.push(timeLabel(minute));
  }
}

function reservationError(status, code, message) {
  return Object.assign(new Error(message), { status, code });
}

function invalidInput(message) {
  return reservationError(400, 'INVALID_INPUT', message);
}

function notFound() {
  return reservationError(404, 'NOT_FOUND', 'Không tìm thấy đặt bàn phù hợp với mã và số điện thoại.');
}

function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    // SQLite may already have rolled back a failed statement.
    try {
      db.exec('ROLLBACK');
    } catch {}
    throw error;
  }
}

function migrate(db, tables) {
  transaction(db, () => {
    db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY) STRICT');
    const applied = db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?');
    if (applied.get(MIGRATION_NAME)) return;

    db.exec(MIGRATION_SQL);
    const insertTable = db.prepare('INSERT INTO dining_tables (code, capacity, active) VALUES (?, ?, ?)');
    for (const { code, capacity, active = true } of tables) {
      insertTable.run(code, capacity, Number(active));
    }
    db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(MIGRATION_NAME);
  });
}

function localDate(now) {
  const parts = Object.fromEntries(BUSINESS_DATE.formatToParts(now).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day;
}

function calendarDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const milliseconds = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0, 10) !== date) return null;
  return milliseconds;
}

function dateRange(now) {
  const minDate = localDate(now);
  const maxDate = new Date(calendarDate(minDate) + BOOKING_WINDOW_DAYS * DAY_MS).toISOString().slice(0, 10);
  return { minDate, maxDate };
}

function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const phone = value.trim();
  if (phone.length > 24 || !/^\+?[\d\s().-]+$/u.test(phone)) return null;
  let digits = phone.replace(/\D/g, '');

  const compact = phone.replace(/[\s().-]/gu, '');
  if (/^(?:\+84|0084)\d{9,10}$/.test(compact)) {
    digits = '0' + compact.replace(/^(?:\+84|0084)/, '');
  }
  return digits.length >= 9 && digits.length <= 15 ? digits : null;
}

function normalizeCode(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return /^SM-[A-Z0-9]{4,20}$/.test(code) ? code : null;
}

function normalizedBooking(payload, maxGuests) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw invalidInput('Thông tin đặt bàn không hợp lệ.');
  }

  const { name: rawName, phone: rawPhone, date, time, guests } = payload;
  const name = typeof rawName === 'string' ? rawName.trim().replace(/\s+/gu, ' ').normalize('NFC') : '';
  const phone = normalizePhone(rawPhone);
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/u.test(name)) {
    throw invalidInput('Nhập tên người đặt bàn, tối đa 80 ký tự.');
  }
  if (!phone) throw invalidInput('Số điện thoại không hợp lệ.');
  if (calendarDate(date) === null || !TIME_SLOTS.includes(time)) {
    throw invalidInput('Chọn ngày hợp lệ và một giờ trong khung phục vụ.');
  }
  if (!Number.isSafeInteger(guests) || guests < 1 || guests > maxGuests) {
    throw invalidInput('Số khách phải từ 1 đến ' + maxGuests + '.');
  }
  return { name, phone, date, time, guests };
}

function publicReservation(row, now) {
  const overdue = row.status === 'confirmed' && now.getTime() > row.starts_at_ms + row.late_minutes * MINUTE_MS;
  return {
    code: row.code,
    name: row.name,
    phone: row.phone,
    date: row.date,
    time: row.time,
    guests: row.guests,
    status: overdue ? 'needs-attention' : row.status,
    lateMinutes: row.late_minutes,
  };
}

function newCode(findCode) {
  let code;
  do {
    const suffix = Array.from(randomBytes(8), byte => CODE_ALPHABET[byte & 31]).join('');
    code = 'SM-' + suffix;
  } while (findCode.get(code));
  return code;
}

export function createReservationService({
  databasePath = ':memory:',
  clock = () => new Date(),
  tables = DEFAULT_TABLES,
} = {}) {
  const db = new DatabaseSync(databasePath);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    migrate(db, tables);

    const { maxGuests } = db.prepare('SELECT COALESCE(MAX(capacity), 8) AS maxGuests FROM dining_tables').get();
    const findByRequest = db.prepare('SELECT * FROM reservations WHERE request_key = ?');
    const findByCode = db.prepare('SELECT * FROM reservations WHERE code = ?');
    const findByCredentials = db.prepare('SELECT * FROM reservations WHERE code = ? AND phone = ?');
    const chooseTable = db.prepare(`
      SELECT candidate.code
      FROM dining_tables AS candidate
      WHERE candidate.active = 1 AND candidate.capacity >= :guests
        AND NOT EXISTS (
          SELECT 1 FROM reservations AS booked
          WHERE booked.table_code = candidate.code
            AND booked.status IN ('confirmed', 'needs-attention', 'checked-in')
            AND booked.starts_at_ms < :endsAt
            AND booked.occupied_until_ms > :startsAt
        )
        AND NOT EXISTS (
          SELECT 1 FROM dining_sessions AS session
          WHERE session.table_code = candidate.code
            AND session.released_at_ms IS NULL
            AND session.starts_at_ms < :endsAt
            AND (session.occupied_until_ms IS NULL OR session.occupied_until_ms > :startsAt)
        )
      ORDER BY candidate.capacity, candidate.code
      LIMIT 1
    `);
    const insert = db.prepare(`
      INSERT INTO reservations (
        code, name, phone, date, time, guests, table_code, status, starts_at_ms, occupied_until_ms,
        service_minutes, cleanup_minutes, late_minutes, created_at_ms, request_key, request_hash
      ) VALUES (
        :code, :name, :phone, :date, :time, :guests, :tableCode, 'confirmed', :startsAt, :endsAt,
        :serviceMinutes, :cleanupMinutes, :lateMinutes, :createdAt, :requestKey, :requestHash
      )
    `);
    const finishCancellation = db.prepare(
      "UPDATE reservations SET status = 'canceled', canceled_at_ms = ? WHERE code = ?"
    );

    function matchingReservation(credentials) {
      const code = normalizeCode(credentials?.code);
      const phone = normalizePhone(credentials?.phone);
      const row = code && phone ? findByCredentials.get(code, phone) : undefined;
      if (!row) throw notFound();
      return row;
    }

    function getConfig() {
      return {
        timeZone: TIME_ZONE,
        ...dateRange(clock()),
        timeSlots: [...TIME_SLOTS],
        maxGuests,
        lateMinutes: LATE_MINUTES,
        serviceMinutes: SERVICE_MINUTES,
        cleanupMinutes: CLEANUP_MINUTES,
      };
    }

    // FR-RES-002, FR-RES-003: request deduplication and allocation share the write lock.
    function create(payload, idempotencyKey) {
      if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._-]{1,128}$/.test(idempotencyKey)) {
        throw invalidInput('Thiếu hoặc sai mã yêu cầu đặt bàn.');
      }
      const booking = normalizedBooking(payload, maxGuests);
      const requestHash = createHash('sha256').update(JSON.stringify(booking)).digest('hex');

      return transaction(db, () => {
        const now = clock();
        const prior = findByRequest.get(idempotencyKey);
        if (prior) {
          if (prior.request_hash !== requestHash) {
            throw reservationError(409, 'IDEMPOTENCY_CONFLICT', 'Mã yêu cầu này đã được dùng cho thông tin đặt bàn khác.');
          }
          return { reservation: publicReservation(prior, now), replayed: true };
        }

        const { date, time } = booking;
        const { minDate, maxDate } = dateRange(now);
        const startsAt = Date.parse(date + 'T' + time + ':00' + LOCAL_UTC_OFFSET);
        if (date < minDate || date > maxDate || startsAt <= now.getTime()) {
          throw invalidInput('Chọn giờ sắp tới trong 30 ngày đặt bàn.');
        }
        const endsAt = startsAt + (SERVICE_MINUTES + CLEANUP_MINUTES) * MINUTE_MS;
        const table = chooseTable.get({ guests: booking.guests, startsAt, endsAt });
        if (!table) {
          throw reservationError(409, 'NO_TABLE', 'Không còn bàn phù hợp ở khung giờ này.');
        }

        const code = newCode(findByCode);
        insert.run({
          ...booking, code, tableCode: table.code, startsAt, endsAt,
          serviceMinutes: SERVICE_MINUTES, cleanupMinutes: CLEANUP_MINUTES, lateMinutes: LATE_MINUTES,
          createdAt: now.getTime(), requestKey: idempotencyKey, requestHash,
        });
        return { reservation: publicReservation(findByCode.get(code), now), replayed: false };
      });
    }

    // FR-RES-004, FR-RES-007: a late lookup changes the reported status while the original hold remains.
    function lookup(credentials) {
      return publicReservation(matchingReservation(credentials), clock());
    }

    // FR-RES-005: releasing the hold and marking the reservation canceled happen together.
    function cancel(credentials) {
      return transaction(db, () => {
        const row = matchingReservation(credentials);
        const now = clock();
        if (row.status === 'canceled') return publicReservation(row, now);
        if (row.status !== 'confirmed' && row.status !== 'needs-attention') {
          throw reservationError(409, 'CANCEL_NOT_ALLOWED', 'Đặt bàn này không thể hủy ở trạng thái hiện tại.');
        }

        finishCancellation.run(now.getTime(), row.code);
        return publicReservation({ ...row, status: 'canceled' }, now);
      });
    }

    let closed = false;
    return {
      getConfig,
      create,
      lookup,
      cancel,
      close() {
        if (closed) return;
        db.close();
        closed = true;
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
