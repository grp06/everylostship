import assert from 'node:assert/strict'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { donate } from '../skills/every-lost-ship/scripts/donate.mjs'
import app from '../worker/production.js'
import { fixture } from './staging-fixture.js'

const mirren = 'saint-mirren-1917-c21655170585'
const shared = ['start', '--share', '--ship', mirren]
const target = 'ship/heathfield-1910-e840d1e83880/length'
const unresolved = JSON.stringify({
  outcome: 'unresolved',
  summary:
    'The two reports disagree on the ship’s length. Neither report explains the measurement endpoints.',
})
const reading = (task, check = false) =>
  JSON.stringify({
    outcome: 'lead',
    url: task.source,
    locator: 'Saint Mirren, 26 May 1917',
    summary: check
      ? 'The diary records 39 shells and describes the ship sinking under gunfire.'
      : 'The loss list records the 1,956 gross ton sailing ship as sunk by gunfire.',
    reading: check ? { method: 'gunfire' } : { method: 'gunfire', day: '1917-05-26' },
  })

// A real production entry point with in-memory databases. A fresh home represents
// a different donor, with independent consent, grants and receipt history.
function setup(t, dropReply) {
  const env = fixture()
  for (const key of ['STAGING_HOST', 'STAGE_KEY', 'OPS_KEY', 'ACCESS_EMAILS']) delete env[key]
  env.DOCUMENT_INDEX = env.CATALOG
  env.LIMIT = { limit: async () => ({ success: true }) }
  const previous = process.env.HOME
  const dir = mkdtempSync(join(tmpdir(), 'els-donate-'))
  const home = (name) => {
    process.env.HOME = join(dir, name)
  }
  home('first')
  t.after(() => {
    env.DB.db.close()
    env.CATALOG.db.close()
    if (previous === undefined) delete process.env.HOME
    else process.env.HOME = previous
    rmSync(dir, { recursive: true, force: true })
  })

  const requests = []
  const files = []
  const secrets = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const req = new Request(url, options)
    const { origin, pathname } = new URL(req.url)
    assert.equal(origin, 'https://everylostship.com')
    assert.equal(req.redirect, 'error')
    assert.equal(req.credentials, 'omit')
    assert(!req.headers.has('cookie'))
    const file = pathname === '/api/donate/file'
    assert.equal(req.headers.has('authorization'), file)
    requests.push(pathname)
    if (file) files.push(await req.clone().text())
    const res = await app.fetch(req, env)
    if (res.ok && (file || pathname === '/api/donate/start')) {
      const data = await res.clone().json()
      secrets.push(file ? data.claimCode : data.key)
      if (pathname === dropReply) {
        dropReply = null
        throw new Error('Connection dropped after commit')
      }
    }
    return res
  })
  const outputs = []
  t.after(() => {
    for (const secret of secrets)
      assert(!outputs.some((text) => text.includes(secret)), 'CLI output contained a credential')
  })
  const run = async (args, stdin) => {
    try {
      const output = await donate(args, stdin)
      outputs.push(JSON.stringify(output))
      return output
    } catch (error) {
      outputs.push(error.message)
      throw error
    }
  }
  return { home, run, requests, files, db: env.DB.db }
}

