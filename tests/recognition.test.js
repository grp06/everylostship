import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import release from '../worker/release.js'
import worker from '../worker/index.js'
import { fixture, seed, request } from './staging-fixture.js'
import { initial, recovery, area, documents } from './coast-flow.js'
import { cargo, request as askForCargo } from './research-flow.js'

const community = '/api/community/',
  ops = '/api/ops/review',
  record = '/api/coast/record?question=cb-barge'
async function setup(t) {
  const env = fixture(),
    db = env.DB.db
  const sources = new Map(documents)
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const source = sources.get(url)
    if (typeof source === 'function') return source(opts)
    return new Response(source || '', {
      status: source ? 200 : 404,
      headers: { 'content-type': source?.startsWith('<p') ? 'text/html' : 'text/plain' },
    })
  })
  const all = (s, ...values) => db.prepare(s).all(...values)
  const verify = () => {
    assert.deepEqual(all('pragma foreign_key_check'), [])
    for (const tab of ['recognition_dirty', 'recognition_refresh'])
      assert.deepEqual(all('SELECT * FROM ' + tab), [])
    for (const [a, b] of [
      ['recognition_entries', 'recognition_inputs'],
      ['recognition_inputs', 'recognition_entries'],
    ]) {
      assert.deepEqual(all('SELECT * FROM ' + a + ' EXCEPT SELECT * FROM ' + b), [])
    }
    assert.deepEqual(
      all(`SELECT person,item,rule,sum(total) FROM (
   SELECT person,item,rule,delta total FROM recognition_ledger UNION ALL
   SELECT person,item,rule,-points FROM recognition_awards) GROUP BY person,item,rule HAVING sum(total)<>0`),
      [],
    )
  }
  t.after(() => {
    verify()
    db.close()
    env.CATALOG.db.close()
  })
  const [a, b, c, admin] = await Promise.all([
    seed(env, 1),
    seed(env, 2),
    seed(env, 3),
    seed(env, 4, 'operator'),
  ])
  const call = async (path, auth = a, body, status = 200) => {
    const res = await release.fetch(request(path, auth, body), env)
    assert.equal(res.status, status, path + ' ' + (res.status === status ? '' : await res.text()))
    assert.match(res.headers.get('cache-control'), /no-store/)
    return res.json()
  }
  const start = async (auth, opts = {}) => {
    const { key, id } = await call(
      '/api/coast/start',
      auth,
      { ...area, mode: 'extend', share: false, ...opts },
      201,
    )
    const agent = { authorization: 'Bearer ' + key }
    const { assignment, dispatch, verification } = await call('/api/next', agent, {})
    return {
      agent,
      verification,
      dispatch,
      stop: () => call('/api/stop', auth, { id }),
      save: (note) => call('/api/notes', agent, { assignment, ...note }),
      file: (note, status) => call('/api/coast/file', agent, { assignment, ...note }, status),
      claim: (note) =>
        call('/api/coast/contribute', agent, {
          assignment,
          qualification: 'incomplete',
          reasoning: initial.reasoning,
          ...note,
        }),
    }
  }
  const share = (auth, id, share = true, status) => call('/api/coast/share', auth, { id, share }, status)
  const publish = async (auth, note = initial) => {
    const session = await start(auth)
    const saved = await session.save(note)
    await share(auth, saved.id)
    return saved.id
  }
  const report = async (auth, subject, date, url, target, publish = true, qualification = 'incomplete') => {
    const session = await start(auth)
    const payload = {
      subject,
      predicate: 'sinking',
      value: date,
      url,
      kind: 'event',
      qualification,
      retry: 'check-date',
      reasoning: 'Private interpretation of a dated source.',
      ...(target ? { target } : {}),
    }
    const receipt = await session.file(payload)
    assert.deepEqual(receipt, await session.file(payload))
    assert(!receipt.posted)
    if (publish) await share(auth, receipt.id)
    return receipt.id
  }
  const get = (path, auth, status) => call(community + path, auth, undefined, status)
  const decide = (
    item,
    verdict = 'support',
    revision = 0,
    reason = 'document_checked',
    replacement = null,
    status = 200,
  ) => call(ops, admin, { item, revision, reason, verdict, replacement }, status)
  const scores = async () =>
    Promise.all([a, b, c].map(async (auth) => (await get('me', auth)).profile?.totals.points || 0))
  return {
    env,
    db,
    sources,
    all,
    verify,
    a,
    b,
    c,
    admin,
    call,
    start,
    share,
    publish,
    report,
    get,
    decide,
    scores,
  }
}
const one = '2012-10-15',
  two = '2012-10-16'
