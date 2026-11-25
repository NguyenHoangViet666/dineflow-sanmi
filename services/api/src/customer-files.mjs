import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.webp', 'image/webp'],
  ['.png', 'image/png'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8']
]);
const demoMode = '<meta name="sanmi-reservation-mode" content="demo">';
const apiMode = '<meta name="sanmi-reservation-mode" content="api">';

export function createCustomerFiles(root) {
  const files = new Map();
  function collect(directory, prefix) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const url = prefix + '/' + encodeURIComponent(entry.name);
      if (entry.isDirectory()) {
        collect(path, url);
      } else if (entry.isFile()) {
        const extension = extname(entry.name);
        const contentType = mimeTypes.get(extension);
        if (contentType) files.set(url, { path, contentType, html: extension === '.html' });
      }
    }
  }
  collect(root, '/home');
  const index = files.get('/home/index.html');
  if (!index) throw new Error('Missing customer homepage');
  files.set('/home/', index);

  return async (req, res, path) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;

    if (path === '/' || path === '/home') {
      res.writeHead(302, { Location: '/home/', 'Cache-Control': 'no-store' });
      res.end();
      return true;
    }

    const file = files.get(path);
    if (!file) return false;
    const original = await readFile(file.path);
    const body = file.html ? Buffer.from(original.toString('utf8').replace(demoMode, apiMode)) : original;

    res.writeHead(200, {
      'Content-Type': file.contentType,
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'same-origin',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  };
}
