import test from 'node:test'
import { environment } from './campaign-kit.js'
import assert from 'node:assert/strict'
import { rankQuestions } from '../worker/campaign.js'
import { questionID } from '../worker/campaign-index.js'
const conflict = { disputed: 1 },
  independent = { checked: 1 },
  lead = { citations: 1 },
  coverage = { attempts: 1, citations: 0 },
  backed = { checked: 1, backed: 1 }
function deck(...inputs) {
  const rows = [],
    p = new Map()
  for (const [count, state] of inputs) {
    for (let j = 0; j < count; j++) {
      const key = 'record-row-' + rows.length
      if (state) p.set(questionID(key), state)
      rows.push({ key })
    }
  }
  return { rows, p, kind: (r) => p.get(questionID(r.key)) }
}

test('a full public page never loses a smaller queue to a larger one, regardless of clock phase', () => {
  const { rows, p, kind } = deck([370, lead], [400, independent], [320, null], [2, conflict], [108, backed])
  const order = [conflict, independent, undefined, lead]
  for (const n of [0, 1, 2, 3, 11, 79, 127, 1024, 88888, 0xffffff]) {
    const all = rankQuestions(rows, p, n, false)
    assert.equal(all.length, 1200)
    assert.equal(new Set(all).size, rows.length)
    assert.deepEqual(all.slice(0, 4).map(kind), order)
    assert.deepEqual(all.slice(4, 8).map(kind), order)
    assert.equal(
      all.findIndex((r) => kind(r) === backed),
      1092,
    )
  }
})
test('rotating readers can reach every first choice even with even-sized lanes', () => {
  for (const mix of [
    [
      [4, lead],
      [2, null],
      [8, independent],
      [3, conflict],
    ],
    [
      [4, lead],
      [6, null],
    ],
    [[5, backed]],
    [
      [4, null],
      [9, coverage],
    ],
    [],
    [[1, independent]],
  ]) {
    const { rows, p } = deck(...mix)
    const next = new Set()
    for (let n = 0; n < 200; n++) {
      const all = rankQuestions(rows, p, n, true)
      assert.equal(new Set(all).size, rows.length)
      if (all.length) next.add(all[0])
    }
    assert.equal(next.size, rows.length)
  }
})
test('public attempts alone cannot push the record up or reorder other records', () => {
  const { rows, p } = deck([90], [6, independent], [34, lead])
  const more = new Map(p)
  for (const r of rows.slice(0, 75)) more.set(questionID(r.key), { ...coverage, attempts: 3000 })
  for (let n = 0; n < 20; n++)
    for (let personal of [true, false]) {
      assert.deepEqual(rankQuestions(rows, p, n, personal), rankQuestions(rows, more, n, personal))
    }
})

test('a new contributor has a chance to reopen even a solitary public lead', () => {
  const { rows, p, kind } = deck([899, null], [1, lead])
  for (const n of [0, 1, 10, 11, 74, 75, 84, 91, 999, 0xffffff]) {
    const a = rankQuestions(rows, p, n, true)
    assert.equal(kind(a[0]), n % 2 ? lead : undefined)
    assert.ok(a.slice(0, 3).some((row) => kind(row) === lead))
  }
})

test('overlapping updates prevent an automatic claim on the first three questions without consuming a turn or exposing another grant', async (t) => {
  const { db, begin, owner, n, rows, verify } = await environment(t)
  const volunteer = await begin(await owner('refresh'), { key: undefined, area: 'Ireland', limit: 2 })
  // Emulate a burst in which other readers win three consecutive candidates.
  // The trigger only blocks the actual atomic insert, never writes a lease.
  db.exec(`CREATE TABLE contention(key TEXT PRIMARY KEY);
 CREATE TRIGGER deck_busy BEFORE INSERT ON coast_tasks
 WHEN (SELECT count(*) FROM contention) < 3 OR EXISTS (SELECT 1 FROM contention WHERE key=NEW.question)
 BEGIN
   INSERT OR IGNORE INTO contention VALUES(NEW.question);
   SELECT RAISE(IGNORE);
 END`)
  const plan = await volunteer.next()
  assert.equal(n('contention'), 3)
  assert.ok(plan.file)
  assert.equal(n('coast_tasks'), 1)
  assert.equal(n('campaign_live'), 1)
  assert.equal(n('campaign_assignments'), 1)
  assert.equal(n('campaign_intake'), 0)
  assert.equal(n('source_checks'), 0)
  assert.equal(n('campaign_rechecks'), 0)
  assert.equal(n('campaign_live', 'question IN (SELECT key FROM contention)'), 0)
  assert.equal((await volunteer.next()).assignment, plan.assignment)
  assert.equal(n('coast_tasks'), 1)
  assert.equal(n('campaign_reports'), 0)
  await volunteer.submit(plan, { outcome: 'unclear' })
  const later = await volunteer.next()
  assert.ok(later.file)
  assert.notEqual(later.assignment, plan.assignment)
  const prev = rows('select question from coast_tasks')
  assert.notEqual(prev[0].question, prev[1].question)
  assert.equal(n('campaign_assignments'), 2)
  assert.equal(n('campaign_live'), 1)
  assert.equal(n('campaign_reports'), 1)
  await volunteer.stop()
  assert.equal(n('campaign_live'), 0)
  verify()
})

test('fifty readers see the same two public choices while other questions remain available', async (t) => {
  const { env, begin, n, owner, rows } = await environment(t)
  const volunteers = []
  for (let i = 0; i < 50; i++)
    volunteers.push(await begin(await owner('shared-' + i), { area: 'Ireland', limit: 1 }))
  const batch = env.DB.batch.bind(env.DB)
  // Simulate an identical read snapshot for the first two candidates. The
  // actual lease still goes through the real SQL constraint and application.
  let stale = 0
  t.mock.method(env.DB, 'batch', (qs) => {
    const results = batch(qs)
    if (qs.length === 4 && results[0]?.results && stale < volunteers.length) {
      results[0].results = []
      stale++
    }
    return results
  })
  const tasks = await Promise.all(volunteers.map((v) => v.next()))
  assert.equal(stale, 50)
  assert.equal(tasks.filter((x) => x.file).length, 50)
  assert.equal(n('campaign_live', 'public'), 50)
  assert.equal(n('coast_tasks'), 50)
  assert.equal(rows('SELECT DISTINCT question FROM campaign_live').length, 50)
  assert.equal(n('source_checks'), 0)
  const same = await Promise.all(Array.from({ length: 10 }, () => volunteers[0].next()))
  assert.ok(same.every((answer) => answer.assignment === tasks[0].assignment))
  assert.equal(n('coast_tasks'), 50)
})
