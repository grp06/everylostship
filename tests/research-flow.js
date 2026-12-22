import assert from 'node:assert/strict'
import { owner, initial, book } from './coast-flow.js'

export const areaBook = book + '&question=cb-barge'
export const find = '/api/coast/search?place=cocoa-beach&q='
export const post = (call, user, record, status = 200) =>
  call(
    '/api/coast/contribute',
    user.session.key,
    {
      assignment: user.brief.assignment,
      qualification: 'namesake',
      reasoning: 'Private analysis stays in the research log.',
      ...record,
    },
    status,
  )

export const request = (subject) => ({
  subject,
  kind: 'request',
  predicate: 'carried',
  method: 'voyage',
  retry: 'ask-cargo',
})
export const cargo = (subject) => ({
  subject,
  kind: 'claim',
  predicate: 'carried',
  value: 'timber',
  page: 'Exhibit 9',
  retry: 'cargo-log',
  url: 'https://www.courtlistener.com/opinion/42009/manifest/',
  excerpt: 'The Winter Finch carried timber on the final leg of her passage from Nassau.',
})
export const alternative = (subject) => ({
  ...cargo(subject),
  retry: 'second-account',
  value: 'coal',
  url: 'https://www.thegazette.co.uk/notice/77771',
  excerpt: 'Records for Winter Finch show a cargo of coal, as ordered in the spring.',
})

export async function investigation(call, sources, verify) {
  const origin = await owner(call, { share: true })
  await verify(origin.key, 871)
  const { id } = await origin.save(initial)
  const ask = await post(call, origin, request(id))
  const follow = await post(call, origin, {
    ...request(id),
    target: ask.id,
    predicate: 'captained_by',
    method: 'inquiry',
    retry: 'ask-master',
  })
  const plan = async () => (await call(areaBook)).memory.queue
  assert.equal((await plan()).find((w) => w.id === follow.id).status, 'blocked')
  await origin.close()
  const [one, two] = await Promise.all([owner(call, { share: true }), owner(call, { share: true })])
  const assigned = [one, two].filter((x) => x.brief.dispatch)
  assert.equal(assigned.length, 1, 'Only one live reservation')
  const b = assigned[0],
    c = b === one ? two : one
  assert.equal(b.brief.dispatch.id, ask.id)
  assert.match(b.brief.nextTest, /cargo/)
  await verify(b.key, 872)
  await verify(c.key, 873)
  const reading = cargo(id)
  sources.set(reading.url, reading.excerpt)
  const claim = await post(call, b, reading)
  assert.equal(claim.posted, true)
  assert.deepEqual(await post(call, b, reading), claim)
  await post(call, b, { ...reading, value: 'rum' }, 409)
  await b.close()
  const after = await plan()
  assert.equal(after.find((w) => w.id === ask.id).answer, claim.id)
  assert.equal(after.find((w) => w.id === follow.id).status, 'open')
  assert.equal((await b.log()).milestones.length, 1)
  assert.equal((await origin.log()).milestones.length, 1)
  const next = await owner(call, { mode: 'extend', share: true })
  assert.equal(next.brief.dispatch.id, follow.id)
  const other = { ...alternative(id), target: claim.id }
  sources.set(other.url, other.excerpt)
  const conflict = await post(call, c, other)
  assert.equal(conflict.posted, true)
  const snapshot = await call(areaBook)
  assert.equal(snapshot.memory.items.find((i) => i.id === conflict.id).stance, 'alternative')
  assert.equal(snapshot.progress[0].advanced, 0, 'Conflicting cargo mentions alone cannot settle a question')
  assert.ok(snapshot.graph.entities.some((n) => n.type === 'cargo' && n.label === 'coal'))
  assert.equal((await b.log()).reputation[0].assessment, 'alternative')
  const record = await call('/api/coast/record?question=cb-barge')
  assert.equal(record.counts.disputes, 1)
  assert.equal(record.claims.find((x) => x.id === conflict.id).stance, 'alternative')
  assert.equal(record.history.find((x) => x.id === claim.id).answers, ask.id)
  assert.equal(record.history.find((x) => x.id === ask.id).answer, claim.id)
  const results = await call(find + 'manifest&kind=claim')
  assert.equal(results.items.length, 2)
  assert.equal((await call(find + 'manifest&exact=1')).items.length, 0)
  assert.equal((await call(find + 'timber')).items[0].id, claim.id)
  assert.ok(!JSON.stringify(results).includes('Private analysis'))
  await b.share(claim.id, false)
  assert.equal((await plan()).find((w) => w.id === ask.id).status, 'open')
  assert.equal((await plan()).find((w) => w.id === follow.id).status, 'blocked')
  assert.equal((await call(find + 'timber')).items.length, 0)
  assert.equal((await b.log()).milestones.length, 0)
  assert.ok(!JSON.stringify(await call(areaBook)).includes(claim.id))
  await b.share(claim.id, true)
  await origin.share(id, false)
  const hidden = await call(areaBook)
  assert.equal(hidden.memory.items.length, 0)
  assert.equal(hidden.memory.queue.length, 0)
  assert.equal((await call(find + 'manifest&kind=claim')).items.length, 0)
  await origin.share(id, true)
  assert.equal((await call(find + 'manifest&kind=claim')).items.length, 2)
  return { id, origin, b, c, claim, conflict, ask, follow }
}
