// Exercise the real browser, agent handoff and API on a disposable local ledger.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync } = require('node:fs')
const { chromium } = require('playwright-core')
const blind = require('../research/impact/blind.json')
const port = process.env.IMPACT_TEST_PORT || '49247'
const origin = 'http://localhost:' + port
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const slug = 'saint-mirren-1917-c21655170585'

async function post(path, body, key) {
  const response = await fetch(origin + '/api/donate/' + path, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: 'Bearer ' + key } : {}) },
    body: JSON.stringify(body),
  })
  const data = await response.json()
  assert.equal(response.status, 201, path + ' ' + (data.error || ''))
  return data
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
    const page = await browser.newPage({ serviceWorkers: 'block' })
    const errors = []
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()))
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (text) => {
            if (window.deny) throw Error()
            window.copied = text
          },
        },
      }),
    )
    async function fits(width) {
      await page.setViewportSize({ width, height: 880 })
      await page.evaluate(() => document.fonts.ready)
      assert(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Overflow at ' + width,
      )
    }
    for (const path of ['/impact', '/impact?ship=' + slug]) {
      await page.goto(origin + path)
      await page.locator('#copy').waitFor()
      for (const width of [320, 365, 390, 740, 768, 940, 1024, 1280, 1500]) await fits(width)
    }
    await page.locator('#copy').click()
    await page.locator('#progress[data-state=waiting]').waitFor()
    const prompt = await page.evaluate(() => window.copied)
    assert.match(prompt, /authorize anonymous sharing/)
    const link = new URL(prompt.split(/\s+/).at(-1))
    assert.equal(link.origin, origin)
    assert.equal(link.pathname, '/research/impact/' + slug)
    assert.match(link.search, /^\?t=[a-f0-9]{32}$/)
    const guide = await fetch(link)
    assert.match(guide.headers.get('Content-Type'), /text\/markdown/)
    const body = JSON.parse((await guide.text()).match(/^    (\{.*\})$/m)[1])
    const grant = await post('start', body)
    assert.equal(grant.task.id, 'impact/' + slug)
    await page.locator('#progress button').click()
    await page.locator('#progress[data-state=active]').waitFor()
    await page.locator('#progress [role=timer]').waitFor()
    const first = await post(
      'file',
      {
        outcome: 'lead',
        summary: 'The loss list identifies the steamship and records her loss by gunfire.',
        url: grant.task.source,
        locator: 'May 1917, Saint Mirren, 1,956 gross tons',
        reading: { method: 'gunfire', day: '1917-05-26' },
        share: true,
      },
      grant.key,
    )
    await page.waitForURL(first.receipt, { timeout: 16000 })
    await page.locator('#thanks').waitFor()
    assert.match(await page.locator('.result').innerText(), /One source/)
    assert(!(await page.content()).includes(first.claimCode))
    await page.locator('#private-report').getByText(/The loss list identifies the steamship/).waitFor()
    assert.equal(await page.locator('#show-report').getAttribute('aria-expanded'), 'true')
    const visitor = await browser.newPage()
    await visitor.goto(first.receipt)
    assert.equal(await visitor.locator('#show-report').count(), 0)
    assert(!(await visitor.content()).includes('The loss list identifies the steamship'))
    await visitor.close()
    const other = await post('start', { target: 'impact/' + slug, share: true })
    const { slug: checked, ...answer } = blind.checks.find((r) => r.slug === slug)
    assert.equal(other.task.id, 'impact/' + checked + '/check')
    await post('file', answer, other.key)
    await page.reload()
    await page.locator('#thanks').waitFor()
    await fits(390)
    assert.match(await page.locator('.result').innerText(), /Two independent accounts/)
    assert(await page.locator('#private-report').isHidden())
    await page.locator('.result a[href^="/impact?ship="]').click()
    assert.equal(await page.locator('section.source').count(), 2)
    await fits(320)
    await page.locator('a[href="/wrecks/' + slug + '"]').click()
    assert.match(await page.locator('#impact').innerText(), /Gunfire/)
    await page.goto(origin + '/impact?filter=added')
    assert.equal(await page.locator('.ships li').count(), 1)
    await page.goto(first.receipt)
    await page.getByText('Withdraw this reading').click()
    await page.locator('#withdraw-code').fill(first.claimCode)
    await page.locator('#withdraw button').click()
    await page.getByText('Reading removed', { exact: true }).waitFor()
    await page.goto(origin + '/impact?filter=added')
    await page.locator('.empty').waitFor()
    await page.evaluate(() => {
      window.deny = true
    })
    await page.locator('#copy').click()
    assert.equal(
      await page.evaluate(() => window.getSelection().toString()),
      await page.locator('#prompt').textContent(),
    )
    assert.deepEqual(errors, [])
    console.log(
      'PASS research handoff, receipt, two sources, profile, withdrawal and fallback at mobile and desktop sizes',
    )
  } finally {
    await browser?.close()
    server.kill()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
