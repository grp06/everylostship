// Use ATLAS_TEST_PORT for an isolated loopback fixture.
// These accounts, sources and temporary grants never leave the test process.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const port = process.env.ATLAS_TEST_PORT || '48473'
const base = 'http://localhost:' + port
const aud = 'local.apps.googleusercontent.com'
const errors = []
async function visit(browser, sign, phone = false) {
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1410, height: 961 },
    hasTouch: phone,
    reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(14500)
  let writes = 0,
    accept = true
  const dialogs = []
  page.on('dialog', (d) => {
    dialogs.push(d.message())
    return accept ? d.accept() : d.dismiss()
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.pathname === '/api/coast/start' || url.pathname === '/api/coast/explore') writes++
    if (/els_[pa]_/.test(url.href + ' ' + (req.postData() || ''))) errors.push('Secret in URL or body')
  })
  await page.exposeFunction('testLogin', sign)
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text) => {
          if (window.blockCopy) throw Error('No clipboard')
          window.copyLength = text.length
        },
      },
    }),
  )
  // Test the real nonce, signature and cookie path. Replace only the identity provider and loopback port.
  await page.route('**/*', async (r) => {
    const url = new URL(r.request().url())
    if (url.href === 'https://accounts.google.com/gsi/client')
      return r.fulfill({
        contentType: 'application/javascript',
        body: `window.google={accounts:{id:{
    initialize(o){this.o=o},
    renderButton(root){const b=document.createElement('button');b.textContent='Sign in with Google';b.style.width='100%';b.onclick=async()=>this.o.callback({credential:await window.testLogin(this.o.nonce)});root.append(b)}
  }}}`,
      })
    if (url.origin !== base) {
      errors.push('External request ' + url.hostname)
      return r.abort()
    }
    if (url.pathname === '/atlas/research.js') {
      const response = await r.fetch()
      return r.fulfill({ response, body: (await response.text()).replaceAll('http://localhost:4173', base) })
    }
    return r.continue()
  })
  const pick = (s) => page.locator(s).first()
  const click = (s) => (phone ? pick(s).tap() : pick(s).click())
  const button = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const shows = (s, text) => page.locator(s).filter({ hasText: text }).first().waitFor()
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    const overflow = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          '#launch[open],.journal[open],.j-scroll,.j-foot,#panel,.j-rail,#lookup[open]',
        ),
      ]
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.id || e.className || e.tagName),
    )
    assert.deepEqual(overflow, [], name + ' horizontal overflow')
    if (!process.env.SHOTS) return
    fs.mkdirSync(process.env.SHOTS, { recursive: true })
    assert.equal(await page.locator('#setup textarea:visible').count(), 0, 'do not capture a private prompt')
    await page.screenshot({ path: process.env.SHOTS + '/' + name + '.jpg', quality: 90 })
  }
  const signin = () =>
    page.frameLocator('#setup iframe').getByRole('button', { name: 'Sign in with Google' }).click()
  async function open() {
    await page.goto(base)
    await shot(phone ? 'Mobile-home' : 'Home')
    if (await pick('#toggle').isVisible()) await click('#toggle')
    await click('#lookup')
    assert(await page.evaluate(() => document.activeElement.id === 'term'))
    if (!phone) await page.route('**/api/atlas/places?*', (r) => r.abort(), { times: 1 })
    await pick('#term').fill('Cocoa Beach')
    if (!phone) await button('Try again')
    await shows('#results a', 'Cocoa Beach')
    await shot(phone ? 'Mobile-places' : 'Places')
    await click('#results a')
    await shows('#heading', 'Cocoa Beach')
    await pick('#foot .primary').waitFor()
    await pick('#splash').waitFor({ state: 'detached', timeout: 30000 })
    assert.equal(await pick('#town').innerText(), 'Cocoa Beach')
    assert.equal(await pick('#km').inputValue(), '25')
    assert.equal(writes, 0)
  }
  async function agent() {
    const prompt = await pick('#setup textarea').inputValue()
    const key = prompt.match(/Temporary key: (els_a_[a-f0-9]{32})/)?.[1]
    assert.ok(
      key &&
        prompt.includes('Never forward it') &&
        prompt.includes(base + '/coast.txt') &&
        prompt.includes('Do not incur extra charges.'),
    )
    assert(
      !(
        await page.evaluate(() =>
          JSON.stringify([localStorage, sessionStorage, location.href, document.cookie]),
        )
      ).includes(key),
    )
    return async (path, body = {}, status = 200) => {
      const res = await fetch(base + '/api/' + path, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const result = await res.json()
      assert.equal(res.status, status, path + ' ' + (result.error || ''))
      return result
    }
  }
  return {
    page,
    pick,
    click,
    button,
    shows,
    signin,
    shot,
    open,
    agent,
    dialogs,
    writes: () => writes,
    confirm: (ok) => {
      accept = ok
    },
  }
}
async function desktop(v, initial) {
  const { page, pick, click, button, signin, shows, shot } = v
  await v.open()
  await shot('Map')
  await click('#questions')
  await page.getByRole('button', { name: /barge reported/ }).click()
  await page.route('**/api/auth/challenge', (r) => r.abort(), { times: 1 })
  await click('#foot .extended')
  await page.frameLocator('#setup iframe').getByText('Retry sign-in').click()
  await page.frameLocator('#setup iframe').getByText('Sign in with Google').waitFor()
  await shot('Sign-in')
  await signin()
  await buttonReady(page)
  assert.equal(v.writes(), 0)
  await shot('Setup')
  // An expired login at the final click must require a fresh confirmation.
  await page.context().clearCookies()
  await button('Create private prompt')
  await shows('#setup', 'Session ended')
  await signin()
  await buttonReady(page)
  assert.equal(v.writes(), 1)
  await button('Create private prompt')
  await shows('.journal-watch', 'Waiting for agent')
  await shot('Ready')
  await page.evaluate(() => (window.blockCopy = true))
  await button('Copy prompt')
  await shows('#setup h2', 'Copy the selected text')
  assert(
    await page.evaluate(() => {
      const box = document.querySelector('#setup textarea')
      return box.selectionEnd - box.selectionStart === box.value.length
    }),
  )
  await page.evaluate(() => (window.blockCopy = false))
  await button('Try copying again')
  await shows('#setup', 'Prompt copied')
  assert.equal(
    await page.evaluate(() => window.copyLength),
    (await pick('#setup textarea').inputValue()).length,
  )
  assert.equal(v.writes(), 2)
  await shows('.journal-watch', 'Waiting for agent')
  await shot('Copied')
  const send = await v.agent()
  const { assignment, scope } = await send('next')
  assert.equal(scope.radiusKm, 25)
  await shows('.journal-watch', 'Assignment accepted')
  assert(!(await pick('#setup textarea').count()))
  await shot('Connected')
  const note = { assignment, ...initial }
  const first = await send('notes', note)
  assert.equal(first.posted, false)
  assert.equal((await send('notes', note)).id, first.id)
  await shows('.journal-watch', 'Ready to review')
  await shot('Submitted')
  await send('report', first.reportBody)
  await shows('.journal-watch', 'Awaiting next assignment')
  await button('Open my logbook')
  await shows('.j-card', 'Winter Finch')
  assert.equal(await page.locator('.j-card').count(), 1)
  assert(
    await pick('.j-actions button').evaluate(
      (b) => b.getBoundingClientRect().bottom < document.querySelector('.j-foot').getBoundingClientRect().top,
    ),
  )
  await shot('Review')
  await click('.j-preview summary')
  await shows('.j-preview', 'Your private notes')
  v.confirm(false)
  await button('Share finding')
  assert.equal(await page.locator('.j-card .public').count(), 0)
  v.confirm(true)
  let shares = 0
  await page.route('**/api/coast/share', async (r) => {
    shares++
    const res = await r.fetch()
    assert(res.ok())
    await r.abort()
  })
  await button('Share finding')
  await shows('.j-error', 'couldn’t confirm')
  await button('Retry')
  await shows('.j-shared', 'Shared as')
  assert.equal(shares, 1)
  assert(v.dialogs.at(-1).includes(await pick('.j-alias').innerText()))
  await shot('Shared')
  const href = await pick('.j-public').getAttribute('href')
  const publicBody = await (await fetch(base + href)).text()
  assert(!publicBody.includes(initial.reasoning) && !publicBody.includes(initial.excerpt))
  console.log(
    'PASS place to signed account, clipboard recovery, connection, report, replay, review, consent and publication',
  )
  return first.id
}
const buttonReady = (page) =>
  page.getByRole('button', { name: 'Create private prompt', exact: true }).waitFor()
