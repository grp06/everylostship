import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  environment,
  first,
  second,
  alternative,
  paper,
  journal,
  estimate,
  quote,
  claim,
} from './campaign-kit.js'

const scoped = 'https://www.rte.ie/archives/maritime/mexico'
const separated = 'The schooner Mexico ran aground on February 20, 1914.'
const area = 'The wooden schooner Mexico grounded in County Wexford in 1914.'
const place = 'County Wexford'
const date = '1914-02-20'

test('day and area support cannot be multiplied across documents. A correction revises the routing and exact source keys.', async (t) => {
  const { db, articles, brief, start, share, review, awards, rows, verify } = await environment(t)
  const backed = () => rows('select backed from campaign_progress')[0]?.backed
  const a = await start('initial')
  const f = await a.file(quote())
  assert.equal(f.counted, true)
  const b = await start('noarea')
  articles.set(journal, separated)
  const g = await b.file(quote(journal, separated))
  assert.equal(g.counted, true)
  const c = await start('noday')
  articles.set(estimate, area)
  const h = await c.file(quote(estimate, area))
  assert.equal(h.counted, false)
  let r = await brief()
  assert.equal(r.brief.focus, 'location')
  assert.equal(claim(r).state, 'corroborated')
  assert.equal(claim(r, 'grounding.region').state, 'one reading')
  assert.equal(r.outstanding, 'incident area')
  assert.equal(r.joint.length, 1)
  assert.deepEqual(r.joint[0], {
    stage: 'grounding',
    day: date,
    field: 'grounding.region',
    area: place,
    support: 1,
    state: 'one reading',
    evidence: [f.id],
  })
  assert.equal(backed(), 0)
  assert.equal(awards().length, 2)
  const d = await start('dated')
  assert.equal(d.plan.job, 'independent search')
  assert.doesNotMatch(JSON.stringify(d.plan), /County Wexford|1914-02-|February 20|vessel-grounding[.]htm/)
  articles.set(scoped, second)
  const z = await d.file(quote(scoped, second))
  assert.ok(z.counted)
  r = await brief()
  assert.equal(r.joint[0].support, 2)
  assert.equal(r.joint[0].state, 'corroborated')
  assert.deepEqual(r.joint[0].evidence.sort(), [f.id, z.id].sort())
  assert.equal(backed(), 1)
  const pending = await start('extend')
  assert.equal(pending.plan.job, 'extend')
  assert.equal(pending.plan.updatedBrief, undefined)
  assert.equal(awards().length, 2)
  const held = await review(z.id, 'decline', 0, 'wrong_event')
  assert.equal(backed(), 0)
  assert.deepEqual((await brief()).joint[0].evidence, [f.id])
  const current = await pending.next()
  assert.equal(current.assignment, pending.plan.assignment)
  assert.equal(current.revision, pending.plan.revision)
  assert.equal(current.updatedBrief, true)
  assert.equal(current.job, 'check')
  assert.equal(current.progress.checked, 2)
  // A public correction keeps a citation and its visible exclusion.
  // No typed signal, counted support or credit survives on that source.
  const declined = current.progress.citations.find((c) => c.id === z.id)
  assert.equal(declined.url, scoped)
  assert.deepEqual(declined.claims, {})
  assert.equal(declined.checked, false)
  assert.equal(declined.recognition, null)
  assert.equal(declined.eligibility, 'excluded')
  assert.equal((await pending.next()).updatedBrief, true)
  assert.equal(current.progress.revision, (await brief()).revision)
  await review(z.id, 'reopen', held.revision, 'review_error')
  assert.equal(backed(), 1)
  await share(a.auth, f.id, false)
  assert.equal(backed(), 0)
  r = await brief()
  assert.equal(r.joint[0].support, 1)
  assert.deepEqual(r.joint[0].evidence, [z.id])
  assert.equal(JSON.stringify(r).includes(f.id), false)
  const fresh = await start('retest')
  assert.equal(fresh.plan.job, 'independent search')
  await fresh.stop()
  await share(a.auth, f.id, true)
  assert.equal(backed(), 1)
  assert.equal((await brief()).joint[0].support, 2)
  const restored = await pending.next()
  assert.equal(restored.job, 'extend')
  assert.equal(restored.assignment, pending.plan.assignment)
  assert.equal(restored.revision, pending.plan.revision)
  assert.equal(restored.progress.revision, (await brief()).revision)
  db.exec("INSERT INTO recognition_refresh SELECT question,'verification' FROM campaign_cases")
  assert.equal(backed(), 1)
  verify()
})

