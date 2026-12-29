// Run from the edition root with the same Chromium executable for both builds.
const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { chromium } = require('playwright-core')
async function main() {
  const port = '48542'
  const server = spawn(process.execPath, ['tests/local.js'], {
    env: { ...process.env, PORT: port, RESEARCH_FILE: ':memory:' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  let browser
  try {
    await once(server.stdout, 'data', { signal: AbortSignal.timeout(8000) })
    browser = await chromium.launch({
      executablePath: process.env.TEST_BROWSER,
      args: process.env.NATIVE
        ? []
        : ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
    })
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
    page.on('pageerror', (e) => console.log(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') console.log(m.text().slice(0, 100))
    })
    await page.addInitScript(() => {
      window.longs = []
      new PerformanceObserver((l) =>
        longs.push(...l.getEntries().map((x) => Math.round(x.duration))),
      ).observe({ type: 'longtask', buffered: true })
    })
    await page.goto('http://localhost:' + port + '/atlas.html', { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(
      () => !document.getElementById('splash') && document.querySelector('#foot .primary'),
    )
    const report = (op, result) => console.log(JSON.stringify({ op, ...result }))
    report(
      'ready',
      await page.evaluate(() => ({
        ms: Math.round(performance.now()),
        longs,
        api: performance
          .getEntriesByType('resource')
          .filter((x) => x.name.includes('/api/atlas?'))
          .map((x) => Math.round(x.duration)),
      })),
    )
    await page.waitForTimeout(700)
    const run = async (op) =>
      report(
        op,
        await page.evaluate(async (op) => {
          longs.length = 0
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
          const start = performance.now()
          let prev = start,
            frames = [],
            active = true
          function tick() {
            const now = performance.now()
            if (active) requestAnimationFrame(tick)
            frames.push(now - prev)
            prev = now
          }
          requestAnimationFrame(tick)
          switch (op) {
            case 'search':
              by('where').click()
              by('q').value = 'New York'
              by('q').dispatchEvent(new Event('input'))
              break
            case 'radius':
              by('more').click()
              break
            case 'pick':
              map.fire('click', { lngLat: map.unproject([325, 435]) })
              break
            case 'Norway':
            case 'Cocoa Beach':
              ;[...document.querySelectorAll('nav button')].find((b) => b.textContent === op).click()
              break
            case 'pan':
              map.panBy([580, 130], { duration: 800 })
              break
            case 'zoom':
              map.zoomTo(map.getZoom() - 2.3, { duration: 800 })
              break
          }
          const sync = performance.now() - start
          let last = 0
          while (
            (map.isMoving() ||
              !by('foot').children.length ||
              by('paint').dataset.pending === 'true' ||
              (op === 'search' && !by('matches').querySelector('button'))) &&
            performance.now() - start < 10000
          )
            await sleep(15)
          last = performance.now() - start
          if (last >= 10000) throw Error('Interaction did not settle: ' + op)
          await sleep(150)
          active = false
          if (op === 'search') closePicker()
          return {
            sync: Math.round(sync),
            settled: Math.round(last),
            worstFrame: Math.round(Math.max(...frames)),
            frames: frames.length,
            longs,
          }
        }, op),
      )
    for (const op of ['search', 'radius', 'pick', 'Cocoa Beach', 'pan', 'zoom', 'Norway', 'pan', 'zoom'])
      await run(op)
  } finally {
    server.kill()
    await browser?.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
