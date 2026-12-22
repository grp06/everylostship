import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import { DatabaseSync, backup } from 'node:sqlite'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { initial, recovery, link, area, documents, book } from './coast-flow.js'
import app from '../worker/release.js'
import { fixture, request, seed } from './staging-fixture.js'

test('Private origin fails closed on site, direct assets, admin, API, wrong binding and browser origin', async () => {
  const e = fixture()
  const status = async (req, env = e) => (await app.fetch(req, env)).status
  for (const name of [
    '/',
    '/ops',
    '/ops.js',
    '/atlas.html',
    '/atlas/coast.bin.gz',
    '/discover',
    '/discover/record/cb-barge',
    '/api/coast/record?question=cb-barge',
    '/api/ops',
    '/api/atlas/world',
    '/api/coast/me',
  ]) {
    assert.equal(await status(request(name)), 401)
    assert.equal(await status(request(name, { 'x-ops-access': e.OPS_KEY })), 401)
  }
  assert.equal(await status(new Request('https://wrong.invalid/')), 503)
  assert.equal(await status(request('/'), { ...e, GOOGLE_CLIENT_ID: 'live' }), 503)
  const reader = await seed(e, 0)
  assert.equal(await status(request('/', reader)), 200)
  assert.equal(await status(request('/ops', reader)), 403)
  assert.equal(await status(request('/api/ops', reader)), 403)
  assert.equal(await status(request('/api/ops', { 'x-stage-access': e.STAGE_KEY })), 403)
  assert.equal(await status(request('/api/ops', { ...reader, origin: 'https://wrong.invalid' }, {})), 403)
  assert.equal(await status(request('/api/me', { authorization: 'Bearer els_a_' + '0'.repeat(32) }, {})), 401)
  assert.equal(
    await status(request('/api/next', { authorization: 'Bearer els_a_' + '0'.repeat(32) }, {})),
    401,
  )
  e.ACCESS_EMAILS = ''
  assert.equal(await status(request('/', reader)), 401)
})

test('Signed Google claims, private contribution, grant, holds, suspension, recovery and audit', async (t) => {
  const e = fixture(),
    db = e.DB.db
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'demo', alg: 'RS256' }
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = String(input.url || input)
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [jwk] })
    assert(documents.has(url), 'Unexpected upstream')
    return new Response(documents.get(url))
  })
  const call = async (path, h, body, status = 200) => {
    const r = await app.fetch(request(path, h, body), e)
    const data = await r.json()
    assert.equal(r.status, status, path + ' ' + (data.error || 'unexpected response'))
    assert.match(r.headers.get('cache-control'), /no-store/)
    assert(!r.headers.has('access-control-allow-origin'))
    return data
  }
  async function login(email, verified = true, status = 200) {
    const c = await app.fetch(request('/api/auth/challenge', {}, {}), e)
    const { nonce } = await c.json()
    const credential = await new SignJWT({
      sub: email,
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
    const attempt = () =>
      app.fetch(
        request('/api/auth/google', { cookie: c.headers.get('set-cookie').split(';')[0] }, { credential }),
        e,
      )
    const res = await attempt()
    assert.equal(res.status, status)
    if (status === 200) {
      assert.equal((await attempt()).status, 401)
      return { cookie: res.headers.get('set-cookie').match(/__Host-els-session=[a-f0-9]+/)[0] }
    }
  }
  await login('other@example.test', true, 403)
  await login(e.ADMIN_EMAIL, false, 403)
  const admin = await login(e.ADMIN_EMAIL),
    guest = await login(e.ACCESS_EMAILS)
  const view = () => call('/api/ops', admin)
  const act = (action, kind, target, status = 200) =>
    call('/api/ops', admin, { action, kind, target, reason: 'test' }, status)
  await call('/api/ops', guest, undefined, 403)
  await act('limit', 'daily', '1', 400)
  e.PARALLEL_API_KEY = 'fixture'
  e.PARALLEL_DAILY_LIMIT = '2'
  await act('limit', 'daily', '3', 400)
  await act('limit', 'daily', '1')
  await act('pause', 'research', '1')
  await call('/api/coast/start', guest, area, 503)
  assert.deepEqual((await call('/api/logbook', guest, {})).trips, [])
  await act('pause', 'research', '0')
  const { key } = await call('/api/coast/start', guest, area, 201)
  const agent = { authorization: 'Bearer ' + key }
  const { assignment } = await call('/api/next', agent, {})
  const { id } = await call('/api/notes', agent, { ...initial, assignment })
  await call('/api/report', agent, { assignment, outcome: 'found', gap: 'independent' })
  assert.equal((await view()).content.length, 0)
  await call('/api/coast/share', guest, { id, share: true })
  const dash = await view()
  assert.equal(dash.content[0].id, id)
  assert.equal((await call('/api/ops?find=' + id, admin)).content.length, 1)
  assert.equal((await call('/api/ops?find=nomatch', admin)).content.length, 0)
  assert.equal(dash.results.finished, 1)
  assert.equal(dash.results.saves, 1)
  assert.equal(dash.results.published, 1)
  for (const secret of [
    initial.reasoning,
    initial.excerpt,
    key,
    guest.cookie,
    e.ADMIN_EMAIL,
    e.ACCESS_EMAILS,
  ])
    assert(!JSON.stringify(dash).includes(secret))
  await act('hold', 'note', id)
  assert.equal((await call(book, guest)).notes.length, 0)
  assert.equal(db.prepare('select count(*) n from research_index').get().n, 0)
  assert.equal(db.prepare('select count(*) n from research_fts').get().n, 0)
  assert.equal(db.prepare('select count(*) n from coast_notes').get().n, 1)
  assert.throws(() => db.prepare('INSERT INTO coast_publications(note) VALUES(?)').run(id), /held/)
  await call('/api/coast/share', guest, { id, share: true }, 409)
  await act('release', 'note', id)
  assert.equal((await call(book, guest)).notes.length, 0)
  await call('/api/coast/share', guest, { id, share: true })
  assert.equal((await call(book, guest)).notes.length, 1)
  await act('revoke', 'run', dash.runs[0].id)
  await call('/api/next', agent, {}, 401)
  const second = await call('/api/coast/start', guest, area, 201)
  await act('suspend', 'person', dash.actor, 400)
  await act('suspend', 'person', dash.content[0].person)
  await call('/api/me', guest, {}, 401)
  await call('/api/next', { authorization: 'Bearer ' + second.key }, {}, 401)
  await login(e.ACCESS_EMAILS, true, 403)
  await act('restore', 'person', dash.content[0].person)
  await login(e.ACCESS_EMAILS)
  await call('/api/next', { authorization: 'Bearer ' + second.key }, {}, 401)
  assert.equal((await view()).audit.length, 8)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
})

