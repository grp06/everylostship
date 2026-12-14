import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker, { validate } from '../worker/index.js'
import { database } from './local.js'
import { leads, reviewed } from '../worker/questions.js'
import { subject } from '../worker/contribute.js'

const get = async (path, env = {}, status = 200) => {
  const response = await worker.fetch(new Request('https://everylostship.com' + path), env)
  assert.equal(response.status, status, path)
  return path.startsWith('/api/') ? response.json() : response.text()
}
test('all discrepancies can be browsed by area or cursor without repeated records', async () => {
  const page = await get('/leads')
  const seen = new Set()
  let next = ''
  do {
    const { items, total, after } = await get('/api/leads' + next)
    assert.equal(total, leads.size)
    for (const item of items) {
      assert(!seen.has(item.slug))
      seen.add(item.slug)
    }
    next = after ? '?after=' + after : ''
  } while (next)
  assert.equal(seen.size, leads.size)
  assert(page.includes('/wrecks/falmouth-1916-62f182a5f09c'))
  const north = await get('/api/leads?region=north-sea&topic=date')
  assert(north.items.length && north.items.every((r) => r.region === 'North Sea' && r.topic === 'date'))
  for (const query of ['?region=missing', '?topic=other', '?after=1'])
    await get('/api/leads' + query, {}, 400)
})
test('a worked example, both source dates and the next question reach the public page, brief and report', async () => {
  const env = { DB: database(), CATALOG: database() }
  env.CATALOG.db.exec(readFileSync('catalog/schema.sql', 'utf8'))
  const example = leads.get('falmouth-1916-62f182a5f09c')
  const add = env.CATALOG.db.prepare('INSERT INTO wrecks VALUES(?,?,?,?,?,?,?)')
  for (const [slug, id, date] of [
    [example.slug, 'ukho', '1916-08-19'],
    [example.related, 'wiki', '1916-08-20'],
  ]) {
    add.run(
      slug,
      example.name,
      1916,
      'North Sea',
      example.kind,
      'falmouth',
      JSON.stringify({ sources: [{ name: example.name, id, date }] }),
    )
  }
  const ship = 'w:' + example.slug
  const brief = await subject(env, ship)
  assert.equal(brief.topic, 'tow')
  assert.equal(brief.title, example.outstanding)
  const api = await get('/api/case/' + ship, env)
  assert.equal(api.question, brief.title)
  assert((await get('/api/case/w:' + example.related, env)).related.includes(ship))
  for (const path of ['/wrecks/' + example.slug, '/reports/' + ship + '.txt']) {
    const html = await get(path, env)
    assert(html.includes(example.summary))
    assert(html.includes(example.outstanding.split('?')[0]))
    for (const [, url] of example.links) assert(html.includes(url))
  }
})
test('the experiment links every case, and each checked scan can be traced', async () => {
  const data = await get('/api/experiment')
  const page = await get('/experiment')
  assert.equal(data.cases.length, 50)
  for (const c of data.cases) {
    assert.equal(c.slug, reviewed.get(c.slug).slug)
    assert(page.includes('/wrecks/' + c.slug))
    if (c.url) assert(c.url.endsWith('#page=' + c.page))
  }
})
test('only the reviewed Polish URL bypasses the location word filter', async () => {
  const url = 'https://24kurier.pl/aktualnosci/wiadomosci/mija-40-lat-od-zatoniecia-ms-busko-zdroj'
  const data = {
    url,
    page: 'Headline',
    verdict: 'lead',
    excerpt: 'A dated article on the anniversary of the sinking.',
  }
  await validate(data, {}, true)
  await assert.rejects(validate({ ...data, url: url + '?ref=anything' }, {}, true), /sensitive/)
})
