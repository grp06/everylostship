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
  if (r.status() >= 400 && ![401].includes(r.status())) errors.push([r.status(), new URL(r.url()).pathname])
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
    'Staging check',
    Date.now(),
  )
  await db('INSERT INTO google_accounts VALUES(?,?)', await digest('staging-check:' + id), id)
  await db('INSERT INTO web_sessions VALUES(?,?,?)', await digest(token), id, Date.now() + 600000)
  await db(
    "INSERT INTO ops_roles VALUES(?,'operator',?)",
    await digest(token),
    await digest(ADMIN_EMAIL + '|' + (ACCESS_EMAILS || '')),
  )
  await page
    .context()
    .addCookies([
      {
        name: '__Host-els-session',
        value: token,
        url: origin,
        secure: true,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ])
  const home = await page.goto(origin)
  assert.equal(home.status(), 200)
  await page.locator('nav a[href="/investigations/"]').click()
  const entries = page.locator('#collection a.entry')
  await entries.first().waitFor()
  assert.ok((await entries.count()) >= 30)
  await page.locator('a.entry[href="/investigations/titanic"]').click()
  await page.locator('#answer').waitFor()
  await page.goto(origin)
  await page.locator('#term').fill('Cocoa Beach')
  await page.locator('#results a[href^="/atlas.html?"]').first().click()
  const guestLink = page.locator('#foot a.primary')
  await guestLink.waitFor()
  const preview = new URL(await guestLink.getAttribute('href'), origin)
  assert.equal(preview.pathname, '/donate')
  assert.equal(preview.searchParams.get('target'), 'place/gn-4151441')
  assert.equal(await page.innerText('#heading'), 'Cocoa Beach')
  assert.equal(await page.inputValue('#km'), '25')
  console.log('PASS private gate, illustrated investigations, signed-in place search')
  await page.locator('#splash').waitFor({ state: 'detached', timeout: 45000 })
  await page.locator('#marks button').first().waitFor()
  await page.screenshot({ path: dir + 'atlas.jpg', quality: 84 })
  const change = page.waitForResponse((r) => r.url().includes('/api/atlas?'))
  await page.locator('#less').click()
  assert.equal((await (await change).json()).scope.radiusKm, 20)
  console.log('PASS streamed assets and radius')
  await page.locator('#questions').click()
  await page.locator('#foot .extended').click()
  await page.getByRole('button', { name: '30 minutes', exact: true }).click()
  await page.getByRole('button', { name: 'Create private prompt' }).click()
  const prompt = await page.locator('#setup textarea').inputValue()
  assert(prompt.includes(origin + '/coast.txt') && !prompt.includes('https://everylostship.com'))
  assert.match(prompt, /at most 30 minutes/)
  const grant = prompt.match(/els_a_[0-9a-f]{32}/)?.[0]
  assert(grant)
  console.log('PASS rendered map, radius, private scoped prompt')
  await page.goto(origin + '/ops')
  await page.locator('#board').waitFor()
  for (const [width, height] of [
    [1280, 940],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.evaluate(() => document.fonts.ready)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.screenshot({ path: dir + 'watch-' + width + '.jpg', quality: 88 })
  }
  await page.locator('#find').fill('Staging check')
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/ops?find=Staging') && r.ok()),
    page.getByRole('button', { name: 'Filter', exact: true }).click(),
  ])
  await page.locator('#runs').evaluate((node) => (node.parentNode.open = true))
  const grantRow = page.locator('#runs .row').filter({ hasText: 'Staging check' })
  await grantRow.getByRole('button', { name: 'Revoke' }).click()
  await page.locator('#reason').selectOption('test')
  await page.locator('#submit').click()
  await page.locator('#confirm').waitFor({ state: 'hidden' })
  const stopped = await fetch(origin + '/api/next', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + grant },
    body: '{}',
    redirect: 'error',
  })
  assert.equal(stopped.status, 401)
  await page.locator('#logout').click()
  await page.getByText('PRIVATE PREVIEW', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS desktop, phone, grant revoked from dashboard, agent rejected, logged out')
} catch (err) {
  console.log(
    await page.evaluate(() => [
      document.querySelector('#splash')?.innerText,
      document.querySelector('#heading')?.innerText,
      document.querySelectorAll('#marks button').length,
      document.querySelector('#setup .error')?.innerText,
    ]),
  )
  throw err
} finally {
  if (errors.length) console.log('Browser errors', errors)
  await browser.close()
  // Only the rows created under this one random identity can match.
  for (const table of ['discovery_context', 'investigation_handles', 'expedition_scope', 'preferences'])
    await db('DELETE FROM ' + table + ' WHERE run IN (SELECT id FROM runs WHERE person=?)', id)
  for (const table of ['runs', 'web_sessions', 'google_accounts'])
    await db('DELETE FROM ' + table + ' WHERE person=?', id)
  await db("DELETE FROM people WHERE id=? AND alias='Staging check'", id)
  assert.equal((await db('SELECT id FROM people WHERE id=?', id)).length, 0)
  console.log('Temporary identity and grants removed')
}