test('Snapshot restores FTS, identities and audit after a simulated bad migration', async (t) => {
  const path = mkdtempSync(tmpdir() + '/els-backup-')
  t.after(() => rmSync(path, { recursive: true, force: true }))
  const e = fixture(),
    db = e.DB.db
  await seed(e, 1)
  db.exec(
    "INSERT INTO ops_audit VALUES(1,0,'test','pause','research','1','test'); INSERT INTO research_fts(terms,ref) VALUES('test boat','test')",
  )
  await backup(db, path + '/copy.sqlite')
  db.exec('DROP TABLE ops_audit; DELETE FROM research_fts')
  const restored = new DatabaseSync(path + '/copy.sqlite')
  restored.exec(readFileSync('worker/ops.sql', 'utf8'))
  assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check, 'ok')
  assert.equal(restored.prepare('SELECT count(*) n FROM ops_audit').get().n, 1)
  assert.equal(
    restored.prepare("SELECT count(*) n FROM research_fts WHERE research_fts MATCH 'boat'").get().n,
    1,
  )
  assert.equal(restored.prepare('SELECT count(*) n FROM ops_roles').get().n, 1)
  restored.close()
})

test('Operator holds cover research requests, identity readings and historical evidence, even after retries', async () => {
  const env = fixture(),
    db = env.DB.db
  const admin = await seed(env, 0, 'operator')
  const guest = await seed(env, 1)
  const person = db.prepare("SELECT id FROM people WHERE alias='Test reader 1'").get().id
  const action = async (kind, target, op = 'hold') => {
    const body = { action: op, kind, target, reason: 'privacy' }
    return app.fetch(request('/api/ops', admin, body), env)
  }
  const content = async () =>
    (await (await app.fetch(request('/api/ops', admin), env)).json()).content.map((x) => x.id)
  db.prepare("INSERT INTO runs VALUES('run','token',?,'coast','',1,2,1,1)").run(person)
  db.exec(`INSERT INTO preferences VALUES('run',1,'coast-explore','cb-barge');
 INSERT INTO coast_tasks(id,run,question,method,started) VALUES('task','run','cb-barge','test',1);
 INSERT INTO coast_notes(id,task,retry,payload_hash,created,state,kind,gap,dedup,private_json) VALUES ('base','task','once','hash',1,'coverage','attempt','test','bucket','{}');
 INSERT INTO coast_publications(note) VALUES('base');`)
  db.prepare(
    `INSERT INTO research_items(id,task,question,person,kind,subject,predicate,qualification,basis,method,retry,payload_hash,dedup,private_json,created,shared)
 VALUES('entry','task','cb-barge',?,'request','base','name','spelling','test','archive','test','test','test','{}',2,1)`,
  ).run(person)
  db.prepare(
    `INSERT INTO identity_readings(id,task,retry,person,subject,ship,dimension,verdict,pair,reasons,payload,created,shared)
 VALUES('opinion','task','test',?,'base','ship','vessel','different','pair','[]','{}',3,1)`,
  ).run(person)
  db.prepare(
    `INSERT INTO work(id,run,person,mission,role,assigned,finished,verdict) VALUES('historical','run',?,'m','reader',1,4,'supports')`,
  ).run(person)
  db.exec(
    `INSERT INTO evidence(id,ship,state,record,fingerprint) VALUES('historical','vessel','text matched','citation','record')`,
  )
  assert.deepEqual(await content(), ['historical', 'opinion', 'entry', 'base'])
  for (const [kind, id, update] of [
    ['item', 'entry', "UPDATE research_items SET shared=1 WHERE id='entry'"],
    ['reading', 'opinion', "UPDATE identity_readings SET shared=1 WHERE id='opinion'"],
    ['evidence', 'historical', "UPDATE evidence SET withdrawn=0 WHERE id='historical'"],
  ]) {
    assert.equal((await action(kind, id)).status, 200)
    assert(!(await content()).includes(id))
    assert.throws(() => db.exec(update), /held/)
    assert.equal((await action(kind, id)).status, 404)
    assert.equal((await action(kind, id, 'release')).status, 200)
    assert(!(await content()).includes(id))
    db.exec(update)
    assert((await content()).includes(id))
  }
  assert.equal((await action('note', 'base')).status, 200)
  assert.deepEqual(await content(), ['historical'])
  assert.equal(
    (
      await app.fetch(
        request('/api/ops', guest, { action: 'pause', kind: 'research', target: '1', reason: 'test' }),
        env,
      )
    ).status,
    403,
  )
  assert.equal(db.prepare('SELECT count(*) n FROM ops_audit').get().n, 7)
})