async function mobile(v, first, { initial, recovery, link }) {
  const { page, pick, click, button, signin, shows, shot } = v
  await v.open()
  await click('#more')
  await pick('#foot .primary').waitFor()
  assert.equal(await pick('#km').inputValue(), '30')
  await shot('Mobile-map')
  await click('#foot .extended')
  await page.getByRole('button', { name: '30 minutes', exact: true }).click()
  await signin()
  await buttonReady(page)
  assert.equal(await page.locator('#setup select').first().inputValue(), '30')
  assert.equal(await pick('#setup input').isChecked(), false)
  assert.equal(v.writes(), 0)
  await shot('Mobile-setup')
  await button('Create private prompt')
  await button('Copy prompt')
  await shows('#setup', 'Prompt copied')
  await shot('Mobile-copied')
  const firstGrant = await v.agent()
  await button('Open my logbook')
  await shows('.j-status', 'Waiting for agent')
  await shot('Mobile-waiting')
  await button('View prompt')
  await shows('#setup', 'Prompt copied')
  await button('Open my logbook')
  await shows('.j-status', 'Waiting for agent')
  await page.reload()
  await click('#log')
  await click('.j-trip')
  await shows('.j-progress', 'lost the prompt')
  assert.equal(await page.getByText('View prompt', { exact: true }).count(), 0)
  await button('Stop access')
  await shows('.j-status', 'Stopped')
  await firstGrant('next', {}, 401)
  await shot('Mobile-stopped')
  await button('Continue research')
  await shows('#setup h2', '30 km')
  assert.equal(await page.locator('#setup select').first().inputValue(), '30')
  await click('#dismiss')
  assert.equal(v.writes(), 1)
  await click('#questions')
  await page.getByRole('button', { name: /barge reported/ }).click()
  await click('#foot .extended')
  await button('Create private prompt')
  const send = await v.agent()
  const { assignment } = await send('next')
  await button('Open my logbook')
  await shows('.j-status', 'Assignment accepted')
  await shot('Mobile-connected')
  const duplicate = await send('notes', { assignment, ...initial })
  const found = await send('notes', { assignment, ...recovery })
  const comparison = await send('notes', { assignment, ...link(first, found.id) })
  await send('report', found.reportBody)
  await shows('.j-progress', 'Your agent can request another.')
  const card = (id) => page.locator('[data-note="' + id + '"]')
  await card(found.id).evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await shot('Mobile-source')
  await card(duplicate.id).getByText('Share finding').click()
  await shows('.j-card', 'matching record')
  await card(found.id).getByText('Share finding').click()
  await card(found.id).getByText('Withdraw').waitFor()
  await card(comparison.id).getByText('Share finding').click()
  await card(comparison.id).getByText('Withdraw').waitFor()
  await click('.j-back')
  await shot('Mobile-history')
  await click('.j-trip')
  await button('Shared')
  await shot('Mobile-review')
  await page.setViewportSize({ width: 320, height: 640 })
  await shot('Narrow')
  console.log('PASS mobile duration and radius, lost key, revocation, duplicate and linked source')
}
async function recovery(v) {
  const { page, shows, shot, button, click } = v
  await button('Refresh')
  await page.getByRole('button', { name: /follow-up on your research/ }).click()
  await shows('.j-card', 'recovery')
  await shot('Follow-ups')
  await button('Your findings')
  await button('Stop access')
  await shows('.j-status', 'Stopped')
  await button('Follow this lead')
  await shows('#setup', 'Next step')
  // A committed grant with a lost HTTP response must never be retried as a read.
  await page.route(
    '**/api/coast/start',
    async (r) => {
      const result = await r.fetch()
      assert.equal(result.status(), 201)
      await r.abort()
    },
    { times: 1 },
  )
  await button('Create private prompt')
  await shows('#setup .error', 'couldn’t confirm')
  await shot('Interrupted')
  assert.equal(v.writes(), 3)
  await button('Check my logbook')
  await shows('.j-status', 'Waiting for agent')
  await button('Refresh')
  assert.equal(v.writes(), 3)
  await button('Stop access')
  await shows('.j-status', 'Stopped')
  await button('Continue research')
  await button('Create private prompt')
  const send = await v.agent()
  // Replay the server's expiry state without changing the database or waiting 15 minutes.
  await page.route(
    '**/api/logbook',
    async (r) => {
      const res = await r.fetch()
      const data = await res.json()
      data.trip.status = 'expired'
      data.trip.access = 'expired'
      return r.fulfill({ response: res, json: data })
    },
    { times: 1 },
  )
  await shows('#setup h2', 'Access expired')
  assert.equal(await page.locator('#setup textarea').count(), 0)
  await shot('Expired')
  await button('Open my logbook')
  await shows('.j-status', 'Waiting for agent')
  await button('Stop access')
  await shows('.j-status', 'Stopped')
  await send('next', {}, 401)
  await page.context().clearCookies()
  await button('Refresh')
  await shows('#setup', 'Session ended')
  assert.equal(await page.locator('.j-card').count(), 0)
  await v.signin()
  await shows('.j-status', 'Stopped')
  await button('Continue research')
  await button('Create private prompt')
  await shows('.journal-watch', 'Waiting for agent')
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  assert.equal(await page.locator('#setup textarea').count(), 0)
  await click('#log')
  await shows('.j-status', 'Waiting for agent')
  assert.equal(await page.getByText('View prompt', { exact: true }).count(), 0)
  await button('Stop access')
  await shows('.j-status', 'Stopped')
  console.log('PASS second researcher, interrupted write, expired prompt, account reauthentication')
}
async function openWater(v) {
  const { page, pick, button, click, shows, shot } = v
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(base)
  await shot('Small-home')
  await click('#toggle')
  await click('#lookup')
  await pick('#term').fill('Cocoa Beach')
  await shows('#results a', 'Cocoa Beach')
  await shot('Small-search')
  await page.keyboard.press('Escape')
  assert(await page.evaluate(() => document.activeElement.id === 'term'))
  // An empty circle in the Pacific needs no existing research question.
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.goto(base + '/atlas.html?lat=-19.34&lon=-134.26&radiusKm=25')
  await pick('#splash').waitFor({ state: 'detached', timeout: 30000 })
  await shows('#content', 'No mapped reports here')
  await shows('#heading', 'South Pacific Ocean')
  await shot('Empty-water')
  await click('#foot .extended')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.frameLocator('#setup iframe').getByText('Sign in with Google').waitFor()
  await shot('Small-sign-in')
  await v.signin()
  await buttonReady(page)
  await shot('Small-setup')
  await button('Create private prompt')
  await button('Copy prompt')
  await shows('#setup', 'Prompt copied')
  await shot('Small-copied')
  assert(await pick('.stop-key').evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight))
  const send = await v.agent()
  // While the status endpoint is offline, even a copied prompt is not proof of work.
  await page.route('**/api/logbook', (r) => r.abort(), { times: 1 })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await shows('.journal-watch', 'Unable to check progress')
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await shows('.journal-watch', 'Waiting for agent')
  const { assignment, scope } = await send('next')
  assert.deepEqual(scope, { lat: -19.34, lon: -134.26, radiusKm: 25 })
  await send('coast/file', {
    assignment,
    kind: 'attempt',
    outcome: 'covered',
    gap: 'independent',
    reasoning: 'The index for the selected date range returned no matching record.',
    retry: 'pacific-search',
  })
  await button('Open my logbook')
  await shows('.j-progress', 'Your agent can request another.')
  await shows('.j-card', 'A missing record doesn’t rule out a wreck.')
  assert.equal(v.writes(), 1)
  await page.setViewportSize({ width: 768, height: 1024 })
  await click('.j-preview summary')
  await shows('.j-preview', 'anonymously')
  await page.mouse.move(5, 5)
  await shot('Coverage')
  await button('Share finding')
  await shows('.j-shared', 'Shared anonymously')
  await button('Withdraw')
  await shows('.j-state', 'Private')
  await button('Stop access')
  await shows('.j-status', 'Stopped')
  console.log(
    'PASS keyboard entry, small screen, tablet, blank circle, disconnected status, anonymous no-result search and withdrawal',
  )
}
async function run() {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose')
  const { publicKey, privateKey } = await generateKeyPair('RS256')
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
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    })
    const sign = (sub) => (nonce) =>
      new SignJWT({ sub, aud, iss: 'https://accounts.google.com', nonce })
        .setIssuedAt()
        .setExpirationTime('4m')
        .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
        .sign(privateKey)
    const sources = await import('./coast-flow.js')
    const a = await visit(browser, sign('first-reader'))
    const first = await desktop(a, sources.initial)
    const b = await visit(browser, sign('second-reader'), true)
    await mobile(b, first, sources)
    await recovery(a)
    await a.page.close()
    await b.page.close()
    await openWater(await visit(browser, sign('pacific-reader'), true))
    assert.deepEqual(errors, [])
  } finally {
    server.kill()
    await browser?.close()
  }
}
run().catch((e) => {
  console.error(e.stack.replace(/els_[ap]_\S+/g, '[redacted]'))
  process.exitCode = 1
})
