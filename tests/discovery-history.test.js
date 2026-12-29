import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { catalog } from '../worker/catalog.js'
import { discoveryHistory } from '../worker/discovery/history.js'
import { database } from './local.js'

test('an unverified lead never appears as a resolution, citation or suggested follow-up', () => {
  for (const [state, label] of [['open', 'Open question'], ['evidence', 'Evidence found'], ['review', 'Under review']]) {
    const text = discoveryHistory({
      state,
      question: 'When did it launch?',
      answer: 'private answer',
      evidence: [{ text: 'private note' }],
      followups: [{ question: 'private search' }],
    }, String)
    assert(text.includes(label))
    assert(text.includes('When did it launch?'))
    assert.doesNotMatch(text, /private|Resolved|href=/)
  }
  assert.equal(discoveryHistory(null), '')
})

test('the ship page explains the launch date while keeping other questions and original sources available', async (t) => {
  const slug = 'heathfield-1910-e840d1e83880'
  const env = {
    DB: database(),
    CATALOG: database(),
    localHistory: (path) => JSON.parse(readFileSync('public' + path)),
  }
  t.after(() => { env.DB.db.close(); env.CATALOG.db.close() })
  const db = env.CATALOG.db
  db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const detail = JSON.stringify({ sources: [{ id: 'ukho', name: 'HEATHFIELD' }] })
  db.prepare('INSERT OR REPLACE INTO wrecks VALUES(?,?,?,?,?,?,?)')
    .run(slug, 'HEATHFIELD', 1910, 'North Sea', 'Steamer', 'heathfield', detail)
  async function get(prefix = '', query = '') {
    const response = await catalog(new Request('https://everylostship.com' + prefix + '/wrecks/' + slug + query), env)
    assert.equal(response.status, 200)
    return response
  }

  const html = await (await get()).text()
  const { discovery, history } = await (await get('/api')).json()
  assert.equal(discovery.state, 'resolved')
  assert.equal(history.facts.built, 1875)
  assert(!history.tasks.some((task) => task.id === 'lead'))
  assert.match(html, /id="discoveries".*19 September 1887.*id="research".*id="history".*1875/s)
  assert(html.includes('UK Hydrographic Office record'))
  assert(html.includes('1875 (disputed)'))
  assert(html.includes('Two guest searches'))
  assert(html.includes('The Loss of the Heathfield'))
  for (const item of discovery.evidence) {
    assert(html.includes('href="' + item.url + '"'))
    assert(html.includes(item.locator))
  }
  assert.deepEqual(discovery.followups.map((q) => q.id).sort(), ['length', 'registry', 'yard'])
  for (const { id, question } of discovery.followups) {
    assert(html.includes('href="/donate?target=ship/' + slug + '/' + id + '"'))
    assert(html.includes(question.replaceAll('&', '&amp;')))
    assert(!history.tasks.some((task) => task.id === id))
  }
  assert(!html.includes('name="mission" value="lead"'))
  assert(html.includes('name="mission" value="incident"'))
  const voyage = await (await get('', '?mission=voyage')).text()
  assert(voyage.includes('name="mission" value="voyage" checked'))
  const legacy = await (await get('', '?mission=lead')).text()
  assert.match(legacy, /id="research".*id="discoveries"/s)
  assert.equal(legacy.match(/id="research"/g).length, 1)
})
