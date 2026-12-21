const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const { chromium } = require('playwright-core')
const api = process.env.SANMI_GUEST_QA_API || 'http://127.0.0.1:5000'
const app = process.env.SANMI_GUEST_QA_MOBILE || 'http://127.0.0.1:8082'
const evidence = process.env.SANMI_EVIDENCE || path.resolve(__dirname, 'evidence')
const client = process.env.SANMI_BROWSER || 'msedge'
const mobilePhone = '0900000421'
const webPhone = '0900000422'
const created = []
const take = (page, name) => page.screenshot({ path: path.join(evidence, 'customer-' + name + '.png'), animations: 'disabled' })
const text = (locator, value) => locator.filter({ hasText: value }).waitFor({ state: 'visible' })
function pass(message) { console.log('PASS ' + message) }
async function webLookup(page, code, phone) {
  await page.goto(api + '/home/tra-cuu.html')
  await page.locator('#lookup-code').fill(code)
  await page.locator('#lookup-phone').fill(phone)
  await page.locator('[data-lookup-submit]').click()
  await text(page.locator('[data-reservation-code]'), code)
}
async function webBook(page, date, phone, guests = 4) {
  await page.goto(api + '/home/dat-ban.html')
  await page.locator('#booking-name').fill('Khách thử SANMI')
  await page.locator('#booking-phone').fill(phone)
  await page.locator('#booking-date').fill(date)
  await page.locator('#booking-time').selectOption('18:30')
  await page.locator('#booking-guests').selectOption(String(guests))
  await page.locator('[data-booking-step="form"] button[type="submit"]').click()
  await page.locator('[data-booking-confirm]').click()
}
async function appLookup(page, code, phone) {
  await page.getByTestId('tab-lookup').click()
  await page.getByTestId('lookup-code').fill(code)
  await page.getByTestId('lookup-phone').fill(phone)
  await page.getByTestId('lookup-submit').click()
}
async function webOnly(browser, date) {
  const phone = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true })
  phone.setDefaultTimeout(30000)
  const web = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  web.setDefaultTimeout(30000)
  try {
    for (const page of [phone, web]) {
      for (const file of ['index', 'thuc-don', 'dat-ban', 'tra-cuu']) {
        await page.goto(api + '/home/' + file + '.html')
        await page.evaluate(() => document.fonts.ready)
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'overflow: ' + file)
      }
    }
    pass('NFR-USE-002 360×800 + 1366×900, 4 pages without horizontal overflow')
    await phone.route('**/api/v1/menu', route => route.abort('failed'), { times: 1 })
    await phone.goto(api + '/home/thuc-don.html')
    await text(phone.locator('[data-menu-refresh]'), 'Thử tải lại')
    await phone.locator('[data-menu-refresh]').click()
    await text(phone.locator('[data-menu-hours]'), '11:30–15:30')
    await phone.locator('[data-menu-query]').fill('karaage')
    await text(phone.locator('#dish-karaage .entry-stock'), 'Tạm hết')
    await phone.locator('[data-menu-available]').check()
    await phone.locator('[data-menu-empty]').waitFor()
    await phone.locator('[data-menu-reset]').click()
    await text(phone.locator('[data-menu-count]'), '44 món')
    pass('FR-RES-001 Web retry after lost menu response, availability filter, empty state and reset')
    await web.goto(api + '/home/thuc-don.html')
    await text(web.locator('[data-menu-hours]'), '11:30–15:30')
    const menu = await (await fetch(api + '/api/v1/menu')).json()
    const dishes = menu.categories.flatMap(group => group.items)
    assert.equal(dishes.length, 44)
    assert.deepEqual(await web.locator('[data-menu-item]').evaluateAll(items => items.map(el => [
      el.id, Number(el.querySelector('.entry-price').textContent.replace(/\D/g, '')), el.dataset.menuAvailability,
    ]).sort()), dishes.map(item => [item.id, item.price, item.availability]).sort())
    await web.locator('[data-menu-filter="trung"]').click()
    await web.locator('[data-menu-query]').fill('ga cung bao')
    await text(web.locator('[data-menu-count]'), /^1 trong 44/)
    await web.locator('[data-menu-browser]').evaluate(el => el.scrollIntoView({ behavior: 'instant' }))
    await web.waitForTimeout(800)
    if (client === 'msedge') await take(web, 'web-menu')
    pass('FR-RES-001 Web matches API for 44 prices/statuses, shared hours, unaccented cuisine search')
    await phone.route('**/api/v1/reservations/config', route => route.abort('failed'), { times: 1 })
    await phone.goto(api + '/home/dat-ban.html')
    await phone.locator('[data-booking-config-retry]').click()
    await phone.locator('#booking-name').fill('Minh An')
    await phone.locator('#booking-phone').fill('123')
    await phone.locator('[data-booking-step="form"] button[type="submit"]').click()
    await phone.locator('#booking-phone-error').waitFor()
    assert.equal(await phone.locator('#booking-name').inputValue(), 'Minh An')
    pass('FR-RES-002 Web calendar retry, invalid phone rejected, other fields preserved')
    await webBook(web, date, webPhone, 8)
    await web.locator('[data-booking-code]').waitFor()
    const code = await web.locator('[data-booking-code]').innerText()
    created.push({ code, phone: webPhone })
    await text(web.locator('[data-booking-late]'), '15 phút')
    await webBook(phone, date, mobilePhone, 8)
    await text(phone.locator('[data-booking-failure-title]'), 'Đã hết bàn')
    if (client === 'msedge') await take(phone, 'web-no-table')
    await phone.locator('[data-booking-edit]').click()
    assert.equal(await phone.locator('#booking-phone').inputValue(), mobilePhone)
    assert.equal(await phone.locator('#booking-guests').inputValue(), '8')
    pass('FR-RES-003 Web no second 8-person table at 18:30, editing preserves draft')
    await webLookup(web, code, webPhone)
    await web.locator('[data-lookup-cancel]').click()
    await web.locator('[data-lookup-keep]').click()
    await web.locator('[data-lookup-refresh]').click()
    await text(web.locator('[data-lookup-status]'), 'Đã xác nhận')
    await web.route('**/api/v1/reservations/cancel', async route => {
      const reply = await route.fetch()
      assert.equal(reply.status(), 200)
      await route.abort('connectionreset')
    }, { times: 1 })
    await web.locator('[data-lookup-cancel]').click()
    await web.locator('[data-lookup-cancel-confirm]').click()
    await text(web.locator('[data-lookup-status]'), 'Đã hủy')
    await web.locator('[data-lookup-rebook]').waitFor()
    await web.locator('#lookup-phone').fill(mobilePhone)
    await web.locator('[data-lookup-submit]').click()
    await text(web.locator('[data-lookup-feedback]'), 'Không tìm thấy')
    assert.ok(await web.locator('[data-lookup-result]').isHidden())
    pass('FR-RES-004/005 Web keep, refresh, reconcile cancellation after lost reply, reject wrong phone')
  } finally {
    await web.close()
    await phone.close()
  }
}

