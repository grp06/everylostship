// From the repo root, cache the three transcriptions per research/impact/admiralty.md.
// node research/skill/trial.mjs 1    # one real assignment on a disposable database
// node research/skill/trial.mjs      # all open loss-list assignments
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { fixture } from '../../tests/staging-fixture.js'
import worker from '../../worker/index.js'
import { read } from '../impact/reader.mjs'

const run = promisify(execFile)
const origin = 'https://everylostship.com'
const hook = fileURLToPath(new URL('./loopback.mjs', import.meta.url))
const env = fixture()
const db = env.DB.db
const privateRun = process.argv[2] === 'private'
const collection = privateRun ? (await import('./incidents.mjs')).incidents() : null
env.localHistory = async (path) => JSON.parse(readFileSync('public' + path, 'utf8'))
let leads = 0
const results = { filed: 0, matched: 0, shared: 0, retries: 0, receipts: 0 }
const receiptURLs = new Set()

// Keep the CLI's real URL validation, payload construction and credential
// management. Only the transport is local. Replay each filing at the Worker
// before returning its response, as if a response was lost in transit.
const server = createServer(async (req, res) => {
  try {
    const chunks = []
    for await (const part of req) chunks.push(part)
    const request = () =>
      new Request(origin + req.url, {
        method: req.method,
        headers: req.headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      })
    const response = await worker.fetch(request(), env)
    const bytes = Buffer.from(await response.arrayBuffer())
    if (req.url === '/api/donate/file' && response.status === 201) {
      const duplicate = await worker.fetch(request(), env)
      assert.equal(duplicate.status, 200)
      assert(bytes.equals(Buffer.from(await duplicate.arrayBuffer())), 'Replay changed the receipt')
      results.retries++
      const { receipt, claimCode } = JSON.parse(bytes)
      assert.match(receipt, /^https:\/\/everylostship\.com\/donate\/receipt\/[a-f0-9]{32}$/)
      const page = await worker.fetch(new Request(receipt), env)
      assert.equal(page.status, 200)
      const html = await page.text()
      assert(html.includes('data-id="' + receipt.split('/').at(-1) + '"'))
      const report = await request().json()
      for (const secret of [claimCode, report.summary, report.url, report.locator].filter(Boolean))
        assert(!html.includes(secret), 'Private content on a public receipt')
      results.receipts++
    }
    res.writeHead(response.status, Object.fromEntries(response.headers))
    res.end(bytes)
  } catch (e) {
    console.error(e.message)
    res.writeHead(500).end()
  }
})

function install(dir) {
  const home = mkdtempSync(join(dir, 'donor-'))
  const cwd = join(home, '.agents/skills/every-lost-ship')
  cpSync('skills/every-lost-ship', cwd, { recursive: true })
  return async (args, body) => {
    const execution = run(process.execPath, ['--import', hook, 'scripts/donate.mjs', ...args], {
      cwd,
      env: { HOME: home, TEST_PORT: String(server.address().port), TEST_TIME: String(Date.now()) },
      timeout: 30000,
    })
    execution.child.stdin.end(body ? JSON.stringify(body) : '')
    const { stdout, stderr } = await execution
    assert(!/els_d_|"claimCode"/.test(stdout + stderr), 'Credential in CLI output')
    return JSON.parse(stdout)
  }
}

async function exercise(cli, slug, iteration) {
  const target = 'ship/' + slug + '/incident'
  const grant = await cli(privateRun ? ['start', '--target', target] : ['start', '--share', '--ship', slug])
  const { task } = grant
  assert.equal(task.id, privateRun ? target : 'impact/' + slug)
  assert.equal(grant.share, !privateRun)
  const resumed = await cli(['status'])
  assert.equal(resumed.task.id, task.id)
  assert.equal(resumed.expires, grant.expires)

  // This reader receives the assignment only. It derives each report anew
  // from name, year, tonnage and the requested document's paragraphs.
  const report = privateRun ? collection.report(task) : read(task)
  if (report.outcome === 'lead') leads++
  if (process.argv.at(-1) === '1') console.log(JSON.stringify({ task: task.id, report }))
  const result = await cli(report.share ? ['file', '--share'] : ['file'], report)
  assert.equal(result.outcome, report.outcome)
  assert(!receiptURLs.has(result.receipt), 'Duplicate receipt')
  receiptURLs.add(result.receipt)
  const { total, items } = await cli(['history'])
  assert.equal(total, iteration)
  assert(
    items.some((item) => item.receipt === result.receipt),
    'New receipt absent from history',
  )
  if (privateRun) {
    const fresh = await cli(['history', '--limit', '1', '--refresh'])
    assert.equal(fresh.items[0].review, 'Awaiting review')
    assert.equal(fresh.items[0].shared, false)
    assert(!JSON.stringify(fresh).includes(report.summary))
  }
  results.filed++
  if (result.reading?.matched) results.matched++
  if (result.reading?.sharedAtFiling) results.shared++
}

async function dashboard(page = 1) {
  const response = await worker.fetch(new Request(origin + '/api/impact?page=' + page), env)
  assert.equal(response.status, 200)
  return response.json()
}

const folder = mkdtempSync(join(tmpdir(), 'els-skill-'))
const clock = Date.now
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  // Select distinct open slugs from the public queue before filing. An
  // untargeted grant can include open-web searches outside the offline corpus.
  const slugs = collection?.slugs ?? []
  if (!privateRun)
    for (let page = 1; ; page++) {
      const list = await dashboard(page)
      slugs.push(...list.ships.filter((s) => s.status === 'open').map((s) => s.slug))
      if (page === list.pages) break
    }
  assert.equal(new Set(slugs).size, slugs.length)
  const count = Number(process.argv[privateRun ? 3 : 2] ?? slugs.length)
  assert(Number.isInteger(count) && count > 0 && count <= slugs.length)
  const users = Array.from({ length: Math.min(4, count) }, () => install(folder))
  // Four starts every 13 simulated minutes, below both rolling limits.
  let tick = clock() - 2 * 86400000
  Date.now = () => tick
  for (let i = 0; i < count; i += users.length) {
    const wave = slugs.slice(i, Math.min(count, i + users.length))
    const settled = await Promise.allSettled(
      wave.map((slug, j) => exercise(users[j], slug, i / users.length + 1)),
    )
    for (const run of settled) if (run.status === 'rejected') throw run.reason
    tick += 13 * 60000
    if (results.filed % 100 === 0) console.log('Verified', results.filed)
  }
  const history = new Set()
  for (const cli of users) {
    assert.equal((await cli(['status'])).active, false)
    const { total, items } = await cli(['history', '--limit', '1000'])
    assert.equal(total, items.length)
    for (const item of items) {
      assert(!history.has(item.receipt), 'Repeated receipt in local history')
      history.add(item.receipt)
    }
  }
  assert.deepEqual(history, receiptURLs)
  const { totals } = await dashboard()
  const rows = db
    .prepare(
      'SELECT count(*) issued,count(submitted) submitted,count(distinct task) tasks FROM donation_runs',
    )
    .get()
  for (const [name, total] of Object.entries({ ...rows, ...results })) {
    assert.equal(total, privateRun && ['matched', 'shared'].includes(name) ? 0 : count, name)
  }
  if (privateRun) assert.equal(totals.open, 804)
  else assert.equal(results.shared, slugs.length - totals.open)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
  console.log(JSON.stringify({ ...results, leads, unresolved: count - leads, users: users.length, totals }))
} finally {
  Date.now = clock
  server.close()
  server.closeAllConnections()
  db.close()
  env.CATALOG.db.close()
  rmSync(folder, { recursive: true, force: true })
}
