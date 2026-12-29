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
      const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' })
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
    await desktop.locator('.tools a[href="/donate"]').click()
    await desktop.waitForURL(origin + '/donate')
    await desktop.locator('#copy').click()
    await desktop.waitForFunction(() => window.copied)
    const prompt = await desktop.evaluate(() => window.copied)
    assert(prompt.includes(origin + '/donate.md'))
    assert(!/Bearer|claimCode/i.test(prompt))
    assert.equal(await desktop.locator('#prompt').innerText(), prompt)
    // The desktop shortcut only prefills a chat. Never launch the external app in tests.
    assert.equal(await desktop.locator('#open').getAttribute('href'), 'codex://threads/new?prompt=' + encodeURIComponent(prompt))
    await fits(desktop, 'Donation landing page')
    // Reading or copying a prompt never launches work for the donor.
    assert(!requests.includes(api + 'start'))
    const instructions = await (await fetch(origin + '/donate.md', { redirect: 'error' })).text()
    assert(instructions.includes('/api/donate/start') && instructions.includes('/api/donate/file'))
    const { key, task } = await post('start', {})
    const lead = { outcome: 'lead', url: 'https://archive.org/details/test', locator: 'Page 12', summary }
    const { receipt, claimCode } = await post('file', lead, key)
    assert.equal(new URL(receipt).origin, origin)
    assert.match(new URL(receipt).pathname, /^\/donate\/receipt\/[0-9a-f]{32}$/)
    assert(claimCode && claimCode !== key)
    const secrets = [key, claimCode, lead.summary, lead.url]
    const checkPrivate = (value) => {
      for (const secret of secrets) assert(!value.includes(secret), 'Private submission leaked')
    }
    const view = await desktop.goto(receipt + '?ref=email#test')
    assert.equal(view.status(), 200)
    checkPrivate(await view.text())
    assert((await desktop.locator('body').innerText()).includes(task.name))
    await fits(desktop, 'Receipt')
    await desktop.locator('#copy-link').click()
    await desktop.waitForFunction(() => window.copied)
    assert.equal(await desktop.evaluate(() => window.copied), receipt)
    console.log('PASS landing, copied prompt, anonymous assignment, filing and safe share URL')

    await desktop.locator('#claim > summary').click()
    await desktop.frameLocator('#login iframe').getByText('Fixture sign in').click()
    const code = desktop.locator('#claim-code')
    await code.fill(claimCode[0] === '0' ? '1'.repeat(32) : '0'.repeat(32))
    const submit = desktop.locator('#claim-form button[type=submit]')
    const [rejected] = await Promise.all([desktop.waitForResponse(api + 'claim'), submit.click()])
    assert.equal(rejected.status(), 403)
    await desktop.waitForFunction(() => document.querySelector('#claim-code').value === '')
    await code.fill(claimCode)
    const [response] = await Promise.all([desktop.waitForResponse(api + 'claim'), submit.click()])
    assert.equal(response.status(), 200)
    assert((await response.json()).claimed)
    await desktop.locator('#saved a[href="/donate#mine"]').click()
    await desktop.locator('#mine li a[href$="' + new URL(receipt).pathname + '"]').waitFor()
    assert(!requests.some((url) => url.includes(claimCode) || url.includes(key)))
    console.log('PASS local Google sign-in, claim, private receipt list')

    // A second reader sees only the public receipt even after account linking.
    const shared = await phone.goto(receipt)
    checkPrivate(await shared.text())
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
    assert.equal(await phone.evaluate(() => window.copied), prompt)
    await phone.evaluate(() => {
      window.noCopy = true
    })
    await phone.locator('#copy').click()
    assert.equal(await phone.evaluate(() => getSelection().toString()), prompt)
    await fits(phone, 'Mobile repeat donation')
    const retry = await post('start', {})
    const unresolved = await post('file', { outcome: 'unresolved', summary }, retry.key)
    assert.notEqual(unresolved.receipt, receipt)
    assert.equal(new URL(unresolved.receipt).origin, origin)
    const result = await phone.goto(unresolved.receipt)
    assert.equal(result.status(), 200)
    checkPrivate(await result.text())
    assert((await phone.locator('body').innerText()).includes(retry.task.name))
    await fits(phone, 'Unresolved receipt')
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
    const storyPrompt = await phone.locator('#prompt').innerText()
    assert(storyPrompt.includes('Use target story/gale/0.'))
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
