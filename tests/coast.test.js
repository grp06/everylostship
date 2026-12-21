import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { database } from './local.js'
import worker from '../worker/index.js'
import {
  client,
  documents,
  handoff,
  hypothesisFlow,
  owner,
  initial,
  recovery,
  link,
  area,
  book,
} from './coast-flow.js'

function setup(t) {
  const DB = database(),
    db = DB.db,
    sources = new Map(documents)
  t.after(() => {
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
    db.close()
  })
  const fetch = t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(sources.has(url), 'unexpected network access')
    return new Response(sources.get(url))
  })
  const call = client((url, init) => worker.fetch(new Request(url, init), { DB }))
  const verify = async (key, id) => {
    const user = (await call('/api/me', key, {})).challenge.split('/').at(-1)
    db.prepare('UPDATE people SET github_id=? WHERE id=?').run(id, user)
  }
  return { call, db, sources, fetch, verify, DB }
}
test('local handoff, private review, contributor credit, retraction and restore', async (t) => {
  const { call, verify } = setup(t)
  await handoff(call, verify)
})
test('additive migration can be repeated over existing research and published notes', async (t) => {
  const { call, db } = setup(t)
  const a = await owner(call, { share: true })
  await a.save(initial)
  const before = await call(book)
  db.exec(readFileSync('worker/schema.sql', 'utf8'))
  db.exec(readFileSync('worker/coast.sql', 'utf8'))
  assert.deepEqual(await call(book), before)
  assert.equal((await a.log()).points, 1)
})
test('two owners reserve different lanes, parallel retries converge and the deadline is enforced', async (t) => {
  const { call, db } = setup(t)
  const [a, b] = await Promise.all([owner(call, { minutes: 30, share: true }), owner(call)])
  assert.notEqual(a.brief.method, b.brief.method)
  const briefs = await Promise.all(Array.from({ length: 6 }, () => call('/api/next', a.session.key, {})))
  assert.ok(briefs.every((x) => x.assignment === a.brief.assignment))
  const notes = await Promise.all(Array.from({ length: 5 }, () => a.save(initial)))
  assert.ok(notes.every((n) => n.id === notes[0].id))
  assert.equal(db.prepare('SELECT count(*) n FROM coast_notes').get().n, 1)
  await a.save({ ...initial, gap: 'dates' }, 409)
  await a.close()
  await a.close('covered', 409)
  assert.notEqual((await call('/api/next', a.session.key, {})).assignment, a.brief.assignment)
  db.prepare('UPDATE runs SET expires=0 WHERE id=?').run(b.session.id)
  await b.save(initial, 401)
})
test('place isolation, credentials, blind brief, no user-controlled sharing or target ID', async (t) => {
  const { call } = setup(t)
  const a = await owner(call, { share: true })
  const first = await a.save(initial)
  const end = await a.save(recovery)
  const blind = await owner(call, { mode: 'blind' })
  assert.deepEqual(blind.brief.notes, [])
  await blind.save(link(first.id, end.id), 403)
  const other = await owner(call, { question: 'cb-history' })
  await other.save(link(first.id, end.id), 409)
  await other.save(initial, 400)
  await call('/api/coast/start', a.key, { ...area, place: 'cocoa' }, 400)
  await call('/api/coast/me', blind.session.key, {}, 403)
  await call('/api/coast/share', a.session.key, { id: first.id, share: false }, 403)
  await call('/api/notes', null, initial, 401)
  await call('/api/notes', a.key, initial, 404)
  await call('/api/coast/book?place=cocoa&question=cb-barge', null, undefined, 404)
  await blind.save({ ...initial, assignment: a.brief.assignment }, 409)
  await blind.save({ ...initial, share: true }, 400)
  await a.save({ ...initial, person: 'pretend' }, 400)
  await call('/api/stop', a.key, { id: a.session.id })
  await a.save(initial, 401)
})
test('unapproved, missing and sensitive sources never enter the shared book', async (t) => {
  const { call, fetch } = setup(t)
  const a = await owner(call, { share: true })
  const note = await a.save({ ...initial, url: 'https://unknownarchive.org/news' })
  assert.equal(note.state, 'manual source')
  await a.share(note.id, true, 409)
  for (const patch of [
    { url: 'http://localhost:8888/a' },
    { url: 'https://somewhere.org/?token=x' },
    { reasoning: 'My exact coordinates and GPS are secret.' },
    { excerpt: initial.excerpt.replace('Cocoa Beach', 'Cocoa') },
    { excerpt: initial.excerpt.replace('14', '32') },
    { craft: 'yacht' },
    { gap: 'constructor' },
    { excerpt: initial.excerpt.replace('October', 'November') },
    { event: 'sinking' },
  ])
    await a.save({ ...initial, retry: 'bad-fact-1', ...patch }, 400)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(
    (await a.save({ ...initial, retry: 'fake-claim', excerpt: initial.excerpt.replace('Winter', 'Summer') }))
      .state,
    'excerpt not found',
  )
  assert.equal((await call(book)).notes.length, 0)
  assert.equal((await a.log()).points, 0)
})
test('stopping a session during archive retrieval prevents a late write', async (t) => {
  const { call, fetch, db } = setup(t)
  const a = await owner(call, { share: true })
  fetch.mock.mockImplementation(async () => {
    await call('/api/stop', a.key, { id: a.session.id })
    return new Response(initial.excerpt)
  })
  await a.save(initial, 409)
  assert.equal(db.prepare('SELECT count(*) AS n FROM coast_sources').get().n, 0)
  assert.equal((await a.log()).notes.length, 0)
})

