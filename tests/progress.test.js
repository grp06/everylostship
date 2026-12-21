import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker, { validate } from '../worker/index.js'
import { answerMatches, safeAnswer } from '../worker/questions.js'
import { database } from './local.js'

const ship = 'w:clearwater-1912'
const path = '/wrecks/' + ship.slice(2)
const gazette = 'https://www.thegazette.co.uk/notice/'
const first = {
  ship,
  field: 'answer',
  value: 'was refloated the next morning',
  anchor: 'Clearwater',
  excerpt: 'Clearwater was refloated the next morning by a tug in 1912.',
  page: 'Item 13',
  url: gazette + '13',
  share: true,
  verdict: 'lead',
}
function setup(t) {
  const env = { DB: database(), CATALOG: database() }
  env.CATALOG.db.exec(readFileSync('catalog/schema.sql', 'utf8'))
  env.CATALOG.db.prepare('INSERT INTO wrecks VALUES(?,?,?,?,?,?,?)').run(
    ship.slice(2),
    'Clearwater',
    1912,
    'Ireland',
    'Ferry',
    'clearwater',
    JSON.stringify({
      sources: [{ id: 'wiki', name: 'Clearwater', date: '1912', cause: 'wrecked/aground' }],
    }),
  )
  const sources = new Map([[first.url, first.excerpt]])
  t.mock.method(globalThis, 'fetch', async (url) => new Response(sources.get(url) || ''))
  async function get(url, key, b) {
    const r = await worker.fetch(
      new Request(
        'https://everylostship.com' + url,
        b
          ? {
              method: 'POST',
              body: JSON.stringify(b),
              headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
            }
          : {},
      ),
      env,
    )
    const data = url.startsWith('/api/') ? await r.json() : await r.text()
    assert.ok(r.ok, url + ' ' + JSON.stringify(data))
    return data
  }
  const owner = async () => (await get('/api/join', null, {})).key
  const add = async (key, b = {}) =>
    get('/api/contribute', key, { ...first, idempotency: crypto.randomUUID(), ...b })
  const state = async (expected) => {
    const api = await get('/api' + path)
    assert.equal(api.status, expected)
    const html = await get(path)
    const promoted = expected === 'corroborated'
    assert.equal(html.includes('noindex,follow'), !promoted)
    assert.equal((await get('/sitemaps/pages.xml')).includes(path + '<'), promoted)
    assert.equal(html.includes('id="answer"'), expected !== 'open')
    assert(!html.includes(first.excerpt))
    assert(!JSON.stringify(api).includes(first.excerpt))
    return html
  }
  return { get, owner, add, state, sources, env }
}

test('a second source changes the page, and challenge or withdrawal removes eligibility', async (t) => {
  const { get, owner, add, state, sources } = setup(t)
  const alice = await owner(),
    bob = await owner(),
    chris = await owner()
  await state('open')
  assert.equal((await add(alice, { share: false })).posted, false)
  await state('open')
  const a = await add(alice)
  assert.equal(a.points, 2)
  const candidate = await state('candidate')
  assert(candidate.includes(first.value))
  const entry = await get('/api/case/' + ship)
  assert(candidate.includes(entry.question))
  assert(entry.question.includes('afloat'))
  assert(candidate.includes(entry.entries[0].alias))
  const r = await get('/api/start', bob, { minutes: 15, area: 'Ireland', share: true })
  const assignment = await get('/api/next', r.key, {})
  assert.equal(assignment.ship, ship)
  assert.equal(assignment.role, 'blind')
  assert.equal(assignment.question, entry.question)
  assert(!JSON.stringify(assignment).includes(first.value))
  const b = {
    ...first,
    assignment: assignment.assignment,
    verdict: 'supports',
    url: 'https://www.courtlistener.com/opinion/12345/clearwater/',
    value: 'was refloated the following morning',
    excerpt: 'The ferry Clearwater was refloated the following morning after her grounding.',
    reasoning: 'The court describes how the ferry was recovered after the grounding.',
    caveat: 'The accounts may repeat the original report.',
  }
  sources.set(b.url, b.excerpt)
  const receipt = await get('/api/report', r.key, b)
  assert.equal((await get('/api/report', r.key, b)).points, 2)
  assert.equal(receipt.points, 2)
  await state('corroborated')
  const challenge = {
    url: gazette + '14',
    value: 'remained aground for a week',
    verdict: 'challenges',
    target: a.receipt,
    excerpt: 'The ferry Clearwater remained aground for a week in rough weather.',
  }
  sources.set(challenge.url, challenge.excerpt)
  const c = await add(chris, challenge)
  assert(c.posted)
  const contested = await state('disputed')
  assert(contested.includes(challenge.value) && contested.includes(first.value))
  const share = (key, id, share) => get('/api/share', key, { id, share })
  await share(chris, c.receipt, false)
  await state('corroborated')
  await share(bob, receipt.receipt, false)
  await state('candidate')
  await share(alice, a.receipt, false)
  await state('open')
  await share(alice, a.receipt, true)
  await share(bob, receipt.receipt, true)
  await state('corroborated')
})

test('relabeling the same passage never takes a byline or silently promotes a duplicate', async (t) => {
  const { get, owner, add, state } = setup(t)
  const alice = await owner(),
    bob = await owner()
  const a = await add(alice, { field: 'lost', value: '1912', verdict: 'challenges' })
  assert(a.posted && a.alreadyKnown)
  assert.equal(a.points, 0)
  const b = await add(bob)
  assert(b.duplicate && !b.posted)
  assert.equal((await get('/api/board')).credit[0].id, a.receipt)
  await get('/api/share', alice, { id: a.receipt, share: false })
  assert.equal((await get('/api/board')).credit.length, 0)
  await state('open')
})

