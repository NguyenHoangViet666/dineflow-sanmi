// Run only on a dedicated QA schema. See docs/week-04 for the setup.
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFile, mkdir } = require('node:fs/promises');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { randomUUID } = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');

const api = 'http://127.0.0.1:5002/api/v1';
const webPort = Number(process.env.WAITER_WEB_PORT || 8081);
const password = process.env.SANMI_DEMO_PASSWORD;
const output = path.resolve(process.env.WAITER_EVIDENCE || path.join(process.env.TEMP || process.cwd(), 'sanmi-waiter-captures'));
assert.ok(password && process.env.WAITER_WEB && process.env.SANMI_QA === '1', 'Dedicated QA and exported waiter Web required');
const webRoot = path.resolve(process.env.WAITER_WEB);
const types = { '.html': 'text/html', '.js': 'application/javascript', '.png': 'image/png', '.css': 'text/css' };
const web = createServer(async (req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname;
  const local = path.resolve(webRoot, name === '/' ? 'index.html' : '.' + decodeURIComponent(name));
  if (!local.startsWith(webRoot + path.sep)) return res.writeHead(403).end();
  try {
    const bytes = await readFile(local);
    res.writeHead(200, { 'Content-Type': types[path.extname(local)] || 'application/octet-stream' }).end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});

const tokens = {};
async function call(role, url, body, method = 'POST') {
  const headers = {};
  if (role) headers.Authorization = 'Bearer ' + tokens[role];
  if (body) Object.assign(headers, { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() });
  const res = await fetch(api + url, { headers, method: body ? method : 'GET', body: body && JSON.stringify(body) });
  const data = await res.json();
  assert.ok(res.ok, url + ' ' + res.status + ' ' + data.error?.message);
  return data;
}

async function qa(page) {
  const btn = name => page.getByRole('button', { name, exact: true });
  const click = name => btn(name).click();
  const see = text => page.getByText(text, { exact: typeof text === 'string' }).first().waitFor();
  const snap = async name => {
    await page.waitForFunction(() => Array.from(document.images).every(image => image.complete));
    await page.screenshot({ path: path.join(output, 'waiter-' + name + '.png') });
  };
  const login = async name => {
    await page.getByLabel('Tên đăng nhập').fill(name);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
    await click('Đăng nhập');
  };
  const add = dish => click('Thêm ' + dish);
  const menuEndpoint = '/waiter/menu';
  const serve = async item => {
    await click('Đã phục vụ suất ' + item.id);
    await click('Xác nhận phục vụ');
    await see('Đã phục vụ suất #' + item.id + '.');
  };
  const prep = async (item,state) => (await call('kitchen', '/kitchen/stations/' + item.stationCode + '/items/' + item.id,
    { expectedVersion: item.version, state }, 'PATCH')).item;
  const cancel = async (item, direct) => {
    await click('Hủy suất ' + item.id);
    const label = direct ? 'Xác nhận hủy' : 'Gửi yêu cầu hủy';
    assert.ok(await btn(label).isDisabled());
    await page.getByLabel('Lý do hủy').fill('Khách đổi món');
    await click(label);
    await see(direct ? 'Đã hủy suất #' + item.id + '.' : /Đã gửi yêu cầu hủy suất/);
  };
  const loginRoles = ['waiter','manager','receptionist','kitchen','cashier'];
  for (const username of loginRoles) tokens[username] = (await call('', '/auth/login', { username, password })).token;
  const { items } = await call('waiter', menuEndpoint);
  assert.equal(items.length, 44);
  const { session } = await call('receptionist', '/reception/walk-ins', { guests: 4, waiterId: 'demo-waiter' });
  const sid = '/waiter/sessions/' + session.id;
  const detail = async () => (await call('waiter', sid)).session;
  const orders = api + sid + '/order-batches';
  const tableName = 'Bàn ' + session.tableCode + ', 4 khách, phiên ' + session.id;
  await page.goto('http://127.0.0.1:' + webPort + '/');
  await login('cashier');
  await see(/cần vai trò bồi bàn/);
  await login('waiter');
  await click(tableName);
  await click('+ Thêm đợt gọi');
  await btn('Thêm Bulgogi').waitFor();
  const sold = items.find(i => i.availability === 'sold-out');
  assert.ok(await btn('Hết món ' + sold.name).isDisabled());
  await click('Còn bán');
  assert.equal(await btn('Hết món ' + sold.name).count(), 0);
  const search = page.getByLabel('Tìm món');
  await search.fill('KhongCoMon');
  await see(/Không tìm thấy món/);
  await search.fill('ga cung bao');
  await add('Gà Cung Bảo');
  await search.fill('');
  await click('Bỏ suất 1');
  await page.context().setOffline(true);
  await click('Làm mới');
  await see(/Không kết nối được/);
  await add('Bulgogi');
  await add('Bulgogi');
  await page.getByLabel('Ghi chú suất 1').fill('Ít ngọt');
  assert.ok(await btn('Xem lại đợt gọi').isDisabled());
  await snap('offline');
  await page.context().setOffline(false);
  await click('Làm mới');
  await page.getByText(/Không kết nối được/).waitFor({state:'detached'});
  assert.equal((await detail()).batches.length, 0);
  console.log('PASS AC-SRS-012 | offline draft editable, no KDS batch on reconnect');
  await page.getByLabel('Ghi chú suất 2').fill('Dị ứng mè');
  await see(/Có ghi chú dị ứng/);
  await click('Trung Quốc');
  await add('Gà Cung Bảo');
  await page.getByLabel('Ghi chú suất 3').fill('Ít cay');
  await click('Về phiên');
  await click('Tiếp tục nháp · 3 suất');
  await btn('Thêm Bulgogi').waitFor();
  assert.equal(await page.getByLabel('Ghi chú suất 1').inputValue(), 'Ít ngọt');
  assert.equal((await detail()).batches.length, 0);
  await snap('draft');
  console.log('PASS FR-ORD-001–004, 007 | role guard, 44 products, search, filters, unavailable, remove, allergy, session draft');
  await click('Nhật Bản');
  await add('Ramen');
  await click('Đồ uống');
  await add('Trà xanh nóng');
  await click('Xem lại đợt gọi');
  await btn('Xác nhận gửi bếp').waitFor();
  await snap('review');
  await page.route(orders, async route => {
    const response = await route.fetch();
    assert.equal(response.status(), 201);
    await route.abort('failed');
  }, { times: 1 });
  await click('Xác nhận gửi bếp');
  await btn('Kiểm tra kết quả').waitFor();
  await snap('unknown');
  await click('Kiểm tra kết quả');
  await see(/Đã lưu đợt gọi/);
  const first = await detail();
  assert.equal(first.batches.length, 1);
  const portions = first.batches[0].items;
  assert.equal(portions.length, 5);
  assert.deepEqual(portions.map(i => i.note), ['Ít ngọt','Dị ứng mè','Ít cay','','']);
  assert.deepEqual(new Set(portions.map(i => i.stationCode)), new Set(['HOT','NOODLE','BAR']));
  console.log('PASS AC-SRS-006/008 | 5 portions to 3 stations, lost post-commit response, GET recovered exactly 1 batch');
  await click('+ Thêm đợt gọi');
  await add('Bibimbap');
  await click('Xem lại đợt gọi');
  const station = (await call('waiter', menuEndpoint)).stations.find(s => s.code === 'HOT');
  const toggle = async (s,accepting) => (await call('manager', '/management/stations/HOT',
    { expectedVersion:s.version, accepting, reason:'Kiểm tra trạm' },'PATCH')).station;
  const stopped = await toggle(station,false);
  try {
    await click('Xác nhận gửi bếp');
    await see(/Gửi thất bại/);
    assert.equal((await detail()).batches.length, 1);
    await see(/Trạm ngừng nhận ·/);
    await snap('station');
  } finally {
    await toggle(stopped,true);
  }
  console.log('PASS ERR-04 | disabled HOT rejected next batch, retained editable draft and previous tickets');
  await click('Làm mới');
  await click('Xem lại đợt gọi');
  const attempts = [];
  await page.route(orders, async route => {
    attempts.push([route.request().headers()['idempotency-key'],route.request().postData()]);
    if (attempts.length === 1) await route.abort('failed');
    else await route.continue();
  });
  await click('Xác nhận gửi bếp');
  await click('Kiểm tra kết quả');
  await click('Gửi lại cùng mã');
  await see(/Đã lưu đợt gọi/);
  assert.equal(attempts.length,2);
  assert.ok(attempts[0][0]);
  assert.deepEqual(attempts[0], attempts[1]);
  const next = await detail();
  assert.equal(next.batches.length,2);
  console.log('PASS ERR-05, AC-SRS-008 | aborted before commit, GET 404, same key and body retry created one more batch');
  const extra = next.batches[1].items[0];
  await cancel(extra,true);
  await prep(portions[1],'preparing');
  for(const item of portions.filter(i => i.id !== portions[1].id)) await prep(await prep(item,'preparing'),'ready');
  await click('Làm mới');
  await see(/4 suất sẵn sàng/);
  await cancel(portions[1],false);
  await see(/Chờ duyệt hủy/);
  await snap('status');
  const waiting = (await detail()).batches[0].items[1];
  await call('manager','/management/cancellation-requests/'+waiting.cancellation.id,
    {decision:'approve',reason:'Đồng ý',expectedItemVersion:waiting.version},'PATCH');
  await click('Yêu cầu tính tiền');
  await click('Gửi yêu cầu');
  await see(/Còn 4 suất cần xử lý/);
  assert.equal(await btn('+ Thêm đợt gọi').count(),0);
  assert.equal((await detail()).bill,null);
  for(const item of portions.filter(i => i.id !== waiting.id)) await serve(item);
  const {bill} = await detail();
  assert.equal(bill.totalVnd,portions.filter(i => i.id !== waiting.id).reduce((acc,i) => acc + i.priceVnd,0));
  await see('Hóa đơn #'+bill.id);
  console.log('PASS AC-SRS-005/007/010 | two batches, direct and approved cancellations, billing lock, four served, one bill VND '+bill.totalVnd);
  await page.setViewportSize({width:390,height:844});
  await btn('Về danh sách').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await snap('narrow');
  await page.setViewportSize({width:1280,height:900});
  await call('cashier','/cashier/bills/'+bill.id+'/payments',{expectedVersion:bill.version,method:'cash',tenderedVnd:bill.totalVnd});
  await click('Làm mới');
  await btn('Đã dọn bàn').waitFor();
  await snap('cleaning');
  await click('Đã dọn bàn');
  await click('Xác nhận đã dọn');
  await see(/đã sẵn sàng/);
  await btn(tableName).waitFor({state:'detached'});
  assert.ok(!(await call('waiter','/waiter/sessions')).sessions.some(s=>s.id===session.id));
  console.log('PASS AC-SRS-017 | responsive 390px, paid session awaiting clean-up, released after confirmation');
}

(async () => {
  await mkdir(output,{recursive:true});
  web.listen(webPort,'127.0.0.1');
  await once(web,'listening');
  let browser;
  try {
    browser = await chromium.launch({headless:true,args:['--disable-gpu','--renderer-process-limit=1','--disable-background-networking'],executablePath:process.env.CHROME_PATH});
    console.log('Chromium '+browser.version()+' · Expo Web 1280×900, 390×844 · QA API 127.0.0.1:5002');
    const errors = [];
    const page = await browser.newPage({viewport:{width:1280,height:900}});
    page.on('pageerror', err=>errors.push(err.message));
    page.setDefaultTimeout(30000);
    try {
      await qa(page);
      assert.deepEqual(errors,[]);
      console.log('PASS 7/7 groups, no uncaught browser errors');
    } catch(err) {
      if (errors.length) console.error(errors);
      await page.screenshot({path: path.join(webRoot,'failure.png')});
      throw err;
    }
  } finally {
    if(browser) await browser.close();
    web.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
