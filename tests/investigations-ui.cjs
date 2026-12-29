const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const { once } = require('node:events')

async function run() {
  const base = process.env.BASE || 'http://127.0.0.1:48485'
  const server = process.env.BASE
    ? null
    : spawn(process.execPath, ['tests/local.js'], {
        env: { ...process.env, PORT: '48485', RESEARCH_FILE: ':memory:', PARALLEL_API_KEY: '' },
        stdio: ['ignore', 'pipe', 'inherit'],
      })
  let browser
  try {
    if (server) await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
    const errors = []
    for (const width of [1280, 375]) {
      const page = await browser.newPage({ viewport: { width, height: 830 }, reducedMotion: 'reduce' })
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('response', (r) => {
        if (r.status() >= 400 || !r.url().startsWith(base + '/')) errors.push(r.url())
      })
      page.setDefaultTimeout(4500)
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (text) => {
              window.copied = text
            },
          },
        })
      })
      async function visit(path) {
        const response = await page.goto(base + path)
        assert(response.ok(), path)
        await page.locator('html.live').waitFor()
        await page.evaluate(() => document.fonts.ready)
        assert(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          path + ' overflow',
        )
      }
      const get = (s) => page.locator(s)
      await page.goto(base + '/')
      if (width < 900) await get('#toggle').click()
      const entrance = get('#menu a[href="/investigations/"]')
      assert(await entrance.isVisible())
      assert((await entrance.boundingBox()).y < page.viewportSize().height)
      await entrance.click()
      await page.waitForURL(base + '/investigations/')
      await page.locator('html.live').waitFor()
      assert.deepEqual(
        await get('header nav a:visible').evaluateAll((links) => links.map((a) => a.getAttribute('href'))),
        ['/atlas.html', '/investigations/', '/community.html', '/donate'],
      )
      const paths = await get('.entry').evaluateAll((links) => links.map((a) => a.pathname))
      assert(paths.length >= 30)
      const polar = page.getByRole('button', { name: 'Polar voyages' })
      await polar.click()
      assert.equal(await polar.getAttribute('aria-pressed'), 'true')
      await get('input').fill('Franklin')
      assert(await get('.entry[href="/investigations/franklin"]').isVisible())
      assert.equal(await get('.entry[href="/investigations/gale"]').isVisible(), false)
      await get('input').fill('')
      assert.equal(await get('.entry:visible').count(), 3)
      await get('.themes button').first().click()
      await get('input').fill('comet')
      assert.equal(await get('.matches a:visible').count(), 2)
      await get('input').fill('Juliana')
      await get('.matches a:visible').click()
      await get('#ship-la-juliana[open]').waitFor()
      for (const path of paths) {
        await visit(path)
        const help = get('.help a')
        assert((await help.boundingBox()).y < page.viewportSize().height, path + ' early research link')
        assert.equal(await help.getAttribute('href'), '/donate?target=story/' + path.split('/').at(-1) + '/0')
        await get('#answer .refs a').first().click()
        await get('dialog[open] .source').waitFor()
        await page.keyboard.press('Escape')
        await get('.chapters a[href="#timeline"]').click()
        assert.equal(await get('.moment:visible').count(), 1)
        await get('.next').click()
        assert(await get('#step-2').isVisible())
        await get('.moment:visible .refs a').first().click()
        const citation = get('dialog[open] .source')
        await citation.waitFor()
        assert.match(await citation.getAttribute('href'), /^https:\/\//)
        await page.keyboard.press('Escape')
        await get('.prev').click()
        await get('.play').click()
        assert.equal(await get('.play').getAttribute('aria-pressed'), 'true')
        await get('.steps button').last().click()
        assert.equal(await get('.play').getAttribute('aria-pressed'), 'false')
        await get('.next').click()
        assert(page.url().endsWith('#evidence'))
        const marker = get('.chart a').first()
        const area = await marker.getAttribute('data-area')
        await marker.locator('text').first().click()
        await page.waitForURL('**#ships')
        const names = await get('details:visible').evaluateAll((v) => v.map((e) => e.dataset.region))
        assert(names.length > 0 && names.every((x) => x === area))
        await get('.moment:visible .involved a').first().click()
        await get('details:target[open]').waitFor()
        await get('details:target .brief').click()
        const brief = await page.evaluate(() => window.copied)
        assert(brief.includes(await get('details:target h3').innerText()))
        assert(brief.includes('https://'))
        await get('input').fill('absent-vessel-zzz')
        assert.equal(await get('details:visible').count(), 0)
        await get('input').fill('')
        if (await get('select').count()) await get('select').selectOption('')
        assert.equal(await get('details:visible').count(), await get('details').count())
        assert(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          path + ' overflow after filter',
        )
      }
      await visit('/investigations/gale#step-3')
      assert(await get('#step-3').isVisible())
      await get('[href="#timeline"]').click()
      await get('.share').click()
      assert((await page.evaluate(() => window.copied)).endsWith('gale#step-3'))
      await get('.play').click()
      await get('.moment:visible .refs a').first().click()
      assert.equal(await get('.play').getAttribute('aria-pressed'), 'false')
      await get('dialog button').click()
      await visit('/investigations/whalers#evidence')
      assert(
        await get('.scan img').evaluate(async (image) => {
          image.scrollIntoView()
          await image.decode()
          return image.naturalWidth > 600
        }),
      )
      await visit('/investigations/gale#ship-flora-ross')
      const research = get('#ship-flora-ross .actions .button')
      assert(await research.isVisible())
      assert.equal(await research.getAttribute('href'), '/donate?target=story/gale/0')
      assert(await get('#ship-flora-ross .actions a[href="/wrecks/flora-ross-1890-af74da533bea"]').isVisible())
      console.log(width, paths.length, 'investigations checked')
      await page.close()
    }
    const plain = await browser.newPage({ javaScriptEnabled: false })
    await plain.goto(base + '/investigations/gale')
    await plain.locator('#answer .refs a').first().click()
    assert(await plain.locator('.sources li:target a.source').isVisible())
    assert.equal(await plain.locator('.moment:visible').count(), 6)
    assert.equal(await plain.locator('.js:visible').count(), 0)
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    server?.kill()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
