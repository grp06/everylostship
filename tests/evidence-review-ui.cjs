// Exercise the owner-only queue with real UI requests against the offline Worker.
const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
async function run() {
  const { demo } = await import('./journal-demo.mjs')
  const d = await demo()
  let browser
  try {
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: ['--enable-unsafe-swiftshader'],
    })
    const errors = []
    for (const width of [1360, 390]) {
      const p = await browser.newPage({
        viewport: { width, height: width > 900 ? 910 : 844 },
        reducedMotion: 'reduce',
      })
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('dialog', (dialog) => dialog.accept())
      p.setDefaultTimeout(8000)
      const click = async (name) => p.getByRole('button', { name, exact: true }).first().click()
      await p.goto(d.origin + '/preview')
      await p.locator('.j-trip').first().waitFor()
      await click('Review evidence')
      const panel = p.locator('.j-review')
      await panel.locator('.j-stage').first().waitFor()
      assert.equal(await panel.locator('.j-card').count(), 1)
      assert.equal(await panel.getByText('Share finding').count(), 0)
      await p.evaluate(() => document.fonts.ready)
      assert(
        await panel.evaluate((el) =>
          [el, ...el.querySelectorAll('.j-review-tools,.j-review-pages,.j-card')].every(
            (e) => e.scrollWidth <= e.clientWidth + 1,
          ),
        ),
      )
      if (process.env.SHOTS) {
        fs.mkdirSync(process.env.SHOTS, { recursive: true })
        await p.screenshot({ path: process.env.SHOTS + '/queue-' + width + '.jpg' })
      }
      if (width === 1360) {
        await d.send('coast/share', d.alice, { id: d.original.id, share: false })
        await click('Refresh')
        await panel.getByRole('combobox').selectOption('ready')
        await panel.locator('.j-preview summary').click()
        await panel.getByText(/withdraw it later/).waitFor()
        await click('Share finding')
        await panel.getByText(/Shared. Open the expedition/).waitFor()
        assert.equal(
          d.db.prepare('SELECT count(*) n FROM coast_publications WHERE note=?').get(d.original.id).n,
          1,
        )
        await panel.getByRole('combobox').selectOption('all')
        await p.route(
          '**/api/coast/decide',
          async (route) => {
            const response = await route.fetch()
            assert(response.ok())
            await route.abort()
          },
          { times: 1 },
        )
      }
      await click('Save for later')
      if (width === 1360) await click('Refresh queue')
      await click('Saved 1')
      await click('Set aside')
      await click('Set aside 1')
      await click('Return to inbox')
      await click('Inbox 1')
      await panel.getByRole('searchbox').fill('missing source')
      await panel.getByText(/No matches/).waitFor()
      await panel.getByRole('searchbox').fill('barge')
      if (width === 390) {
        await click('View recheck')
        await click('Reconnect runner')
        await p.locator('.j-reconnect').waitFor()
        await click('Done')
        await p.close()
        continue
      }
      await click('Ask an agent to check')
      await p.getByText(/agent gets the selected source/).waitFor()
      await click('Create private prompt')
      await click('Open my logbook')
      await click('Reconnect runner')
      await p.locator('.j-reconnect').waitFor()
      assert(!(await p.locator('.j-reconnect').innerText()).includes('els_a_'))
      await click('Done')
      assert.equal(d.db.prepare('SELECT count(*) n FROM evidence_recheck').get().n, 1)
      await p.close()
    }
    assert.deepEqual(errors, [])
    console.log('PASS desktop and mobile private review, triage, search, handoff')
  } finally {
    await browser?.close()
    await d.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
