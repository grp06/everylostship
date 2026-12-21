import assert from 'node:assert/strict'
import { voyage } from './discovery-flow.js'
const prefix = 'https://www.nps.gov/articles/'
export const source = prefix + 'island-history.htm'
export const other = 'https://www.history.navy.mil/research/histories/ship-histories/danfs/w/winter.html'
export const paragraph = 'The ship named Winter Finch struck a reef near Apia on 4 February 1901.'
export const second =
  'On February 4, 1901 the ship Winter Finch collided with a lighter during the morning watch.'
export const context = 'Records from Apia describe the storm on 4 February 1901.'
export const wrap = (...texts) => texts.map((x) => '<p>' + x + '</p>').join('')
export const read = (call, agent, url = source, status = 200) =>
  call('/api/coast/read', agent.trip.key, { assignment: agent.task.assignment, url }, status)
export const file = (call, agent, body, status = 200) =>
  call('/api/coast/file', agent.trip.key, { assignment: agent.task.assignment, ...body }, status)
export const note = (page, opts = {}) => ({
  kind: 'reading',
  url: page.url,
  version: page.version,
  primary: 1,
  anchor: 'Apia',
  craft: 'ship',
  vessel: 'Winter Finch',
  retry: 'new-reading',
  gap: 'dates',
  reasoning: 'Compare this day to the contemporaneous register. Private field notes.',
  ...opts,
})
export const history = async (call, a) =>
  (await call('/api/coast/book?place=' + a.trip.place + '&question=' + a.trip.question)).memory.readings
export function docs(sources) {
  sources.set(source, wrap(paragraph))
  sources.set(other, wrap(second, context))
}

export async function relay(call, owners, sources) {
  docs(sources)
  const a = await voyage(call, owners[0], { share: false })
  const page = await read(call, a)
  const body = note(page)
  const first = await file(call, a, body)
  assert.ok(first.finished)
  assert.equal(first.posted, false)
  assert.deepEqual(await file(call, a, body), first)
  assert.ok((await call('/api/next', a.trip.key, {})).done)
  await file(call, a, { ...body, gap: 'outcome' }, 409)
  await a.share(first.id)
  const [b, c] = await Promise.all(owners.slice(1, 3).map((o) => voyage(call, o, { mode: 'extend' })))
  const picked = [b, c].filter((u) => u.task.workflow.followUp)
  assert.equal(picked.length, 1)
  const reviewer = picked[0]
  const fresh = await call('/api/next', reviewer.trip.key, {})
  assert.equal(fresh.workflow.followUp.subject, first.id)
  assert.equal(fresh.workflow.followUp.vessel, 'Winter Finch')
  assert.ok(!JSON.stringify(fresh).includes(body.reasoning))
  const doc = await read(call, reviewer, other)
  const record = note(doc, { context: 2 })
  const result = await file(call, reviewer, record)
  assert.ok(result.finished && result.posted)
  const h = await history(call, a)
  const thread = h.threads.find((g) => g.vessel === 'Winter Finch')
  assert.equal(thread.status, 'date overlap')
  assert.equal(thread.comparisons[0].result, 'date and incident words align')
  assert.ok(!JSON.stringify(thread).includes(paragraph))
  assert.ok(!JSON.stringify(thread).includes(context))
  const spare = [b, c].find((x) => x !== reviewer)
  const reportUrl = 'https://pmtranscripts.pmc.gov.au/release/transcript-3864'
  sources.set(
    reportUrl,
    '<div class="field--name-body"><p>A new bill concerning Winter Finch after the ship collided was adopted on 19 May 1901.</p></div>',
  )
  const pointer = await read(call, spare, reportUrl)
  assert.equal(pointer.passages[0].date, undefined)
  const pointerBody = {
    kind: 'reference',
    subject: first.id,
    qualification: 'incomplete',
    retry: 'reference-1',
    reasoning: 'The bill mentions this vessel but only dates the legislation.',
    url: reportUrl,
    version: pointer.version,
    primary: 1,
  }
  const added = await file(call, spare, pointerBody)
  assert.ok(added.finished && added.posted)
  assert.equal(added.state, 'reference_only')
  assert.deepEqual(await file(call, spare, pointerBody), added)
  const current = (await history(call, a)).threads.find((g) => g.vessel === 'Winter Finch')
  assert.equal(current.references[0].citation, reportUrl)
  assert.equal(current.status, 'date overlap')
  assert.equal(current.sources.length, 2)
  await a.share(first.id, false)
  const remaining = await history(call, a)
  assert.ok(!JSON.stringify(remaining).includes(first.id))
  assert.ok(!JSON.stringify(remaining).includes(reportUrl))
  assert.equal(remaining.threads.find((g) => g.vessel === 'Winter Finch').status, 'needs another account')
  await a.share(first.id)
  assert.equal(
    (await history(call, a)).threads.find((g) => g.vessel === 'Winter Finch').status,
    'date overlap',
  )
  await reviewer.share(result.id, false)
  await a.share(first.id, false)
}
