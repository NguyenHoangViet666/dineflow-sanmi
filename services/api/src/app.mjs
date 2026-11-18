import { createServer } from 'node:http';

const allowedOrigins = new Set([
  'http://localhost:5173', 'http://localhost:5174', 'http://localhost:8081',
  'http://127.0.0.1:5173', 'http://127.0.0.1:5174', 'http://127.0.0.1:8081'
]);

function send(res, status, body) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
  res.end(JSON.stringify(body));
}

export function createApp() {
  return createServer((req, res) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method !== 'GET') return send(res, 405, {error: 'METHOD_NOT_ALLOWED'});
    if (path === '/healthz') {
      return send(res, 200, {status: 'ok', service: 'dineflow-api', mode: 'week1-skeleton'});
    }
    if (path === '/api/v1/info') {
      return send(res, 200, {
        restaurant: 'SANMI', product: 'DineFlow',
        model: 'single-restaurant-table-service',
        apiVersion: 'v1', implementation: 'skeleton-only',
        apps: ['waiter-mobile', 'customer-web', 'staff-web']
      });
    }
    return send(res, 404, {error: 'NOT_FOUND', path});
  });
}
