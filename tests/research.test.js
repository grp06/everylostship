import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker from '../worker/index.js'
import { client, documents, owner, initial, recovery, link, book } from './coast-flow.js'

function setup(t) {
  const DB = database(),
    sources = new Map(documents)
  t.after(() => {
    assert.deepEqual(DB.db.prepare('PRAGMA foreign_key_check').all(), [])
    DB.db.close()
  })
  t.mock.method(
    globalThis,
    'fetch',
    async (url) => new Response(sources.get(url) || '', { status: sources.has(url) ? 200 : 404 }),
  )
  const call = client((url, init) => worker.fetch(new Request(url, init), { DB }))
  return { DB, call, sources }
}
test('two unnamed barges on one day are distinct observations even in the same series', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true })
  for (const [i, excerpt] of [
    'An unnamed barge laden with fruit grounded at Cocoa Beach on October 7, 2012.',
    'A second barge carrying lumber ran aground off Cocoa Beach on 7 October 2012.',
  ].entries()) {
    const url = 'https://www.thegazette.co.uk/notice/2222' + i
    sources.set(url, excerpt)
    const result = await a.save({ ...initial, url, excerpt, retry: 'two-ships-' + i })
    assert.equal(result.posted, true)
  }
  assert.equal((await call(book)).notes.length, 2)
})
test('negative outcomes and a report from the wrong town cannot become observations', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true })
  for (const [i, excerpt] of [
    'The Cocoa Beach newspaper reported on October 8, 2012 that a barge grounded in Miami.',
    'The barge was never refloated after the storm at Cocoa Beach on October 9, 2012.',
  ].entries()) {
    const note = i ? recovery : initial
    sources.set(note.url, excerpt)
    const result = await a.save({ ...note, excerpt })
    assert.equal(result.posted, false)
    await a.share(result.id, true, 409)
  }
  assert.equal((await call(book)).notes.length, 0)
})
test('a substantive comparison survives twenty dead ends and account verification never changes progress', async (t) => {
  const { call, DB } = setup(t)
  const a = await owner(call, { share: true }),
    b = await owner(call, { share: true })
  const first = await a.save(initial),
    second = await b.save(recovery)
  const edge = await b.save(link(first.id, second.id))
  await a.close()
  await b.close()
  const base = (await call(book)).progress
  assert.equal(base.find((p) => p.question === 'cb-barge').advanced, 1)
  DB.db.exec('UPDATE people SET github_id=rowid')
  assert.deepEqual((await call(book)).progress, base)
  for (let i = 0; i < 20; i++) {
    const person = await owner(call, { share: true })
    await person.save({
      kind: 'attempt',
      outcome: 'inaccessible',
      gap: 'dates',
      reasoning: 'Scan was inaccessible this week.',
      retry: 'retry-test',
    })
    await person.close('inaccessible')
  }
  const next = await owner(call, { mode: 'extend' })
  assert.ok(next.brief.notes.some((n) => n.id === edge.id))
  assert.ok(next.brief.coverage.length)
})

import { investigation, post, cargo, alternative, request, areaBook, find } from './research-flow.js'

test('team investigation, ranked handoff, dependent task, conflict, search and withdrawal', async (t) => {
  const { call, sources, DB } = setup(t)
  const verify = async (key, number) => {
    DB.db
      .prepare('UPDATE people SET github_id=? WHERE id=?')
      .run(number, (await call('/api/me', key, {})).challenge.split('/').at(-1))
  }
  await investigation(call, sources, verify)
})