test('private draft to public solo credit, replay, operator hold, reactivation and signed-in privacy', async (t) => {
  const { a, b, env, call, get, all, start, share, admin } = await setup(t)
  const trip = await start(a)
  const note = await trip.save(initial)
  assert(!note.posted)
  assert.equal((await get('me')).profile, null)
  assert.deepEqual((await get('activity')).items, [])
  await call(community + 'me', trip.agent, undefined, 401)
  assert.equal((await worker.fetch(request(community + 'me', {}), env)).status, 401)
  assert.equal(
    (await worker.fetch(request(community + 'me', { ...a, origin: 'https://elsewhere.test' }), env)).status,
    403,
  )
  await Promise.all([share(a, note.id), share(a, note.id)])
  const post = (await get('activity')).items[0],
    handle = post.contributor.handle
  assert.equal(post.points, 2)
  assert.equal((await get('profile/' + handle)).totals.points, 2)
  assert.equal((await get('profile/' + handle + '/contributions')).items[0].id, note.id)
  assert.equal((await get('leaderboard?category=source')).items[0].value, 2)
  assert.equal((await get('me/ledger')).items.length, 1)
  assert.deepEqual((await get('me/ledger', b)).items, [])
  const exposed = JSON.stringify([post, await get('profile/' + handle), await get('leaderboard')])
  for (const item of [
    initial.reasoning,
    initial.excerpt,
    ...all('SELECT id FROM people UNION SELECT id FROM runs UNION SELECT id FROM coast_tasks').map(
      (x) => x.id,
    ),
  ])
    assert(!exposed.includes(item))
  const action = (action) =>
    call('/api/ops', admin, { action, target: note.id, kind: 'note', reason: 'spam' })
  await action('hold')
  await get('profile/' + handle, b, 404)
  assert.deepEqual((await get('leaderboard')).items, [])
  assert((await get('me/ledger')).items.every((r) => r.research === null))
  await action('release')
  await share(a, note.id)
  assert.deepEqual(
    (await get('me/ledger')).items.map((x) => x.delta),
    [2, -2, 2],
  )
  assert.equal((await get('me')).profile.handle, handle)
})
test('disagreement is free, a reviewed correction is reversible, source credit survives without a reuse bonus and withdrawals cascade', async (t) => {
  const { db, all, verify, a, b, c, admin, start, publish, report, decide, share, call, get, scores } =
    await setup(t)
  const subject = await publish(a),
    original = await report(a, subject, one, initial.url)
  const first = await decide(original)
  assert.deepEqual(await scores(), [7, 0, 0])
  const alternative = await report(b, subject, two, recovery.url, original)
  assert.equal((await call(record)).counts.disputes, 1)
  assert.deepEqual(await scores(), [7, 0, 0])
  assert.equal((await get('me/notifications')).items[0].action, 'challenge')
  assert((await call(ops, admin)).items.some((row) => row.id === alternative))
  await call(ops, b, { item: original }, 403)
  await decide(original, 'supersede', 0, 'primary_record', alternative, 409)
  await decide(original, 'supersede', first.revision, 'primary_record', subject, 409)
  const fix = () => decide(original, 'supersede', first.revision, 'primary_record', alternative)
  const [f, g] = await Promise.all([fix(), fix()])
  assert.deepEqual(f, g)
  assert.deepEqual(await scores(), [2, 10, 0])
  const updated = await call(record)
  assert.equal(updated.counts.disputes, 0)
  assert.equal(updated.history.find((r) => r.id === original).replacedBy, alternative)
  assert(!updated.claims.some((r) => r.id === original))
  const next = await start(c)
  const brief = await call('/api/next', next.agent, {})
  assert.equal(brief.record.counts.disputes, 0)
  const live = brief.record.claims.find((row) => row.id === alternative)
  assert.equal(live.stance, 'reviewed_correction')
  assert.equal(live.competingValues, 0)
  assert(!brief.brief.conflicts.includes(alternative))
  assert(!brief.memory.items.some((x) => x.id === original))
  assert.equal(brief.memory.items.find((x) => x.id === alternative).corrects, original)
  const ledger = (await get('me/ledger')).items
  assert.deepEqual(
    ledger.filter((r) => r.rule === 'finding').map((x) => x.delta),
    [-5, 5],
  )
  const through = (await get('me/notifications')).items[0].id
  await call(community + 'me/notifications/read', c, { through }, 404)
  await call(community + 'me/notifications/read', a, { through })
  assert.equal((await get('me')).unread, 0)
  await share(b, alternative, false)
  assert.deepEqual(await scores(), [2, 0, 0])
  assert(!JSON.stringify([await get('me/notifications'), await call(record)]).includes(alternative))
  await share(b, alternative)
  await share(a, subject, false)
  verify()
  assert.deepEqual(await scores(), [0, 0, 0])
  assert.deepEqual((await get('me/notifications')).items, [])
  assert.deepEqual((await get('activity')).items, [])
  await share(a, subject)
  assert.deepEqual(await scores(), [2, 10, 0])
  const reopened = await decide(original, 'reopen', f.revision, 'new_evidence')
  await decide(original, 'support', reopened.revision)
  assert.deepEqual(await scores(), [7, 0, 0])
  assert.equal((await call(record)).counts.disputes, 1)
  const before = all('SELECT * FROM recognition_ledger')
  db.exec(readFileSync('worker/recognition.sql', 'utf8'))
  db.exec(readFileSync('worker/peer.sql', 'utf8'))
  assert.deepEqual(all('SELECT * FROM recognition_ledger'), before)
  assert.throws(() => db.exec('DELETE FROM recognition_ledger'), /reversal/)
  assert.throws(() => db.exec("UPDATE recognition_reviews SET reason='test'"), /Append/)
})
test('self-correction cannot pay a bonus, a shared URL cannot establish independent support', async (t) => {
  const { a, b, report, publish, decide, scores, get } = await setup(t)
  const subject = await publish(a)
  const earlier = await report(a, subject, one, initial.url)
  const later = await report(a, subject, two, recovery.url)
  await decide(earlier, 'supersede', 0, 'different_stage', later)
  assert.deepEqual(await scores(), [7, 0, 0])
  const check = await report(b, subject, two, 'https://www.thegazette.co.uk/notice/34037', later)
  await decide(check)
  assert.deepEqual(await scores(), [7, 0, 0])
  assert.deepEqual((await get('leaderboard?category=corroboration')).items, [])
})
test('a checked separate record earns one comparison and one reuse, never one per retry or URL', async (t) => {
  const { a, b, c, report, publish, decide, scores, get } = await setup(t)
  const subject = await publish(a)
  const original = await report(a, subject, one, initial.url)
  await decide(original)
  for (const [i, user] of [b, c].entries()) {
    const check = await report(user, subject, one, 'https://www.courtlistener.com/opinion/4343' + i, original)
    await decide(check, 'support', 0, 'independent_record')
  }
  assert.deepEqual(await scores(), [9, 5, 0])
  assert.equal((await get('leaderboard?category=corroboration')).items.length, 1)
})
test('real publication with a verified separate document earns solo and reuse credit, duplicates cannot multiply it', async (t) => {
  const { a, b, c, start, publish, share, sources, scores, get } = await setup(t)
  const subject = await publish(a),
    payload = cargo(subject)
  sources.set(payload.url, payload.excerpt)
  const id = (await (await start(b)).claim(payload)).id
  await share(b, id)
  assert.deepEqual(await scores(), [4, 5, 0])
  const copy = (await (await start(c)).claim(payload)).id
  assert.equal((await share(c, copy)).posted, false)
  assert.deepEqual(await scores(), [4, 5, 0])
  assert.deepEqual((await get('me/ledger', c)).items, [])
  await share(b, id, false)
  assert.deepEqual(await scores(), [4, 0, 5])
})

