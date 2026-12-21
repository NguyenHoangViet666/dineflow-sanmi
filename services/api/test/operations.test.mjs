import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.mjs';
import { createOperationsService } from '../src/operations.mjs';
import { createReservationService } from '../src/reservations.mjs';
import { createTestDatabase } from './mysql-fixture.mjs';

const start = '2026-12-04T10:55:00Z';
const date = '2026-12-04';
const password = 'Test-SANMI-Password';
const waiterId = 'demo-waiter';
const customer = { name: 'Khách kiểm thử', phone: '0901234567', date, time: '18:00', guests: 2 };

async function fixture(t, { demoPassword = password, tables } = {}) {
  let now = new Date(start);
  const clock = () => now;
  const { database, connect } = await createTestDatabase(t, { tables });

  async function serve(connection) {
    const reservations = await createReservationService({ database: connection, clock });
    const operations = await createOperationsService({ database: connection, clock, demoPassword });
    const server = createApp({ reservations, operations });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));

    return async (path, { method = 'GET', body, token, key, origin } = {}) => {
      const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/v1' + path, {
        method,
        headers: {
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(key ? { 'Idempotency-Key': key } : {}),
          ...(origin ? { Origin: origin } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = response.status === 204 ? undefined : await response.json();
      return { status: response.status, data, headers: response.headers };
    };
  }

  const api = await serve(database);

  async function login(username) {
    const auth = await api('/auth/login', { method: 'POST', body: { username, password } });
    assert.equal(auth.status, 200);
    assert.equal(auth.data.token.length, 43);
    return auth.data.token;
  }

  async function book(booking = customer, key = 'week3-test') {
    const result = await api('/reservations', { method: 'POST', body: booking, key });
    assert.equal(result.status, 201, JSON.stringify(result.data));
    return result.data.reservation;
  }

  return {
    api, login, book, database,
    async peer() { return serve(await connect()); },
    setTime(value) { now = new Date(value); },
  };
}

test('FR-ADM-001: employee auth enforces role, expiration and logout', async t => {
  const { api, login, database, setTime } = await fixture(t);
  assert.equal((await api('/reception/overview')).status, 401);
  const waiter = await login(' WAITER ');
  assert.equal((await api('/reception/overview', { token: waiter })).status, 403);
  assert.ok(!await database.get('SELECT 1 FROM employee_tokens WHERE token_hash = ?', [waiter]));
  const waiterHash = createHash('sha256').update(waiter).digest('hex');
  assert.ok(await database.get('SELECT 1 FROM employee_tokens WHERE token_hash = ?', [waiterHash]));
  const receptionist = await login('receptionist');
  assert.equal((await api('/waiter/sessions', { token: receptionist })).status, 403);
  assert.equal((await api('/auth/logout', { method: 'POST', token: waiter })).status, 204);
  assert.equal((await api('/waiter/sessions', { token: waiter })).status, 401);
  setTime('2026-12-04T22:55:00Z');
  assert.equal((await api('/reception/overview', { token: receptionist })).status, 401);
});

test('FR-ADM-004: five bad credentials persist a fifteen-minute lock', async t => {
  const { api, peer, login, database, setTime } = await fixture(t);
  const otherApi = await peer();
  const attempts = await Promise.all([api, otherApi, api, otherApi, api].map(client =>
    client('/auth/login', { method: 'POST', body: { username: 'waiter', password: 'incorrect' } }),
  ));
  assert.deepEqual(attempts.map(response => response.status).sort(), [401, 401, 401, 401, 423]);
  const response = await api('/auth/login', { method: 'POST', body: { username: 'waiter', password } });
  assert.equal(response.data.error.code, 'ACCOUNT_LOCKED');
  setTime('2026-12-04T11:10:00Z');
  await login('waiter');
  assert.equal((await database.get("SELECT failed_attempts FROM employees WHERE username = 'waiter'")).failed_attempts, 0);
});

test('FR-ADM-003: a flagged or disabled account cannot enter protected routes', async t => {
  const { api, login, database } = await fixture(t);
  const token = await login('waiter');
  await database.run("UPDATE employees SET must_change_password = 1 WHERE username = 'waiter'");
  assert.equal((await api('/waiter/sessions', { token })).status, 401);
  const response = await api('/auth/login', { method: 'POST', body: { username: 'waiter', password } });
  assert.equal(response.status, 403);
  assert.equal(response.data.error.code, 'PASSWORD_CHANGE_REQUIRED');
  await database.run("UPDATE employees SET must_change_password = 0, active = 0 WHERE username = 'waiter'");
  assert.equal((await api('/auth/login', { method: 'POST', body: { username: 'waiter', password } })).status, 401);
});

