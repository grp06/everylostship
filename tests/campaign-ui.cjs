// Exercise the actual page, a seeded first-party account, Worker, both
// database bindings and locally intercepted upstream test passages. No
// credential is sent to the network or persisted in a browser profile.
const { chromium } = require('playwright-core')
const { resolve, extname } = require('node:path')
const { readFileSync, existsSync } = require('node:fs')
const assert = require('node:assert/strict')
const pane = process.env.CAMPAIGN_SHOTS
const inspect = process.env.INSPECT
const capture = async (page, name) => {
  if (pane) await page.screenshot({ path: resolve(pane, name + '.png') })
}
async function run() {
  const { environment, mexico, paper, quote, journal, second, estimate, alternative } =
    await import('./campaign-kit.js')
  const { origin } = await import('./staging-fixture.js')
  const { default: app } = await import('../worker/release.js')
  const stop = []
  const rig = await environment({
    mock: {
      method(obj, k, fn) {
        const original = obj[k]
        obj[k] = fn
        stop.push(() => (obj[k] = original))
      },
    },
    after: (fn) => stop.push(fn),
  })
  const { env, owner, call, start } = rig
  const { cookie } = await owner(107)
  const guest = await owner(110)
  env.PACKED = ''
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  let browser
  const failures = []
  try {
    const mint = async (n, b) => {
      const s = await start(n)
      await s.file(b)
      await s.stop()
    }
    const reference = 'https://archive.museum.org/records'
    rig.articles.set(paper, quote().excerpt + '</p><p>Visit the <a href="' + reference + '">archive</a>.</p>')
    rig.articles.set(journal, second + '</p><p>See the <a href="' + reference + '">register</a>.</p>')
    await mint(202, quote())
    await mint(203, quote(journal, second))
    const notes = await call('campaign/brief?key=' + mexico)
    const startPath = notes.record
    const vessel = notes.brief
    env.CATALOG.db
      .prepare("INSERT INTO wrecks SELECT ?,?,?,region,kind,'mexico',detail FROM wrecks LIMIT 1")
      .run(vessel.slug, vessel.vessel, vessel.year)
    if (inspect) {
      console.log(Object.keys(notes), Object.keys(notes.citations[0]), Object.keys(notes.brief))
      console.log('open', notes.brief.vessel, notes.fields[0], Object.keys(notes.precautions[0] || {}))
      const cat = await call('wrecks?q=mexico')
      console.log('catalog', Object.keys(cat), Object.keys(cat.items?.[0] || {}))
    }
    const exts = {
      '.js': 'application/javascript',
      '.html': 'text/html',
      '.css': 'text/css',
      '.svg': 'image/svg+xml',
      '.webp': 'image/webp',
      '.ttf': 'font/ttf',
      '.woff2': 'font/woff2',
    }
    env.ASSETS = {
      fetch: async (href) => {
        const path = resolve('public', '.' + new URL(href).pathname)
        if (!path.startsWith(resolve('public') + '/') || !existsSync(path))
          return new Response('Not found', { status: 404 })
        return new Response(readFileSync(path), {
          headers: { 'content-type': exts[extname(path)] || 'application/octet-stream' },
        })
      },
    }
    browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 934 } })
    const errors = []
    await ctx.grantPermissions(['clipboard-write', 'clipboard-read'], { origin })
    const page = await ctx.newPage()
    page.setDefaultTimeout(5600)
    page.on('pageerror', (err) => errors.push(err.message.slice(0, 150)))
    page.on('console', (m) => {
      if (m.type() === 'error' && inspect) console.log(m.text().slice(0, 124))
    })
    let profile = cookie
    const seen = []
    await ctx.route('**/*', async (route) => {
      const req = route.request(),
        u = new URL(req.url())
      if (u.origin !== origin) {
        failures.push('unexpected external request')
        return route.abort()
      }
      const headers = new Headers(await req.allHeaders())
      headers.delete('cookie')
      if (!headers.has('authorization') || !headers.get('authorization')?.startsWith('Bearer ')) {
        if (profile) headers.set('cookie', profile)
        else headers.set('x-stage-access', env.STAGE_KEY)
      }
      const body = req.postDataBuffer()
      if (body) {
        headers.set('origin', origin)
        headers.set('content-type', 'application/json')
        headers.set('content-length', String(body.length))
      }
      const result = await app.fetch(
        new Request(req.url(), { method: req.method(), headers, body: body || undefined }),
        env,
      )
      const payload = await result.arrayBuffer()
      if (result.status >= 400) failures.push([result.status, u.pathname])
      if (u.pathname.startsWith('/api/')) seen.push([u.pathname, result.status])
      const responseHeaders = Object.fromEntries(result.headers)
      delete responseHeaders['content-encoding']
      delete responseHeaders['content-length']
      await route.fulfill({ status: result.status, headers: responseHeaders, body: Buffer.from(payload) })
    })
    async function ready(path, selector) {
      await page.goto(origin + path)
      await page
        .locator(selector + ', .problem, .error')
        .first()
        .waitFor()
      await page.evaluate(() => document.fonts.ready)
      if (await page.locator('.problem').count())
        throw Error('Page failed ' + path + ' ' + (await page.locator('.problem').innerText()).slice(0, 150))
    }
    const tap = async (name, box = page) => box.getByRole('button', { name, exact: true }).first().click()
    const drawer = page.locator('#drawer')
    const close = () => tap('Close', drawer)
    const width = async (w) => {
      await page.setViewportSize({ width: w, height: w < 700 ? 844 : 934 })
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'page width ' + w,
      )
    }
    try {
      await ready('/campaign?area=Ireland', '.log-entry')
      await width(390)
      const name = await page.locator('.log-entry .publisher').first().textContent()
      await page.locator('.log-entry .publisher').first().click()
      await page.locator('h1').waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.ok(name.includes(await page.locator('h1').innerText()))
      await capture(page, 'first-mobile')
      await width(1440)
      await capture(page, 'first')
      const clue = await call('campaign/brief?key=gap-clovelly-1926-059702ebf5b1')
      await ready(clue.record, '.source')
      const searchArea = page.locator('.source').filter({ hasText: 'Try a regional search' })
      await searchArea.waitFor()
      assert.ok((await searchArea.innerText()).includes('Spain'))
      assert.ok((await searchArea.innerText()).includes('same list'))
      assert.equal(await page.locator('#documents .evidence').count(), 0)
      await width(320)
      await capture(page, 'area-mobile')
      await width(1280)
      await capture(page, 'area')
      const irish = await call('campaign/brief?key=gap-helen-irvine-1861-202e471f3860')
      await ready(irish.record, '.source')
      const newspaper = page.locator('.source').filter({ hasText: 'Publication dates' })
      await newspaper.waitFor()
      const month = newspaper.getByRole('link', { name: /14620.*Open month/ })
      assert.equal(
        await month.getAttribute('href'),
        'https://www.uspcs.org/resource-center/research-projects/lloyds-list-newspapers-2/?uspcs-year-month=1861-02',
      )
      assert.equal(await month.getAttribute('target'), '_blank')
      assert.ok((await newspaper.innerText()).includes('Lloyd’s List'))
      assert.ok((await newspaper.innerText()).includes('1861'))
      assert.ok((await page.locator('.reading-section').innerText()).includes('Publication day only'))
      assert.equal(await page.locator('#documents .evidence').count(), 0)
      await width(320)
      await capture(page, 'newspaper-mobile')
      await width(1280)
      await capture(page, 'newspaper')
      await ready(startPath, '.source')
      const dated = page.locator('.joint')
      assert.equal(await dated.count(), 1)
      assert.match(await dated.innerText(), /Wexford/)
      assert.ok((await dated.innerText()).includes('2 eligible accounts'))
      await tap('Read two accounts', dated)
      await drawer.locator('.evidence').nth(1).waitFor()
      assert.equal(await drawer.locator('.evidence').count(), 2)
      assert.equal(await drawer.getByText(/Another account links to the same website/).count(), 2)
      assert.ok(!(await drawer.innerText()).includes('archive.museum.org'))
      assert.ok(!(await drawer.innerText()).includes(second))
      await close()
      await width(320)
      await capture(page, 'joint-mobile')
      await width(1366)
      await capture(page, 'record')
      await tap('See sources')
      await drawer.locator('.evidence').nth(1).waitFor()
      assert.equal(await drawer.locator('.evidence').count(), 2)
      assert.ok(!(await drawer.innerText()).includes(second))
      await close()
      await width(390)
      await capture(page, 'record-mobile')
      await width(1440)
      await tap('Set up a private search')
      await drawer.getByText('Advanced settings').waitFor()
      assert.equal(await drawer.locator('.choice').first().isVisible(), false)
      await capture(page, 'setup')
      const advanced = drawer.getByText('Advanced settings')
      await advanced.click()
      const sharing = drawer.getByRole('checkbox', { name: /Automatically share/ })
      await sharing.check()
      const summary = drawer.locator('details > summary')
      await summary.click()
      assert.match(await summary.innerText(), /Automatic sharing on/)
      await summary.click()
      await sharing.uncheck()
      await advanced.click()
      await tap('Create private prompt', drawer)
      await drawer.getByText('Copy prompt').waitFor()
      const key = await drawer.locator('textarea').inputValue()
      assert.ok(/Bearer [a-z]{3}_a_[a-f0-9]{32}/.test(key))
      const session = await call('campaign/me', { cookie }, {})
      assert.equal(session.sessions.length, 1)
      const token = key.split('Bearer ').at(-1).trim()
      const auth = { authorization: 'Bearer ' + token }
      const plan = await call('next', auth, {})
      assert.equal(plan.anchor.vessel, notes.brief.vessel)
      assert.equal(plan.share, false)
      const file = { ...plan.file.required, ...quote(estimate, alternative) }
      assert.equal(plan.file.path, '/api/campaign/file')
      const saved = await call(plan.file.path.slice(5), auth, file)
      assert.equal(saved.visible, false)
      assert.equal(saved.counted, false)
      assert.equal((await rig.brief()).disputed, false)
      assert.ok(!JSON.stringify(await rig.brief()).includes(estimate))
      await close()
      await page.waitForSelector('dialog:not([open])', { state: 'attached' })
      await page.waitForFunction(() => document.querySelectorAll('#sheet textarea').length === 0)
      await tap('My ship research')
      await tap('Stop access', drawer)
      await drawer.getByText(/No agent currently/).waitFor()
      await call('next', auth, {}, 401)
      await drawer
        .getByText(vessel.vessel + ' · ' + vessel.year, { exact: true })
        .first()
        .waitFor()
      assert.ok((await drawer.textContent()).includes(alternative))
      const publish = async (name) => {
        await tap(name, drawer)
        await tap(name, drawer)
      }
      await publish('Publish')
      await drawer.getByText('Finding published.').waitFor()
      assert.equal((await rig.brief()).disputed, true)
      await close()
      await tap('Refresh')
      await page.locator('.reading-group .signal.red').first().waitFor()
      assert.equal(await page.locator('.joint').count(), 0)
      await capture(page, 'dispute')
      await tap('My ship research')
      await publish('Withdraw')
      await drawer.getByText('Finding withdrawn.').waitFor()
      assert.equal((await rig.brief()).disputed, false)
      await close()
      await page.waitForFunction(
        () =>
          !document.querySelector('.reading-group .signal.red') &&
          document.querySelector('.reading-group .signal.green'),
      )
      assert.equal(await page.locator('.joint').count(), 1)
      assert.equal(await page.locator('.evidence').count(), 2)
      assert.ok(!(await page.locator('main').innerText()).includes('Kerry'))
      assert.ok(!(await page.locator('main').innerText()).includes(alternative))
      await tap('Set up a private search')
      await drawer.getByText('Advanced settings').click()
      await drawer.getByText('I will', { exact: true }).click()
      await tap('Open assignment')
      await drawer.locator('select').first().waitFor()
      await drawer.locator('input[type=url]').fill(estimate)
      await drawer.locator('textarea').fill(alternative)
      await drawer.locator('select:visible').last().selectOption('original')
      await tap('Save privately', drawer)
      await drawer.getByText('Research saved', { exact: true }).waitFor()
      await close()
      await ready(startPath, '.catalog')
      await tap('Set up a private search')
      await drawer.getByText('Advanced settings').click()
      await drawer.getByText('I will', { exact: true }).click()
      await tap('Open assignment')
      await drawer.locator('select').first().waitFor()
      await capture(page, 'manual')
      const mode = drawer.getByLabel('Kind of finding')
      await mode.selectOption('reference')
      await drawer.getByText(/checks for a name, year and accident/).waitFor()
      await drawer.locator('input[type=url]:visible').waitFor()
      assert.equal(await drawer.locator('textarea:visible').count(), 0)
      await mode.selectOption('coverage')
      await drawer.locator('select:visible').last().selectOption('ocr')
      await tap('Save privately', drawer)
      await drawer.getByText('Research saved', { exact: true }).waitFor()
      await tap('Manage sharing', drawer)
      const checked = await rig.brief()
      assert.equal(checked.disputed, false)
      await tap('Publish', drawer)
      await tap('Publish', drawer)
      await drawer.getByText('Finding published.').waitFor()
      assert.equal((await rig.brief()).attempts.length, 1)
      await tap('Withdraw', drawer)
      await tap('Withdraw', drawer)
      await drawer.getByText('Finding withdrawn.').waitFor()
      assert.equal((await rig.brief()).attempts.length, 0)
      await close()
      // Open the original reading. No check runs until the contributor
      // explicitly requests it. The current conclusion and its credit
      // must change together without a hard reload or any quotation.
      await ready(startPath, '.evidence')
      const publication = (await rig.brief()).citations.find((c) => c.url === paper)
      const historical = page.locator('#note-' + publication.id)
      rig.articles.set(paper, alternative)
      await historical.locator('details').evaluate((d) => {
        d.open = true
      })
      const sourceChecks = rig.counts[paper]
      await tap('Check source again', historical)
      await historical.getByText('Source changed', { exact: true }).waitFor()
      await historical.getByText(/Source checked /).waitFor()
      assert.equal(rig.counts[paper], sourceChecks + 1)
      assert.equal(await page.getByText(/Another account links to the same website/).count(), 0)
      assert.equal(await page.locator('.joint').count(), 0)
      assert.equal((await rig.brief()).checked, 1)
      assert.equal((await rig.brief()).backed, false)
      assert.equal(
        await historical
          .locator('details')
          .first()
          .evaluate((d) => d.open),
        true,
      )
      assert.equal((await historical.innerText()).includes(alternative), false)
      assert.equal(JSON.stringify(seen).includes('https://'), false)
      await width(320)
      await width(1366)
      for (const hash of ['#me', '#logbook']) {
        await ready('/campaign' + hash, '#drawer[open] .log-entry')
        await drawer.getByText(/Your findings/).waitFor()
        await close()
        await width(320)
        await ready(startPath, '.catalog')
      }
      const path = '/campaign/ship/' + vessel.slug
      env.localHistory = async () => ({
        [vessel.slug]: { name: vessel.vessel, date: '1914-02-20', facts: { built: 1870 } },
      })
      await ready(path + '?mission=identity', '.question')
      assert.match(await page.locator('.question').innerText(), /1870/)
      assert.equal(await page.locator('a.back').getAttribute('href'), origin + '/wrecks/' + vessel.slug + '#research')
      assert.deepEqual(await page.locator('header a').allTextContents(), [
        'Every Lost Ship', 'Map', 'Stories', 'Findings', 'Help with research',
      ])
      assert.equal(await page.getByRole('link', { name: 'Help with research' }).getAttribute('href'), '/donate')
      assert.equal(await page.locator('footer a#notebook').getAttribute('href'), '/atlas.html#logbook')
      assert.equal(await page.locator('main .solid').count(), 1)
      await width(320)
      await capture(page, 'mission-mobile')
      await tap('Set up a private search')
      await drawer.getByText(/1870/).waitFor()
      await close()
      await width(1366)
      await capture(page, 'mission')
      await ready(path + '#findings', '#findings')
      const privateSearch = '/contribute?ship=ryojun&mode=agent'
      await ready(privateSearch, '#search-settings')
      await width(320)
      const settings = page.locator('#search-settings summary')
      assert.equal(await settings.innerText(), 'Settings · 30 minutes · Private')
      await settings.click()
      await page.locator('#search-settings [name=minutes]').selectOption('120')
      await page.locator('#search-settings [name=share]').check()
      await settings.click()
      assert.equal(await settings.innerText(), 'Settings · 2 hours · Sharing on')
      await ready(privateSearch + '&role=blind', '#search-settings[open]')
      assert.equal(await page.locator('#search-settings [name=mode]').inputValue(), 'blind')
      for (const [from, to] of [
        ['/campaign', '/wrecks'],
        ['/campaign?view=recent', '/community.html'],
        ['/campaign?q=Mexico', '/wrecks?q=Mexico'],
      ]) {
        // Check the browser destination without loading the rest of the site.
        await page.route(origin + to, route => route.fulfill({ body: 'Destination' }))
        await page.goto(origin + from)
        await page.waitForURL(origin + to)
      }
      assert.deepEqual(errors, [])
      assert.deepEqual(failures, [])
      assert.ok(!JSON.stringify(seen).includes(token))
      console.log(
        'Agent grant, private note, sharing, withdrawal, research record, region, activity, search and mobile passed',
        seen.length,
        'requests',
      )
    } catch (e) {
      console.log(
        'last screen',
        (await page.locator('body').innerText()).slice(-410).replace(/els_[a-z]_[a-f0-9]{32}/g, '[grant]'),
      )
      console.log('errors', errors, failures)
      throw e
    }
  } finally {
    await browser?.close()
    for (const f of stop.reverse()) await f()
  }
}
run().catch((e) => {
  console.error(
    e.message.slice(0, 500),
    e.stack.split('\n').find((l) => l.includes('campaign-ui.cjs:')),
  )
  process.exitCode = 1
})