test('two donors contribute independently, see the change and can withdraw only their own reading', async (t) => {
  const { home, run, requests, files } = setup(t)
  const first = await run(shared)
  assert.equal(first.task.id, 'impact/' + mirren)
  assert.equal(first.share, true)
  assert(first.expires > Date.now())
  assert.deepEqual((await run(['status'])).task, first.task)
  await assert.rejects(run(['start']), /active/i)
  assert.equal(requests.filter((p) => p === '/api/donate/start').length, 1)
  await assert.rejects(run(['file'], reading(first.task)))
  const bodyOnly = JSON.stringify({ ...JSON.parse(reading(first.task)), share: true })
  await assert.rejects(run(['file'], bodyOnly))
  assert.equal(files.length, 0)
  const a = await run(['file', '--share'], reading(first.task))
  assert.deepEqual(a.reading, { matched: true, sharedAtFiling: true })
  const refresh = async () => (await run(['history', '--refresh'])).items[0]
  assert.equal((await refresh()).impact.status, 'single')

  home('second')
  assert.equal((await run(['history'])).total, 0)
  await assert.rejects(run(['withdraw', a.id]))
  assert(!requests.includes('/api/impact/withdraw'))
  const second = await run([...shared, '--check'])
  assert.equal(second.task.id, first.task.id + '/check')
  assert(!JSON.stringify(second).includes(first.task.source))
  const b = await run(['file', '--share'], reading(second.task, true))
  assert.notEqual(a.receipt, b.receipt)

  home('first')
  const updated = await refresh()
  assert.equal(updated.receipt, a.receipt)
  assert.equal(updated.impact.status, 'supported')
  assert.equal(updated.impact.added, true)
  await run(['withdraw', a.id])
  assert.equal((await run(['history'])).items[0].withdrawn, true)
  home('second')
  const remaining = await refresh()
  assert.equal(remaining.receipt, b.receipt)
  assert.equal(remaining.impact.status, 'single')
  assert.equal(remaining.impact.added, false)
})

test('a private follow-up stays private and a later donation keeps both receipts offline', async (t) => {
  const { run, db, requests, files } = setup(t)
  const first = await run(['start', '--target', target])
  assert.equal(first.task.id, target)
  assert.equal(first.share, false)
  await assert.rejects(run(['file', '--share'], unresolved))
  assert.equal(files.length, 0)
  const a = await run(['file'], unresolved)
  assert.equal(a.outcome, 'unresolved')
  assert.match(a.receipt, /^https:\/\/everylostship\.com\/donate\/receipt\/[a-f0-9]{32}$/)
  assert.equal(db.prepare('SELECT count(*) n FROM impact_readings').get().n, 0)

  const next = await run(shared)
  const b = await run(['file', '--share'], reading(next.task))
  const sent = requests.length
  const history = await run(['history'])
  assert.equal(requests.length, sent)
  assert.equal(history.total, 2)
  assert.deepEqual(new Set(history.items.map((row) => row.receipt)), new Set([a.receipt, b.receipt]))
  assert.equal(history.items.find((row) => row.receipt === a.receipt).shared, false)
  assert.equal(db.prepare('SELECT count(*) n FROM people').get().n, 0)
})

test('an interrupted start does not reserve another assignment', async (t) => {
  const { run, requests } = setup(t, '/api/donate/start')
  await assert.rejects(run(shared))
  assert.equal((await run(['status'])).uncertain, true)
  await assert.rejects(run(shared))
  assert.equal(requests.filter((p) => p === '/api/donate/start').length, 1)
})

test('a rejected date keeps the grant open for a private unresolved report', async (t) => {
  const { run, db, files } = setup(t)
  const { task } = await run(shared)
  await assert.rejects(run(['file', '--share'], reading(task).replace('1917-05-26', '1917-02-29')))
  assert.equal(files.length, 1)
  const status = await run(['status'])
  assert.equal(status.task.id, task.id)
  assert.equal(status.pending, false)
  const report = JSON.stringify({
    outcome: 'unresolved',
    summary: 'The loss date is illegible. Another edition of the same source might help.',
  })
  const receipt = await run(['file'], report)
  assert.equal(receipt.shared, false)
  assert.equal(db.prepare('SELECT count(*) n FROM impact_readings').get().n, 0)
})

test('losing a successful filing response allows only an identical retry and recovers withdrawal', async (t) => {
  const { run, db, files } = setup(t, '/api/donate/file')
  const first = await run(shared)
  await assert.rejects(run(['file', '--share'], reading(first.task)))
  const { id } = db.prepare('SELECT id FROM donation_runs WHERE submitted IS NOT NULL').get()
  await assert.rejects(run(['start']), /active/i)
  await assert.rejects(run(['file'], unresolved), /identical/i)
  assert.equal((await run(['status'])).pending, true)
  const result = await run(['file', '--share'], reading(first.task))
  assert.equal(result.receipt, 'https://everylostship.com/donate/receipt/' + id)
  assert.equal(files.length, 2)
  assert.equal(files[1], files[0])
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 1)
  assert.equal((await run(['history'])).total, 1)
  await run(['withdraw', result.id])
  assert.equal(db.prepare('SELECT reason FROM impact_readings WHERE receipt=?').get(id).reason, 'withdrawn')
})

