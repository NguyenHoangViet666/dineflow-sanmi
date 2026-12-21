import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp } from '../../../services/api/src/app.mjs';
import { createCustomerFiles } from '../../../services/api/src/customer-files.mjs';
import { createMenuCatalog } from '../../../services/api/src/menu.mjs';
import { createCatalog } from '../../../services/api/src/catalog.mjs';
import { createDiningRoutes } from '../../../services/api/src/dining.mjs';
import { createOperationsService } from '../../../services/api/src/operations.mjs';
import { createReservationService } from '../../../services/api/src/reservations.mjs';
import { createTestDatabase } from '../../../services/api/test/mysql-fixture.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const guestRoot = fileURLToPath(new URL('../../customer-web/public/home/', import.meta.url));
const evidence = process.env.SANMI_EVIDENCE || fileURLToPath(new URL('../../../docs/week-04/evidence/', import.meta.url));
const host = '127.0.0.1';
const api = 'http://127.0.0.1:5001/api/v1';
const site = 'http://127.0.0.1:5174';
const desktop = { width: 1366, height: 960 };
const password = randomUUID();

async function call(path, token, body, method = 'POST', expected) {
  const response = await fetch(api + path, {
    method: body ? method : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body && JSON.stringify(body),
  });
  const json = await response.json();
  if (expected) assert.equal(response.status, expected, path);
  else assert.ok(response.ok, path + ' ' + json.error?.message);
  return json;
}

async function listen(t, server, port) {
  server.listen(port, host);
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
}

