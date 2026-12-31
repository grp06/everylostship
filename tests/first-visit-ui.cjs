// Requires the local catalog edition. All agent requests use the disposable
// loopback ledger. Nothing is sent to an agent, a provider or a real account.
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { existsSync, readFileSync } = require('node:fs')
const { chromium } = require('playwright-core')

const port = process.env.FIRST_VISIT_TEST_PORT || '49387'
assert.match(port, /^\d{1,5}$/)
const origin = 'http://localhost:' + port
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const api = origin + '/api/donate/'

async function agent(action, body, key) {
  const response = await fetch(api + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }) },
    body: JSON.stringify(body),
    redirect: 'error',
  })
  assert.equal(response.status, 201, action + ' failed')
  return response.json()
}

async function test() {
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
    const slug = 'malmi-1979-10ff53a41266'
    const featured = 'ship/' + slug + '/voyage'
    const errors = []
    const reportRequests = []
    async function visit(width) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: width < 600 })
      page.setDefaultTimeout(8000)
      page.on('pageerror', (error) => errors.push(error.message))
      await page.route('**/*', (route) => {
        const url = new URL(route.request().url())
        if (url.href === api + 'result') reportRequests.push(route.request())
        if (url.origin === origin && !/^\/api\/donate\/(start|file)$/.test(url.pathname)) return route.continue()
        errors.push('Unexpected request ' + url.pathname)
        return route.abort()
      })
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: async (text) => { window.copied = text } },
        })
      })
      return page
    }

    async function handoff(page, selector, target, path, launch = false) {
      const [preview] = await Promise.all([
        page.waitForResponse((r) => r.url().startsWith(api + 'preview?')),
        page.locator(selector).click(),
      ])
      assert.equal(preview.status(), 200)
      const { task, extended } = await preview.json()
      assert.equal(task.id, target)
      if (target === featured) {
        assert.equal(task.question, 'Where was Malmi bound?')
        const manual = page.getByText('I don’t have an AI agent', { exact: true })
        await manual.click()
        assert.match(await page.innerText('#context'), /Gdańsk.*Koverhar.*coke.*Gdynia.*Turku.*coal/i)
        const sources = page.locator('#sources a')
        assert.equal(await sources.first().getAttribute('href'), task.source)
        assert.equal(new URL(await sources.nth(1).getAttribute('href')).hostname, 'www.havochvatten.se')
        const link = new URL(await page.locator('#add-clue').getAttribute('href'), origin)
        assert.equal(link.pathname, '/contribute')
        assert.equal(link.searchParams.get('ship'), 'w:' + slug)
        await manual.click()
      }
      if (extended) assert.equal(await page.locator('#extended').getAttribute('href'), extended)
      else assert(await page.locator('#extended').isHidden())
      return send(page, task, path, launch)
    }

    async function send(page, task, path, launch) {
      const target = task.id
      const action = page.locator(launch ? '#open' : '#copy')
      if (launch) {
        // Exercise the real click handler, never invoke an external application.
        await action.evaluate((a) => a.addEventListener('click', (e) => e.preventDefault(), { once: true }))
      }
      const [waiting] = await Promise.all([page.waitForResponse(api + 'progress'), action.click()])
      await page.locator('#progress[data-state="waiting"]').waitFor()
      assert.equal((await waiting.json()).state, 'waiting')
      const prompt = launch
        ? new URL(await action.getAttribute('href')).searchParams.get('prompt')
        : await page.evaluate(() => window.copied)
      assert.equal(prompt, await page.locator('#prompt').textContent())
      assert.doesNotMatch(prompt, /Bearer|els_d_|claimCode|[a-f0-9]{64}/)
      const url = new URL(prompt.split('\n').at(-1))
      assert.equal(url.origin, origin)
      assert.equal(url.pathname, path)
      assert.match(url.search, /^\?t=[0-9a-f]{32}$/)
      assert.equal(url.hash, '')
      const ticket = url.searchParams.get('t')
      assert.deepEqual(waiting.request().postDataJSON(), { ticket })
      assert.equal(await page.locator('#question').innerText(), task.question)
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))

      // The agent receives only this prompt and has no browser credentials.
      const instructions = await fetch(url, { redirect: 'error' })
      assert.equal(instructions.status, 200)
      assert.match(instructions.headers.get('content-type'), /charset=utf-8/i)
      const markdown = await instructions.text()
      const body = markdown.match(/\{[^{}]*"ticket"[^{}]*\}/)?.[0]
      assert(body, 'The agent needs an unambiguous assignment request')
      const request = JSON.parse(body)
      assert.deepEqual(request, { target, ticket })
      return { task, request }
    }

    async function complete(page, { task, request }, report) {
      const { task: issued, key } = await agent('start', request)
      const { profile, ...area } = task
      assert.deepEqual(issued, task.id.startsWith('place/') ? area : task)
      await page.locator('#progress[data-state="active"]').waitFor({ timeout: 16000 })
      const timer = page.locator('#progress [role="timer"]')
      assert.match(await timer.innerText(), /^Submission window · (?:15:00|14:[0-5]\d) left$/)
      assert.match(await page.innerText('#progress'), /Keep this tab open.*receipt in chat.*limit spending/i)
      // Reload while the agent is away. The same assignment must still be tracked.
      await page.reload()
      await page.locator('#progress[data-state="active"]').waitFor()
      await timer.waitFor()
      const before = reportRequests.length
      const { receipt, claimCode } = await agent('file', report, key)
      const url = new URL(receipt)
      assert.equal(url.origin, origin)
      assert.equal(url.search + url.hash, '')
      assert.match(url.pathname, /^\/donate\/receipt\/[a-f0-9]{32}$/)
      const id = url.pathname.split('/').at(-1)
      // No "View receipt" or "View private report" click in the original tab.
      await page.waitForURL(receipt, { timeout: 16000 })
      const secret = await page.evaluate((id) => sessionStorage.getItem('els-save:' + id), id)
      assert(/^[0-9a-f]{64}$/.test(secret), 'This tab should be able to save the receipt')
      const privateValues = [
        key, claimCode, request.ticket, secret, report.summary, report.url, report.locator, 'Awaiting review',
      ].filter(Boolean)
      function checkPrivate(text) {
        for (const value of privateValues) assert(!text.includes(value), 'Guest data leaked')
      }
      assert.equal(await page.locator('.question').innerText(), task.question)
      await page.locator('#thanks').waitFor()
      assert(await page.locator('#claim-code').isDisabled())
      // The receipt must remain safe to share, even after the private report was viewed.
      const reveal = page.locator('#show-report')
      const panel = page.locator('#private-report')
      await panel.getByText(/Unverified agent notes/).waitFor()
      assert.equal(await reveal.getAttribute('aria-expanded'), 'true')
      assert.equal(reportRequests.length, before + 1)
      const requestForReport = reportRequests[before]
      assert.equal((await requestForReport.response()).status(), 200)
      const body = requestForReport.postDataJSON()
      assert(body.id === id && body.secret === secret)
      const headers = await requestForReport.allHeaders()
      assert(!headers.cookie && !headers.referer)
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      const text = await panel.innerText()
      assert(text.replace(/\s+/g, ' ').includes(report.summary))
      assert(text.includes('Awaiting review'))
      if (report.outcome === 'lead') {
        assert(text.includes(report.locator))
        if (new URL(report.url).hostname === 'www.nb.no') {
          const source = panel.locator('a')
          assert.equal(await source.getAttribute('href'), report.url)
          assert.equal(await source.getAttribute('referrerpolicy'), 'no-referrer')
          assert.match(await source.getAttribute('rel'), /noopener/)
        } else {
          assert(text.includes(report.url))
          assert.equal(await panel.locator('a').count(), 0)
        }
      }
      await panel.getByRole('button', { name: 'Copy report' }).click()
      const copied = await page.evaluate(() => window.copied)
      for (const value of [task.name, task.question, report.summary, report.locator, report.url].filter(Boolean))
        assert(copied.includes(value))
      for (const value of [id, key, claimCode, request.ticket, secret]) assert(!copied.includes(value))
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        panel.getByRole('button', { name: 'Download report' }).click(),
      ])
      assert.equal(readFileSync(await download.path(), 'utf8'), copied)
      await download.delete()
      await page.locator('#copy-link').click()
      await panel.waitFor({ state: 'hidden' })
      await page.waitForFunction(url => window.copied === url, receipt)
      assert.equal(await page.evaluate(() => window.copied), receipt)
      checkPrivate(await page.content())

      const other = await visit(390)
      const shared = await other.goto(receipt)
      assert.equal(shared.status(), 200)
      checkPrivate(await shared.text())
      assert.equal(await other.locator('.question').innerText(), task.question)
      await other.locator('#claim > summary').waitFor()
      assert(await other.locator('#thanks').isHidden())
      assert(await other.locator('#claim-code').isEnabled())
      assert(await other.locator('#show-report').isHidden())
      assert.equal(reportRequests.length, before + 1)
      checkPrivate(await other.content())
      if (task.id.endsWith('/wreck')) {
        await other.getByRole('link', { name: 'Choose another coast' }).click()
        await other.locator('#copy').waitFor()
        assert.notEqual(await other.innerText('#question'), task.question)
        assert(await other.locator('#progress').isHidden())
      }
      await other.close()
    }

    // Take both homepage handoffs all the way to a filed report. The browser
    // may only poll progress. The agent has just the brief in the prompt.
    for (const width of [1366, 390]) {
      const page = await visit(width)
      await page.goto(origin)
      const mobile = width === 390
      if (mobile) {
        await page.click('#preview')
        await page.click('#preview-copy')
        await page.locator('#progress[data-state="waiting"]').waitFor()
        const first = await page.evaluate(() => window.copied)
        await page.click('#another')
        await page.locator('#copy').waitFor()
        assert(await page.locator('#progress').isHidden())
        assert.notEqual(await page.textContent('#prompt'), first)
        await page.reload()
        await page.locator('#copy').waitFor()
        assert(await page.locator('#progress').isHidden())
        await page.evaluate(() => Object.defineProperty(navigator, 'share', {
          value: async ({ url }) => { window.shared = url },
        }))
        await page.click('#handoff')
        const shared = await page.evaluate(() => window.shared)
        assert.equal(shared, origin + '/donate?target=place/gn-4588682/wreck')
        const other = await visit(1366)
        await other.goto(shared)
        await other.locator('#copy').waitFor()
        assert.equal(await other.innerText('#question'), await page.innerText('#question'))
        const forwarded = await other.textContent('#prompt')
        const original = await page.textContent('#prompt')
        assert.equal(forwarded.split('?t=')[0], original.split('?t=')[0])
        assert.notEqual(forwarded, original)
        await other.close()
      }
      const target = mobile ? 'place/gn-4588682/wreck' : 'place/gn-2144157/wreck'
      const { task } = await (await fetch(api + 'preview?target=' + target)).json()
      assert.equal(task.id, target)
      await page.click('#preview')
      await page.locator('#message[open]').waitFor()
      assert((await page.textContent('#prompt')).includes(task.question))
      await page.click('#back')
      const assignment = await send(page, task, '/research/' + target, !mobile)
      await complete(page, assignment, mobile ? {
        outcome: 'unresolved',
        summary: 'A private test search checked two newspaper issues without finding a named ship.',
      } : {
        outcome: 'lead',
        summary: 'A private test account describes a wreck. Its date needs another source.',
        url: 'https://archive.org/details/wreck-test-fixture',
        locator: 'Private fixture page 3',
      })
      await page.close()
      console.log('PASS homepage', width, 'prompt, agent connection, reload, report, download and public receipt')
    }

    // A lost connection can be retried without preparing or spending on a second assignment.
    const interrupted = await visit(390)
    await interrupted.goto(origin)
    await interrupted.route(api + 'progress', route => route.abort(), { times: 1 })
    await interrupted.click('#copy')
    await interrupted.locator('#progress[data-state="error"]').waitFor()
    const original = await interrupted.textContent('#prompt')
    await interrupted.click('#progress button')
    await interrupted.locator('#progress[data-state="waiting"]').waitFor()
    assert.equal(await interrupted.textContent('#prompt'), original)
    await interrupted.route(api + 'progress', route => route.fulfill({ json: { state: 'expired' } }))
    await interrupted.click('#progress button')
    await interrupted.locator('#progress[data-state="expired"]').waitFor()
    assert(await interrupted.locator('#copy').isHidden())
    await interrupted.unroute(api + 'progress')
    await interrupted.getByRole('button', { name: 'Try again', exact: true }).click()
    await interrupted.locator('#copy').waitFor()
    assert.notEqual(await interrupted.textContent('#prompt'), original)
    await interrupted.close()
    console.log('PASS connection retry, expired submission window and fresh prompt')

    const desktop = await visit(1366)
    await desktop.goto(origin)
    await desktop.click('details:has(.ask) > summary')
    const lead = await handoff(
      desktop, 'a[href="/donate?target=' + featured + '"]', featured, '/research/' + featured, true,
    )
    await complete(desktop, lead, {
      outcome: 'lead',
      summary: 'A private test clipping records a departure. The destination still needs checking.',
      url: 'https://www.nb.no/items/f2d4e496ea7a3c7fa87f1037d7eb5fc8?page=1',
      locator: 'Private test page 5',
    })
    await desktop.locator('.continue-ship a[href*="' + slug + '"]').click()
    assert(await desktop.locator('.ship-missions input[value="incident"]').isChecked())
    assert.match(await desktop.innerText('.ship-missions .mission-status'), /awaiting review/i)
    assert(!(await desktop.content()).includes('private test clipping'))

    // An unreviewed lead pauses the featured question. It doesn't publish an answer.
    const fresh = await desktop.goto(origin)
    await desktop.click('details:has(.ask) > summary')
    const html = await fresh.text()
    assert(!html.includes('Where was Malmi bound?'))
    assert(html.includes('href="/donate?target=ship/thistlemor-1909-9d812442a747/log"'))
    await desktop.locator('.assist > a[href="/donate?target=ship/thistlemor-1909-9d812442a747/log"]').waitFor()
    assert.match(await desktop.innerText('#mystery'), /Arndale/)
    assert.match(await desktop.innerText('#latest'), /nine[\s\S]*Clement Busher/)
    assert(!(await desktop.content()).includes('private test clipping'))
    console.log('PASS featured desktop prefill, live progress, private receipt and rotation after a lead')

    // The cover and the featured follow-up both work without JavaScript on a short phone.
    const basic = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 375, height: 667 } })
    await basic.goto(origin)
    await basic.evaluate(() => document.fonts.ready)
    const direct = basic.locator('.assist > a:first-child')
    assert.equal(await direct.getAttribute('href'), '/donate?target=ship/thistlemor-1909-9d812442a747/log')
    assert(await basic.locator('#fallback').evaluate(a => a.getBoundingClientRect().bottom <= innerHeight))
    assert.equal(await basic.locator('#fallback').getAttribute('href'), '/donate')
    assert.equal(await basic.locator('#copy').isVisible(), false)
    await basic.click('details:has(.ask) > summary')
    await direct.scrollIntoViewIfNeeded()
    assert(await direct.evaluate(a => a.getBoundingClientRect().bottom <= innerHeight))
    await basic.close()

    const phone = await visit(390)
    await phone.goto(origin + '/wrecks/' + slug)
    const choice = phone.locator('.ship-missions input[name="mission"][value="voyage"]')
    assert(!(await choice.isChecked()))
    await choice.check()
    const selected = phone.locator('#' + (await choice.getAttribute('aria-describedby')))
    await selected.waitFor({ state: 'visible' })
    assert.match(await selected.innerText(), /Evidence submitted/i)
    assert((await selected.innerText()).includes(lead.task.question))
    assert.match(await phone.innerText('.ship-missions button'), /independently/i)
    const voyage = await handoff(phone, '.ship-missions button', featured, '/research/' + featured)
    assert.match(await phone.innerText('#prior'), /independent source/i)
    assert.equal(voyage.task.question, lead.task.question)
    await complete(phone, voyage, {
      outcome: 'unresolved',
      summary: 'This is a private fixture with no conclusive match.',
    })
    console.log('PASS mobile voyage selection, guest handoff and anonymous unresolved receipt')

    // Bookmarked launch links should lead readers to evidence and the remaining questions.
    const ship = 'heathfield-1910-e840d1e83880'
    const follow = 'ship/' + ship + '/'
    await phone.goto(origin + '/donate?target=' + follow + 'lead')
    const resolved = phone.locator('#resolved')
    await resolved.waitFor()
    assert.match(await resolved.innerText(), /19 September 1887/)
    assert(await phone.locator('#copy').isHidden())
    assert(await phone.locator('#open').isHidden())
    assert(await resolved.locator('a[href="/wrecks/' + ship + '#discoveries"]').isVisible())
    for (const id of ['length', 'registry', 'yard'])
      assert(await resolved.locator('a[href="/donate?target=' + follow + id + '"]').isVisible())
    const length = follow + 'length'
    const next = await handoff(phone, '#resolved a[href="/donate?target=' + length + '"]', length, '/research/' + length)
    await complete(phone, next, {
      outcome: 'lead',
      summary: 'This private test compares length measurements. Check the units in a second source.',
      url: 'https://archive.org/details/guest-length-fixture',
      locator: 'Private test page 11',
    })
    assert.deepEqual(errors, [])
    console.log('PASS resolved launch question, next research task and private follow-up report')
  } finally {
    await browser?.close()
    server.kill()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