test('Read limits cover cached views and operation logs contain only fixed metric labels', async () => {
  const env = fixture(),
    reader = await seed(env, 1)
  env.LIMIT = { limit: async () => ({ success: false }) }
  const response = await app.fetch(request('/api/atlas/world?private=redacted', reader), env)
  assert.equal(response.status, 429)
  const rows = env.DB.db.prepare('SELECT * FROM ops_metrics').all()
  assert.equal(rows.length, 1)
  assert.equal(rows[0].route, 'Atlas')
  assert.equal(rows[0].status, 429)
  assert(!JSON.stringify(rows).includes('redacted'))
})

test('Two independent owners hand off a lead and dashboard totals follow withdrawal', async (t) => {
  const env = fixture()
  t.mock.method(globalThis, 'fetch', async (input) => {
    const url = String(input.url || input)
    assert(documents.has(url))
    return new Response(documents.get(url))
  })
  const call = async (path, header, body) => {
    const r = await app.fetch(request(path, header, body), env)
    const v = await r.json()
    assert(r.ok, path + ' ' + (v.error || 'failed'))
    return v
  }
  const admin = await seed(env, 0, 'operator')
  const a = await seed(env, 1),
    b = await seed(env, 2)
  const stats = async () => (await call('/api/ops', admin)).results
  async function trip(who, mode) {
    const { key } = await call('/api/coast/start', who, { ...area, mode, share: true })
    const agent = { authorization: 'Bearer ' + key }
    const { assignment, notes } = await call('/api/next', agent, {})
    return {
      notes,
      record: () => call('/api/coast/record', agent, {}),
      add: (n) => call('/api/notes', agent, { assignment, ...n }),
      close: () => call('/api/report', agent, { assignment, outcome: 'found', gap: 'independent' }),
    }
  }
  const first = await trip(a, 'explore')
  const left = await first.add(initial)
  await first.close()
  assert.equal((await stats()).collaborations, 0)
  const second = await trip(b, 'extend')
  assert.equal(second.notes[0].id, left.id)
  assert.equal((await second.record()).history[0].id, left.id)
  const right = await second.add(recovery)
  await second.add(link(left.id, right.id))
  await second.close()
  assert.deepEqual(await stats(), {
    starts: 2,
    researchers: 2,
    finished: 2,
    saves: 3,
    published: 3,
    shared: 2,
    collaborations: 1,
    checks: 0,
  })
  await call('/api/ops', admin, { action: 'hold', kind: 'note', target: left.id, reason: 'test' })
  const filtered = await call('/api/coast/record?question=cb-barge', b)
  assert.deepEqual(
    filtered.history.map((entry) => entry.id),
    [right.id],
  )
  assert(!JSON.stringify(filtered).includes(left.id))
  assert.deepEqual(await stats(), {
    starts: 2,
    researchers: 2,
    finished: 2,
    saves: 3,
    published: 1,
    shared: 1,
    collaborations: 0,
    checks: 0,
  })
})
