import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { withQA } from './qa.mjs';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const selected = process.argv[2];
const suites = {
  guest:[5003, process.env.CUSTOMER_WEB, guest, 390, 844],
  staff:[5001, process.env.STAFF_WEB, staff, 1366, 900],
  tablet:[5002, process.env.WAITER_WEB, tablet, 1280, 860],
};
const [port, webRoot, suite, width, height] = suites[selected] ?? [];
assert.ok(suite && webRoot, 'Select guest, staff or tablet and set the matching Web export path');

await withQA(port, webRoot, async ctx => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined, headless:true,
    args:['--disable-gpu','--disable-background-networking'],
  });
  const page = await browser.newPage({ viewport:{width,height}, locale:'vi-VN', timezoneId:'Asia/Ho_Chi_Minh' });
  const exceptions = [];
  page.on('pageerror', err => exceptions.push(err.message));
  page.on('console', message => {
    if (message.type() === 'error' && /Unexpected text node|BackHandler is not supported|Cannot update a component|Maximum update depth/.test(message.text())) {
      exceptions.push(message.text());
    }
  });
  page.setDefaultTimeout(12000);
  const btn = label => page.getByRole('button',{ name:label, exact:true });
  const click = label => btn(label).click();
  const input = label => page.getByLabel(label,{exact:true});
  const see = label => page.getByText(label,{exact:typeof label === 'string'}).first().waitFor();
  const login = async (name, password = ctx.password) => {
    await input('Tên đăng nhập').fill(name);
    await input('Mật khẩu').fill(password);
    await click('Đăng nhập');
  };
  const take = async (name, fullPage = false) => {
    await page.evaluate(async () => { await document.fonts.ready; });
    await page.mouse.move(0,0);
    if (selected === 'guest' && await page.locator('[data-booking]').count()) {
      await page.locator('[data-booking]').evaluate(el => el.scrollIntoView({ block:'center', behavior:'instant' }));
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name + ' overflow');
    await page.screenshot({ path:join(ctx.evidence,'w5-' + selected + '-' + name + '.png'),
      animations:'disabled', fullPage });
  };
  let groups = 0;
  function pass(text) { groups++; console.log('PASS ' + text); }
  console.log('DineFlow • ' + selected + ' • Chromium ' + browser.version() + ' • ' + width + ' × ' + height);
  try {
    await suite({ ...ctx, page, btn, click, input, see, login, take, pass });
    assert.deepEqual(exceptions,[]);
    console.log('Đạt ' + groups + '/' + groups + ' nhóm, không có lỗi JavaScript chưa xử lý.');
  } catch (err) {
    console.error(exceptions, (await page.locator('body').innerText()).slice(0, 430));
    throw err;
  } finally { await browser.close(); }
});

