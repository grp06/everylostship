const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const fs = require('node:fs')
const rows = require('../research/trial.json')

async function main() {
  const base = process.env.BASE || 'http://localhost:48479'
  const server = process.env.BASE
    ? null
    : spawn(process.execPath, ['tests/local.js'], {
        env: { ...process.env, PORT: '48479', RESEARCH_FILE: ':memory:' },
        stdio: ['ignore', 'pipe', 'inherit'],
      })
  let browser
  try {
    if (server) await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    })
    const errors = []
    const create = async (width, height) => {
      const page = await browser.newPage({
        viewport: { width, height },
        geolocation: { longitude: -80.60921, latitude: 28.32127 },
        permissions: ['geolocation'],
      })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('response', (r) => {
        if (r.status() >= 400 && r.status() !== 401) errors.push(r.url() + ' ' + r.status())
      })
      page.on('request', (r) => {
        if (!r.url().startsWith(base) && r.url().startsWith('http')) errors.push(r.url())
      })
      page.setDefaultTimeout(11000)
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (value) => {
              window.copied = value
            },
          },
          configurable: true,
        })
      })
      return page
    }
    const shot = async (p, name) => {
      await p.evaluate(() => document.fonts.ready)
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow')
      if (process.env.SHOTS) {
        fs.mkdirSync(process.env.SHOTS, { recursive: true })
        await p.screenshot({ path: process.env.SHOTS + '/' + name + '.jpg', quality: 91 })
      }
    }
    const page = await create(1440, 1110)
    const visit = async (path) => {
      const r = await page.goto(base + path)
      assert(r.ok(), r.url())
    }
    const loc = (s) => page.locator(s).first()
    const click = (s) => loc(s).click()
    const copied = async (p) => {
      await p.waitForFunction(() => !!window.copied)
      return p.evaluate(() => window.copied)
    }
    const story = '/wrecks/' + rows[2].slug + '#study'
    await visit('/discover?show=conflict')
    const cases = page.locator('a[href$="#study"]')
    assert.equal(await cases.count(), 12)
    await click('a[href*="page=2"]')
    assert.equal(await cases.count(), 12)
    const field = loc('input[name="q"]')
    await field.fill('Christmas Seal')
    await loc('select[name="show"]').selectOption('open')
    await field.press('Enter')
    await page.waitForURL(/q=Christmas/)
    assert.equal(await cases.count(), 1)
    assert.equal(new URL(page.url()).searchParams.get('view'), 'cases')
    assert.equal(new URL(page.url()).searchParams.get('q'), 'Christmas Seal')
    await shot(page, 'Catalog')
    await click('a[href^="/wrecks/' + rows[2].slug + '"]')
    assert.equal(new URL(page.url()).pathname, '/wrecks/' + rows[2].slug)
    await shot(page, 'Ship')
    const mobile = await create(390, 844)
    await mobile.goto(base + '/discover/' + rows[2].slug)
    assert.equal(mobile.url(), base + story)
    const sources = await mobile.locator('#study a').evaluateAll((links) => links.map((a) => a.href))
    for (const [, url] of rows[2].links) assert(sources.includes(new URL(url).href))
    await shot(mobile, 'Phone-study')
    const coast = '/discover/area?lat=44.625&lon=-62.875&radiusKm=25'
    await mobile.goto(base + coast)
    assert.equal(await mobile.locator('.card[href="' + story + '"]').count(), 1)
    await shot(mobile, 'Phone-area')
    for (const width of [320, 360, 430, 768, 1024, 1280]) {
      await mobile.setViewportSize({ width, height: 840 })
      assert(
        await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'overflow at ' + width,
      )
    }
    await mobile.setViewportSize({ width: 390, height: 844 })
    await mobile.click('#share')
    assert.equal(await copied(mobile), base + coast)
    await mobile.evaluate(() =>
      Object.defineProperty(navigator, 'share', {
        value: async ({ url }) => {
          window.copied = url
        },
        configurable: true,
      }),
    )
    await mobile.evaluate(() => { window.copied = '' })
    await mobile.click('#share')
    assert.equal(await copied(mobile), base + coast)
    await mobile.evaluate(() => {
      Object.defineProperty(navigator, 'share', { value: undefined })
      navigator.clipboard.writeText = async () => {
        throw Error()
      }
    })
    await mobile.click('#share')
    await mobile.waitForSelector('#copy[open]')
    assert.equal(await mobile.inputValue('#copy input'), base + coast)
    await mobile.keyboard.press('Escape')
    console.log('PASS catalog search, preserved study links, canonical copy, native share and manual fallback')
    await click('a[href*="study=' + rows[2].slug + '"]')
    await loc('#content .share-page').waitFor()
    assert((await loc('#content').innerText()).includes(rows[2].question))
    await click('#content .share-page')
    assert.equal(await page.inputValue('#share-url'), base + story)
    await page.keyboard.press('Escape')
    await click('#return')
    await click('#ships')
    await loc('#km').fill('47')
    await loc('#km').press('Enter')
    await click('.share-page')
    await click('#share-copy')
    const areaURL = await copied(page)
    assert.equal(areaURL, base + '/discover/area?lat=44.625&lon=-62.875&radiusKm=47')
    await mobile.goto(areaURL)
    await mobile.click('.buttons .solid')
    await mobile.waitForSelector('#content .share-page')
    assert.equal(await mobile.inputValue('#km'), '47')
    await mobile.waitForSelector('#splash', { state: 'detached' })
    await shot(mobile, 'Phone-atlas')
    await mobile.click('#content .item')
    await mobile.click('.share-page')
    const ship = await mobile.inputValue('#share-url')
    assert(ship.startsWith(base + '/wrecks/'))
    await page.goto(ship)
    const slug = new URL(ship).pathname.split('/').pop()
    await click('a[href*="ship=' + slug + '"], a[href*="study=' + slug + '"]')
    await loc('#content .share-page').waitFor()
    await click('#content .share-page')
    assert.equal((await page.inputValue('#share-url')).split('#')[0], ship)
    await visit('/discover/random')
    assert(rows.some((s) => page.url() === base + '/wrecks/' + s.slug + '#study'))
    console.log('PASS new-session study, radius, ship and surprise round trips')
    await visit(coast)
    await click('[data-near]')
    await loc('#town').fill('Cocoa Beach')
    await click('#matches a')
    assert.match(await loc('h1').innerText(), /Cocoa Beach/)
    await shot(page, 'Cocoa-Beach')
    await click('.entry[href*="question="]')
    await loc('#content h2').waitFor()
    assert.match(await loc('#content h2').innerText(), /Cocoa Beach/)
    await visit(coast)
    await click('[data-near]')
    await click('#locate')
    await page.waitForURL(/area\?lat=28.3&lon=-80.6&radiusKm=25$/)
    await visit('/discover/area?lat=0&lon=-160&radiusKm=1')
    assert.match(await loc('.lead').innerText(), /no mapped reports/)
    await click('.buttons .solid')
    await page.getByText('No mapped reports here').waitFor()
    assert.equal(await page.inputValue('#km'), '1')
    await click('#foot .extended')
    await loc('#launch').waitFor()
    await visit('/atlas.html?lat=100&lon=10&radiusKm=3')
    await page.getByText('Cocoa Beach', { exact: true }).first().waitFor()
    assert.equal(await page.inputValue('#km'), '25')
    console.log('PASS town search, local question, rounded location, empty-water research and invalid center')
    await visit('/discover')
    const arts = await page.evaluate(
      async (rows) => {
        for (const slug of rows) {
          const img = new Image()
          img.src = '/stories/' + slug + '.jpg'
          await img.decode()
          if (img.naturalWidth !== 1200 || img.naturalHeight !== 630) throw Error(slug)
        }
        return rows.length
      },
      ['atlas', ...rows.map((s) => s.slug)],
    )
    console.log('PASS', arts, 'decoded social cards')
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    server?.kill()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
