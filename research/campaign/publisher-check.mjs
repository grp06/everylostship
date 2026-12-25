// Opt-in. Real first-party GETs. All app writes are in a disposable fixture.
// Search and filing already occurred in the field studies. Pin their public
// locators. The server does not take date, body, area or check result as input.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mock } from 'node:test'
import { environment } from '../../tests/campaign-kit.js'
if (process.argv[2] !== '--live') throw Error('Requires --live and a local index')
const file = (name) => JSON.parse(readFileSync(new URL(name + '.json', import.meta.url)))
const jobs = file('inquiry-followup')
  .filter((row) => row.fields?.['occurrence.date'])
  .map(({ key, url, fields }) => ({
    key,
    url,
    fields,
    section: 'occurrence',
    upstream: 'https://www.gov.uk/api/content' + new URL(url).pathname,
  }))
const sanctuary = 'https://thunderbay.noaa.gov/shipwrecks/william_h_stevens.html'
jobs.push({
  key: file('lakes').explore[2],
  url: sanctuary,
  upstream: sanctuary,
  section: 'wrecked',
  fields: { 'sanctuary.date': '1863-11-15' },
})
assert.equal(jobs.length, 7)
const f = globalThis.fetch
let used = 0,
  passed = 0,
  failures = 0,
  stops = 0
const cleanup = []
const { articles, call, brief, start, owner, awards, verify, rows } = await environment({
  mock,
  after: (x) => cleanup.push(x),
})
try {
  const spectator = await owner(889)
  for (const [i, job] of jobs.entries()) {
    const { key, url, upstream, fields, section } = job
    const state = { index: i, key }
    articles.set(upstream, async (o) => {
      assert.equal(o?.redirect, 'manual')
      assert.equal(o?.headers?.Authorization, undefined)
      used++
      const r = await f(upstream, o)
      state.http ??= []
      state.http.push(r.status)
      return r
    })
    try {
      const a = await start(130 + i, { key })
      const b = { url, section }
      const entry = await a.file(b)
      assert.equal((await a.file(b)).id, entry.id)
      assert.equal(entry.counted, true)
      state.priorFields = Object.keys(fields).length
      state.currentFields = Object.keys(entry.signals).length
      assert.ok(Object.entries(fields).every(([k, v]) => entry.signals[k] === v))
      const old = awards()
      const before = (await brief(key)).revision
      const checked = await call('campaign/check', spectator, { id: entry.id })
      state.outcome = checked.result
      assert.equal(checked.result, 'same')
      assert.deepEqual(awards(), old)
      const now = await brief(key)
      assert.equal(now.revision, before)
      assert.equal(now.checked, 1)
      assert.equal(now.citations[0].recheck.result, 'same')
      assert.equal(
        rows(
          'select r.quote=c.proof ok from campaign_rechecks c join campaign_receipts r on r.note=c.item where r.note=?',
          entry.id,
        )[0].ok,
        1,
      )
      await call('campaign/check', spectator, { id: entry.id }, 409)
      assert.equal(state.http.length, 2)
      verify()
      passed++
    } catch (err) {
      failures++
      state.failure = String(err.message).split('\n')[0].slice(0, 104)
    }
    console.log(JSON.stringify(state))
    if (!i && failures) {
      stops++
      break
    }
    if (i < jobs.length - 1) await new Promise((ok) => setTimeout(ok, 650))
  }
} finally {
  for (const fn of cleanup.reverse()) await fn()
  mock.restoreAll()
}
console.log(JSON.stringify({ assigned: jobs.length, passed, failures, stops, used }))
assert.equal(passed, jobs.length)
