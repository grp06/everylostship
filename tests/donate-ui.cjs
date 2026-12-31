// node tests/donate-ui.cjs. Uses a disposable local ledger, an isolated
// clipboard and a synthetic login. The agent API client has no browser cookies.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync } = require('node:fs')
const { chromium } = require('playwright-core')

const port = process.env.DONATE_TEST_PORT || '49129'
const origin = 'http://localhost:' + port
const api = origin + '/api/donate/'
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

async function post(path, body, key) {
  const response = await fetch(api + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(key ? { Authorization: 'Bearer ' + key } : {}),
    },
    body: JSON.stringify(body),
    redirect: 'error',
  })
  const data = await response.json()
  assert.equal(response.status, 201, path + ' ' + (data.error || response.status))
  return data
}

function instructionLink(prompt, path) {
  const url = new URL(prompt.trim().split(/\s+/).at(-1))
  assert.equal(url.origin, origin)
  assert.equal(url.pathname, '/research/' + path)
  assert.match(url.search, /^\?t=[a-f0-9]{32}$/)
  assert.equal(url.hash, '')
  return url
}

async function fits(page, step) {
  await page.evaluate(() => document.fonts.ready)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), step + ' overflow')
}

async function test() {
  const { generateKeyPair, exportJWK, SignJWT } = await import('jose')
  const summary = 'A sample clipping leaves the vessel identity open.'
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const aud = 'local.apps.googleusercontent.com'
  const server = spawn(process.execPath, ['--import', './tests/atlas-fixtures.js', 'tests/local.js'], {
    env: {
      PORT: port,
      ATLAS_TEST_PORT: port,
      RESEARCH_FILE: ':memory:',
      GOOGLE_CLIENT_ID: aud,
      TEST_PUBLIC: JSON.stringify({ ...(await exportJWK(publicKey)), kid: 'fixture', alg: 'RS256' }),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER || (existsSync(chrome) ? chrome : undefined),
    })
    const errors = []
    const events = []
    const requests = []
    async function visit(width, height, privateMode = false) {
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 600, isMobile: width < 600, serviceWorkers: 'block' })
      page.setDefaultTimeout(8000)
      page.on('pageerror', (err) => errors.push(err.message))
      await page.addInitScript((optOut) => {
        if (optOut) Object.defineProperty(navigator, 'doNotTrack', { value: '1' })
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            async writeText(value) {
              if (window.noCopy) throw new Error('Clipboard disabled')
              window.copied = value
            },
          },
        })
        Object.defineProperty(navigator, 'share', {
          value: async (value) => {
            if (window.noShare) throw new Error('Share unavailable')
            window.shared = value
          },
        })
      }, privateMode)
      await page.exposeFunction('testLogin', (nonce) =>
        new SignJWT({ sub: 'test-donor', aud, iss: 'https://accounts.google.com', nonce })
          .setIssuedAt()
          .setExpirationTime('4m')
          .setProtectedHeader({ alg: 'RS256', kid: 'fixture' })
          .sign(privateKey),
      )
      await page.context().route('**/*', (route) => {
        const req = route.request()
        const url = new URL(req.url())
        if (url.origin === origin) {
          requests.push(req.url())
          if (req.url() === api + 'event') {
            if (privateMode) errors.push('Ignored tracking opt-out')
            events.push(req.postDataJSON())
          }
          return route.continue()
        }
        if (req.url() === 'https://accounts.google.com/gsi/client') {
          return route.fulfill({
            contentType: 'text/javascript',
            body: `window.google={accounts:{id:{
              initialize(o){this.o=o},
              renderButton(p){
                const b=document.createElement('button')
                b.textContent='Fixture sign in'
                b.onclick=async()=>this.o.callback({credential:await window.testLogin(this.o.nonce)})
                p.append(b)
              }
            }}}`,
          })
        }
        errors.push('Unexpected browser request to ' + url.origin)
        return route.abort()
      })
      return page
    }

    const desktop = await visit(1360, 890)
    const phone = await visit(375, 812, true)
    await desktop.goto(origin + '/')
    await desktop.locator('footer .links a[href="/donate"]').click()
    await desktop.waitForURL(origin + '/donate')
    await desktop.locator('#copy').click()
    await desktop.waitForFunction(() => window.copied)
    const prompt = await desktop.evaluate(() => window.copied)
    const link = instructionLink(prompt, 'one')
    const ticket = link.searchParams.get('t')
    assert(!/Bearer|claimCode/i.test(prompt))
    assert.equal(await desktop.locator('#prompt').textContent(), prompt)
    // An agent may see an empty clipboard even after writeText appeared to succeed.
    await desktop.locator('#select-prompt').click()
    assert.equal(await desktop.evaluate(() => getSelection().toString()), prompt)
    await desktop.click('#back')
    assert(await desktop.locator('#open').isVisible())
    // The desktop shortcut only prefills a chat. Never launch the external app in tests.
    assert.equal(
      await desktop.locator('#open').getAttribute('href'),
      'codex://threads/new?prompt=' + encodeURIComponent(prompt),
    )
    await fits(desktop, 'Donation landing page')
    // Reading or copying a prompt never launches work for the donor.
    assert(!requests.includes(api + 'start'))
    const brief = await fetch(link, { redirect: 'error' })
    assert.equal(brief.status, 200)
    assert.match(brief.headers.get('content-type'), /charset=utf-8/i)
    const instructions = await brief.text()
    assert(instructions.includes(ticket))
    assert(instructions.includes('/api/donate/start') && instructions.includes('/api/donate/file'))
    const { key, task } = await post('start', { ticket })
    // A completion must not interrupt a donor currently looking through their receipts.
    await desktop.locator('#receipts').click()
    await desktop.locator('#mine[open]').waitFor()
    const lead = { outcome: 'lead', url: 'https://archive.org/details/test', locator: 'Page 12', summary }
    const { receipt, claimCode } = await post('file', lead, key)
    assert.equal(new URL(receipt).origin, origin)
    assert.match(new URL(receipt).pathname, /^\/donate\/receipt\/[0-9a-f]{32}$/)
    assert(claimCode && claimCode !== key)
    const id = new URL(receipt).pathname.split('/').pop()
    const saveKey = 'els-save:' + id
    const linkToResult = desktop.locator('#progress[data-state="filed"] a')
    await linkToResult.waitFor({ timeout: 16000 })
    assert(await desktop.locator('#mine').isVisible())
    assert(!requests.includes(api + 'result'))
    await desktop.getByRole('button', { name: 'Close receipts' }).click()
    await linkToResult.click()
    await desktop.waitForURL(receipt)
    await desktop.locator('#private-report').getByText(summary).waitFor()
    const secret = await desktop.evaluate((name) => sessionStorage.getItem(name), saveKey)
    assert.match(secret, /^[a-f0-9]{64}$/)
    assert(!prompt.includes(secret))
    const secrets = [key, claimCode, lead.summary, lead.url, ticket, secret]
    const checkPrivate = (value) => {
      for (const secret of secrets) assert(!value.includes(secret), 'Private submission leaked')
    }
    // Returning to the same receipt still allows a manual reveal, never a second automatic one.
    const reportViews = () => requests.filter(url => url === api + 'result').length
    assert.equal(reportViews(), 1)
    const view = await desktop.goto(receipt + '?ref=email#test')
    assert.equal(view.status(), 200)
    checkPrivate(await view.text())
    assert((await desktop.locator('body').innerText()).includes(task.name))
    await desktop.locator('#thanks').waitFor()
    assert.match(await desktop.locator('#thanks').innerText(), /You helped investigate/i)
    const reveal = desktop.locator('#show-report')
    await reveal.waitFor()
    assert.equal(await reveal.getAttribute('aria-expanded'), 'false')
    assert.equal(reportViews(), 1)
    checkPrivate(await desktop.locator('body').innerText())
    await fits(desktop, 'Receipt')
    await desktop.locator('#copy-link').click()
    await desktop.waitForFunction(() => window.copied)
    assert.equal(await desktop.evaluate(() => window.copied), receipt)
    console.log('PASS landing, copied prompt, anonymous assignment, filing and safe share URL')

    await desktop.locator('#claim > summary').click()
    await desktop.frameLocator('#login iframe').getByText('Fixture sign in').click()
    const save = desktop.locator('#claim-form button[type=submit]')
    await save.waitFor()
    assert(await desktop.locator('#claim-code').isHidden())
    assert(await desktop.locator('#use-code').isVisible())
    assert(!requests.includes(api + 'claim'), 'Sign-in alone must not save a receipt')
    const keep = desktop.locator('#keep-report')
    assert(!await keep.isChecked())
    await keep.check()
    await reveal.click()
    await desktop.locator('#private-report').getByText(summary).waitFor()
    const [response] = await Promise.all([desktop.waitForResponse(api + 'claim'), save.click()])
    assert.equal(response.status(), 200)
    assert.deepEqual(response.request().postDataJSON(), { id, secret, keepReport: true })
    assert.deepEqual(await response.json(), { claimed: true, keepReport: true })
    await desktop.locator('#saved').waitFor()
    assert(await reveal.isHidden())
    checkPrivate(await desktop.content())
    assert.equal(await desktop.evaluate((name) => sessionStorage.getItem(name), saveKey), null)
    await desktop.locator('#saved a[href="/donate#mine"]').click()
    const entry = desktop.locator('#mine li').filter({ has: desktop.locator('a[href$="' + new URL(receipt).pathname + '"]') })
    await entry.waitFor()
    assert(!requests.includes(api + 'saved'), 'Opening My receipts must not fetch private reports')
    checkPrivate(await desktop.content())
    const viewReport = entry.locator('.view-report')
    await viewReport.click()
    await entry.locator('.saved-report').getByText(summary).waitFor()
    await viewReport.click()
    checkPrivate(await desktop.content())
    await viewReport.click()
    await entry.locator('.saved-report').getByText(summary).waitFor()
    await entry.locator('.forget summary').click()
    const [removed] = await Promise.all([desktop.waitForResponse(api + 'forget'), entry.locator('.forget button').click()])
    assert.equal(removed.status(), 200)
    await entry.getByText(/Private report removed/).waitFor()
    checkPrivate(await desktop.content())
    await desktop.reload()
    await entry.waitFor()
    assert.equal(await viewReport.count(), 0)
    checkPrivate(JSON.stringify(requests))
    console.log('PASS local Google sign-in, optional report save, private viewing and removal')

    // A second reader sees only the public receipt even after account linking.
    const shared = await phone.goto(receipt)
    checkPrivate(await shared.text())
    assert(await phone.locator('#thanks').isHidden())
    await fits(phone, 'Mobile receipt')
    await phone.locator('#share').click()
    const payload = await phone.evaluate(() => window.shared)
    assert.equal(payload.url, receipt)
    checkPrivate(JSON.stringify(payload))
    await phone.evaluate(() => {
      window.noCopy = true
    })
    await phone.locator('#copy-link').click()
    await phone.locator('#manual-link').waitFor()
    assert.equal(await phone.locator('#manual-link').inputValue(), receipt)
    await phone.locator('#claim > summary').click()
    await phone.frameLocator('#login iframe').getByText('Fixture sign in').waitFor()
    await phone.getByRole('link', { name: /Donate again/i }).click()
    await phone.locator('#copy').click()
    await phone.waitForFunction(() => window.copied)
    const secondPrompt = await phone.evaluate(() => window.copied)
    const otherTicket = instructionLink(secondPrompt, 'one').searchParams.get('t')
    assert.notEqual(otherTicket, ticket)
    await phone.evaluate(() => {
      window.noCopy = true
    })
    await phone.locator('#copy').click()
    assert.equal(await phone.evaluate(() => getSelection().toString()), secondPrompt)
    await phone.click('#back')
    await fits(phone, 'Mobile repeat donation')
    // Leave the landing page before this filing, with no matching save credential.
    await phone.goto('about:blank')
    const retry = await post('start', { ticket: otherTicket })
    const unresolved = await post('file', { outcome: 'unresolved', summary }, retry.key)
    assert.notEqual(unresolved.receipt, receipt)
    assert.equal(new URL(unresolved.receipt).origin, origin)
    const result = await phone.goto(unresolved.receipt)
    assert.equal(result.status(), 200)
    checkPrivate(await result.text())
    assert((await phone.locator('body').innerText()).includes(retry.task.name))
    await fits(phone, 'Unresolved receipt')
    // Without the original tab, the private code still works after sign-in.
    await phone.locator('#claim > summary').click()
    await phone.frameLocator('#login iframe').getByText('Fixture sign in').click()
    const code = phone.locator('#claim-code')
    await code.waitFor()
    // A stale tab token must fail closed and offer the same manual fallback.
    const otherKey = 'els-save:' + new URL(unresolved.receipt).pathname.split('/').pop()
    await phone.evaluate((name) => sessionStorage.setItem(name, '0'.repeat(64)), otherKey)
    await phone.reload()
    await phone.locator('#claim > summary').click()
    const submit = phone.locator('#claim-form button[type=submit]')
    await submit.waitFor()
    assert(await code.isHidden())
    const [stale] = await Promise.all([phone.waitForResponse(api + 'claim'), submit.click()])
    assert.equal(stale.status(), 403)
    const wrongCode = unresolved.claimCode[0] === '0' ? '1'.repeat(32) : '0'.repeat(32)
    await code.fill(wrongCode)
    const [rejected] = await Promise.all([phone.waitForResponse(api + 'claim'), submit.click()])
    assert.equal(rejected.status(), 403)
    await phone.waitForFunction(() => document.querySelector('#claim-code').value === '')
    assert(!await phone.locator('#keep-report').isChecked())
    await code.fill(unresolved.claimCode)
    const [manual] = await Promise.all([phone.waitForResponse(api + 'claim'), submit.click()])
    assert.equal(manual.status(), 200)
    assert(!Object.hasOwn(manual.request().postDataJSON(), 'keepReport'))
    assert.deepEqual(await manual.json(), { claimed: true })
    await phone.locator('#saved').waitFor()
    assert(!requests.some((url) => url.includes(unresolved.claimCode) || url.includes(retry.key)))
    console.log('PASS mobile manual claim fallback, rejected and valid private code')
    // A failed preview should never offer unrelated work. Retry in place.
    const story = origin + '/donate?target=story/gale/0'
    await phone.route(api + 'preview?*', (route) => route.abort(), { times: 1 })
    await phone.goto(story + '&ref=private-query-123#secret-fragment-456')
    await phone.locator('#unavailable').waitFor()
    assert(await phone.locator('#copy').isHidden())
    await phone.locator('#retry').click()
    await phone.locator('#copy').waitFor()
    assert(await phone.locator('#extended').isHidden())
    assert(await phone.locator('#open').isHidden())
    const storyPrompt = await phone.locator('#prompt').textContent()
    instructionLink(storyPrompt, 'story/gale/0')
    assert(!/private-query-123|secret-fragment-456/.test(storyPrompt))
    await phone.locator('#handoff').click()
    assert.equal((await phone.evaluate(() => window.shared)).url, story)
    await phone.evaluate(() => {
      window.noShare = true
      window.noCopy = true
    })
    await phone.locator('#handoff').click()
    await phone.locator('#manual-link').waitFor()
    assert.equal(await phone.locator('#manual-link').inputValue(), story)
    await fits(phone, 'Manual handoff')
    await desktop.goto(story + '&ref=private-query-123#secret-fragment-456')
    await desktop.evaluate(() => { window.noShare = true })
    await desktop.locator('#handoff').click()
    await desktop.waitForFunction(() => window.copied)
    assert.equal(await desktop.evaluate(() => window.copied), story)
    assert(!requests.includes(api + 'start'))
    console.log('PASS failed preview retry, safe native sharing and copy fallbacks')

    const grant = await post('start', { target: 'impact/saint-mirren-1917-c21655170585', share: true })
    const matched = await post('file', {
      outcome: 'lead', url: grant.task.source, locator: 'Entry for May', summary,
      reading: { method: 'gunfire', day: '1917-05-26' }, share: true,
    }, grant.key)
    const feed = async () => (await (await fetch(origin + '/api/open')).json()).claims
    await desktop.goto(matched.receipt)
    await desktop.locator('#claim > summary').click()
    await desktop.locator('#claim-code').fill(matched.claimCode)
    await desktop.locator('#claim-form button[type=submit]').click()
    const choice = desktop.locator('#open-choice')
    const allow = choice.locator('input[type=checkbox]')
    await allow.waitFor()
    assert(!(await allow.isChecked()))
    await choice.locator('button').click()
    assert.deepEqual(await feed(), [])
    await allow.check()
    await choice.locator('button').click()
    await choice.getByText('Release saved.').waitFor()
    assert.equal((await feed())[0].status, 'checked')
    await desktop.reload()
    if (!(await desktop.locator('#claim').evaluate(e => e.open))) await desktop.locator('#claim > summary').click()
    await choice.getByText('Stop future exports').click()
    await choice.getByText('Removed from the live feed.').waitFor()
    assert.deepEqual(await feed(), [])
    console.log('PASS separate permanent-release decision and stopping future exports after reload')

    const packed = existsSync('edition.sqlite')
    const vessel = packed ? 'monitor-1862-e368a0c3b10a' : 'edmund-fitzgerald-1975'
    const assignment = await post('start', { target: 'ship/' + vessel })
    const dated = await post('file', {
      outcome: 'lead', locator: 'Page one', summary,
      url: 'https://www.nps.gov/articles/' + (packed ? 'monitor' : 'edmund-fitzgerald') + '.htm',
    }, assignment.key)
    const dates = async () => (await (await fetch(origin + '/api/open/dates')).json()).dates
    await desktop.goto(dated.receipt)
    await desktop.locator('#claim > summary').click()
    await desktop.locator('#claim-code').fill(dated.claimCode)
    await desktop.locator('#keep-report').check()
    await desktop.locator('#claim-form button[type=submit]').click()
    await desktop.locator('#saved a[href="/donate#mine"]').click()
    const datedEntry = desktop.locator('#mine li').filter({
      has: desktop.locator('a[href$="' + new URL(dated.receipt).pathname + '"]'),
    })
    await datedEntry.locator('.view-report').click()
    await datedEntry.getByText('Check and publish if matched').click()
    const dedicate = datedEntry.getByText('Release date to the open archive')
    await dedicate.waitFor()
    await desktop.setViewportSize({ width: 375, height: 812 })
    await fits(desktop, 'Date consent')
    await dedicate.click()
    assert.deepEqual(await dates(), [])
    await datedEntry.locator('.saved-report input[type=checkbox]').check()
    await dedicate.click()
    await datedEntry.getByText('Release saved.').waitFor()
    assert.deepEqual((await dates()).map(row => row.slug), [vessel])
    await phone.goto(origin + '/donate?target=verify/next')
    await phone.locator('#copy').click()
    instructionLink(await phone.evaluate(() => window.copied), 'verify/next')
    await fits(phone, 'Independent check')
    await datedEntry.getByText('Stop future exports').click()
    await datedEntry.getByText('Future exports stopped.').waitFor()
    assert.deepEqual(await dates(), [])
    await datedEntry.getByText('Withdraw date', { exact: true }).click()
    await datedEntry.getByText('Date withdrawn.').waitFor()
    console.log('PASS blind mobile handoff and distinct site display, release, opt-out and withdrawal')

    // Browsers that block tab storage still get the selected question, without tracking.
    await phone.addInitScript(() => Object.defineProperty(window, 'sessionStorage', {
      get() { throw new DOMException('Storage disabled', 'SecurityError') },
    }))
    await phone.goto(story)
    await phone.locator('#copy').click()
    await phone.locator('#progress').waitFor()
    assert((await phone.evaluate(() => window.copied)).endsWith(origin + '/research/story/gale/0'))
    assert.match(await phone.locator('#progress').innerText(), /receipt/i)
    for (const event of events) assert.deepEqual(Object.keys(event), ['event'])
    for (const type of ['landing', 'copy', 'receipt', 'share', 'handoff'])
      assert(
        events.some((e) => e.event === type),
        type,
      )
    assert.deepEqual(errors, [])
    console.log('PASS mobile repeat donation, unresolved receipt, event minimization and opt-out')
  } finally {
    await browser?.close()
    server.kill()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
