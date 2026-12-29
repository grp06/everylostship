// Requires the local catalog edition. All agent requests use the disposable
// loopback ledger. Nothing is sent to an agent, a provider or a real account.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync } = require('node:fs')
const { chromium } = require('playwright-core')

const port = process.env.FIRST_VISIT_TEST_PORT || '49387'
assert.match(port, /^\d{1,5}$/)
const origin = 'http://localhost:' + port
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const api = origin + '/api/donate/'

async function agent(action, body, key) {
  const response = await fetch(api + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }) },
    body: JSON.stringify(body),
    redirect: 'error',
  })
  assert.equal(response.status, 201, action + ' failed')
  return response.json()
}

async function test() {
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { PORT: port, RESEARCH_FILE: ':memory:' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER || (existsSync(chrome) ? chrome : undefined),
    })
    const errors = []
    async function visit(width) {
      const page = await browser.newPage({ viewport: { width, height: 844 } })
      page.setDefaultTimeout(8000)
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.origin === origin && !/^\/api\/donate\/(start|file)$/.test(url.pathname)) return route.continue()
        errors.push('Unexpected request ' + url.pathname)
        return route.abort()
      })
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: async (text) => { window.copied = text } },
        })
      })
      return page
    }

    async function copy(page, selector, target) {
      const [preview] = await Promise.all([
        page.waitForResponse((r) => r.url().startsWith(api + 'preview?')),
        page.locator(selector).click(),
      ])
      assert.equal(preview.status(), 200)
      const { task, extended } = await preview.json()
      assert.equal(task.id, target)
      await page.locator('#copy').click()
      await page.waitForFunction(() => window.copied)
      const prompt = await page.evaluate(() => window.copied)
      assert(prompt.endsWith(origin + '/donate.md'))
      assert.doesNotMatch(prompt, /Bearer|els_d_|claimCode/)
      assert.equal(prompt.match(/Use target ([\w/-]+)\./)?.[1], target)
      assert.equal(await page.locator('#question').innerText(), task.question)
      assert.equal(await page.locator('#extended').getAttribute('href'), extended)
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      return task
    }

    const desktop = await visit(1366)
    await desktop.goto(origin)
    const featured = 'ship/heathfield-1910-e840d1e83880/lead'
    const lead = await copy(desktop, 'a[href="/donate?target=' + featured + '"]', featured)
    assert.match(lead.question, /Heathfield/i)
    const phone = await visit(390)
    const slug = 'malmi-1979-10ff53a41266'
    await phone.goto(origin + '/wrecks/' + slug)
    const choice = phone.locator('.ship-missions input[name="mission"][value="voyage"]')
    await choice.check()
    const selected = phone.locator('#' + (await choice.getAttribute('aria-describedby')))
    await selected.waitFor({ state: 'visible' })
    const question = await selected.innerText()
    const task = await copy(phone, '.ship-missions button', 'ship/' + slug + '/voyage')
    assert.equal(task.question, question.trim())

    const { task: issued, key } = await agent('start', { target: task.id })
    assert.deepEqual(issued, task)
    const summary = 'This is a private fixture with no conclusive match.'
    const { receipt, claimCode } = await agent('file', { outcome: 'unresolved', summary }, key)
    assert.equal(new URL(receipt).origin, origin)
    const page = await desktop.goto(receipt)
    assert.equal(page.status(), 200)
    const html = await page.text()
    for (const value of [key, claimCode, summary]) assert(!html.includes(value), 'Guest data leaked')
    assert.equal(await desktop.locator('.question').innerText(), task.question)
    assert.deepEqual(errors, [])
    console.log('PASS homepage question, mobile voyage, isolated guest assignment and anonymous receipt')
  } finally {
    await browser?.close()
    server.kill()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