test('FR-ADM-002: demo accounts are created only through explicit configuration', async t => {
  const { api, database } = await fixture(t, { demoPassword: '' });
  assert.equal((await database.get('SELECT COUNT(*) AS total FROM employees')).total, 0);
  assert.equal((await api('/auth/login', { method: 'POST', body: { username: 'waiter', password } })).status, 401);
});

test('AC-SRS-003 and AC-SRS-013: concurrent check-in creates one assigned session and waiter visibility follows assignment', async t => {
  const { api, peer, book, database, login } = await fixture(t);
  const otherApi = await peer();
  const reservation = await book();
  const receptionist = await login('receptionist');
  const anotherReceptionist = await login('receptionist');
  const waiter = await login('waiter');
  const waiter2 = await login('waiter2');
  const pending = await api('/reception/overview', { token: receptionist });
  assert.equal(pending.data.reservations[0].code, reservation.code);
  assert.equal(pending.data.reservations[0].phone, undefined);
  const opening = (client, token) => client('/reception/check-in', {
    method: 'POST', body: { reservationCode: reservation.code, guests: 2, waiterId }, token,
  });
  const results = await Promise.all([opening(api, receptionist), opening(otherApi, anotherReceptionist)]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  const { session } = results[0].data;
  assert.deepEqual(results[1].data.session, session);
  assert.equal(session.tableCode, 'B01');
  assert.equal(session.waiter.id, waiterId);
  assert.equal((await database.get('SELECT COUNT(*) AS total FROM dining_sessions')).total, 1);
  assert.equal((await database.get("SELECT COUNT(*) AS total FROM staff_actions WHERE action = 'check-in'")).total, 1);
  assert.deepEqual((await api('/waiter/sessions', { token: waiter })).data.sessions, [session]);
  assert.deepEqual((await api('/waiter/sessions', { token: waiter2 })).data.sessions, []);
  assert.equal((await api('/waiter/sessions/' + session.id, { token: waiter2 })).status, 404);
  const checkedIn = await api('/reservations/lookup', { method: 'POST', body: { code: reservation.code, phone: customer.phone } });
  assert.equal(checkedIn.data.reservation.status, 'checked-in');
  const reassigned = await api('/reception/sessions/' + session.id + '/assignment', {
    method: 'PATCH', body: { waiterId: 'demo-waiter-2' }, token: receptionist,
  });
  assert.equal(reassigned.status, 200);
  assert.equal((await api('/waiter/sessions/' + session.id, { token: waiter })).status, 404);
  assert.deepEqual((await api('/waiter/sessions/' + session.id, { token: waiter2 })).data.session, reassigned.data.session);
});

test('FR-TAB-003: growth reallocates only to a sufficient free table and invalid assignments roll back', async t => {
  const { api, book, database, login } = await fixture(t);
  const reservation = await book();
  const token = await login('receptionist');
  const args = { reservationCode: reservation.code, guests: 5, waiterId };
  const request = body => api('/reception/check-in', { method: 'POST', body, token });
  const tooSmall = await request({ ...args, tableCode: 'B01' });
  assert.equal(tooSmall.status, 409);
  assert.equal(tooSmall.data.error.code, 'TABLE_UNAVAILABLE');
  const wrongRole = await request({ ...args, waiterId: 'demo-reception' });
  assert.equal(wrongRole.data.error.code, 'WAITER_UNAVAILABLE');
  assert.equal((await database.get('SELECT COUNT(*) AS total FROM dining_sessions')).total, 0);
  const opened = await request(args);
  assert.equal(opened.status, 201);
  assert.equal(opened.data.session.tableCode, 'B05');
  assert.equal(opened.data.session.guests, 5);
});

test('FR-TAB-002 and FR-TAB-004: walk-in skips reservations, deduplicates, and rejects simultaneous opens of one table', async t => {
  const { api, peer, book, login } = await fixture(t);
  const otherApi = await peer();
  await book();
  const token = await login('receptionist');
  const request = (body, key, client = api) => client('/reception/walk-ins', { method: 'POST', body, key, token });
  const body = { guests: 2, waiterId };
  const opened = await request(body, 'walk-first');
  assert.equal(opened.status, 201);
  assert.equal(opened.data.session.tableCode, 'B02');
  assert.deepEqual((await request(body, 'walk-first')).data, opened.data);
  assert.equal((await request({ ...body, guests: 3 }, 'walk-first')).data.error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal((await request({ ...body, tableCode: 'B01' }, 'walk-reserved')).data.error.code, 'TABLE_UNAVAILABLE');
  const contested = { ...body, tableCode: 'B03' };
  const results = await Promise.all([request(contested, 'concurrent-a'), request(contested, 'concurrent-b', otherApi)]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
});

test('FR-RES-007: late reservations retain their table until an audited receptionist decision', async t => {
  const { api, book, database, login, setTime } = await fixture(t);
  const reservation = await book();
  const token = await login('receptionist');
  const decide = (decision, reason) => api('/reception/reservations/' + reservation.code + '/late-decision', {
    method: 'POST', body: { decision, reason }, token,
  });
  assert.equal((await decide('hold', 'Khách gọi báo đang tới')).status, 409);
  setTime('2026-12-04T13:00:00Z');
  const overview = await api('/reception/overview', { token });
  assert.equal(overview.data.reservations[0].status, 'needs-attention');
  assert.equal(overview.data.tables[0].status, 'reserved');
  assert.equal((await decide('hold', 'Khách gọi báo đang tới')).data.reservation.lateDecision, 'hold');
  assert.equal((await decide('cancel', 'Khách xác nhận không đến')).data.reservation.status, 'canceled');
  assert.equal((await decide('cancel', 'Khách xác nhận không đến')).status, 200);
  assert.equal((await api('/reception/overview', { token })).data.tables[0].status, 'available');
  const actions = await database.all('SELECT actor_id, action, details_json FROM staff_actions ORDER BY id');
  assert.deepEqual(actions.map(row => row.action), ['late-hold', 'late-cancel']);
  assert.equal(actions[1].actor_id, 'demo-reception');
  const details = actions[1].details_json;
  assert.equal((typeof details === 'string' ? JSON.parse(details) : details).reason, 'Khách xác nhận không đến');
});

test('FR-RES-008: Web and Mobile share lookup and cancellation in both directions', async t => {
  const { api } = await fixture(t);
  const web = 'http://127.0.0.1:5173';
  const mobileWeb = 'http://127.0.0.1:8082';
  for (const [first, second, key] of [[web, mobileWeb, 'from-web'], [mobileWeb, web, 'from-mobile']]) {
    const created = await api('/reservations', { method: 'POST', body: customer, key, origin: first });
    assert.equal(created.status, 201);
    const { code } = created.data.reservation;
    const body = { code, phone: customer.phone };
    const loaded = await api('/reservations/lookup', { method: 'POST', body, origin: second });
    assert.equal(loaded.headers.get('Access-Control-Allow-Origin'), second);
    assert.equal(loaded.data.reservation.status, 'confirmed');
    assert.equal((await api('/reservations/lookup', { method: 'POST', body: { code, phone: '0900000000' }, origin: second })).status, 404);
    assert.equal((await api('/reservations/cancel', { method: 'POST', body, origin: second })).data.reservation.status, 'canceled');
    assert.equal((await api('/reservations/lookup', { method: 'POST', body, origin: first })).data.reservation.status, 'canceled');
  }
});

test('MySQL migrations and demo seed can reopen concurrently without duplicate rows or lost sessions', async t => {
  const { api, book, database, login, peer } = await fixture(t);
  const reservation = await book();
  const receptionist = await login('receptionist');
  const waiter = await login('waiter');
  const opened = await api('/reception/check-in', {
    method: 'POST', token: receptionist, body: { reservationCode: reservation.code, guests: 2, waiterId },
  });
  assert.equal(opened.status, 201);

  const migrations = await database.all('SELECT name FROM schema_migrations ORDER BY name');
  assert.ok(migrations.length);
  const [firstPeer, secondPeer] = await Promise.all([peer(), peer()]);
  assert.deepEqual(await database.all('SELECT name FROM schema_migrations ORDER BY name'), migrations);
  assert.equal((await database.get('SELECT COUNT(*) AS total FROM employees')).total, 7);
  const lookup = await firstPeer('/reservations/lookup', {
    method: 'POST', body: { code: reservation.code, phone: customer.phone },
  });
  assert.equal(lookup.data.reservation.status, 'checked-in');
  const detail = await secondPeer('/waiter/sessions/' + opened.data.session.id, { token: waiter });
  assert.deepEqual(detail.data, opened.data);
});

test('booking and walk-in through separate MySQL pools cannot overlap on the last table', async t => {
  const { api, peer, database, login } = await fixture(t, { tables: [{ code: 'B01', capacity: 2 }] });
  const otherApi = await peer();
  const token = await login('receptionist');
  const results = await Promise.all([
    api('/reservations', { method: 'POST', body: customer, key: 'contended-booking' }),
    otherApi('/reception/walk-ins', {
      method: 'POST', body: { guests: 2, tableCode: 'B01', waiterId }, token, key: 'contended-walk-in',
    }),
  ]);
  assert.deepEqual(results.map(response => response.status).sort(), [201, 409]);
  const reservations = await database.get('SELECT COUNT(*) AS total FROM reservations');
  const sessions = await database.get('SELECT COUNT(*) AS total FROM dining_sessions');
  assert.equal(reservations.total + sessions.total, 1);
});

test('W5-01 NFR-SEC-003 restore from the server without returning a credential or extending the session', async t => {
  const { api, login, setTime } = await fixture(t);
  const token = await login('waiter');
  assert.equal((await api('/auth/session')).status, 401);
  setTime('2026-12-04T22:54:59Z');
  const current = await api('/auth/session', { token });
  assert.equal(current.status, 200);
  assert.equal(current.headers.get('cache-control'), 'no-store');
  assert.deepEqual(current.data, {
    employee: { id: 'demo-waiter', name: 'Bồi bàn An', role: 'waiter' },
    expiresAt: '2026-12-04T22:55:00.000Z',
  });
  setTime('2026-12-04T22:55:00Z');
  assert.equal((await api('/auth/session', { token })).status, 401);
});

test('W5-02 FR-ADM-003 mandatory password replacement revokes every previous session and logs no secrets', async t => {
  const { api, database, login } = await fixture(t);
  const tokens = [await login('waiter'), await login('waiter')];
  const other = await login('waiter2');
  await database.run("UPDATE employees SET must_change_password=1 WHERE id='demo-waiter'");
  const before = await database.get("SELECT password_salt FROM employees WHERE id='demo-waiter'");
  const body = { username: 'waiter', password, newPassword: 'Local-Change-Test-230' };
  assert.equal((await api('/auth/session', { token: tokens[0] })).status, 401);
  const result = await api('/auth/change-password', { method: 'POST', body });
  assert.deepEqual(result.data, { changed: true });
  for (const token of tokens) assert.equal((await api('/auth/session', { token })).status, 401);
  assert.equal((await api('/auth/session', { token: other })).status, 200);
  const row = await database.get("SELECT * FROM employees WHERE id='demo-waiter'");
  assert.notEqual(row.password_salt, before.password_salt);
  assert.equal(row.must_change_password, 0);
  assert.equal(row.password_hash.length, 128);
  const actions = await database.all("SELECT actor_id,details_json FROM staff_actions WHERE action='change-password'");
  assert.equal(actions.length, 1);
  assert.equal(actions[0].actor_id, waiterId);
  const audit = actions[0].details_json;
  assert.deepEqual(typeof audit === 'string' ? JSON.parse(audit) : audit, { employeeId: waiterId, required: true });
  assert.equal((await api('/auth/login', { method:'POST', body })).status, 401);
  const signedIn = await api('/auth/login', { method:'POST', body:{ username:body.username, password:body.newPassword } });
  assert.equal(signedIn.status, 200);
});

test('W5-03 FR-ADM-003 reject missing, short, reused and oversized replacements without changing credentials', async t => {
  const { api, login, database } = await fixture(t);
  for (const newPassword of [undefined, '       short', password, 'a'.repeat(129)]) {
    const result = await api('/auth/change-password', { method:'POST', body:{ username:'waiter', password, newPassword } });
    assert.equal(result.status, 400);
  }
  assert.equal((await database.get("SELECT COUNT(*) n FROM staff_actions WHERE action='change-password'")).n, 0);
  await login('waiter');
});

test('W5-04 FR-ADM-004 login and password change share the lock, existing session stays revoked after unlock', async t => {
  const { api, login, setTime } = await fixture(t);
  const token = await login('waiter');
  const body = { username:'waiter', password:'incorrect', newPassword:'Test-Only-Change-123' };
  for (let i = 0; i < 5; i++) {
    const result = await api(i % 2 ? '/auth/login' : '/auth/change-password', { method:'POST', body });
    assert.equal(result.status, i === 4 ? 423 : 401);
  }
  assert.equal((await api('/auth/session', { token })).status, 401);
  assert.equal((await api('/auth/change-password', { method:'POST', body:{ ...body, password } })).status, 423);
  setTime('2026-12-04T11:10:00Z');
  assert.equal((await api('/auth/session', { token })).status, 401);
  await login('waiter');
});

test('W5-05 FR-ADM-003 concurrent replacement uses the current password once', async t => {
  const { api, peer, database } = await fixture(t);
  const clients = [api, await peer()];
  const results = await Promise.all(clients.map((client, index) => client('/auth/change-password', {
    method:'POST', body:{ username:'waiter', password, newPassword:'W5-new-password-' + index },
  })));
  assert.deepEqual(results.map(r => r.status).sort(), [200,401]);
  assert.equal((await database.get("SELECT COUNT(*) n FROM staff_actions WHERE action='change-password'")).n, 1);
});
