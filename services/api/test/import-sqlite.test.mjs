import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { importSqlite } from '../scripts/import-sqlite.mjs';
import { createReservationService } from '../src/reservations.mjs';
import { createTestDatabase } from './mysql-fixture.mjs';

const booking = {
  name: 'Khách từ SQLite', phone: '0901234567', date: '2026-12-08', time: '18:30', guests: 2,
};
const key = 'Legacy-request';
const code = 'SM-LEGACY1';
const now = new Date('2026-12-08T05:00:00Z');
const startsAt = Date.parse('2026-12-08T18:30:00+07:00');

function createSource(t, { withOperations = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'sanmi-sqlite-import-'));
  const path = join(dir, 'source.sqlite');
  t.after(() => rmSync(dir, { recursive: true }));
  const source = new DatabaseSync(path);
  try {
    source.exec('CREATE TABLE schema_migrations (name TEXT PRIMARY KEY) STRICT');
    source.exec(readFileSync(new URL('../src/migrations/001-reservations.sql', import.meta.url), 'utf8'));
    source.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run('001-reservations');
    source.prepare('INSERT INTO dining_tables (code, capacity) VALUES (?, ?)').run('B07', 2);
    source.prepare(`
      INSERT INTO reservations (code, name, phone, date, time, guests, table_code, status, starts_at_ms,
        occupied_until_ms, service_minutes, cleanup_minutes, late_minutes, created_at_ms, request_key, request_hash)
      VALUES (?, ?, ?, ?, ?, ?, 'B07', 'confirmed', ?, ?, 90, 15, 15, ?, ?, ?)
    `).run(code, booking.name, booking.phone, booking.date, booking.time, booking.guests, startsAt,
      startsAt + 105 * 60000, now.getTime(), key, createHash('sha256').update(JSON.stringify(booking)).digest('hex'));
    if (withOperations) {
      source.exec(readFileSync(new URL('../src/migrations/002-operations.sql', import.meta.url), 'utf8'));
      source.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run('002-operations');
      source.prepare(`
        INSERT INTO employees (id, username, name, role, password_hash, password_salt)
        VALUES ('legacy-waiter', 'legacy-waiter', 'Bồi bàn cũ', 'waiter', ?, ?)
      `).run('1'.repeat(128), '2'.repeat(32));
      source.prepare(`
        INSERT INTO dining_sessions (id, table_code, starts_at_ms, guests, waiter_id, reservation_code)
        VALUES (7, 'B07', ?, 2, 'legacy-waiter', ?)
      `).run(startsAt, code);
      source.prepare(`
        INSERT INTO staff_actions (id, actor_id, action, session_id, reservation_code, details_json, occurred_at_ms)
        VALUES (3, 'legacy-waiter', 'assign', 7, ?, '{"source":"legacy"}', ?)
      `).run(code, startsAt);
    }
  } finally {
    source.close();
  }
  return path;
}

test('SQLite 001 imports into MySQL, keeping existing reservation codes and idempotency', async t => {
  const path = createSource(t);
  const snapshot = readFileSync(path);
  const { database } = await createTestDatabase(t);
  const counts = await importSqlite(path, database);
  assert.deepEqual(counts, {
    dining_tables: 1, reservations: 1, employees: 0, employee_tokens: 0, dining_sessions: 0, staff_actions: 0,
  });
  assert.deepEqual(readFileSync(path), snapshot);
  const reservations = createReservationService({ database, clock: () => now });
  const found = await reservations.lookup({ code, phone: booking.phone });
  assert.equal(found.name, booking.name);
  assert.equal(found.date, booking.date);
  assert.deepEqual(await reservations.create(booking, key), { reservation: found, replayed: true });
  await assert.rejects(importSqlite(path, database), /đã có dữ liệu/);
  assert.equal((await database.get('SELECT COUNT(*) AS count FROM reservations')).count, 1);
});

test('SQLite 002 import preserves operational links and rolls back incompatible data', async t => {
  const path = createSource(t, { withOperations: true });
  const { database } = await createTestDatabase(t);
  const source = new DatabaseSync(path);
  source.prepare('UPDATE staff_actions SET action = ?').run('x'.repeat(60));
  await assert.rejects(importSqlite(path, database), { code: 'ER_DATA_TOO_LONG' });
  assert.equal((await database.get('SELECT COUNT(*) AS count FROM employees')).count, 0);
  assert.equal((await database.get('SELECT COUNT(*) AS count FROM reservations')).count, 0);
  assert.equal((await database.get('SELECT COUNT(*) AS count FROM dining_tables')).count, 6);
  source.prepare("UPDATE staff_actions SET action = 'assign'").run();
  source.close();
  const counts = await importSqlite(path, database);
  assert.equal(counts.dining_sessions, 1);
  assert.equal(counts.staff_actions, 1);
  const session = await database.get('SELECT waiter_id, reservation_code, active_table_code FROM dining_sessions WHERE id = 7');
  assert.deepEqual(session, { waiter_id: 'legacy-waiter', reservation_code: code, active_table_code: 'B07' });
  const action = await database.get('SELECT details_json FROM staff_actions WHERE id = 3');
  assert.deepEqual(JSON.parse(action.details_json), { source: 'legacy' });
  const incomplete = new DatabaseSync(path);
  try {
    incomplete.exec('DROP TABLE staff_actions');
  } finally {
    incomplete.close();
  }
  // Reopen a fresh destination so this failure is specifically a damaged 002 source.
  const fresh = await createTestDatabase(t);
  await assert.rejects(importSqlite(path, fresh.database), /thiếu bảng DineFlow: staff_actions/);
});
