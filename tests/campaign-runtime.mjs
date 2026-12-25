// Offline rehearsal through the release entry point and workerd's D1 bindings.
// Synthetic readers and upstream documents only. This file has no remote mode.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import { apply } from './google-d1.js'
import { fixture, seed, origin } from './staging-fixture.js'
import { mexico, quote, first, second, alternative, paper, journal, estimate } from './campaign-kit.js'
const require = createRequire(import.meta.url)
const localModule = (name) =>
  require(process.env.ELS_RUNTIME_MODULES ? resolve(process.env.ELS_RUNTIME_MODULES, name) : name)
const { Miniflare, convertV4MiniflareOptions } = localModule('miniflare')
const { buildSync } = localModule('esbuild')
const bundle = buildSync({
  entryPoints: ['worker/release.js'],
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  bundle: true,
  write: false,
  logLevel: 'silent',
})
const tmpl = fixture()
const { DB: unused, CATALOG, ASSETS, ...bindings } = tmpl
// Only offline fixtures can receive an extraction request. Use a stable
// acquisition date so the first-party handoff is immediately due.
const extractorURL = 'https://api.parallel.ai/v1/extract'
const copyDay = '2009-06-11'
const mirrorURL = 'https://www.nps.gov/articles/archive/tally.html'
const documents = new Map([
  [paper, first],
  [journal, second],
  [estimate, alternative],
])
const windowSize = Number(process.env.TEST_CONCURRENCY || 12)
const people = Number(process.env.TEST_READERS || 50)
assert.ok(Number.isInteger(people) && people >= 4 && people <= 1000)
assert.ok(Number.isInteger(windowSize) && windowSize >= 1 && windowSize <= 100)
let calls = 0,
  retrievals = 0
const metrics = {}
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: '127.0.0.1',
    workers: [
      {
        modules: true,
        script: bundle.outputFiles[0].text,
        compatibilityDate: '2026-05-01',
        d1Databases: ['DB', 'CATALOG', 'DOCUMENT_INDEX'],
        bindings: { ...bindings, PARALLEL_API_KEY: 'only-local', PARALLEL_DAILY_LIMIT: '12' },
        serviceBindings: { ASSETS: async () => new Response('offline') },
        async outboundService(req) {
          if (req.url === extractorURL) {
            const body = await req.json()
            assert.deepEqual(body.urls, [mirrorURL])
            return Response.json({
              results: [
                {
                  url: mirrorURL,
                  excerpts: [first],
                  full_content: first,
                  fetched_at: copyDay + 'T00:00:00Z',
                },
              ],
            })
          }
          if (!documents.has(req.url)) return new Response('No additional fixture', { status: 404 })
          retrievals++
          return new Response('<html><main><p>' + documents.get(req.url) + '</p></main></html>', {
            headers: { 'content-type': 'text/html' },
          })
        },
      },
    ],
  }),
)
async function fill(db, table, rows) {
  if (!rows.length) return
  const n = Object.keys(rows[0]).length
  for (let i = 0; i < rows.length;) {
    const slice = rows.slice(i, (i += Math.floor(96 / n)))
    const params = slice.map(() => '(' + Array(n).fill('?').join(',') + ')').join(',')
    await db
      .prepare('INSERT INTO ' + table + ' VALUES ' + params)
      .bind(...slice.flatMap((r) => Object.values(r)))
      .run()
  }
}
async function loadLibrary(lib) {
  // Foreign-key complete subset of the pinned local index. Keep all priority
  // jobs so allocation is exercised against a real deck, including namesakes.
  const archive = new DatabaseSync('index.sqlite', { readOnly: true })
  const schema = readFileSync('research/documents/schema.sql', 'utf8').replace(/^\s*--.*$/gm, '')
  for (const sql of schema.split(';')) if (sql.trim()) await lib.prepare(sql.trim()).run()
  try {
    archive.exec(`CREATE TEMP TABLE ids AS SELECT subject id FROM opportunity WHERE priority='A' UNION SELECT related FROM opportunity WHERE priority='A' AND related IS NOT NULL;
    CREATE TEMP TABLE refs AS SELECT DISTINCT edition FROM citation WHERE subject IN ids UNION SELECT DISTINCT edition FROM interpretation WHERE subject IN ids;`)
    const tables = {
      collection: '',
      document: 'WHERE id IN (SELECT document FROM edition WHERE id IN refs)',
      edition: 'WHERE id IN refs',
      representation: 'WHERE edition IN refs',
      leaf: 'WHERE edition IN refs',
      subject: 'WHERE id IN ids',
      citation: 'WHERE subject IN ids',
      interpretation: 'WHERE subject IN ids',
      connection: 'WHERE case_id IN ids AND candidate IN ids',
      totals: 'WHERE edition IN refs',
      prompt: '',
      opportunity: "WHERE priority='A'",
      snapshot: '',
    }
    for (const [table, filter] of Object.entries(tables))
      await fill(lib, table, archive.prepare('SELECT * FROM ' + table + ' ' + filter).all())
    assert.equal((await lib.prepare('SELECT count(*) n FROM opportunity').first()).n, 877)
    assert.deepEqual((await lib.prepare('pragma foreign_key_check').all()).results, [])
  } finally {
    archive.close()
  }
}
const fixtures = []
const range = (n) => Array.from({ length: n }, (_, i) => i)
async function pool(list, work, width = windowSize) {
  const values = new Array(list.length)
  let at = 0,
    bad
  await Promise.all(
    range(Math.min(width, list.length)).map(async () => {
      while (at < list.length && !bad) {
        const k = at++
        try {
          values[k] = await work(list[k], k)
        } catch (e) {
          bad = e
        }
      }
    }),
  )
  if (bad) throw bad
  return values
}
async function call(path, auth = {}, value = undefined, code = 200) {
  const start = performance.now()
  if (!Object.keys(auth).length && !path.startsWith('campaign/queue')) auth = { cookie: fixtures[0].cookie }
  const r = await mf.dispatchFetch(origin + '/api/' + path, {
    headers: { ...auth, ...(value ? { origin, 'content-type': 'application/json' } : {}) },
    method: value ? 'POST' : 'GET',
    body: value ? JSON.stringify(value) : undefined,
  })
  const d = await r.json()
  ;(metrics[path.split('?')[0]] ||= []).push(performance.now() - start)
  calls++
  if (r.status !== code)
    throw Error(
      path.split('?')[0] + ' expected ' + code + ', got ' + r.status + ' ' + (d.error || 'unexpected status'),
    )
  assert.match(r.headers.get('cache-control'), /no-store/)
  return d
}
const issue = async (owner, settings = {}) => {
  const session = await call('campaign/start', owner, { share: true, limit: 1, ...settings }, 201)
  const grant = { authorization: 'Bearer ' + session.key }
  return { id: session.id, grant, owner }
}
const next = (run) => call('next', run.grant, {})
const answer = (run, reading, code) =>
  call('campaign/file', run.grant, { ...run.plan.file.required, ...reading }, code)
