import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';

import { createApp } from '../src/app.mjs';
import { createReservationService } from '../src/reservations.mjs';
import { createTestDatabase } from './mysql-fixture.mjs';

const route = '/api/v1/reservations';
const initialTime = '2026-11-20T02:00:00Z';
const booking = {
  name: 'Nguyễn Văn An',
  phone: '0901234567',
  date: '2026-11-21',
  time: '18:00',
  guests: 8,
};

async function withServer(t, run, { database, clock = () => new Date(initialTime) } = {}) {
  const activeDatabase = database ?? (await createTestDatabase(t)).database;
  const reservations = createReservationService({ database: activeDatabase, clock });
  const server = createApp({ reservations });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    await run(`http://127.0.0.1:${server.address().port}`, activeDatabase);
  } finally {
    await new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
}

async function send(base, path, options) {
  const response = await fetch(base + path, {
    signal: AbortSignal.timeout(5000),
    ...options,
  });
  return { status: response.status, body: await response.json() };
}

function post(base, path, body, headers) {
  return send(base, path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

function create(base, key, body = booking) {
  return post(base, route, body, { 'Idempotency-Key': key });
}

function expectError(response, status, code) {
  assert.equal(response.status, status, JSON.stringify(response.body));
  assert.deepEqual(Object.keys(response.body), ['error']);
  assert.equal(typeof response.body.error.code, 'string');
  assert.equal(typeof response.body.error.message, 'string');
  assert.ok(response.body.error.message.trim());
  if (code) assert.equal(response.body.error.code, code);
}

test('reservation config exposes the dining policy and a usable booking window', async t => {
  await withServer(t, async base => {
    const config = await send(base, route + '/config');
    assert.equal(config.status, 200);
    assert.equal(config.body.timeZone, 'Asia/Ho_Chi_Minh');
    assert.match(config.body.minDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(config.body.maxDate, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(config.body.minDate <= booking.date && booking.date <= config.body.maxDate);
    assert.ok(config.body.timeSlots.includes(booking.time));
    assert.deepEqual(config.body.serviceHours, [
      { opens: '11:30', closes: '15:30' },
      { opens: '17:30', closes: '22:00' },
    ]);
    assert.equal(config.body.maxGuests, 8);
    assert.equal(config.body.serviceMinutes, 90);
    assert.equal(config.body.cleanupMinutes, 15);
    assert.equal(config.body.lateMinutes, 15);
  });
});

test('AC-SRS-021 reserves and verifies lookup without exposing internal fields', async t => {
  await withServer(t, async base => {
    const created = await create(base, 'create-reservation-details', {
      ...booking,
      phone: '+84 901 234 567',
    });
    assert.equal(created.status, 201);
    const { reservation } = created.body;
    assert.equal(typeof reservation.code, 'string');
    assert.ok(reservation.code);
    assert.deepEqual(reservation, {
      ...booking,
      code: reservation.code,
      status: 'confirmed',
      lateMinutes: 15,
    });

    const lookup = await post(base, route + '/lookup', {
      code: reservation.code,
      phone: booking.phone,
    });
    assert.equal(lookup.status, 200);
    assert.deepEqual(lookup.body, { reservation });

    const wrongCode = reservation.code.slice(0, -1) + (reservation.code.endsWith('A') ? 'B' : 'A');
    for (const action of ['lookup', 'cancel']) {
      const unknown = await post(base, `${route}/${action}`, {
        code: wrongCode,
        phone: booking.phone,
      });
      const wrongPhone = await post(base, `${route}/${action}`, {
        code: reservation.code,
        phone: '0911234567',
      });
      expectError(unknown, 404, 'NOT_FOUND');
      assert.deepEqual(wrongPhone, unknown);
    }
  });
});

test('FR-RES-003 allocates enough-capacity tables without wasting larger ones', async t => {
  await withServer(t, async (base, database) => {
    const parties = [2, 2, 4, 4, 6, 8];
    const results = await Promise.all(parties.map((guests, index) =>
      create(base, `capacity-check-${index}`, {
        ...booking,
        phone: `090123450${index}`,
        guests,
      }),
    ));
    assert.deepEqual(results.map(result => result.status), parties.map(() => 201));
    assert.equal(new Set(results.map(result => result.body.reservation.code)).size, parties.length);
    const assignments = await database.all('SELECT table_code, guests FROM reservations ORDER BY table_code');
    assert.deepEqual(assignments.map(row => [row.table_code, row.guests]), [
      ['B01', 2], ['B02', 2], ['B03', 4], ['B04', 4], ['B05', 6], ['B06', 8],
    ]);
    expectError(await create(base, 'no-capacity-remains'), 409, 'NO_TABLE');
  });
});

test('AC-SRS-002 contention leaves one winner and the cleanup interval blocks overlap', async t => {
  await withServer(t, async base => {
    const attempts = await Promise.all([
      create(base, 'overlap-first-party'),
      create(base, 'overlap-second-party', { ...booking, phone: '0911234567' }),
    ]);
    assert.deepEqual(attempts.map(result => result.status).sort(), [201, 409]);
    const rejected = attempts.find(result => result.status === 409);
    expectError(rejected, 409, 'NO_TABLE');

    const cleaning = await create(base, 'overlap-while-cleaning', { ...booking, time: '19:30' });
    expectError(cleaning, 409, 'NO_TABLE');

    const afterCleanup = await create(base, 'after-cleanup-window', { ...booking, time: '20:00' });
    assert.equal(afterCleanup.status, 201);
  });
});

test('AC-SRS-023 retries return the original booking and reject changed contents', async t => {
  await withServer(t, async base => {
    const key = 'same-client-request-key';
    const attempts = await Promise.all([create(base, key), create(base, key)]);
    assert.deepEqual(attempts.map(result => result.status).sort(), [200, 201]);
    assert.deepEqual(attempts[0].body.reservation, attempts[1].body.reservation);

    const conflictingReplay = await create(base, key, { ...booking, guests: 7 });
    expectError(conflictingReplay, 409, 'IDEMPOTENCY_CONFLICT');
    expectError(await create(base, 'an-independent-request'), 409, 'NO_TABLE');

    const smallBooking = { ...booking, guests: 2 };
    const lower = await create(base, 'case-sensitive-key', smallBooking);
    const upper = await create(base, 'CASE-SENSITIVE-KEY', smallBooking);
    assert.deepEqual([lower.status, upper.status], [201, 201]);
    assert.notEqual(lower.body.reservation.code, upper.body.reservation.code);
  });
});

test('FR-RES-005 cancellation releases the slot and can safely be repeated', async t => {
  await withServer(t, async base => {
    const created = await create(base, 'reserve-before-cancel');
    assert.equal(created.status, 201);
    const credentials = { code: created.body.reservation.code, phone: booking.phone };

    const cancel = await post(base, route + '/cancel', credentials);
    assert.equal(cancel.status, 200);
    assert.equal(cancel.body.reservation.status, 'canceled');

    const replacement = await create(base, 'replace-cancelled-booking');
    assert.equal(replacement.status, 201);
    assert.notEqual(replacement.body.reservation.code, credentials.code);

    const repeated = await post(base, route + '/cancel', credentials);
    assert.deepEqual(repeated, cancel);
    expectError(await create(base, 'replacement-still-blocks'), 409, 'NO_TABLE');

    const lookup = await post(base, route + '/lookup', credentials);
    assert.deepEqual(lookup, cancel);
  });
});

test('FR-RES-007 a late booking needs reception attention and still holds the table', async t => {
  let now = initialTime;
  await withServer(t, async base => {
    const original = await create(base, 'late-guest-booking');
    assert.equal(original.status, 201);
    const credentials = { code: original.body.reservation.code, phone: booking.phone };

    now = '2026-11-21T11:15:00Z'; // 18:15 at SANMI
    const atThreshold = await post(base, route + '/lookup', credentials);
    assert.equal(atThreshold.body.reservation.status, 'confirmed');

    now = '2026-11-21T11:16:00Z';
    const late = await post(base, route + '/lookup', credentials);
    assert.equal(late.status, 200);
    assert.equal(late.body.reservation.status, 'needs-attention');

    const overlapping = await create(base, 'late-guest-still-holds', { ...booking, time: '18:30' });
    expectError(overlapping, 409, 'NO_TABLE');
  }, { clock: () => new Date(now) });
});

test('FR-RES-005 rejects cancellation after check-in or a no-show', async t => {
  await withServer(t, async (base, database) => {
    for (const [index, status] of ['checked-in', 'no-show'].entries()) {
      const created = await create(base, `terminal-booking-${index}`, {
        ...booking,
        time: index ? '20:00' : booking.time,
      });
      assert.equal(created.status, 201);
      const { code, phone } = created.body.reservation;

      // The guest-facing slice does not expose staff status changes.
      const result = await database.run('UPDATE reservations SET status = ? WHERE code = ?', [status, code]);
      assert.equal(result.affectedRows, 1);

      const cancel = await post(base, route + '/cancel', { code, phone });
      expectError(cancel, 409, 'CANCEL_NOT_ALLOWED');
      const lookup = await post(base, route + '/lookup', { code, phone });
      assert.equal(lookup.status, 200);
      assert.equal(lookup.body.reservation.status, status);
    }
  });
});

test('reservation and replay state survive shutdown and reopening the database', async t => {
  const { database, reopen } = await createTestDatabase(t);

  let reservation;
  const key = 'persisted-client-request';
  await withServer(t, async base => {
    const created = await create(base, key);
    assert.equal(created.status, 201);
    reservation = created.body.reservation;
  }, { database });
  const reopened = await reopen();
  await withServer(t, async base => {
    const lookup = await post(base, route + '/lookup', {
      code: reservation.code,
      phone: booking.phone,
    });
    assert.deepEqual(lookup, { status: 200, body: { reservation } });

    const replay = await create(base, key);
    assert.equal(replay.status, 200);
    assert.deepEqual(replay.body.reservation, reservation);
    expectError(await create(base, 'persisted-table-occupied'), 409, 'NO_TABLE');
  }, { database: reopened });
});

test('validates the reservation JSON, request key, contact, date, time, and guest count', async t => {
  await withServer(t, async base => {
    expectError(await post(base, route, booking), 400);
    expectError(await create(base, '', booking), 400);
    expectError(await create(base, 'one-key, another-key', booking), 400);
    expectError(await send(base, route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-malformed-json' },
      body: '{',
    }), 400);
    expectError(await create(base, 'key-non-object', []), 400);
    expectError(await send(base, route, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'Idempotency-Key': 'key-wrong-content-type' },
      body: JSON.stringify(booking),
    }), 415, 'UNSUPPORTED_MEDIA_TYPE');

    const invalid = [
      { name: '' }, { phone: 'not a phone' }, { date: '2026-02-30' },
      { date: '2026-11-19' }, { date: '2100-01-01' },
      { time: '01:00' }, { guests: 0 }, { guests: 9 }, { guests: 2.5 },
    ];
    for (const [index, fields] of invalid.entries()) {
      expectError(await create(base, `invalid-request-${index}`, { ...booking, ...fields }), 400);
    }
    assert.equal((await create(base, 'valid-after-invalid-requests')).status, 201);
  });
});

test('the local browser reservation preflight permits JSON and the idempotency header', async t => {
  await withServer(t, async base => {
    const origin = 'http://localhost:5173';
    const response = await fetch(base + route, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,idempotency-key',
      },
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
    assert.match(response.headers.get('Access-Control-Allow-Methods') ?? '', /\bPOST\b/i);
    assert.match(response.headers.get('Access-Control-Allow-Headers') ?? '', /\bContent-Type\b/i);
    assert.match(response.headers.get('Access-Control-Allow-Headers') ?? '', /\bIdempotency-Key\b/i);
  });
});
