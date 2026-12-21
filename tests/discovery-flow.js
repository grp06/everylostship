import assert from 'node:assert/strict'
import { initial, recovery } from './coast-flow.js'
export const scope = { lat: -13.83, lon: -171.76, radiusKm: 10 }
export const path = '/api/atlas?lat=-13.83&lon=-171.76&radiusKm=10'
export const aNote = {
  ...initial,
  anchor: 'Apia',
  craft: 'ship',
  excerpt: 'On 14 October 1912 at Apia a ship named Winter Finch ran aground.',
}
export const bNote = {
  ...recovery,
  anchor: 'Apia',
  event: 'grounding',
  craft: 'ship',
  excerpt: 'The ship called Winter Finch, grounded near Apia in heavy weather on October 14, 1912.',
}
export const explore = '/api/coast/explore'
export const resolve = '/api/coast/resolve?id='
export const assess = '/api/coast/assess'
export const opinion = (actor, a, b, opts = {}) => ({
  assignment: actor.task.assignment,
  retry: 'compare-vessel',
  subject: a.id,
  target: b.id,
  dimension: 'vessel',
  verdict: 'same',
  ...opts,
})

export async function voyage(call, owner, options = {}) {
  const trip = await owner(explore, { scope, share: true, ...options }, 201)
  const task = await call('/api/next', trip.key, {})
  const save = (note, status) =>
    call('/api/notes', trip.key, { ...note, assignment: task.assignment }, status)
  const share = (id, share = true, status) => owner('/api/coast/share', { id, share }, status)
  return { trip, task, save, share, owner }
}

// Same script against Node, workerd D1 and an extracted edition.
export async function fromBlank(call, owners, sources) {
  sources.set(aNote.url, aNote.excerpt)
  sources.set(bNote.url, bNote.excerpt)
  const empty = await call(path)
  assert.equal(empty.totalRecords, 0)
  assert.equal(empty.discovery.nearby.length, 0)
  assert.deepEqual(empty.geography.charts.cells, [])
  const a = await voyage(call, owners[0], { share: false })
  assert.equal(
    a.task.anchors.some((x) => x.name === 'Apia'),
    true,
  )
  const first = await a.save(aNote)
  assert.equal(first.posted, false)
  assert.equal((await call(path)).discovery.nearby.length, 0)
  await call(resolve + first.id, null, undefined, 404)
  await call('/api/coast/book?place=' + a.trip.place, null, undefined, 404)
  await a.share(first.id)
  const updated = await call('/api/atlas?lat=-13.83&lon=-171.74&radiusKm=10')
  const linked = updated.discovery.nearby[0]
  assert.ok(linked && linked.question === a.trip.question)
  assert.notEqual(updated.discovery.question, a.trip.question)
  const b = await voyage(call, owners[1], { scope: updated.scope, join: linked.question })
  assert.equal(a.task.question, b.task.question)
  assert.notEqual(a.task.method, b.task.method)
  assert.equal(b.task.notes[0].anchor, 'Apia')
  const second = await b.save(bNote)
  const hits = await call('/api/coast/search?place=' + linked.place + '&q=Apia')
  assert.equal(hits.notes.length, 2)
  const global = await call('/api/coast/discoveries?q=Winter%20Finch&kind=fact')
  assert.equal(global.notes.length, 2)
  assert.ok(global.notes.every((n) => n.place === linked.place))
  const comparison = await call(resolve + first.id)
  const other = comparison.candidates.find((x) => x.record.id === second.id)
  assert.ok(other?.signals.includes('distinct_source_series'))
  assert.ok(other.signals.includes('matching_day'))
  const proposal = opinion(b, first, second)
  const v = await call(assess, b.trip.key, proposal)
  assert.equal(v.posted, true)
  assert.deepEqual(await call(assess, b.trip.key, proposal), v)
  await call(assess, b.trip.key, { ...proposal, verdict: 'different' }, 409)
  await call(assess, b.trip.key, opinion(b, second, first, { retry: 'reversed-1' }), 409)
  await call(assess, b.trip.key, { ...proposal, retry: 'same-site', dimension: 'site' })
  const c = await voyage(call, owners[2], { mode: 'challenge' })
  assert.equal(c.task.identities.length, 2)
  const challenge = await call(assess, c.trip.key, opinion(c, second, first, { verdict: 'different' }))
  const publicBook = await call(linked.book)
  const contested = publicBook.identities.filter((x) => x.status === 'contested')
  assert.equal(contested.length, 2)
  assert.ok(contested.every((x) => x.dimension === 'vessel'))
  assert.equal(publicBook.identities.find((x) => x.dimension === 'site').status, 'proposed')
  const profiles = await call(linked.investigations)
  assert.equal(profiles.investigations.length, 3)
  const results = await Promise.all(profiles.investigations.map((i) => call('/api/investigations/' + i.id)))
  const reviewer = results.find((x) => x.identities.some((r) => r.id === challenge.id))
  assert.equal(reviewer.references.length, 2)
  const rendered = JSON.stringify([publicBook, profiles, results, comparison, linked])
  assert.doesNotMatch(
    rendered,
    /private_json|reasoning|els_a_|sequence|person"|excerp|171\.76|171\.74|draft|token"/i,
  )
  await a.share(challenge.id, false, 404)
  await c.share(challenge.id, false)
  assert.ok((await call(resolve + first.id)).readings.every((r) => r.status === 'proposed'))
  await c.share(challenge.id)
  await a.share(first.id, false)
  assert.equal((await call(resolve + second.id)).readings.length, 0)
  await c.share(challenge.id, true, 409)
  await call('/api/investigations/' + reviewer.investigation.id, null, undefined, 404)
  await b.share(second.id, false)
  assert.equal((await call(path)).discovery.nearby.length, 0)
  await a.share(first.id)
  await b.share(second.id)
  assert.equal((await call(resolve + second.id)).readings.length, 3)
  return { a, b, c, first, second }
}