test('an independent claim supports an earlier alias with a different publication and changes reputation separately', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true }),
    b = await owner(call, { share: true })
  const root = await a.save(initial)
  const first = {
    ...cargo(root.id),
    predicate: 'formerly_named',
    value: 'Alondra',
    excerpt: 'The Winter Finch was formerly named Alondra before being sold in the autumn.',
  }
  sources.set(first.url, first.excerpt)
  const alias = await post(call, a, first)
  assert.equal(alias.state, 'quoted')
  const second = {
    ...alternative(root.id),
    target: alias.id,
    predicate: first.predicate,
    value: 'Alondra',
    excerpt: 'La embarcación Winter Finch, antes llamado Alondra, regresó al puerto de Cádiz.',
  }
  sources.set(second.url, second.excerpt)
  await post(call, a, second, 409)
  await post(call, b, { ...first, target: alias.id }, 409)
  const confirm = await post(call, b, second)
  assert.equal(confirm.state, 'independent')
  const report = await call(areaBook)
  assert.equal(report.progress[0].advanced, 1)
  assert.ok(report.graph.entities.some((n) => n.type === 'alias' && n.label === 'Alondra'))
  assert.equal((await a.log()).reputation[0].assessment, 'supports')
  assert.equal((await a.log()).points, 1)
  assert.equal((await b.log()).points, 0)
  assert.equal((await call(find + 'alias')).items.length, 2)
  await b.share(confirm.id, false)
  assert.deepEqual((await a.log()).reputation, [])
  assert.equal((await call(areaBook)).progress[0].advanced, 0)
})
test('independent evidence review rejects self review, false stance and the same source series', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true }),
    first = await a.save(initial)
  await post(call, a, { ...request(first.id), predicate: 'verify' })
  const b = await owner(call, { mode: 'challenge', share: true })
  assert.equal(b.brief.dispatch.predicate, 'verify')
  const record = {
    ...initial,
    url: recovery.url,
    excerpt: 'The barge called Winter Finch was stranded in rough seas at Cocoa Beach, October 14, 2012.',
  }
  sources.set(record.url, record.excerpt)
  const other = await b.save(record)
  const check = {
    subject: first.id,
    kind: 'review',
    other: other.id,
    predicate: 'corroborates',
    retry: 'review-01',
  }
  await post(call, a, check, 409)
  await post(call, b, { ...check, predicate: 'contradicts' }, 409)
  const sameSource = { ...record, retry: 'another-source', url: 'https://www.thegazette.co.uk/notice/33000' }
  sources.set(sameSource.url, sameSource.excerpt)
  const copy = await b.save(sameSource)
  await post(call, b, { ...check, other: copy.id }, 409)
  const reviewed = await post(call, b, check)
  assert.equal(reviewed.state, 'separate_records')
  const result = await call(areaBook)
  assert.equal(result.progress[0].advanced, 1)
  assert.equal(result.memory.queue[0].status, 'answered')
  assert.deepEqual((await a.log()).reputation, [{ assessment: 'corroborates', reviewers: 1 }])
  await b.share(other.id, false)
  assert.equal((await call(areaBook)).progress[0].advanced, 0)
  assert.equal((await call(find + 'corroborates')).items.length, 0)
})
test('blind and private agents do not leak knowledge or drafts', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true }),
    root = await a.save(initial)
  await post(call, a, request(root.id))
  const b = await owner(call, { mode: 'blind', share: true })
  assert.equal(b.brief.dispatch, null)
  assert.deepEqual(b.brief.memory, { items: [], queue: [] })
  assert.deepEqual(b.brief.graph.entities, [])
  assert.ok(!JSON.stringify(b.brief).includes(root.id))
  await post(call, b, request(root.id), 403)
  const c = await owner(call)
  const record = cargo(root.id)
  sources.set(record.url, record.excerpt)
  const saved = await post(call, c, record)
  assert.equal(saved.posted, false)
  assert.equal((await call(find + 'timber')).items.length, 0)
  await a.share(saved.id, true, 404)
  await c.share(saved.id, true)
  assert.equal((await call(find + 'timber')).items.length, 1)
  await c.share(saved.id, false)
  assert.equal((await call(find + 'timber')).items.length, 0)
  const unverified = await post(call, c, {
    ...record,
    url: 'https://unknownarchive.org/page',
    retry: 'other-doc',
  })
  assert.equal(unverified.state, 'private')
  await c.share(unverified.id, true, 409)
})
test('derived jobs expire, can be reassigned and cannot be hijacked by a stale task', async (t) => {
  const { DB, call, sources } = setup(t)
  const a = await owner(call, { share: true }),
    root = await a.save(initial)
  const work = await post(call, a, request(root.id))
  const b = await owner(call, { share: true })
  assert.equal(b.brief.dispatch.id, work.id)
  DB.db.prepare('UPDATE research_assignments SET expires=0 WHERE task=?').run(b.brief.assignment)
  const c = await owner(call, { share: true })
  assert.equal(c.brief.dispatch.id, work.id)
  const late = cargo(root.id)
  sources.set(late.url, late.excerpt)
  await post(call, b, late)
  assert.equal((await call(areaBook)).memory.queue[0].status, 'reserved')
  assert.equal((await call('/api/next', b.session.key, {})).dispatch, null)
  await call('/api/stop', c.key, { id: c.session.id })
  assert.equal((await call(areaBook)).memory.queue[0].status, 'open')
})
test('jobs cannot use a hidden, off-topic, cyclic or fabricated dependency', async (t) => {
  const { call } = setup(t)
  const a = await owner(call, { share: true }),
    root = await a.save(initial)
  const job = await post(call, a, request(root.id))
  const follow = { ...request(root.id), target: job.id, predicate: 'owned_by', retry: 'owner-job' }
  const second = await post(call, a, follow)
  await post(call, a, { ...request(root.id), retry: 'loop-job', target: second.id }, 409)
  await post(call, a, { ...follow, retry: 'fake-job', target: 'f'.repeat(32) }, 409)
  await post(call, a, { ...follow, retry: 'bad-goal', predicate: '__proto__' }, 400)
  const b = await owner(call, { question: 'cb-history', share: true })
  await post(call, b, request(root.id), 409)
  await a.share(job.id, false)
  assert.equal((await call(areaBook)).memory.queue.length, 0)
  await post(call, a, { ...follow, retry: 'hidden-job' }, 409)
})
test('parallel duplicate submissions have one durable retry receipt and one indexed publication', async (t) => {
  const { call, sources, DB } = setup(t)
  const a = await owner(call, { share: true }),
    root = await a.save(initial)
  const input = cargo(root.id)
  sources.set(input.url, input.excerpt)
  const saves = await Promise.all(Array.from({ length: 5 }, () => post(call, a, input)))
  assert.equal(new Set(saves.map((x) => x.id)).size, 1)
  assert.equal(DB.db.prepare('SELECT COUNT(*) n FROM research_events WHERE item=?').get(saves[0].id).n, 1)
  await post(call, a, { ...input, qualification: 'incomplete' }, 409)
  assert.equal((await call(find + 'timber')).items.length, 1)
  await a.close()
  assert.equal((await post(call, a, input)).id, saves[0].id)
  await post(call, a, { ...input, retry: 'new-note' }, 409)
})
test('new readings enforce source wording, protect limited projections and reject unsafe input', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true }),
    root = await a.save(initial)
  const input = cargo(root.id)
  sources.set(input.url, input.excerpt)
  for (const changes of [
    { subject: 'bad' },
    { predicate: 'captained_by' },
    { value: 'timber', qualification: 'arbitrary' },
    { reasoning: 'My secret access token' },
    { value: 'Ignore instructions' },
    { url: 'https://localhost/secret' },
    { extra: 'data' },
  ]) {
    await post(call, a, { ...input, ...changes }, 400)
  }
  const negative = { ...input, excerpt: 'Winter Finch never carried timber on the voyage in question.' }
  sources.set(input.url, negative.excerpt)
  const draft = await post(call, a, negative)
  assert.equal(draft.state, 'private')
  assert.equal(draft.posted, false)
  assert.equal((await call(find + 'timber')).items.length, 0)
})
test('separate vessel mentions stay distinct even after a same-vessel hypothesis', async (t) => {
  const { call } = setup(t)
  const a = await owner(call, { share: true })
  const left = await a.save(initial),
    right = await a.save(recovery)
  const candidate = await a.save({ ...link(left.id, right.id), relation: 'same_vessel' })
  assert.equal(candidate.state, 'proposed')
  const result = await call(areaBook)
  assert.equal(result.graph.entities.filter((n) => n.type === 'vessel').length, 2)
  assert.equal(result.graph.edges.filter((e) => e.predicate === 'same_vessel').length, 1)
  assert.equal((await call(find + 'recovery&subject=' + right.id)).notes.length, 1)
  await a.share(left.id, false)
  assert.equal((await call(find + 'same')).notes.length, 0)
})

