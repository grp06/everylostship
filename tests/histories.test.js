import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { catalog } from '../worker/catalog.js'
import { historyFor } from '../worker/histories/store.js'
import { renderHistory, missionForm } from '../worker/histories/profile.js'

test('history index has one entry per ship, with supported, distinct, public research questions', async () => {
  const index = JSON.parse(readFileSync('public/histories/index.json'))
  const cache = new Map()
  const env = { localHistory(path) {
    if (!cache.has(path)) cache.set(path, JSON.parse(readFileSync('public' + path)))
    return cache.get(path)
  } }
  const ships = new Set(), questions = new Set()
  for (const [slug, name, date, region, ids, lead] of index) {
    assert(!ships.has(slug))
    ships.add(slug)
    const h = await historyFor(env, slug)
    assert.deepEqual([h.name, h.date, h.region, h.lead?.question ?? null], [name, date, region, lead])
    assert.deepEqual(h.tasks.map(t => t.id), ids)
    assert.equal(ids.length, new Set(ids).size)
    assert.equal(!!date, ids.length > 0)
    assert(Object.keys(h).every(k => ['name','date','region','kind','facts','scan','lead','tasks'].includes(k)))
    const f = h.facts
    assert(Object.keys(f).length > 0)
    assert(Object.keys(f).every(k => ['events','weather','built','yard','route','tonnage','cargo'].includes(k)))
    if (f.built && date) assert(f.built <= +date.slice(0,4))
    if (f.route) assert(date && date < '1970' && f.route.length === 2)
    if (h.scan) assert(h.scan.page > 0 && !('day' in h.scan))
    if (ids.includes('identity')) assert(f.tonnage || f.built || f.yard)
    if (ids.includes('voyage')) assert(f.route || f.cargo)
    for (const {question, method} of h.tasks) {
      assert(question.includes('?') && method && !questions.has(question), slug)
      questions.add(question)
    }
  }
  assert.equal([...cache.values()].reduce((n, shard) => n + Object.keys(shard).length, 0), ships.size)
  assert.equal(ships.size, 15072)
  assert.equal(questions.size, 32040)
})

test('profile links a sourced discrepancy to its guest search, and tolerates missing assets', async () => {
  const slug = 'heathfield-1910-e840d1e83880'
  const h = await historyFor({localHistory: path => JSON.parse(readFileSync('public' + path))}, slug)
  const html = renderHistory(h, String) + missionForm(slug, h.tasks, null, String)
  assert.match(html, /1875/)
  assert.match(html, /1887/)
  assert(html.includes('action="/donate"'))
  assert(html.includes('name="target" value="ship/' + slug + '"'))
  assert(html.includes('name="mission" value="lead" checked'))
  assert(!html.includes('value="identity"'))
  assert.equal(await historyFor({ASSETS: {fetch: () => new Response('Missing')}}, slug), undefined)
})

test('catalog offers ship histories without loading the history index for ordinary searches', async () => {
  const browse = async path => (await catalog(new Request('https://everylostship.com' + path), {})).text()
  const main = await browse('/wrecks')
  assert.match(main, /href="\/wrecks\?view=histories"/)
  assert.match(main, /href="\/wrecks\?view=cases"/)
  assert(!main.includes('/histories/browse.js'))
  const filtered = await browse('/wrecks?view=histories&task=lead&q=Heathfield')
  assert.match(filtered, /<script [^>]*src="\/histories\/browse.js/)
  assert.match(filtered, /id="random"/)
  assert.match(filtered, /noindex,follow/)
})
