import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { generateKeyPair, SignJWT, exportJWK } from 'jose'
import { database } from './local.js'
import worker from '../worker/index.js'
import { initial, documents, client, owner, area } from './coast-flow.js'
import { post, request, cargo } from './research-flow.js'
import { overlaps } from '../worker/atlas.js'

const origin = 'https://everylostship.com'
const scope = { lat: 28.32, lon: -80.609, radiusKm: 25 }
function setup(t) {
  const DB = database(),
    CATALOG = database()
  t.after(() => {
    assert.deepEqual(DB.db.prepare('PRAGMA foreign_key_check').all(), [])
    DB.db.close()
    CATALOG.db.close()
  })
  CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  CATALOG.db.exec(readFileSync('catalog/atlas.sql', 'utf8'))
  CATALOG.db.exec(`INSERT INTO atlas_info VALUES (1,'{"sources":[{"id":"ie","indexed":true}]}')`)
  const env = { DB, CATALOG, AUTH_MODE: 'google', GOOGLE_CLIENT_ID: 'integration.apps.googleusercontent.com' }
  const go = async (path, body = {}, cookie = '', key = '', from = origin) => {
    const headers = { 'content-type': 'application/json', cookie }
    if (key) headers.authorization = 'Bearer ' + key
    if (from) headers.origin = from
    const r = await worker.fetch(
      new Request(origin + path, { method: 'POST', headers, body: JSON.stringify(body) }),
      env,
    )
    return { status: r.status, body: await r.json(), cookies: r.headers.getSetCookie() }
  }
  const call = client((url, init) => worker.fetch(new Request(url, init), env))
  return { DB, CATALOG, env, go, call }
}
test('Google proof binds issuer, signature, audience, nonce, origin and session. Agent grants are scoped and stoppable', async (t) => {
  const { DB, env, go, call } = setup(t)
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'local', alg: 'RS256' }
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (documents.has(String(url))) return new Response(documents.get(String(url)))
    assert.equal(String(url), 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [jwk] })
  })
  const first = await go('/api/auth/challenge')
  assert.equal(first.status, 200)
  const challenge = first.cookies[0].split(';')[0]
  assert.match(first.cookies[0], /Secure; HttpOnly; SameSite=Lax/)
  const sign = async (payload = {}, key = privateKey) =>
    new SignJWT({
      sub: 'test-subject',
      nonce: first.body.nonce,
      aud: env.GOOGLE_CLIENT_ID,
      iss: 'https://accounts.google.com',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 180,
      email: 'unused@example.test',
      ...payload,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'local' })
      .sign(key)
  const auth = '/api/auth/google'
  for (const wrong of [
    { aud: 'invalid' },
    { iss: 'https://other.example' },
    { azp: 'wrong' },
    { exp: 10 },
    { iat: 10 },
    { nonce: 'unused' },
    { sub: '' },
  ]) {
    assert.equal((await go(auth, { credential: await sign(wrong) }, challenge)).status, 401)
  }
  const spurious = await generateKeyPair('RS256')
  assert.equal((await go(auth, { credential: await sign({}, spurious.privateKey) }, challenge)).status, 401)
  const credential = await sign()
  assert.equal((await go(auth, { credential })).status, 401)
  assert.equal((await go(auth, { credential }, challenge, '', 'https://wrong.example')).status, 403)
  const pair = await Promise.all([go(auth, { credential }, challenge), go(auth, { credential }, challenge)])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 401])
  const ok = pair.find((r) => r.status === 200)
  const cookie = ok.cookies.find((s) => s.startsWith('__Host-els-session=')).split(';')[0]
  const me = await go('/api/me', {}, cookie)
  assert.equal(me.body.provider, 'google')
  assert.equal((await go('/api/me', {}, cookie, '', '')).status, 403)
  assert.equal((await go('/api/join', {}, cookie)).status, 401)
  assert.equal((await go('/api/github', {}, cookie)).status, 401)
  assert.equal((await go('/api/coast/start', { ...area, scope: { ...scope, lat: 1 } }, cookie)).status, 400)
  const started = await go('/api/coast/start', { ...area, share: true, scope }, cookie)
  assert.equal(started.status, 201)
  const key = started.body.key
  const task = await call('/api/next', key, {})
  assert.deepEqual(task.scope, scope)
  await call('/api/me', key, {}, 403)
  const log = (await go('/api/me', {}, cookie)).body.runs[0]
  assert.deepEqual(log.scope, scope)
  const note = await call('/api/notes', key, { ...initial, assignment: task.assignment })
  assert.equal(note.posted, true)
  assert.equal((await call(log.investigation)).notes[0].id, note.id)
  assert.equal((await call('/api/investigations')).investigations[0].byline, me.body.alias)
  assert.equal((await go('/api/stop', { id: started.body.id }, cookie)).status, 200)
  await call('/api/next', key, {}, 401)
  const stored = ['people', 'google_accounts', 'web_sessions'].map((table) =>
    DB.db.prepare('SELECT * FROM ' + table).all(),
  )
  assert.doesNotMatch(JSON.stringify(stored), /test-subject|unused@example/)
  assert.ok(!JSON.stringify(stored).includes(cookie.split('=')[1]))
  assert.equal((await go('/api/auth/logout', {}, cookie)).status, 200)
  assert.equal((await go('/api/me', {}, cookie)).status, 401)
  const second = await go('/api/auth/challenge')
  const again = await go(
    auth,
    { credential: await sign({ nonce: second.body.nonce }) },
    second.cookies[0].split(';')[0],
  )
  const nextCookie = again.cookies.find((s) => s.startsWith('__Host-els-session=')).split(';')[0]
  assert.equal((await go('/api/me', {}, nextCookie)).body.alias, me.body.alias)
  assert.equal(DB.db.prepare('SELECT count(*) n FROM people').get().n, 1)
  DB.db.exec('UPDATE web_sessions SET expires=0')
  assert.equal((await go('/api/me', {}, nextCookie)).status, 401)
})
test('migration blocks old accounts and agent grants without shutting down public reads', async (t) => {
  const { env, go, call } = setup(t)
  delete env.GOOGLE_CLIENT_ID
  env.AUTH_MODE = 'legacy-test'
  const a = await owner(call)
  env.AUTH_MODE = 'google'
  assert.equal((await go('/api/auth/challenge')).status, 503)
  assert.equal((await go('/api/coast/start', area, '', a.key)).status, 401)
  assert.equal((await go('/api/contribute', {}, '', a.key)).status, 401)
  await call('/api/next', a.session.key, {}, 401)
  await call('/api/atlas/coverage')
})
test('public investigations show collaborators and dependencies, exclude private bodies, and vanish on retraction', async (t) => {
  const { DB, env, call } = setup(t)
  delete env.GOOGLE_CLIENT_ID
  env.AUTH_MODE = 'legacy-test'
  const sources = new Map(documents)
  t.mock.method(globalThis, 'fetch', async (url) => new Response(sources.get(url)))
  const a = await owner(call, { scope })
  const b = await owner(call, { share: true })
  const saved = await a.save(initial)
  const list = '/api/investigations'
  assert.deepEqual((await call(list)).investigations, [])
  await a.share(saved.id)
  await post(call, a, request(saved.id))
  const c = cargo(saved.id)
  sources.set(c.url, c.excerpt)
  await post(call, b, c)
  const items = (await call(list + '?question=cb-barge')).investigations
  assert.equal(items.length, 2)
  assert.deepEqual((await call(list + '?place=cocoa')).investigations, [])
  const details = await Promise.all(items.map((x) => call(list + '/' + x.id)))
  assert.equal(details.find((x) => x.items.length).references[0].id, saved.id)
  assert.doesNotMatch(
    JSON.stringify(details),
    /draft|reasoning|private_json|els_a_|-80.609|subject_digest|gpickett00|cookie/i,
  )
  assert.ok(!JSON.stringify(details).includes(a.session.id))
  DB.db.exec(readFileSync('worker/accounts.sql', 'utf8'))
  assert.deepEqual((await call(list)).investigations, items)
  await a.share(saved.id, false)
  assert.equal((await call(list)).investigations.length, 0)
  for (const item of items) await call(list + '/' + item.id, null, undefined, 404)
})
test('spatial boundaries include overlapping cells across the dateline and near the poles', () => {
  for (const lon of [-180, 180]) {
    assert.ok(overlaps({ lat: 0, lon, radiusKm: 1 }, 0, 719))
    assert.ok(overlaps({ lat: 0, lon, radiusKm: 1 }, -1, -720))
    assert.ok(!overlaps({ lat: 0, lon, radiusKm: 250 }, 0, 0))
  }
  assert.ok(overlaps({ lat: 90, lon: 10, radiusKm: 1 }, 359, -600))
  assert.ok(overlaps({ lat: -90, lon: 10, radiusKm: 1 }, -360, 600))
  assert.ok(!overlaps({ lat: 0, lon: 0, radiusKm: 27 }, 1, 0))
  assert.ok(overlaps({ lat: 0, lon: 0, radiusKm: 28 }, 1, 0))
})
test('world counts, radius, filters, paging, query validation and named question selection', async (t) => {
  const { CATALOG, call, env } = setup(t)
  const insert = CATALOG.db.prepare(
    "INSERT INTO atlas VALUES(?,?,?,'ss-justicia-1918','ie',?,'sample','Liner','')",
  )
  for (let i = 1; i <= 52; i++) insert.run(i, 113, -323, i === 1 ? null : 1918)
  insert.run(53, 113, 20, 1922)
  const areaPath = '/api/atlas?place=cocoa-beach'
  const page = await call(areaPath)
  assert.equal(page.totalRecords, 52)
  assert.equal(page.records.length, 50)
  assert.equal(page.questions.length, 7)
  assert.equal((await call(areaPath + '&after=' + page.next)).records.length, 2)
  assert.equal((await call(areaPath + '&from=1918&to=1918&source=ie&type=liner')).totalRecords, 51)
  assert.equal(
    (await call('/api/atlas/world')).cells.reduce((n, c) => n + c.records, 0),
    53,
  )
  for (const tail of [
    'lat=&lon=5',
    'lat=1',
    'lat=91&lon=4',
    'place=cocoa-beach&lat=1',
    'place=cocoa&radiusKm=0',
    'place=cocoa&radiusKm=251',
    'place=cocoa&to=2&from=3',
    'place=cocoa&source=bad',
    'lat=0&lon=3&lon=5',
  ]) {
    await call('/api/atlas?' + tail, null, undefined, 400)
  }
  delete env.GOOGLE_CLIENT_ID
  env.AUTH_MODE = 'legacy-test'
  const key = (await call('/api/join', null, {}, 201)).key
  const body = { minutes: 15, ship: page.records[0].ship, scope }
  await call('/api/start', key, { ...body, scope: { ...scope, lat: 0 } }, 400)
  const trip = await call('/api/start', key, body, 201)
  assert.deepEqual((await call('/api/next', trip.key, {})).scope, scope)
})

