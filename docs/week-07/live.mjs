import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { withQA } from '../week-05/test/qa.mjs'

const { chromium } = createRequire(import.meta.url)('playwright-core')
const { WAITER_WEB, STAFF_WEB, SANMI_EVIDENCE } = process.env
assert.ok(WAITER_WEB && STAFF_WEB && SANMI_EVIDENCE)

await withQA(5001, STAFF_WEB, async ({ site, password, call, evidence, database }) => {
  const browser = await chromium.launch({ channel: 'msedge' })
  const shot = (page, name) => page.screenshot({ path: join(evidence, 'live-' + name + '.png') })
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  async function login(user) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    await page.goto(user === 'waiter' ? 'http://127.0.0.1:8081' : site)
    await page.getByLabel('Tên đăng nhập').fill(user)
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password)
    await button(page,'Đăng nhập').click()
    await button(page,'Làm mới').waitFor()
    return page
  }
  // Start before writing, so measured latency includes the write as well.
  async function measure(label, write, target) {
    const start = performance.now()
    const result = await write()
    await target.waitFor()
    const elapsed = Math.ceil(performance.now() - start)
    console.log(label + ' · ' + elapsed + ' ms')
    assert.ok(elapsed <= 3000, label + ' exceeded 3 s')
    return result
  }
  try {
    const waiter = await login('waiter')
    const kitchen = await login('kitchen2')
    const table = button(waiter,'Bàn B03, 4 khách, phiên 1')
    await measure('DiningSessionOpened', () => call('receptionist','/reception/walk-ins',
      { guests: 4, tableCode: 'B03', waiterId: 'demo-waiter' }), table)
    console.log('PASS W7-04 · B03 tự xuất hiện trên máy bồi bàn')
    const { items } = await call('waiter','/waiter/menu')
    const dishes = ['bulgogi','ramen'].map(name => {
      const item = items.find(i => i.id === 'dish-' + name)
      return { menuItemId: item.id, expectedPriceVnd: item.price }
    })
    const { batch } = await measure('OrderBatchSubmitted', () => call('waiter','/waiter/sessions/1/order-batches',
      { expectedSessionVersion: 1, items: dishes }), kitchen.getByText(/Bulgogi/).first())
    assert.equal(await kitchen.locator('.order-line').count(),1)
    assert.equal(await kitchen.getByText(/Ramen/).count(),0)
    await shot(kitchen, '01-hot')
    console.log('PASS W7-05 · KDS HOT tự nhận đúng một suất, không lộ NOODLE')
    const advance = (item, state) => call('kitchen','/kitchen/stations/' + item.stationCode + '/items/' + item.id,
      { state, expectedVersion: item.version }, 'PATCH').then(r => r.item)
    const noodle = await advance(batch.items[1], 'preparing')
    const hot = await advance(batch.items[0], 'preparing')
    const ready = name => waiter.getByText(new RegExp('Bàn B03.*' + name + '.*Sẵn sàng phục vụ'))
    const done = await measure('OrderItemReady', () => advance(hot, 'ready'), ready('Bulgogi'))
    await waiter.waitForTimeout(1500)
    assert.equal(await ready('Bulgogi').count(),1)
    assert.equal(await ready('Ramen').count(),0)
    await shot(waiter,'02-ready')
    console.log('PASS W7-06 · một thông báo sau nhiều lần đọc, Ramen đang chế biến')
    await waiter.context().setOffline(true)
    await advance(noodle,'ready')
    await waiter.getByText(/Chọn Làm mới để cập nhật/).first().waitFor()
    await shot(waiter,'03-offline')
    await waiter.context().setOffline(false)
    await ready('Ramen').waitFor()
    await ready('Bulgogi').waitFor()
    await shot(waiter,'04-resume')
    await call('waiter','/waiter/sessions/1/items/' + done.id + '/serve',{ expectedVersion: done.version })
    await ready('Bulgogi').waitFor({state:'detached'})
    await ready('Ramen').waitFor()
    await shot(waiter,'05-served')
    console.log('PASS W7-07 · khôi phục đúng hai suất khi có mạng, phục vụ xong chỉ còn Ramen')
    const clients = await Promise.all(Array.from({length:20}, async () =>
      (await call(null,'/auth/login',{username:'waiter',password})).token))
    assert.equal(new Set(clients).size,20)
    const begin = performance.now()
    const times = await Promise.all(clients.map(async token => {
      const res = await fetch('http://127.0.0.1:5001/api/v1/waiter/live',{ headers: {Authorization:'Bearer ' + token} })
      assert.equal(res.status,200)
      const { events } = await res.json()
      assert.deepEqual(events.map(e => e.entityId),[noodle.id])
      return Math.ceil(performance.now()-begin)
    }))
    times.sort((a,b) => a-b)
    assert.ok(times[18] <= 2000)
    assert.equal((await database.get('SELECT COUNT(*) n FROM order_items')).n,2)
    console.log('PASS W7-08 NFR-CAP-001 · 20 phiên đồng thời · P95 ' + times[18] + ' ms · max ' + times[19] + ' ms')
  } finally {
    await browser.close()
  }
}, { waiterRoot: WAITER_WEB })