test('a neighboring account can be compared without moving either incident or paying a bonus', async (t) => {
  const { call, sources } = setup(t)
  const a = await owner(call, { share: true })
  const b = await owner(call, { share: true, place: 'port-canaveral', question: 'pc-history' })
  const url =
    'https://professionalmariner.com/barge-carrying-navy-torpedo-shell-casings-dry-goods-runs-aground-near-port-canaveral'
  const excerpt = 'A barge ran aground near Port Canaveral in November 2010 during bad weather.'
  sources.set(url, excerpt)
  const outside = await b.save({ ...initial, url, excerpt })
  const first = await a.save(initial)
  const pair = link(first.id, outside.id)
  await a.save(pair, 409)
  const note = await a.save({ ...pair, relation: 'different_incident' })
  assert.equal(note.state, 'proposed')
  const snapshot = await call(book)
  assert.equal(snapshot.notes.length, 2)
  assert.equal(snapshot.references[0].question, 'pc-history')
  assert.equal(snapshot.references[0].event_date, '2010-11')
  assert.equal((await call('/api/coast/book?place=brevard')).notes.length, 3)
  assert.equal((await call(book + '&source=' + snapshot.notes[1].source)).notes.length, 1)
  await b.share(outside.id, false)
  assert.equal((await call(book)).notes.length, 1)
  assert.equal((await call(book)).references.length, 0)
  assert.equal((await a.log()).points, 1)
})

test('one owner using two sessions gets at most one point and copies return a usable original ID', async (t) => {
  const { call, verify, db } = setup(t)
  const a = await owner(call, { share: true })
  await verify(a.key, 3)
  const b = await owner(call, { share: true }, a.key)
  const first = await a.save(initial)
  const copy = await b.save(initial)
  assert.equal(copy.existing, first.id)
  assert.equal(copy.duplicate, true)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM coast_passages').get().n, 1)
  assert.equal(db.prepare('SELECT COUNT(*) n FROM coast_sources').get().n, 1)
  const second = await b.save(recovery)
  await b.save(link(first.id, second.id))
  assert.equal((await a.log()).points, 1)
  assert.equal((await b.log()).points, 1)
  assert.equal((await call(book)).notes.length, 3)
})

test('a third researcher can connect other people’s work, but a copied link earns nothing', async (t) => {
  const { call, verify } = setup(t)
  const users = await Promise.all(
    [1, 2, 3, 4].map(async (id) => {
      const user = await owner(call, { share: true })
      await verify(user.key, id)
      return user
    }),
  )
  const [a, b, c, d] = users
  const start = await a.save(initial)
  const end = await b.save(recovery)
  const first = await c.save(link(start.id, end.id))
  const copy = await d.save(link(start.id, end.id))
  assert.equal(copy.existing, first.id)
  assert.deepEqual(await Promise.all(users.map(async (u) => (await u.log()).points)), [3, 3, 3, 0])
  await b.share(end.id, false)
  assert.deepEqual(await Promise.all(users.map(async (u) => (await u.log()).points)), [1, 0, 0, 0])
})

