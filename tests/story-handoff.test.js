import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { database } from './local.js'
import { client } from './coast-flow.js'
import { voyage, path } from './discovery-flow.js'
import { read, file, note, docs, paragraph } from './readings-flow.js'
import worker from '../worker/index.js'

test('a dated reading can be handed off through discovery without exposing the private document', async (t) => {
  const DB = database(),
    CATALOG = database()
  t.after(() => {
    DB.db.close()
    CATALOG.db.close()
  })
  for (const file of ['atlas', 'world']) CATALOG.db.exec(readFileSync('catalog/' + file + '.sql', 'utf8'))
  CATALOG.db.exec(`INSERT INTO atlas_info VALUES(1,'{"sources":[]}');
    INSERT INTO gazetteer VALUES('gn-1','Apia','WS','01','city',-13.83,-171.76,1000);`)
  const sources = new Map()
  docs(sources)
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert(sources.has(String(url)))
    return new Response(sources.get(String(url)), { headers: { 'Content-Type': 'text/html' } })
  })
  const dispatch = (url, init) => worker.fetch(new Request(url, init), { DB, CATALOG, WORLD_INDEX: true })
  const call = client(dispatch)
  async function start(options) {
    const key = (await call('/api/join', null, {}, 201)).key
    return voyage(call, (route, body, status) => call(route, key, body, status), options)
  }
  const first = await start({ share: false })
  const body = note(await read(call, first))
  const saved = await file(call, first, body)
  const area = async () =>
    (await dispatch('https://everylostship.com' + path.replace('/api/atlas', '/discover/area'))).text()
  const question = 'question=' + first.trip.question
  assert(!(await area()).includes(question))
  await first.share(saved.id)
  assert((await area()).includes(question))
  const [{ id }] = (await call('/api/investigations')).investigations
  const open = () => dispatch('https://everylostship.com/discover/shared/' + id)
  const html = await (await open()).text()
  for (const value of [body.vessel, body.anchor, body.url, question]) assert(html.includes(value))
  for (const secret of [paragraph, body.reasoning, body.version, first.trip.key, first.task.assignment])
    assert(!html.includes(secret))
  const second = await start({ mode: 'extend' })
  assert.equal(second.task.workflow.followUp.subject, saved.id)
  await first.share(saved.id, false)
  assert.equal((await open()).status, 404)
  assert(!(await area()).includes(question))
  await first.share(saved.id)
  assert.equal((await open()).status, 200)
})