async function guest({ page, api, site, call, database, take, see, pass }) {
  const endpoint = api + '/api/v1/reservations';
  const route = api + '/home/';
  const date = (await call(null,'/reservations/config')).maxDate;
  const css = q => page.locator(q);
  const test = id => page.getByTestId(id);
  const count = async () => Number((await database.get('SELECT COUNT(*) n FROM reservations')).n);
  const requests = [];
  page.on('request', req => {
    if (req.url() === endpoint && req.method() === 'POST') requests.push([req.headers()['idempotency-key'],req.postData()]);
  });
  const lose = async () => page.route(endpoint,async r => {
    const saved = await r.fetch();
    assert.equal(saved.status(),201);
    await r.abort('connectionreset');
  },{times:1});
  const verify = async (start, action) => {
    const response = page.waitForResponse(r => r.url() === endpoint && r.request().method() === 'POST');
    await action();
    assert.equal((await response).status(),200);
    assert.equal(requests.length,start+2);
    assert.ok(requests[start][0]);
    assert.deepEqual(requests[start],requests[start+1]);
  };
  await page.goto(route+'thuc-don.html');
  await css('[data-menu-available]').check();
  await css('[data-menu-filter="trung"]').click();
  await css('[data-menu-query]').fill('ga cung bao');
  await page.reload();
  await see('1 trong 44 món');
  assert.equal(await css('[data-menu-query]').inputValue(),'ga cung bao');
  assert.equal(await css('[data-menu-available]').isChecked(),true);
  await css('[data-menu-reset]').click();
  await see('44 món');
  pass('G01 FR-RES-001 Web giữ nhóm món, từ khóa và bộ lọc sau F5, xóa bộ lọc về 44 món.');

  await page.goto(route+'tra-cuu.html');
  await css('#lookup-code').fill('ABC');
  await css('#lookup-phone').fill('09+00000011');
  await css('[data-lookup-submit]').click();
  await css('#lookup-code-error').waitFor();
  await css('#lookup-phone-error').waitFor();
  assert.equal(await css('[data-lookup-result]').isVisible(),false);
  await page.setViewportSize({width:1366,height:930});
  await page.goto(route+'dat-ban.html');
  await css('#booking-name').fill('Nguyễn Gia Hân');
  await css('#booking-phone').fill('123');
  await css('#booking-date').fill(date);
  await css('#booking-time').selectOption('18:30');
  await css('#booking-guests').selectOption('4');
  await css('button[type=submit]').first().click();
  await css('#booking-phone-error').waitFor();
  assert.equal(requests.length,0);
  await take('validation');
  pass('G02 FR-RES-002/004 Chặn mã, điện thoại sai, giữ biểu mẫu và không tạo lượt đặt.');
  await css('#booking-phone').fill('0900000521');
  await page.reload();
  await see(/Đã khôi phục thông tin chưa gửi/);
  assert.equal(await css('#booking-name').inputValue(),'Nguyễn Gia Hân');
  assert.equal(await css('#booking-time').inputValue(),'18:30');
  assert.equal(await css('#booking-guests').inputValue(),'4');
  assert.equal(await css('#booking-date').inputValue(),date);
  await css('[data-booking-discard]').click();
  await css('[data-booking-keep]').click();
  await take('restored');
  assert.equal(await count(),0);
  pass('G03 NFR-USE-003 Web khôi phục đủ năm trường sau F5, tiếp tục nhập mà chưa giữ bàn.');
  await css('[data-booking-step=form] button[type=submit]').click();
  await lose();
  await css('[data-booking-confirm]').click();
  await see('Chưa xác nhận được kết quả đặt bàn');
  assert.equal(await count(),1);
  await page.reload();
  await see('Thử xác nhận lại');
  assert.equal(requests.length,1);
  assert.ok(await css('[data-booking-edit]').isDisabled());
  await take('web-uncertain');
  await verify(0,()=>css('[data-booking-confirm]').click());
  await css('[data-booking-code]').waitFor();
  assert.equal(await count(),1);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('sanmi.booking.v1')),null);
  pass('G04 AC-SRS-023 Web mất phản hồi sau ghi, F5 không tự đặt, thử lại HTTP 200 và một lượt trong MySQL.');

  await page.setViewportSize({width:390,height:844});
  await page.goto(site);
  await test('tab-menu').click();
  await test('menu-search').fill('ramen');
  await test('menu-available').click();
  await test('tab-home').click();
  await test('tab-menu').click();
  await see('Ramen');
  assert.equal(await test('menu-search').inputValue(),'ramen');
  await test('tab-booking').click();
  await test('booking-date-'+date).click();
  await test('booking-time-19:30').click();
  await test('booking-guests-2').click();
  await test('booking-name').fill('Lê Thu Trang');
  await test('booking-phone').fill('0900000522');
  await test('tab-home').click();
  await test('tab-booking').click();
  assert.equal(await test('booking-name').inputValue(),'Lê Thu Trang');
  await page.reload();
  await test('tab-booking').click();
  await see(/Đã khôi phục thông tin chưa gửi/);
  assert.equal(await test('booking-phone').inputValue(),'0900000522');
  await test('booking-discard').click();
  await see('Bỏ thông tin đặt bàn chưa gửi?');
  await take('discard');
  await test('booking-delete').click();
  await page.reload();
  await test('tab-booking').click();
  assert.equal(await test('booking-name').inputValue(),'');
  assert.equal(await count(),1);
  pass('G05 Customer Expo Web giữ bộ lọc và biểu mẫu, xác nhận bỏ xóa dữ liệu sau khi tải lại.');

  await test('booking-date-'+date).click();
  await test('booking-time-19:30').click();
  await test('booking-phone').fill('09+00000052');
  await test('booking-review').click();
  await see('Nhập tên người đặt bàn.');
  await see('Nhập số điện thoại hợp lệ.');
  assert.equal(requests.length,2);
  await test('booking-name').fill('Lê Thu Trang');
  await test('booking-phone').fill('0900000522');
  await test('booking-review').click();
  await lose();
  await test('booking-submit').click();
  await see('Chờ xác nhận đặt bàn');
  await page.reload();
  await test('tab-booking').click();
  await see('Thử lại yêu cầu');
  assert.equal(requests.length,3);
  assert.equal(await test('reservation-code').count(),0);
  await take('mobile-uncertain');
  await verify(2,()=>test('booking-submit').click());
  await test('reservation-code').waitFor();
  assert.equal(await count(),2);
  const code = await test('reservation-code').innerText();
  await take('recovered');
  pass('G06 AC-SRS-023 Expo Web chặn hai lỗi, khôi phục mã yêu cầu sau F5, chỉ có một bản ghi mới.');
  await test('tab-home').click();
  await call(null,'/reservations/cancel',{code,phone:'0900000522'});
  await test('tab-booking').click();
  await see('Đã hủy');
  await take('status');
  assert.equal(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.startsWith('sanmi.booking.')).length),0);
  pass('G07 FR-RES-008 Khi trở lại phiếu, ứng dụng đọc trạng thái đã hủy từ máy chủ và xóa bản nháp.');

  // Inject a quota error only when trying to store the key, after the form has been saved.
  const denyKey = () => page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key,value) {
      if (this === sessionStorage && key.startsWith('sanmi.booking.') &&
          (JSON.parse(value).requestKey || JSON.parse(value).key)) {
        throw new DOMException('QA key storage full','QuotaExceededError');
      }
      return original.call(this,key,value);
    };
    window.restoreKeyStorage = () => { Storage.prototype.setItem = original; };
  });
  const allowKey = () => page.evaluate(() => window.restoreKeyStorage());
  await page.setViewportSize({width:1366,height:930});
  await page.goto(route+'dat-ban.html');
  await css('#booking-name').fill('Khách thử lưu');
  await css('#booking-phone').fill('0900000528');
  await css('#booking-date').fill(date);
  await css('#booking-time').selectOption('17:30');
  await css('#booking-guests').selectOption('2');
  await css('[data-booking-step=form] button[type=submit]').click();
  await denyKey();
  await css('[data-booking-confirm]').click();
  await see('Chưa gửi đặt bàn vì không lưu được mã yêu cầu');
  assert.equal(requests.length,4);
  assert.equal(await count(),2);
  await take('web-storage');
  await allowKey();
  await css('[data-booking-confirm]').click();
  await css('[data-booking-code]').waitFor();
  assert.equal(requests.length,5);
  assert.equal(await count(),3);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('sanmi.booking.v1')),null);
  pass('G08 Web hết dung lượng khi lưu mã, chặn POST, khôi phục lưu trữ rồi xác nhận đúng một lượt.');

  await page.setViewportSize({width:390,height:844});
  await page.goto(site);
  await test('tab-booking').click();
  await test('booking-date-'+date).click();
  await test('booking-time-20:00').click();
  await test('booking-guests-2').click();
  await test('booking-name').fill('Khách ứng dụng');
  await test('booking-phone').fill('0900000529');
  await test('booking-review').click();
  await denyKey();
  await test('booking-submit').click();
  await see(/Chưa gửi đặt bàn vì không lưu được mã yêu cầu/);
  assert.equal(requests.length,5);
  assert.equal(await count(),3);
  await take('mobile-storage');
  await allowKey();
  await test('booking-submit').click();
  await test('reservation-code').waitFor();
  assert.equal(requests.length,6);
  assert.equal(await count(),4);
  pass('G09 Expo Web chặn POST khi chưa lưu được mã, giữ biểu mẫu và tạo đúng một lượt sau khi thử lại.');
}

