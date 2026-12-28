import { fromBlank } from './discovery-flow.js'
// Called by coast-d1.js. All identity and archive traffic terminates in this process.
import { generateKeyPair, SignJWT, exportJWK } from 'jose'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { initial, area, client, documents } from './coast-flow.js'
export async function verifyGoogle(Miniflare, convert, bundle) {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const clientId = 'local.apps.googleusercontent.com'
  const key = { ...(await exportJWK(publicKey)), kid: 'demo', alg: 'RS256' }
  const origin = 'https://everylostship.com'
  const sample = {
    ...initial,
    url: 'https://www.thegazette.co.uk/notice/98731',
    anchor: 'Apia',
    craft: 'ship',
    excerpt: 'On 20 October 1910 at Apia a ship named Golden Kite ran aground.',
  }
  const outbound = []
  const mf = new Miniflare(
    convert({
      host: '127.0.0.1',
      workers: [
        {
          modules: true,
          script: bundle.outputFiles[0].text,
          compatibilityDate: '2026-05-01',
          d1Databases: ['DB', 'CATALOG'],
          bindings: { PARALLEL_API_KEY: 'local-stub', GOOGLE_CLIENT_ID: clientId, WORLD_INDEX: '1' },
          async outboundService(req) {
            if (
              ['https://api.parallel.ai/v1/search', 'https://api.parallel.ai/v1/extract'].includes(req.url)
            ) {
              assert.equal(req.headers.get('x-api-key'), 'local-stub')
              assert.equal(req.headers.get('authorization'), null)
              outbound.push(await req.json())
              return Response.json({ results: [{ url: sample.url, excerpts: [sample.excerpt] }] })
            }
            if (req.url === 'https://www.googleapis.com/oauth2/v3/certs')
              return Response.json({ keys: [key] })
            if (req.url === sample.url) return new Response(sample.excerpt)
            if (documents.has(req.url)) return new Response(documents.get(req.url))
            throw Error('Unexpected offline request')
          },
        },
      ],
    }),
  )
  try {
    const db = await mf.getD1Database('DB'),
      catalog = await mf.getD1Database('CATALOG')
    for (const file of ['schema', 'coast', 'research', 'accounts', 'discovery', 'sponsor'])
      await apply(db, 'worker/' + file + '.sql')
    await apply(catalog, 'catalog/atlas.sql')
    await apply(catalog, 'catalog/world.sql')
    await apply(catalog, 'catalog/fixture.sql')
    await catalog
      .prepare("INSERT INTO gazetteer VALUES('gn-1','Apia','WS','01','city',-13.83,-171.76,1000)")
      .run()
    await catalog.prepare("INSERT INTO gazetteer_terms VALUES('apia','gn-1')").run()

    await catalog
      .prepare('INSERT INTO atlas_info VALUES(1,?)')
      .bind(JSON.stringify({ sources: [] }))
      .run()
    await catalog.prepare("INSERT INTO atlas VALUES(1,113,-323,'demo','demo',1942,'demo','','')").run()
    const action = (path, body = {}, cookie = '') =>
      mf.dispatchFetch(origin + path, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', cookie },
        body: JSON.stringify(body),
      })
    const call = client((url, init) => mf.dispatchFetch(url, init))
    const map = await call('/api/atlas?place=cocoa-beach')
    assert.equal(map.totalRecords, 1)
    assert.equal((await action('/api/join')).status, 401)
    async function login(sub) {
      const challenge = await action('/api/auth/challenge')
      const { nonce } = await challenge.json()
      const token = await new SignJWT({ sub, nonce, aud: clientId, iss: 'https://accounts.google.com' })
        .setIssuedAt()
        .setExpirationTime('4m')
        .setProtectedHeader({ alg: 'RS256', kid: 'demo' })
        .sign(privateKey)
      const attempt = () =>
        action('/api/auth/google', { credential: token }, challenge.headers.get('set-cookie').split(';')[0])
      const responses = await Promise.all([attempt(), attempt()])
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401])
      const success = responses.find((r) => r.status === 200)
      const cookie = success.headers.get('set-cookie').match(/__Host-els-session=[a-f0-9]+/)[0]
      return cookie
    }
    const cookie = await login('fake')
    const trip = await action('/api/coast/start', { ...area, scope: map.scope, share: true }, cookie)
    assert.equal(trip.status, 201)
    const { key: grant } = await trip.json()
    const task = await call('/api/next', grant, {})
    assert.deepEqual(task.scope, map.scope)
    const saved = await call('/api/notes', grant, { assignment: task.assignment, ...initial })
    const { investigations } = await call('/api/investigations')
    assert.equal(investigations.length, 1)
    const shared = await call('/api/investigations/' + investigations[0].id)
    assert.equal(shared.notes[0].id, saved.id)
    assert.equal((await action('/api/coast/share', { id: saved.id, share: false }, cookie)).status, 200)
    assert.deepEqual((await call('/api/investigations')).investigations, [])
    assert.equal((await call('/api/atlas/places?q=apia')).places[0].country, 'WS')
    const cookies = [cookie, await login('second'), await login('third')]
    const owners = cookies.map((c) => async (path, b, status = 200) => {
      const result = await action(path, b, c)
      const d = await result.json()
      assert.equal(result.status, status, path + ' ' + JSON.stringify(d.error))
      return d
    })
    await fromBlank(call, owners, documents)
    await apply(db, 'worker/sponsor.sql')
    const startSponsored = () =>
      action(
        '/api/coast/explore',
        { scope: { lat: -13.83, lon: -171.76, radiusKm: 10 }, sponsored: true },
        cookie,
      )
    assert.equal((await startSponsored()).status, 503)
    await db.prepare('UPDATE sponsor_pool SET enabled=1,daily=3,ceiling=3').run()
    const session = await startSponsored()
    assert.equal(session.status, 201)
    const expedition = await session.json()
    const { assignment, sponsor } = await call('/api/next', expedition.key, {})
    assert.equal(sponsor.remaining.fast.week, 100)
    const send = (path, obj, status) => call(path, expedition.key, { assignment, ...obj }, status)
    const find = { topic: 'shipwreck', retry: 'first-query' }
    const first = await send(sponsor.search, find)
    assert.equal((await send(sponsor.search, find)).replayed, true)
    const read = await send(sponsor.extract, { search: first.id, index: 0, retry: 'read-page' })
    assert.equal(read.results[0].excerpts, sample.excerpt)
    assert.equal((await action('/api/sponsor/receipt', { run: expedition.id }, cookies[1])).status, 404)
    const contenders = await Promise.all(
      ['voyage', 'sinking', 'storm'].map((topic) =>
        mf.dispatchFetch(origin + sponsor.search, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + expedition.key },
          body: JSON.stringify({ assignment, retry: 'select-' + topic, topic }),
        }),
      ),
    )
    assert.deepEqual(contenders.map((x) => x.status).sort(), [200, 429, 429])
    assert.equal(outbound.length, 3)
    assert.match(outbound[0].search_queries[0], /Apia/)
    assert.doesNotMatch(JSON.stringify(outbound), /171\.76|13\.83|els_a_|fake/)
    assert.deepEqual(outbound[1].urls, [sample.url])
    const found = await send('/api/notes', {
      ...sample,
      url: read.results[0].url,
      excerpt: read.results[0].excerpts,
    })
    assert.equal(found.posted, false)
    assert.equal((await owners[0]('/api/coast/share', { id: found.id, share: true })).posted, true)
    const publicSearch = await call('/api/coast/discoveries?q=Golden%20Kite&kind=fact')
    assert.equal(publicSearch.notes[0].id, found.id)
    assert.doesNotMatch(JSON.stringify(publicSearch), /local-stub|first-query|els_a_|sponsor_calls/)
    const receipt = await (await action('/api/sponsor/receipt', { run: expedition.id }, cookie)).json()
    assert.equal(receipt.remaining.fast.week, 98)
    assert.equal(receipt.remaining.extract.week, 99)
    await db.prepare('UPDATE runs SET stopped=1 WHERE id=?').bind(expedition.id).run()
    await send(sponsor.search, find, 401)
    assert.equal((await db.prepare('SELECT spent FROM sponsor_pool').first()).spent, 3)
    console.log(
      'PASS signed Google owner, opt-in, Search, Extract, replay, receipt isolation, race for last unit and revocation',
    )

    assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, [])
    console.log(
      'PASS workerd + local D1: three signed-in owners, blank cell, visible lead, overlapping question, contested identities, withdrawal, restore.',
    )
    assert.equal((await action('/api/auth/logout', {}, cookie)).status, 200)
    assert.equal((await action('/api/me', {}, cookie)).status, 401)
    console.log(
      'PASS workerd + local D1: signed fixture login, replay race, private cookie, area, grant, shared evidence, withdrawal, logout.',
    )
  } finally {
    await mf.dispose()
  }
}

export async function apply(db, file) {
  const sql = readFileSync(file, 'utf8').replace(/^\s*--.*$/gm, '')
  let pending = ''
  for (const line of sql.split('\n')) {
    pending += line + '\n'
    if (/^CREATE TRIGGER/i.test(pending.trim()) ? !/^END;/.test(line) : !line.trim().endsWith(';')) continue
    await db.prepare(pending.trim()).run()
    pending = ''
  }
  assert.equal(pending.trim(), '')
}