test('publishing an older duplicate draft cannot take credit from the first publisher', async (t) => {
  const { a, b, c, report, publish, share, decide, scores, get } = await setup(t)
  const anchor = await publish(a)
  const draft = await report(b, anchor, one, recovery.url, undefined, false)
  const winner = await report(c, anchor, one, recovery.url)
  await decide(winner)
  assert.equal((await share(b, draft)).posted, false)
  assert.deepEqual(await scores(), [4, 0, 5])
  await get('contribution/' + draft, b, 404)
  assert.equal((await get('contribution/' + winner)).awards[0].points, 5)
  await share(c, winner, false)
  assert.deepEqual(await scores(), [2, 0, 0])
  assert.equal((await get('contribution/' + draft)).contribution.points, 0)
  await share(c, winner)
  assert.deepEqual(await scores(), [4, 0, 5])
})
test('no self-review, stale write, supersession cycle or agent-controlled point amount', async (t) => {
  const { a, admin, publish, report, decide, call, get, share, scores } = await setup(t)
  const anchor = await publish(admin)
  await decide(anchor, 'support', 0, 'document_checked', null, 409)
  const first = await report(a, anchor, one, initial.url),
    second = await report(a, anchor, two, recovery.url)
  await call(
    ops,
    admin,
    { item: first, revision: 0, verdict: 'support', reason: 'document_checked', points: 1000 },
    400,
  )
  await decide(first, 'support', 0, 'incident_area', null, 409)
  await decide(first, 'support', 0, 'identity_checked', null, 409)
  const accepted = await decide(first, 'supersede', 0, 'primary_record', second)
  await decide(second, 'supersede', 0, 'primary_record', first, 409)
  await decide(first, 'decline', 0, 'copied_account', null, 409)
  assert.equal((await get('contribution/' + first)).decisions.items[0].replacement, second)
  await share(a, second, false)
  assert(!JSON.stringify(await get('contribution/' + first)).includes(second))
  await decide(first, 'reopen', accepted.revision, 'review_error')
  assert.deepEqual(await scores(), [0, 0, 0])
})
test('approval and credit are atomic even when the ledger cannot be written', async (t) => {
  const { db, a, b, publish, report, decide, get, scores } = await setup(t)
  const anchor = await publish(a),
    claim = await report(b, anchor, one, recovery.url)
  db.exec(
    "CREATE TRIGGER test_ledger_failure BEFORE INSERT ON recognition_ledger BEGIN SELECT RAISE(ABORT,'unavailable'); END",
  )
  await decide(claim, 'support', 0, 'document_checked', null, 503)
  assert.deepEqual((await get('contribution/' + claim)).decisions.items, [])
  assert.deepEqual(await scores(), [2, 0, 0])
  db.exec('DROP TRIGGER test_ledger_failure')
  await decide(claim)
  assert.deepEqual(await scores(), [4, 5, 0])
  const dropped = await decide(anchor, 'decline', 0, 'different_vessel')
  assert.deepEqual(await scores(), [0, 0, 0])
  await decide(anchor, 'reopen', dropped.revision, 'new_evidence')
  assert.deepEqual(await scores(), [4, 5, 0])
})
test('automatic area and vessel awards require distinct sources and an outside comparison and expire with the underlying observations', async (t) => {
  const { env, call, get, share, a, b, c, sources, scores } = await setup(t)
  const { scope, aNote, bNote, opinion } = await import('./discovery-flow.js')
  const catalog = env.CATALOG.db
  env.PACKED = false
  for (const name of ['fixture', 'atlas', 'world'])
    catalog.exec(readFileSync('catalog/' + name + '.sql', 'utf8'))
  catalog.exec(`INSERT INTO atlas_info VALUES(1,'{"sources":[]}');
 INSERT INTO gazetteer VALUES('gn-1','Apia','WS','01','city',-13.83,-171.76,1000);
 INSERT INTO gazetteer_terms VALUES('apia','gn-1');`)
  const voyage = async (auth, note) => {
    const trip = await call('/api/coast/explore', auth, { scope, share: true, mode: 'extend' }, 201)
    const agent = { authorization: 'Bearer ' + trip.key }
    const task = await call('/api/next', agent, {})
    if (!note) return { task, agent }
    sources.set(note.url, note.excerpt)
    return call('/api/notes', agent, { ...note, assignment: task.assignment })
  }
  const first = await voyage(a, aNote),
    other = await voyage(b, bNote)
  const reader = await voyage(c)
  const proposal = await call('/api/coast/assess', reader.agent, opinion(reader, first, other))
  assert.equal(env.DB.db.prepare('SELECT count(*) n FROM recognition_reviews').get().n, 0)
  assert.deepEqual(await scores(), [15, 2, 25])
  assert.equal((await get('leaderboard?category=identification')).items[0].value, 25)
  await share(a, first.id, false)
  assert.deepEqual(await scores(), [0, 2, 0])
  await share(a, first.id)
  assert.deepEqual(await scores(), [15, 2, 25])
})
test('activity and tied leaderboards paginate without duplication, malformed cursors fail closed', async (t) => {
  const { env, all, a, publish, db, get } = await setup(t)
  await publish(a)
  const base = all('SELECT id FROM recognition_entries')[0].id
  for (let i = 0; i < 22; i++) {
    await seed(env, 100 + i)
    const person = all('SELECT id FROM people WHERE alias=?', 'Test reader ' + (100 + i))[0].id
    const suffix = String(i).padStart(32, '0')
    db.prepare("INSERT INTO runs VALUES(?,?,?,'coast','',1,2,1,1)").run(suffix, suffix, person)
    db.prepare("INSERT INTO preferences VALUES(?,1,'coast-explore','cb-barge')").run(suffix)
    db.prepare(
      "INSERT INTO coast_tasks(id,run,question,method,started)VALUES(?,?,'cb-barge','archive',100)",
    ).run(suffix, suffix)
    db.prepare("INSERT INTO coast_sources VALUES (?,?,'Gazette')").run(suffix, suffix)
    db.prepare("INSERT INTO coast_passages VALUES(?,?,?,'[]')").run(suffix, suffix, suffix)
    db.prepare(
      `INSERT INTO coast_notes(id,task,retry,payload_hash,created,state,kind,passage,craft,event,name,origin,gap,dedup,private_json)
    SELECT ?,?,retry,payload_hash,created,state,kind,?,craft,event,name,origin,gap,?,private_json FROM coast_notes WHERE id=?`,
    ).run(suffix, suffix, suffix, suffix, base)
    db.prepare('INSERT INTO coast_publications(note) VALUES(?)').run(suffix)
  }
  for (const path of ['activity', 'leaderboard']) {
    const result = await get(path)
    assert.equal(result.items.length, 20)
    const rest = await get(path + '?cursor=' + result.nextCursor)
    assert.equal(rest.nextCursor, null)
    assert.equal(new Set([...result.items, ...rest.items].map((x) => x.contributor.handle)).size, 23)
    await get(path + '?cursor=garbage', a, 400)
  }
  assert.equal((await get('activity?type=source&area=Cocoa%20Beach')).items.length, 20)
  assert.deepEqual((await get('activity?type=correction')).items, [])
  await get('activity?researcher=123', a, 400)
})
test('ruling out an assigned answer releases the question without erasing its history', async (t) => {
  const { publish, start, a, b, c, sources, share, all, decide } = await setup(t)
  const subject = await publish(a)
  const origin = await start(a)
  const ask = await origin.claim(askForCargo(subject))
  await share(a, ask.id)
  const other = await start(b),
    reading = cargo(subject)
  sources.set(reading.url, reading.excerpt)
  const answer = await other.claim(reading)
  await share(b, answer.id)
  await other.stop()
  const results = () =>
    all('SELECT answer FROM research_results WHERE request=?', ask.id).map((x) => x.answer)
  assert.deepEqual(results(), [answer.id])
  const review = await decide(answer.id, 'decline', 0, 'wrong_event')
  assert.deepEqual(results(), [])
  assert.equal((await start(c)).dispatch.id, ask.id)
  assert.equal(all('SELECT * FROM research_public WHERE id=?', answer.id).length, 1)
  await decide(answer.id, 'reopen', review.revision, 'review_error')
  assert.deepEqual(results(), [answer.id])
})
test('withdrawn original cannot lock the surviving citation against independent review', async (t) => {
  const { a, b, admin, publish, report, decide, share, call, get, scores } = await setup(t)
  const anchor = await publish(a)
  const original = await report(a, anchor, one, initial.url)
  const correction = await report(b, anchor, two, recovery.url, original)
  await decide(original, 'supersede', 0, 'primary_record', correction)
  assert.deepEqual(await scores(), [2, 10, 0])
  await share(a, original, false)
  assert.deepEqual(await scores(), [2, 0, 0])
  const queue = await call(ops, admin)
  assert.deepEqual(queue.items, [])
  assert(!JSON.stringify([queue, await get('activity'), await call(record)]).includes(original))
  await decide(correction)
  assert.deepEqual(await scores(), [2, 5, 0])
  await share(a, original)
  assert.deepEqual(await scores(), [2, 5, 0])
  assert.equal((await call(record)).counts.disputes, 0)
  assert.equal((await get('contribution/' + correction)).contribution.assessment, 'reviewed')
})

