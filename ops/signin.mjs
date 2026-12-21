// Check the real provider integration without submitting a Google identity.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { target } from './target.mjs'
import { dir } from './cloud.mjs'
assert.equal(target.host, 'everylostship-staging.gpickett00.workers.dev')
const { chromium } = createRequire(import.meta.url)('playwright-core')
const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
try {
  const page = await browser.newPage({ viewport: { width: 820, height: 640 } })
  const errors = []
  page.on('console', (m) => {
    if (m.text().includes('GSI_LOGGER') || m.text().includes('Content Security Policy'))
      errors.push(
        m
          .text()
          .replace(/https?:\S+/g, '[url]')
          .slice(0, 140),
      )
  })
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url())
    return url.protocol === 'https:' &&
      [
        target.host,
        'accounts.google.com',
        'ssl.gstatic.com',
        'www.gstatic.com',
        'fonts.gstatic.com',
        'fonts.googleapis.com',
      ].includes(url.hostname)
      ? r.continue()
      : r.abort()
  })
  const res = await page.goto('https://' + target.host + '/ops')
  assert.equal(res.status(), 401)
  try {
    await page
      .frameLocator('iframe')
      .frameLocator('iframe')
      .getByRole('button')
      .first()
      .waitFor({ timeout: 15000 })
  } finally {
    await page.screenshot({ path: dir + 'signin.jpg' })
    console.log('Identity or CSP errors', errors)
  }
  assert.equal(errors.length, 0)
  console.log('PASS staging Google button rendered with real OAuth client')
} finally {
  await browser.close()
}
