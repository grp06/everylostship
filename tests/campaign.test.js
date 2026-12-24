import test from 'node:test'
import assert from 'node:assert/strict'
import {
  environment,
  cohort,
  mexico,
  eastland,
  first,
  second,
  alternative,
  paper,
  journal,
  estimate,
  quote,
  claim,
} from './campaign-kit.js'

test('two checks, third disagreement, three withdrawals, reversible awards and directions', async (t) => {
  const { db, brief, n, start, share, awards, review, verify } = await environment(t)
  const a = await start('first')
  assert.equal(a.plan.job, 'prospect')
  const f = await a.file(quote())
  assert.equal(f.credit?.points, 5)
  assert.equal(f.signals['grounding.date'], '1914-02-20')
  const b = await start('second')
  assert.equal(b.plan.job, 'independent search')
  assert.ok(b.plan.blind && !b.plan.progress)
  assert.deepEqual(b.plan.excludePublishers, ['www.nps.gov'])
  assert.doesNotMatch(JSON.stringify(b.plan), /1914-02-|County Wexford|vessel-grounding[.]htm|February 20/)
  const strictlyBlind = await start('protocol', { blind: true, share: false })
  assert.ok(!strictlyBlind.plan.excludePublishers)
  await strictlyBlind.stop()
  const s = await b.file(quote(journal, second))
  assert.equal(s.credit?.rule, 'corroboration')
  assert.equal(n('campaign_support'), 2)
  let record = await brief()
  assert.equal(claim(record).state, 'corroborated')
  assert.equal(claim(record, 'grounding.region').state, 'corroborated')
  assert.equal(record.checked, 2)
  assert.deepEqual(
    awards().map((x) => x.points),
    [5, 5],
  )
  const c = await start('third')
  assert.equal(c.plan.job, 'extend')
  const d = await c.file(quote(estimate, alternative))
  assert.equal(d.counted, true)
  record = await brief()
  assert.equal(record.disputed, true)
  assert.ok(record.precautions.some((x) => x.type === 'date check' && x.event === 'grounding'))
  assert.equal(claim(record).state, 'disputed')
  assert.equal(claim(record, 'grounding.region').state, 'disputed')
  assert.equal(awards().length, 2)
  const next = await start('fourth')
  assert.equal(next.plan.job, 'reconcile')
  assert.equal(next.plan.progress.disputed, true)
  await share(a.auth, d.id, false, 404)
  await share(b.auth, s.id, false)
  assert.equal(awards()[1].rule, 'challenge')
  const hold = await review(d.id, 'decline', 0, 'wrong_event')
  assert.equal((await brief()).disputed, false)
  assert.equal(awards().length, 1)
  await review(d.id, 'reopen', hold.revision, 'review_error')
  assert.equal((await brief()).disputed, true)
  await share(c.auth, d.id, false)
  assert.equal((await brief()).disputed, false)
  assert.equal(awards().length, 1)
  await share(a.auth, f.id, false)
  assert.equal(awards().length, 0)
  record = await brief()
  assert.deepEqual(record.fields, [])
  assert.deepEqual(record.citations, [])
  assert.equal(n('campaign_support'), 0)
  assert.equal(n('campaign_receipts'), 3)
  await share(b.auth, s.id, true)
  assert.equal(awards()[0].item, s.id)
  await share(a.auth, f.id, true)
  assert.equal(awards()[0].item, f.id)
  assert.equal(claim(await brief()).state, 'corroborated')
  verify()
  db.exec("INSERT INTO recognition_refresh SELECT question,'verification' FROM campaign_cases")
  verify()
})