const stop = (run) => call('stop', run.owner, { id: run.id })
const show = (run, share) => call('campaign/share', run.owner, { id: run.item, share })
const brief = () => call('campaign/brief?key=' + mexico)
const measures = () => {
  const summary = {}
  for (const [k, x] of Object.entries(metrics)) {
    x.sort((a, b) => a - b)
    const read = (q) => Math.round(x[Math.min(x.length - 1, Math.ceil(q * x.length) - 1)])
    summary[k] = { calls: x.length, median: read(0.5), p95: read(0.95), max: read(1) }
  }
  return summary
}
try {
  const db = await mf.getD1Database('DB'),
    lib = await mf.getD1Database('DOCUMENT_INDEX')
  const all = async (sql) => (await db.prepare(sql).all()).results
  const n = async (sql) => (await db.prepare('select count(*) n from ' + sql).first()).n
  fixtures.length = 0
  for (const file of [
    'schema',
    'coast',
    'research',
    'accounts',
    'discovery',
    'recognition',
    'peer',
    'campaign',
    'campaign-feed',
    'campaign-intake',
    'campaign-references',
    'campaign-joint',
    'campaign-checks',
    'campaign-roots',
    'campaign-lookup',
    'ops',
  ])
    if (file === 'ops') {
      const commands = readFileSync('worker/ops.sql', 'utf8')
        .replace(/^\s*--.*$/gm, '')
        .replace(/;\s*END;/g, '``')
      for (const part of commands.split(/;|(?<=``)/)) {
        if (part.trim()) await db.prepare(part.replace('``', '; END;')).run()
      }
    } else await apply(db, 'worker/' + file + '.sql')
  const target = people + 8
  for (const i of range(target)) fixtures.push(await seed(tmpl, i))
  for (const t of ['people', 'google_accounts', 'web_sessions', 'ops_roles'])
    await fill(db, t, unused.db.prepare('select * from ' + t).all())
  await loadLibrary(lib)
  console.log('loaded catalog, accounts and migrations')
  const sample = fixtures.slice(people)
  await call('campaign/queue', {}, undefined, 401)
  const begun = performance.now()
  const hot = await pool(sample, (auth) => issue(auth, { key: mexico }))
  const plans = await pool(hot, next, hot.length)
  const assigned = hot.map((h, i) => ({ ...h, plan: plans[i] })).filter((x) => x.plan.file)
  assert.equal(assigned.length, 3)
  assert.equal(new Set(assigned.map((v) => v.plan.route)).size, 3)
  assert.equal(plans.filter((p) => p.busy).length, hot.length - 3)
  await pool(assigned, async (r) => assert.equal((await next(r)).assignment, r.plan.assignment))
  const report = async (s, source) => {
    const reply = await answer(s, source)
    s.item = reply.id
    assert.ok(reply.visible && reply.counted)
    return reply
  }
  const [a, b, c] = assigned
  const replay = await pool(range(50), () => answer(a, quote()), Math.min(windowSize * 2, 50))
  assert.equal(new Set(replay.map((x) => x.id)).size, 1)
  assert.equal(replay.filter((x) => !x.replay).length, 1)
  a.item = replay[0].id
  assert.equal(await n('campaign_reports'), 1)
  assert.equal(retrievals, 1)
  assert.equal(await n('campaign_intake'), 0)
  await answer(a, { outcome: 'blocked' }, 409)
  assert.equal((await brief()).checked, 1)
  await report(b, quote(journal, second))
  await report(c, quote(estimate, alternative))
  assert.ok((await brief()).disputed)
  const points = async () =>
    await all("select rule,points,item from recognition_awards where slot glob 'campaign:*' order by slot")
  const before = await points()
  assert.equal(before.length, 2)
  await show(c, false)
  assert.equal((await brief()).disputed, false)
  assert.equal((await points()).length, 2)
  // After the response returns, every new reader must see the new version.
  const stable = async (shared) => {
    const r = await brief()
    assert.equal(r.disputed, shared)
    assert.equal(r.backed, !shared)
    assert.equal(r.joint.length, shared ? 2 : 1)
    assert.equal(r.joint[0].state, shared ? 'disputed' : 'corroborated')
    assert.deepEqual(r.joint[0].evidence.sort(), [a.item, b.item].sort())
    assert.equal(JSON.stringify(r.joint).includes(c.item), shared)
    assert.equal(r.citations.length, shared ? 3 : 2)
    assert.equal(JSON.stringify(r).includes(estimate), shared)
    assert.equal((await points()).length, 2)
    assert.equal(Boolean((await call('campaign/recent')).records[0].disputed), shared)
  }
  await stable(false)
  await show(c, true)
  await stable(true)
  // Observe an actual race. A single brief batch cannot mix revision counts,
  // the set of eligible citations, a live disagreement and its two votes.
  const race = await pool(
    range(15),
    async (_, i) => {
      if (i === 4) return show(c, false)
      if (i === 10) return show(c, true)
      const view = await brief()
      assert.equal(view.sourceCount, view.citations.length)
      assert.equal(view.backed, !view.disputed)
      assert.ok(view.joint.every((x) => x.state === (view.disputed ? 'disputed' : 'corroborated')))
      for (const pair of view.joint) {
        assert.equal(pair.evidence.length, Math.min(pair.support, 2))
        for (const id of pair.evidence) {
          const source = view.citations.find((c) => c.id === id)
          assert.ok(source?.checked)
          assert.equal(source.claims[pair.field], pair.area)
          assert.equal(source.claims[pair.stage + '.date'], pair.day)
        }
      }
      assert.equal(
        view.disputed,
        view.citations.some((x) => x.url === estimate),
      )
      assert.equal(view.citations.filter((x) => x.checked).length, view.checked)
      const typed = view.fields.find((f) => f.field.endsWith('.date'))
      assert.equal(typed.state === 'disputed', view.disputed)
      return view.revision
    },
    15,
  )
  assert.ok(race.filter(Number.isInteger).length >= 13)
  await show(c, true)
  await stable(true)
  // One publisher observation, made in the actual Worker under contention.
  // Every racing request either acquires the one document lease or observes
  // it and leaves the evidence untouched. None propose an alternate value.
  const hitsBefore = retrievals
  documents.set(paper, alternative)
  const results = await Promise.all(
    range(50).map(async (_, i) => {
      const response = await mf.dispatchFetch(origin + '/api/campaign/check', {
        headers: { ...sample[i % sample.length], origin, 'content-type': 'application/json' },
        method: 'POST',
        body: JSON.stringify({ id: a.item }),
      })
      const result = await response.json()
      assert.ok([200, 409].includes(response.status), JSON.stringify(result))
      return result.result || 'busy'
    }),
  )
  assert.equal(results.filter((x) => x === 'changed').length, 1)
  assert.equal(results.filter((x) => x === 'busy').length, 49)
  assert.equal(retrievals - hitsBefore, 1)
  const amended = await brief()
  assert.equal(amended.citations.find((c) => c.id === a.item).status, 'source changed')
  assert.equal(amended.checked, 2)
  // The other two accounts now report different days and locations.
  assert.equal(amended.joint.length, 2)
  assert.ok(
    amended.joint.every((p) => p.support === 1 && p.state === 'disputed' && !p.evidence.includes(a.item)),
  )
  assert.equal(amended.backed, false)
  assert.equal(amended.disputed, true)
  assert.equal(await n('campaign_reopening'), 0)
  assert.equal(await n('campaign_rechecks'), 1)
  assert.equal(
    (await points()).some((x) => x.item === a.item),
    false,
  )
  assert.equal(
    await n("recognition_ledger WHERE item='" + a.item + "' AND cause='source_changed' AND delta<0"),
    1,
  )
  documents.set(paper, first)
  await pool(assigned, (s) => show(s, false))
  assert.equal((await brief()).sourceCount, 0)
  assert.deepEqual(await points(), [])
  await pool(hot, stop)
  console.log('hot subject, replay, revision, withdrawal and points passed')
  await db.prepare('UPDATE ops_limits SET daily=12 WHERE id=1').run()
  const synthetic = await issue(sample[4], { key: mexico, blind: true, checkSources: true })
  synthetic.plan = await next(synthetic)
  const duplicate = await report(synthetic, quote(mirrorURL))
  assert.equal(duplicate.method, 'parallel')
  assert.equal(duplicate.snapshotDay, copyDay)
  assert.equal((await brief()).citations[0].snapshotDay, copyDay)
  assert.equal((await brief()).citations[0].canCheck, true)
  await stop(synthetic)
  // The second primary publisher changes the assignment to an open
  // handoff. Let workerd's real HTML reader observe a definite contradiction.
  const other = await issue(sample[5], { key: mexico, blind: true })
  other.plan = await next(other)
  await report(other, quote(journal, second))
  await stop(other)
  assert.equal((await brief()).backed, true)
  documents.set(mirrorURL, alternative)
  const follow = await issue(sample[6], { key: mexico })
  await next(follow)
  const updated = (await brief()).citations.find((r) => r.id === duplicate.id)
  assert.equal(updated.recheck.result, 'changed')
  assert.equal(updated.checked, false)
  assert.equal((await brief()).backed, false)
  assert.equal(await n('campaign_rechecks'), 2)
  assert.equal(await n('source_checks'), 1)
  await stop(follow)
  await show(synthetic, false)
  await show(other, false)
  assert.deepEqual(await points(), [])
  assert.equal((await brief()).sourceCount, 0)
  await db.prepare('UPDATE ops_limits SET daily=0 WHERE id=1').run()
  console.log('copy age and source comparison on handoff passed')
  const crowd = fixtures.slice(0, people)
  const members = await pool(crowd, (owner, i) => issue(owner, { share: i % 5 !== 4 }))
  const requests = await pool(members, next)
  const active = members.map((m, i) => ({ ...m, plan: requests[i], i })).filter((m) => m.plan.file)
  const totals = await all(
    'SELECT question,count(*) n, count(distinct lane) lanes FROM campaign_live WHERE public=1 GROUP BY question',
  )
  assert.ok(
    totals.every((x) => x.n === 1 && x.lanes === 1),
    'automatic public assignments are unique even with contention',
  )
  assert.equal(
    totals.reduce((m, g) => m + g.n, 0),
    active.filter((x) => x.plan.share).length,
  )
  assert.equal(await n('campaign_live where public=0'), active.filter((x) => !x.plan.share).length)
  assert.equal(new Set(active.map((m) => m.plan.assignment)).size, active.length)
  assert.equal(active.length, people, 'no worker should starve while the queue has room')
  console.log('assignments', active.length, 'distinct public subjects', totals.length)
  const raced = active.filter((m) => m.plan.share).slice(0, 10)
  await pool(raced, async (m) => {
    const repeat = await next(m)
    assert.equal(repeat.assignment, m.plan.assignment)
    assert.equal(repeat.stamp, m.plan.stamp)
    assert.equal(repeat.path, m.plan.path)
  })
  assert.equal(await n('campaign_live'), active.length)
  const expired = active.filter((r) => r.i % 13 === 0)
  const killed = active.filter((r) => r.i % 13 === 1)
  const live = active.filter((r) => r.i % 13 >= 2)
  await pool(killed, async (r) => {
    await stop(r)
    await answer(r, { outcome: 'ocr' }, 401)
  })
  await pool(expired, async (r) => {
    await db
      .prepare('UPDATE campaign_assignments SET expires=? WHERE task=?')
      .bind(Date.now() - 1, r.plan.assignment)
      .run()
    await answer(r, { outcome: 'ocr' }, 409)
  })
  const notes = await pool(live, async (r) => {
    const body = { outcome: r.i % 2 ? 'ocr' : 'unclear' }
    const ack = await answer(r, body)
    assert.equal(ack.visible, r.plan.share)
    r.item = ack.id
    const retry = await answer(r, body)
    assert.equal(retry.replay, true)
    assert.equal(ack.id, retry.id)
    return r
  })
  assert.deepEqual(await points(), [])
  const publicN = notes.filter((r) => r.plan.share).length
  const privateN = notes.length - publicN
  assert.equal(await n('campaign_reports'), notes.length + 5)
  assert.equal(await n('campaign_activity'), publicN)
  assert.equal(await n('campaign_attempts'), notes.length)
  assert.deepEqual((await call('campaign/recent')).records, [])
  const selected = notes.filter((r) => !r.plan.share)
  await pool(selected.slice(0, 10), async (r) => {
    const view = await call('campaign/brief?key=' + r.plan.id)
    for (const s of [r.item, r.plan.stamp, r.plan.assignment, r.grant.authorization])
      assert.ok(!JSON.stringify(view).includes(s))
    const me = await call('campaign/me', r.owner, {})
    assert.equal(me.notes.length, 1)
    assert.equal(me.notes[0].id, r.item)
  })
  await pool(
    notes.filter((r) => r.plan.share),
    (r) => show(r, false),
  )
  assert.equal(await n('campaign_activity'), 0)
  assert.equal(await n('campaign_intake'), 0)
  assert.deepEqual((await call('campaign/recent')).records, [])
  assert.equal(await n('campaign_public'), 0)
  for (const table of ['recognition_dirty', 'recognition_refresh']) assert.equal(await n(table), 0)
  assert.deepEqual(await all('PRAGMA foreign_key_check'), [])
  assert.deepEqual(await all('SELECT * FROM recognition_entries EXCEPT SELECT * FROM recognition_inputs'), [])
  assert.deepEqual(await all('SELECT * FROM recognition_inputs EXCEPT SELECT * FROM recognition_entries'), [])
  assert.deepEqual(
    await all(
      'SELECT person,item,rule,sum(n) FROM (SELECT person,item,rule,delta n FROM recognition_ledger UNION ALL SELECT person,item,rule,-points FROM recognition_awards) GROUP BY person,item,rule HAVING sum(n)<>0',
    ),
    [],
  )
  // Bound read amplification on this fixed fixture, independent of host
  // speed. Include catalog lookups, hot-subject collisions and retries.
  const meter = await all(
    'select status,sum(hits) n,sum(reads) reads,sum(writes) writes from ops_metrics group by status',
  )
  const rowsRead = meter.reduce((n, s) => n + s.reads, 0)
  if (people >= 500) assert.ok(rowsRead < people * 5000, 'Campaign rehearsal read ' + rowsRead + ' rows')
  console.log(
    JSON.stringify({
      people,
      windowSize,
      calls,
      retrievals,
      elapsedSeconds: (performance.now() - begun) / 1000,
      publicN,
      privateN,
      expired: expired.length,
      revoked: killed.length,
      milliseconds: measures(),
      meter,
    }),
  )
} finally {
  await mf.dispose()
  unused.db.close()
  CATALOG.db.close()
}
