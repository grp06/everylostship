import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../worker/index.js'
import { database } from './local.js'

const ship = 'loss-19831121'
// Synthetic testimony for a real unnamed case. Neither passage leaves this test.
const first = {
  field: 'vessel',
  value: 'River Finch',
  anchor: 'Kaohsiung',
  url: 'https://www.thegazette.co.uk/notice/13',
  page: 'Item 13',
  excerpt: 'River Finch carried timber bound for Kaohsiung in November 1983.',
}
const second = {
  field: 'vessel',
  value: 'RIVER FINCH',
  anchor: '4016',
  url: 'https://www.courtlistener.com/opinion/12345/river-finch/',
  page: 'Page 4',
  excerpt: 'The carrier RIVER FINCH of 4016 gross tons was abandoned in heavy weather.',
  reasoning: 'The tonnage matches the timber carrier described in the brief.',
  caveat: 'A namesake with the same tonnage is still possible.',
}
function setup(t) {
  const env = { DB: database() }
  t.after(() => env.DB.db.close())
  const sources = new Map([first, second].map(({ url, excerpt }) => [url, excerpt]))
  t.mock.method(
    globalThis,
    'fetch',
    async (url) => new Response(sources.get(url) || '', { status: sources.has(url) ? 200 : 404 }),
  )
  async function call(path, key, body, expected) {
    const req = new Request(
      'https://everylostship.com/' + path,
      body
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
            body: JSON.stringify(body),
          }
        : {},
    )
    const res = await worker.fetch(req, env)
    const value = path.startsWith('api/') ? await res.json() : await res.text()
    assert.ok(expected ? res.status === expected : res.ok, path + ' ' + JSON.stringify(value))
    return value
  }
  const join = async () => (await call('api/join', null, {})).key
  const start = (key, settings) => call('api/start', key, { minutes: 15, ...settings })
  const add = (key, report) =>
    call('api/contribute', key, { ship, idempotency: crypto.randomUUID(), ...report })
  const details = () => call('api/case/' + ship)
  const share = (key, id, share, status) => call('api/share', key, { id, share }, status)
  return { call, join, start, add, details, share }
}

test('an unnamed ship gets a blind regional check, dynamic credit and reversible public findings', async (t) => {
  const { call, join, start, add, details, share } = setup(t)
  const alice = await join(),
    bob = await join()
  const candidate = await add(alice, { ...first, verdict: 'lead', share: true })
  assert.equal(candidate.status, 'candidate')
  assert.equal(candidate.milestone, 'First to report this claim')
  assert.equal(candidate.points, 2)
  const session = await start(bob, { area: 'South China Sea', share: true })
  const task = await call('api/next', session.key, {})
  assert.equal(task.ship, ship)
  assert.equal(task.role, 'blind')
  assert.equal(task.share, true)
  assert.deepEqual(await call('api/next', session.key, {}), task)
  for (const field of ['notebook', 'attempts', 'claims', 'editorial', 'related']) assert(!(field in task))
  assert.doesNotMatch(JSON.stringify(task), /river finch|dai lung/i)

  const report = { ...second, verdict: 'supports', assignment: task.assignment, share: true }
  await call('api/report', session.key, { ...report, share: false }, 409)
  assert.equal((await details()).status, 'candidate')
  assert.equal((await call('api/next', session.key, {})).assignment, task.assignment)
  const reading = await call('api/report', session.key, report)
  assert.equal(reading.status, 'corroborated')
  assert.equal(reading.points, 2)
  assert.equal(reading.milestone, 'Corroborated a finding')
  const retry = await call('api/report', session.key, report)
  assert.equal(retry.receipt, reading.receipt)
  assert.equal(retry.milestone, reading.milestone)
  const dossier = await details()
  assert.equal(dossier.status, 'corroborated')
  assert.equal(dossier.claims.length, 1)
  const [claim] = dossier.claims
  assert.equal(claim.claim_type, 'vessel')
  assert.equal(claim.claim_value, 'river finch')
  assert.equal(claim.is_main, 1)
  assert.equal(claim.origins, 2)
  assert.equal(claim.first_id, candidate.receipt)
  assert.equal(claim.blind_id, reading.receipt)
  const board = await call('api/board')
  assert.deepEqual(
    board.leaders.map((r) => [r.points, r.corroborated]),
    [
      [2, 1],
      [2, 1],
    ],
  )
  const updated = (await call('api/me', alice, {})).work[0]
  assert.equal(updated.milestone, 'First to report a corroborated finding')
  assert.equal(board.credit.find((r) => r.id === candidate.receipt).milestone, updated.milestone)
  assert.equal(dossier.entries.find((r) => r.id === reading.receipt).milestone, reading.milestone)
  const link = 'finding/' + reading.receipt
  const publicViews = JSON.stringify([dossier, board, await call('case/' + ship), await call(link)])
  for (const hidden of [second.excerpt, second.reasoning, second.caveat, session.key, bob])
    assert(!publicViews.includes(hidden))

  await share(alice, reading.receipt, false, 409)
  await share(bob, reading.receipt, false)
  await call(link, null, null, 404)
  assert.equal((await details()).status, 'candidate')
  assert.equal((await call('api/me', alice, {})).work[0].milestone, candidate.milestone)
  const remaining = (await call('api/board')).leaders
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].corroborated ?? 0, 0)
  await share(alice, candidate.receipt, false)
  assert.equal((await details()).status, 'open')
  assert.deepEqual((await call('api/board')).leaders, [])
  await share(alice, candidate.receipt, true)
  await share(bob, reading.receipt, true)
  assert.equal((await details()).status, 'corroborated')
  assert((await call(link)).includes(reading.milestone))
})