test('SANMI week 4 · Web nhân viên trên MySQL', { timeout: 420000 }, async t => {
  await mkdir(evidence, { recursive: true });
  const { database } = await createTestDatabase(t);
  const reservations = createReservationService({ database });
  const operations = await createOperationsService({ database, demoPassword: password });
  const catalog = await createCatalog(database, createMenuCatalog(guestRoot));
  const dining = createDiningRoutes(database, catalog);
  const customerFiles = createCustomerFiles(guestRoot);
  await listen(t, createApp({ reservations, operations, dining, customerFiles, menu: catalog.publicMenu }), 5001);
  const files = createCustomerFiles(process.env.STAFF_WEB || fileURLToPath(new URL('../dist/', import.meta.url)));
  await listen(t, createServer(async (req, res) => {
    if (!await files(req, res, '/home' + new URL(req.url, site).pathname)) res.writeHead(404).end();
  }), 5174);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true, args: ['--disable-gpu', '--disable-background-networking', '--renderer-process-limit=1'],
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: desktop });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(16000);
  const button = (name, root = page) => root.getByRole('button', { name, exact: typeof name === 'string' });
  const click = (name, root) => button(name, root).click();
  const field = (name, root = page) => ['Giờ đến', 'Trạng thái', 'Bồi bàn phụ trách', 'Trạm đích'].includes(name)
    ? root.getByRole('combobox', { name, exact: true }) : root.getByLabel(name, { exact: true });
  const seen = (name, root = page) => root.getByText(name, { exact: typeof name === 'string' }).first().waitFor();
  const idle = () => button('Làm mới').waitFor();
  async function login(username) {
    if (await button('Đăng xuất').isVisible()) await click('Đăng xuất');
    await field('Tên đăng nhập').fill(username);
    await field('Mật khẩu').fill(password);
    await click('Đăng nhập');
    if (username !== 'waiter') await idle();
  }
  async function reason(root, summary, text) {
    const details = root.locator('details').filter({ has: page.getByText(summary, { exact: true }) });
    await details.locator('summary').click();
    await field('Lý do', details).fill(text);
    await click('Xác nhận', details);
  }
  async function capture(name) {
    await idle();
    await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
    await page.mouse.move(0, 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name);
    await page.screenshot({ path: join(evidence, 'staff-' + name + '.png') });
  }
  async function narrow(name) {
    await page.setViewportSize({ width: 390, height: 844 });
    await capture(name + '-390');
    await page.setViewportSize(desktop);
  }
  const staff = async username => (await call('/auth/login', null, { username, password })).token;
  const waiter = await staff('waiter');
  const reception = await staff('receptionist');
  const { items } = await call('/waiter/menu', waiter);
  function dish(id, note = '') {
    const product = items.find(item => item.id === 'dish-' + id);
    assert.equal(product?.availability, 'available', id);
    return { menuItemId: product.id, expectedPriceVnd: product.price, note };
  }
  const sessions = '/waiter/sessions/';
  const detail = async id => (await call(sessions + id, waiter)).session;
  async function order(id, rows, expected) {
    return call(sessions + id + '/order-batches', waiter, {
      expectedSessionVersion: (await detail(id)).version, items: rows,
    }, 'POST', expected);
  }
  const action = (id, row, suffix, reason) => call(sessions + id + '/items/' + row.id + '/' + suffix, waiter,
    { expectedVersion: row.version, ...(reason ? { reason } : {}) });
  const clean = async id => call(sessions + id + '/confirm-cleaned', waiter, { expectedVersion: (await detail(id)).version });
  const config = await call('/reservations/config');
  const arrival = config.timeSlots.filter(slot => Date.parse(config.minDate + 'T' + slot + ':00+07:00') > Date.now()).at(-1);
  let reservation;
  if (arrival) {
    ({ reservation } = await call('/reservations', null, {
      name: 'Nguyễn Minh Anh', phone: '0900000001', date: config.minDate, time: arrival, guests: 4,
    }));
  }

  await page.goto(site);
  await login('waiter');
  await seen(/Bồi bàn vui lòng/);
  await login('receptionist');
  if (reservation) {
    await field('Tìm lượt đặt').fill('nguyen minh');
    await field('Giờ đến').selectOption(arrival);
    await field('Trạng thái').selectOption('confirmed');
    await seen('1 lượt phù hợp');
    await field('Tìm lượt đặt').fill('không có');
    await seen('0 lượt phù hợp');
    await click('Xóa bộ lọc');
    await click('Tiếp nhận');
  } else {
    await click('Khách vãng lai');
    await field('Số khách thực tế').fill('4');
  }
  await field('Bồi bàn phụ trách').selectOption('demo-waiter');
  await click(reservation ? 'Check-in và mở phiên' : 'Mở phiên phục vụ');
  await seen(/Đã mở phiên bàn B03/);
  await idle();
  await capture('reception');
  await narrow('reception');
  const [session] = (await call('/waiter/sessions', waiter)).sessions;
  assert.equal(session.tableCode, 'B03');
  if (reservation) assert.equal(session.reservationCode, reservation.code);
  const id = session.id;
  t.diagnostic('PASS AC-SRS-003, 013 · ' + (reservation ? 'lọc tên, giờ, trạng thái, check-in' : 'khách vãng lai') + ', mở B03, phân quyền');

  const a = await order(id, [
    dish('bulgogi', 'Ít ngọt, không hành'), dish('ga-cung-bao', 'Không đậu phộng'), dish('ramen'), dish('nuoc-khoang'),
  ]);
  const b = await order(id, [dish('bulgogi', 'Để sốt riêng'), dish('bibimbap'), dish('tra-xanh-nong')]);
  const other = (await call('/reception/walk-ins', reception, { waiterId: 'demo-waiter', guests: 2 })).session;
  await order(other.id, [dish('ga-cung-bao', 'Ít cay')]);
  const row = item => page.locator('.order-line').filter({ has: page.getByText('#' + item.id, { exact: true }) });
  async function cook(item) {
    await click('Bắt đầu chế biến', row(item));
    await seen('Đang chế biến', row(item));
    await click('Hoàn tất chế biến', row(item));
    await seen('Sẵn sàng', row(item));
  }
  await login('kitchen2');
  assert.equal(await page.locator('.tab-line button').count(), 1);
  await seen('Không đậu phộng');
  await click('Bắt đầu chế biến', row(a.batch.items[0]));
  await seen('Đang chế biến', row(a.batch.items[0]));
  await page.locator('.filter-buttons button').filter({ hasText: 'Đang chế biến' }).click();
  assert.equal(await page.locator('.order-line').count(), 1);
  await page.locator('.filter-buttons button').filter({ hasText: 'Tất cả' }).click();
  await page.locator('.notices button').click();
  await capture('kds');
  await narrow('kds');
  await reason(row(a.batch.items[1]), 'Không thể chế biến', 'Bếp chưa thể tách riêng đậu phộng');
  await seen('Cần xử lý', row(a.batch.items[1]));
  await click('Hoàn tất chế biến', row(a.batch.items[0]));
  await seen('Sẵn sàng', row(a.batch.items[0]));
  await cook(b.batch.items[0]);
  await cook((await detail(other.id)).batches[0].items[0]);
  t.diagnostic('PASS AC-SRS-006, 007, 013 · KDS giới hạn HOT, bộ lọc, ghi chú, trạng thái từng suất, báo lỗi bếp');

  const issue = (await detail(id)).batches[0].items[1];
  await action(id, issue, 'cancellation-requests', 'Khách đổi món do dị ứng đậu phộng');
  await login('manager');
  await seen(/Duyệt hủy/);
  await capture('manager');
  await narrow('manager');
  await click(/^Duyệt hủy/);
  await field('Lý do quyết định').fill('Đã xác nhận với khách và bếp');
  await capture('approval');
  await click('Duyệt hủy', page.locator('article'));
  await seen(/Đã duyệt hủy/);
  assert.equal((await detail(id)).batches[0].items[1].state, 'canceled');
  await click('Trong ca');
  const move = page.locator('.shift-item').filter({ hasText: '#' + b.batch.items[1].id + ' ·' }).first();
  await move.locator('summary').click();
  await field('Trạm đích', move).selectOption('NOODLE');
  await field('Lý do', move).fill('Điều phối lại suất chưa chế biến');
  await click('Xác nhận', move);
  await seen(/Đã chuyển suất/);
  assert.equal((await detail(id)).batches[1].items[1].stationCode, 'NOODLE');
  await click('Trạm bếp');
  const bar = page.locator('article').filter({ hasText: 'Quầy đồ uống' });
  await reason(bar, 'Ngừng nhận món', 'Kiểm tra dụng cụ pha chế');
  await seen('Tạm ngừng nhận món', bar);
  await capture('stations');
  await order(id, [dish('nuoc-khoang')], 409);
  await click('Thực đơn');
  await field('Tìm món').fill('bulgogi');
  const product = page.locator('.catalog details').first();
  await product.locator('summary').click();
  const nextPrice = dish('bulgogi').expectedPriceVnd + 5000;
  await field('Giá bán (VND)').fill(String(nextPrice));
  await capture('menu');
  await click('Lưu món');
  await seen(/Đã cập nhật .*Bulgogi/i);
  const fresh = (await call('/menu')).categories.flatMap(category => category.items);
  assert.equal(fresh.find(item => item.id === 'dish-bulgogi').price, nextPrice);
  assert.equal((await detail(id)).batches[0].items[0].priceVnd, nextPrice - 5000);
  t.diagnostic('PASS AC-SRS-010, 011, R-19, R-20 · quản lý duyệt hủy, đổi trạm, dừng trạm, sửa giá, giá chốt giữ nguyên');

  await login('cashier');
  await click('Yêu cầu tính tiền');
  await seen(/Chưa thể lập hóa đơn/);
  await reason(page.locator('.checkout-actions'), 'Hủy yêu cầu tính tiền', 'Khách muốn gọi thêm món');
  await seen(/Có thể gọi thêm món/);
  assert.equal((await detail(id)).status, 'open');
  await login('kitchen');
  await click('Quầy đồ uống');
  await seen('Tạm ngừng nhận món mới');
  await cook(a.batch.items[3]);
  await cook(b.batch.items[2]);
  await click('Bếp mì và súp');
  await cook(a.batch.items[2]);
  await cook(b.batch.items[1]);
  await login('manager');
  await click('Trạm bếp');
  await reason(bar, 'Mở lại trạm', 'Đã kiểm tra quầy');
  await seen('Đang nhận món', bar);
  for (const sid of [id, other.id]) {
    for (const item of (await detail(sid)).batches.flatMap(batch => batch.items)) {
      if (item.state === 'ready') await action(sid, item, 'serve');
    }
  }
  t.diagnostic('PASS FR-BIL-001, 006, FR-KIT-006 · chặn hóa đơn còn suất, hủy tính tiền, chế biến phiếu cũ, mở lại trạm');
  await login('cashier');
  await click('Yêu cầu tính tiền');
  await seen('Phải thu');
  const { bill, batches } = await detail(id);
  const amount = batches.flatMap(batch => batch.items).reduce((sum, item) => sum + (item.state === 'served' ? item.priceVnd : 0), 0);
  assert.equal(bill.totalVnd, amount);
  const tendered = (Math.floor(amount / 100000) + 1) * 100000;
  await field('Tiền khách đưa (VND)').fill(String(amount - 1));
  assert.equal(await button('Xác nhận thanh toán').isDisabled(), true);
  await field('Tiền khách đưa (VND)').fill(String(tendered));
  assert.equal(await button('Xác nhận thanh toán').isEnabled(), true);
  await page.locator('.notices button').click();
  await capture('cashier');
  await narrow('cashier');
  await click('Xác nhận thanh toán');
  await seen('Đã thanh toán hóa đơn #' + bill.id);
  const first = await database.get('SELECT amount_vnd,change_vnd FROM payments WHERE bill_id=?', [bill.id]);
  assert.equal(first.amount_vnd, amount);
  assert.equal(first.change_vnd, tendered - amount);
  await capture('paid');
  await page.locator('.complaint summary').click();
  await field('Số hóa đơn').fill(String(bill.id));
  await field('Nội dung phản ánh').fill('Khách đề nghị đối chiếu giá các suất.');
  await click('Lưu hồ sơ');
  await seen(/Đã tạo hồ sơ/);
  await click(new RegExp(other.tableCode), page.locator('.session-selector'));
  await click('Yêu cầu tính tiền');
  await click('Chuyển khoản');
  assert.equal(await button('Xác nhận thanh toán').isDisabled(), true);
  await page.getByRole('checkbox').check();
  await click('Xác nhận thanh toán');
  await seen(/Giao dịch #2/);
  assert.equal((await database.get('SELECT COUNT(*) n FROM payments')).n, 2);
  t.diagnostic(`PASS AC-SRS-005, 010, 015, 020 · ${amount} VND, khách đưa ${tendered}, thừa ${tendered - amount}, khiếu nại, chuyển khoản có đối chiếu`);
  await login('receptionist');
  await seen('Chờ dọn', page.locator('.table-tile').filter({ hasText: 'B03' }));
  await clean(id);
  await clean(other.id);
  await click('Làm mới');
  await seen('Sẵn sàng', page.locator('.table-tile').filter({ hasText: 'B03' }));
  await click('Khách vãng lai');
  await field('Số khách thực tế').fill('2');
  await field('Bồi bàn phụ trách').selectOption('demo-waiter');
  await click('Mở phiên phục vụ');
  await seen(/Đã mở phiên bàn/);
  await login('cashier');
  await reason(page.locator('.checkout-actions'), 'Kết thúc không thu tiền', 'Khách rời bàn khi chưa gọi món');
  await seen(/Đã đóng phiên không thu tiền/);
  assert.equal((await database.get('SELECT COUNT(*) n FROM bills')).n, 2);
  assert.equal((await database.get('SELECT COUNT(*) n FROM payments')).n, 2);
  assert.deepEqual(errors, []);
  t.diagnostic('PASS AC-SRS-016, 017 · chờ dọn → sẵn sàng, khách vãng lai và đóng không thu, 2 hóa đơn và 2 giao dịch. Giao diện 390 và 1366 px.');
});
