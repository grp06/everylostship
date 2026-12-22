// Real Worker routes in an isolated browser. No outbound traffic or live sessions.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fixture, seed, request, origin } from './staging-fixture.js'
import { initial, recovery, area } from './coast-flow.js'
import app from '../worker/release.js'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const env = fixture()
const [writer, challenger, admin] = await Promise.all([seed(env, 1), seed(env, 2), seed(env, 3, 'operator')])
const call = async (path, auth, body) => {
  const response = await app.fetch(request(path, auth, body), env)
  assert(response.ok, path + ' ' + response.status)
  return response.json()
}
async function publish(auth, value, url, target, anchor) {
  const { key } = await call('/api/coast/start', auth, { ...area, mode: 'extend' })
  const agent = { authorization: 'Bearer ' + key }
  const { assignment } = await call('/api/next', agent, {})
  if (!anchor) {
    const open = globalThis.fetch
    try {
      globalThis.fetch = async (link) => {
        assert.equal(link, initial.url)
        return new Response(initial.excerpt)
      }
      anchor = (await call('/api/notes', agent, { assignment, ...initial })).id
    } finally {
      globalThis.fetch = open
    }
    await call('/api/coast/share', auth, { id: anchor, share: true })
  }
  const { id } = await call('/api/coast/file', agent, {
    assignment,
    subject: anchor,
    retry: 'check-date',
    predicate: 'sinking',
    kind: 'event',
    value,
    url,
    reasoning: initial.reasoning,
    qualification: 'incomplete',
    target,
  })
  await call('/api/coast/share', auth, { id, share: true })
  return { id, anchor }
}
const earlier = await publish(writer, '2012-10-15', initial.url)
await publish(challenger, '2012-10-16', recovery.url, earlier.id, earlier.anchor)
const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  page.setDefaultTimeout(5000)
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.origin !== origin) return route.abort()
    if (url.pathname.startsWith('/api/')) {
      const body = req.postData()
      const res = await app.fetch(
        request(url.pathname + url.search, admin, body ? JSON.parse(body) : undefined),
        env,
      )
      return route.fulfill({
        status: res.status,
        headers: Object.fromEntries(res.headers),
        body: await res.text(),
      })
    }
    if (['/ops.html', '/ops.css', '/ops.js'].includes(url.pathname))
      return route.fulfill({ path: 'ops/assets' + url.pathname })
    if (/^\/atlas\/[\w.-]+$/.test(url.pathname))
      return route.fulfill({ body: readFileSync('public' + url.pathname) })
    return route.abort()
  })
  await page.goto(origin + '/ops.html')
  await page.locator('#first-review').click()
  await page.getByText(/One open citation/).waitFor()
  assert.equal(await page.locator('#queue select[aria-label^="Decision"]').count(), 1)
  await page.getByLabel(/Decision for .*2012-10-16/).waitFor()
  await page.locator('#pending').click()
  const review = page.locator('#queue > div').filter({ hasText: '2012-10-15' }).first()
  await page.getByLabel(/Decision for .*2012-10-15/).selectOption('supersede/primary_record')
  const parent = page.getByLabel(/Decision for .*2012-10-15/).locator('../..')
  await parent.getByLabel('Replacement claim').selectOption({ index: 1 })
  await parent.getByText('Apply review').click()
  await page.getByText(/Review recorded/).waitFor()
  assert.equal((await call('/api/community/me', challenger)).profile.totals.points, 10)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('#decided').click()
  await review.locator('select').first().selectOption('reopen/new_evidence')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await review.getByText('Apply review').click()
  await page.getByText(/Review recorded/).waitFor()
  assert.equal((await call('/api/community/me', challenger)).profile.totals.points, 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS desktop operator correction, mobile reopening, live Worker score and no external requests',
  )
} finally {
  await browser.close()
}
