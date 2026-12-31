import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { resolveTarget } from '../worker/donate/resolve.js'
import { searches } from '../public/welcome/searches.js'
import { areaTarget } from '../worker/donate/areas.js'
import { database } from './local.js'

function setup(t) {
  const DB = database()
  t.after(() => DB.db.close())
  DB.db.exec(readFileSync('catalog/world.sql', 'utf8'))
  DB.db.exec(`INSERT INTO gazetteer VALUES
    ('gn-4151441','Cocoa Beach','US','FL','city',28.32055,-80.60922,11595),
    ('gn-7259466','Redford DUPLICATE OF https://example.org','US','MI','city',42,-83,1),
    ('ne-510-16','Gulf of Mexico','','','gulf',25.128778125,-89.44443124435,0)`)
  return { DB, CATALOG: DB, WORLD_INDEX: '1' }
}

test('place targets use public town or water names with no user-supplied map details', async (t) => {
  const env = setup(t)
  const { task, extended } = await areaTarget(env, 'place', 'gn-4151441')
  assert.equal(task.id, 'place/gn-4151441')
  assert.equal(task.name, 'Cocoa Beach, FL, US')
  assert.match(task.question, /Cocoa Beach, FL, US/)
  assert.match(task.source, /^https:\/\/www.loc.gov\//)
  assert.equal(extended, task.profile + '&extended=1')
  assert.equal(new URL(extended, 'https://everylostship.com').searchParams.get('place'), 'gn-4151441')
  const gulf = await areaTarget(env, 'place', 'ne-510-16')
  assert.match(gulf.task.question, /Gulf of Mexico/)
  assert.equal(gulf.task.name, 'Gulf of Mexico')
})

test('a public question retains its exact scope and can reopen the selected question', async (t) => {
  const env = setup(t)
  const rows = env.DB.db.prepare('SELECT id,prompt FROM coast_questions').all()
  for (const { id, prompt } of rows) {
    const { task, extended } = await areaTarget(env, 'question', id)
    assert.equal(task.question, prompt)
    assert.equal(task.id, 'question/' + id)
    assert.match(task.source, /^https:\/\//)
    const url = new URL(extended, 'https://everylostship.com')
    assert.equal(url.pathname, '/atlas.html')
    assert.equal(url.searchParams.get('question'), id)
    assert.equal(url.searchParams.get('tab'), 'questions')
    assert.equal(url.searchParams.get('extended'), '1')
  }
  const { task } = await areaTarget(env, 'question', 'cb-barge')
  assert.equal(task.year, 2012)
  assert.match(task.source, /wftv\.com/)
})

test('never resolve a private research cell, malformed key, or unsafe gazetteer label', async (t) => {
  const env = setup(t)
  env.DB.db.exec(`INSERT INTO coast_places (id,name) VALUES ('grid-400-400','Private place');
    INSERT INTO coast_questions VALUES ('explore-400-400','grid-400-400','Private question',1500,2026,NULL,NULL)`)
  for (const [kind, key] of [
    ['question', 'explore-400-400'],
    ['question', 'cb-barge?lat=24.0'],
    ['place', 'gn-7259466'],
    ['place', 'gn-4151441&lon=40.23'],
    ['place', 'gn-0'],
    ['place', ['gn-4151441']],
    ['ship', 'gn-4151441'],
  ])
    assert.equal(await areaTarget(env, kind, key), null)
})

test('the homepage only issues curated wreck searches and keeps ordinary place requests intact', async t => {
  const env = setup(t)
  const id = 'place/gn-2144157/wreck'
  assert.equal(await resolveTarget(env, id), null)
  env.DB.db.exec(`INSERT INTO gazetteer VALUES
    ('gn-2144157','Wellington Point','AU','04','city',-27.48,153.25,1000)`)
  const { task } = await resolveTarget(env, id)
  assert.equal(task.id, id)
  assert.equal(task.question, searches.find(item => item.id === id).question)
  assert.match(task.context, /Queensland, Australia/)
  assert.match(task.method, /Omit coordinates/)
  assert.equal(task.source, 'https://trove.nla.gov.au/')
  assert.equal(await resolveTarget(env, 'place/gn-4151441/wreck'), null)
  assert.equal(await resolveTarget(env, id + '/other'), null)
  assert.equal(await resolveTarget(env, 'place/gn-2144157/custom'), null)
  const regular = await resolveTarget(env, 'place/gn-2144157')
  assert.match(regular.task.question, /dated account/)
})
