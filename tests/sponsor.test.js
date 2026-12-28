import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker from '../worker/index.js'
import { database } from './local.js'
import { area, client, initial, recovery, link, documents, book } from './coast-flow.js'
const search = '/api/sponsor/search',
  extract = '/api/sponsor/extract',
  receipt = '/api/sponsor/receipt'
const payload = { topic: 'salvage', retry: 'retry001', year: 2012 }
async function setup(t) {
  const DB = database(),
    db = DB.db,
    env = { DB, PARALLEL_API_KEY: 'server-test-key' },
    calls = []
  db.exec('UPDATE sponsor_pool SET enabled=1,daily=1000,ceiling=10000')
  const call = client((url, init) => worker.fetch(new Request(url, init), env))
  const start = async (key, options = {}, status = 201) => {
    const trip = await call('/api/coast/start', key, { ...area, sponsored: true, ...options }, status)
    if (status !== 201) return trip
    const task = await call('/api/next', trip.key, {})
    const send = (path, b, status) => call(path, trip.key, { assignment: task.assignment, ...b }, status)
    return {
      key,
      trip,
      task,
      send,
      read: () => call(receipt, key, { run: trip.id }),
      find: (opts, status) => send(search, { ...payload, ...opts }, status),
    }
  }
  const join = async () => {
    const { key } = await call('/api/join', null, {}, 201)
    const person = db.prepare('SELECT id FROM people WHERE rowid=last_insert_rowid()').get().id
    db.prepare('INSERT INTO google_accounts VALUES(?,?)').run(person, person)
    return { key, person }
  }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (documents.has(url)) return new Response(documents.get(url))
    calls.push({ url, ...options, body: JSON.parse(options.body) })
    return Response.json({
      results: [
        { url: initial.url, title: 'Test', excerpts: [initial.excerpt], full_content: 'private full text' },
        { url: 'http://localhost' },
        { url: 'https://example.com/?token=hidden' },
      ],
    })
  })
  t.after(() => {
    assert.deepEqual(db.prepare('pragma foreign_key_check').all(), [])
    db.close()
  })
  const user = await join()
  return {
    DB,
    call,
    db,
    env,
    calls,
    start,
    join,
    user,
    a: await start(user.key),
    pool: () => db.prepare('select * from sponsor_pool').get(),
  }
}
test('private search to scoped extract to independent evidence and owner receipt', async (t) => {
  const { a, calls, call, pool, db, user } = await setup(t)
  assert.equal(a.task.sponsor.remaining.fast.week, 100)
  const hit = await a.find()
  assert.equal(hit.results.length, 1)
  assert.equal(hit.results[0].archiveSupported, true)
  assert.ok(!JSON.stringify(hit).includes('private full'))
  assert.equal(calls[0].headers['x-api-key'], 'server-test-key')
  assert.equal(calls[0].redirect, 'manual')
  assert.deepEqual(calls[0].body.search_queries, ['Cocoa Beach 2012 barge salvage'])
  assert.equal(calls[0].body.advanced_settings.max_results, 10)
  assert.equal((await a.find()).replayed, true)
  await a.find({ topic: 'storm' }, 409)
  await a.find({ retry: 'retry002' }, 409)
  const body = { search: hit.id, index: 0, retry: 'extract01' }
  const read = await a.send(extract, body)
  assert.equal((await a.send(extract, body)).replayed, true)
  assert.deepEqual(calls[1].body.urls, [initial.url])
  assert.equal(calls[1].body.advanced_settings.full_content, false)
  assert.equal(calls.length, 2)
  assert.equal((await call(book)).notes.length, 0)
  const saved = await a.send('/api/notes', { ...initial, excerpt: read.results[0].excerpts })
  assert.equal(saved.posted, false)
  await call('/api/coast/share', user.key, { id: saved.id, share: true })
  assert.equal((await call(book)).notes.length, 1)
  await a.send('/api/report', { outcome: 'found', gap: 'independent' })
  await a.find({}, 403)
  db.exec(readFileSync('worker/sponsor.sql', 'utf8'))
  assert.equal(pool().spent, 2)
  const log = await a.read()
  assert.equal(log.remaining.extract.week, 99)
  assert.equal(log.remaining.fast.expedition, 49)
  assert.match(log.personalSetup, /search-mcp/)
  assert.doesNotMatch(JSON.stringify(log), /Test|Finch|server-test-key|https:\/\/www.thegazette/)
})
test('last shared unit cannot be overspent across accounts, retries or modes', async (t) => {
  const { DB, a, calls, start, join, db, pool } = await setup(t)
  const b = await start((await join()).key)
  db.exec('UPDATE sponsor_pool SET daily=1,ceiling=6')
  await a.find({ mode: 'advanced' }, 429)
  const race = await Promise.all(
    [a, b].map(
      async (x) =>
        (
          await worker.fetch(
            new Request('https://everylostship.com' + search, {
              method: 'POST',
              headers: { authorization: 'Bearer ' + x.trip.key, 'content-type': 'application/json' },
              body: JSON.stringify({ ...payload, assignment: x.task.assignment }),
            }),
            { DB, PARALLEL_API_KEY: 'server-test-key' },
          )
        ).status,
    ),
  )
  assert.deepEqual(race.sort(), [200, 429])
  assert.equal(calls.length, 1)
  db.exec('UPDATE sponsor_pool SET day=day-1,daily=10')
  await a.find({ retry: 'advanced1', mode: 'advanced' })
  assert.equal(pool().spent, 6)
  assert.equal(pool().today, 5)
  await b.find({ retry: 'another1', topic: 'storm' }, 429)
})
test('reject arbitrary access, invalid parameters and foreign results before billing', async (t) => {
  const { a, db, calls, start, join, call, env, user } = await setup(t)
  const b = await start((await join()).key)
  for (const opts of [
    { mode: 'deep' },
    { topic: 'pizza' },
    { max_results: 120 },
    { year: 1923 },
    { terms: 'https://foo' },
    { terms: 'els_a_' + 'a'.repeat(32) },
    { anchor: 'Paris' },
  ])
    await a.find(opts, 400)
  await call(search, null, payload, 401)
  await a.send(extract, { url: initial.url, retry: 'testtest' }, 400)
  await b.find({ assignment: a.task.assignment }, 403)
  await call(receipt, b.key, { run: a.trip.id }, 404)
  await call(receipt, a.trip.key, { run: a.trip.id }, 403)
  const hit = await a.find()
  await b.send(extract, { search: hit.id, index: 0, retry: 'retry002' }, 409)
  const plain = await start(user.key, { sponsored: false })
  assert.equal(plain.task.sponsor, undefined)
  await plain.find({}, 403)
  db.exec('UPDATE sponsor_pool SET enabled=0')
  await b.find({}, 429)
  await start(user.key, {}, 503)
  db.exec('UPDATE sponsor_pool SET enabled=1')
  db.prepare('INSERT INTO sponsor_blocks VALUES(?)').run(user.person)
  await a.find({}, 403)
  await start(user.key, {}, 503)
  db.prepare('UPDATE runs SET stopped=1 WHERE id=?').run(b.trip.id)
  await b.find({}, 401)
  delete env.PARALLEL_API_KEY
  await start(user.key, {}, 503)
  assert.equal(calls.length, 1)
})
test('ambiguous provider failures stay charged and never expose secrets', async (t) => {
  const { a, pool } = await setup(t)
  const failures = [
    () => new Response(null, { status: 302, headers: { Location: 'https://example.com' } }),
    () => {
      throw Error('secret')
    },
    () => new Response('secret', { status: 429 }),
    () => new Response('x'.repeat(256001)),
    () => Response.json({ error: 'secret' }),
  ]
  for (const [i, impl] of failures.entries()) {
    globalThis.fetch.mock.mockImplementation(impl)
    const op = { retry: 'failure0' + i, topic: a.task.sponsor.topics[i] }
    assert.doesNotMatch(JSON.stringify(await a.find(op, 502)), /secret|test-key/)
    await a.find(op, 409)
  }
  assert.equal(globalThis.fetch.mock.callCount(), 5)
  assert.equal(pool().spent, 5)
  assert.equal((await a.read()).usage[0].uncertain, 5)
})
test('only reviewed independent handoffs unlock limited weekly boosts', async (t) => {
  const { a, db, join, start, user, call } = await setup(t)
  const award = db.prepare("INSERT INTO sponsor_awards(person,question,via) VALUES(?,'cb-barge',?)")
  assert.throws(() => award.run(user.person, 'invented'), /eligible/)
  const first = await a.send('/api/notes', initial)
  await call('/api/coast/share', user.key, { id: first.id, share: true })
  const user2 = await join(),
    b = await start(user2.key, { share: true })
  const second = await b.send('/api/notes', recovery)
  const edge = await b.send('/api/notes', link(first.id, second.id))
  for (const u of [user, user2]) {
    award.run(u.person, edge.id)
    assert.throws(() => award.run(u.person, edge.id))
  }
  assert.equal((await b.read()).bonus, 25)
  assert.equal((await a.read()).remaining.fast.week, 125)
  db.exec('UPDATE sponsor_awards SET revoked=1')
  assert.equal((await a.read()).bonus, 0)
})