test('Google resources are confined to the sign-in route and cookies never reach the frontend', async (t) => {
  const { env } = setup(t)
  env.FRONTEND = 'https://static.example'
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new Headers(init.headers).get('cookie'), null)
    return new Response('fixture')
  })
  for (const path of ['/', '/signin']) {
    const res = await worker.fetch(new Request(origin + path, { headers: { cookie: 'private=sample' } }), env)
    assert.equal(res.status, 200)
    assert.equal(
      res.headers.get('content-security-policy').includes('https://accounts.google.com/gsi/client'),
      path === '/signin',
    )
  }
})

test('a crowded radius pages a selected cluster directly and keeps the same scope', async (t) => {
  const { CATALOG, call } = setup(t)
  const add = CATALOG.db.prepare("INSERT INTO atlas VALUES(?,?,?,'sample','ie',1918,'sample','Liner','')")
  for (let i = 1; i <= 401; i++) add.run(i, 113, i <= 350 ? -323 : -322)
  add.run(402, 113, 20)
  const base = '/api/atlas?place=cocoa-beach'
  const selected = 113 * 1440 - 322
  const page = await call(base + '&cells=' + selected)
  assert.equal(page.records.length, 50)
  assert.ok(page.records.every((r) => r.west === -80.5))
  assert.equal(page.next, 400)
  const rest = await call(base + '&cells=' + selected + '&after=' + page.next)
  assert.equal(rest.records.length, 1)
  assert.equal(rest.next, null)
  assert.deepEqual((await call(base + '&cells=' + (113 * 1440 + 20))).records, [])
  await call(base + '&cells=1,NaN', null, undefined, 400)
})
