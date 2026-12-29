import { review } from '../worker/review.js'
import { sourceFlow, api as extractApi, key as sourceKey, response as sourceResponse } from './source-flow.js'
import { relay } from './readings-flow.js'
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
  const mf = new Miniflare(
    convert({
      host: '127.0.0.1',
      workers: [
        {
          modules: true,
          script: bundle.outputFiles[0].text,
          compatibilityDate: '2026-05-01',
          d1Databases: ['DB', 'CATALOG'],
          bindings: {
            GOOGLE_CLIENT_ID: clientId,
            WORLD_INDEX: '1',
            PARALLEL_API_KEY: sourceKey,
            PARALLEL_DAILY_LIMIT: '5',
          },
          async outboundService(req) {
            if (req.url === extractApi) {
              assert.equal(req.headers.get('x-api-key'), sourceKey)
              const { urls } = await req.json()
              return sourceResponse(undefined, urls[0])
            }
            if (req.url === 'https://www.googleapis.com/oauth2/v3/certs')
              return Response.json({ keys: [key] })
            if (documents.has(req.url))
              return new Response(documents.get(req.url), { headers: { 'content-type': 'text/html' } })
            throw Error('Unexpected offline request')
          },
        },
      ],
    }),
  )
  try {
    const db = await mf.getD1Database('DB'),
      catalog = await mf.getD1Database('CATALOG')
    for (const file of ['schema', 'coast', 'research', 'accounts', 'discovery'])
      await apply(db, 'worker/' + file + '.sql')
    await apply(db, 'worker/welcome.sql')
    await apply(db, 'worker/recognition.sql')
    await apply(db, 'worker/peer.sql')
    await apply(db, 'worker/campaign.sql')
    await apply(db, 'worker/campaign-feed.sql')
    await apply(db, 'worker/campaign-intake.sql')
    await apply(db, 'worker/campaign-references.sql')
    await apply(db, 'worker/campaign-joint.sql')
    await apply(db, 'worker/campaign-checks.sql')
    await apply(db, 'worker/campaign-roots.sql')
    await apply(db, 'worker/campaign-lookup.sql')
    await apply(db, 'worker/expeditions.sql')
    await apply(db, 'worker/evidence-review.sql')
    const counter = await mf.dispatchFetch(origin + '/api/welcome/count', {
      method: 'POST',
      headers: { origin, 'content-type': 'text/plain' },
      body: 'landing',
    })
    assert.equal(counter.status, 204)
    await apply(db, 'worker/welcome.sql')
    await apply(db, 'worker/recognition.sql')
    await apply(db, 'worker/peer.sql')
    await apply(db, 'worker/campaign.sql')
    await apply(db, 'worker/campaign-feed.sql')
    await apply(db, 'worker/campaign-intake.sql')
    await apply(db, 'worker/campaign-references.sql')
    await apply(db, 'worker/campaign-joint.sql')
    await apply(db, 'worker/campaign-checks.sql')
    await apply(db, 'worker/campaign-roots.sql')
    await apply(db, 'worker/campaign-lookup.sql')
    await apply(db, 'worker/expeditions.sql')
    await apply(db, 'worker/evidence-review.sql')
    const report = async () =>
      Object.fromEntries(
        (await db.prepare(readFileSync('worker/welcome-report.sql', 'utf8')).all()).results.map((r) => [
          r.event,
          r.total,
        ]),
      )
    assert.equal((await report()).landing, 1)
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
    const { key: grant, id: run } = await trip.json()
    const task = await call('/api/next', grant, {})
    assert.deepEqual(task.scope, map.scope)
    const saved = await call('/api/notes', grant, { assignment: task.assignment, ...initial })
    const logbook = async (body) => {
      const response = await action('/api/logbook', body, cookie)
      assert.equal(response.status, 200)
      assert.match(response.headers.get('cache-control'), /no-store/)
      return response.json()
    }
    assert.equal((await logbook({ search: 'Winter Finch' })).trips[0].id, run)
    assert.equal((await logbook({ view: 'pulse', run })).trip.saved, 1)
    const log = await logbook({ view: 'trip', run })
    assert.equal(log.entries[0].reading.excerpt, initial.excerpt)
    assert.equal(log.entries[0].posted, true)
    assert(!JSON.stringify(log).includes(grant))
    assert.deepEqual((await logbook({ view: 'activity' })).activity, [])
    const { investigations } = await call('/api/investigations')
    assert.equal(log.handle, investigations[0].id)
    assert.equal(investigations.length, 1)
    assert.equal((await call('/api/welcome/recent')).investigations[0].id, investigations[0].id)
    assert.deepEqual(await report(), { landing: 1, grants: 1, submitted: 1, currently_public: 1 })
    const shared = await call('/api/investigations/' + investigations[0].id)
    assert.equal(shared.notes[0].id, saved.id)
    const activity = await call('/api/community/activity')
    assert.equal(activity.items[0].id, saved.id)
    const profile = '/api/community/profile/' + activity.items[0].contributor.handle
    assert.equal((await call(profile)).totals.points, 2)
    assert.equal((await call('/api/community/leaderboard')).items[0].value, 2)
    const mine = async (suffix = '') => {
      const r = await mf.dispatchFetch(origin + '/api/community/me' + suffix, { headers: { cookie } })
      assert.equal(r.status, 200)
      return r.json()
    }
    assert.equal((await mine()).profile.totals.points, 2)
    assert.deepEqual((await mine('/notifications')).items, [])
    const reviewer = 'a'.repeat(32)
    const inspect = async (body, query = '') => {
      const raw = body && JSON.stringify(body)
      return review(
        new Request(
          origin + '/api/ops/review' + query,
          raw
            ? {
                method: 'POST',
                headers: { origin, 'content-type': 'application/json', 'content-length': String(raw.length) },
                body: raw,
              }
            : {},
        ),
        { DB: db },
        reviewer,
      )
    }
    assert.deepEqual((await (await inspect()).json()).items, [])
    const decline = { item: saved.id, revision: 0, verdict: 'decline', reason: 'insufficient_evidence' }
    const race = await Promise.all([inspect(decline), inspect(decline)])
    assert.deepEqual(
      race.map((r) => r.status),
      [200, 200],
    )
    const { revision } = await race[0].json()
    assert.equal((await mine()).profile.totals.points, 0)
    assert.equal((await mine()).decisions[0].verdict, 'decline')
    assert.equal(
      (await inspect({ item: saved.id, revision, verdict: 'reopen', reason: 'new_evidence' })).status,
      200,
    )
    assert.equal((await mine()).profile.totals.points, 2)
    const publicPath = origin + '/discover/shared/' + investigations[0].id
    const page = await mf.dispatchFetch(publicPath)
    assert.equal(page.headers.get('cache-control'), 'no-store')
    const html = await page.text()
    assert(html.includes(initial.url) && !html.includes(initial.reasoning) && !html.includes(grant))
    const areaPage = await mf.dispatchFetch(origin + '/discover/area?lat=28.32&lon=-80.56&radiusKm=25')
    assert((await areaPage.text()).includes('/wrecks/demo'))
    assert.equal((await call('/api/atlas?place=cocoa-beach&focus=demo')).focus.slug, 'demo')
    assert.equal((await action('/api/coast/share', { id: saved.id, share: false }, cookie)).status, 200)
    assert.deepEqual((await call('/api/investigations')).investigations, [])
    assert.deepEqual((await call('/api/community/activity')).items, [])
    await call(profile, null, undefined, 404)
    assert.equal((await mine()).profile, null)
    assert.deepEqual(
      (await mine('/ledger')).items.map((e) => e.delta),
      [-2, 2, -2, 2],
    )
    const inbox=await logbook({view:'review'})
    assert.equal(inbox.entries[0].id,saved.id)
    assert.equal(inbox.entries[0].category,'ready')
    const decision=await action('/api/coast/decide',{note:saved.id,decision:'saved',previous:'inbox'},cookie)
    assert.equal(decision.status,200)
    assert.equal((await logbook({view:'review',group:'saved'})).entries[0].id,saved.id)
    console.log('PASS D1 owner review after withdrawal, saved decision')
    console.log('PASS community in D1: score, history, privacy after withdrawal and signed-in ledger')
    assert.equal((await mf.dispatchFetch(publicPath)).status, 404)
    assert.deepEqual((await call('/api/welcome/recent')).investigations, [])
    assert.deepEqual(await report(), { landing: 1, grants: 1, submitted: 1, currently_public: 0 })
    console.log('PASS welcome D1 migration, daily counts, real grants, submissions and current publication')
    assert.equal((await call('/api/atlas/places?q=apia')).places[0].country, 'WS')
    const cookies = [cookie, await login('second'), await login('third')]
    const owners = cookies.map((c) => async (path, b, status = 200) => {
      const result = await action(path, b, c)
      const d = await result.json()
      assert.equal(result.status, status, path + ' ' + JSON.stringify(d.error))
      return d
    })
    // Exercise source matching, dispatch and automatic publication in workerd.
    await owners[0]('/api/coast/share', { id: saved.id, share: true })
    const checkedDates = []
    for (const [index, url, text] of [
      [1, 'https://www.archives.gov/marine/finch', 'Winter Finch sank on 15 October 2012 near the coast.'],
      [2, 'https://www.loc.gov/finch', 'On October 15, 2012 the Winter Finch foundered.'],
    ]) {
      documents.set(url, '<p>' + text + '</p>')
      const { key, id } = await owners[index](
        '/api/coast/start',
        { ...area, mode: 'extend', shareChecked: true },
        201,
      )
      const t = await call('/api/next', key, {})
      assert(t.shareChecked)
      if (index === 2) assert.equal(t.verification.target, checkedDates[0])
      const payload = {
        assignment: t.assignment,
        retry: 'confirm-date',
        subject: saved.id,
        kind: 'event',
        predicate: 'sinking',
        url,
        value: '2012-10-15',
        qualification: 'incomplete',
        reasoning: 'Private workerd account of this date.',
        ...(index === 2 ? { target: checkedDates[0] } : {}),
      }
      const receipt = await call('/api/coast/file', key, payload)
      assert(receipt.posted)
      assert.equal(receipt.sourceCheck, 'direct')
      assert.deepEqual(await call('/api/coast/file', key, payload), receipt)
      checkedDates.push(receipt.id)
      await owners[index]('/api/stop', { id })
      documents.delete(url)
    }
    const live = async () => (await call('/api/community/contribution/' + checkedDates[0])).contribution
    assert.equal((await live()).assessment, 'corroborated')
    assert.equal((await live()).points, 5)
    await owners[2]('/api/coast/share', { id: checkedDates[1], share: false })
    assert.equal((await live()).assessment, 'reported')
    await owners[0]('/api/coast/share', { id: saved.id, share: false })
    assert.deepEqual((await call('/api/community/activity')).items, [])
    console.log('PASS workerd + D1 automatic publication, second reader, credit and withdrawal')
    await fromBlank(call, owners, documents)
    const readers = await Promise.all(
      ['one-reader', 'two-reader', 'three-reader'].map(async (name) => {
        const cookie = await login(name)
        return async (path, body, status = 200) => {
          const res = await action(path, body, cookie)
          const value = await res.json()
          assert.equal(res.status, status, path + ' ' + (value.error || ''))
          return value
        }
      }),
    )
    await relay(call, readers, documents)
    await sourceFlow(call, readers)
    console.log('PASS new publisher lead, follow-up, copied text, zero credit and withdrawal')
    console.log('PASS source handoff, concurrent reservation, repeated receipt, comparison and withdrawal')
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
