// Isolated device fixture. The app reaches localhost:5005 via adb reverse.
// Only the QA endpoint is interrupted. Never change the device/system network settings.
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { join } from 'node:path';
import { withQA, host } from './qa.mjs';

const dir = process.env.SANMI_DEVICE_TEMP;
if (!dir || process.env.SANMI_QA !== '1') throw Error('Set SANMI_DEVICE_TEMP and SANMI_QA=1');
const control = join(dir,'network-mode');
const credential = join(dir,'device-password');
const mode = async () => (await readFile(control,'utf8')).trim();
await withQA(5004, null, async ({ database, password, call }) => {
  const {session} = await call('receptionist','/reception/walk-ins',{tableCode:'B03',guests:4,waiterId:'demo-waiter'});
  await writeFile(control,'online');
  await writeFile(credential,password,{mode:0o600});
  const stats = async () => {
    const orders = await database.all('SELECT b.id AS batch, i.name, i.note, i.price_vnd AS amount, t.station_code AS station FROM order_batches b JOIN kitchen_tickets t ON b.id=t.batch_id JOIN order_items i ON i.ticket_id=t.id ORDER BY i.id');
    const bookings = await database.all('SELECT code, date, time, guests, status FROM reservations ORDER BY created_at_ms');
    const totals = await database.get('SELECT (SELECT COUNT(*) FROM reservations) AS bookings, (SELECT COUNT(*) FROM order_batches) AS batches, (SELECT COUNT(*) FROM kitchen_tickets) AS tickets, (SELECT COUNT(*) FROM order_items) AS portions');
    console.log('MySQL',JSON.stringify({totals,bookings,orders}));
  };
  const server = createServer(async (req,res) => {
    const path = req.url.split('?')[0];
    const flag = await mode();
    if (flag === 'offline') {
      if (req.method === 'POST' && path.endsWith('/order-batches')) console.log('Disconnected before server on a retry');
      req.resume();
      res.destroy();
      return;
    }
    const upstream = request({ host, port:5004, method:req.method, path:req.url, headers:req.headers }, async reply => {
      const isBooking = path === '/api/v1/reservations';
      const isOrder = path.endsWith('/order-batches');
      if (path.startsWith('/api/v1/') && !path.includes('/menu')) {
        console.log(req.method, path.replace(/requests\/.+$/, 'requests/[key]'),reply.statusCode);
      }
      if (req.method==='POST' && reply.statusCode === 201 &&
          ((isBooking && flag==='drop-booking') || (isOrder && (flag==='drop-order' || flag==='interrupt-order')))) {
        reply.resume();
        // With interrupt-order the outage continues even if the Android HTTP
        // client transparently replays the request before the app sees the error.
        await writeFile(control,flag==='interrupt-order' ? 'offline' : 'online');
        console.log('Disconnected after commit', path, flag);
        res.destroy();
        return;
      }
      res.writeHead(reply.statusCode, reply.headers);
      reply.pipe(res);
    });
    upstream.on('error',()=>res.destroy());
    req.pipe(upstream);
  });
  try {
    server.listen(5005,host);
    await once(server,'listening');
    console.log('Android QA ready', session.tableCode, 'guests',session.guests);
    for (;;) {
      const action = await mode();
      if (action === 'stop') { await stats(); break; }
      if (action==='inspect' || action==='expire') {
        if (action === 'expire') {
          await database.run("UPDATE employee_tokens SET expires_at_ms=1 WHERE employee_id='demo-waiter'");
          console.log('Expired waiter session in QA');
        }
        await stats();
        await writeFile(control,'online');
      }
      await wait(350);
    }
  } finally {
    server.close();
    server.closeAllConnections();
    await unlink(credential);
  }
});