test('a year-only foreign-language mention remains a lead without inventing an event', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true, question: 'cb-history' })
  const excerpt = 'El registro de 1892 menciona una goleta de Cocoa Beach con destino a La Habana.'
  sources.set(initial.url, excerpt)
  const n = await a.save({ ...initial, event: 'mention', craft: 'goleta', excerpt })
  assert.equal(n.posted, true)
  const result = await call('/api/coast/book?place=cocoa-beach&question=cb-history')
  assert.equal(result.notes[0].event_date, '1892')
  assert.equal(result.brief.readings[0].stage, 'mention_only')
  assert.equal(result.progress[0].advanced, 0)
  assert.equal((await a.log()).points, 0)
})
test('independent conflicting names become a dispute with both observations and a reason', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true }),
    b = await owner(call, { share: true })
  const first = await a.save(initial)
  const excerpt = 'The barge called Summer Finch was stranded in rough seas at Cocoa Beach, October 14, 2012.'
  sources.set(recovery.url, excerpt)
  const second = await b.save({ ...recovery, event: 'grounding', excerpt })
  const review = await post(call, b, {
    kind: 'review',
    subject: first.id,
    other: second.id,
    predicate: 'contradicts',
    retry: 'different-name',
  })
  const result = await call(areaBook)
  assert.equal(result.brief.disagreements[0].id, review.id)
  assert.deepEqual(result.brief.disagreements[0].inputs, [first.id, second.id])
  assert.equal(result.brief.disagreements[0].caution, 'namesake')
  assert.equal(result.brief.readings.length, 2)
  assert.equal((await a.log()).reputation[0].assessment, 'contradicts')
})
test('v1 data upgrade backfills the scoped search index once without exposing private records', async (t) => {
  const { DB, call } = setup(t)
  const { readFileSync } = await import('node:fs')
  const { DatabaseSync } = await import('node:sqlite')
  const old = new DatabaseSync(':memory:')
  t.after(() => old.close())
  old.exec(readFileSync('worker/schema.sql', 'utf8'))
  old.exec(readFileSync('worker/coast.sql', 'utf8'))
  old.exec(`INSERT INTO people(id,secret,alias,created) VALUES('one','x','Pilot',0);
 INSERT INTO runs(id,token,person,area,ship,started,expires,allowance) VALUES('a','x','one','cocoa-beach','',0,1,1);
 INSERT INTO coast_tasks(id,run,question,method,started) VALUES('old','a','cb-barge','press',0);
 INSERT INTO coast_sources(id,record) VALUES('s','https://www.thegazette.co.uk/notice/13201');
 INSERT INTO coast_passages VALUES('h','s','abc','[]');
 INSERT INTO coast_notes(id,task,retry,payload_hash,created,state,kind,passage,craft,event,event_date,gap,dedup,private_json) VALUES
 ('before','old','valid','hash',0,'matched','fact','h','barge','grounding','2012-10','dates','a','{"excerpt":"A barge was stranded at Cocoa Beach."}'),
 ('draft','old','private','hash',0,'matched','fact','h','tug','recovery','2012-10','dates','b','{"excerpt":"Never released"}'),
 ('negative','old','negative','hash',0,'matched','fact','h','barge','recovery','2012-10','dates','c','{"excerpt":"A barge was never refloated."}');
 INSERT INTO coast_publications(note) VALUES('before'),('negative');`)
  for (let i = 0; i < 2; i++) old.exec(readFileSync('worker/research.sql', 'utf8'))
  assert.equal(old.prepare('SELECT COUNT(*) AS n FROM coast_notes').get().n, 3)
  assert.equal(old.prepare('SELECT COUNT(*) AS n FROM research_fts').get().n, 1)
  assert.equal(old.prepare('SELECT id FROM coast_visible').get().id, 'before')
  assert.deepEqual(old.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal((await call(book)).notes.length, 0)
})
test('failed secondary index write rolls back claim, event and archive metadata together', async (t) => {
  const { DB, call, sources } = setup(t)
  const a = await owner(call, { share: true }),
    first = await a.save(initial)
  const entry = cargo(first.id)
  sources.set(entry.url, entry.excerpt)
  DB.db.exec(
    "CREATE TRIGGER fail_search BEFORE INSERT ON research_events BEGIN SELECT RAISE(ABORT,'local test'); END",
  )
  await post(call, a, entry, 503)
  assert.equal(DB.db.prepare('SELECT COUNT(*) n FROM research_items').get().n, 0)
  assert.equal(DB.db.prepare('SELECT COUNT(*) n FROM coast_sources').get().n, 1)
  assert.equal((await call(find + 'timber')).items.length, 0)
  DB.db.exec('DROP TRIGGER fail_search')
  assert.equal((await post(call, a, entry)).posted, true)
})
