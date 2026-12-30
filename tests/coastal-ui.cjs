// Full local editions and the same Playwright setup as tests/atlas-ui.cjs.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { chromium } = require('playwright-core')
const points = require('../research/coastal/locations.json')
const fresh = require('../research/coastal/fresh.json')
const gaps = require('../research/coastal/empty.json')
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
      const { account, mapped, readings, regional, archive, otherTown, navigation, outside, wider } = discovery.coastal
      const share = await page.request.get(base + '/discover/area?' + query)
      assert.equal(share.status(), 200)
      const html = await share.text()
      const internal = mapped ? '/discover/ship/' + mapped.slug : null
      if (internal) assert.ok(html.includes(internal))
      for (const r of [...readings, ...regional, ...navigation])
        assert.ok(html.includes(r.url.replaceAll('&', '&amp;')), r.publisher)
      for (const lead of regional) if (lead.scan) assert.ok(html.includes(lead.scan))
      if (account) {
        assert.equal(totalRecords, 0)
        assert.ok(html.includes(account.url.replaceAll('&', '&amp;')))
        assert.ok(html.includes(account.place.replaceAll('&', '&amp;').split("'")[0]))
      }
      for (const r of regional) {
        const citation = r.notice || r.loss
        if (citation?.url) assert.ok(html.includes(citation.url.replaceAll('&', '&amp;')))
      }
      if (navigation.length) assert.ok(html.includes('/data/README.txt'))
      if (outside) {
        assert.equal(totalRecords, 0)
        assert.ok(html.includes(outside.href))
        assert.ok(html.includes('Outside this circle · ' + wider.radiusKm + ' km search'))
      }
      if (archive) assert.ok(html.includes(archive.publisher))
      if (otherTown) assert.ok(html.includes(otherTown.name))
      await page.goto(base + '/atlas.html?' + query)
      await page.locator('#foot .primary').waitFor()
      assert.equal(await choice.count(), Number(!!mapped) + Number(!!(readings.length || regional.length)) + Number(!!navigation.length) + Number(!!account))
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
    const press = await open(gaps.find((p) => p.name === 'Wellington Point, AU'))
    assert.equal(press.account.ship, 'Pearl')
    await choice.first().click()
    await content.getByText(press.account.locator, { exact: true }).waitFor()
    const original = content.getByRole('link', { name: 'Open the source' })
    assert.equal(await original.getAttribute('href'), press.account.url)
    assert.ok(await content.evaluate((p) => p.scrollWidth <= p.clientWidth + 1))
    await page.locator('#return').click()
    await content.getByText('No mapped reports here').waitFor()
    const port = await open(fresh.find((p) => p.name === "Kingstown, VC"))
    const issue = port.regional.find((r) => r.notice?.url)
    assert.ok(issue)
    await choice.nth(Number(!!port.mapped) + Number(!!port.account)).click()
    await content.getByText(issue.notice.label, { exact: false }).waitFor()
    assert.equal(await content.getByRole('link', { name: issue.notice.label }).first().getAttribute('href'), issue.notice.url)
    await page.locator('#return').click()
    // The dates in the two registers disagree. Expose each source.
    const portLoss = await open(gaps.find((p) => p.name === 'Maragogi, BR'))
    const entry = portLoss.regional.find((r) => r.loss)
    assert.ok(entry && portLoss.account)
    await choice.nth(1).click()
    await content.getByText(entry.loss.detail).waitFor()
    assert.equal(await content.getByRole('link', { name: entry.loss.label }).getAttribute('href'), entry.loss.url)
    assert.ok(await content.evaluate((p) => p.scrollWidth <= p.clientWidth + 1))
    await page.locator('#return').click()
    const library = await open(gaps.find((p) => p.name === 'Vogeltown, NZ'))
    const paper = library.regional.find((r) => r.notice && !r.notice.url)
    assert.ok(paper)
    await choice.nth(Number(!!library.account)).click()
    await content.getByText(paper.notice.label, { exact: true }).waitFor()
    assert.equal(await content.getByRole('link', { name: paper.notice.label }).count(), 0)
    assert.equal(await content.locator('a[href*="undefined"]').count(), 0)
    await page.locator('#return').click()
    const gap = await open(gaps.find((p) => p.name === 'Kerewan, GM'))
    assert.ok(gap.outside && !gap.account && !gap.regional.length)
    assert.equal(gap.navigation[0].kind, 'shore')
    await choice.first().click()
    await content.getByText(gap.navigation[0].summary).waitFor()
    await page.locator('#return').click()
    await content.getByText('Outside this circle · ' + gap.wider.radiusKm + ' km search').waitFor()
    assert.equal(await content.locator('a[href^="/wrecks/"]').first().getAttribute('href'), gap.outside.href)
    const harbor = await open(fresh.find((p) => p.name === 'Ensenada, MX'))
    await choice.last().click()
    await content.getByRole('heading', { name: 'Maritime history' }).waitFor()
    const credits = await content.locator('a[href="/data/README.txt"]').getAttribute('href')
    const text = await (await page.request.get(base + credits)).text()
    assert.ok(text.includes('Maritime sources and credits') && text.includes('IBTrACS'))
    for (const lead of harbor.navigation) {
      await content.getByText(lead.summary, { exact: true }).waitFor()
      assert.ok(await content.locator('a').evaluateAll((links, url) => links.some((a) => a.href === url), lead.url))
    }
    assert.ok(await content.evaluate((p) => p.scrollWidth <= p.clientWidth + 1))
    await page.locator('#return').click()
    await content.getByText('No mapped reports here').waitFor()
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
