import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { volunteer } from '../skills/every-lost-ship/scripts/volunteer.mjs'
import worker from '../worker/index.js'
import { database } from './local.js'

const archive = 'https://www.thegazette.co.uk/notice/1234'
const passage = 'The liner Justicia was taken in tow by Sonia at 14:30.'
const ship = 'w:ss-justicia-1918'
const entry = (assignment) =>
  JSON.stringify({
    assignment,
    verdict: 'lead',
    gap: 'dates',
    url: archive,
    page: 'Item 1234',
    excerpt: passage,
    field: 'answer',
    value: 'taken in tow by Sonia at 14:30',
    anchor: 'Justicia',
    reasoning: 'The account names both vessels in the same sentence and gives the time of day.',
    caveat: 'The time zone is unclear from this account.',
  })

function setup(t) {
  const old = process.env.HOME
  const home = mkdtempSync(join(tmpdir(), 'els-skill-'))
  process.env.HOME = home
  t.after(() => {
    if (old === undefined) delete process.env.HOME
    else process.env.HOME = old
    rmSync(home, { recursive: true, force: true })
  })
  const env = { DB: database(), CATALOG: database() }
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url === archive) return new Response(passage)
    assert.equal(new URL(url).origin, 'https://everylostship.com')
    assert.equal(options.redirect, 'error')
    const route = new URL(url).pathname.split('/').at(-1)
    if (route === 'join' || options.method === 'GET') assert(!options.headers.authorization)
    else
      assert(
        options.headers.authorization.startsWith(
          ['next', 'report'].includes(route) ? 'Bearer els_a_' : 'Bearer els_p_',
        ),
      )
    requests.push(route)
    return worker.fetch(new Request(url, options), env)
  })
  return { home, requests, env }
}

test('a private skill session resumes across calls, survives a repeated report, then closes', async (t) => {
  const { home, requests } = setup(t)
  const search = await volunteer(['find', 'Justicia (1918)'])
  assert(search.items.some((item) => item.ship === ship))
  assert((await volunteer(['regions'])).regions.includes('Ireland'))
  assert.deepEqual(requests, ['wrecks', 'regions'])
  const task = await volunteer(['start', '--region', 'Ireland'])
  assert.equal(task.region, 'Ireland')
  assert.equal(task.share, false)
  assert(!JSON.stringify(task).includes('els_'))
  assert.equal((await volunteer(['next'])).assignment, task.assignment)
  await assert.rejects(volunteer(['start']), /active/)
  const body = JSON.stringify({
    assignment: task.assignment,
    verdict: 'inconclusive',
    attempted: 'press',
    gap: 'dates',
    reasoning: 'The two index entries do not distinguish the vessel from a later namesake in the same year.',
  })
  await assert.rejects(volunteer(['report', '--share'], body), /Sharing/)
  const result = await volunteer(['report'], body)
  assert(result.recorded && !result.posted && !result.url)
  assert((await volunteer(['report'], body)).repeat)
  assert.equal((await volunteer(['receipts'])).length, 1)
  assert((await volunteer(['next'])).done)
  await assert.rejects(volunteer(['next']), /No active/)
  const log = await volunteer(['log'])
  assert.equal(log.work[0].id, result.receipt)
  assert.equal(log.work[0].attempted, 'press')
  assert(!log.work[0].sharedMethod)
  await assert.rejects(volunteer(['restore', result.receipt]), /HTTP 409/)
  assert(!JSON.stringify(log).includes('els_'))
  const dir = join(home, '.every-lost-ship')
  const file = join(dir, 'profile.json')
  assert.equal(statSync(dir).mode & 0o777, 0o700)
  assert.equal(statSync(file).mode & 0o777, 0o600)
  assert(!readFileSync(file, 'utf8').includes('els_a_'))
  const script = join(home, 'installed.mjs')
  symlinkSync(resolve('skills/every-lost-ship/scripts/volunteer.mjs'), script)
  const cli = execFileSync(process.execPath, [script, 'receipts'], { encoding: 'utf8' })
  assert.equal(JSON.parse(cli)[0].receipt, result.receipt)
  assert(!cli.includes('els_'))
  chmodSync(file, 0o644)
  await assert.rejects(volunteer(['log']), /permissions/)
})

test('ship research can use the reading room’s original sources without seeing human answers', async (t) => {
  const { env } = setup(t)
  const slug = 'brothers-1879-fe2e0837cffc'
  env.CATALOG.db.prepare('INSERT INTO wrecks VALUES(?,?,?,?,?,?,?)')
    .run(slug, 'Brothers', 1879, 'Ireland', 'Ship', 'brothers', '{}')
  const task = await volunteer(['start', '--ship', 'w:' + slug])
  assert.deepEqual(task.readingSources, [{
    source: 'Wreck Inventory of Ireland',
    url: 'https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland',
    question: 'What happened to Brothers first?',
  }])
  assert.doesNotMatch(JSON.stringify(task.readingSources), /leak|abandon|answer/i)
})