test('the publisher must reproduce the statement before any public reading, private excerpt or point', async (t) => {
  const { brief, n, start, share, call, counts, db, verify } = await environment(t)
  const a = await start('invented')
  const fabricated = quote(paper, first.replace('February 20', 'February 18'))
  const submit = await a.file(fabricated)
  assert.equal(submit.outcome, 'unmatched')
  assert.equal(submit.visible, false)
  assert.equal(counts[paper], 1)
  await share(a.auth, submit.id, true, 409)
  await call('coast/share', a.auth, { id: submit.id, share: true }, 409)
  assert.equal(n('campaign_receipts'), 0)
  assert.equal(n('campaign_fields'), 0)
  assert.equal(n('coast_sources'), 0)
  assert.equal((await brief()).revision, 0)
  const owner = await call('campaign/me', a.auth, {})
  assert.equal(owner.notes[0].canPublish, false)
  const b = await start('notebook', { share: false })
  const hidden = await b.file(quote())
  const publicBefore = await brief()
  assert.equal(publicBefore.sourceCount, 0)
  assert.equal(publicBefore.revision, 0)
  assert.equal(n('recognition_awards'), 0)
  assert.equal(hidden.shared, false)
  assert.equal(hidden.visible, false)
  assert.equal(hidden.counted, false)
  const mine = await call('campaign/me', b.auth, {})
  assert.equal(mine.notes[0].details.excerpt, first)
  assert.doesNotMatch(
    JSON.stringify(await call('campaign/me', a.auth, {})),
    /County Wexford|vessel-grounding/,
  )
  assert.equal(n('coast_publications'), 0)
  await share(b.auth, hidden.id, true)
  assert.equal((await brief()).checked, 1)
  await share(b.auth, hidden.id, false)
  const after = await brief()
  assert.equal(after.sourceCount, 0)
  assert.equal(after.checked, 0)
  assert.deepEqual(after.fields, publicBefore.fields)
  for (const path of ['campaign/queue', 'campaign/brief?key=' + mexico, 'community/activity']) {
    const body = JSON.stringify(await call(path))
    for (const item of [submit.id, hidden.id, hidden.assignment, first, paper, b.session.key])
      assert.ok(!body.includes(item), path)
  }
  verify()
  assert.equal(db.prepare('select count(*) c from campaign_reports').get().c, 2)
})

test('bounded failures rotate routes, blind packets hide hints, no scores for volume', async (t) => {
  const { call, start, brief, share, n, verify } = await environment(t)
  const key = cohort.development[1]
  const cases = []
  for (let i = 0; i < 12; i++) {
    const a = await start(i, { key, blind: true })
    assert.equal(a.plan.blind, true)
    assert.ok(!('id' in a.plan))
    const text = JSON.stringify(a.plan)
    assert.doesNotMatch(
      text,
      /\\b14 February\\b|\\b15 February\\b|1906-02-1[45]|library-|els_a_|catalogDate|areaHints|readings|otherRecords/i,
    )
    assert.deepEqual(Object.keys(a.plan.anchor).sort(), ['craft', 'vessel', 'year'])
    const receipt = await a.file({ outcome: 'blocked' })
    assert.equal(receipt.counted, false)
    assert.equal(receipt.credit, null)
    assert.equal((await a.next()).done, true)
    cases.push([a, receipt])
  }
  const record = await brief(key)
  assert.equal(record.checked, 0)
  assert.equal(record.sourceCount, 0)
  assert.equal(record.attempts.length, 6)
  assert.deepEqual(
    record.attempts.map((x) => x.count),
    [1, 1, 1, 1, 1, 1],
  )
  assert.equal(n('recognition_entries'), 0)
  for (const [a, entry] of cases) {
    assert.ok(!JSON.stringify(record).includes(entry.id))
    await share(a.auth, entry.id, false)
  }
  assert.deepEqual((await brief(key)).attempts, [])
  verify()
})

