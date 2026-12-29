// Run with node tests/volunteer-ui.cjs. The server gets an empty in-memory
// ledger. Browser contexts have separate keys and cannot reach the internet.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync, mkdirSync } = require('node:fs')
const { chromium } = require('playwright-core')

const port = '48983'
const origin = 'http://localhost:' + port
const room = origin + '/volunteer/'
const api = origin + '/api/volunteer/'
const register = 'reg-jennie-wand-1906-74f88f262554'
const casualty = 'day-sebago-1906-0c0099b9a97f'
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function request(page, path, action) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().split('?')[0] === api + path),
    action(),
  ])
  assert.equal(response.status(), 200, path)
  return response.json()
}

async function fits(page, step) {
  await page.evaluate(() => document.fonts.ready)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), step + ' overflow')
  if (process.env.SHOTS) {
    mkdirSync(process.env.SHOTS, { recursive: true })
    await page.screenshot({ path: process.env.SHOTS + '/' + step + '.png', fullPage: true })
  }
}

const task = (page, hash) => request(page, 'next', () => page.goto(room + '#' + hash))
const button = (page, name) => page.getByRole('button', { name, exact: true })
const saved = (page) =>
  page
    .getByText(/Reading saved/)
    .first()
    .waitFor()

async function test() {
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { PORT: port },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER || (existsSync(chrome) ? chrome : undefined),
    })
    const errors = []
    const archive = []
    async function reader(width, height) {
      const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' })
      page.setDefaultTimeout(8000)
      page.on('pageerror', (e) => errors.push(e.message))
      await page.context().route('**/*', async (route) => {
        const r = route.request()
        if (new URL(r.url()).origin === origin) return route.continue()
        if (r.url() === 'https://archive.org/download/HECCR1890/1906/page/n13.jpg') {
          archive.push(await r.allHeaders())
          // A tall, local stand-in exercises the viewport without a network request.
          return route.fulfill({
            contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1400"><rect width="1000" height="1400" fill="white"/></svg>',
          })
        }
        errors.push('Unexpected request to ' + new URL(r.url()).origin)
        return route.abort()
      })
      return page
    }

    const desktop = await reader(1440, 960)
    const phone = await reader(390, 844)
    const started = performance.now()
    const first = await request(desktop, 'next', () => desktop.goto(origin + '/volunteer'))
    assert.equal(first.task.id, register)
    await desktop.locator('.vv-stage').waitFor()
    const handoff = (page) => page.getByRole('link', { name: /Research this ship with your agent/ })
    assert.equal(await handoff(desktop).count(), 0)
    await fits(desktop, 'First assignment')
    const field = desktop.locator('#value')
    await field.fill('1883')

    // Lose the response *after* the write committed. Retry should recover
    // the original receipt, with one reading and the typed answer intact.
    let original
    await desktop.route(
      api + 'read',
      async (route) => {
        const response = await route.fetch({ maxRedirects: 0 })
        original = await response.json()
        await route.abort()
      },
      { times: 1 },
    )
    await Promise.all([
      desktop.waitForEvent('requestfailed', (r) => r.url() === api + 'read'),
      desktop.locator('#save').click(),
    ])
    await desktop
      .getByRole('alert')
      .filter({ hasText: /confirm|retry/i })
      .waitFor()
    assert.equal(original.status, 'pending')
    assert.equal(await field.inputValue(), '1883')
    const retry = await request(desktop, 'read', () => desktop.locator('#save').click())
    assert.deepEqual(retry, original)
    await saved(desktop)
    console.log(
      'Time to automated first receipt, including failed response and retry:',
      Math.round(performance.now() - started),
      'ms',
    )
    assert.equal(await handoff(desktop).getAttribute('href'), '/wrecks/' + first.task.slug + '#research')
    await fits(desktop, 'Saved')
    if (existsSync('edition.sqlite')) {
      await handoff(desktop).click()
      await desktop.locator('#research').waitFor()
      assert.equal(desktop.url(), origin + '/wrecks/' + first.task.slug + '#research')
    }
    console.log('PASS first local scan and lost-receipt recovery')

    const review = await task(phone, 'review')
    assert.equal(review.task.id, register)
    await phone.locator('.vv-stage').waitFor()
    assert.equal(await phone.inputValue('#value'), '')
    assert.doesNotMatch(await phone.locator('main').innerText(), /1883/)
    assert.equal(await handoff(phone).count(), 0)
    await fits(phone, 'Blind review')
    await phone.fill('#value', '1883')
    const second = await request(phone, 'read', () => phone.locator('#save').click())
    assert.equal(second.status, 'agreed')
    assert.equal(second.readings, 2)
    await saved(phone)
    const results = await request(phone, 'results', () => phone.goto(room + '#results'))
    assert.equal(results.items[0].answer, '1883')
    await phone.getByText(/1883/).first().waitFor()
    await fits(phone, 'Reviewed results')
    const log = await request(phone, 'history', () =>
      phone.getByRole('link', { name: 'My readings', exact: true }).first().click(),
    )
    assert.equal(log.total, 1)
    await button(phone, 'Withdraw').click()
    await fits(phone, 'Confirm withdrawal')
    const removed = await request(phone, 'withdraw', () => button(phone, 'Confirm withdrawal').click())
    assert.equal(removed.status, 'pending')
    assert.equal(removed.answer, null)
    assert.equal((await request(desktop, 'results', () => desktop.goto(room + '#results'))).total, 0)
    console.log('PASS blind mobile review, agreement, results and withdrawal')

    const counts = () => desktop.request.get(api + 'progress').then((r) => r.json())
    const progress = await counts()
    assert(progress.total >= 1000)
    assert.equal(progress.readings, 1)
    assert.equal((await task(phone, 'daily')).task.id, progress.daily)
    const record = await task(phone, 'record')
    assert.equal(record.task.source, 'ireland')
    await phone.getByText(record.task.excerpt, { exact: false }).first().waitFor()
    await fits(phone, 'Account')
    const next = await request(phone, 'next', () => phone.locator('#skip').click())
    assert.notEqual(next.task.id, record.task.id)
    assert.equal((await counts()).readings, 1)
    console.log('PASS daily assignment, account and skip')

    const day = await task(phone, 'task=' + casualty)
    assert.equal(day.task.id, casualty)
    assert.doesNotMatch(await phone.locator('main').innerText(), /17 March/)
    await phone.locator('.vv-load').waitFor()
    await fits(phone, 'Archive prompt')
    assert.equal(archive.length, 0)
    assert(await phone.locator('#save').isDisabled())
    await phone.locator('.vv-load').click()
    await phone.locator('.vv-stage').waitFor()
    assert.equal(archive.length, 1)
    for (const header of ['authorization', 'referer', 'cookie']) assert(!archive[0][header])
    const left = () => phone.locator('.vv-stage').evaluate((el) => el.scrollLeft)
    const dateColumn = await left()
    await button(phone, 'Show vessel name').click()
    assert((await left()) < dateColumn)
    await button(phone, 'Show date column').click()
    assert.equal(await left(), dateColumn)
    const scale = await phone.locator('.vv-amount').textContent()
    await button(phone, 'Zoom in').click()
    assert.notEqual(await phone.locator('.vv-amount').textContent(), scale)
    await button(phone, 'Expand scan').click()
    await phone.locator('dialog[open]').waitFor()
    await fits(phone, 'Expanded scan')
    await phone.keyboard.press('Escape')
    await phone.locator('dialog[open]').waitFor({ state: 'detached' })
    await phone.selectOption('#day', '31')
    await phone.selectOption('#month', '04')
    await phone.click('#save')
    await phone
      .getByRole('alert')
      .filter({ hasText: /valid day/i })
      .waitFor()
    await phone.locator('#unclear').check()
    assert.equal(await phone.inputValue('#day'), '')
    assert.equal(await phone.inputValue('#month'), '')
    const uncertain = await request(phone, 'read', () => phone.locator('#save').click())
    assert.equal(uncertain.answer, 'unclear')
    await saved(phone)
    await phone.getByText(/The catalog lists 17 March 1906/).waitFor()
    await phone.getByRole('link', { name: /US merchant vessels/ }).waitFor()
    assert.equal(await handoff(phone).getAttribute('href'), '/wrecks/' + day.task.slug + '#research')
    await fits(phone, 'Unclear reading')
    await request(phone, 'next', () => phone.locator('#next').click())
    const localAccount = 'event-brothers-1879-fe2e0837cffc'
    await task(phone, 'task=' + localAccount)
    await phone.getByLabel('Leak or flooding').check()
    const event = await request(phone, 'read', () => phone.locator('#save').click())
    assert.equal(event.answer, 'leak')
    await saved(phone)
    await phone.getByText(/The catalog has no cause label/).waitFor()
    // A held record can be inspected without revealing what readers said.
    const held = 'day-jennie-wand-1906-74f88f262554'
    for (let n = 1; n <= 3; n++) {
      const res = await desktop.request.post(api + 'read', {
        headers: { origin, authorization: 'Bearer ' + String(n).repeat(64) },
        data: { task: held, answer: 'unclear' },
      })
      assert.equal(res.status(), 200)
    }
    const inspect = origin + '/api/ops/volunteer'
    let reopened = false
    // The local server has no operator sessions. Exercise both dialog paths
    // and the request shape here. Worker tests use real session gates.
    await phone.route(inspect + '**', async (route) => {
      const req = route.request()
      if (req.method() === 'GET') {
        assert.equal(new URL(req.url()).searchParams.get('task'), held)
        return route.fulfill({ json: { task: held, status: 'flagged', revision: 3 } })
      }
      assert.equal(req.headers().origin, origin)
      assert.deepEqual(req.postDataJSON(), { task: held, decision: 'reopen', revision: 3 })
      reopened = true
      return route.fulfill({ json: { task: held, status: 'open', revision: 4 } })
    })
    await request(phone, 'results', () => phone.goto(room + '#inspect'))
    await button(phone, 'Reopen for review').click()
    await button(phone, 'Cancel').click()
    assert.equal(reopened, false)
    await button(phone, 'Reopen for review').click()
    await fits(phone, 'Operator confirmation')
    await request(phone, 'results', () => button(phone, 'Confirm reopening').click())
    assert.equal(reopened, true)
    console.log('PASS Irish account, catalog comparison and operator confirmation')
    assert.deepEqual(errors, [])
    console.log('PASS archive consent, private headers, zoom, expand and uncertainty')
  } finally {
    server.kill()
    await browser?.close()
  }
}

test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