test('weekly balance follows the owner, while the expedition limit persists through rollover', async (t) => {
  const { a, start, db, user, call } = await setup(t)
  const old = Date.now()
  t.mock.method(Date, 'now', () => old)
  const allowance = () => call('/api/sponsor/allowance', user.key, {})
  const startTime = (await allowance()).weeklyReset - 604800000
  // Seed earlier calls within this week and exercise the last actual request.
  const seed =
    db.prepare(`INSERT INTO sponsor_calls(id,person,run,task,retry,fingerprint,created,kind,units,state)
 VALUES(?,?,?,?,?,?,?,'advanced',5,'delivered')`)
  for (let n = 0; n < 3; n++) {
    const agent = n === 0 ? a : await start(user.key)
    for (let j = 0; j < (n === 0 ? 9 : n === 1 ? 10 : 5); j++) {
      const id = 'historical' + n + '-' + j
      seed.run(id, user.person, agent.trip.id, agent.task.assignment, id, id, startTime)
    }
  }
  assert.equal((await allowance()).remaining.advanced.week, 1)
  await a.find({ mode: 'advanced' })
  assert.equal((await allowance()).remaining.advanced.week, 0)
  const fresh = await start(user.key)
  await fresh.find({ mode: 'advanced' }, 429)
  const nextWeek = startTime + 604800001
  t.mock.method(Date, 'now', () => nextWeek)
  db.prepare('update runs set expires=?').run(nextWeek + 60000)
  assert.equal((await allowance()).remaining.advanced.week, 25)
  await a.find({ mode: 'advanced', retry: 'nextweek', topic: 'inquiry' }, 429)
  await fresh.find({ mode: 'advanced' })
  assert.equal((await fresh.read()).remaining.advanced.week, 24)
})
test('pending duplicates, concurrency cap, stale reservations and cache cleanup', async (t) => {
  const { a, pool, db, DB } = await setup(t)
  let unblock
  const gate = new Promise((resolve) => {
    unblock = resolve
  })
  const original = globalThis.fetch.mock
  const ready = Promise.withResolvers()
  let active = 0
  globalThis.fetch.mock.mockImplementation(async () => {
    if (++active === 2) ready.resolve()
    await gate
    return Response.json({ results: [] })
  })
  const first = a.find()
  const second = a.find({ topic: 'inquiry', retry: 'second-task' })
  await ready.promise
  assert.equal(active, 2)
  await a.find({}, 409)
  await a.find({ topic: 'storm', retry: 'third-task' }, 429)
  unblock()
  await Promise.all([first, second])
  assert.equal(original.callCount(), 2)
  assert.equal(pool().spent, 2)
  db.exec("UPDATE sponsor_cache SET expires=1;UPDATE sponsor_calls SET state='pending',created=1")
  await worker.scheduled(null, { DB })
  assert.equal(db.prepare('SELECT count(*) n FROM sponsor_cache').get().n, 0)
  assert.equal(db.prepare('SELECT uncertain FROM sponsor_daily').get().uncertain, 2)
  await a.find({}, 409)
})
test('rolling throttle and expired grant do not reach the provider', async (t) => {
  const { a, calls, db } = await setup(t)
  for (let i = 0; i < 12; i++)
    await a.find({ retry: 'different' + i, terms: 'Finch ' + String.fromCharCode(i + 65) })
  await a.find({}, 429)
  db.exec('UPDATE runs SET expires=0')
  await a.find({}, 401)
  assert.equal(calls.length, 12)
})
