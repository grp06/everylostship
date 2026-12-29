import test from 'node:test'
import assert from 'node:assert/strict'
import { environment, mexico, eastland, quote } from './campaign-kit.js'

// Synthetic supplement on the campaign fixture. Never depend on the current
// coverage of a historical release or a live publisher.
const slug = mexico.slice('gap-'.length)
const profile = {
  name: 'Mexico',
  date: '1914-02-20',
  region: 'Ireland',
  kind: 'Schooner',
  facts: { built: 1870, cargo: 'coal' },
}
async function withHistory(t) {
  const kit = await environment(t)
  kit.env.localHistory = async (path) =>
    path === '/histories/data/' + slug.slice(-2) + '.json' ? { [slug]: profile } : {}
  return kit
}

test('a selected ship question survives handoff and resume without changing the shared case', async (t) => {
  const { call, owner, n, brief, start } = await withHistory(t)
  const page = await call('campaign/brief?slug=' + slug)
  assert.deepEqual(page.missions, (await brief()).missions)
  const choice = page.missions.find((m) => m.id === 'identity')
  assert.match(choice.question, /1870/)
  const run = await call('campaign/start', await owner('research'), { slug, mission: choice.id }, 201)
  const headers = { authorization: 'Bearer ' + run.key }
  const next = () => call('next', headers, {})
  const plan = await next()
  assert.equal(plan.question, choice.question)
  assert.equal(plan.mission.id, choice.id)
  assert.equal(plan.mission.profile, '/wrecks/' + slug)
  assert.deepEqual(plan.mission.reportedByUKHO, profile.facts)
  assert.ok(plan.how.includes(choice.method))
  assert.equal(plan.share, false)
  const resumed = await next()
  assert.equal(resumed.assignment, plan.assignment)
  assert.deepEqual(resumed.mission, plan.mission)
  assert.equal(n('campaign_assignments'), 1)
  const other = await start('ordinary')
  assert.equal(other.plan.mission, undefined)
  assert.equal(other.plan.question, page.brief.question)
  assert.equal(n('campaign_cases'), 1)
  assert.equal(n('campaign_support'), 0)
})

test('invalid, blind or unbound ship questions cannot mint a grant', async (t) => {
  const { call, owner, n, brief, env } = await withHistory(t)
  const auth = await owner('invalid')
  for (const body of [
    { slug, mission: 'invented' },
    { slug, mission: ['identity'] },
    { key: mexico, mission: 'identity', blind: true },
    { key: eastland, mission: 'identity' },
    { mission: 'identity' },
  ]) {
    await call('campaign/start', auth, body, 400)
  }
  env.localHistory = async () => {
    throw new Error('Missing shard')
  }
  assert.equal((await brief()).missions, undefined)
  await call('campaign/start', auth, { slug, mission: 'identity' }, 400)
  assert.equal(n('runs'), 0)
})

test('a removed mission cannot silently switch to a different question mid-run', async (t) => {
  const { start, call, env } = await withHistory(t)
  const a = await start('interrupted', { mission: 'voyage' })
  assert.equal(a.plan.mission.id, 'voyage')
  env.localHistory = async () => ({})
  await call('next', a.headers, {}, 409)
})

test('automatic blind checks cannot see selected history clues or question text', async (t) => {
  const { start } = await withHistory(t)
  const a = await start('first', { mission: 'identity' })
  await a.file(quote())
  const b = await start('second', { mission: 'identity' })
  assert.equal(b.plan.blind, true)
  assert.equal(b.plan.mission, undefined)
  assert.notEqual(b.plan.question, a.plan.question)
  assert.doesNotMatch(JSON.stringify(b.plan), /1870|\bcoal\b|reportedByUKHO/)
})

test('asset-backed briefs link the printed candidate page and withhold tasks on undated profiles', async (t) => {
  const { env, brief, start } = await environment(t)
  const candidate = { ...profile, scan: { year: 1914, page: 7, checkDate: true } }
  env.ASSETS.fetch = async (input) => {
    const path = new URL(input.url || input).pathname
    return Response.json(path === '/histories/data/' + slug.slice(-2) + '.json' ? { [slug]: candidate } : {})
  }
  const a = await start('scan', { mission: 'incident' })
  assert.equal(a.plan.mission.candidatePage, 'https://archive.org/download/HECCR1890/1914.pdf#page=7')
  assert.match(a.plan.question, /Lloyd/)
  candidate.date = ''
  assert.equal((await brief()).missions, undefined)
})