test('review decisions stay distinct from publication and temporary access expires', async (t) => {
  const { run, db, requests } = setup(t)
  await run(['start', '--target', target])
  const report = await run(['file'], unresolved)
  const refresh = async () => (await run(['history', '--refresh'])).items[0]
  assert.equal((await refresh()).review, 'Awaiting review')
  db.prepare("UPDATE donation_runs SET reviewed='retain' WHERE id=?").run(report.id)
  const updated = await refresh()
  assert.equal(updated.review, 'Kept for further research')
  assert.equal(updated.shared, false)
  assert(!JSON.stringify(updated).includes('secret'))
  const state = join(process.env.HOME, '.every-lost-ship', 'guest.json')
  assert.equal(statSync(state).mode & 0o777, 0o600)
  assert(!readFileSync(state, 'utf8').includes(JSON.parse(unresolved).summary))
  const calls = requests.length
  t.mock.method(Date, 'now', () => Date.parse(report.filed) + 8 * 86400000)
  assert.equal((await refresh()).review, undefined)
  assert.equal(JSON.parse(readFileSync(state, 'utf8')).receipts[0].access, undefined)
  assert.equal(requests.length, calls)
  assert.equal((await run(['history', '--since', report.filed.slice(0, 10)])).total, 1)
  assert.equal((await run(['history', '--since', new Date(Date.now()).toISOString().slice(0, 10)])).total, 0)
  await assert.rejects(run(['history', '--since', '2026-02-29']))
})

test('an interrupted helper releases a stale reservation without starting twice', async (t) => {
  const { run, requests } = setup(t)
  const { task, expires } = await run(shared)
  const dir = join(process.env.HOME, '.every-lost-ship')
  const lock = join(dir, 'guest.json.lock')
  mkdirSync(lock, { mode: 0o700 })
  writeFileSync(join(lock, String(process.pid)), '')
  await assert.rejects(run(['start']), /busy/)
  rmSync(lock, { recursive: true })
  mkdirSync(lock, { mode: 0o700 })
  // No process on this system has this PID.
  writeFileSync(join(lock, '2147483647'), '')
  assert.equal((await run(['status'])).task.id, task.id)
  t.mock.method(Date, 'now', () => expires + 1)
  assert.equal((await run(['status'])).expired, true)
  assert(!readFileSync(join(dir, 'guest.json'), 'utf8').includes('els_d_'))
  await assert.rejects(run(['file'], unresolved))
  assert.deepEqual(requests, ['/api/donate/start'])
})

test('publicly readable or linked receipt files stop before network access', async (t) => {
  const { run, home, requests } = setup(t)
  await run(shared)
  const dir = join(process.env.HOME, '.every-lost-ship')
  chmodSync(join(dir, 'guest.json'), 0o644)
  await assert.rejects(run(['status']), /permissions/)
  home('linked')
  mkdirSync(process.env.HOME, { recursive: true })
  symlinkSync(dir, join(process.env.HOME, '.every-lost-ship'))
  await assert.rejects(run(['start']), /permissions/)
  assert.equal(requests.length, 1)
})

test('returning donors get a different ship instead of a check on their own reading', async (t) => {
  const { run, requests } = setup(t)
  const first = await run(shared)
  await run(['file', '--share'], reading(first.task))
  await assert.rejects(run(shared), /Already researched/)
  await assert.rejects(run(['start', '--share', '--check']), /No fresh/)
  const next = await run(['start', '--share'])
  assert.notEqual(next.task.slug, first.task.slug)
  assert.equal(requests.filter((p) => p === '/api/donate/start').length, 2)
  assert((await run(['stop'])).stopped)
  assert.equal((await run(['status'])).active, false)
})
