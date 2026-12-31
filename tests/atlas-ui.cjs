const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { chromium } = require('playwright-core')
async function test() {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose')
  const { initial } = await import('./coast-flow.js')
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const port = process.env.ATLAS_TEST_PORT || '48473'
  const base = 'http://localhost:' + port,
    aud = 'local.apps.googleusercontent.com'
  const server = spawn(process.execPath, ['--import', './tests/atlas-fixtures.js', 'tests/local.js'], {
    env: {
      ...process.env,
      PORT: port,
      RESEARCH_FILE: ':memory:',
      GOOGLE_CLIENT_ID: aud,
      TEST_PUBLIC: JSON.stringify({ ...(await exportJWK(publicKey)), kid: 'fixture', alg: 'RS256' }),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await Promise.race([
      once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) }),
      once(server, 'exit').then(() => {
        throw new Error('Atlas test server exited before startup')
      }),
    ])
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    })
    const page = await browser.newPage({ viewport: { width: 1360, height: 850 } })
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => d.accept())
    page.on('response', (r) => {
      if (r.status() >= 400 && r.status() !== 401) console.error(r.status(), new URL(r.url()).pathname)
    })
    await page.exposeFunction('testLogin', (nonce) =>
      new SignJWT({ sub: 'reader', aud, iss: 'https://accounts.google.com', nonce })
        .setIssuedAt()
        .setExpirationTime('4m')
        .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
        .sign(privateKey),
    )
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async (t) => {
            window.copiedLength = t.length
          },
        },
      }),
    )
    // Only the port differs from the registered loopback origin in this isolated build.
    await page.route('**/atlas/research.js', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: (await response.text()).replaceAll('http://localhost:4173', base),
      })
    })
    await page.route('https://accounts.google.com/gsi/client', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body: `window.google={accounts:{id:{initialize(o){this.o=o},renderButton(p){const b=document.createElement('button');p.append(b);b.textContent='Fixture sign in';b.onclick=async()=>this.o.callback({credential:await window.testLogin(this.o.nonce)})}}}}`,
      }),
    )
    const loc = (s) => page.locator(s),
      click = (s) => loc(s).first().click(),
      btn = (name) => page.getByRole('button', { name }).first().click()
    const wait = (s) => loc(s).first().waitFor()
    const text = (s) => page.getByText(s).first().waitFor()
    const pub = async () => (await (await fetch(base + '/api/investigations')).json()).investigations.length
    const change = async (action) => {
      const req = page.waitForResponse((r) => r.url().includes('/api/atlas?'))
      await action()
      const area = await (await req).json()
      await wait('#foot .primary')
      assert.equal(await loc('#content .error').count(), 0)
      return area
    }
    const protocol = await fetch(base + '/coast.txt')
    assert.ok((await protocol.text()).includes('http://localhost:4173'))
    const counts = []
    page.on('request', (r) => {
      if (r.url() === base + '/api/welcome/count') counts.push(r.postData())
    })
    await page.goto(base)
    await click('#lookup')
    await loc('#term').fill('Malmi')
    await click('#query a[href="/wrecks/malmi-1979-10ff53a41266"]')
    await change(() => click('a[href*="study=malmi-1979-10ff53a41266"]'))
    await text(/Which ports was Malmi/)
    const target = async () =>
      new URL(await loc('#foot a.primary').getAttribute('href'), base).searchParams.get('target')
    assert.equal(await target(), 'ship/malmi-1979-10ff53a41266')
    await click('#foot .extended')
    await text('You use your own agent credits.')
    await page.frameLocator('#setup iframe').getByText('Fixture sign in').click()
    const advanced = page.getByText('Advanced settings', { exact: true })
    await advanced.waitFor()
    const presets = loc('#setup .access-preset')
    assert.deepEqual(await presets.allTextContents(), ['30 minutes', '5 hours', 'Until I stop it'])
    assert.equal(await presets.first().getAttribute('aria-pressed'), 'true')
    assert.equal(await loc('#setup select:visible').count(), 0)
    await advanced.click()
    const access = page.getByRole('combobox', { name: 'Agent access' })
    assert.equal(await access.inputValue(), '30')
    await access.selectOption('120')
    await advanced.click()
    await text('Agent access · 2 hours')
    await btn('30 minutes')
    const checks = page.getByLabel('Check new sources with Parallel')
    assert.equal(await checks.isChecked(), false)
    await btn('Create private prompt')
    const studyPrompt = await loc('#setup textarea').inputValue()
    assert.match(studyPrompt, /at most 30 minutes/)
    assert.ok(studyPrompt.includes('workflow.openSource') && studyPrompt.includes('Parallel web search'))
    assert.match(studyPrompt, /MALMI \(1979\).*Which ports was Malmi/)
    await btn('Stop access')
    await text('Access stopped')
    await click('#dismiss')
    await click('#overview')
    await click('footer a[href="/atlas.html#logbook"]')
    await text('Your findings')
    await btn('Sign out')
    console.log('PASS home, study, map handoff, scoped prompt, revocation and logbook from home')
    // A slow chart must not hold up the research panel or fetch the global indexes.
    const geo = []
    const onRequest = (r) => {
      if (r.url().endsWith('.gz')) geo.push(new URL(r.url()).pathname)
    }
    page.on('request', onRequest)
    const hold = Promise.withResolvers()
    await page.route('**/atlas/charts/*.gz', async (route) => {
      await hold.promise
      await route.continue()
    }, { times: 1 })
    const first = await change(() => page.goto(base + '/atlas.html'))
    try {
      await loc('#content .item').first().click({ trial: true })
      assert(await loc('#splash').isVisible())
    } finally {
      hold.resolve()
    }
    await loc('#splash').waitFor({ state: 'detached' })
    page.off('request', onRequest)
    assert.equal(geo.length, 1)
    assert.match(geo[0], /^\/atlas\/charts\/\d+\.gz$/)
    assert.equal(first.totalRecords, 5)
    assert.equal(await loc('#content .item svg').count(), 5)
    await click('#content .item')
    await wait('#content a')
    assert.match(await loc('#content a').first().getAttribute('href'), /^https:/)
    await click('#return')
    await click('#marks button')
    await wait('#content .item')
    await click('#return')
    assert.equal((await change(() => click('#less'))).scope.radiusKm, 20)
    await change(() => click('#more'))
    await click('#questions')
    await btn(/worldwide archive/)
    await text(/100 historical/)
    await click('#content .item')
    await wait('#content h3')
    const studyArea = await change(() => btn('Show on map'))
    assert.ok(studyArea.studies.length)
    await text('Historical investigations nearby')
    await click('#content .item')
    await wait('#content h3')
    await click('#return')
    for (const name of ['Bahamas', 'Norway', 'Greek Isles', 'New York', 'Cocoa Beach']) {
      const site = await change(() => page.locator('nav').getByText(name).click())
      assert.equal(
        site.totalRecords,
        site.cells.reduce((n, c) => n + c.records, 0),
      )
      assert.equal(await loc('#content .item svg').count(), site.records.length)
    }
    await click('#questions')
    console.log('PASS real reports, source, cluster, radius, historical investigations')
    await btn(/barge reported/)
    assert.equal(await target(), 'question/cb-barge')
    await click('#foot .extended')
    await page.frameLocator('#setup iframe').getByText('Fixture sign in').click()
    const grant = async (auto=false) => {
      const sharing = page.getByRole('checkbox',{name:/Automatically share sources/})
      assert.equal(await sharing.isChecked(), false)
      if(auto){
        await sharing.check()
        await page.getByText(/Your notes stay private/).waitFor()
      }
      await btn(auto?'Create sharing prompt':'Create private prompt')
      await btn('Copy prompt')
      const prompt = await loc('#setup textarea').inputValue()
      assert.equal(await page.evaluate(() => window.copiedLength), prompt.length)
      const key = prompt.match(/Temporary key: (\S+)/)?.[1]
      assert.ok(key && prompt.includes(base + '/coast.txt'))
      return async (path, data, status = 200) => {
        const res = await fetch(base + '/api/' + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
          body: JSON.stringify(data),
        })
        const d = await res.json()
        assert.equal(res.status, status, path + ' ' + (d.error || ''))
        return d
      }
    }
    const agent = await grant()
    const { assignment, scope } = await agent('next', {})
    assert.equal(scope.radiusKm, 25)
    const saved = await agent('notes', { ...initial, assignment })
    assert.equal(saved.posted, false)
    const lead = await agent('notes', {
      assignment,
      kind: 'attempt',
      outcome: 'partial',
      gap: 'dates',
      retry: 'private-case',
      url: initial.url,
      page: 'Search excerpt',
      excerpt: 'A promising secondary source mentions the vessel without giving a date.',
      reasoning: 'Need to locate the dated original record.',
    })
    assert.equal(lead.state, 'private lead')
    await agent('report', { assignment, outcome: 'found', gap: 'independent' })
    assert.equal(await pub(), 0)
    await btn('Open my logbook')
    await text('Unverified source. Only you can see this lead.')
    assert.equal(await page.getByRole('button', { name: 'Share finding' }).count(), 1)
    await btn('Share finding')
    await text('Withdraw')
    assert.equal(await pub(), 1)
    const recent = async () => (await (await fetch(base + '/api/welcome/recent')).json()).investigations
    const [card] = await recent()
    assert.deepEqual(Object.keys(card).sort(), ['byline', 'contributions', 'id', 'prompt'])
    assert.equal(card.contributions, 1)
    await btn('Back to atlas')
    await click('#questions')
    await btn(/1 shared/)
    await text(/barge · grounding/)
    await wait('#content a')
    await click('#content .item')
    await text(/barge · grounding/)
    await wait('#content a')
    assert.equal(await loc('#content').getByText(initial.excerpt).count(), 0)
    assert.equal(await loc('#content').getByText(initial.reasoning).count(), 0)
    await click('#content .share-page')
    const publicLink = await loc('#share-url').inputValue()
    assert.match(publicLink, /\/discover\/shared\/[a-f0-9]{32}$/)
    await page.keyboard.press('Escape')
    const reader = await browser.newPage()
    await reader.goto(base)
    await reader.click('nav a[href="/community.html"]')
    await reader.click('a[href*="view=expeditions"]')
    await reader.click('a[href="/discover/shared/' + card.id + '"]')
    assert.equal(reader.url(), publicLink)
    assert.equal((await reader.goto(publicLink)).status(), 200)
    const published = await reader.locator('main').innerText()
    assert.match(published, /barge · grounding/)
    assert(!published.includes(initial.reasoning) && !published.includes(initial.excerpt))
    await reader.getByText('All contributors →').click()
    const recordLink = reader.url()
    assert.match(recordLink, /\/discover\/record\//)
    assert.match(await reader.locator('main').innerText(), /Contribution history/)
    const download = await reader.getByText('Download JSON').getAttribute('href')
    const record = await (await reader.request.get(new URL(download, base).href)).json()
    assert.equal(record.counts.contributors, 1)
    assert(!JSON.stringify(record).includes(initial.reasoning))
    await reader.getByText('Trace this evidence →').first().click()
    assert(reader.url().includes('?subject='))
    await reader.click('.buttons .solid')
    await reader
      .getByText(/barge · grounding/)
      .first()
      .waitFor({ timeout: 8000 })
    await click('#log')
    await btn('Withdraw')
    await text('Share finding')
    assert.equal(await pub(), 0)
    assert.deepEqual(await recent(), [])
    await reader.goto(base + '/community.html?view=expeditions')
    await reader.locator('main .notice').waitFor()
    assert.equal(await reader.locator('a[href="/discover/shared/' + card.id + '"]').count(), 0)
    for (const name of ['landing', 'research_start', 'prompt_created', 'prompt_copied', 'logbook_open'])
      assert.ok(counts.includes(name), name)
    assert.equal((await reader.goto(recordLink)).status(), 404)
    assert.equal((await reader.goto(publicLink)).status(), 404)
    assert(!(await reader.locator('main').innerText()).includes('barge · grounding'))
    await reader.close()
    console.log(
      'PASS authenticated request, private assignment, submission, review, share, contributor page, withdrawal',
    )
    await btn('Back to atlas')
    const empty = await change(() => btn('Pacific'))
    assert.equal(empty.totalRecords, 0)
    await text('No mapped reports here')
    // Open water may have a named ocean, but never pass the selected coordinates.
    const ocean = loc('#foot a.primary')
    assert.equal(await ocean.getAttribute('href'), '/donate?target=place/' + empty.geography.waters[0].id)
    assert.equal(await ocean.getAttribute('referrerpolicy'), 'no-referrer')
    await click('#foot .extended')
    assert.equal(await checks.isChecked(), false)
    await btn('Until I stop it')
    await text(/expires after an hour without renewal/)
    await advanced.click()
    await page.getByRole('combobox',{name:/Search pace/}).selectOption('maximum')
    await page.getByRole('combobox',{name:/Where to look/}).selectOption('world')
    await checks.check()
    const second = await grant(true)
    const task = await second('next', {})
    assert.deepEqual(task.scope, empty.scope)
    assert.equal(task.shareChecked,true)
    assert.equal(task.opportunity.continuous,true)
    assert.equal(task.opportunity.range,'world')
    assert.equal(task.opportunity.parallelSearches,5)
    assert.match(await loc('#setup textarea').inputValue(),/until the owner stops/)
    assert.equal((await second('coast/pulse',{})).assignment,task.assignment)
    assert.match(await loc('#setup textarea').inputValue(),/automatic publication/)
    const emptyHits=await second('coast/archive',{assignment:task.assignment,name:'Winter Finch',year:1912})
    const seed=await second('coast/file',{assignment:task.assignment,kind:'archive',hit:emptyHits.hits[0].hit,gap:'dates',
      retry:'empty-region',reasoning:'Check dates. This note must stay private.'})
    assert(seed.posted)
    const sharedSeed=await (await fetch(base+'/api/coast/record?question='+task.question)).json()
    assert.equal(sharedSeed.history[0].id,seed.id)
    assert(!JSON.stringify(sharedSeed).includes('This note must stay private'))
    console.log('PASS auto-sharing from a blank area with no manual approval')
    assert.equal(task.workflow.openSource.enabled, true)
    assert.equal(task.workflow.archive.checkFor.rescue[0], 'independent')
    await btn('Stop access')
    await text('Access stopped')
    await second('next', {}, 401)
    await click('#dismiss')
    await click('#log')
    await loc('.j-card[data-note="'+seed.id+'"]').getByText('Withdraw').click()
    await loc('.j-card[data-note="'+seed.id+'"]').getByText('Share finding').waitFor()
    await btn('Back to atlas')
    await change(() => page.mouse.click(285, 368))
    await text('Selected area')
    await click('#where')
    await loc('#q').fill('New York')
    await change(() => click('#matches button'))
    await click('#foot .extended')
    assert.equal(await checks.isChecked(), false)
    await btn('5 hours')
    const third = await grant()
    assert.match(await loc('#setup textarea').inputValue(), /area \(New York[^)]*\)/)
    const localTask = await third('next', {})
    assert.equal(localTask.workflow.openSource.enabled, false)
    assert(Math.abs(localTask.deadline-Date.now()-300*60000)<30000)
    assert.equal(localTask.opportunity.range,'local')
    assert.match(await loc('#setup textarea').inputValue(),/at most 300 minutes/)
    const hits = await third('coast/archive', {
      assignment: localTask.assignment, name: 'Winter Finch', year: 1912,
    })
    const pointer = await third('coast/file', {
      assignment: localTask.assignment, kind: 'archive', hit: hits.hits[0].hit, gap: 'independent',
      retry: 'archive-check', handoff: 'check', checkFor: 'rescue', reasoning: 'Check the rescue account in the inquiry.',
    })
    assert.equal(pointer.state, 'archive lead')
    assert.equal(pointer.posted, false)
    console.log('PASS locality and study prompts, per-run Parallel consent, private by default')
    assert.equal(localTask.scope.radiusKm, 25)
    assert.ok(Math.abs(localTask.scope.lon + 74) < 1)
    await click('#dismiss')
    await click('#log')
    const archiveCard = loc('.j-card[data-note="' + pointer.id + '"]')
    await archiveCard.getByText('Suggested check · rescue').waitFor()
    await archiveCard.getByText(/specific rescue actions/).waitFor()
    assert.equal(await archiveCard.getByText('Page image ↗').getAttribute('href'),
      'https://archive.org/download/HECCR1890/1912/page/n4.jpg')
    await archiveCard.getByText('Share finding').click()
    const recordLinkForLead = await archiveCard.getByText('All contributors ↗').getAttribute('href')
    assert.equal(recordLinkForLead, '/discover/record/' + localTask.question + '?subject=' + pointer.id)
    const nextTask = await third('next', {})
    assert.equal(nextTask.record.history[0].id, pointer.id)
    const dated = await third('coast/file', {
      assignment: nextTask.assignment, kind: 'event', subject: pointer.id, predicate: 'grounding',
      value: '1912-04-14', qualification: 'incomplete', retry: 'check-date',
      url: hits.hits[0].url, reasoning: 'Private reading for the calendar test.',
    })
    assert(!dated.posted)
    await btn('Refresh')
    const eventCard = loc('.j-card[data-note="' + dated.id + '"]')
    await eventCard.getByText(/Your agent reported this date/).waitFor()
    await eventCard.locator('.j-preview summary').click()
    await eventCard.getByText(/event, date, citation/).waitFor()
    await eventCard.getByText('Share finding').click()
    await eventCard.getByText('Withdraw').waitFor()
    const comparison = await (await fetch(base + recordLinkForLead)).text()
    assert(comparison.includes('1912-04-14') && !comparison.includes('Private reading for the calendar test'))
    await archiveCard.getByText('Withdraw').click()
    await eventCard.getByText('Hidden from public view').waitFor()
    assert.equal((await fetch(base + recordLinkForLead)).status, 404)
    console.log('PASS event review, owner approval and withdrawal of the shared record')
    await archiveCard.getByText('Share finding').waitFor()
    console.log('PASS selective archive prompt, local search, logbook check, share and withdraw')
    await btn('Stop access')
    await text(/Stopped/i)
    await third('next', {}, 401)
    await change(() => btn('View area'))
    await text('Saved area')
    await click('#log')
    await btn('Sign out')
    await click('#log')
    await page.frameLocator('#setup iframe').getByText('Fixture sign in').waitFor()
    await click('#dismiss')
    console.log('PASS blank ocean assignment, key revocation, map pick, search and sign out')
    // Race multiple render jobs and HTTP responses. Only the last view may win.
    const settled = () =>
      page.waitForFunction(
        () => !map.isMoving() && by('paint').dataset.pending === 'false' && by('foot').children.length > 0,
      )
    await page.evaluate(() => {
      for (const i of [1, 3, 4, 2, 5, 0]) choose(i)
    })
    await settled()
    assert.equal(await loc('#heading').textContent(), 'Cocoa Beach')
    assert.equal(await page.evaluate(() => chart.spot[0]), 'Cocoa Beach')
    assert.equal(await loc('#content .item svg').count(), 5)
    const aligned = () =>
      page.evaluate(() => {
        const b = by('ring').getBoundingClientRect()
        const v = map.project(vessel)
        return Math.abs(b.x + b.width / 2 - v.x) < 2 && Math.abs(b.y + b.height / 2 - v.y) < 3
      })
    assert.ok(await aligned())
    const startLon = await page.evaluate(() => map.getCenter().lng)
    await page.mouse.move(330, 610)
    await page.mouse.down()
    await page.mouse.move(520, 505, { steps: 15 })
    await page.mouse.up()
    await settled()
    assert.notEqual(await page.evaluate(() => map.getCenter().lng), startLon)
    assert.ok(await aligned())
    const startZoom = await page.evaluate(() => map.getZoom())
    await page.mouse.wheel(0, -180)
    await page.waitForFunction((z) => map.getZoom() > z, startZoom)
    await settled()
    assert.ok(await aligned())
    const dense = await change(() => page.evaluate(() => choose(-1, ['Dover', 'GB', 1.31, 51.13, 10, []])))
    assert.ok(dense.totalRecords > 100)
    let requests = 0
    page.on('request', (r) => {
      if (r.url().includes('/api/atlas?')) requests++
    })
    const chosen = await page.evaluate(() => {
      const range = by('radius')
      for (let value = 41; value <= 120; value++) {
        range.value = value
        range.dispatchEvent(new Event('input'))
      }
      range.dispatchEvent(new Event('change'))
      return range.value
    })
    await settled()
    assert.equal(await loc('#km').inputValue(), chosen)
    assert.equal(requests, 1)
    const badges = await loc('#marks button').allTextContents()
    assert.ok(badges.length > 1)
    assert.ok(
      await page.evaluate(() => {
        const badges = Array.from(document.querySelectorAll('#marks button'), (b) =>
          b.getBoundingClientRect(),
        )
        return badges.every((a, i) =>
          badges
            .slice(i + 1)
            .every((b) => a.left >= b.right || b.left >= a.right || a.top >= b.bottom || b.top >= a.bottom),
        )
      }),
    )
    const small = badges.findIndex((n) => Number(n.replaceAll(',', '')) < 50)
    assert.ok(small >= 0)
    await loc('#marks button').nth(small).click()
    const count = Number(badges[small].replaceAll(',', ''))
    await page.waitForFunction((n) => document.querySelectorAll('#content .item').length === n, count)
    assert.ok(requests <= 2)
    console.log(
      'PASS rapid location changes, real drag and wheel, ring alignment, 80 slider inputs and dense marker browsing',
    )
    await page.setViewportSize({ width: 390, height: 844 })
    await change(() => page.reload())
    await click('#content .item')
    await wait('#content a')
    await click('#return')
    await change(() => click('#more'))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    assert.deepEqual(errors, [])
    console.log('PASS mobile reports and radius, no page errors')

    await page.context().clearCookies()
    const legacy = []
    page.on('request', (r) => {
      if (r.url().endsWith('/api/join') || r.url().endsWith('/api/github')) legacy.push(r.url())
    })
    await page.goto(base + '/archive.html?ship=ryojun#search')
    await click('#start')
    await click('.archive-login button')
    await text(/Nothing was submitted/)
    await click('#start')
    await page.frameLocator('.archive-login iframe').getByText('Fixture sign in').click()
    await text(/You’re signed in/)
    assert.equal(await loc('#prompt').count(), 0)
    await click('#start')
    await loc('#prompt').waitFor({ state: 'attached' })
    assert.ok((await loc('#prompt').inputValue()).includes('Bearer els_a_'))
    await click('#panel a[href="#log"]')
    await wait('#panel [data-action="revoke"]')
    assert.equal(await loc('#gist').count(), 0)
    await click('#panel [data-action="revoke"]')
    await page.goto(base + '/contribute?ship=ryojun&mode=agent')
    await click('#contribution button')
    await loc('#prompt').waitFor({ state: 'attached' })
    assert.ok((await loc('#prompt').inputValue()).includes('Bearer els_a_'))
    assert.deepEqual(legacy, [])
    assert.deepEqual(errors, [])
    console.log('PASS archive sign-in cancellation, explicit retry, revocation and shared catalog session')
  } finally {
    server.kill()
    await browser?.close()
  }
}
test().catch((e) => {
  console.error(e.stack.replace(/els_a_\S+/g, '[redacted]'))
  process.exitCode = 1
})
