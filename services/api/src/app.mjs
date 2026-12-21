import { createServer } from 'node:http';

const allowedOrigins = new Set([
  'http://localhost:5173', 'http://localhost:5174', 'http://localhost:8081', 'http://localhost:8082',
  'http://127.0.0.1:5173', 'http://127.0.0.1:5174', 'http://127.0.0.1:8081', 'http://127.0.0.1:8082'
]);

const reservationRoot = '/api/v1/reservations';
const reservationMethods = new Map([
  [reservationRoot + '/config', 'GET'],
  [reservationRoot, 'POST'],
  [reservationRoot + '/lookup', 'POST'],
  [reservationRoot + '/cancel', 'POST']
]);


class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(body));
}

function readJson(req, maxBodyBytes = 16 * 1024) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
    req.resume();
    throw new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Gửi dữ liệu ở định dạng JSON.');
  }
  const tooLarge = () => new HttpError(413, 'BODY_TOO_LARGE', 'Dữ liệu vượt quá giới hạn.');
  if (Number(req.headers['content-length']) > maxBodyBytes) {
    req.resume();
    throw tooLarge();
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let bytes = 0;
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes > maxBodyBytes) {
        chunks.length = 0;
        reject(tooLarge());
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (bytes > maxBodyBytes) return;
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (value === null || typeof value !== 'object' || Array.isArray(value)) {
          throw new Error('Expected object');
        }
        resolve(value);
      } catch {
        reject(new HttpError(400, 'INVALID_INPUT', 'Nội dung JSON không hợp lệ.'));
      }
    });
    req.once('error', reject);
    req.once('aborted', () => reject(new HttpError(400, 'INVALID_INPUT', 'Yêu cầu bị gián đoạn.')));
  });
}

async function serveReservation(req, res, path, reservations) {
  const method = reservationMethods.get(path);
  if (req.method !== method) {
    res.setHeader('Allow', method + ', OPTIONS');
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Phương thức yêu cầu không hợp lệ.');
  }
  if (method === 'GET') return send(res, 200, await reservations.getConfig());

  const payload = await readJson(req);
  if (path === reservationRoot) {
    const { reservation, replayed } = await reservations.create(payload, req.headers['idempotency-key']);
    return send(res, replayed ? 200 : 201, { reservation });
  }
  const reservation = await (path.endsWith('/cancel')
    ? reservations.cancel(payload)
    : reservations.lookup(payload));
  return send(res, 200, { reservation });
}

function operationsRoutes(operations) {
  if (!operations) return [];
  return [
    { path: /^\/api\/v1\/auth\/login$/, method: 'POST', body: true, result: async ({ payload }) => [200, await operations.auth.login(payload)] },
    { path: /^\/api\/v1\/auth\/session$/, method: 'GET', result: async ({ req }) =>
      [200, await operations.auth.session(req.headers.authorization)] },
    { path: /^\/api\/v1\/auth\/change-password$/, method: 'POST', body: true, result: async ({ payload }) =>
      [200, await operations.auth.changePassword(payload)] },
    { path: /^\/api\/v1\/auth\/logout$/, method: 'POST', result: async ({ req }) => {
      await operations.auth.logout(req.headers.authorization);
      return [204];
    } },
    { path: /^\/api\/v1\/reception\/overview$/, method: 'GET', role: 'receptionist', result: async ({ url }) =>
      [200, await operations.overview(url.searchParams.get('date'))] },
    { path: /^\/api\/v1\/reception\/check-in$/, method: 'POST', role: 'receptionist', body: true, result: async ({ employee, payload }) => {
      const { session, replayed } = await operations.checkIn(payload, employee.id);
      return [replayed ? 200 : 201, { session }];
    } },
    { path: /^\/api\/v1\/reception\/walk-ins$/, method: 'POST', role: 'receptionist', body: true, result: async ({ req, employee, payload }) => {
      const { session, replayed } = await operations.walkIn(payload, req.headers['idempotency-key'], employee.id);
      return [replayed ? 200 : 201, { session }];
    } },
    { path: /^\/api\/v1\/reception\/reservations\/([A-Za-z0-9-]+)\/late-decision$/, method: 'POST', role: 'receptionist', body: true,
      result: async ({ employee, payload, parameter }) => [200, { reservation: await operations.lateDecision(parameter, payload, employee.id) }] },
    { path: /^\/api\/v1\/reception\/sessions\/([0-9]+)\/assignment$/, method: 'PATCH', role: 'receptionist', body: true,
      result: async ({ employee, payload, parameter }) => [200, { session: await operations.assign(sessionId(parameter), payload, employee.id) }] },
    { path: /^\/api\/v1\/waiter\/sessions$/, method: 'GET', role: 'waiter',
      result: async ({ employee }) => [200, { sessions: await operations.waiterSessions(employee.id) }] },
    { path: /^\/api\/v1\/waiter\/sessions\/([0-9]+)$/, method: 'GET', role: 'waiter',
      result: async ({ employee, parameter }) => [200, { session: await operations.waiterSession(sessionId(parameter), employee.id) }] },
  ];
}