async function mobileWeb(browser, date) {
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const desktop = await browser.newPage({ viewport: { width: 1200, height: 900 } })
  mobile.setDefaultTimeout(60000)
  desktop.setDefaultTimeout(30000)
  try {
    await mobile.goto(app, { timeout: 120000 })
    await mobile.getByText('11:30–15:30', { exact: true }).waitFor({ timeout: 120000 })
    await mobile.route('**/api/v1/menu', route => route.abort('failed'), { times: 1 })
    await mobile.getByTestId('tab-menu').click()
    await mobile.getByText('Tải lại thực đơn', { exact: true }).click()
    await mobile.getByText('44 món', { exact: true }).waitFor()
    await mobile.getByTestId('menu-search').fill('ga cung bao')
    await mobile.getByText('Gà Cung Bảo', { exact: true }).waitFor()
    await mobile.getByTestId('menu-search').fill('karaage')
    await mobile.getByText('Tạm hết', { exact: true }).waitFor()
    await mobile.getByTestId('menu-available').click()
    await mobile.getByText('0 món', { exact: true }).waitFor()
    await mobile.getByText('Xóa bộ lọc', { exact: true }).click()
    await mobile.getByText('44 món', { exact: true }).waitFor()
    pass('FR-RES-001 Expo Web menu retry, unaccented search, sold-out item excluded, filter reset')
    const keys = []
    let committedCode
    await mobile.route('**/api/v1/reservations', async route => {
      if (route.request().method() !== 'POST') return route.continue()
      keys.push(route.request().headers()['idempotency-key'])
      if (keys.length > 1) return route.continue()
      const reply = await route.fetch()
      assert.equal(reply.status(), 201)
      committedCode = (await reply.json()).reservation.code
      created.push({ code: committedCode, phone: mobilePhone })
      return route.abort('connectionreset')
    })
    await mobile.getByTestId('tab-booking').click()
    await mobile.getByTestId('booking-date-' + date).click()
    await mobile.getByTestId('booking-time-18:30').click()
    await mobile.getByTestId('booking-name').fill('Minh An')
    await mobile.getByTestId('booking-phone').fill('123')
    await mobile.getByTestId('booking-review').click()
    await mobile.getByText('Nhập số điện thoại hợp lệ.').waitFor()
    await mobile.getByTestId('booking-phone').fill(mobilePhone)
    await mobile.getByTestId('booking-review').click()
    await mobile.getByTestId('booking-submit').click()
    await mobile.getByText('Chưa nhận được kết quả đặt bàn.', { exact: false }).waitFor()
    assert.equal(await mobile.getByTestId('reservation-code').count(), 0)
    await take(mobile, 'expo-retry')
    await Promise.all([
      mobile.waitForResponse(response => response.url() === api + '/api/v1/reservations'
        && response.request().method() === 'POST' && response.status() === 200),
      mobile.getByTestId('booking-submit').click(),
    ])
    await text(mobile.getByTestId('reservation-code'), committedCode)
    assert.equal(keys.length, 2)
    assert.equal(keys[0], keys[1])
    assert.match(keys[0], /^[0-9a-f-]{36}$/)
    pass('AC-SRS-023 Expo Web invalid phone rejected, lost creation response replayed as HTTP 200, same key and code')
    await mobile.getByTestId('manage-booking').click()
    await text(mobile.getByTestId('reservation-code'), committedCode)
    await mobile.getByTestId('tab-home').click()
    await webLookup(desktop, committedCode, mobilePhone)
    await desktop.locator('[data-lookup-cancel]').click()
    await desktop.locator('[data-lookup-cancel-confirm]').click()
    await text(desktop.locator('[data-lookup-status]'), 'Đã hủy')
    await mobile.getByTestId('tab-lookup').click()
    await text(mobile.getByTestId('reservation-status'), 'Đã hủy')
    assert.equal(await mobile.getByTestId('lookup-cancel').count(), 0)
    pass('AC-SRS-021 Expo Web → Web booking, lookup, cancel and refresh on tab re-entry')
    await webBook(desktop, date, webPhone)
    await desktop.locator('[data-booking-code]').waitFor()
    const webCode = await desktop.locator('[data-booking-code]').innerText()
    created.push({ code: webCode, phone: webPhone })
    await appLookup(mobile, webCode, '0900000423')
    await mobile.getByText('Không tìm thấy đặt bàn', { exact: false }).waitFor()
    assert.equal(await mobile.getByTestId('reservation-code').count(), 0)
    await appLookup(mobile, webCode, webPhone)
    await text(mobile.getByTestId('reservation-status'), 'Đã xác nhận')
    await webLookup(desktop, webCode, webPhone)
    await mobile.route('**/api/v1/reservations/cancel', async route => {
      const reply = await route.fetch()
      assert.equal(reply.status(), 200)
      await route.abort('connectionreset')
    }, { times: 1 })
    await mobile.getByTestId('lookup-cancel').click()
    await mobile.getByTestId('lookup-confirm-cancel').click()
    await text(mobile.getByTestId('reservation-status'), 'Đã hủy')
    await desktop.locator('[data-lookup-refresh]').click()
    await text(desktop.locator('[data-lookup-status]'), 'Đã hủy')
    pass('AC-SRS-021 Web → Expo Web wrong phone rejected, cancel reply lost, both clients refresh to canceled')
  } finally {
    await mobile.close()
    await desktop.close()
  }
}

async function main() {
  if (process.env.SANMI_GUEST_QA !== '1') throw Error('Use a dedicated MySQL test schema, then set SANMI_GUEST_QA=1')
  fs.mkdirSync(evidence, { recursive: true })
  const config = await (await fetch(api + '/api/v1/reservations/config')).json()
  const date = new Date(Date.parse(config.minDate + 'T00:00:00Z') + 5 * 86400000).toISOString().slice(0, 10)
  const browser = await chromium.launch({ channel: client, headless: true })
  try {
    console.log(client, browser.version(), 'Customer Web and Expo Web, date', date)
    await webOnly(browser, date)
    if (client === 'msedge') await mobileWeb(browser, date)
  } finally {
    await browser.close()
    await Promise.allSettled(created.map(data => fetch(api + '/api/v1/reservations/cancel', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    })))
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
