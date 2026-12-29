import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { database } from './local.js'
import { fixture, seed, origin as stagingOrigin } from './staging-fixture.js'
import production from '../worker/production.js'
import staging from '../worker/release.js'
import { metered } from '../worker/operations.js'
import { volunteer, inspect } from '../worker/volunteer/review.js'
import { tasks, checks } from '../worker/volunteer/tasks.js'

const origin = 'https://everylostship.com'
const task = tasks.find((x) => x.kind === 'number' || x.kind === 'tons').id
const token = (n) => n.toString(16).padStart(64, '0')

function setup(t) {
  const db = database()
  t.after(() => db.db.close())
  db.db.exec(readFileSync('worker/volunteer/schema.sql', 'utf8'))
  const env = { DB: metered(db, { reads: 0, writes: 0, queries: 0 }) }
  async function call(route, body, reader = 1, status = 200, extra = {}) {
    const headers = {
      origin,
      authorization: 'Bearer ' + token(reader),
      'content-type': 'application/json',
      ...extra,
    }
    const request = new Request(origin + '/api/volunteer/' + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
    const result = await volunteer(request, env)
    assert.equal(result.status, status, route + ' got ' + result.status)
    assert.match(result.headers.get('cache-control'), /no-store/)
    const data = await result.json()
    assert(!JSON.stringify(data).includes(token(reader)))
    if (status !== 200) assert.deepEqual(Object.keys(data), ['error'])
    return data
  }
  const read = (reader, answer, status) => call('read', { task, answer }, reader, status)
  return { call, read, env, db: db.db }
}

test('volunteer queue stays blind, offers today’s page, and keeps withdrawn tasks out of rotation', async (t) => {
  const { call, read } = setup(t)
  const p = await call('progress')
  assert.equal(p.total, tasks.length)
  assert.equal(p.open, tasks.length)
  assert.equal(p.readings, 0)
  assert.equal((await call('next', { mode: 'daily' })).task.id, p.daily)
  assert.equal((await call('next', {})).task.id, tasks[0].id)
  assert.notEqual((await call('next', { skip: [tasks[0].id] })).task.id, tasks[0].id)
  assert.equal((await call('next', { mode: 'review' })).task, null)
  assert.equal((await call('next', { mode: 'record' })).task.source, 'ireland')
  assert.notEqual((await call('next', { mode: 'local' })).task.source, 'returns')
  assert(['returns', 'register'].includes((await call('next', { mode: 'scan' })).task.source))
  const before = await call('next', { task }, 2)
  assert.deepEqual(Object.keys(before).sort(), ['closed', 'seen', 'task'])
  assert.equal(before.seen, false)
  await read(1, '512')
  assert.deepEqual(await call('next', { mode: 'review' }, 2), before)
  assert.equal((await call('next', { mode: 'review' }, 1)).task, null)
  assert.equal((await call('next', { task }, 1)).seen, true)
  assert.equal((await call('history', {}, 2)).total, 0)
  const w = await call('withdraw', { task })
  assert.equal(w.answer, null)
  assert.equal(w.status, 'open')
  assert.equal((await call('next', { task })).seen, true)
  assert.deepEqual(await call('progress'), p)
})

test('a racing retry is one reading and a withdrawal erases it without allowing resurrection', async (t) => {
  const { call, db, read } = setup(t)
  const [a, b] = await Promise.all([read(1, '761'), read(1, '761')])
  assert.deepEqual(a, b)
  assert.equal(a.status, 'pending')
  assert.equal(a.readings, 1)
  const stored = db.prepare('SELECT * FROM volunteer_readings').get()
  assert.notEqual(stored.reader, token(1))
  assert(!JSON.stringify(a).includes(stored.reader))
  await read(1, '720', 409)
  await call('withdraw', { task }, 2, 404)
  assert.equal((await read(2, '761')).status, 'agreed')
  assert.equal((await call('progress')).agreed, 1)
  assert.equal((await call('next', { task }, 3)).closed, true)
  await read(3, '888', 409)
  assert.equal((await read(1, '761')).created, a.created)
  const removed = await call('withdraw', { task }, 1)
  assert.equal(removed.status, 'pending')
  assert.equal(removed.readings, 1)
  assert.deepEqual(await call('withdraw', { task }, 1), removed)
  await read(1, '761', 409)
  assert.equal((await call('history', {}, 1)).items[0].answer, null)
  assert.equal(
    db.prepare('SELECT answer FROM volunteer_readings WHERE reader=?').get(stored.reader).answer,
    null,
  )
  assert.equal((await call('next', { mode: 'review' }, 3)).task.id, task)
  assert.equal((await read(3, '761')).status, 'agreed')
  assert.equal(db.prepare('SELECT count(*) AS n FROM evidence').get().n, 0)
})

test('conflict needs a supermajority, and a split after five goes to manual review', async (t) => {
  const { call, read } = setup(t)
  await read(1, '125')
  assert.equal((await read(2, '126')).status, 'disputed')
  assert.equal((await read(3, '125')).status, 'disputed')
  assert.equal((await read(4, '125')).status, 'agreed')
  assert.equal((await call('withdraw', { task }, 4)).status, 'disputed')
  await read(5, '126')
  assert.equal((await read(6, '125')).status, 'flagged')
  assert.equal((await call('next', { mode: 'review' }, 7)).task, null)
  assert.equal((await call('progress')).flagged, 1)
  await read(7, '125', 409)
  assert.equal((await call('withdraw', { task }, 2)).status, 'agreed')
})

test('unclear is an abstention, repeated illegibility calls for inspection', async (t) => {
  const { call, read } = setup(t)
  await read(1, 'unclear')
  assert.equal((await read(2, 'unclear')).status, 'pending')
  assert.equal((await read(3, 'unclear')).status, 'flagged')
  await call('withdraw', { task }, 3)
  assert.equal((await read(4, '412')).status, 'pending')
  assert.equal((await read(5, '412')).status, 'agreed')
  const p = await call('progress')
  assert.equal(p.readings, 4)
  assert.equal(p.flagged, 0)
  assert.equal(p.agreed, 1)
})

test('history paginates even if several receipts share a timestamp', async (t) => {
  const { call } = setup(t)
  for (const item of tasks.slice(0, 21)) await call('read', { task: item.id, answer: 'unclear' })
  const first = await call('history', {})
  assert.equal(first.next, 20)
  assert.equal(first.total, 21)
  const last = await call('history', { offset: first.next })
  assert.equal(last.next, null)
  assert.equal(new Set([...first.items, ...last.items].map((x) => x.task)).size, 21)
  assert.equal((await call('history', {}, 3)).total, 0)
})

test('reject credentials from other systems, foreign origins, abusive requests and untrusted answers', async (t) => {
  const { call, read, env } = setup(t)
  await call('next', {}, 1, 401, { authorization: 'Bearer els_a_' + 'a'.repeat(32) })
  await call('read', { task, answer: '111' }, 1, 403, { origin: 'https://somewhere.example' })
  await call('history', {}, 1, 403, { 'sec-fetch-site': 'cross-site' })
  await call('next', {}, 1, 415, { 'content-type': 'text/plain' })
  await call('next', {}, 1, 413, { 'content-length': '4097' })
  await call('next', JSON.stringify({ a: 'x'.repeat(4300) }), 1, 400)
  await call('next', '{', 1, 400)
  await call('next?reader=x', {}, 1, 400)
  await call('next', { mode: 'invalid' }, 1, 400)
  await call('next', { skip: Array(33).fill(task) }, 1, 400)
  await call('next', { task: 'unknown' }, 1, 404)
  await call('history', { offset: -1 }, 1, 400)
  await call('read', { task, answer: '111', reader: 'other' }, 1, 400)
  await call('read', { task: 'unknown', answer: '111' }, 1, 404)
  await call('constructor', {}, 1, 404)
  await call('read', undefined, 1, 405)
  await call('progress', {}, 1, 405)
  for (const answer of ['arbitrary text', null, 123, ['123'], {}, '']) await read(1, answer, 400)
  env.LIMIT = { limit: async () => ({ success: false }) }
  await read(1, '123', 429)
  assert.equal((await call('progress')).readings, 0)
  delete env.DB
  await call('progress', undefined, 1, 503)
})

test('results reveal only an agreed reading and remove it when the task reopens', async (t) => {
  const { call, read } = setup(t)
  const empty = { items: [], total: 0, agreed: 0, flagged: 0, next: null }
  await read(1, '155')
  assert.deepEqual(await call('results'), empty)
  await read(2, '156')
  await read(3, '155')
  assert.deepEqual(await call('results?status=agreed'), empty)
  await read(4, '155')
  const { vessel, year, kind, source } = tasks.find((item) => item.id === task)
  const result = { task, vessel, year, kind, source, status: 'agreed', answer: '155', readings: 4 }
  assert.deepEqual(await call('results', undefined, 5, 200, { authorization: '' }), {
    ...empty,
    items: [result],
    total: 1,
    agreed: 1,
  })
  assert.deepEqual(await call('results?status=flagged'), { ...empty, agreed: 1 })
  await call('withdraw', { task }, 4)
  assert.deepEqual(await call('results'), empty)
  await read(5, '156')
  await read(6, '155')
  assert.deepEqual(await call('results?status=flagged'), {
    ...empty,
    items: [{ ...result, status: 'flagged', answer: null, readings: 5 }],
    total: 1,
    flagged: 1,
  })
  await call('withdraw', { task }, 1)
  assert.deepEqual(await call('results'), empty)
})

test('public review output pages consistently without revealing submissions on flagged tasks', async (t) => {
  const { call } = setup(t)
  for (const item of tasks.slice(0, 21)) {
    for (const reader of [1, 2, 3]) await call('read', { task: item.id, answer: 'unclear' }, reader)
  }
  const first = await call('results?status=flagged')
  assert.equal(first.total, 21)
  assert.equal(first.next, 20)
  const last = await call('results?offset=' + first.next + '&status=flagged')
  assert.equal(last.next, null)
  const all = [...first.items, ...last.items]
  assert.equal(new Set(all.map((x) => x.task)).size, 21)
  assert(all.every((x) => x.answer === null && x.status === 'flagged' && x.readings === 3))
  for (const query of ['status=disputed', 'status=agreed&status=flagged', 'offset=-1', 'reader=someone'])
    await call('results?' + query, undefined, 1, 400)
})

test('skip moves past the rolling window of 32', async (t) => {
  const { call } = setup(t)
  const visited = []
  for (let i = 0; i < 68; i++) visited.push((await call('next', { skip: visited.slice(-32) })).task.id)
  assert.equal(new Set(visited).size, visited.length)
})

const actor = 'd'.repeat(32)
function inspection(env, body, who = actor, extra = {}) {
  return inspect(
    new Request(origin + '/api/ops/volunteer' + (body ? '' : '?task=' + task), {
      method: body ? 'POST' : 'GET',
      headers: { origin, 'content-type': 'application/json', ...extra },
      body: JSON.stringify(body),
    }),
    env,
    who,
  )
}
test('flagged work can only be released by a current authenticated inspection, never by choosing a value', async (t) => {
  const { env, call, read, db } = setup(t)
  const snapshot = async () => (await inspection(env)).json()
  const decision = { task, decision: 'reopen', revision: 0 }
  assert.equal((await inspection(env, undefined, '')).status, 403)
  assert.equal((await inspection(env, decision, actor, { origin: 'null' })).status, 403)
  assert.equal((await inspection(env, decision, actor, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await inspection(env, { ...decision, decision: 'approve' })).status, 400)
  assert.equal((await inspection(env, { ...decision, answer: '222' })).status, 400)
  assert.equal((await inspection(env, decision)).status, 409)
  for (const n of [1, 2, 3]) await read(n, 'unclear')
  const first = await snapshot()
  assert.deepEqual(first, { task, status: 'flagged', revision: 3 })
  await call('withdraw', { task }, 1)
  await read(4, 'unclear')
  decision.revision = first.revision
  assert.equal((await inspection(env, decision)).status, 409)
  decision.revision = (await snapshot()).revision
  const racing = await Promise.all([inspection(env, decision), inspection(env, decision)])
  assert.deepEqual(racing.map((x) => x.status).sort(), [200, 409])
  assert.deepEqual(await racing.find((x) => x.ok).json(), await snapshot())
  assert.equal((await snapshot()).status, 'open')
  assert.equal((await call('results')).total, 0)
  assert.equal((await call('progress')).readings, 0)
  assert.equal((await call('next', { task }, 2)).seen, true)
  await read(2, '234', 409)
  assert.equal((await read(2, 'unclear')).archived, true)
  assert.equal((await read(5, '234')).status, 'pending')
  assert.equal((await read(6, '234')).status, 'agreed')
  const old = (await call('history', {}, 2)).items[0]
  assert.equal(old.status, 'archived')
  assert.equal(old.archived, true)
  assert.equal(old.answer, 'unclear')
  assert.equal((await call('withdraw', { task }, 2)).answer, null)
  assert.equal((await call('history', {}, 2)).items[0].answer, null)
  assert.equal((await call('results')).items[0].answer, '234')
  assert.equal(db.prepare('SELECT actor FROM volunteer_reopens').get().actor, actor)
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0)
})

// Same optional Wrangler modules as tests/coast-d1.js. Bundle the real router
// and exercise D1 transactions without a Cloudflare account or any network.
if (process.env.ELS_RUNTIME_MODULES)
  test('volunteer reads survive competing requests on local D1', async (t) => {
    const { createRequire } = await import('node:module')
    const { resolve } = await import('node:path')
    const { apply } = await import('./google-d1.js')
    const load = (name) => createRequire(import.meta.url)(resolve(process.env.ELS_RUNTIME_MODULES, name))
    const { Miniflare, convertV4MiniflareOptions } = load('miniflare')
    const { buildSync } = load('esbuild')
    const bundle = buildSync({
      entryPoints: ['worker/index.js'],
      bundle: true,
      format: 'esm',
      write: false,
      platform: 'browser',
      target: 'es2022',
    })
    const mf = new Miniflare(
      convertV4MiniflareOptions({
        host: '127.0.0.1',
        workers: [
          {
            modules: true,
            script: bundle.outputFiles[0].text,
            compatibilityDate: '2026-05-01',
            d1Databases: ['DB'],
            outboundService() {
              throw Error('Unexpected external request')
            },
          },
        ],
      }),
    )
    t.after(() => mf.dispose())
    const DB = await mf.getD1Database('DB')
    await apply(DB, 'worker/volunteer/schema.sql')
    async function call(route, n, body, status = 200) {
      const res = await mf.dispatchFetch(origin + '/api/volunteer/' + route, {
        method: body ? 'POST' : 'GET',
        headers: { origin, 'content-type': 'application/json', authorization: 'Bearer ' + token(n) },
        body: JSON.stringify(body),
      })
      assert.equal(res.status, status)
      return res.json()
    }
    assert.equal((await call('progress', 1)).total, tasks.length)
    await Promise.all([1, 1, 2].map((n) => call('read', n, { task, answer: '234' })))
    assert.equal((await call('results', 1)).items[0].readings, 2)
    await call('read', 3, { task, answer: '123' }, 409)
    await call('withdraw', 1, { task })
    assert.equal((await call('results', 1)).total, 0)
    assert.equal((await call('history', 1, {})).items[0].answer, null)
    assert.equal((await call('next', 3, { mode: 'review' })).task.id, task)
    for (const n of [3, 4, 5]) await call('read', n, { task, answer: 'unclear' })
    const current = await (await inspection({ DB })).json()
    assert.equal(current.status, 'flagged')
    const reopen = { task, decision: 'reopen', revision: current.revision }
    const races = await Promise.all([inspection({ DB }, reopen), inspection({ DB }, reopen)])
    assert.deepEqual(races.map((x) => x.status).sort(), [200, 409])
    assert.equal((await call('history', 2, {})).items[0].archived, true)
    assert.equal((await call('progress', 1)).readings, 0)
    assert.equal((await call('withdraw', 2, { task })).answer, null)
    assert.equal((await call('read', 6, { task, answer: '333' })).status, 'pending')
  })

test('only signed-in operators can reopen held readings in the production and staging Workers', async (t) => {
  for (const [worker, base] of [
    [production, origin],
    [staging, stagingOrigin],
  ]) {
    const env = fixture()
    t.after(() => {
      env.DB.db.close()
      env.CATALOG.db.close()
    })
    env.DOCUMENT_INDEX = env.CATALOG
    env.LIMIT = { limit: async () => ({ success: true }) }
    if (worker === production) {
      delete env.STAGING_HOST
      env.ACCESS_EMAILS = ''
    }
    const user = await seed(env, 1)
    const operator = await seed(env, 2, 'operator')
    async function visit(path, headers, body, expected = 200) {
      const req = new Request(base + path, {
        headers: { ...(body && { origin: base, 'content-type': 'application/json' }), ...headers },
        method: body ? 'POST' : 'GET',
        body: body && JSON.stringify(body),
      })
      const response = await worker.fetch(req, env)
      assert.equal(response.status, expected, base + path)
      if (response.ok) return response.json()
    }
    const url = '/api/ops/volunteer'
    const check = url + '?task=' + task
    await visit(check, {}, null, worker === production ? 403 : 401)
    await visit(check, user, null, 403)
    await visit(check, { ...operator, origin: 'https://wrong.invalid' }, null, 403)
    for (let n = 1; n <= 3; n++) {
      const headers = { ...user, authorization: 'Bearer ' + token(n) }
      await visit('/api/volunteer/read', headers, { task, answer: 'unclear' })
    }
    const held = await visit(check, operator)
    assert.equal(held.status, 'flagged')
    const decision = { task, revision: held.revision, decision: 'reopen' }
    await visit(url, user, decision, 403)
    await visit(url, { ...operator, origin: 'null' }, decision, 403)
    await visit(url, operator, decision)
    assert.equal((await visit(check, operator)).status, 'open')
    await visit(url, operator, decision, 409)
  }
})

test('the catalog date and further evidence are revealed only after reading a return', async (t) => {
  const { call } = setup(t)
  const task = 'day-sebago-1906-0c0099b9a97f'
  const initial = await call('next', { task })
  assert.doesNotMatch(JSON.stringify(initial), /1906-03-17|followUp|catalogDate|ibiblio/)
  const saved = await call('read', { task, answer: '03-16' })
  assert.equal(saved.catalogDate, '1906-03-17')
  assert.match(saved.followUp.note, /17 March/)
  assert.deepEqual(await call('next', { mode: 'review' }, 2), initial)
  const withdrawal = await call('withdraw', { task })
  assert.equal(withdrawal.catalogDate, undefined)
  assert.equal(withdrawal.followUp, undefined)
})

test('date differences require agreement on an exact day and disappear after withdrawal', async (t) => {
  const { call } = setup(t)
  const target = 'day-sebago-1906-0c0099b9a97f'
  const filter = () => call('results?status=differences')
  for (const [task, answer] of [
    [target, '03-16'],
    ['day-jennie-wand-1906-74f88f262554', 'qualified'],
    ['day-bluenose-1946-dfa42d719103', '01-28'],
  ]) {
    await call('read', { task, answer }, 1)
    if (task === target) assert.equal((await filter()).total, 0)
    await call('read', { task, answer }, 2)
  }
  const matches = await filter()
  assert.equal(matches.agreed, 3)
  assert.equal(matches.total, 1)
  assert.equal(matches.items[0].catalogDate, '1906-03-17')
  assert.equal(matches.items[0].task, target)
  await call('withdraw', { task: target }, 2)
  assert.equal((await filter()).total, 0)
})

test('linked records reveal only the current reader’s own answer and a published agreement', async (t) => {
  const { call } = setup(t)
  const task = tasks[0].id
  const saved = await call('read', { task, answer: '1883' })
  assert.equal(saved.related, 'day-' + tasks[0].slug)
  const seen = await call('next', { task })
  assert.equal(seen.personal, '1883')
  assert.equal(seen.related, saved.related)
  assert.equal((await call('next', { task }, 2)).personal, undefined)
  await call('read', { task, answer: '1883' }, 2)
  assert.equal((await call('next', { task }, 3)).agreed, '1883')
  await call('withdraw', { task }, 1)
  for (const n of [1, 3]) {
    const linked = await call('next', { task }, n)
    assert.equal(linked.agreed, undefined)
    assert.equal(linked.personal, undefined)
    assert.equal(linked.related, undefined)
  }
})

test('the scan trial queue serves the same blind tasks and hands off to research only after a reading', async (t) => {
  const { call, env } = setup(t)
  assert.equal(checks.size, 342)
  env.DOCUMENT_INDEX = {}
  const found = await call('next', { mode: 'check' })
  assert.ok(checks.has(found.task.id))
  const task = found.task.id
  assert.deepEqual(await call('next', { task }), found)
  const receipt = await call('read', { task, answer: 'unclear' })
  assert.equal(receipt.research, '/wrecks/' + found.task.slug + '#research')
  assert.equal((await call('next', { task })).research, receipt.research)
  assert.deepEqual(await call('next', { task }, 2), found)
})
