import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import app from '../worker/production.js'
import { fixture } from './staging-fixture.js'
import { area, initial } from './coast-flow.js'

const origin = 'https://everylostship.com'
function request(path, headers = {}, body) {
  const data = body && JSON.stringify(body)
  return new Request(origin + path, {
    method: data ? 'POST' : 'GET',
    body: data,
    headers: {
      ...headers,
      ...(body && {
        origin,
        'content-type': 'application/json',
        'content-length': String(Buffer.byteLength(data)),
      }),
    },
  })
}
function production() {
  const e = fixture()
  for (const k of ['STAGING_HOST', 'STAGE_KEY', 'OPS_KEY', 'ACCESS_EMAILS']) delete e[k]
  e.DOCUMENT_INDEX = e.CATALOG
  e.LIMIT = { limit: async () => ({ success: true }) }
  e.GOOGLE_CLIENT_ID = 'public.apps.googleusercontent.com'
  return e
}
test('Public site serves the atlas and denies raw shards, private assets and staging access', async () => {
  const e = production()
  const status = async (path, env = e) =>
    (await app.fetch(request(path, { 'x-stage-access': 'test', 'x-ops-access': 'test' }), env)).status
  for (const path of ['/', '/atlas', '/community.html', '/campaign', '/atlas/coast.bin.gz'])
    assert.equal(await status(path), 200, path)
  for (const path of ['/ops', '/ops.css', '/ops.js', '/ops.html', '/api/ops', '/api/ops/review'])
    assert.equal(await status(path), 403, path)
  for (const path of [
    '/guide/sources.bin',
    '/g%75ide/00.bin',
    '//guide/00.bin',
    '/GUIDE/fe.bin',
    '/ops%2ejs',
    '/OPS.html',
  ])
    assert.equal(await status(path), 404, path)
  assert.equal(await status('/', { ...e, STAGING_HOST: 'private' }), 503)
  assert.equal(await status('/', { ...e, DOCUMENT_INDEX: undefined }), 503)
})
test('Atlas data can be reused without caching the atlas page or login frame', async () => {
  const env = production()
  const cache = async (path) => (await app.fetch(request(path), env)).headers.get('cache-control')
  for (const path of ['/atlas/charts/424.gz', '/atlas/land.webp', '/atlas/maplibre.js'])
    assert.match(await cache(path), /public, max-age=86400/)
  for (const path of ['/atlas.html', '/atlas/login.html']) assert.match(await cache(path), /no-store/)
  assert.match(await cache('/atlas/renderer.js'), /no-cache/)
})
test('Prevent provider HTML injection without weakening sign-in or public page policies', async () => {
  const e = production()
  e.ASSETS.fetch = () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } })
  for (const path of ['/atlas/login.html', '/community.html', '/campaign']) {
    const response = await app.fetch(request(path), e)
    assert.equal(response.status, 200)
    const cache = response.headers.get('cache-control')
    assert.equal(cache.match(/no-transform/g).length, 1)
    if (path === '/atlas/login.html') assert.match(cache, /no-store/)
    assert.match(response.headers.get('content-security-policy'), /default-src 'self'/)
  }
})
test('Public Google sign-in, private grant, sharing, withdrawal and verified operator gate', async (t) => {
  const e = production()
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'demo', alg: 'RS256' }
  t.mock.method(globalThis, 'fetch', async (input) => {
    if (String(input.url || input) === initial.url) return new Response(initial.excerpt)
    assert.equal(String(input.url || input), 'https://www.googleapis.com/oauth2/v3/certs')
    return Response.json({ keys: [jwk] })
  })
  async function call(path, h, body, status = 200) {
    const r = await app.fetch(request(path, h, body), e)
    assert.equal(r.status, status, path)
    return r
  }
  async function login(sub, email, verified) {
    const c = await call('/api/auth/challenge', {}, {})
    const { nonce } = await c.json()
    const credential = await new SignJWT({
      sub,
      email,
      email_verified: verified,
      nonce,
      aud: e.GOOGLE_CLIENT_ID,
      iss: 'https://accounts.google.com',
    })
      .setIssuedAt()
      .setExpirationTime('4m')
      .setProtectedHeader({ alg: 'RS256', kid: 'demo' })
      .sign(privateKey)
    const r = await call(
      '/api/auth/google',
      { cookie: c.headers.get('set-cookie').split(';')[0] },
      { credential },
    )
    return { cookie: r.headers.get('set-cookie').match(/__Host-els-session=[a-f0-9]+/)[0] }
  }
  const reader = await login('reader', 'new@example.test', true)
  const unverified = await login('unknown', e.ADMIN_EMAIL, false)
  const admin = await login('operator', e.ADMIN_EMAIL, true)
  for (const user of [reader, unverified]) await call('/api/ops', user, undefined, 403)
  await call('/api/ops', { ...admin, origin: 'https://wrong.invalid' }, undefined, 403)
  const content = async () => (await (await call('/api/ops', admin)).json()).content
  assert.match((await call('/ops', admin)).headers.get('cache-control'), /no-store/)
  const grant = await (await call('/api/coast/start', reader, { ...area, pace: 'standard' }, 201)).json()
  const replace = { run: grant.id }
  await call('/api/coast/reconnect', admin, replace, 409)
  const { key } = await (await call('/api/coast/reconnect', reader, replace)).json()
  await call('/api/next', { authorization: 'Bearer ' + grant.key }, {}, 401)
  const agent = { authorization: 'Bearer ' + key }
  const { assignment } = await (await call('/api/next', agent, {})).json()
  const { id } = await (await call('/api/notes', agent, { ...initial, assignment })).json()
  const check = await (await call('/api/coast/pulse', agent, { recovery: true })).json()
  assert.equal(check.reportBody.assignment, assignment)
  await call('/api/report', agent, check.reportBody)
  const inbox = async (who) => (await (await call('/api/logbook', who, { view: 'review' })).json()).entries
  await call('/api/logbook', agent, { view: 'review' }, 403)
  assert.deepEqual(await inbox(admin), [])
  assert.equal((await inbox(reader))[0].id, id)
  assert.equal((await content()).length, 0)
  await call('/api/coast/share', reader, { id, share: true })
  assert.equal((await content())[0].id, id)
  assert.deepEqual(await inbox(reader), [])
  await call('/api/coast/share', reader, { id, share: false })
  assert.equal((await content()).length, 0)
  await call('/api/auth/logout', admin, {})
  await call('/api/ops', admin, undefined, 403)
})
