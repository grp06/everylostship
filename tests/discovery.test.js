import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cargo, post, request } from './research-flow.js'
import worker from '../worker/index.js'
import { database } from './local.js'
import { client, initial } from './coast-flow.js'
import {
  fromBlank,
  voyage,
  scope,
  path,
  resolve,
  assess,
  explore,
  aNote,
  bNote,
  opinion,
} from './discovery-flow.js'
import { cell } from '../worker/discovery.js'
import { contains } from '../worker/world.js'

async function setup(t) {
  const DB = database(),
    CATALOG = database(),
    env = { DB, CATALOG, WORLD_INDEX: true }
  const db = CATALOG.db
  for (const file of ['fixture', 'atlas', 'world']) db.exec(readFileSync('catalog/' + file + '.sql', 'utf8'))
  db.exec(`INSERT INTO atlas_info VALUES(1,'{"sources":[]}');
 INSERT INTO gazetteer VALUES('gn-1','Apia','WS','01','city',-13.83,-171.76,1000);
 INSERT INTO gazetteer_terms VALUES('apia','gn-1');
 INSERT INTO gazetteer VALUES('ne-1','South Pacific Ocean','','','ocean',-40,-130,0);
 INSERT INTO waters VALUES('ne-1',-60,-179,-5,-97,'[[[-179,-5],[-179,-60],[-97,-60],[-97,-5],[-179,-5]]]');
 INSERT INTO chart_cells VALUES(113,-323,'approach',9),(113,-323,'general',3);
 INSERT INTO wrecks VALUES('winter-finch-1912','Winter Finch',1912,'','ship','winter finch','{"sources":[{"id":"wiki"}]}');`)
  const sources = new Map()
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(sources.has(String(url)))
    return new Response(sources.get(String(url)))
  })
  const call = client((url, init) => worker.fetch(new Request(url, init), env))
  const owners = await Promise.all(
    [1, 2, 3, 4].map(async (i) => {
      const key = (await call('/api/join', null, {}, 201)).key
      return (route, body, status) => call(route, key, body, status)
    }),
  )
  t.after(() => {
    assert.deepEqual(DB.db.prepare('PRAGMA foreign_key_check').all(), [])
    DB.db.close()
    db.close()
  })
  return { DB, call, owners, sources }
}
test('empty water to independent research, public dispute, contributor withdrawal and restoration', async (t) => {
  const { DB, call, owners, sources } = await setup(t)
  const { a, b, first, second } = await fromBlank(call, owners, sources)
  const lookup = await call(resolve + first.id)
  assert.ok(lookup.candidates.some((c) => c.record.id === 'w:winter-finch-1912'))
  const ship = 'w:winter-finch-1912'
  const proposal = opinion(b, first, { id: ship }, { retry: 'catalog-1' })
  await call(assess, b.trip.key, proposal)
  await call(assess, b.trip.key, { ...proposal, dimension: 'site', retry: 'catalog-2' }, 409)
  const dossier = await call(resolve + ship)
  assert.equal(dossier.readings[0].subject, first.id)
  assert.equal(dossier.observations[0].name, 'Winter Finch')
  const previous = await call(resolve + second.id)
  DB.db.exec(readFileSync('worker/discovery.sql', 'utf8'))
  assert.deepEqual(await call(resolve + second.id), previous)
  await a.share(first.id, false)
  assert.equal((await call(resolve + ship)).readings.length, 0)
})
test('same-cell concurrent starts share a question, preserve privacy and respect capacity', async (t) => {
  const { DB, call, owners } = await setup(t)
  const arrivals = await Promise.all(owners.map((owner) => owner(explore, { scope }, 201)))
  assert.equal(new Set(arrivals.map((x) => x.question)).size, 1)
  assert.equal(DB.db.prepare('SELECT count(*) n FROM discovery_cells').get().n, 1)
  assert.deepEqual((await call('/api/coast/places?q=Open')).places, [])
  await owners[0]('/api/coast/start', { question: arrivals[0].question, place: arrivals[0].place }, 400)
  for (let i = 1; i < 4; i++) await owners[0](explore, { scope }, 201)
  await owners[0](explore, { scope: { ...scope, lat: 77 } }, 409)
  assert.equal(DB.db.prepare('SELECT count(*) n FROM discovery_cells').get().n, 1)
  assert.equal((await call(path)).discovery.nearby.length, 0)
})
test('broad marine anchors accept only mentions and allow publishing a failed search without declaring absence', async (t) => {
  const { call, owners, sources } = await setup(t)
  const area = { lat: -48.876, lon: -123.393, radiusKm: 15 }
  const a = await voyage(call, owners[0], { scope: area })
  const note = {
    ...aNote,
    anchor: 'South Pacific Ocean',
    excerpt: 'A ship named Winter Finch was reported in the South Pacific Ocean during 1912.',
  }
  sources.set(note.url, note.excerpt)
  await a.save(note, 400)
  await a.save({ ...note, event: 'mention', anchor: 'Apia' }, 400)
  const first = await a.save({ ...note, event: 'mention' })
  assert.equal(first.posted, true)
  const record = (await call(resolve + first.id)).record
  assert.equal(record.role, 'waters')
  assert.equal(record.event, 'mention')
  const b = await voyage(call, owners[1], { scope: area, mode: 'blind' })
  assert.deepEqual(b.task.notes, [])
  assert.deepEqual(b.task.nearby, [])
  assert.deepEqual(b.task.identities, [])
  await call(assess, b.trip.key, {}, 403)
  const attempt = await b.save({
    kind: 'attempt',
    outcome: 'inaccessible',
    retry: 'attempt01',
    gap: 'independent',
    reasoning: initial.reasoning,
  })
  assert.equal(attempt.posted, undefined)
  await a.share(first.id, false)
  const map = await call('/api/atlas?lat=-48.876&lon=-123.393&radiusKm=15')
  assert.equal(map.discovery.nearby[0].attempts, 1)
  assert.equal(map.discovery.nearby[0].observations, 0)
  await owners[2](explore, { scope, join: a.trip.question }, 409)
  await b.share(attempt.id, false)
  assert.deepEqual((await call('/api/atlas?lat=-48.876&lon=-123.393')).discovery.nearby, [])
})
test('separate chart bands, town selection and dateline boundaries', async (t) => {
  const { call } = await setup(t)
  assert.equal((await call('/api/atlas/places?q=APÍA&country=ws')).places[0].name, 'Apia')
  assert.deepEqual((await call('/api/atlas/places?q=Apia&country=US')).places, [])
  assert.equal((await call('/api/atlas?place=gn-1')).scope.lat, scope.lat)
  const map = await call('/api/atlas?place=cocoa-beach&band=approach')
  assert.deepEqual(map.geography.charts.totals, { approach: 9 })
  assert.equal(map.totalRecords, 0)
  await call('/api/atlas?place=cocoa-beach&band=all', null, undefined, 400)
  assert.deepEqual(cell({ lat: 0, lon: 180 }), cell({ lat: 0, lon: -180 }))
  assert.equal(cell({ lat: 90, lon: 100 }).y, 359)
  const outer = [
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0],
      [0, 0],
    ],
    hole = [
      [2, 2],
      [2, 3],
      [3, 3],
      [3, 2],
      [2, 2],
    ]
  assert.equal(contains([outer, hole], 2.5, 2.5), false)
  assert.equal(contains([outer, hole], 4, 2.5), true)
})

