import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { missions } from '../worker/histories/tasks.js'
import { featuredMission } from '../worker/discovery/state.js'
import { shipTarget } from '../worker/donate/ships.js'
import { catalog } from '../worker/catalog.js'
import { database } from './local.js'

const history = { localHistory: (path) => JSON.parse(readFileSync('public' + path)) }
const heathfield = 'heathfield-1910-e840d1e83880'
const thistlemor = 'thistlemor-1909-9d812442a747'
const malmi = 'malmi-1979-10ff53a41266'

test('an explicit ship mission preserves the exact question, source and extended search', async () => {
  const { task, extended } = await shipTarget(history, heathfield, 'lead')
  assert.equal(task.id, 'ship/' + heathfield + '/lead')
  assert.equal(task.profile, '/wrecks/' + heathfield + '#discoveries')
  assert.equal(task.year, 1910)
  assert.match(task.question, /When did Heathfield launch/)
  assert.match(task.context, /19 September 1887/)
  assert.equal(extended, null)
  const voyage = await shipTarget(history, malmi, 'voyage')
  assert.equal(voyage.task.question, 'Where was Malmi bound?')
  assert.match(voyage.task.context, /motor vessel.*1979-12-06.*Gdańsk to Koverhar with coke.*Gdynia to Turku with coal/)
  assert.match(voyage.task.method, /outward clearances/)
  assert.equal(voyage.task.source, 'https://archive.org/download/HECCR1890/1979.pdf#page=53')
  assert.equal(voyage.sources[0][1], voyage.task.source)
  assert.match(voyage.sources[1][1], /^https:\/\/www\.havochvatten\.se\/.+malmi\.html$/)
  assert.equal(voyage.task.sources, undefined)
  assert.equal(voyage.extended, '/campaign/ship/' + malmi + '?mission=voyage')
})

test('featured titles and clues carry over from the homepage into each new assignment', async () => {
  for (const [slug, id] of [
    [malmi, 'voyage'], [thistlemor, 'log'], [heathfield, 'length'], [thistlemor, 'busher'], [thistlemor, 'minto'],
  ]) {
    const { question, detail } = featuredMission(slug, id)
    const { task } = await shipTarget(history, slug, id)
    assert.equal(task.question, question)
    assert(task.context.includes(detail))
  }
})

test('voyage questions treat reported routes and cargo as clues and preserve date precision', () => {
  for (const [date, when, facts, clue] of [
    ['1910', 'in 1910', { cargo: 'ballast' }, /ballast/],
    ['1910-07', 'in July 1910', { route: ['Cork', 'Cardiff'] }, /Cork to Cardiff/],
    ['1910-07-15', 'around 15 July 1910', { route: ['Cork', 'Cardiff'], cargo: 'coal' }, /Cork to Cardiff.*coal/],
  ]) {
    const task = missions({ name: 'Example', date, facts }).find(t => t.id === 'voyage')
    assert.equal(task.question, 'Where was Example bound ' + when + '?')
    assert.match(task.method, clue)
    assert.match(task.method, /verify/)
  }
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
  assert.equal(await shipTarget({}, malmi, 'voyage'), null)
  for (const slug of [null, {}, '../data', 'unknown-' + heathfield, 'p:123', 'alondra-1916-f7e2882907ce']) {
    assert.equal(await shipTarget(history, slug, 'lead'), null)
  }
})
