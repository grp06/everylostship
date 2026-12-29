// Full local editions and the same Playwright setup as tests/atlas-ui.cjs.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { chromium } = require('playwright-core')
const points = require('../research/coastal/locations.json')
const validation = require('../research/coastal/validation.json')

async function main() {
  const port = process.env.COASTAL_TEST_PORT || '48671'
  const base = 'http://127.0.0.1:' + port
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { ...process.env, PORT: port, RESEARCH_FILE: ':memory:' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    })
    const page = await browser.newPage({ viewport: { width: 1360, height: 900 } })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const content = page.locator('#content')
    const choice = page.locator('.coastal-question')
    async function open({ lat, lon, radiusKm }) {
      const query = new URLSearchParams({ lat, lon, radiusKm })
      const { discovery, totalRecords } = await (await page.request.get(base + '/api/atlas?' + query)).json()
      const { mapped, readings, regional, archive, otherTown } = discovery.coastal
      const share = await page.request.get(base + '/discover/area?' + query)
      assert.equal(share.status(), 200)
      const html = await share.text()
      const internal = mapped ? '/discover/ship/' + mapped.slug : null
      if (internal) assert.ok(html.includes(internal))
      for (const r of [...readings, ...regional])
        assert.ok(html.includes(r.url.replaceAll('&', '&amp;')), r.publisher)
      for (const lead of regional) if (lead.scan) assert.ok(html.includes(lead.scan))
      if (archive) assert.ok(html.includes(archive.publisher))
      if (otherTown) assert.ok(html.includes(otherTown.name))
      await page.goto(base + '/atlas.html?' + query)
      await page.locator('#foot .primary').waitFor()
      assert.equal(await choice.count(), Number(!!mapped) + Number(!!(readings.length || regional.length)))
      assert.equal(await content.getByText('No mapped reports here').count(), Number(!totalRecords))
      assert.ok(await content.evaluate((p) => p.scrollWidth <= p.clientWidth + 1))
      return discovery.coastal
    }
    const tampa = await open(points[0])
    await choice.first().click()
    await content.getByText(tampa.mapped.source.summary, { exact: true }).waitFor()
    assert.equal(await content.locator('a').evaluateAll((links, url) => links.some((a) => a.href === url),
      tampa.mapped.source.url), true)
    await page.locator('#return').click()
    await choice.last().click()
    await content.getByText(tampa.readings[0].summary).waitFor()
    assert.ok(await content.locator('a[href*="/wrecks/"]').count())
    await page.locator('#return').click()
    await open(points[1])
    await choice.last().click()
    await content.getByText('Regional catalog', { exact: false }).first().waitFor()
    const pages = await content.locator('a[href*="pdf#page="]').count()
    assert.ok(pages > 0)
    await page.setViewportSize({ width: 390, height: 844 })
    const seattle = await open(points[11])
    await choice.click()
    await content.getByText(seattle.readings[0].summary).waitFor()
    assert.ok(await content.evaluate((p) => p.scrollWidth <= p.clientWidth + 1))
    await page.locator('#return').click()
    await content.getByRole('button', { name: 'Search ' + seattle.wider.radiusKm + ' km' }).click()
    await choice.first().waitFor()
    assert.equal(Number(await page.locator('#radius').inputValue()), seattle.wider.radiusKm)
    const nz = await open(validation.find((p) => p.name === 'Whangarei, NZ'))
    assert.equal(await content.locator('a[href^="https://"]').first().getAttribute('href'), nz.archive.url)
    await content.getByRole('link', { name: 'Explore ' + nz.otherTown.name }).click()
    await choice.first().waitFor()
    assert.equal(new URL(page.url()).searchParams.get('radiusKm'), '5')
    assert.deepEqual(errors, [])
    console.log('Coastal discovery passed on desktop, mobile and shared pages.')
  } finally {
    server.kill()
    await browser?.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
