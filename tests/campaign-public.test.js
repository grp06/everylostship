import assert from 'node:assert/strict'
import test from 'node:test'
import { environment, mexico, quote, journal, second, estimate, alternative } from './campaign-kit.js'
import { evidenceFor } from '../worker/campaign-brief.js'
import { questionID } from '../worker/campaign-index.js'
import worker from '../worker/index.js'
import { request } from './staging-fixture.js'

test('question links, recent readings and citation continuations follow live eligibility', async (t) => {
  const { env, call, start, brief, share, verify } = await environment(t)
  const recent = () => call('campaign/recent')
  assert.deepEqual((await recent()).records, [])
  const rows = []
  for (const [i, body] of [quote(), quote(journal, second), quote(estimate, alternative)].entries()) {
    const a = await start(101 + i, { share: false })
    const f = await a.file(body)
    await a.stop()
    rows.push({ auth: a.auth, id: f.id })
  }
  assert.deepEqual((await recent()).records, [])
  const update = async (i, live) => share(rows[i].auth, rows[i].id, live)
  for (const n of [0, 1, 2]) await update(n, true)
  const record = await brief()
  assert.equal(record.disputed, true)
  const [latest] = (await recent()).records
  assert.equal(latest.path, record.record)
  assert.equal(latest.citations, record.sourceCount)
  assert.equal(latest.disputed, 1)
  assert.equal(latest.checked, 3)
  assert.ok(!JSON.stringify(latest).includes(rows[0].id))
  assert.deepEqual((await call('campaign/brief?slug=' + record.brief.slug)).citations, record.citations)
  const page0 = await evidenceFor(
    { env, q: (sql, ...p) => env.DB.prepare(sql).bind(...p) },
    questionID(mexico),
    1,
  )
  const ref = 'campaign/citations?' + new URLSearchParams({ key: mexico, after: page0.continuation })
  assert.equal(page0.citations.length, 1)
  const more = await call(ref)
  assert.equal(more.after, null)
  assert.deepEqual([...page0.citations, ...more.citations], record.citations)
  for (const bad of ['', '1:0:0', '1:2:0', '123:1:text', '0:1:3', '0', '2:0:2:', '1.2:0:3', '01:1:2'])
    await call('campaign/citations?key=' + mexico + '&after=' + encodeURIComponent(bad), {}, undefined, 400)
  await call(ref + '&key=' + mexico, {}, undefined, 400)
  await call(ref + '&notes=true', {}, undefined, 400)
  await update(0, false)
  const err = await call(ref, {}, undefined, 409)
  assert.doesNotMatch(JSON.stringify(err), new RegExp(rows[0].id))
  assert.equal((await recent()).records[0].citations, 2)
  await update(2, false)
  assert.equal((await recent()).records[0].disputed, 0)
  await update(1, false)
  assert.deepEqual((await recent()).records, [])
  assert.equal((await brief()).after, null)
  verify()
})

test('campaign pages always serve a static shell without log data, credentials or query strings', async (t) => {
  const { env, owner, brief } = await environment(t)
  let served = false
  env.ASSETS = {
    fetch: (u, o) => {
      served = true
      assert.equal(new URL(u).pathname, '/campaign.html')
      assert.equal(new URL(u).search, '')
      assert.deepEqual(
        Object.keys(o.headers).map((x) => x.toLowerCase()),
        ['accept'],
      )
      return new Response('Research entry point', {
        headers: { 'Content-Type': 'text/html', 'set-cookie': 'blocked=1' },
      })
    },
  }
  const doc = await brief(),
    login = await owner(107)
  for (const path of [
    '/campaign',
    '/campaign/',
    '/campaign?area=England',
    doc.record,
    '/campaign/ship/' + doc.brief.slug,
  ]) {
    served = false
    const r = await worker.fetch(request(path, { ...login, Accept: 'text/html' }), env)
    assert.equal(r.status, 200)
    assert.equal(await r.text(), 'Research entry point')
    assert.ok(served)
    assert.equal(r.headers.get('Set-Cookie'), null)
    assert.match(r.headers.get('cache-control'), /no-store/)
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
    assert.match(r.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/)
  }
  const head = await worker.fetch(new Request(request(doc.record).url, { method: 'HEAD' }), env)
  assert.equal(head.status, 200)
  assert.equal(head.body, null)
  const invalid = await worker.fetch(request('/campaign/unknown/ship/123'), env)
  assert.equal(invalid.status, 404)
})