async function staff({ page, site, password, database, btn, click, input, see, login, take, pass }) {
  const session = '**/api/v1/auth/session';
  const freshPassword = password + 'n';
  await page.goto(site);
  await login('waiter');
  await see(/Bồi bàn vui lòng đăng nhập/);
  await page.reload();
  await btn('Đăng nhập').waitFor();
  assert.equal(await page.evaluate(()=>sessionStorage.length),0);
  pass('S01 AC-SRS-013 Tài khoản bồi bàn không được giữ phiên trên Web nhân viên.');

  await database.run("UPDATE employees SET must_change_password=1 WHERE username='receptionist'");
  await login('receptionist');
  await see(/Tài khoản cần đổi mật khẩu/);
  await input('Mật khẩu mới').fill(freshPassword);
  await input('Nhập lại mật khẩu mới').fill('mismatch');
  await click('Lưu mật khẩu mới');
  await see('Hai lần nhập mật khẩu mới chưa khớp.');
  await take('change');
  await input('Nhập lại mật khẩu mới').fill(freshPassword);
  await click('Lưu mật khẩu mới');
  await see('Đã đổi mật khẩu. Hãy đăng nhập lại.');
  const changed = await database.get("SELECT COUNT(*) n FROM staff_actions WHERE action='change-password'");
  assert.equal(changed.n,1);
  pass('S02 FR-ADM-003 Đổi mật khẩu bắt buộc, chặn xác nhận lệch, lưu một sự kiện và yêu cầu đăng nhập lại.');

  await login('receptionist',freshPassword);
  await btn('Làm mới').waitFor();
  const sessionHit = page.waitForResponse(r => r.url().endsWith('/auth/session'));
  await page.reload();
  assert.equal((await sessionHit).status(),200);
  await btn('Làm mới').waitFor();
  await see('Lễ tân SANMI');
  assert.ok(await page.evaluate(p=>!JSON.stringify(sessionStorage).includes(p) && localStorage.length===0,freshPassword));
  await take('session');
  pass('S03 NFR-SEC-003 F5 phục hồi phiên lễ tân qua máy chủ, không lưu mật khẩu.');

  await page.route(session, route=>route.abort(),{times:1});
  await page.reload();
  await see(/Chưa kiểm tra được phiên đăng nhập/);
  assert.equal(await btn('Đăng xuất').count(),0);
  await take('offline');
  await click('Thử lại');
  await btn('Làm mới').waitFor();
  pass('S04 NFR-REL-002 Mất mạng khi mở lại không lộ bảng điều hành, thử lại phục hồi quyền.');

  await database.run("UPDATE employee_tokens SET expires_at_ms=1 WHERE employee_id='demo-reception'");
  await click('Làm mới');
  await see(/Phiên đăng nhập đã hết hạn/);
  await take('expired');
  await page.reload();
  await btn('Đăng nhập').waitFor();
  assert.equal(await page.evaluate(()=>sessionStorage.length),0);
  pass('S05 FR-ADM-002 Phiên hết hạn khi đang làm việc đưa về đăng nhập, F5 không vào lại.');

  await login('cashier');
  await btn('Làm mới').waitFor();
  const response = page.waitForResponse(r=>r.url().endsWith('/auth/logout'));
  await click('Đăng xuất');
  assert.equal((await response).status(),204);
  await page.reload();
  await btn('Đăng nhập').waitFor();
  assert.equal((await database.get("SELECT COUNT(*) n FROM employee_tokens WHERE employee_id='demo-cashier'")).n,0);
  pass('S06 Đăng xuất thu ngân xóa phiên của thẻ trình duyệt và thu hồi quyền ở MySQL.');

  for(let i=0;i<5;i++){
    await login('kitchen2','SaiMatKhauThu');
    await see(i===4 ? /Tài khoản tạm khóa/ : /Tên đăng nhập hoặc mật khẩu không hợp lệ/);
  }
  await take('locked');
  assert.equal((await database.get("SELECT failed_attempts n FROM employees WHERE username='kitchen2'")).n,5);
  pass('S07 FR-ADM-004 Sau năm lần nhập sai, Web hiển thị khóa tạm 15 phút.');
}

