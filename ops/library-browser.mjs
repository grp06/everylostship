// A short-lived synthetic identity in the isolated staging DB. Never launch an agent.
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { target, sql, guard } from './target.mjs'
import { dir } from './cloud.mjs'
import { digest } from '../worker/index.js'
const { chromium } = createRequire(import.meta.url)('playwright-core')
await guard()
const origin = 'https://' + target.host
const id = randomBytes(16).toString('hex'),
  token = randomBytes(32).toString('hex')
const { ADMIN_EMAIL, ACCESS_EMAILS } = JSON.parse(readFileSync(dir + 'secrets.json'))
const db = (s, ...p) => sql('DB', s, p)
const browser = await chromium.launch({
  executablePath: process.env.TEST_BROWSER,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
})
const errors = []
const page = await browser.newPage({ viewport: { width: 1280, height: 940 }, reducedMotion: 'reduce' })
page.setDefaultTimeout(20000)
page.on('pageerror', (e) => errors.push(e.name))
page.on('response', (r) => {
  if (r.status() >= 400 && ![401].includes(r.status())) errors.push(r.status())
})
await page.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()))
try {
  const guest = await page.goto(origin + '/ops', { waitUntil: 'domcontentloaded' })
  assert.equal(guest.status(), 401)
  await page.getByText('PRIVATE PREVIEW', { exact: true }).waitFor()
  await db(
    'INSERT INTO people(id,secret,alias,created) VALUES(?,?,?,?)',
    id,
    await digest(id),
    'Library smoke',
    Date.now(),
  )
  await db('INSERT INTO google_accounts VALUES(?,?)', await digest('staging-check:' + id), id)
  await db('INSERT INTO web_sessions VALUES(?,?,?)', await digest(token), id, Date.now() + 600000)
  await db(
    "INSERT INTO ops_roles VALUES(?,'reader',?)",
    await digest(token),
    await digest(ADMIN_EMAIL + '|' + (ACCESS_EMAILS || '')),
  )
  await page.context().addCookies([
    {
      name: '__Host-els-session',
      value: token,
      url: origin,
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
  const anchor = 'gap-priscilla-2018-8323bfdf2f1e'
  const guestCheck = await fetch(origin + '/api/campaign/brief?key=' + anchor, { redirect: 'error' })
  assert.equal(guestCheck.status, 401)
  const visit = async (p) => {
    const r = await page.goto(origin + p)
    assert.equal(r.status(), 200, p)
  }
  await visit('/campaign')
  await page.waitForURL(origin + '/wrecks')
  await page.locator('a[href="/wrecks?view=histories"]').click()
  await page.locator('#search').fill('Malmi')
  await page.locator('#task').selectOption('voyage')
  const ship = '/wrecks/malmi-1979-10ff53a41266'
  await page.locator('#results a[href="' + ship + '?mission=voyage#research"]').click()
  await page.locator('#history').waitFor()
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), origin + ship)
  const mission = page.locator('form.ship-missions')
  assert.equal(await mission.getAttribute('action'), '/donate')
  assert.equal(await mission.locator('[name=target]').inputValue(), 'ship/' + ship.split('/').pop())
  assert.ok(await mission.locator('input[name="mission"][value="voyage"]').isChecked())
  await visit('/campaign/' + anchor)
  await page.getByRole('heading', { name: 'Priscilla', exact: true }).waitFor()
  const official = page.locator(
    'a[href="https://www.gov.uk/maib-reports/grounding-of-general-cargo-vessel-priscilla"]',
  )
  assert.ok(await official.count())
  const pane = page.locator('#drawer')
  const tap = (name, box = page) => box.getByRole('button', { name, exact: true }).first().click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => document.fonts.ready)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await tap('Set up a private search')
  await pane.getByText('Advanced settings').waitFor()
  await tap('Create private prompt', pane)
  await pane.getByRole('button', { name: 'Copy prompt' }).waitFor()
  const prompt = await pane.locator('textarea').inputValue()
  assert.ok(prompt.includes(origin))
  assert.ok(!prompt.includes('https://everylostship.com'))
  const grant = /Bearer ([a-z]{3}_a_[a-f0-9]{32})/.exec(prompt)?.[1]
  assert.ok(grant)
  // Do not file a fake historical report or contact any real researcher.
  // The staging session must be able to open and resume one private task.
  const get = async (status = 200) => {
    const response = await fetch(origin + '/api/next', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + grant },
      body: '{}',
      redirect: 'error',
      signal: AbortSignal.timeout(18000),
    })
    assert.equal(response.status, status)
    return response.json()
  }
  const issued = await get()
  assert.equal(issued.id, anchor)
  assert.equal(issued.anchor.vessel, 'Priscilla')
  assert.equal(issued.share, false)
  assert.equal(issued.file.path, '/api/campaign/file')
  assert(
    issued.leads.some(
      (x) => x.collection === 'maib' && x.url && x.url.startsWith('https://www.gov.uk/maib-reports/'),
    ),
  )
  const resumed = await get()
  assert.equal(resumed.id, issued.id)
  assert.deepEqual(resumed.file.required, issued.file.required)
  await tap('Close', pane)
  await page.waitForSelector('dialog:not([open])', { state: 'attached' })
  await page.waitForFunction(() => !document.querySelectorAll('#sheet textarea').length)
  await visit('/campaign#logbook')
  await tap('Stop access', pane)
  await pane.getByText(/No agent currently/).waitFor()
  await get(401)
  await page.setViewportSize({ width: 1280, height: 920 })
  await visit('/campaign?area=Ireland')
  await page.locator('.log-entry .publisher').first().waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS ship histories, catalog lead, issuer, session retry, logbook revocation, phone, Ireland')
} catch (e) {
  console.log(
    'Preview check failed',
    e.name,
    /timeout/i.test(e.message) ? 'timeout' : 'unexpected result',
    String(e.stack)
      .split('\n')
      .find((x) => x.includes('library-browser.mjs:'))
      ?.match(/mjs:(\d+)/)?.[1] || 'n/a',
  )
  process.exitCode = 1
} finally {
  await browser.close().catch(() => {
    process.exitCode = 1
  })
  // Remove only this synthetic browser session and its unfiled assignments.
  const footprint = await db(
    'SELECT count(*) n FROM campaign_reports WHERE task IN (SELECT t.id FROM coast_tasks t JOIN runs r on r.id=t.run WHERE r.person=?)',
    id,
  )
  assert.equal(footprint[0].n, 0)
  const cleanup = [
    'DELETE FROM campaign_assignments WHERE task IN (SELECT id FROM coast_tasks WHERE run IN (SELECT id FROM runs WHERE person=?))',
    'DELETE FROM coast_tasks WHERE run IN (SELECT id FROM runs WHERE person=?)',
    ...['campaign_scopes', 'preferences'].map(
      (t) => 'DELETE FROM ' + t + ' WHERE run IN (SELECT id FROM runs WHERE person=?)',
    ),
    ...['runs', 'web_sessions', 'google_accounts'].map((t) => 'DELETE FROM ' + t + ' WHERE person=?'),
    "DELETE FROM people WHERE id=? AND alias='Library smoke'",
  ]
  for (const q of cleanup) await db(q, id)
  assert.equal((await db('SELECT count(*) n FROM people WHERE id=?', id))[0].n, 0)
  console.log('Temporary reader and grants removed')
}