const archives = 'https://www.archives.gov/marine/finch'
const library = 'https://www.loc.gov/marine/finch'
const museum = 'https://www.iwm.org.uk/finch'
const sinking = (subject, url, value = one, target) => ({
  subject,
  kind: 'event',
  predicate: 'sinking',
  value,
  url,
  ...(target ? { target } : {}),
  qualification: 'incomplete',
  retry: 'check-date',
  reasoning: 'A private note that must never appear publicly.',
})
const passage = '<p>Winter Finch sank on October 15, 2012 near the weathered stone lighthouse.</p>'
const second = '<p>On 15 October 2012 the Winter Finch foundered off Florida.</p>'
test('a single checked report is visible with credit, another reader gets the check, and withdrawal reopens it', async (t) => {
  const { a, b, c, admin, all, db, call, get, publish, start, sources, share, scores } = await setup(t)
  const anchor = await publish(a)
  let fetched = 0
  sources.set(archives, () => {
    fetched++
    return new Response(passage, { headers: { 'content-type': 'text/html' } })
  })
  const run = await start(a, { shareChecked: true })
  const payload = sinking(anchor, archives)
  await run.file({ ...payload, matched: true }, 400)
  const first = await run.file(payload)
  assert.equal(first.sourceCheck, 'direct')
  assert(first.posted)
  assert.equal(first.evidence.countReason, 'counted')
  assert.deepEqual(await run.file(payload), first)
  assert.equal(fetched, 1)
  assert.deepEqual(await scores(), [7, 0, 0])
  assert.deepEqual((await call(ops, admin)).items, [])
  assert.equal((await start(a)).verification, undefined)
  assert.equal((await start(c, { mode: 'blind' })).verification, undefined)
  const next = await start(b)
  assert.equal(next.verification.target, first.id)
  assert.equal(next.verification.prior[0].citation, archives)
  assert.equal((await start(c)).verification, undefined)
  await next.stop()
  const checking = await start(c, { shareChecked: true })
  assert.equal(checking.verification.subject, anchor)
  sources.set(library, second)
  const check = await checking.file(sinking(anchor, library, one, first.id))
  assert(check.posted)
  const status = async () => (await get('contribution/' + first.id)).contribution.assessment
  assert.equal(await status(), 'corroborated')
  assert.deepEqual(await scores(), [9, 0, 5])
  assert.equal((await get('me/notifications')).items[0].action, 'corroboration')
  assert(!JSON.stringify(await get('activity')).includes('private note'))
  const third = await start(b, { shareChecked: true })
  assert.equal(third.verification.status, 'corroborated')
  sources.set(museum, '<p>Winter Finch was sunk in a storm on October 15, 2012.</p>')
  const last = await third.file(sinking(anchor, museum, one, first.id))
  assert(last.posted)
  assert.equal(await status(), 'well_supported')
  assert.deepEqual(await scores(), [9, 5, 5])
  const fourth = await start(admin, { shareChecked: true })
  assert.equal(fourth.verification, undefined)
  const extra = 'https://www.noaa.gov/finch'
  sources.set(extra, '<p>Winter Finch sank on October 15, 2012 off a small fishing island.</p>')
  const repeated = await fourth.file(sinking(anchor, extra, one, first.id))
  assert.equal((await get('contribution/' + repeated.id)).contribution.points, 0)
  assert.equal(repeated.evidence.records, 4)
  await share(admin, repeated.id, false)
  const total = all('SELECT * FROM recognition_ledger')
  db.exec(readFileSync('worker/peer.sql', 'utf8'))
  assert.deepEqual(all('SELECT * FROM recognition_ledger'), total)
  await share(c, check.id, false)
  assert.equal(await status(), 'corroborated')
  assert.deepEqual(await scores(), [9, 5, 0])
  await share(b, last.id, false)
  assert.equal(await status(), 'reported')
  assert.deepEqual(await scores(), [7, 0, 0])
  assert.equal((await start(b)).verification.target, first.id)
  assert.deepEqual(all('select * from recognition_reviews'), [])
})
test('same account, publisher aliases, and copies cannot add support. Private dates and unmatched material never auto-publish', async (t) => {
  const { a, b, c, start, publish, report, sources, share, get, all, scores } = await setup(t)
  const anchor = await publish(a)
  sources.set(library, passage)
  const first = await report(a, anchor, one, library, undefined, false)
  assert.deepEqual(all('select * from peer_state'), [])
  await share(a, first)
  const reason = async (id) => (await get('contribution/' + id)).contribution.evidenceStatus.countReason
  const alias = 'https://guides.loc.gov/record'
  sources.set(alias, second)
  assert.equal(await reason(await report(b, anchor, one, alias, first)), 'same_publisher')
  sources.set(archives, second)
  assert.equal(await reason(await report(a, anchor, one, archives)), 'same_contributor')
  sources.set(museum, passage.replace('<p>', '<p>The daily record states that '))
  assert.equal(await reason(await report(c, anchor, one, museum, first)), 'overlapping_text')
  assert.deepEqual(await scores(), [7, 0, 0])
  assert.equal(all('select * from peer_support').length, 1)
  for (const source of [
    undefined,
    '<p>Winter Finch did not sink on October 15, 2012.</p>',
    () => new Response(null, { status: 302, headers: { location: library } }),
  ]) {
    const user = await start(c, { shareChecked: true })
    const url = 'https://www.noaa.gov/finch'
    sources.set(url, source)
    const saved = await user.file(sinking(anchor, url))
    assert.equal(saved.sourceCheck, 'unmatched')
    assert(!saved.posted)
  }
})
test('two checked dates correct a specifically challenged unsupported report, and roll back when evidence changes', async (t) => {
  const { a, b, c, admin, report, publish, all, sources, share, get, scores, call } = await setup(t)
  const anchor = await publish(a)
  const original = await report(a, anchor, one, initial.url)
  sources.set(library, passage.replace('15', '16'))
  sources.set(museum, second.replace('15', '16'))
  const fix = await report(b, anchor, two, library, original, true, 'date_conflict')
  const status = async (id) => (await get('contribution/' + id)).contribution
  assert.equal((await status(original)).assessment, 'disputed')
  const other = await report(c, anchor, two, museum, fix)
  assert.equal((await status(original)).assessment, 'superseded')
  assert.equal((await status(fix)).type, 'correction')
  assert.equal((await call(record)).counts.disputes, 0)
  assert.deepEqual(await scores(), [4, 10, 5])
  assert.equal((await get('me/notifications')).items.find((r) => r.response.id === fix).action, 'correction')
  await share(c, other, false)
  assert.equal((await status(original)).assessment, 'disputed')
  assert.equal((await call(record)).counts.disputes, 1)
  assert.deepEqual(await scores(), [2, 5, 0])
  await share(c, other)
  assert.equal((await status(original)).assessment, 'superseded')
  sources.set(archives, '<p>Winter Finch sank near a pier in heavy seas on 15 October 2012.</p>')
  const contrary = await report(admin, anchor, one, archives, fix, true, 'date_conflict')
  assert.equal((await status(contrary)).type, 'challenge')
  assert.equal((await status(contrary)).points, 5)
  for (const id of [original, fix, other, contrary]) assert.equal((await status(id)).assessment, 'disputed')
  assert.deepEqual(await scores(), [4, 5, 5])
  await share(admin, contrary, false)
  assert.equal((await status(original)).assessment, 'superseded')
  await share(a, original, false)
  assert(!JSON.stringify(await get('activity')).includes(original))
  assert.deepEqual(all('select * from recognition_reviews'), [])
})