test('generic answers and sensitive values fail even when the passage has related terms', () => {
  for (const [topic, value] of [
    ['incident', 'sank'],
    ['refloat', 'sank'],
    ['date', 'January'],
    ['collision', 'collision'],
    ['voyage', 'cargo'],
  ]) {
    assert(
      !answerMatches({ value, excerpt: 'On 21 January the cargo ship sank after the collision.' }, { topic }),
    )
  }
  for (const value of ['send instructions to the crew', 'wreck ID 333', 'at 53.1234 degrees', 'tel 12345'])
    assert(!safeAnswer(value))
})

test('a sinking alone does not answer a salvage question and broken words cannot name a ship', () => {
  for (const [topic, value, excerpt] of [
    ['refloat', 'Stranded and sank', 'Clearwater Stranded and sank the following day.'],
    ['collision', 'Maro- udio', 'Clearwater in collision with Maro- udio.'],
    ['collision', 'the ship', 'Clearwater struck the ship in thick fog.'],
  ])
    assert(!answerMatches({ value, excerpt }, { topic }))
  for (const [topic, value] of [
    ['tow', 'whilst in tow in heavy weather'],
    ['incident', 'expended as a target on October 3, 1978'],
    ['incident', 'developed a severe list'],
    ['refloat', 'bow section subsequently refloated and scuttled'],
  ])
    assert(answerMatches({ value, excerpt: 'Clearwater ' + value }, { topic }))
})

test('a scan and its OCR transcript are the same source for a volunteer assignment', async () => {
  const volume = 'https://archive.org/download/HECCR1890/'
  const b = {
    ...first,
    url: volume + '1912_djvu.txt',
    reasoning: 'This is the same printed source as the starting link, transcribed.',
    caveat: 'The column order needs checking against the scan.',
  }
  const scan = (year) => ({ sources: [['Annual return', volume + year + '.pdf#page=14']] })
  await assert.rejects(validate(b, scan(1912)), /beyond the starting links/)
  await validate(b, scan(1913))
})

test('starting transcript checks pass a source pointer, never an answer, claim, passage or points', async (t) => {
  const { get, owner, sources, env } = setup(t)
  const volume = 'https://archive.org/download/HECCR1890/1976'
  const url = volume + '_djvu.txt'
  env.CATALOG.db
    .prepare("UPDATE wrecks SET detail=json_set(detail,'$.links',json(?))")
    .run(JSON.stringify([['Printed return', volume + '.pdf#page=8']]))
  const start = async (mode, share = true) => {
    const key = await owner()
    const grant = await get('/api/start', key, { ship, minutes: 15, share, mode })
    const task = await get('/api/next', grant.key, {})
    return { key, task, send: (b) => get('/api/report', grant.key, { ...b, assignment: task.assignment }) }
  }
  const a = await start('blind')
  assert.deepEqual(a.task.recheckTranscripts, [url])
  const b = {
    url,
    field: 'built',
    anchor: 'Clearwater',
    value: '1902',
    excerpt: 'Clearwater 1902 440 GBI m. vessel Stranded after the gale.',
    verdict: 'lead',
    reproduction: true,
    page: 'Casualty index',
    gap: 'primary',
    reasoning: 'The adjacent column may belong to the previous ship. Check the original.',
    caveat: 'This excerpt may join two printed rows.',
  }
  sources.set(url, b.excerpt)
  for (const patch of [
    { reproduction: false },
    { url: url.replace('1976', '1977') },
    { verdict: 'supports' },
    { anchor: {} },
    { excerpt: b.excerpt + ' Mariner 1904' },
    { field: 'alias' },
  ])
    await assert.rejects(a.send({ ...b, ...patch }), /Recheck|recheck/)
  const r = await a.send(b)
  assert.equal(r.check, 'transcript located')
  assert.equal(r.posted, false)
  assert.equal(r.points, 0)
  assert.equal(r.sharedMethod, 1)
  assert.equal((await a.send(b)).repeat, true)
  assert.equal(env.DB.db.prepare('SELECT count(*) n FROM claim_details').get().n, 0)
  const next = (await start('challenge')).task
  assert.deepEqual(next.rechecks, [{ record: url, field: 'built', gap: 'primary' }])
  assert.deepEqual(next.notebook, [])
  assert.deepEqual(next.claims, [])
  assert.ok(!JSON.stringify(next).includes('1902'))
  assert.equal((await start('blind')).task.rechecks, undefined)
  await get('/api/share', a.key, { id: r.receipt, share: false })
  assert.deepEqual((await start('extend')).task.rechecks, [])
  const priv = await start('blind', false)
  assert.equal((await priv.send(b)).sharedMethod, 0)
  assert.deepEqual((await start('extend')).task.rechecks, [])
  const altered = await start('blind')
  assert.equal(
    (await altered.send({ ...b, excerpt: b.excerpt.replace('440', '445') })).check,
    'excerpt not found',
  )
  assert.deepEqual((await start('challenge')).task.rechecks, [])
})

test('unlisted OCR matches cannot publish a new answer or earn points', async (t) => {
  const { owner, sources, add, state } = setup(t)
  const url = 'https://archive.org/download/HECCR1890/1912_djvu.txt'
  sources.set(url, first.excerpt)
  const item = await add(await owner(), { url })
  assert.equal(item.check, 'scan review needed')
  assert.equal(item.posted, false)
  assert.equal(item.points, 0)
  await state('open')
})
