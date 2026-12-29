const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
async function run() {
  const { notes } = await import('../worker/discovery/field-notes.js')
  const port = 48689
  const server =
    !process.env.FIELD_ORIGIN &&
    spawn(process.execPath, ['tests/local.js'], {
      env: { ...process.env, PORT: port, RESEARCH_FILE: ':memory:', PARALLEL_API_KEY: '' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
  const origin = process.env.FIELD_ORIGIN || 'http://localhost:' + port
  let b
  try {
    if (server) await once(server.stdout, 'data', { signal: AbortSignal.timeout(10000) })
    b = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
    for (const width of [1360, 390]) {
      const p = await b.newPage({ viewport: { width, height: width === 390 ? 844 : 950 } })
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      p.setDefaultTimeout(8000)
      await p.goto(origin + '/field-notes')
      await p.evaluate(() => document.fonts.ready)
      const search = p.getByRole('searchbox')
      await search.waitFor()
      const visible = p.locator('article:visible')
      assert.equal(await visible.count(), notes.length)
      assert.equal(await p.locator('article li a').count(), notes.length * 2)
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/notes-' + width + '.png' })
      const topic = p.getByRole('combobox')
      await topic.selectOption('Recovery')
      assert.equal(await visible.count(), notes.filter((n) => n.topic === 'Recovery').length)
      await topic.selectOption('')
      await search.fill('sao jose')
      assert.equal(await visible.count(), 1)
      await visible.locator('summary').click()
      await visible.locator('li a').first().waitFor()
      await p.evaluate(() =>
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText() {
              throw Error('denied')
            },
          },
        }),
      )
      await visible.locator('button').click()
      const prompt = await visible.locator('textarea').inputValue()
      assert.match(prompt, /São José/)
      assert.equal(prompt.match(/https:\/\//g).length, 2)
      await p.evaluate(() =>
        Object.defineProperty(navigator.clipboard, 'writeText', {
          value: async (text) => {
            window.testBrief = text
          },
        }),
      )
      await visible.locator('button').click()
      assert.equal(await p.evaluate(() => window.testBrief), prompt)
      await topic.selectOption('Recovery')
      await search.fill('no-such-ship-xyz')
      assert.equal(await visible.count(), 0)
      await p.goto(origin + '/field-notes#patapsco-1865')
      await p.locator('#patapsco-1865').waitFor()
      await p.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)))
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
      assert.deepEqual(errors, [])
      await p.close()
      console.log(
        'PASS',
        origin,
        width,
        notes.length,
        'notes, search, citations, clipboard fallback, deep links, width',
      )
    }
  } finally {
    await b?.close()
    if (server) server.kill()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
