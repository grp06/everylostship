import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { catalog } from '../worker/catalog.js'
import { database } from './local.js'
import { environment, mexico, paper, quote } from './campaign-kit.js'

function fixture(env, slug) {
  env.PACKED = false
  env.WORLD_INDEX = true
  const db = env.CATALOG.db
  db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  db.exec(readFileSync('catalog/atlas.sql', 'utf8'))
  const name = slug.split('-')[0]
  const detail = JSON.stringify({ sources: [{ id: 'ukho', name }] })
  db.prepare('INSERT OR REPLACE INTO wrecks VALUES(?,?,?,?,?,?,?)')
    .run(slug, name, Number(slug.split('-')[1]), 'Europe', 'Vessel', name, detail)
  env.localHistory = (path) => JSON.parse(readFileSync('public' + path))
  const url = 'https://everylostship.com/wrecks/' + slug
  return async (query = '') => {
    const response = await catalog(new Request(url + query), env)
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /no-store/)
    return response.text()
  }
}

test('the catalog brings the study, chart, and specific agent questions to one canonical ship page', async (t) => {
  const env = { DB: database(), CATALOG: database() }
  t.after(() => { env.DB.db.close(); env.CATALOG.db.close() })
  const slug = 'malmi-1979-10ff53a41266'
  const page = fixture(env, slug)
  const html = await page()
  assert(html.includes('rel="canonical" href="https://everylostship.com/wrecks/' + slug + '"'))
  assert(html.includes('Where was Malmi bound?'))
  assert(html.includes('Check outward clearances from Gdańsk'))
  assert(html.includes('https://archive.org/download/HECCR1890/1979.pdf#page=53'))
  assert(html.includes('study=' + slug))
  assert(html.includes('action="/donate"'))
  assert(html.includes('name="target" value="ship/' + slug + '"'))
  assert(!html.includes('action="/campaign/ship/'))
  assert(html.indexOf('id="research"') < html.indexOf('id="history"'))
  assert(html.includes('name="mission" value="voyage" checked'))
  assert.equal(html.match(/Help check this with AI/g)?.length, 1)
  assert(!html.includes('/discover/' + slug))
  assert(!html.includes('mode=agent'))
  const explicit = await page('?mission=identity')
  assert(explicit.includes('name="mission" value="identity" checked'))
  const invalid = await page('?mission=not-a-task')
  assert(!invalid.includes('not-a-task'))
  assert.equal(invalid.match(/name="mission" value="\w+" checked/g)?.length, 1)
})

test('the ship page shows only currently shared readings, with attribution and the original source', async (t) => {
  const { env, start, share, brief } = await environment(t)
  const slug = mexico.slice('gap-'.length)
  const page = fixture(env, slug)
  env.CATALOG.db.prepare('INSERT INTO atlas VALUES(1,200,-23,?,?,?,?,?,?)')
    .run(slug, 'ukho', 1914, 'Mexico', 'Vessel', '')
  const run = await start(100, { share: false })
  const note = await run.file(quote())
  await run.stop()
  const before = await page()
  assert(before.includes('ship=' + slug))
  assert(!before.includes(paper))
  await share(run.auth, note.id, true)
  const shared = await page()
  const [citation] = (await brief()).citations
  assert(shared.includes(paper))
  assert(shared.includes(citation.contributor.profile))
  assert(shared.includes('#note-' + note.id))
  await share(run.auth, note.id, false)
  const after = await page()
  assert(!after.includes(note.id))
  assert(!after.includes(paper))
})

test('a guest lead pauses just that mission while an explicit check stays available', async (t) => {
  const env = { DB: database(), CATALOG: database() }
  t.after(() => { env.DB.db.close(); env.CATALOG.db.close() })
  const slug = 'malmi-1979-10ff53a41266'
  const page = fixture(env, slug)
  const db = env.DB.db
  const add = (mission, outcome, reviewed = null) => {
    const task = JSON.stringify({ id: 'ship/' + slug + '/' + mission, question: 'Earlier wording' })
    db.prepare(`INSERT INTO donation_runs(id, proof, task, started, expires, submitted, outcome, reviewed, summary)
                VALUES(?, ?, ?, 0, 9, 1, ?, ?, 'Confidential note')`)
      .run(mission + outcome, mission + outcome, task, outcome, reviewed)
  }
  add('voyage', 'unresolved')
  assert.match(await page(), /value="voyage" checked/)
  assert.match(await page('?skip=voyage'), /value="incident" checked/)

  add('voyage', 'lead')
  add('incident', 'lead', 'retain')
  const html = await page()
  assert.match(html, /value="identity" checked/)
  assert.match(html, /Voyage<span class="mission-status">Awaiting review/)
  assert.match(html, /Incident<span class="mission-status">Under review/)
  assert.doesNotMatch(html, /Earlier wording|Confidential note/)
  assert.match(await page('?mission=voyage'), /value="voyage" checked/)
  const response = await catalog(new Request('https://everylostship.com/api/wrecks/' + slug), env)
  const data = await response.json()
  assert.doesNotMatch(JSON.stringify(data), /Earlier wording|Confidential note/)
  assert.equal(data.history.tasks.find(q => q.id === 'incident').state, 'review')
  assert.equal(data.discovery.state, 'evidence')

  db.exec("UPDATE donation_runs SET reviewed='dismiss' WHERE id='voyagelead'")
  assert.match(await page(), /value="voyage" checked/)
})

test('a follow-up with evidence moves behind open questions without changing the published answer', async (t) => {
  const env = { DB: database(), CATALOG: database() }
  t.after(() => { env.DB.db.close(); env.CATALOG.db.close() })
  const slug = 'heathfield-1910-e840d1e83880'
  const page = fixture(env, slug)
  const path = 'https://everylostship.com/api/wrecks/' + slug
  const get = async () => (await (await catalog(new Request(path), env)).json()).discovery
  const original = await get()
  const id = 'ship/' + slug + '/' + original.followups[0].id
  env.DB.db.prepare(`INSERT INTO donation_runs(id, proof, task, started, expires, submitted, outcome)
                     VALUES('one', 'proof', ?, 0, 9, 1, 'lead')`).run(JSON.stringify({ id }))
  const current = await get()
  assert.equal(current.answer, original.answer)
  assert.equal(current.followups.at(-1).id, original.followups[0].id)
  assert.equal(current.followups.at(-1).state, 'evidence')
  assert.match(await page(), /Awaiting review\. Check independently/)
  env.DB.db.exec("UPDATE donation_runs SET reviewed='dismiss'")
  assert.deepEqual(await get(), original)
})