test('anonymous participants cannot award each other verified handoffs', async (t) => {
  const { call } = setup(t)
  const a = await owner(call, { share: true }),
    b = await owner(call, { share: true })
  const first = await a.save(initial),
    second = await b.save(recovery)
  await b.save(link(first.id, second.id))
  assert.equal((await a.log()).points, 1)
  assert.equal((await b.log()).points, 1)
})

for (const [label, changes] of [
  ['source series', { url: 'https://www.thegazette.co.uk/notice/22222' }],
  [
    'overlapping text',
    { excerpt: 'At Cocoa Beach on 14 October 2012 the barge named Winter Finch was refloated.' },
  ],
  ['uncertain statement', { excerpt: recovery.excerpt.replace('refloated', 'possibly refloated') }],
  ['wire copy', { excerpt: recovery.excerpt + ' According to Reuters.' }],
  ['imprecise date', { excerpt: recovery.excerpt.replace('October 16,', 'October') }],
  ['different vessel', { excerpt: recovery.excerpt.replace('Winter', 'Summer') }],
  ['wrong chronology', { excerpt: recovery.excerpt.replace('16', '13') }],
]) {
  test('a proposed follow-up stays provisional with ' + label, async (t) => {
    const { call, sources, verify } = setup(t)
    const a = await owner(call, { share: true }),
      b = await owner(call, { share: true })
    await verify(a.key, 1)
    await verify(b.key, 2)
    const start = await a.save(initial)
    const reading = { ...recovery, ...changes }
    sources.set(reading.url, reading.excerpt)
    const end = await b.save(reading)
    const pair = await b.save(link(start.id, end.id))
    assert.equal(pair.state, 'proposed')
    assert.equal((await a.log()).points, 1)
    assert.ok((await b.log()).points <= 1)
  })
}
test('a conflicting name merits comparison credit without merging competing claims', async (t) => {
  const { call, sources, verify } = setup(t)
  const a = await owner(call, { share: true }),
    b = await owner(call, { share: true })
  await verify(a.key, 1)
  await verify(b.key, 2)
  const first = await a.save(initial)
  const excerpt = 'The barge called Summer Finch was stranded in rough seas at Cocoa Beach, October 14, 2012.'
  sources.set(recovery.url, excerpt)
  const other = await b.save({ ...recovery, event: 'grounding', excerpt })
  const edge = await b.save({ ...link(first.id, other.id), relation: 'challenge' })
  assert.equal(edge.state, 'comparison')
  assert.equal((await a.log()).points, 3)
  assert.deepEqual(
    (await call(book)).notes.slice(1).map((x) => x.name),
    ['Summer Finch', 'Winter Finch'],
  )
})
test('coverage can be shared anonymously and reduces repeat searches', async (t) => {
  const { call } = setup(t)
  const a = await owner(call)
  const note = await a.save({
    kind: 'attempt',
    retry: 'attempt-1',
    outcome: 'covered',
    reasoning: 'Private spellings tried and search details.',
    gap: 'namesake',
  })
  await a.close('found', 409)
  await a.close('covered')
  assert.equal((await call(book)).notes.length, 0)
  await a.share(note.id, true)
  const b = await owner(call)
  assert.notEqual(a.brief.method, b.brief.method)
  assert.equal(b.brief.notes[0].byline, null)
  assert.doesNotMatch(JSON.stringify(b.brief), /Private spellings/)
  assert.equal((await a.log()).points, 0)
  await a.share(note.id, false)
  assert.equal((await call(book)).notes.length, 0)
})
test('a failed publication rolls back the whole write and can be retried', async (t) => {
  const { call, db } = setup(t)
  const a = await owner(call, { share: true })
  db.exec(
    "CREATE TRIGGER fault BEFORE INSERT ON coast_publications BEGIN SELECT RAISE(ABORT,'offline test'); END",
  )
  await a.save(initial, 503)
  for (const table of ['coast_sources', 'coast_passages', 'coast_notes', 'coast_publications'])
    assert.equal(db.prepare('SELECT COUNT(*) n FROM ' + table).get().n, 0)
  db.exec('DROP TRIGGER fault')
  assert.equal((await a.save(initial)).posted, true)
})
test('note budget remains bounded during concurrent submissions, retries still work at capacity', async (t) => {
  const { call, DB } = setup(t)
  const a = await owner(call)
  const note = (i) => ({ ...initial, retry: 'private-note-' + i })
  const replies = await Promise.all(
    Array.from({ length: 15 }, async (_, i) => {
      const r = await worker.fetch(
        new Request('https://everylostship.com/api/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + a.session.key },
          body: JSON.stringify({ ...note(i), assignment: a.brief.assignment }),
        }),
        { DB },
      )
      return r.status
    }),
  )

  assert.equal(replies.filter((x) => x === 200).length, 12)
  assert.equal(replies.filter((x) => x === 409).length, 3)
  const owned = await a.log()
  assert.equal(owned.notes.length, 12)
  assert.equal((await a.save(owned.notes[0].reading)).id, owned.notes[0].id)
})

