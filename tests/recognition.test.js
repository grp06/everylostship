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
  t.mock.method(
    globalThis,
    'fetch',
    async (url) => new Response(sources.get(url) || '', { status: sources.has(url) ? 200 : 404 }),
  )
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
  const start = async (auth) => {
    const { key, id } = await call('/api/coast/start', auth, { ...area, mode: 'extend', share: false }, 201)
    const agent = { authorization: 'Bearer ' + key }
    const { assignment, dispatch } = await call('/api/next', agent, {})
    return {
      agent,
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
  const report = async (auth, subject, date, url, target, publish = true) => {
    const session = await start(auth)
    const payload = {
      subject,
      predicate: 'sinking',
      value: date,
      url,
      kind: 'event',
      qualification: 'incomplete',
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
test('high-value area and vessel awards require narrow reviewed evidence and expire with the underlying observations', async (t) => {
  const { env, call, get, share, a, b, c, sources, decide, scores } = await setup(t)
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
  assert.deepEqual(await scores(), [2, 2, 0])
  await decide(first.id, 'support', 0, 'incident_area')
  await decide(proposal.id, 'support', 0, 'identity_checked')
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
test('first-credit review shares attention across new contributors, oldest first', async (t) => {
  const { a, b, c, publish, report, call, admin, decide, share } = await setup(t)
  const subject = await publish(a)
  const first = await report(b, subject, one, initial.url)
  const second = await report(b, subject, two, recovery.url)
  const third = await report(c, subject, two, 'https://www.thegazette.co.uk/notice/34336')
  const pending = async (after = 0) => (await call(ops + '?first=1&after=' + after, admin)).items
  const waiting = await pending()
  assert.deepEqual(
    waiting.map((r) => r.id),
    [first, third],
  )
  assert.deepEqual(
    (await pending(waiting[0].seq)).map((r) => r.id),
    [third],
  )
  await decide(first, 'decline', 0, 'wrong_event')
  assert.deepEqual(
    (await pending()).map((r) => r.id),
    [second, third],
  )
  await decide(second)
  assert.deepEqual(
    (await pending()).map((r) => r.id),
    [third],
  )
  await share(b, second, false)
  assert.deepEqual(
    (await pending()).map((r) => r.id),
    [third],
  )
  await share(c, third, false)
  assert.deepEqual(await pending(), [])
  await call(ops + '?history=1&first=1', admin, undefined, 400)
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
  assert.equal(queue.items[0].id, correction)
  assert(!JSON.stringify([queue, await get('activity'), await call(record)]).includes(original))
  await decide(correction)
  assert.deepEqual(await scores(), [2, 5, 0])
  await share(a, original)
  assert.deepEqual(await scores(), [2, 5, 0])
  assert.equal((await call(record)).counts.disputes, 0)
  assert.equal((await get('contribution/' + correction)).contribution.assessment, 'reviewed')
})
