// node tests/agents-ui.cjs. Open the real instructions, never request a grant.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync } = require('node:fs')
const { chromium } = require('playwright-core')

async function test() {
  const port = process.env.AGENTS_TEST_PORT || '49613'
  const origin = 'http://localhost:' + port
  const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { PORT: port, RESEARCH_FILE: ':memory:' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER || (existsSync(chrome) ? chrome : undefined),
    })
    const errors = []
    for (const javaScriptEnabled of [true, false]) {
      const page = await browser.newPage({ javaScriptEnabled, serviceWorkers: 'block' })
      page.setDefaultTimeout(6000)
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('response', (r) => {
        if (!r.ok()) errors.push(r.url())
      })
      await page.route('**/*', (route) => {
        const req = route.request()
        if (req.method() === 'GET' && new URL(req.url()).origin === origin) return route.continue()
        errors.push(req.url())
        return route.abort()
      })
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            async writeText(text) {
              if (window.deny) throw Error('Clipboard permission denied')
              window.copied = text
            },
          },
        })
      })
      await page.goto(origin + '/agents')
      const prompt = page.locator('.snippet p:visible')
      const command = page.locator('code')
      assert.equal(
        await command.textContent(),
        'npx skills add grp06/everylostship --skill every-lost-ship -g',
      )
      const modes = [
        ['one', {}],
        ['impact', { target: 'impact', share: true }],
      ]
      for (const [index, [path, expected]] of modes.entries()) {
        const choice = page.getByRole('radio').nth(index)
        if (index) await choice.check()
        assert(await choice.isChecked())
        assert.equal(await prompt.count(), 1)
        for (const width of [320, 390, 741, 768, 940, 1024, 1366]) {
          await page.setViewportSize({ width, height: 850 })
          await page.evaluate(() => document.fonts.ready)
          assert(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            'overflow at ' + width,
          )
        }
        const text = await prompt.textContent()
        assert.equal(text.split(/\s+/).at(-1), 'https://everylostship.com/research/' + path)
        assert.equal(text.includes('authorize anonymous sharing'), !!expected.share)
        assert(!text.includes('\n'))
        const guide = await fetch(origin + '/research/' + path, { redirect: 'error' })
        assert.equal(guide.status, 200)
        assert.deepEqual(JSON.parse((await guide.text()).match(/^    (\{.*\})$/m)[1]), expected)
        if (javaScriptEnabled) {
          const copy = page.getByRole('button', { name: 'Copy prompt' })
          await copy.click()
          assert.equal(await page.evaluate(() => window.copied), text)
          await page.evaluate(() => {
            window.deny = true
          })
          await copy.click()
          assert.equal(await page.evaluate(() => window.getSelection().toString()), text)
          await page.evaluate(() => {
            window.deny = false
          })
        } else assert.equal(await page.getByRole('button').count(), 0)
      }
      if (javaScriptEnabled) {
        await page.getByRole('button', { name: 'Copy command' }).click()
        assert.equal(await page.evaluate(() => window.copied), await command.textContent())
        for (const row of await page.getByRole('listitem').all()) {
          await row.getByRole('button').click()
          assert.equal(await page.evaluate(() => window.copied), await row.locator('p').textContent())
        }
      }
      await page.close()
    }
    assert.deepEqual(errors, [])
    console.log(
      'PASS private and shared instructions, installation, examples, clipboard recovery, no JS and mobile',
    )
  } finally {
    server.kill()
    await browser?.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