test('a private blind check leaves the public claim unchanged and available to another volunteer', async (t) => {
  const { call, join, start, add, details, share } = setup(t)
  await add(await join(), { ...first, verdict: 'lead', share: true })
  const before = await details()
  const page = await call('case/' + ship)
  const owner = await join()
  const session = await start(owner, { area: 'South China Sea' })
  const task = await call('api/next', session.key, {})
  assert.equal(task.ship, ship)
  assert.equal(task.role, 'blind')
  assert.equal(task.share, false)
  assert.deepEqual((await call('api/board')).active, [])
  const report = { ...second, verdict: 'supports', assignment: task.assignment, share: false }
  await call('api/report', session.key, { ...report, share: true }, 409)
  const reading = await call('api/report', session.key, report)
  assert.equal(reading.check, 'text matched')
  assert.equal(reading.posted, false)
  assert.equal(reading.points, 0)
  await share(owner, reading.receipt, true, 409)
  await call('finding/' + reading.receipt, null, null, 404)
  const board = await call('api/board')
  assert.deepEqual(board.questions, [])
  assert.equal(board.leaders.length, 1)
  assert.deepEqual(await details(), before)
  assert.equal(await call('case/' + ship), page)
  const another = await start(await join(), { share: true })
  const check = await call('api/next', another.key, {})
  assert.equal(check.ship, ship)
  assert.equal(check.role, 'blind')
  const followUp = await start(await join(), { ship, mode: 'extend' })
  assert.deepEqual((await call('api/next', followUp.key, {})).coverage, [])
})

test('inconclusive searches share only a chosen method and gap, never notes, bylines or points', async (t) => {
  const { call, join, start, add, details, share } = setup(t)
  const owner = await join()
  const note = 'I looked through the shipping lists and could not establish which boat was lost.'
  const hidden = await add(owner, {
    verdict: 'inconclusive',
    attempted: 'press',
    reasoning: note,
    gap: 'identity',
    share: false,
  })
  await share(owner, hidden.receipt, true, 409)
  const session = await start(owner, { ship, share: true })
  const task = await call('api/next', session.key, {})
  const shared = await call('api/report', session.key, {
    assignment: task.assignment,
    verdict: 'inconclusive',
    attempted: 'registry',
    gap: 'namesake',
    reasoning: note,
  })
  assert.equal(shared.sharedMethod, 1)
  assert.equal(shared.posted, false)
  assert.equal(shared.points, 0)
  const expected = [{ attempted: 'registry', gap: 'namesake', n: 1 }]
  const dossier = await details()
  assert.deepEqual(dossier.attempts, expected)
  assert.equal(dossier.status, 'open')
  const me = await call('api/me', owner, {})
  assert.equal(me.work.length, 2)
  assert(me.work.every((r) => r.reasoning === note))
  const board = await call('api/board')
  assert.deepEqual(board.leaders, [])
  assert.deepEqual(board.credit, [])
  const next = await start(await join(), { ship, mode: 'extend' })
  const brief = await call('api/next', next.key, {})
  assert.deepEqual(brief.attempts, expected)
  const publicViews = JSON.stringify([dossier, board, brief, await call('case/' + ship)])
  for (const secret of [note, me.alias, hidden.receipt, shared.receipt]) assert(!publicViews.includes(secret))
  await share(owner, shared.receipt, false)
  assert.deepEqual((await details()).attempts, [])
  assert.deepEqual((await call('api/next', next.key, {})).attempts, [])
  await share(owner, shared.receipt, true)
  assert.deepEqual((await details()).attempts, expected)
})

test('stopping a follow-up session does not make a reader blind to a name they have already seen', async (t) => {
  const { call, join, start, add } = setup(t)
  const reader = await join()
  const claim = await add(await join(), { ...first, verdict: 'lead', share: true })
  const session = await start(reader, { ship, mode: 'extend', target: claim.receipt })
  const followUp = await call('api/next', session.key, {})
  assert.equal(followUp.notebook[0].val, first.value)
  await call('api/stop', reader, { id: session.id })
  const blind = await start(reader, { ship, mode: 'blind', share: true })
  assert.equal((await call('api/next', blind.key, {})).done, true)
  const retry = await start(reader, { ship, share: true })
  const task = await call('api/next', retry.key, {})
  assert(task.done || task.role === 'extend')
})
