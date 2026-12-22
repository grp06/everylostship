import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gunzipSync } from 'node:zlib'
import { fixture, seed, request } from './staging-fixture.js'
import { openIndex } from '../research/documents/local.js'
import release from '../worker/release.js'
import worker, { digest } from '../worker/index.js'
import { withPageLinks } from '../worker/document-index.js'

const pdf = 'https://archive.org/download/HECCR1890/1906.pdf'
const source = pdf + '#page=14'
const endpoint = '/api/documents?url=' + encodeURIComponent(source)
const snapshot = process.env.DOCUMENT_INDEX_FILE

function miniature(t) {
  const dir = mkdtempSync(join(tmpdir(), 'els-pages-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const path = join(dir, 'test.sqlite')
  const db = new DatabaseSync(path)
  db.exec(readFileSync('research/documents/schema.sql', 'utf8'))
  db.exec(`INSERT INTO collection VALUES('lloyds','{}');
    INSERT INTO document VALUES('return-1906','lloyds','Return <1906>','${pdf}','annual_return');
    INSERT INTO edition VALUES('ed-1','return-1906','1',NULL,NULL,NULL,NULL);
    INSERT INTO leaf VALUES('ed-1',14,'pdf','pg-111111111111111111111111');
    INSERT INTO totals VALUES('ed-1',14,1,2);
    INSERT INTO subject VALUES(1,'sebago-1906','catalog','Sebago',1906,NULL,NULL,NULL,NULL,0);
    INSERT INTO citation VALUES(1,'ed-1',14,'ocr_candidate','14',NULL),(1,'ed-1',14,'other','14',NULL);
    INSERT INTO prompt VALUES('dates','Which day?', '', '');
    INSERT INTO opportunity VALUES(1,'gap-sebago',1,NULL,'lloyds',1906,'sebago','A','date','guided','dates','{"question":"Is <March> correct?"}');`)
  db.close()
  return path
}

async function setup(t) {
  const env = fixture()
  const index = openIndex(snapshot || miniature(t))
  t.after(() => {
    index.db.close()
    env.CATALOG.db.close()
    env.DB.db.close()
  })
  env.DOCUMENT_INDEX = index.binding
  const owner = await seed(env, 1)
  const get = async (url, auth = owner, body, status = 200) => {
    const res = await release.fetch(request(url, auth, body), env)
    assert.equal(
      res.status,
      status,
      url + (res.status === status ? '' : ' ' + (await res.text()).slice(0, 200)),
    )
    assert.match(res.headers.get('cache-control'), /no-store/)
    assert.ok(!res.headers.has('access-control-allow-origin'))
    return res
  }
  return { env, get, owner }
}

test('the public snapshot and private preview enforce their own read boundaries', async (t) => {
  const { env, get, owner } = await setup(t)
  const pub = await worker.fetch(request(endpoint), env)
  assert.equal(pub.status, 200)
  assert.equal(pub.headers.get('access-control-allow-origin'), '*')
  const {
    pages: [page],
    ships,
  } = await pub.json()
  const scan = '/api/documents?url=' + encodeURIComponent(page.scan)
  await get(scan, {}, undefined, 401)
  const viaScan = await (await get(scan)).json()
  assert.equal(viaScan.pages[0].id, page.id)
  assert.equal((await (await get(page.metadata)).json()).ships, ships)
  assert.equal((await (await get(page.ships + '&limit=24')).json()).ships.length, ships)
  const landing = await (await get('/library')).text()
  assert.ok(landing.includes(page.library))
  const withoutGuide = await (await get('/library?q=SS%20Sebago')).text()
  assert.ok(withoutGuide.includes(page.library))
  assert.doesNotMatch(withoutGuide, /No matches in this selection/)
  assert.ok(!(await (await get('/library?q=Sebag')).text()).includes(page.library))
  const reader = await (await get(page.library)).text()
  assert.match(reader, /Sebago/)
  if (!snapshot) {
    assert.match(reader, /Is &lt;March&gt; correct/)
    assert.equal(reader.match(/Research brief/g).length, 1)
  } else {
    assert.equal(reader.match(/Research brief/g).length, 12)
    assert.match(reader, /17 March and the return gives 16 March/)
  }
  await get('/library?pageId=bad', owner, undefined, 400)
  await get('/library?pageId=pg-000000000000000000000000', owner, undefined, 404)
  await get('/api/opportunities', owner, {}, 405)
  let allowed = true,
    reads = 0
  env.LIMIT = {
    limit: async () => {
      reads++
      return { success: allowed }
    },
  }
  const head = new Request(request(endpoint, owner), { method: 'HEAD' })
  const r = await release.fetch(head, env)
  assert.equal(r.status, 200)
  assert.equal(await r.text(), '')
  assert.equal(reads, 1)
  allowed = false
  assert.equal((await release.fetch(head, env)).status, 429)
  assert.equal((await worker.fetch(head, env)).status, 429)
  delete env.LIMIT
  delete env.DOCUMENT_INDEX
  await get(endpoint, owner, undefined, 503)
  assert.ok(!(await (await get('/library')).text()).includes(page.library))
})

test('a live archive result links a shared page without publishing sibling claims, biasing blind runs or awarding credit', async (t) => {
  const { env, get, owner } = await setup(t)
  env.PACKED = false
  for (const file of ['fixture', 'atlas', 'world'])
    env.CATALOG.db.exec(readFileSync('catalog/' + file + '.sql', 'utf8'))
  env.CATALOG.db.exec(`INSERT INTO atlas_info VALUES(1,'{"sources":[]}');`)
  const key = (await digest('SEBAGO')).slice(2, 26)
  env.localGuide = async (n) =>
    process.env.GUIDE_DIR
      ? JSON.parse(gunzipSync(readFileSync(join(process.env.GUIDE_DIR, n))))
      : n === 'sources'
        ? { reports: [], editions: [] }
        : { [key]: { name: 'SEBAGO', returns: [[1906, 14, 'line']] } }
  const post = async (...args) => (await get(...args)).json()
  const start = async (mode) => {
    const trip = await post(
      '/api/coast/explore',
      owner,
      { scope: { lat: 28.32, lon: -80.56, radiusKm: 25 }, mode, shareChecked: true },
      201,
    )
    const agent = { authorization: 'Bearer ' + trip.key }
    const { assignment } = await post('/api/next', agent, {})
    const lookup = () =>
      post('/api/coast/archive', agent, { assignment, name: 'Sebago', year: 1906, source: 'returns' })
    return { agent, assignment, lookup }
  }
  const a = await start('extend')
  const hit = (await a.lookup()).hits.find((h) => h.url === source)
  assert.ok(hit.hit)
  const page = hit.sharedPage
  assert.equal(page.number, 14)
  assert.ok((await (await get('/library?q=Sebago')).text()).includes(page.library))
  assert.equal((await (await get(page.metadata)).json()).ships, page.linkedShips)
  assert.ok(!env.DB.db.prepare('select hits from archive_searches').get().hits.includes('sharedPage'))
  const b = await start('blind')
  const blind = await b.lookup()
  assert.ok(blind.hits.length && !JSON.stringify(blind).includes('sharedPage'))
  const file = {
    kind: 'archive',
    gap: 'dates',
    reasoning: 'Private question about reporting dates.',
    retry: 'archive-sebago',
    hit: hit.hit,
  }
  await post('/api/coast/file', b.agent, { ...file, assignment: b.assignment }, 409)
  const save = () => post('/api/coast/file', a.agent, { ...file, assignment: a.assignment })
  const receipt = await save()
  assert.equal(receipt.state, 'archive lead')
  assert.deepEqual(await save(), receipt)
  assert.equal(env.DB.db.prepare('SELECT count(*) n FROM recognition_awards').get().n, 0)
  assert.ok(!(await (await get(page.library)).text()).includes(file.reasoning))
  const hits = [hit, { source: 'register', url: 'https://archive.org/details/other/page/n13' }]
  assert.equal(
    await withPageLinks(
      {
        DOCUMENT_INDEX: {
          prepare() {
            throw Error('offline')
          },
        },
      },
      hits,
    ),
    hits,
  )
  assert.equal((await withPageLinks(env, hits))[1].sharedPage, undefined)
})
