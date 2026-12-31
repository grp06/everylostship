const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const port = process.env.WELCOME_TEST_PORT || '48586'
assert.match(port, /^\d{1,5}$/)
const base = 'http://localhost:' + port
async function run() {
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { ...process.env, PORT: port, PARALLEL_API_KEY: '', RESEARCH_FILE: ':memory:' },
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
    async function guestPreview(page, target) {
      await page.locator('#foot a.primary').click()
      await page.waitForURL((url) => url.pathname === '/donate' && url.searchParams.get('target') === target)
      await page.locator('#copy').waitFor()
      assert.match(await page.innerText('#question'), /Cocoa Beach/)
      assert((await page.textContent('#prompt')).includes(target))
      assert.equal(await page.locator('iframe').count(), 0)
      await page.click('#extended')
      await page.locator('#foot button.primary.extended').waitFor()
      assert.equal(await page.locator('#foot a.link').getAttribute('href'), '/donate?target=' + target)
    }
    const p = await create(1366, 768)
    const original = await p.goto(base)
    assert((await original.text()).includes('Where was Malmi bound?'))
    assert(!requests.includes(base + '/api/donate/featured'))
    await p.locator('#copy').waitFor()
    await p.evaluate(() => document.querySelector('#chart img').decode())
    assert.equal(await p.getAttribute('#latest a','href'), '/wrecks/thistlemor-1909-9d812442a747#discoveries')
    assert.match(await p.innerText('#latest'), /nine[\s\S]*Clement Busher/)
    await shot(p, 'Home')
    await p.click('details:has(.ask) > summary')
    assert.equal(await p.innerText('#mystery'), 'Where was Malmi bound?')
    assert.match(await p.innerText('.ask'), /Gdańsk.*Koverhar.*coke.*Gdynia.*Turku.*coal/i)
    assert.equal(await p.locator('.ask .source').getAttribute('href'), '/wrecks/malmi-1979-10ff53a41266#study')
    assert(!requests.some((s) => /maplibre|places.gz|coast.bin|google|\/api\/me|cyclades|keys.webp/.test(s)))
    assert.deepEqual(events, ['landing'])
    const help = p.locator('.assist > a:first-child')
    assert.equal(new URL(await help.getAttribute('href'), base).searchParams.get('target'),
      'ship/malmi-1979-10ff53a41266/voyage')
    async function searchArchive(page) {
      if (await page.locator('#toggle').isVisible()) await page.click('#toggle')
      await page.click('#lookup')
      assert(await page.evaluate(() => document.activeElement.id === 'term'))
    }
    async function checkCover(page) {
      assert.match(await page.innerText('h1'), /Let’s find every\s+lost ship/i)
      const mobile = await page.evaluate(() => matchMedia('(pointer:coarse)').matches)
      assert.equal(await page.isVisible('#open'), !mobile)
      assert.equal(await page.isVisible('#handoff'), mobile)
      const seen = new Set()
      await page.evaluate(() => document.fonts.ready)
      for (let n = 0; n < 4; n++) {
        for (const element of [page.locator('#another'), page.locator('#copy')]) {
          assert(await element.evaluate((node) => {
            const r = node.getBoundingClientRect()
            return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1
          }))
        }
        const prompt = await page.textContent('#prompt')
        assert(prompt.includes(await page.innerText('#question')))
        const link = new URL(prompt.split('\n').at(-1))
        assert.equal(link.origin, base)
        assert.match(link.pathname, /^\/research\/place\/gn-\d+\/wreck$/)
        assert.equal((await fetch(link)).status, 200)
        assert.equal(new URL(await page.getAttribute('#open', 'href')).searchParams.get('prompt'), prompt)
        const chart = new URL(await page.getAttribute('#chart', 'href'))
        const place = link.pathname.split('/')[3]
        assert.equal(chart.searchParams.get('place'), place)
        assert.equal(chart.searchParams.get('radiusKm'), '25')
        assert.equal(await page.getAttribute('#chart img', 'src'), '/welcome/' + place.slice(3) + '.webp')
        await page.evaluate(() => document.querySelector('#chart img').decode())
        seen.add(link.pathname)
        await page.click('#another')
        await page.locator('#copy').waitFor()
      }
      assert.equal(seen.size, 4)
    }
    await checkCover(p)
    for (const a of await p
      .locator('#latest a, .ask a, #chart, #explore, header a, footer a[href^="/"]')
      .evaluateAll((list) => list.map((a) => a.href))) {
      const res = await fetch(a)
      assert.equal(res.status, 200, a)
      await res.body.cancel()
    }
    await p.click('#explore')
    await p.locator('#foot .primary').waitFor()
    assert.equal(await p.inputValue('#km'), '40')
    assert(p.url().includes('27.69'))
    assert.equal(await p.innerText('#heading'), 'Tampa Bay')
    await p.click('#overview')
    await searchArchive(p)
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
    assert.match(await p.innerText('.area-pattern'), /4 of 5 reports date to 1942/)
    await p.click('#questions')
    await p.getByRole('button', { name: /barge reported/ }).click()
    await guestPreview(p, 'question/cb-barge')
    console.log('PASS featured research, atlas launch, place, year, study, empty search and guest question')
    const laptop = await create(900, 720)
    await laptop.goto(base)
    for (const width of [900, 901]) {
      await laptop.setViewportSize({ width, height: 720 })
      await laptop.locator('#copy').waitFor()
      await laptop.evaluate(() => document.fonts.ready)
      await checkCover(laptop)
    }
    await laptop.close()
    const phone = await create(390, 844)
    await phone.goto(base)
    await shot(phone, 'Mobile')
    await checkCover(phone)
    await phone.tap('#toggle')
    assert.deepEqual(await phone.locator('nav a').allInnerTexts(), ['How it works', 'Findings', 'Atlas', 'Search'])
    assert(await phone.locator('nav a').first().evaluate((a) => document.activeElement === a))
    await phone.keyboard.press('Escape')
    assert.equal(await phone.getAttribute('#toggle', 'aria-expanded'), 'false')
    assert(await phone.evaluate(() => document.activeElement.id === 'toggle'))
    await searchArchive(phone)
    await phone.fill('#term', 'Cocoa Beach')
    await phone.locator('#results a[href^="/atlas.html?"]').first().waitFor()
    await shot(phone, 'Mobile-search')
    await phone.locator('#results a[href^="/atlas.html?"]').first().tap()
    await phone.locator('#foot .primary').waitFor()
    await phone.waitForSelector('#splash', { state: 'detached' })
    assert.equal(await phone.innerText('#heading'), 'Cocoa Beach')
    await phone.tap('#foot .extended')
    await phone.getByText(/You use your own agent/).waitFor()
    await shot(phone, 'Research')
    await phone.tap('#dismiss')
    await guestPreview(phone, 'place/gn-4151441')
    await phone.close()
    assert(!requests.some((s) => /\/api\/(coast\/(explore|start)|donate\/start)/.test(s)))
    console.log('PASS mobile search, map, private and guest handoffs without automatic grants')
    await p.goto(base)
    await p.evaluate(() => localStorage.setItem('last-visit-day', '2000-01-01'))
    await p.reload({ waitUntil: 'networkidle' })
    assert.equal(events.filter((e) => e === 'return_day').length, 1)
    await p.click('footer a[href="#counts"]')
    await p.click('#optout')
    const before = events.length
    await p.goto(base, { waitUntil: 'networkidle' })
    await searchArchive(p)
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
    const small = await create(320, 568)
    await small.route('**/api/atlas/places?*', (route) => route.abort())
    await small.goto(base)
    await shot(small, 'Small')
    await checkCover(small)
    await searchArchive(small)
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
    const review = await create(390, 844)
    await review.goto(base)
    await review.click('details:has(.ask) > summary')
    await searchArchive(review)
    await review.fill('#term', 'Malmi')
    await review.route(base + '/', async route => {
      const html = (await (await route.fetch()).text())
        .replace('id="stage">Open question', 'id="stage">Under review')
        .replace('/donate?target=ship/malmi-1979-10ff53a41266/voyage', '/donate')
      return route.fulfill({ body: html, contentType: 'text/html' })
    })
    await review.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
    await review.locator('#stage').filter({ hasText: 'Under review' }).waitFor()
    assert.equal(await review.inputValue('#term'), 'Malmi')
    assert.equal(await review.locator('.assist > a:first-child').getAttribute('href'), '/donate')
    assert.equal(await review.locator('.ask .source').getAttribute('href'), '/wrecks/malmi-1979-10ff53a41266#study')
    await review.close()
    console.log('PASS a question under review retains its source and directs guests to another assignment')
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