test('salvage has a chronology but cannot answer a location or date question', async (t) => {
  const { articles, start, brief, rows } = await environment(t)
  for (const [u, line] of [
    [paper, 'On February 20, 1914, the schooner Mexico was salvaged off the coast of County Wexford.'],
    [journal, 'The schooner Mexico was raised in County Wexford on 20 February 1914.'],
  ]) {
    articles.set(u, line)
    assert.equal((await (await start(u === paper ? 'lift1' : 'lift2')).file(quote(u, line))).counted, true)
  }
  const r = await brief()
  assert.equal(claim(r, 'recovery.region').state, 'corroborated')
  assert.deepEqual(r.joint, [])
  assert.equal(r.outstanding, 'incident area')
  assert.equal(rows('select backed from campaign_progress')[0].backed, 0)
  assert.equal((await start('after')).plan.job, 'independent search')
})

test('conflicting stage claims cannot be presented as a settled dated location or move the question to extend', async (t) => {
  const { start, brief, share, rows } = await environment(t)
  const f = await (await start('one')).file(quote(paper, first))
  await (await start('two')).file(quote(journal, second))
  const c = await start('different')
  const d = await c.file(quote(estimate, alternative))
  assert.equal(d.counted, true)
  const r = await brief()
  assert.equal(r.disputed, true)
  assert.equal(r.joint.length, 2)
  assert.ok(r.joint.every((g) => g.state === 'disputed'))
  assert.ok(r.joint.some((g) => g.evidence.includes(f.id)))
  assert.equal(rows('select backed from campaign_progress')[0].backed, 0)
  await share(c.auth, d.id, false)
  assert.equal((await brief()).joint[0].state, 'corroborated')
  assert.equal(rows('select backed from campaign_progress')[0].backed, 1)
})

// Exercise the database rule with split fields even though only fully dated
// prose can vote at present. New transcription formats can carry fewer fields.
test('two projections can both agree from three items yet share only one dated pair', async (t) => {
  const { start, db, rows } = await environment(t)
  const a = await start('synthetic')
  await a.file(quote())
  db.exec('SAVEPOINT split')
  try {
    const question = rows('select question from campaign_progress')[0].question
    const extras = db.prepare(
      'insert into campaign_fields(question,item,field,value,person,counted,seq) values(?,?,?,?,?,1,?)',
    )
    const add = (i, key, v) => extras.run(question, 'other' + i, key, v, 'member' + i, i)
    const ready = () => rows('select ready from campaign_goal')[0].ready
    add(2, 'grounding.date', date)
    add(3, 'grounding.region', place)
    add(2, 'recovery.region', place)
    add(2, 'recovery.date', date)
    add(3, 'sinking.date', date)
    const record = await import('../worker/campaign-brief.js')
    const groups = rows(
      'select field,value,sum(counted) votes,count(*) n from campaign_fields group by field,value',
    )
    const pair = rows(
      'select stage,day,field,value,count(*) support from campaign_pairs group by field,day,value',
    )
    assert.equal(ready(), 0)
    assert.equal(pair.length, 1)
    const r = record.issueSummary({ focus: 'location' }, groups, [], pair)
    assert.equal(claim(r).state, 'corroborated')
    assert.equal(claim(r, 'grounding.region').state, 'corroborated')
    assert.equal(r.firstGap, 'same day and incident area')
    assert.equal(r.joint[0].state, 'one reading')
    assert.equal(r.joint[0].support, 1)
    assert.match(r.next, /grounding/)
    add(3, 'grounding.date', date)
    assert.equal(ready(), 1)
  } finally {
    db.exec('ROLLBACK TO split;RELEASE split')
  }
})

