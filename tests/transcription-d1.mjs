// Exercise concurrent reservations and filing in the real Worker runtime.
// ELS_RUNTIME_MODULES points at Wrangler's node_modules. No network.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { apply } from './google-d1.js'
const load = createRequire(import.meta.url)
const modules = process.env.ELS_RUNTIME_MODULES
const { Miniflare, convertV4MiniflareOptions } = load(resolve(modules, 'miniflare'))
const { buildSync } = load(resolve(modules, 'esbuild'))
const bundle = buildSync({
  entryPoints: ['worker/index.js'], bundle: true, format: 'esm',
  target: 'es2022', platform: 'browser', write: false,
})
const mf = new Miniflare(convertV4MiniflareOptions({
  host: '127.0.0.1',
  workers: [{ modules: true, script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-05-01', d1Databases: ['DB'] }],
}))
const origin = 'https://everylostship.com'
const api = origin + '/api/transcription'
const post = (route, headers, body = {}) => mf.dispatchFetch(api + '/' + route, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
})
async function expect(req, status = 200) {
  const res = await req
  const data = await res.json()
  assert.equal(res.status, status, data.error)
  return data
}
try {
  const db = await mf.getD1Database('DB')
  for (const name of ['schema','accounts','transcription']) await apply(db,'worker/'+name+'.sql')
  const sessions = []
  for(let n=0; n<3; n++){
    const id = randomBytes(16).toString('hex'), token = randomBytes(32).toString('hex')
    await db.prepare("INSERT INTO people(id,secret,alias,created) VALUES(?,?,'Reader',1)").bind(id,id).run()
    await db.prepare('INSERT INTO google_accounts VALUES(?,?)').bind(id,id).run()
    await db.prepare('INSERT INTO web_sessions VALUES(?,?,?)').bind(createHash('sha256').update(token).digest('hex'),id,Date.now()+60000).run()
    sessions.push({ origin, cookie: '__Host-els-session=' + token })
  }
  const start = n => expect(post('start',sessions[n]),201)
  const file = (r, value) => post('file',{authorization:'Bearer '+r.key},{sha256:r.sha256, rows:[['Gannet','net',value]]})
  const status = () => expect(mf.dispatchFetch(api))
  const [a,b] = await Promise.all([start(0),start(1)])
  assert.equal(a.source,b.source)
  assert.equal(a.page,b.page)
  await expect(post('start',sessions[0]),409)
  await Promise.all([expect(file(a,'78')),expect(file(b,'73')),expect(file(a,'78'))])
  assert.equal((await status()).review,1)
  const c = await start(2)
  assert.equal(c.page,a.page)
  assert.equal(c.source,a.source)
  assert(!JSON.stringify(c).includes('Gannet'))
  await expect(file(c,'78'))
  assert.equal((await status()).complete,1)
  await expect(post('withdraw',sessions[0],{id:a.id}))
  assert.equal((await status()).review,1)
  await expect(file(a,'78'),401)
  const mine = await expect(post('mine',sessions[2]))
  assert.equal(mine.items[0].different,1)
  assert(!JSON.stringify(mine).includes('Gannet'))
  console.log('D1 reservations, race, blind third, revocation and recomputation passed')
} finally { await mf.dispose() }