test('a new independent comparison can award an earlier hypothesis without exposing withdrawn material', async (t) => {
  const { call, sources, verify } = setup(t)
  const { a, b, h, weak, hypothesis, root } = await hypothesisFlow(call, verify, sources)
  await h.share(weak.id, false)
  assert.equal((await h.log()).points, 0)
  assert.equal((await b.log()).points, 3)
  assert.ok(!JSON.stringify(await call(book)).includes(hypothesis.id))
  await a.share(root.id, false)
  assert.equal((await call(book)).progress.find((p) => p.question === area.question).advanced, 0)
})
test('a duplicate source cannot create a new handoff by attaching an arbitrary hypothesis ID', async (t) => {
  const { call } = setup(t)
  const a = await owner(call, { share: true })
  const start = await a.save(initial),
    end = await a.save(recovery)
  await a.save({ ...link(start.id, end.id), tests: start.id }, 409)
  assert.equal((await call(book)).notes.length, 2)
})

test('all reservations occupied, then a stopped session releases its lane', async (t) => {
  const { call } = setup(t)
  const users = await Promise.all(Array.from({ length: 8 }, () => owner(call)))
  assert.equal(new Set(users.map((u) => u.brief.method)).size, 8)
  const ninth = await owner(call)
  assert.equal(ninth.brief.busy, true)
  await call('/api/stop', users[0].key, { id: users[0].session.id })
  assert.equal((await call('/api/next', ninth.session.key, {})).method, users[0].brief.method)
})

test('draft a full link privately, then publish just the chosen evidence and relationship', async (t) => {
  const { call } = setup(t)
  const a = await owner(call),
    stranger = await owner(call)
  const first = await a.save({
    ...initial,
    publisher: 'Private publisher field',
    language: 'English',
    title: 'Private title',
  })
  const end = await a.save(recovery)
  const edge = await a.save(link(first.id, end.id))
  assert.equal(edge.posted, false)
  assert.equal((await a.log()).notes.find((n) => n.id === first.id).reading.title, 'Private title')
  await stranger.save(link(first.id, end.id), 409)
  await a.share(edge.id, true, 409)
  await a.share(first.id)
  await a.share(edge.id, true, 409)
  await a.share(end.id)
  assert.equal((await call(book)).notes.length, 2)
  assert.equal((await a.share(edge.id)).posted, true)
  const result = await call(book)
  assert.equal(result.notes.length, 3)
  assert.doesNotMatch(JSON.stringify(result), /Private publisher|Private title|synthetic voyage/)
})
test('reviewed exact article route works offline while adjacent routes remain private', async (t) => {
  const { call, fetch, sources } = setup(t)
  const a = await owner(call, { share: true })
  const url = 'https://www.wftv.com/news/local/barge-beached-brevard/287786756'
  sources.set(url, initial.excerpt)
  const matched = await a.save({ ...initial, url: url + '/' })
  assert.equal(matched.posted, true)
  assert.equal((await a.log()).points, 0)
  assert.equal((await a.save({ ...initial, retry: 'other-item', url: url + '9' })).posted, false)
  assert.equal(fetch.mock.callCount(), 1)
})
test('reopen a file-backed pilot with the same public record and private ownership', async (t) => {
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'coast-test-'))
  const file = join(dir, 'research.sqlite')
  let DB = database(file)
  t.after(() => {
    DB.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  t.mock.method(globalThis, 'fetch', async () => new Response(initial.excerpt))
  const call = client((url, init) => worker.fetch(new Request(url, init), { DB }))
  const a = await owner(call, { share: true })
  const first = await a.save(initial)
  DB.db.close()
  DB = database(file)
  assert.equal((await call(book)).notes[0].id, first.id)
  assert.equal((await a.log()).points, 1)
  await a.share(first.id, false)
  assert.equal((await call(book)).notes.length, 0)
})

