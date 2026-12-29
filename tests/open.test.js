import { test } from 'node:test'
import assert from 'node:assert/strict'
import app from '../worker/index.js'
import { fixture, seed, request } from './staging-fixture.js'

const slug = 'saint-mirren-1917-c21655170585'
function setup(t) {
  const env = fixture()
  t.after(() => {
    env.DB.db.close()
    env.CATALOG.db.close()
  })
  async function api(path, body, headers = {}, status = 200) {
    const res = await app.fetch(request('/api/' + path, headers, body), env)
    assert.equal(res.status, status, path)
    return res.json()
  }
  async function file(index, share = true) {
    const actor = await seed(env, index)
    const grant = await api('donate/start', { target: 'impact/' + slug, share: true }, {}, 201)
    const reading = index === 1 ? { method: 'gunfire', day: '1917-05-26' } : { method: 'gunfire' }
    const receipt = await api(
      'donate/file',
      {
        outcome: 'lead',
        url: grant.task.source,
        summary: 'The account lists 39 shells. Private material that must never be published anywhere.',
        locator: 'Page 4 in my notes',
        reading,
        share,
      },
      { authorization: 'Bearer ' + grant.key },
      201,
    )
    const id = receipt.receipt.split('/').at(-1)
    const { claimCode } = receipt
    await api('donate/claim', { id, claimCode }, actor)
    const choice = { id, license: 'CC0-1.0', version: 0, release: true }
    return { actor, id, claimCode, choice }
  }
  return { env, file, api }
}
test('open archive requires explicit owner consent, rejects stale decisions and respects withdrawal', async (t) => {
  const { file, api } = setup(t)
  const a = await file(1),
    b = await file(2)
  const path = 'open/choice'
  assert.deepEqual(await api('open'), { schema: 1, claims: [] })
  await api(path, a.choice, {}, 401)
  await api(path, a.choice, { ...a.actor, authorization: 'Bearer token' }, 401)
  await api(path, a.choice, { ...a.actor, origin: 'https://example.org' }, 403)
  await api(path, a.choice, b.actor, 404)
  await api(path, { ...a.choice, license: 'unknown' }, a.actor, 400)
  await api(path, { ...a.choice, report: 'other' }, a.actor, 400)
  assert.equal((await api(path, { id: a.id }, a.actor)).released, false)
  assert.equal((await api(path, a.choice, a.actor)).version, 1)
  const one = await api('open')
  const [claim] = one.claims
  assert.match(claim.id, /^[a-f0-9]{64}$/)
  assert.deepEqual(claim, {
    id: claim.id,
    slug,
    field: 'cause',
    value: 'gunfire',
    status: 'checked',
    sources: ['list'],
  })
  await api(path, b.choice, b.actor)
  assert.deepEqual((await api('open')).claims, [
    { ...claim, status: 'corroborated', sources: ['check', 'list'] },
  ])
  await api(path, { ...b.choice, version: 1, release: false }, b.actor)
  await api(path, b.choice, b.actor, 409)
  assert.deepEqual(await api('open'), one)
  await api('impact/withdraw', { id: a.id, claimCode: a.claimCode })
  assert.deepEqual((await api('open')).claims, [])
  await api(path, { id: a.id }, a.actor, 404)
})
test('moderation, a stale source edition and a private filing cannot be exported', async (t) => {
  const { env, file, api } = setup(t)
  const a = await file(1)
  await api('open/choice', a.choice, a.actor)
  const db = env.DB.db
  db.exec("SAVEPOINT old; UPDATE impact_readings SET version='expired'")
  assert.deepEqual((await api('open')).claims, [])
  db.exec("ROLLBACK TO old; RELEASE old; UPDATE donation_runs SET reviewed='dismiss'")
  assert.deepEqual((await api('open')).claims, [])
  const b = await file(1, false)
  await api('open/choice', b.choice, b.actor, 404)
})