async function tablet({page, site, api, call, database, login, click, btn, input, see, take, pass}) {
  const open = async (tableCode,guests,waiterId='demo-waiter') => (await call('receptionist','/reception/walk-ins',{
    tableCode, guests, waiterId,
  })).session;
  const a = await open('B03',4), b = await open('B01',2);
  const other = await open('B04',3,'demo-waiter-2');
  const table = s => 'Bàn ' + s.tableCode + ', ' + s.guests + ' khách, phiên ' + s.id;
  const orders = api + '/api/v1/waiter/sessions/' + a.id + '/order-batches';
  const count = async table => (await database.get('SELECT COUNT(*) n FROM '+table)).n;
  const saved = () => see(/Đã lưu trên thiết bị lúc/);
  const edit = async (s,n) => {
    await click(table(s));
    await click(n ? 'Tiếp tục nháp · ' + n + ' suất' : '+ Thêm đợt gọi');
    await btn('Thêm Bulgogi').waitFor();
  };
  const review = () => click('Xem lại đợt gọi');
  const send = () => click('Xác nhận gửi bếp');
  const requests = [];
  page.on('request',req=>{
    if(req.url()===orders && req.method()==='POST') requests.push([req.headers()['idempotency-key'],req.postData()]);
  });

  await page.goto(site);
  await login('waiter');
  await edit(a,0);
  await page.context().setOffline(true);
  await click('Làm mới');
  await see(/Không kết nối được/);
  await click('Thêm Bulgogi');
  await click('Thêm Bulgogi');
  await input('Ghi chú suất 1').fill('Ít ngọt');
  await input('Ghi chú suất 2').fill('Dị ứng mè');
  await saved();
  await click('Về phiên');
  await click('Tiếp tục nháp · 2 suất');
  await btn('Thêm Bulgogi').waitFor();
  await see(/Có ghi chú dị ứng/);
  assert.ok(await btn('Xem lại đợt gọi').isDisabled());
  await take('offline');
  await page.context().setOffline(false);
  await click('Làm mới');
  await page.getByText(/Không kết nối được/).waitFor({state:'detached'});
  assert.equal(await count('kitchen_tickets'),0);
  assert.equal(requests.length,0);
  pass('T01 FR-ORD-010 Mất mạng vẫn sửa hai suất riêng, quay lại nháp, nối mạng chưa có phiếu bếp.');

  await click('Về phiên');
  await edit(b,0);
  await click('Thêm Bibimbap');
  await input('Ghi chú suất 1').fill('Không cay');
  await saved();
  await page.reload();
  await see(/Đã khôi phục bản nháp của 2 bàn/);
  await click(table(a));
  await btn('Tiếp tục nháp · 2 suất').waitFor();
  assert.ok(await btn('Yêu cầu tính tiền').isDisabled());
  await take('two-tables');
  await edit(b,1);
  assert.equal(await input('Ghi chú suất 1').inputValue(),'Không cay');
  await click('Về phiên');
  await edit(a,2);
  assert.equal(await input('Ghi chú suất 1').inputValue(),'Ít ngọt');
  assert.equal(await input('Ghi chú suất 2').inputValue(),'Dị ứng mè');
  assert.equal(await count('order_batches'),0);
  await take('reopen');
  pass('T02 FR-ORD-002/007 F5 phục hồi đúng bàn B01 và B03, giữ ghi chú và chặn tính tiền khi còn nháp.');

  await click('Về phiên');
  await click('Đăng xuất');
  await take('logout');
  await click('Vẫn đăng xuất');
  await login('waiter2');
  await btn(table(other)).waitFor();
  assert.equal(await btn(table(a)).count(),0);
  assert.doesNotMatch(await page.locator('body').innerText(),/suất chưa gửi|Dị ứng mè|Không cay/);
  await take('isolation');
  await click('Đăng xuất');
  await login('waiter');
  await see(/Đã khôi phục bản nháp của 2 bàn/);
  pass('T03 AC-SRS-013 Đổi người dùng không lộ nháp, đăng nhập lại đúng tài khoản phục hồi đủ hai bàn.');

  const change = async (session,waiterId) => call('receptionist','/reception/sessions/'+session.id+'/assignment',{waiterId},'PATCH');
  await click(table(b));
  await btn('Tiếp tục nháp · 1 suất').waitFor();
  await change(b,'demo-waiter-2');
  await click('Làm mới');
  await see(/Phiên đã đóng hoặc chuyển/);
  await btn(table(b)).waitFor({state:'detached'});
  await page.waitForFunction(()=>!JSON.stringify(localStorage).includes('Không cay'));
  assert.equal(await count('order_batches'),0);
  pass('T04 FR-ORD-001 Chuyển B01 cho người khác làm mất quyền xem, loại đúng bản nháp cũ của B01.');

  const product = (await call('waiter','/waiter/menu')).items.find(item=>item.id==='dish-bulgogi');
  await call('manager','/management/menu-items/'+product.id,{
    expectedVersion:product.version, price:product.price+10000,availability:'available',stationCode:'NOODLE',
  },'PATCH');
  await page.reload();
  await edit(a,2);
  await see(/Thực đơn đã thay đổi/);
  assert.ok(await btn('Xem lại đợt gọi').isDisabled());
  await take('changed');
  const update = page.getByRole('button',{ name:/Cập nhật .*199.*Bếp mì/ });
  assert.equal(await update.count(),2);
  await update.first().click();
  assert.ok(await btn('Xem lại đợt gọi').isDisabled());
  await update.first().click();
  await saved();
  assert.equal(requests.length,0);
  pass('T05 FR-ORD-010 Đổi giá và trạm yêu cầu rà soát cả hai suất trước khi gửi.');

  await review();
  await page.route(orders, async route=>{
    const response = await route.fetch();
    assert.equal(response.status(),201);
    await route.abort('connectionreset');
  },{times:1});
  await send();
  await btn('Kiểm tra kết quả').waitFor();
  await page.reload();
  await click(table(a));
  await click('Kiểm tra đợt vừa gửi');
  await btn('Kiểm tra kết quả').waitFor();
  assert.equal(await count('order_batches'),1);
  await take('pending');
  await click('Kiểm tra kết quả');
  await see(/Đã lưu đợt gọi/);
  await see('Đợt gọi #1');
  await take('resolved');
  assert.equal(requests.length,1);
  assert.equal(await count('kitchen_tickets'),1);
  assert.equal(await count('order_items'),2);
  await page.reload();
  await click(table(a));
  await btn('+ Thêm đợt gọi').waitFor();
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('sanmi.drafts.')).length),0);
  pass('T06 ERR-05 Sau mất phản hồi và F5, tra cứu tìm đúng 1 đợt, 1 phiếu, 2 suất, không gửi lại.');

  await click('+ Thêm đợt gọi');
  await click('Thêm Bibimbap');
  await review();
  await page.route(orders,r=>r.abort('failed'),{times:1});
  await send();
  await click('Kiểm tra kết quả');
  await btn('Gửi lại cùng mã').waitFor();
  await take('retry');
  await page.reload();
  await click(table(a));
  await click('Kiểm tra đợt vừa gửi');
  await btn('Kiểm tra kết quả').waitFor();
  assert.equal(await btn('Gửi lại cùng mã').count(),0);
  await click('Kiểm tra kết quả');
  await click('Gửi lại cùng mã');
  await see(/Đã lưu đợt gọi #2/);
  assert.equal(requests.length,3);
  assert.deepEqual(requests[1],requests[2]);
  assert.equal(await count('order_batches'),2);
  pass('T07 AC-SRS-008 Ngắt trước khi lưu, 404, F5 phải tra lại, chủ động gửi cùng mã và nội dung chỉ thêm một đợt.');

  await click('+ Thêm đợt gọi');
  await btn('Thêm Bibimbap').waitFor();
  await page.evaluate(()=>{
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key,value) {
      if (key.startsWith('sanmi.drafts.')) throw new DOMException('QA quota','QuotaExceededError');
      return original.call(this,key,value);
    };
    window.restoreStorage = ()=>{ Storage.prototype.setItem = original; };
  });
  await click('Thêm Bibimbap');
  await see(/Chưa lưu được trên thiết bị/);
  assert.ok(await btn('Xem lại đợt gọi').isDisabled());
  await take('storage');
  await page.evaluate(()=>window.restoreStorage());
  await click('Thử lưu lại');
  await saved();
  await page.reload();
  await edit(a,1);
  assert.equal(requests.length,3);
  pass('T08 NFR-USE-003 Mô phỏng hết dung lượng, cảnh báo và chặn gửi, lưu lại thành công sau khi gỡ lỗi.');

  await database.run("DELETE FROM employee_tokens WHERE employee_id='demo-waiter'");
  await click('Làm mới');
  await see(/Phiên đăng nhập đã hết hạn/);
  await login('waiter');
  await see(/Đã khôi phục bản nháp của 1 bàn/);
  await call('cashier','/cashier/sessions/'+a.id+'/billing-request',{expectedVersion:3});
  await page.reload();
  await edit(a,1);
  await see(/Phiên đã khóa gọi món/);
  assert.ok(await btn('Xem lại đợt gọi').isDisabled());
  assert.ok(await btn('Thêm Bibimbap').isDisabled());
  await take('billing-lock');
  await click('Bỏ suất 1');
  await page.waitForFunction(()=>localStorage.length===0);
  assert.equal(await count('order_batches'),2);
  pass('T09 FR-ORD-010 Hết phiên đăng nhập vẫn giữ nháp đúng người, khóa tính tiền chặn gửi thêm và cho bỏ suất.');

  await page.evaluate(()=>{
    const key = 'sanmi.drafts.v1.'+encodeURIComponent('http://127.0.0.1:5002')+'.demo-waiter';
    localStorage.setItem(key,'{bad');
  });
  await page.reload();
  await btn('Bỏ dữ liệu nháp bị lỗi').waitFor();
  await click('Bỏ dữ liệu nháp bị lỗi');
  await take('corrupt');
  await click('Xác nhận bỏ');
  await btn(table(a)).waitFor();
  assert.equal(await count('order_batches'),2);
  assert.equal(requests.length,3);
  pass('T10 Cách ly dữ liệu cục bộ hỏng, chỉ xóa khi xác nhận, giữ nguyên hai đợt chính thức.');
}
