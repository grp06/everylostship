import assert from 'node:assert/strict'
import { voyage } from './discovery-flow.js'
import { history, file } from './readings-flow.js'

export const api = 'https://api.parallel.ai/v1/extract'
export const key = 'local-verifier-test'
export const entry = {
  kind: 'source',
  url: 'https://museum.test-museum.org/articles/storm',
  retry: 'lead-february',
  anchor: 'Apia',
  vessel: 'Winter Finch',
  excerpt: 'The Winter Finch struck a reef near Apia on 4 February 1901.',
  reasoning: 'Check the contemporary account for the ship identity.',
  gap: 'identity',
}
export const page =
  'The _Winter Finch_ struck a reef near [Apia](https://town.test-museum.org/info) on 4 February 1901.'
export const response = (excerpts = [page], url = entry.url, more = {}) =>
  Response.json({ results: [{ url, excerpts, ...more }], errors: [] })
export async function sourceFlow(call, owners) {
  const a = await voyage(call, owners[0], { mode: 'blind', share: false, checkSources: true })
  assert.equal(a.task.workflow.openSource.enabled, true)
  assert.equal(a.task.workflow.history, undefined)
  const first = await file(call, a, entry)
  assert.ok(first.finished)
  assert.equal(first.sourceCheck, 'passage matched')
  assert.equal(first.posted, undefined)
  assert.deepEqual(await file(call, a, entry), first)
  const me = await owners[0]('/api/coast/me', {})
  assert.equal(me.notes.find((x) => x.id === first.id).posted, false)
  await a.share(first.id)
  const b = await voyage(call, owners[1], { mode: 'extend', checkSources: true })
  const assigned = b.task.workflow.followUp
  assert.equal(assigned.subject, first.id)
  assert.equal(assigned.status, 'document lead')
  assert.equal(assigned.vessel, entry.vessel)
  const thread = b.task.workflow.history.threads.find((t) => t.sources.some((s) => s.note === first.id))
  assert.equal(thread.sources[0].citation, entry.url)
  assert.equal(thread.sources[0].day, null)
  assert.equal(thread.sources[0].printedDate, '1901-02-04')
  for (const value of [entry.excerpt, entry.reasoning, key, a.task.assignment, a.trip.key])
    assert(!JSON.stringify(b.task).includes(value))
  const second = await file(call, b, { ...entry, url: 'https://archive.test-museum.org/source/ship' })
  assert(second.finished && second.posted)
  const records = (await history(call, a)).threads.find((t) => t.sources.some((s) => s.note === first.id))
  assert.equal(records.status, 'document lead')
  assert.equal(records.comparisons[0].result, 'overlapping text')
  assert.equal((await owners[0]('/api/coast/me', {})).points, 0)
  await a.share(first.id, false)
  assert(!JSON.stringify(await history(call, b)).includes(entry.url))
  await b.share(second.id, false)
}
