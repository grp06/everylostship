const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
async function run() {
  const { demo, fixture } = await import('./community-demo.mjs')
  const d = await demo()
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
    const p = await browser.newPage({ viewport: { width: 1360, height: 980 }, reducedMotion: 'reduce' })
    p.setDefaultTimeout(4500)
    const errors = []
    let scenario = 'normal'
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      if (u.origin !== d.origin) {
        errors.push('external request')
        return route.abort()
      }
      if (u.pathname === '/findings.atom' && scenario === 'new')
        return route.fulfill({
          contentType: 'application/atom+xml',
          body: '<feed xmlns="http://www.w3.org/2005/Atom"/>',
        })
      if (u.pathname.startsWith('/api/community/') && scenario !== 'normal') {
        const data = structuredClone(fixture(u, scenario))
        if (scenario === 'retry' && u.searchParams.has('cursor'))
          return route.fulfill({ status: 503, json: {} })
        if (scenario === 'long-name' && u.pathname.endsWith('kfN9'))
          data.name = 'A very long public name for an experienced historical researcher'
        if (scenario === 'xss' && u.pathname.endsWith('activity')) data.items[0].title = '<b>Literal text</b>'
        return route.fulfill({ status: typeof data === 'number' ? data : 200, json: data })
      }
      return route.continue()
    })
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    })
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: d.origin })
    const base = d.origin + '/community.html'
    const identity = '?profile=q7L2kfN9'
    const open = async (path = '', state = 'normal') => {
      scenario = state
      await p.goto(base + path)
      await ready()
    }
    async function ready() {
      await p.locator('main:not([aria-busy]) :is(h1,h2)').first().waitFor()
      await p.evaluate(() => document.fonts.ready)
    }
    async function capture(name) {
      await ready()
      assert(!(await p.locator('main').innerText()).includes('Literal text'))
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), name + ' overflow')
      if (process.env.SHOTS) {
        fs.mkdirSync(process.env.SHOTS, { recursive: true })
        await p.screenshot({ path: process.env.SHOTS + '/' + name + '.png', fullPage: true })
      }
    }
    async function filter(name, value) {
      if (!(await p.locator('details.filter-panel[open]').count())) await p.locator('.filter-panel summary').click()
      await Promise.all([p.waitForNavigation(), p.locator('select[name=' + name + ']').selectOption(value)])
      await ready()
    }
    const count = () => p.locator('article').count()
    const check = async (text) => assert((await p.locator('main').innerText()).includes(text), text)
    const clickMore = async () => {
      const n = await count()
      await p.locator('.more button').click()
      await p.waitForFunction((n) => document.querySelectorAll('article').length > n, n)
    }
    await open(identity)
    await check('Mara Vale')
    assert.equal(await p.locator('.record .evidence').count(), 8)
    assert(
      await p.evaluate(() =>
        ['Chart', 'Sans'].every((font) =>
          [...document.fonts].some((f) => f.family === font && f.status === 'loaded'),
        ),
      ),
    )
    await capture('Contributor-profile')
    assert.doesNotMatch(await p.locator('main').innerText(), /Points|Milestones|Leaderboard/)
    await check('Ships researched')
    await filter('area', 'English Channel')
    assert.equal(await count(), 2)
    await p.locator('button.primary').click()
    await p.getByText('Link copied').waitFor()
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), base + identity)
    await p.evaluate(() => {
      Object.defineProperty(navigator, 'share', {
        value: async (data) => {
          window.shareData = data
        },
      })
    })
    await p.getByRole('button', { name: 'Share profile' }).click()
    assert.deepEqual(await p.evaluate(() => window.shareData), {
      title: 'Mara Vale · Every Lost Ship',
      url: base + identity,
    })
    await filter('type', 'correction')
    await check('No matching research')
    await p.locator('.clear').click()
    await ready()
    const href = await p.locator('.record h3 a').first().getAttribute('href')
    const redirect = await p.request.get(new URL(href, base).href, { maxRedirects: 0 })
    assert.equal(redirect.status(), 308)
    assert.equal(redirect.headers().location, '/wrecks/margaret-smith-1978-248c9ace41ac#study')
    await open()
    await capture('Community-activity')
    await check('Findings')
    assert.equal(await p.locator('header .help').getAttribute('href'), '/donate')
    assert.equal(await p.locator('.highlights .story').count(), 3)
    assert.equal(await p.locator('.highlights .evidence[rel~="noreferrer"]').count(), 3)
    assert.equal(await p.locator('details.filter-panel[open]').count(), 0)
    assert.equal(await p.locator('.metadata .byline').count(), 0)
    assert(await p.locator('.links .byline').count())
    await p.locator('a[href="#shared"]').click()
    assert(await p.locator('#shared').evaluate((n) => n.getBoundingClientRect().top < innerHeight))
    await filter('researcher', 'q7L2kfN9')
    await filter('type', 'identification')
    assert.equal(await count(), 1)
    await check('Pool Fisher')
    await open()
    while (await p.locator('.more button').count()) await clickMore()
    const anon = p.locator('.record').filter({ has: p.locator('.anonymous') })
    assert.equal(await anon.count(), 1)
    assert.equal(await anon.locator('.credit,.byline').count(), 0)
    await open('?view=board')
    await check('Recent contributions')
    assert.equal(await p.locator('.leader,.credit').count(), 0)
    await p.getByRole('link', { name: 'Expeditions', exact: true }).click()
    await ready()
    await check('2 shared contributions')
    assert.equal(await p.locator('.record h3 a').getAttribute('href'), '/discover/shared/' + 'a'.repeat(32))
    await p.getByRole('link', { name: 'Archive clues', exact: true }).click()
    await ready()
    await check('Reader')
    await check('<b>Possible match</b>')
    assert.equal(await p.locator('.record b').count(), 0)
    assert.equal(await p.locator('.record h3 a').getAttribute('href'), '/finding/' + 'b'.repeat(32))
    await open('?view=me')
    await check('awaiting your review')
    assert.equal(await p.locator('a.log').getAttribute('href'), '/atlas.html#logbook')
    await capture('My-research')
    await p.getByRole('link', { name: /Responses/ }).click()
    await ready()
    await clickMore()
    for (const action of ['corroborated', 'challenged', 'corrected', 'built on'])
      await check(action + ' your research')
    await p.locator('.compare summary').nth(1).click()
    await check('Two dates for the loss')
    await capture('Research-responses')
    await open(identity, 'long')
    while (await p.locator('.more button').count()) await clickMore()
    assert.equal(await count(), 120)
    const simulateTabSwitch = async () => {
      await p.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      assert.equal(await count(), 0)
      await p.evaluate(() => {
        delete document.hidden
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await ready()
    }
    // Return to the last document without replaying all 30 pages or keeping stale rows.
    const last = p.locator('article').last()
    const title = await last.locator('h3').textContent()
    await last.locator('h3 a').focus()
    await simulateTabSwitch()
    assert.equal(await count(), 4)
    assert.equal(await last.locator('h3').textContent(), title)
    assert.equal(await last.locator('h3 a').isVisible(), true)
    scenario = 'withdrawn'
    await simulateTabSwitch()
    await check('Profile unavailable')
    await capture('Withdrawn-profile')
    await open(identity, 'retry')
    await p.locator('.more button').click()
    await p.getByText(/Retry/).waitFor()
    assert.equal(await count(), 4)
    scenario = 'normal'
    await clickMore()
    assert.equal(await count(), 6)
    await open('', 'new')
    await check('No public contributions yet')
    await open('?view=board', 'new')
    await check('No public contributions yet')
    await open('?view=findings', 'new')
    await check('No archive clues yet')
    assert.equal(await p.locator('.notice .links a').count(), 4)
    await open('?view=me', 'new')
    await check('Begin with one question')
    await capture('First-visit')
    await open('?view=updates', 'new')
    await check('No responses yet')
    await open('?view=me')
    scenario = 'signed-out'
    await simulateTabSwitch()
    assert.equal(await count(), 0)
    await check('Sign in to see')
    await open('?view=me', 'signed-out')
    await check('Sign in to see')
    await open(identity)
    scenario = 'withdrawn'
    await p.locator('.more button').click()
    await p.getByText('Profile unavailable').waitFor()
    assert.equal(await count(), 0)
    await open(identity, 'withdrawn')
    await check('Profile unavailable')
    assert.equal(await count(), 0)
    await open('', 'error')
    await check('Research unavailable')
    assert.equal(await p.locator('.highlights .story').count(), 3)
    assert.equal(await count(), 0)
    await capture('Unavailable')
    scenario = 'normal'
    await p.getByRole('button', { name: 'Try again' }).click()
    await ready()
    await check('Findings')
    await open('', 'xss')
    await check('<b>Literal text</b>')
    assert.equal(await p.locator('h3 b').count(), 0)
    await open('?profile=vY48fWQP')
    await check('No public research yet')
    for (const width of [320, 390, 768]) {
      await p.setViewportSize({ width, height: 844 })
      for (const [path, name] of [
        [identity, 'Profile'],
        ['?view=me', 'Dashboard'],
        ['?view=updates', 'Responses'],
        ['', 'Activity'],
        ['?view=expeditions', 'Expeditions'],
        ['?view=findings', 'Findings'],
      ]) {
        await open(path)
        if (width === 390) {
          if (name === 'Responses') await p.locator('.compare summary').nth(1).click()
          await capture('Mobile-' + name)
        }
        assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth), name + ' ' + width)
        if (width === 390 && name === 'Profile') {
          await p.locator('.banner .jump').click()
          assert.equal(new URL(p.url()).hash, '#record')
          assert(await p.locator('#record').evaluate((n) => n.getBoundingClientRect().top < innerHeight))
        }
      }
      await open(identity, 'long-name')
      assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    }
    // A mobile browser with neither share UI nor clipboard permission still gets a link.
    await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
    await p.getByRole('button', { name: 'Share profile' }).click()
    assert.equal(await p.getByLabel('Public profile link').inputValue(), base + identity)
    assert(await p.evaluate(() => document.body.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    if (['Atlas', 'World', 'edition'].every((file) => fs.existsSync(file + '.sqlite'))) {
      // The real app serves the new static files. Use real owner sessions and the Worker for the entire round trip.
      const journal = await (await import('./journal-demo.mjs')).demo()
      try {
        const integrated = await browser.newPage()
        integrated.setDefaultTimeout(15000)
        await integrated.route('**/*', async (route) => {
          const u = new URL(route.request().url())
          if (u.origin !== journal.origin) return route.abort()
          return route.continue()
        })
        await integrated.goto(journal.origin + '/preview')
        await integrated.locator('.j-card').first().waitFor()
        await integrated.goto(journal.origin + '/community.html?view=me')
        await integrated.getByText('Review in my logbook →').click()
        await integrated.locator('.j-card').first().waitFor()
        const responses = journal.origin + '/community.html?view=updates'
        await integrated.goto(responses)
        await integrated.getByText('Open response').click()
        await integrated.locator('[id="item-' + journal.comparison.id + '"]').waitFor()
        assert(
          !(await integrated.locator('body').innerText()).includes(
            'The timeline and names suggest a later recovery.',
          ),
        )
        await journal.send('coast/share', journal.bob, { id: journal.comparison.id, share: false })
        await integrated.goto(responses)
        await integrated.getByText('No responses yet').waitFor()
        await integrated.goto(journal.origin + '/community.html')
        await integrated.locator('article.record').first().waitFor()
        assert((await integrated.locator('main').innerText()).includes('Winter Finch'))
        assert.equal(await integrated.locator('.demo').count(), 0)
        await integrated.route('**/api/community/activity*', (route) =>
          route.fulfill({ status: 503, json: {} }),
        )
        await integrated.reload()
        await integrated.getByText('Research unavailable').waitFor()
        assert.equal(await integrated.locator('article,.demo').count(), 0)
        await integrated.close()
        console.log('Logbook round trip, anchored public evidence, withdrawal and API failure passed')
      } finally {
        journal.close()
      }
    }
    console.log('Community browser checks passed at 1360, 768, 390 and 320 px')
  } finally {
    await browser?.close()
    d.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