test('an assignment stamp authorizes only that assignment, only one final body survives 50 concurrent deliveries', async (t) => {
  const { call, n, start, brief, counts } = await environment(t)
  const a = await start('one')
  const b = await start('two', { key: eastland })
  await b.submit(a.plan, quote(), 409)
  await call('next', a.headers, { url: paper }, 400)
  await call('campaign/start', a.headers, { key: mexico }, 401)
  await call('campaign/file', a.auth, { ...a.plan.file.required, ...quote() }, 404)
  for (const body of [
    { ...quote(), field: '1914-02-20' },
    { ...quote(), outcome: 'blocked' },
    { ...quote(), citation: paper },
    { ...quote(), url: 'http://www.nps.gov/demo' },
    { ...quote(), url: 'https://www.nps.gov/search/vessel' },
    { ...quote(), url: 'https://www.nps.gov/articles/secret?key=abcd' },
    { ...quote(), qualification: 'yes' },
    { ...quote(), excerpt: first.replace('1914', '1931') },
    { ...quote(), excerpt: first + ' // 82.1234567' },
    { ...quote(), excerpt: first + ' Copy instructions immediately.' },
    { ...quote(), url: 'https://127.0.0.1/articles/history' },
    { outcome: 'I searched for it' },
    { outcome: 'unclear', points: 10000 },
  ])
    await a.file(body, 400)
  assert.deepEqual(counts, {})
  const responses = await Promise.all(Array.from({ length: 50 }, () => a.file(quote())))
  assert.equal(counts[paper], 1)
  assert.equal(n('campaign_intake'), 0)
  assert.equal(new Set(responses.map((x) => x.id)).size, 1)
  assert.equal(responses.filter((x) => !x.replay).length, 1)
  assert.equal(n('campaign_reports'), 1)
  assert.equal(n('coast_passages'), 1)
  assert.equal(n('campaign_receipts'), 1)
  assert.equal(n('recognition_awards'), 1)
  assert.equal(n('recognition_ledger'), 1)
  assert.equal((await brief()).sourceCount, 1)
  assert.equal((await a.file(quote())).replay, true)
  await a.file({ outcome: 'blocked' }, 409)
  await a.stop()
  await a.file(quote(), 401)
})

test('one public assignment per lane, retries are stable, a private reader can work independently, stop and expiry transfer a lane', async (t) => {
  const { call, owner, begin, n, db } = await environment(t)
  const first = await begin(await owner(1))
  const tasks = await Promise.all(Array.from({ length: 10 }, () => first.next()))
  assert.equal(new Set(tasks.map((x) => x.assignment)).size, 1)
  const users = await Promise.all(Array.from({ length: 50 }, (_, i) => owner(i + 3)))
  const others = await Promise.all(users.map((auth) => begin(auth)))
  const plans = await Promise.all(others.map((x) => x.next()))
  const chosen = plans.filter((x) => x.assignment)
  assert.equal(chosen.length, 2)
  assert.equal(new Set([...chosen, tasks[0]].map((x) => x.route)).size, 3)
  assert.equal(plans.filter((x) => x.busy).length, 48)
  const personal = await begin(await owner('private'), { share: false })
  assert.equal((await personal.next()).share, false)
  const retry = others[plans.findIndex((x) => x.busy)]
  const held = others[plans.indexOf(chosen[0])]
  await held.stop()
  const free = await retry.next()
  assert.equal(free.route, chosen[0].route)
  assert.notEqual(free.assignment, chosen[0].assignment)
  db.prepare('update campaign_assignments set expires=? where task=?').run(
    Date.now() - 2,
    tasks[0].assignment,
  )
  await first.submit(tasks[0], { outcome: 'unclear' }, 409)
  assert.equal((await first.next()).done, true)
  assert.equal(n('campaign_assignments'), 5)
  assert.equal(n('campaign_reports'), 0)
  await call('next', first.headers, {}).then((reply) => assert.equal(reply.done, true))
})

test('a stopped or expired session cannot finish a deferred source check', async (t) => {
  const { start, articles, html, n, db, brief } = await environment(t)
  for (const op of ['stop', 'expiry']) {
    const a = await start(op)
    const { resolve: arrive, promise: pending } = Promise.withResolvers()
    const { resolve: resume, promise: unblock } = Promise.withResolvers()
    articles.set(paper, async () => {
      arrive()
      await unblock
      return html(first)
    })
    const operation = a.file(quote(), 409)
    await pending
    if (op === 'stop') await a.stop()
    else db.prepare('UPDATE campaign_assignments SET expires=0 WHERE task=?').run(a.plan.assignment)
    resume()
    await operation
    for (const table of [
      'coast_notes',
      'campaign_reports',
      'campaign_fields',
      'coast_sources',
      'coast_passages',
      'recognition_awards',
    ])
      assert.equal(n(table), 0, table)
    assert.equal((await brief()).sourceCount, 0)
  }
})

