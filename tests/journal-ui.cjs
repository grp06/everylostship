const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')
const fs = require('node:fs')
async function run() {
  const { demo } = await import('./journal-demo.mjs')
  const { recovery, documents } = await import('./coast-flow.js')
  const { mexico, paper, first, quote } = await import('./campaign-kit.js')
  const { campaignIndex } = await import('./campaign-index.js')
  const index = campaignIndex()
  const d = await demo(0, index.binding)
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    })
    const page = await browser.newPage({ viewport: { width: 1390, height: 963 }, reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route(/^https?:/, (route) => {
      const url = new URL(route.request().url())
      if (url.origin === d.origin) return route.continue()
      errors.push('Unexpected external request to ' + url.origin)
      return route.abort()
    })
    page.on('response', (r) => {
      if (r.status() >= 400 && r.status() !== 401) errors.push(r.status() + ' ' + new URL(r.url()).pathname)
    })
    page.on('dialog', (dialog) => dialog.accept())
    page.setDefaultTimeout(11000)
    const at = (s) => page.locator(s).first(),
      click = (s) => at(s).click(),
      btn = (name) => page.getByRole('button', { name, exact: true }).first().click()
    const shot = async (name) => {
      await page.evaluate(() => document.fonts.ready)
      assert(
        await page.evaluate(() =>
          [...document.querySelectorAll('.j-rail,.j-scroll,.journal,.j-sheet,.j-foot')].every(
            (n) => n.scrollWidth <= n.clientWidth + 1,
          ),
        ),
        name + ' horizontal overflow',
      )
      assert(
        await page.locator('.j-hub').evaluate((hub) =>
          hub.getBoundingClientRect().bottom <= hub.parentElement.getBoundingClientRect().bottom,
        ),
        name + ' contribution links outside the header',
      )
      if (process.env.SHOTS) {
        fs.mkdirSync(process.env.SHOTS, { recursive: true })
        await page.screenshot({ path: process.env.SHOTS + '/' + name + '.jpg', quality: 89 })
      }
    }
    await page.goto(d.origin + '/preview')
    await at('.j-card').waitFor()
    await at('.j-nav b').waitFor()
    await page.locator('#splash').waitFor({ state: 'detached', timeout: 25000 })
    const contacts = page.getByRole('navigation', { name: 'Manage contributions' })
    assert.deepEqual(await contacts.locator('a').evaluateAll((links) => links.map((a) => a.getAttribute('href'))),
      ['/community.html?view=me', '/archive.html#log'])
    await shot('History')
    await btn('Shared')
    assert.equal(await page.locator('.j-card').count(), 1)
    await shot('Review')
    await click('.j-rail .tab:nth-child(2)')
    await click('.j-trip')
    await at('.j-card a').waitFor()
    const card = page.locator('.j-card')
    const checkText = async (selector, text) =>
      page.locator(selector).filter({ hasText: text }).first().waitFor()
    await checkText('.j-card', 'Winter Finch · recovery · 2012-10-16')
    assert.equal(await card.getByText('Open source ↗').getAttribute('href'), recovery.url)
    const publicPath = await at('.j-card a').getAttribute('href')
    assert(publicPath.endsWith('#item-' + d.comparison.id))
    const story = await browser.newPage()
    await story.goto(d.origin + publicPath)
    await story.locator('[id="item-' + d.comparison.id + '"]').waitFor()
    assert(
      !(await story.locator('body').innerText()).includes('The timeline and names suggest a later recovery.'),
    )
    await story.close()
    await shot('Follow-ups')
    const withdraw = (share) => d.send('coast/share', d.bob, { id: d.comparison.id, share })
    await withdraw(false)
    await btn('Refresh')
    await at('.j-card').waitFor({ state: 'detached' })
    await at('.j-nav b').waitFor({ state: 'detached' })
    await withdraw(true)
    await btn('Refresh')
    await checkText('.j-card', 'Petrel 27')
    console.log('Desktop history, review and follow-up')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('Mobile-follow')
    await click('.j-back')
    await btn('Expeditions')
    await shot('Mobile-history')
    await click('.j-trip')
    await click('.j-filters .tab:last-child')
    await shot('Mobile-review')
    await page.setViewportSize({ width: 320, height: 640 })
    await shot('Narrow')
    assert(await contacts.isVisible())
    await click('.j-back')
    const search = at('.j-search input')
    await search.fill('nothing here')
    await checkText('.j-list', 'No matching expeditions')
    await search.fill('Winter Finch')
    await at('.j-trip').waitFor()
    assert.equal(await page.locator('.j-trip').count(), 1)
    await click('.j-trip')
    await btn('Private')
    assert.equal(await card.count(), 1)
    await checkText('.j-card', 'Unverified source')
    assert.equal(await page.locator('.j-card button').count(), 0)
    await btn('Shared')
    await checkText('.j-card', 'Winter Finch')
    await page.setViewportSize({ width: 1390, height: 963 })
    console.log('Mobile list, search, narrow screen and visibility filters')
    // A temporary outage keeps the last good reading. Retry must never create a grant.
    let interrupt = true
    const offline = async (route) => {
      if (interrupt && route.request().postDataJSON().view === 'trip') {
        interrupt = false
        return route.abort()
      }
      return route.fallback()
    }
    await page.route('**/api/logbook', offline)
    await btn('Refresh')
    await checkText('.j-error', 'Could not reach the atlas')
    await checkText('.j-card', 'Winter Finch')
    await btn('Retry')
    await at('.j-error').waitFor({ state: 'hidden' })
    await page.unroute('**/api/logbook', offline)
    const trips = async () => (await d.send('logbook', d.alice)).trips
    const before = (await trips()).length
    await btn('Continue research')
    await checkText('#setup', 'Next step')
    await click('#dismiss')
    assert.equal((await trips()).length, before)
    await click('#log')
    await btn('Shared')
    await btn('Follow this lead')
    await checkText('#setup', 'Check for removal')
    assert.equal((await trips()).length, before)
    assert.equal(await at('#setup select').inputValue(), '15')
    await btn('Create private prompt')
    const prompt = await at('#setup textarea').inputValue()
    assert(prompt.includes(d.original.id) && prompt.includes('Check for removal'))
    assert(!prompt.includes('The date matches'))
    const key = prompt.match(/Temporary key: (els_a_[0-9a-f]{32})/)?.[1]
    assert(key)
    const auth = { authorization: 'Bearer ' + key }
    assert.equal((await trips()).length, before + 1)
    await checkText('.journal-watch', 'Waiting for agent')
    await btn('Open my logbook')
    const state = (text) => checkText('.j-status', text)
    await state('Waiting for agent')
    await shot('Waiting')
    assert(!(await at('.journal').innerText()).includes(key))
    await btn('View prompt')
    assert.equal(await at('#setup textarea').inputValue(), prompt)
    await btn('Open my logbook')
    await state('Waiting for agent')
    const { assignment, scope } = await d.send('next', auth)
    assert.deepEqual(scope, { lat: 28.32, lon: -80.56, radiusKm: 25 })
    await state('Assignment accepted')
    await shot('Assigned')
    assert(prompt.includes('external archive') && prompt.includes('Request /api/next again'))
    assert(!prompt.includes('on access failure'))
    assert(!(await at('.j-progress').innerText()).includes('five minutes'))
    d.db.prepare('UPDATE coast_tasks SET started=started-310000 WHERE id=?').run(assignment)
    await btn('Check progress')
    await checkText('.j-progress', 'five minutes')
    await at('.j-resume summary').click()
    const message = await at('.j-resume textarea').inputValue()
    assert(message.includes('/api/next') && message.includes('Every Lost Ship 401 or 403'))
    assert(!message.includes(key) && !message.includes('els_a_'))
    await shot('Resume')
    const saved = await d.send('notes', auth, {
      assignment,
      kind: 'attempt',
      outcome: 'inaccessible',
      url: recovery.url,
      retry: 'research-1',
      gap: 'independent',
      reasoning: 'The paper was blocked. Try the port register next.',
    })
    assert.equal(saved.posted, false)
    await state('Search notes saved')
    await checkText('.j-progress', '1 blocked source')
    await checkText('.j-card', 'Source could not be opened')
    assert(!(await at('.j-progress').innerText()).includes('five minutes'))
    await at('.j-timeline summary').click()
    await d.send('report', auth, saved.reportBody)
    await checkText('.j-progress', 'Your agent can request another.')
    await checkText('.j-timeline li', 'Report received · inaccessible')
    await btn('Stop access')
    await state('Stopped')
    assert.equal(await page.locator('.j-resume').count(), 0)
    await page.locator('.j-foot .stop').waitFor({ state: 'detached' })
    await d.send('next', auth, {}, 401)
    assert.equal((await trips())[0].access, 'stopped')
    await btn('View area')
    await checkText('#heading', 'Saved area')
    assert.equal(await at('#radius').inputValue(), '25')
    await click('#log')
    await state('Stopped')
    documents.set(paper, new Response('<main><p>' + first + '</p></main>', { headers: { 'content-type': 'text/html' } }))
    const ship = await d.send('campaign/start', d.alice, { key: mexico, limit: 1 }, 201)
    const agent = { authorization: 'Bearer ' + ship.key }
    const plan = await d.send('next', agent)
    const receipt = await d.send('campaign/file', agent, { ...plan.file.required, ...quote() })
    await search.fill('Mexico')
    await page.locator('.j-trip').filter({ hasText: /mexico/i }).click()
    await checkText('.j-card', first)
    assert.equal(await at('.j-public').getAttribute('href'), '/campaign#logbook')
    assert.match(await at('.j-foot a').getAttribute('href'), /^\/wrecks\/mexico-/)
    await shot('Ship')
    for (const share of [true, false]) {
      const response = page.waitForResponse('**/api/campaign/share')
      await btn(share ? 'Share finding' : 'Withdraw')
      const request = (await response).request()
      assert.deepEqual(request.postDataJSON(), { id: receipt.id, share })
      await checkText('.j-card .j-state', share ? 'Shared' : 'Private')
    }
    await btn('Stop access')
    await at('.j-foot .stop').waitFor({ state: 'detached' })
    await d.send('next', agent, {}, 401)
    await btn('Sign out')
    await at('.journal').waitFor({ state: 'detached' })
    await click('#log')
    await checkText('#setup', 'Sign in with Google')
    assert.equal(await page.locator('.j-card').count(), 0)
    await page.goto(d.origin + '/replay', { waitUntil: 'domcontentloaded' })
    await state('Waiting for agent')
    await state('Assignment accepted')
    await state('Findings saved')
    await state('Completed')
    await checkText('.j-card', recovery.excerpt)
    assert.equal(await card.count(), 1)
    await shot('Replay')
    await page.goto(d.origin + '/preview')
    await checkText('.j-alias', 'Demo reader')
    await checkText('.j-nav b', '1')
    assert.deepEqual(errors, [])
    console.log('PASS saved scope, fresh consent, live updates, private results, revocation, map, logout')
  } finally {
    await browser?.close()
    documents.delete(paper)
    d.close()
    index.db.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
