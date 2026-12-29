import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { shipTarget } from '../worker/donate/ships.js'
import { catalog } from '../worker/catalog.js'
import { database } from './local.js'

const history = { localHistory: (path) => JSON.parse(readFileSync('public' + path)) }
const heathfield = 'heathfield-1910-e840d1e83880'
const malmi = 'malmi-1979-10ff53a41266'

test('an explicit ship mission preserves the exact question, source and extended search', async () => {
  const { task, extended } = await shipTarget(history, heathfield, 'lead')
  assert.equal(task.id, 'ship/' + heathfield + '/lead')
  assert.equal(task.profile, '/wrecks/' + heathfield)
  assert.equal(task.year, 1910)
  assert.match(task.question, /Which launch date .*Heathfield/)
  assert.match(task.source, /^https:\/\/static1.squarespace.com\/.*#page=4$/)
  assert.equal(extended, '/campaign/ship/' + heathfield + '?mission=lead')
  const voyage = await shipTarget(history, malmi, 'voyage')
  assert.match(voyage.task.question, /Which ports did MALMI .* cargo of coke/)
  assert.match(voyage.task.method, /outward clearances/)
  assert.equal(voyage.task.source, 'https://archive.org/download/HECCR1890/1979.pdf#page=53')
  assert.equal(voyage.extended, '/campaign/ship/' + malmi + '?mission=voyage')
})

test('a catalog guest receives the published question, including evidence from possible matches', async (t) => {
  const env = { CATALOG: database(), DB: database() }
  t.after(() => {
    env.CATALOG.db.close()
    env.DB.db.close()
  })
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  for (const slug of ['rms-titanic-1912', 'rajputana-1941-bc1b9baee5ee']) {
    const record = await catalog(new Request('https://everylostship.com/api/wrecks/' + slug), env)
    const { task, extended } = await shipTarget({ CATALOG: env.CATALOG }, slug)
    assert.equal(task.id, 'ship/' + slug)
    assert.equal(task.question, (await record.json()).question)
    assert.match(task.source, /^https:\/\//)
    assert.equal(extended, '/contribute?ship=w%3A' + slug + '&mode=agent')
  }
  assert.equal(await shipTarget(env, 'missing'), null)
})

test('invalid ship links and unavailable assignments never silently substitute a question', async () => {
  for (const mission of ['identity', '', null, 'lead/extra', 'arbitrary question', '__proto__']) {
    assert.equal(await shipTarget(history, heathfield, mission), null)
  }
  assert.equal(await shipTarget({}, heathfield, 'lead'), null)
  for (const slug of [null, {}, '../data', 'unknown-' + heathfield, 'p:123', 'alondra-1916-f7e2882907ce']) {
    assert.equal(await shipTarget(history, slug, 'lead'), null)
  }
})