function sessionId(parameter) {
  const id = Number(parameter);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'INVALID_INPUT', 'Mã phiên không hợp lệ.');
  return id;
}

async function serveOperations(req, res, url, route, operations) {
  if (req.method !== route.method) {
    req.resume();
    res.setHeader('Allow', route.method + ', OPTIONS');
    throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'Phương thức yêu cầu không hợp lệ.');
  }
  const payload = route.body ? await readJson(req, route.bodyLimit) : undefined;
  const employee = route.role
    ? (await operations.auth.identify(req.headers.authorization, route.role)).employee
    : undefined;
  const [, parameter] = route.path.exec(url.pathname);
  const [status, body] = await route.result({ req, url, employee, payload, parameter });
  if (status === 204) {
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    return res.end();
  }
  return send(res, status, body);
}

export function createApp({ reservations = null, customerFiles = null, operations = null, dining = [], menu = null } = {}) {
  const staffRoutes = [...dining, ...operationsRoutes(operations)];
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      const path = url.pathname;
      const origin = req.headers.origin;
      const isReservation = reservations && reservationMethods.has(path);
      const staffRoute = staffRoutes.find(route => route.path.test(path));
      const isMenu = menu && path === '/api/v1/menu';
      const allowedCrossOrigin = origin && allowedOrigins.has(origin);
      if (allowedCrossOrigin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', operations ? 'GET, POST, PATCH, OPTIONS' : reservations ? 'GET, POST, OPTIONS' : 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', operations ? 'Content-Type, Idempotency-Key, Authorization' : reservations ? 'Content-Type, Idempotency-Key' : 'Content-Type');
      }
      if ((isReservation || staffRoute || isMenu) && origin && !allowedCrossOrigin && origin !== 'http://' + req.headers.host) {
        throw new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Nguồn yêu cầu không được hỗ trợ.');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (isReservation) return await serveReservation(req, res, path, reservations);
      if (staffRoute) return await serveOperations(req, res, url, staffRoute, operations);
      if (isMenu && req.method === 'GET') return send(res, 200, typeof menu === 'function' ? await menu() : menu);
      if (customerFiles && await customerFiles(req, res, path)) return;

      if (req.method !== 'GET') return send(res, 405, {error: 'METHOD_NOT_ALLOWED'});
      if (path === '/healthz') {
        return send(res, 200, {
          status: 'ok',
          service: 'dineflow-api',
          mode: dining.length ? 'week5-state' : operations ? 'week3-operations' : reservations ? 'customer-reservations' : 'week1-skeleton'
        });
      }
      if (path === '/api/v1/info') {
        return send(res, 200, {
          restaurant: 'SANMI', product: 'DineFlow',
          model: 'single-restaurant-table-service',
          apiVersion: 'v1',
          implementation: dining.length ? 'week5-state' : operations ? 'week3-operations' : reservations ? 'customer-reservations' : 'skeleton-only',
          apps: operations ? ['customer-mobile', 'waiter-mobile', 'customer-web', 'staff-web'] : ['waiter-mobile', 'customer-web', 'staff-web']
        });
      }
      return send(res, 404, {error: 'NOT_FOUND', path});
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      if (Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 && typeof error.code === 'string') {
        return send(res, error.status, {error: {code: error.code, message: error.message}});
      }
      if (process.env.NODE_ENV === 'development') console.error('DineFlow request error:', error.code ?? error.name);
      return send(res, 500, {error: {code: 'INTERNAL_ERROR', message: 'Máy chủ chưa xử lý được yêu cầu.'}});
    }
  });
}
