// Repeat the protocol test without authentication, external writes or inference.
// Optional live mode still uses a local worker and only reads approved archives.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import worker from '../worker/index.js'
import { database } from './local.js'
import { client } from './coast-flow.js'
import rows from '../research/field/replay.json' with { type: 'json' }

const live = process.argv.includes('--live')
const DB = database(),
  CATALOG = database()
for (const [name, file] of Object.entries({
  world: 'World.sqlite',
  atlasdb: 'Atlas.sqlite',
  pages: 'edition.sqlite',
})) {
  assert.ok(existsSync(file), 'Run from the full edition with ' + file)
  CATALOG.db.prepare('ATTACH DATABASE ? AS ' + name).run(file)
}
const env = { DB, CATALOG, WORLD_INDEX: true, PACKED: true, AUTH_MODE: 'legacy-test' }
const call = client((url, init) => worker.fetch(new Request(url, init), env))
const original = globalThis.fetch
const documents = new Map()
for (const { body } of rows) {
  if (body.reproduction || body.kind === 'fact')
    documents.set(body.url, (documents.get(body.url) || '') + '\n' + body.excerpt)
}
const cache = new Map()
globalThis.fetch = async (url, init) => {
  const uri = String(url)
  if (!live) {
    assert.ok(documents.has(uri), 'No fixture for this archive')
    return new Response(documents.get(uri))
  }
  // Only replay the specific fixed source list and the worker's archive redirects.
  const dest = new URL(uri)
  const mirror =
    dest.protocol === 'https:' &&
    /^(?:ia\d+\.(?:us\.)?|dn\d+\.ca\.)archive\.org$/.test(dest.hostname) &&
    /^\/\d+\/items\/HECCR1890\/19\d\d_djvu\.txt$/.test(dest.pathname)
  assert.ok(documents.has(uri) || mirror)
  if (!cache.has(uri)) {
    const res = await original(url, init)
    if (res.ok) {
      const reader = res.body.getReader()
      const chunks = []
      let size = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > 2000000) {
          await reader.cancel()
          throw Error('Archive exceeded size limit')
        }
        chunks.push(value)
      }
      cache.set(uri, { text: Buffer.concat(chunks), type: res.headers.get('content-type') })
    } else if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel()
      cache.set(uri, { redirect: res.headers.get('location'), status: res.status })
    } else return res
  }
  const { text, type, redirect, status } = cache.get(uri)
  if (status) return new Response(null, { status, headers: redirect ? { location: redirect } : {} })
  return new Response(text, { headers: { 'content-type': type } })
}
const count = { closed: 0, located: 0, passedOn: 0, inconclusive: 0, blocked: 0, matched: 0, private: 0 }
const join = async () => (await call('/api/join', null, {}, 201)).key
const summary = 'Check the original page and verify which row contains the stated evidence.'
async function shipCase({ ship, mode, body, expect }, owner) {
  const grant = await call('/api/start', owner, { ship, mode, minutes: 15, share: true }, 201)
  const task = await call('/api/next', grant.key, {})
  if (mode === 'blind') assert.equal(task.rechecks, undefined)
  else {
    assert.deepEqual(task.notebook, [])
    if (task.rechecks.length) count.passedOn++
    for (const pointer of task.rechecks) {
      assert.deepEqual(Object.keys(pointer).sort(), ['field', 'gap', 'record'])
      assert.ok(task.recheckTranscripts.includes(pointer.record))
    }
  }
  const report = {
    assignment: task.assignment,
    reasoning: summary,
    caveat: 'The annual return can merge neighboring rows.',
    ...body,
  }
  let receipt
  if (['inconclusive', 'transcript located'].includes(expect)) {
    receipt = await call('/api/report', grant.key, report)
    assert.equal(receipt.check, expect, ship + ' returned ' + receipt.check)
    if (expect === 'transcript located') count.located++
    else count.inconclusive++
  } else {
    const refusal = await call('/api/report', grant.key, report, 400)
    assert.equal(refusal.error, expect)
    count.blocked++
    receipt = await call('/api/report', grant.key, {
      assignment: task.assignment,
      reasoning: summary,
      verdict: 'inconclusive',
      gap: 'primary',
      attempted: 'casualty',
    })
  }
  assert.equal(receipt.recorded, true)
  assert.equal(receipt.points, 0)
  assert.equal(receipt.posted, false)
  count.closed++
}
async function areaCase({ scope, body, expect }, owner) {
  const index = await call('/api/atlas?' + new URLSearchParams(scope))
  assert.equal(index.totalRecords, 0)
  const start = (key, extra = {}) =>
    call('/api/coast/explore', key, { scope, minutes: 15, mode: 'explore', share: false, ...extra }, 201)
  const grant = await start(owner)
  const { assignment, question } = await call('/api/next', grant.key, {})
  const note = { assignment, reasoning: summary, retry: 'field-replay', ...body }
  const saved = await call('/api/notes', grant.key, note)
  assert.deepEqual(await call('/api/notes', grant.key, note), saved)
  assert.equal(saved.state, expect)
  assert.equal(saved.posted, false)
  assert.deepEqual(saved.reportBody, {
    assignment,
    outcome: expect === 'matched' ? 'found' : 'partial',
    gap: body.gap,
  })
  const closed = await call('/api/report', grant.key, saved.reportBody)
  assert.ok(closed.finished)
  const share = (share, status) => call('/api/coast/share', owner, { id: saved.id, share }, status)
  if (expect === 'matched') {
    assert.equal((await share(true)).posted, true)
    const other = await start(await join(), { mode: 'extend', join: question })
    const next = await call('/api/next', other.key, {})
    assert.ok(next.notes.some((n) => n.id === saved.id))
    assert.ok(!JSON.stringify(next).includes(body.excerpt))
    assert.equal((await share(false)).posted, false)
    count.matched++
  } else {
    await share(true, 409)
    count.private++
  }
  await call('/api/stop', owner, { id: grant.id })
  await call('/api/next', grant.key, {}, 401)
  count.closed++
}
try {
  for (const row of rows) await (row.ship ? shipCase : areaCase)(row, await join())
  assert.deepEqual(count, {
    closed: 50,
    located: 36,
    passedOn: 19,
    inconclusive: 2,
    blocked: 2,
    matched: 1,
    private: 9,
  })
  for (const view of ['coast_visible', 'coast_credit', 'notebook', 'claim_details'])
    assert.equal(DB.db.prepare('SELECT count(*) n FROM ' + view).get().n, 0)
  assert.deepEqual(DB.db.prepare('PRAGMA foreign_key_check').all(), [])
  console.log(live ? 'Live source replay' : 'Offline receipt replay', count)
} finally {
  globalThis.fetch = original
  DB.db.close()
  CATALOG.db.close()
}
