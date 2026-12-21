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
    await visit('/discover')
    assert.equal(await page.locator('.card').count(), 12)
    await shot(page, 'Discover')
    await click('.tabs a[href*="conflict"]')
    assert.equal(await page.locator('.card .conflict').count(), 12)
    await click('.pager a')
    assert.equal(await page.locator('.card .conflict').count(), 12)
    await click('.tabs a[href*="open"]')
    assert.equal(await page.locator('.card .supported').count(), 0)
    const field = loc('input[name="q"]')
    await field.fill('Christmas Seal')
    await field.press('Enter')
    await page.waitForURL(/q=Christmas/)
    assert.equal(await page.locator('.card').count(), 1)
    await click('.card')
    await shot(page, 'Investigation')
    const story = '/discover/' + rows[2].slug
    assert.equal(page.url(), base + story)
    await click('#share')
    assert.equal(await copied(page), base + story)
    const mobile = await create(390, 844)
    await mobile.goto(base + '/discover')
    await shot(mobile, 'Phone')
    for (const width of [320, 360, 430, 768, 1024, 1280]) {
      await mobile.setViewportSize({ width, height: 840 })
      assert(
        await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'overflow at ' + width,
      )
    }
    await mobile.setViewportSize({ width: 390, height: 844 })
    await mobile.goto(await copied(page))
    assert.equal(await mobile.locator('ol li').count(), rows[2].links.length)
    await shot(mobile, 'Phone-study')
    await mobile.evaluate(() =>
      Object.defineProperty(navigator, 'share', {
        value: async ({ url }) => {
          window.copied = url
        },
        configurable: true,
      }),
    )
    await mobile.click('#share')
    assert.equal(await copied(mobile), base + story)
    await mobile.evaluate(() => {
      Object.defineProperty(navigator, 'share', { value: undefined })
      navigator.clipboard.writeText = async () => {
        throw Error()
      }
    })
    await mobile.click('#share')
    await mobile.waitForSelector('#copy[open]')
    assert.equal(await mobile.inputValue('#copy input'), base + story)
    await mobile.keyboard.press('Escape')
    console.log('PASS search, filters, pagination, canonical copy, native share and manual fallback')
    await click('.map')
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
    assert(ship.startsWith(base + '/discover/ship/'))
    await page.goto(ship)
    const name = await loc('h1').innerText()
    await click('.buttons .solid')
    await loc('#content .share-page').waitFor()
    assert.equal(await loc('#content h2').innerText(), name)
    await click('#topline a[href="/discover"]')
    await click('[href="/discover/random"]')
    assert(rows.some((s) => page.url() === base + '/discover/' + s.slug))
    console.log('PASS new-session study, radius, ship and surprise round trips')
    await click('[data-near]')
    await loc('#town').fill('Cocoa Beach')
    await click('#matches a')
    assert.match(await loc('h1').innerText(), /Cocoa Beach/)
    await shot(page, 'Cocoa-Beach')
    await click('.entry[href*="question="]')
    await loc('#content h2').waitFor()
    assert.match(await loc('#content h2').innerText(), /Cocoa Beach/)
    await visit('/discover')
    await click('[data-near]')
    await click('#locate')
    await page.waitForURL(/area\?lat=28.3&lon=-80.6&radiusKm=25$/)
    await visit('/discover/area?lat=0&lon=-160&radiusKm=1')
    assert.match(await loc('.lead').innerText(), /no mapped reports/)
    await click('.buttons .solid')
    await page.getByText('No mapped reports here').waitFor()
    assert.equal(await page.inputValue('#km'), '1')
    await click('#foot .primary')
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