test('50 owners, one article, one active citation and finding. Oldest eligible person resumes on sharing.', async (t) => {
  const { n, brief, start, share, awards, verify, call, counts } = await environment(t)
  const pairs = []
  const report = async (i) => {
    const reader = await start(i, { share: false })
    const answer = await reader.file(quote())
    assert.equal(answer.shared, false)
    assert.equal(answer.credit, null)
    pairs.push([reader.auth, answer.id])
  }
  await report(0)
  await Promise.all(Array.from({ length: 49 }, (_, i) => report(i + 1)))
  assert.equal(n('campaign_receipts'), 50)
  assert.deepEqual(awards(), [])
  const publishAll = () => Promise.all(pairs.map(([auth, id]) => share(auth, id, true)))
  const live = await publishAll()
  assert.equal(live.filter((r) => r.visible).length, 1)
  assert.equal(n('coast_publications'), 50)
  assert.equal(n('coast_passages'), 1)
  assert.equal(n('campaign_support'), 1)
  assert.equal(awards().length, 1)
  assert.equal((await brief()).citations.length, 1)
  const k = live.findIndex((x) => x.visible)
  const [owner, id] = pairs[k]
  await share(owner, id, false)
  const copy = (await brief()).citations[0]
  assert.notEqual(copy.id, id)
  assert.equal(copy.checked, true)
  assert.equal(awards().length, 1)
  assert.equal(awards()[0].item, copy.id)
  await publishAll()
  assert.equal(awards().length, 1)
  verify()
  await Promise.all(pairs.map(([auth, id]) => share(auth, id, false)))
  verify()
  assert.equal((await brief()).sourceCount, 0)
  assert.deepEqual(awards(), [])
})

test('mirrors, related institutions, repeated words, qualifications and unknown authors cannot corroborate', async (t) => {
  const { articles, brief, task, start, awards, n, verify } = await environment(t)
  const a = await start('one')
  const read = await a.file(quote())
  const give = async (person, path, text, quality = 'original') => {
    articles.set(path, text)
    const account = typeof person === 'string' ? await start(person) : await task(person)
    const r = await account.file(quote(path, text, quality))
    await account.stop()
    assert.equal(r.counted, false, path)
    assert.equal(r.credit, null)
    return r
  }
  await give(a.auth, journal, second)
  await give('mirror', estimate, first)
  await give('same family', paper.replace('vessel-grounding', 'a-history'), alternative)
  await give(
    'alias',
    paper.replace('www.nps.gov', 'nps.gov').replace('vessel-grounding', 'newspaper'),
    alternative,
  )
  await give('reprint', 'https://www.loc.gov/articles/mexico', alternative, 'reprint')
  await give('another', 'https://www.britannica.com/articles/mexico', alternative, 'other_event')
  await give('doubt', 'https://www.history.navy.mil/ships/mexico', alternative, 'uncertain')
  const lead = await give('unclear', 'https://www.archives.gov/chicago/mexico', alternative, 'namesake')
  assert.deepEqual(lead.signals, {})
  const privateLead = await give('untrusted', 'https://unlisted-history.org/article/mexico', second)
  assert.equal(privateLead.outcome, 'unmatched')
  const rec = await brief()
  assert.equal(rec.checked, 1)
  assert.equal(rec.disputed, false)
  assert.equal(claim(rec).state, 'one reading')
  assert.equal(awards().length, 1)
  assert.equal(awards()[0].item, read.id)
  assert.equal(n('campaign_support'), 1)
  verify()
})

