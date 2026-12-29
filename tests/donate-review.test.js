import assert from 'node:assert/strict'
import test from 'node:test'
import { fixture, origin, request, seed } from './staging-fixture.js'
import staging from '../worker/release.js'
import production from '../worker/production.js'
import { tasks } from '../worker/donate/tasks.js'
import { reviewDonations } from '../worker/donate/review.js'

const path = '/api/ops/donations'
const id = (n) => n.toString(16).padStart(32, '0')

function setup(t) {
  const env = fixture()
  const db = env.DB.db
  t.after(() => {
    db.close()
    env.CATALOG.db.close()
  })
  const insert = db.prepare(`INSERT INTO donation_runs
    (id,proof,task,started,expires,submitted,outcome,summary,claim_hash)
    VALUES (?,?,?,1,2,?,?,?,?)`)
  for (let n = 31; n >= 0; n--)
    insert.run(
      id(n),
      'proof' + n,
      tasks[0].id,
      n || null,
      n ? 'unresolved' : null,
      'Private note',
      'claim' + n,
    )
  const review = (body, headers) => reviewDonations(request(path, headers, body), env, 'operator')
  return { env, db, review }
}

test('donation triage lists only the oldest 30 outstanding submissions and audits exactly one decision', async (t) => {
  const { db, review } = setup(t)
  const queue = async () => (await (await review()).json()).items
  const rows = await queue()
  assert.equal(rows.length, 30)
  assert.deepEqual(rows[0], {
    id: id(1),
    task: tasks[0],
    day: '1970-01-01',
    outcome: 'unresolved',
    url: null,
    locator: null,
    summary: 'Private note',
  })
  assert.equal(rows.at(-1).id, id(30))
  const race = await Promise.all(['retain', 'dismiss'].map((decision) => review({ id: id(1), decision })))
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  const { decision } = await race.find((r) => r.ok).json()
  assert.equal(db.prepare('SELECT reviewed FROM donation_runs WHERE id=?').get(id(1)).reviewed, decision)
  const audit = db.prepare('SELECT actor,action,kind,target FROM ops_audit').all()
  assert.equal(audit.length, 1)
  assert.deepEqual({ ...audit[0] }, { actor: 'operator', action: decision, kind: 'donation', target: id(1) })
  assert.equal((await queue()).at(-1).id, id(31))
  assert.equal(db.prepare('SELECT count(*) n FROM ops_public').get().n, 0)
})

test('triage rejects missing and unfinished receipts, cross-origin decisions and publication requests', async (t) => {
  const { db, review } = setup(t)
  const body = { id: id(1), decision: 'dismiss' }
  for (const n of [0, 32]) assert.equal((await review({ ...body, id: id(n) })).status, 409)
  assert.equal((await review(body, { origin: 'https://invalid.test' })).status, 403)
  assert.equal((await review(body, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await review({ ...body, decision: 'publish' })).status, 400)
  assert.equal((await review({ ...body, points: 1 })).status, 400)
  assert.equal(db.prepare('SELECT count(*) n FROM ops_audit').get().n, 0)
})

test('only operators can see private submissions on either deployment', async (t) => {
  const { env } = setup(t)
  for (const app of [staging, production]) {
    const url = app === staging ? origin : 'https://everylostship.com'
    if (app === production) {
      delete env.STAGING_HOST
      env.DOCUMENT_INDEX = env.CATALOG
      env.ACCESS_EMAILS = ''
      env.LIMIT = { limit: async () => ({ success: true }) }
    }
    const body = JSON.stringify({ id: id(app === staging ? 1 : 2), decision: 'retain' })
    const post = (headers) =>
      app.fetch(
        new Request(url + path, {
          method: 'POST',
          body,
          headers: {
            ...headers,
            origin: url,
            'content-type': 'application/json',
            'content-length': String(body.length),
          },
        }),
        env,
      )
    const get = (headers) => app.fetch(new Request(url + path, { headers }), env)
    assert([401, 403].includes((await get()).status))
    const reader = await seed(env, url)
    const operator = await seed(env, url + '-operator', 'operator')
    assert.equal((await get(reader)).status, 403)
    assert.equal((await post(reader)).status, 403)
    const res = await get(operator)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('cache-control'), /no-store/)
    assert.equal((await res.json()).items.length, 30)
    assert.equal((await post(operator)).status, 200)
  }
})