test('a partial citation stays owner-only even on a shared expedition', async (t) => {
  const { call, db, fetch } = setup(t)
  const a = await owner(call, { share: true })
  assert.ok(a.brief.craftTypes.includes('bulk carrier'))
  assert.equal(a.brief.privateLead.shareable, false)
  const note = {
    kind: 'attempt',
    retry: 'open-archive',
    gap: 'dates',
    outcome: 'partial',
    reasoning: 'A second document is needed to connect these dates.',
    page: 'Search excerpt',
    url: initial.url,
    excerpt: 'A rejected date belongs to a different vessel on the same page.',
  }
  for (const patch of [
    { excerpt: '' },
    { outcome: 'covered' },
    { url: 'http://localhost/page' },
    { url: 'https://archive.org/test?token=abc' },
    { url: 'https://archive.org/test?siteid=1234' },
    { reasoning: 'The reported position is latitude 22.113423' },
    { anchor: 'somewhere' },
  ])
    await a.save({ ...note, ...patch }, 400)
  const saved = await a.save(note)
  assert.equal(saved.state, 'private lead')
  assert.deepEqual(saved.reportBody, { assignment: a.brief.assignment, outcome: 'partial', gap: 'dates' })
  for (const [extra, hint] of [
    [{ retry: 'confused' }, /Omit retry/],
    [{ gap: 'Find another document' }, /gap key/],
    [{ outcome: 'lead' }, /one outcome/],
  ]) {
    const rejected = await call('/api/report', a.session.key, { ...saved.reportBody, ...extra }, 400)
    assert.match(rejected.error, hint)
  }
  assert.equal(saved.posted, false)
  assert.deepEqual(await a.save(note), saved)
  await a.save({ ...note, page: 'Other source' }, 409)
  await a.close('found', 409)
  assert.ok((await call('/api/report', a.session.key, saved.reportBody)).finished)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await a.log()).notes[0].reading.excerpt, note.excerpt)
  assert.equal((await a.log()).notes[0].shareable, false)
  await a.share(saved.id, true, 409)
  const other = await owner(call)
  await other.share(saved.id, true, 404)
  assert.equal((await other.log()).notes.length, 0)
  assert.deepEqual(other.brief.notes, [])
  assert.deepEqual(other.brief.coverage, [])
  assert.equal((await call(book)).notes.length, 0)
  for (const name of ['coast_publications', 'coast_sources', 'coast_passages', 'coast_credit'])
    assert.equal(db.prepare('SELECT count(*) n FROM ' + name).get().n, 0)
})

test('the new archive routes are document-specific and preserve verbatim checks', async (t) => {
  const { call, sources, fetch } = setup(t)
  const a = await owner(call, { question: 'cb-modern' })
  const url =
    'https://knowledge.aidr.org.au/resources/maritimecoastal-lake-illawarra-sinking-and-tasman-bridge-collapse-1975'
  const note = {
    ...initial,
    url,
    craft: 'bulk carrier',
    excerpt: initial.excerpt.replace('barge', 'bulk carrier').replace('2012', '2010'),
  }
  sources.set(url, note.excerpt)
  assert.equal((await a.save({ ...note, url: url + '?copy=1', retry: 'bad-link-1' })).state, 'manual source')
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(
    (await a.save({ ...note, retry: 'falsified', excerpt: note.excerpt.replace('Finch', 'Forest') })).state,
    'excerpt not found',
  )
  assert.equal((await a.save(note)).state, 'matched')
})

test('a blocked source can be bookmarked without padding an excerpt with menus', async (t) => {
  const { call, fetch } = setup(t)
  const a = await owner(call, { share: true })
  const note = {
    kind: 'attempt',
    gap: 'independent',
    retry: 'blocked-site',
    url: initial.url,
    reasoning: 'The retrieved text contained only navigation links.',
    outcome: 'inaccessible',
  }
  await a.save({ ...note, excerpt: initial.excerpt }, 400)
  await a.save({ ...note, url: 'https://example.org/private' }, 400)
  const saved = await a.save(note)
  assert.equal(saved.state, 'unread source')
  assert.equal(saved.posted, false)
  assert.equal((await a.log()).notes[0].reading.url, note.url)
  assert.equal(saved.reportBody.outcome, 'inaccessible')
  await a.share(saved.id, true, 409)
  assert.ok((await call('/api/report', a.session.key, saved.reportBody)).finished)
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual((await call(book)).notes, [])
})