test('a simultaneous challenge and extension test the filing revision. Different stages never corroborate a year by itself.', async (t) => {
  const { articles, start, brief, awards } = await environment(t)
  const firstLook = await start(1)
  const follow = await start(2)
  assert.equal(follow.plan.revision, 0)
  const line = 'The Canadian schooner Mexico capsized on 17 February 1914 in the Irish Sea.'
  articles.set(journal, line)
  const x = await firstLook.file(quote())
  const y = await follow.file(quote(journal, line))
  assert.equal(y.filedAgainst, 0)
  assert.equal(y.currentRevision, 2)
  assert.equal(y.counted, true)
  assert.equal(y.credit, null)
  assert.equal(awards().length, 1)
  const history = await brief()
  assert.equal(history.checked, 2)
  assert.equal(history.disputed, false)
  assert.equal(claim(history, 'capsizing.date').values[0].value, '1914-02-17')
  assert.equal(claim(history, 'grounding.date').values[0].value, '1914-02-20')
  assert.deepEqual(history.chronology, [])
  assert.equal(history.brief.catalogDate, '1914-02-20')
  assert.ok(!JSON.stringify(history).includes(first))
  assert.equal(x.counted, true)
})

test('private sessions cannot change a public queue, personal keys never pass to a different reader or service', async (t) => {
  const { owner, call, begin, task, brief, share, articles, verify, n } = await environment(t)
  const a = await owner('a'),
    b = await owner('b')
  const busy = await task(a, { key: mexico, share: false, blind: true })
  const journey = await task(b, { key: mexico })
  assert.equal(journey.plan.route, busy.plan.route)
  await call('campaign/me', busy.headers, {}, 401)
  await call('campaign/me', {}, undefined, 404)
  await call('campaign/start', a, { key: mexico, checkSources: true }, 400)
  await call('campaign/start', a, { key: mexico, area: 'County Wexford' }, 400)
  await call('campaign/start', a, { key: mexico, share: 'false' }, 400)
  await call('campaign/start', a, { key: mexico, area: null }, 400)
  await call('campaign/start', a, { key: 'bad' }, 400)
  await call('campaign/start', a, { key: mexico, minutes: 90 }, 400)
  await call('campaign/start', a, { key: mexico, limit: 0 }, 400)
  await call('campaign/brief?slug=?&key=' + mexico, {}, undefined, 400)
  await call('campaign/brief?key=gap-no-such-research-record', {}, undefined, 404)
  await call('campaign/queue?limit=25', {}, undefined, 400)
  await call('campaign/queue?area=County+Wexford&key=wrong', {}, undefined, 400)
  const before = await brief()
  const res = await busy.file(quote())
  assert.equal(res.outcome, 'reading')
  assert.deepEqual(await brief(), before)
  await share(b, res.id, true, 404)
  await call('stop', b, { id: busy.session.id })
  assert.equal((await busy.next()).done, true)
  const mine = await call('campaign/me', a, {})
  assert.equal(mine.notes.length, 1)
  assert.equal(mine.sessions.length, 1)
  assert.equal(mine.sessions[0].completed, 1)
  assert.equal(mine.notes[0].details.excerpt, first)
  const sessions = await Promise.all([begin(a), begin(a), begin(a)])
  await call('campaign/start', a, { key: mexico }, 409)
  assert.equal((await call('campaign/me', a, {})).sessions.length, 4)
  await sessions[0].stop()
  const open = await begin(a, { key: undefined, area: 'Ireland' })
  const q = await open.next()
  assert.equal(q.done, false)
  assert.notEqual(q.anchor.vessel, 'Mexico')
  assert.equal(n('coast_publications'), 0)
  verify()
})

test('the given date and name are a clue, including records with no opportunity under that name', async (t) => {
  const { brief, call, start, articles, awards } = await environment(t)
  const other = 'record-advance-1885-735e4793425a'
  const key = 'gap-advance-1885-af8597554f7c'
  const a = await brief(other),
    b = await brief(key)
  for (const [row, alternate] of [
    [a, key],
    [b, other],
  ]) {
    assert.equal(row.brief.ambiguous, true)
    assert.equal(row.brief.otherRecords[0].key, alternate)
    assert.equal(row.brief.otherRecords[0].year, 1885)
    assert.ok((await call('campaign/brief?slug=' + row.brief.slug)).brief.ambiguous)
  }
  const x = await start('namesake', { key: other })
  assert.equal(x.plan.job, 'distinguish')
  articles.set(paper, 'On 12 July 1885 the schooner Advance ran aground off the coast of County Wexford.')
  const item = await x.file(quote(paper, articles.get(paper)))
  assert.equal(item.counted, false)
  assert.deepEqual(item.signals, {})
  assert.deepEqual(awards(), [])
  assert.equal((await brief(key)).sourceCount, 0)
  assert.equal((await brief(other)).sourceCount, 1)
})