test('overlapping cells redirect the same passage to its first public evidence', async (t) => {
  const { owners, call, sources } = await setup(t)
  sources.set(aNote.url, aNote.excerpt)
  const a = await voyage(call, owners[0])
  const b = await voyage(call, owners[1], { scope: { ...scope, lon: -171.74 } })
  const [left, right] = await Promise.all([a.save(aNote), b.save(aNote)])
  const original = left.posted ? left : right,
    duplicate = left.posted ? right : left
  assert.equal(original.posted, true)
  assert.equal(duplicate.posted, false)
  assert.ok(duplicate.duplicate)
  assert.equal(duplicate.existing, original.id)
  assert.equal((await call(path)).discovery.nearby.length, 1)
  assert.equal((await call('/api/coast/discoveries?q=Apia')).notes.length, 1)
})
test('no data and no geographic names still allow coverage without invented evidence', async (t) => {
  const { owners, call } = await setup(t)
  const a = await voyage(call, owners[0], { scope: { lat: 65, lon: -18, radiusKm: 5 } })
  assert.deepEqual(a.task.anchors, [])
  await a.save(aNote, 400)
  const result = await a.save({
    kind: 'attempt',
    outcome: 'partial',
    retry: 'open-sea',
    gap: 'independent',
    reasoning: initial.reasoning,
  })
  assert.ok(result.posted)
  await call(
    '/api/report',
    a.trip.key,
    { assignment: a.task.assignment, gap: 'independent', outcome: 'found' },
    409,
  )
  await call('/api/report', a.trip.key, {
    assignment: a.task.assignment,
    gap: 'independent',
    outcome: 'partial',
  })
  assert.ok((await call('/api/next', a.trip.key, {})).done)
})
test('namesakes can share a vessel label while incident, site and source judgments stay separate', async (t) => {
  const { owners, call, sources } = await setup(t)
  const a = await voyage(call, owners[0])
  const b = await voyage(call, owners[1], { share: false })
  sources.set(aNote.url, aNote.excerpt)
  const first = await a.save(aNote)
  const later = { ...bNote, excerpt: bNote.excerpt.replace('1912', '1930') }
  sources.set(later.url, later.excerpt)
  const other = await b.save(later)
  await call(assess, a.trip.key, opinion(a, first, other), 409)
  await b.share(other.id)
  const incident = opinion(b, other, first, { dimension: 'incident', verdict: 'different' })
  const privateOpinion = await call(assess, b.trip.key, incident)
  assert.ok(!privateOpinion.posted)
  assert.equal((await call(resolve + first.id)).readings.length, 0)
  assert.equal((await b.owner('/api/coast/me', {})).identities[0].id, privateOpinion.id)
  await b.share(privateOpinion.id)
  const r = await call(resolve + first.id)
  assert.equal(r.readings[0].dimension, 'incident')
  assert.equal(r.readings[0].verdict, 'different')
  assert.ok(r.readings[0].signals.includes('dates_differ'))
  await call(assess, b.trip.key, { ...incident, dimension: 'vessel', retry: 'separate-1' }, 200)
  await b.owner('/api/stop', { id: b.trip.id })
  await call(assess, b.trip.key, { ...incident, retry: 'stopped-1' }, 401)
  await call(assess, a.trip.key, { ...incident, assignment: b.task.assignment, retry: 'hijack-01' }, 409)
  await call(assess, a.trip.key, { ...incident, assignment: a.task.assignment, dimension: 'confirmed' }, 400)
})
test('a copied source cannot support a site comparison and a blind task cannot publish one', async (t) => {
  const { owners, call, sources } = await setup(t)
  const a = await voyage(call, owners[0])
  const b = await voyage(call, owners[1])
  const reprint = { ...bNote, excerpt: aNote.excerpt }
  sources.set(aNote.url, aNote.excerpt)
  sources.set(reprint.url, reprint.excerpt)
  const one = await a.save(aNote),
    two = await b.save(reprint)
  const result = await call(resolve + one.id)
  assert.ok(result.candidates.some((c) => c.record.id === two.id && c.signals.includes('possible_reprint')))
  await call(assess, b.trip.key, opinion(b, one, two, { dimension: 'site' }), 409)
  const c = await voyage(call, owners[2], { mode: 'blind' })
  await call(assess, c.trip.key, opinion(c, one, two), 403)
})