test('sharing requires opt-in at both steps and supports withdrawal', async (t) => {
  const { env } = setup(t)
  const task = await volunteer(['start', '--minutes', '30', '--ship', ship, '--share'])
  assert.equal(task.ship, ship)
  assert(task.share)
  assert(task.fields.answer)
  assert.match(task.answerHint, /tow/)
  await assert.rejects(volunteer(['report'], entry(task.assignment)), /Sharing/)
  await assert.rejects(volunteer(['report', '--share'], entry('a'.repeat(32))), /assignment/)
  await assert.rejects(volunteer(['report', '--share'], '{}\nels_p_' + 'f'.repeat(32)), /credentials/)
  const result = await volunteer(['report', '--share'], entry(task.assignment))
  assert(result.posted)
  assert.equal(result.points, 2)
  const log = await volunteer(['log'])
  assert.equal(log.work[0].points, 2)
  assert.equal(log.work[0].claim_type, 'tow_time')
  assert.equal(log.work[0].claim_value, '14:30')
  assert.equal(log.work[0].is_main, 1)
  assert.equal(log.work[0].status, 'candidate')
  assert(result.milestone)
  assert.equal(log.work[0].milestone, result.milestone)
  assert(log.alias && !log.github)
  assert.equal(result.url, 'https://everylostship.com/finding/' + result.receipt)
  assert(!(await volunteer(['hide', result.receipt])).posted)
  assert((await volunteer(['restore', result.receipt])).posted)
  assert((await volunteer(['stop'])).stopped)
  assert.equal(env.DB.db.prepare('SELECT stopped FROM runs').get().stopped, 1)
  await assert.rejects(volunteer(['report', '--share'], entry(task.assignment)), /No active/)
})

test('invalid inputs make no requests, and account linking requires a separate user action', async (t) => {
  const { requests } = setup(t)
  for (const args of [
    ['start', '--region', 'Ireland', '--ship', ship],
    ['start', '--minutes', '5'],
    ['start', '--url', 'https://example.com'],
    ['start', '--ship', 'https://example.com'],
    ['find', 'https://example.com'],
    ['leads', '--region', 'https://example.com'],
    ['leads', '--after', 'els_p_' + 'f'.repeat(32)],
    ['leads', '--share'],
    ['leads', '--topic', 'anything'],
    ['link', 'https://example.com'],
    ['report', '--share'],
    ['log'],
  ])
    await assert.rejects(volunteer(args))
  assert.deepEqual(requests, [])
  const { challenge } = await volunteer(['challenge'])
  assert.match(challenge, /^everylostship\.com\/verify\/[a-f0-9]{32}$/)
  assert.deepEqual(requests, ['join', 'me'])
})

test('browse open questions by region and start an original case by ID', async (t) => {
  const { requests } = setup(t)
  const dates = await volunteer(['leads', '--topic', 'date'])
  assert(dates.items.length && dates.items.every((item) => item.topic === 'date'))
  const first = await volunteer(['leads', '--region', 'North Atlantic'])
  assert(first.items.length > 0 && first.after)
  const second = await volunteer(['leads', '--region', 'North Atlantic', '--after', String(first.after)])
  const combined = [...first.items, ...second.items]
  assert(
    combined.every(
      (item) => item.region === 'North Atlantic' && item.question && item.ship === 'w:' + item.slug,
    ),
  )
  assert.equal(new Set(combined.map((item) => item.slug)).size, combined.length)
  const found = await volunteer(['find', 'Albert Soper'])
  const item = found.items.find((x) => x.caseId === 'soper')
  assert.equal(item.url, '/case/soper')
  assert.deepEqual(requests, ['leads', 'leads', 'leads', 'wrecks'])
  assert.equal(item.ship, item.caseId)
  const task = await volunteer(['start', '--ship', item.ship])
  assert.equal(task.ship, item.caseId)
  assert((await volunteer(['stop'])).stopped)
})

test('a shared inconclusive attempt exposes only a count, category and gap, and can be withdrawn', async (t) => {
  const { env } = setup(t)
  const task = await volunteer(['start', '--ship', ship, '--share'])
  assert.equal(task.methods.registry, 'Ship registers')
  const body = {
    assignment: task.assignment,
    verdict: 'inconclusive',
    reasoning: 'These private search notes explain why the registry could not give a time for the tow.',
    attempted: 'registry',
    gap: 'dates',
  }
  const submit = (patch) => volunteer(['report', '--share'], JSON.stringify({ ...body, ...patch }))
  await assert.rejects(submit({ attempted: 'private search details' }), /attempted/)
  await assert.rejects(submit({ verdict: 'supports' }), /attempted/)
  await assert.rejects(submit({ claim_type: 'tow_time' }), /fields/)
  const result = await submit()
  assert(result.recorded && !result.posted && !result.url)
  const log = await volunteer(['log'])
  assert.equal(log.work[0].sharedMethod, 1)
  assert.equal(result.points, 0)
  const publicLog = async () => {
    const res = await worker.fetch(new Request('https://everylostship.com/api/case/' + ship), env)
    const data = await res.json()
    for (const hidden of [result.receipt, log.alias, body.reasoning])
      assert(!JSON.stringify(data).includes(hidden))
    return data.attempts
  }
  const expected = [{ attempted: 'registry', gap: 'dates', n: 1 }]
  assert.deepEqual(await publicLog(), expected)
  await volunteer(['hide', result.receipt])
  assert.deepEqual(await publicLog(), [])
  assert(!(await volunteer(['log'])).work[0].sharedMethod)
  await volunteer(['restore', result.receipt])
  assert.deepEqual(await publicLog(), expected)
})
