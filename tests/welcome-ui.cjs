const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const base = 'http://localhost:48586'
async function run() {
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { ...process.env, PORT: '48586', RESEARCH_FILE: ':memory:' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    })
    const errors = [],
      events = [],
      requests = []
    async function create(width, height) {
      const p = await browser.newPage({
        viewport: { width, height },
        reducedMotion: 'reduce',
        hasTouch: width < 600,
      })
      p.setDefaultTimeout(12000)
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('response', (r) => {
        if (r.status() >= 400 && r.status() !== 401) errors.push([r.status(), r.url()])
      })
      p.on('request', (r) => {
        const url = r.url()
        if (url.startsWith('http') && !url.startsWith(base)) errors.push(url)
        requests.push(url)
        if (url === base + '/api/welcome/count') {
          const h = r.headers()
          if (h.cookie || h.referer || h.authorization || !/^[a-z_]{3,24}$/.test(r.postData()))
            errors.push('Unexpected telemetry')
          events.push(r.postData())
        }
      })
      return p
    }
    async function shot(p, name) {
      await p.evaluate(() => document.fonts.ready)
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), name + ' overflow')
      if (process.env.SHOTS) {
        fs.mkdirSync(process.env.SHOTS, { recursive: true })
        await p.screenshot({ path: process.env.SHOTS + '/' + name + '.jpg', quality: 92 })
      }
    }
    const p = await create(1440, 1090)
    await p.goto(base)
    await p.waitForSelector('#feed a')
    await shot(p, 'Home')
    assert(!requests.some((s) => /maplibre|places.gz|coast.bin|google|\/api\/me|cyclades|keys.webp/.test(s)))
    assert.deepEqual(events, ['landing'])
    for (const [id, region, lat] of [
      ['next', 'Cyclades', '36.968'],
      ['next', 'Florida Keys', '24.57'],
      ['next', 'Tampa Bay', '27.69'],
      ['prev', 'Florida Keys', '24.57'],
    ]) {
      await p.click('#' + id)
      await p.evaluate(() => document.querySelector('#chart').decode())
      assert((await p.innerText('#coastName')).startsWith(region))
      assert.equal(new URL(await p.locator('#explore').evaluate((a) => a.href)).searchParams.get('lat'), lat)
    }
    for (const a of await p
      .locator('.features a, #coastName, #explore, nav a, footer a[href^="/"]')
      .evaluateAll((list) => list.map((a) => a.href))) {
      const res = await fetch(a)
      assert.equal(res.status, 200, a)
      await res.body.cancel()
    }
    for (const [, , lat, lon, radiusKm] of await p.evaluate(() => window.featuredCoasts)) {
      const r = await fetch(base + '/api/atlas?' + new URLSearchParams({ lat, lon, radiusKm }))
      assert((await r.json()).totalRecords > 0, 'each featured area opens with reports')
    }
    await p.click('#explore')
    await p.locator('#foot .primary').waitFor()
    assert.equal(await p.inputValue('#km'), '25')
    assert(p.url().includes('24.57'))
    assert.equal(await p.innerText('#heading'), 'Florida Keys')
    await p.click('#overview')
    await p.click('#term')
    assert(await p.evaluate(() => document.activeElement.id === 'term'))
    const input = p.locator('#term')
    await input.fill('Malmi')
    await p.locator('#results a[href^="/wrecks/malmi-1979-10ff"]').waitFor()
    await p.keyboard.press('ArrowDown')
    assert(await p.evaluate(() => document.activeElement.matches('#results a')))
    await p.keyboard.press('Escape')
    assert(await p.evaluate(() => document.activeElement.id === 'term'))
    assert.equal(await p.locator('#results a').count(), 0)
    await input.fill('1979')
    await p.locator('#results a[href*="1979-"]').first().waitFor()
    await input.fill('zxyqwerzzzabc')
    await p.getByText(/No matching places/).waitFor()
    await input.fill('Cocoa Beach')
    await p.locator('#results a[href^="/atlas.html?"]').first().waitFor()
    await shot(p, 'Search')
    await p.locator('#results a[href^="/atlas.html?"]').first().click()
    await p.locator('#foot .primary').waitFor()
    assert.equal(await p.innerText('#heading'), 'Cocoa Beach')
    assert.equal(await p.inputValue('#km'), '25')
    console.log('PASS coast rotation, atlas launch, place, year, study and empty search')
    const phone = await create(390, 844)
    await phone.goto(base)
    await shot(phone, 'Mobile')
    await phone.tap('#toggle')
    assert.deepEqual(await phone.locator('nav a').allInnerTexts(), ['Explore', 'Investigations', 'Community'])
    await phone.tap('#toggle')
    await phone.fill('#term', 'Cocoa Beach')
    await phone.locator('#results a[href^="/atlas.html?"]').first().waitFor()
    await shot(phone, 'Mobile-search')
    await phone.locator('#results a[href^="/atlas.html?"]').first().tap()
    await phone.locator('#foot .primary').waitFor()
    await phone.waitForSelector('#splash', { state: 'detached' })
    assert.equal(await phone.innerText('#heading'), 'Cocoa Beach')
    await phone.tap('#foot .primary')
    await phone.getByText(/You use your own agent/).waitFor()
    await shot(phone, 'Research')
    await phone.tap('#dismiss')
    await phone.close()
    assert(!requests.some((s) => /\/api\/coast\/(explore|start)/.test(s)))
    console.log('PASS mobile search, map, private handoff without automatic grants')
    await p.goto(base)
    await p.evaluate(() => localStorage.setItem('last-visit-day', '2000-01-01'))
    await p.reload({ waitUntil: 'networkidle' })
    assert.equal(events.filter((e) => e === 'return_day').length, 1)
    await p.click('footer a[href="#counts"]')
    await p.click('#optout')
    const before = events.length
    await p.goto(base, { waitUntil: 'networkidle' })
    await p.fill('#term', 'Cocoa Beach')
    await p.locator('#results a').first().waitFor()
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('#results a').count(), 0)
    assert.equal(events.length, before)
    await p.evaluate(() => {
      localStorage.clear()
    })
    await p.addInitScript(() => Object.defineProperty(navigator, 'globalPrivacyControl', { value: true }))
    await p.reload({ waitUntil: 'networkidle' })
    assert.equal(events.length, before)
    assert.equal(await p.evaluate(() => localStorage.length), 0)
    await p.goto(base + '/?area=Caribbean&extra=unused#search')
    await p.waitForURL('**/archive.html?area=Caribbean#search')
    await p.goto(base + '/?ship=ryojun&mode=blind#search')
    await p.waitForURL('**/archive.html?ship=ryojun&mode=blind#search')
    await p.locator('#focus strong').waitFor()
    assert.equal(await p.isChecked('#publish'), false)
    await p.goto(base + '/#privacy')
    await p.locator('#privacy[open]').waitFor()
    assert.match(await p.innerText('#privacy'), /temporary key/)
    assert.equal(p.url(), base + '/#privacy')
    console.log('PASS return day, opt-out, privacy signals and archive links')
    const small = await create(320, 640)
    await small.route('**/api/atlas/places?*', (route) => route.abort())
    await small.goto(base)
    await shot(small, 'Small')
    await small.fill('#term', 'Malmi')
    await small.getByText(/Some results/).waitFor()
    await small.click('#results a[href*="malmi-1979-10ff"]')
    await small.waitForURL('**/wrecks/malmi-1979-*')
    assert.match(await small.innerText('h1'), /malmi/i)
    await small.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (name, ...args) {
        return name.startsWith('webgl') ? null : get.call(this, name, ...args)
      }
    })
    await small.goto(base + '/atlas.html')
    await small.click('#splash a[href="/investigations/"]')
    await small.waitForSelector('#collection .entry')
    assert.deepEqual(errors, [])
    console.log('PASS small screen, partial search outage, non-WebGL fallback and first-party traffic')
  } finally {
    server.kill()
    await browser?.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
