import { createServer } from 'node:http';

const allowedOrigins = new Set([
  'http://localhost:5173', 'http://localhost:5174', 'http://localhost:8081',
  'http://127.0.0.1:5173', 'http://127.0.0.1:5174', 'http://127.0.0.1:8081'
]);

const reservationRoot = '/api/v1/reservations';
const reservationMethods = new Map([
  [reservationRoot + '/config', 'GET'],
  [reservationRoot, 'POST'],
  [reservationRoot + '/lookup', 'POST'],
  [reservationRoot + '/cancel', 'POST']
]);
const maxBodyBytes = 16 * 1024;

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

function readJson(req) {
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
  if (method === 'GET') return send(res, 200, reservations.getConfig());

  const payload = await readJson(req);
  if (path === reservationRoot) {
    const { reservation, replayed } = reservations.create(payload, req.headers['idempotency-key']);
    return send(res, replayed ? 200 : 201, { reservation });
  }
  const reservation = path.endsWith('/cancel')
    ? reservations.cancel(payload)
    : reservations.lookup(payload);
  return send(res, 200, { reservation });
}

export function createApp({ reservations = null, customerFiles = null } = {}) {
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? '/', 'http://localhost').pathname;
      const origin = req.headers.origin;
      const isReservation = reservations && reservationMethods.has(path);
      const allowedCrossOrigin = origin && allowedOrigins.has(origin);
      if (allowedCrossOrigin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', reservations ? 'GET, POST, OPTIONS' : 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', reservations ? 'Content-Type, Idempotency-Key' : 'Content-Type');
      }
      if (isReservation && origin && !allowedCrossOrigin && origin !== 'http://' + req.headers.host) {
        throw new HttpError(403, 'ORIGIN_NOT_ALLOWED', 'Nguồn yêu cầu không được hỗ trợ.');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (isReservation) return await serveReservation(req, res, path, reservations);
      if (customerFiles && await customerFiles(req, res, path)) return;

      if (req.method !== 'GET') return send(res, 405, {error: 'METHOD_NOT_ALLOWED'});
      if (path === '/healthz') {
        return send(res, 200, {
          status: 'ok',
          service: 'dineflow-api',
          mode: reservations ? 'customer-reservations' : 'week1-skeleton'
        });
      }
      if (path === '/api/v1/info') {
        return send(res, 200, {
          restaurant: 'SANMI', product: 'DineFlow',
          model: 'single-restaurant-table-service',
          apiVersion: 'v1',
          implementation: reservations ? 'customer-reservations' : 'skeleton-only',
          apps: ['waiter-mobile', 'customer-web', 'staff-web']
        });
      }
      return send(res, 404, {error: 'NOT_FOUND', path});
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      if (Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 && typeof error.code === 'string') {
        return send(res, error.status, {error: {code: error.code, message: error.message}});
      }
      return send(res, 500, {error: {code: 'INTERNAL_ERROR', message: 'Máy chủ chưa xử lý được yêu cầu.'}});
    }
  });
}