test('unplaced leads require a checked vessel name, remain unlocated, and cannot support an incident or site', async (t) => {
  const { owners, call, sources } = await setup(t)
  const a = await voyage(call, owners[0], { scope: { lat: 65, lon: -18, radiusKm: 5 } })
  assert.equal(a.task.allowUnplaced, true)
  const note = {
    ...aNote,
    anchor: 'unplaced',
    event: 'mention',
    excerpt: 'The ship named Winter Finch was reported missing in 1912.',
  }
  sources.set(note.url, note.excerpt)
  await a.save({ ...note, excerpt: 'A ship disappeared without leaving any survivors in 1912.' }, 400)
  await a.save({ ...note, event: 'missing' }, 400)
  const result = await a.save(note)
  assert.ok(result.posted)
  const record = await call(resolve + result.id)
  assert.equal(record.record.role, 'unplaced')
  assert.ok(record.candidates[0].signals.includes('no_location_evidence'))
  const map = await call('/api/atlas?lat=65&lon=-18&radiusKm=5')
  assert.equal(map.discovery.nearby[0].unplaced, 1)
  assert.equal(map.totalRecords, 0)
  const ship = { id: 'w:winter-finch-1912' }
  for (const dimension of ['incident', 'site'])
    await call(assess, a.trip.key, opinion(a, result, ship, { dimension }), 409)
  const local = await voyage(call, owners[1])
  await local.save(note, 400)
})

test('a former name is a reversible bridge to a catalog record, including on retries', async (t) => {
  const { call, owners, sources } = await setup(t)
  const a = await voyage(call, owners[0])
  sources.set(aNote.url, aNote.excerpt)
  const first = await a.save(aNote)
  const alias = {
    ...cargo(first.id),
    predicate: 'formerly_named',
    value: 'Batavia',
    excerpt: 'The Winter Finch was formerly named Batavia before being sold in the autumn.',
  }
  sources.set(alias.url, alias.excerpt)
  const link = opinion(a, first, { id: 'w:batavia-1629' })
  await call(assess, a.trip.key, link, 409)
  const claim = await post(call, { session: a.trip, brief: a.task }, alias)
  const entry = await call(assess, a.trip.key, link)
  assert.ok(entry.posted)
  await a.share(claim.id, false)
  assert.equal((await call(resolve + first.id)).readings.length, 0)
  assert.deepEqual(await call(assess, a.trip.key, link), { ...entry, posted: false })
  await a.share(claim.id)
  assert.equal((await call(resolve + first.id)).readings.length, 1)
})

test('a question in a new area hands off to just one of two arriving researchers', async (t) => {
  const { call, owners, sources } = await setup(t)
  const a = await voyage(call, owners[0])
  sources.set(aNote.url, aNote.excerpt)
  const first = await a.save(aNote)
  const ask = await post(call, { session: a.trip, brief: a.task }, request(first.id))
  const arrivals = await Promise.all(
    owners.slice(1, 3).map((owner) => voyage(call, owner, { mode: 'extend' })),
  )
  const reserved = arrivals.filter((b) => b.task.dispatch)
  assert.equal(reserved.length, 1)
  const [b] = reserved
  assert.equal(b.task.dispatch.id, ask.id)
  const answer = cargo(first.id)
  sources.set(answer.url, answer.excerpt)
  const claim = await post(call, { session: b.trip, brief: b.task }, answer)
  assert.equal(claim.posted, true)
})