test('the assignment goal never substitutes metadata or recovery for a dated casualty', async (t) => {
  const { db, rows, start } = await environment(t)
  const a = await start('typed')
  await a.file(quote())
  db.exec('SAVEPOINT scoped')
  try {
    const question = rows('select question from campaign_progress')[0].question
    const add = db.prepare(
      'insert into campaign_fields(question,item,field,value,person,counted,seq) values(?,?,?,?,?,1,?)',
    )
    const focus = (name) => {
      db.prepare('update campaign_cases set focus=?').run(name)
      return rows('select ready from campaign_goal')[0].ready
    }
    db.exec('DROP TRIGGER campaign_case_fixed')
    for (let n = 2; n <= 3; n++) {
      for (const key of ['occurrence.date', 'recovery.date', 'recovery.region', 'occurrence.region'])
        add.run(question, 'sim' + n, key, key.endsWith('date') ? date : place, 'person' + n, n)
    }
    assert.equal(focus('date'), 0)
    assert.equal(focus('location'), 0)
    add.run(question, 'sim2', 'grounding.date', date, 'person2', 2)
    assert.equal(focus('date'), 1)
    assert.equal(focus('location'), 0)
    add.run(question, 'sim2', 'grounding.region', place, 'person2', 2)
    assert.equal(focus('location'), 1)
    for (const kind of ['identify', 'registration', 'namesakes', 'original', 'coverage'])
      assert.equal(focus(kind), 0)
  } finally {
    db.exec('ROLLBACK TO scoped;RELEASE scoped')
  }
})
test('a busy region cannot hide an older dispute and old rows are upgraded without changing public history', async (t) => {
  const { env, db, rows, start, call, brief, verify } = await environment(t)
  const a = await start('archivea')
  const b = await start('archiveb')
  await a.file(quote())
  await b.file(quote(estimate, alternative))
  assert.equal((await brief()).disputed, true)
  const before = await brief()

  try {
    db.exec(`DROP TRIGGER campaign_stage_check;
   UPDATE campaign_progress SET backed=3,updated=0;`)
    db.exec(readFileSync('worker/campaign-joint.sql', 'utf8'))
    assert.equal(rows('select backed from campaign_progress')[0].backed, 0)
    db.exec(readFileSync('worker/campaign-joint.sql', 'utf8'))
    assert.deepEqual(await brief(), before)

    db.exec(`CREATE TEMP TABLE elsewhere AS WITH RECURSIVE i(k) AS (VALUES(1) UNION ALL SELECT k+1 FROM i WHERE k<2025) SELECT 'elsewhere-'||k id FROM i;
     INSERT INTO coast_questions(id,place,prompt,first_year,last_year) SELECT id,'grid-library','fixture',1914,1914 FROM elsewhere;
     INSERT INTO campaign_progress SELECT id,1,1,0,0,0,0,999999 FROM elsewhere;`)
    const realNow = Date.now()
    const at = t.mock.method(Date, 'now', () => realNow)
    for (let minute = 0; minute < 90; minute += 30) {
      at.mock.mockImplementation(() => realNow + minute * 60000)
      const q = await call('campaign/queue?limit=20')
      const item = q.questions.find((x) => x.key === before.id)
      assert.ok(item)
      assert.equal(item.purpose, 'reconcile')
      assert.ok(q.questions.slice(0, 3).some((x) => x.citations === 0))
    }
    at.mock.restore()
    const ctx = {
      env,
      check: assert.ok,
      q: (sql, ...args) => env.DB.prepare(sql).bind(...args),
      digest: async () => '000001',
    }
    const { deckFor } = await import('../worker/campaign.js')
    const p = await deckFor(ctx, {}, 'someone')
    assert.equal(p[0].key, before.id)
    const people = rows('select distinct person from campaign_support')
    for (const x of people)
      assert.ok(!(await deckFor(ctx, {}, x.person)).some((row) => row.key === before.id))
  } finally {
    db.exec(
      "DELETE FROM campaign_progress WHERE question GLOB 'elsewhere-*'; DELETE FROM coast_questions WHERE id GLOB 'elsewhere-*'; DROP TABLE IF EXISTS elsewhere",
    )
    verify()
  }
})