test('date checks never trust an agent quote, search snippet, unsupported site, redirected article, or unconsented external check', async (t) => {
  const { a, b, c, sources, db, env, all, start, publish, share, get } = await setup(t)
  const anchor = await publish(a)
  env.PARALLEL_API_KEY = 'test-fixture'
  env.PARALLEL_DAILY_LIMIT = '4'
  db.exec('UPDATE ops_limits SET daily=4')
  const provider = []
  let result
  sources.set('https://api.parallel.ai/v1/extract', ({ body }) => {
    const query = JSON.parse(body)
    provider.push(query)
    return Response.json({ results: [{ url: query.urls[0], excerpts: [passage], ...result }], errors: [] })
  })
  const check = async (person, url, consent = true) => {
    const run = await start(person, { shareChecked: true })
    if (consent) db.exec('INSERT OR IGNORE INTO source_consent SELECT id FROM runs WHERE stopped=0')
    const payload = sinking(anchor, url)
    const saved = await run.file(payload)
    assert.deepEqual(await run.file(payload), saved)
    await run.stop()
    return saved
  }
  result = { full_content: 'October 20, 2012.\n\nWinter Finch\nsank on 15 October 2012.' }
  assert(!(await check(a, library, false)).posted)
  assert.equal(provider.length, 0)
  const good = await check(a, library)
  assert(good.posted)
  assert.equal(good.sourceCheck, 'parallel')
  assert.deepEqual(provider[0].urls, [library])
  assert(!/2012|private note|Winter Finch|els_a_/.test(JSON.stringify(provider)))
  const other = await check(b, 'https://history.unknownpublisher.org/finch')
  assert(!other.posted)
  assert.equal(other.sourceCheck, 'parallel')
  await share(b, other.id)
  assert.equal(
    (await get('contribution/' + other.id)).contribution.evidenceStatus.countReason,
    'unclassified_publisher',
  )
  result = { full_content: 'Winter Finch sank on 15 October 2012.', final_url: library }
  assert.equal((await check(b, museum)).sourceCheck, 'unmatched')
  result = {}
  assert.equal((await check(c, archives)).sourceCheck, 'unmatched')
  result = { full_content: 'Winter Finch sank on 15 October 2012.' }
  assert.equal((await check(c, museum)).sourceCheck, 'unmatched')
  assert.equal(provider.length, 4)
  assert.equal(all('SELECT * FROM source_checks').length, 4)
})
test('automatic event publication and points roll back together on failure', async (t) => {
  const { a, sources, db, all, start, publish, get } = await setup(t)
  const anchor = await publish(a)
  sources.set(archives, passage)
  const run = await start(a, { shareChecked: true })
  const claim = sinking(anchor, archives)
  db.exec(
    "CREATE TRIGGER fail_post BEFORE INSERT ON recognition_ledger BEGIN SELECT RAISE(ABORT,'unavailable'); END",
  )
  await run.file(claim, 503)
  assert.deepEqual(all('SELECT * FROM peer_checks'), [])
  assert.deepEqual(all('SELECT * FROM research_items'), [])
  assert.equal((await get('activity')).items.length, 1)
  db.exec('DROP TRIGGER fail_post')
  assert((await run.file(claim)).posted)
})
test('only an unambiguous event in a single affirmative sentence qualifies', async () => {
  const { matchEvent } = await import('../worker/peer.js')
  const matches = (text) => matchEvent([text], 'Winter Finch', 'sinking', one)
  assert(matches('On 15 October 2012 the Winter Finch sank in heavy weather.'))
  assert(matches('The sinking of Winter Finch on October 15, 2012 caused extensive damage.'))
  for (const text of [
    'Winter Finch did not sink on October 15, 2012.',
    'Winter Finch never sank on October 15, 2012.',
    'Winter Finch reportedly sank on October 15, 2012.',
    'Did Winter Finch sink on October 15, 2012?',
    'Winter Finch sank on October 15, 2012?',
    'The newspaper reported on 15 October 2012 that Winter Finch sank.',
    'Winter Finch arrived on 15 October 2012 and sank.',
    'On October 15, 2012, Winter Finch watched Black Gull sink.',
    'On October 15, 2012, Winter Finch watched Black Gull as she sank.',
    'On October 15, 2012, Winter Finch sank the Black Gull.',
    'Black Gull sank alongside Winter Finch on 15 October 2012.',
    'Black Gull sank near Winter Finch on 15 October 2012.',
    'Winter Finch probably sank on 15 October 2012.',
    'Winter Finch was afloat. Black Gull sank on October 15, 2012.',
    'Winter Finch sank on 14 and 15 October 2012.',
    'Winter Finch sank between October 14 and October 15, 2012.',
    'Winter Finch sank on October 15, 2012 and was scrapped in 2014.',
    'Other names included Winter Finch. She sank on October 15, 2012.',
    'Winter Finch grounded on October 15, 2012 but sank later.',
    'Winter Finch sank on October 15. The year was 2012.',
    'Winter Finch sank in October 2012.',
    'Winter Finch sank on October 15, 2012 according to the Associated Press.',
    'Winter Finch sank on October 15, 2013.',
    'Winter Finchley sank on 15 October 2012.',
  ])
    assert.equal(matches(text), undefined, text)
})
test('release dates, catalog dates and article sidebars cannot supply the event date', async (t) => {
  const { a, start, publish, sources } = await setup(t)
  const anchor = await publish(a)
  const article = 'https://www.canada.ca/en/news/archive/finch'
  const aside =
    '<aside><p>16 October 2012</p><p>The sinking of <abbr>SS</abbr> <em>Winter Finch</em> on 15 October 2012 prompted an inquiry.</p></aside>'
  const testPage = async (value, body) => {
    sources.set(article, () => new Response(body, { headers: { 'content-type': 'text/html' } }))
    const user = await start(a, { shareChecked: true })
    const result = await user.file(sinking(anchor, article, value))
    await user.stop()
    return result.posted
  }
  const release = '<main><h2>News Release</h2>' + aside + '</main>'
  assert.equal(await testPage(two, release), false)
  assert.equal(await testPage(one, '<main><h2>News</h2>' + aside + '</main>'), false)
  assert.equal(await testPage(one, release), true)
})
test('older local feeds without date columns retain decisions and hide a withdrawn replacement', async (t) => {
  const { a, b, db, publish, report, decide, share, get } = await setup(t)
  const subject = await publish(a)
  const original = await report(a, subject, one, initial.url)
  const replacement = await report(b, subject, two, recovery.url, original)
  await decide(original, 'supersede', 0, 'primary_record', replacement)
  const definition = db.prepare("SELECT sql FROM sqlite_schema WHERE name='recognition_feed'").get().sql
  const fields = db
    .prepare('PRAGMA table_info(recognition_feed)')
    .all()
    .map((r) => r.name)
    .filter((k) => !['previous_value', 'new_value'].includes(k))
  db.exec(
    'DROP VIEW community_feed; DROP VIEW recognition_feed; ' +
      definition.replace('recognition_feed', 'sample_feed') +
      '; CREATE VIEW recognition_feed AS SELECT ' +
      fields.join(',') +
      ' FROM sample_feed',
  )
  db.exec(readFileSync('worker/peer.sql', 'utf8'))
  const summary = async (id) => (await get('contribution/' + id)).contribution.summary
  assert((await summary(original)).includes(two))
  assert((await summary(replacement)).includes(one))
  await share(b, replacement, false)
  assert(!(await summary(original)).includes(two))
})