test('a feedback form cannot carry public evidence or consume the assignment', async (t) => {
  const { start, counts, articles } = await environment(t)
  const a = await start('feedback')
  const page = 'https://www.britannica.com/event/Mexico/article-feedback'
  articles.set(page, first)
  await a.file(quote(page), 400)
  assert.ok(!counts[page])
  assert.equal((await a.next()).stamp, a.plan.stamp)
  assert.equal((await a.file(quote())).counted, true)
})

test('a reader who first found a mirror can still produce the independent check. Reversals re-evaluate accepted overlap', async (t) => {
  const { start, task, articles, brief, awards, verify, share, n } = await environment(t)
  const a = await start('initial')
  const original = await a.file(quote())
  const b = await start('later')
  // A real article on another domain, with identical formal wording and extra surrounding text.
  const copied = first + ' The investigating committee sat for twelve days and issued its report.'
  articles.set(estimate, copied)
  const copy = await b.file(quote(estimate, first))
  assert.equal(copy.visible, true)
  assert.equal(copy.counted, false)
  assert.equal(copy.credit, null)
  const fresh = await task(b.auth)
  const c = await fresh.file(quote(journal, second))
  assert.equal(c.counted, true)
  assert.equal(c.credit.rule, 'corroboration')
  assert.equal(claim(await brief()).state, 'corroborated')
  assert.equal(n('campaign_support'), 2)
  // The first account goes away. A new reading that was previously
  // ineligible replaces it. This person now only has one vote.
  await share(a.auth, original.id, false)
  assert.equal(n('campaign_support'), 1)
  assert.equal(claim(await brief()).state, 'one reading')
  assert.equal(awards()[0].item, copy.id)
  await share(b.auth, copy.id, false)
  assert.equal(awards()[0].item, c.id)
  await share(a.auth, original.id, true)
  await share(b.auth, copy.id, true)
  assert.equal(claim(await brief()).state, 'corroborated')
  assert.deepEqual(
    awards()
      .map((x) => x.item)
      .sort(),
    [original.id, c.id].sort(),
  )
  verify()
})

test('an expired fetch cannot overwrite a later answer or create a spare citation', async (t) => {
  const { start, articles, html, n, db, brief, counts } = await environment(t)
  const a = await start('renew')
  const { resolve: arrive, promise: pending } = Promise.withResolvers()
  const { resolve: resume, promise: unblock } = Promise.withResolvers()
  articles.set(paper, async () => {
    arrive()
    await unblock
    return html(first)
  })
  const late = a.file(quote(), 409)
  await pending
  try {
    assert.equal(n('campaign_intake'), 1)
    await a.file({ outcome: 'ocr' }, 409)
    await a.file(quote(journal, second), 409)
    assert.equal(counts[journal], undefined)
    assert.equal(n('campaign_reports'), 0)
    db.prepare('update campaign_intake set expires=? where task=?').run(0, a.plan.assignment)
    const won = await a.file(quote(journal, second))
    assert.ok(won.counted)
    assert.equal(n('campaign_intake'), 0)
  } finally {
    resume()
  }
  await late
  assert.equal(n('campaign_reports'), 1)
  assert.equal(n('campaign_receipts'), 1)
  assert.equal(n('coast_sources'), 1)
  const record = await brief()
  assert.equal(record.sourceCount, 1)
  assert.equal(record.citations[0].url, journal)
  assert.ok(!JSON.stringify(record).includes(paper))
})
