import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { digest } from '../worker/index.js'
import { transcription } from '../worker/transcription.js'
import deck from '../worker/transcription-deck.json' with { type: 'json' }
import library from '../public/data/library.json' with { type: 'json' }
import { fixture, origin, seed } from './staging-fixture.js'

const a = ['Aster', 'net', '320']
const b = ['Aster', 'net', '321']
const c = ['Iris', 'gross', '1234567']
const scan = r => r.year + '-' + r.page
const empty = { total: deck.length, open: deck.length, reading: 0, review: 0, complete: 0, held: 0 }

// Exercise the module directly so the tests need no router, login or network.
function setup(t) {
  const env = fixture()
  const db = env.DB.db
  db.exec(readFileSync('worker/transcription.sql', 'utf8'))
  t.after(() => {
    db.close()
    env.CATALOG.db.close()
  })
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args)
  const helpers = {
    digest,
    uuid: () => crypto.randomUUID().replaceAll('-', ''),
    data: (body, status = 200) => Response.json(body, { status }),
    read: req => req.json(),
    check(ok, message, status = 400) {
      if (!ok) throw Object.assign(new Error(message), { status })
    },
    clean(obj, k, min, max) {
      const value = obj[k].trim()
      helpers.check(value.length >= min && value.length <= max, 'Length')
      return value
    },
    one: (...args) => q(...args).first(),
    all: (...args) => q(...args).all().results,
  }
  async function call(action = '', headers = {}, body = {}, method = action ? 'POST' : 'GET') {
    const u = new URL('/api/transcription' + (action && '/' + action), origin)
    const req = new Request(u, { method, headers: { 'content-type': 'application/json', ...headers },
      body: method === 'POST' ? JSON.stringify(body) : undefined })
    return transcription(req, env, u, helpers)
  }
  const person = async n => ({ origin, ...await seed(env, n) })
  const start = async h => {
    const r = await call('start', h)
    assert.equal(r.status, 201)
    const result = await r.json()
    assert.deepEqual(Object.keys(result).sort(), ['expires', 'id', 'key', 'page', 'sha256', 'source', 'year'])
    return result
  }
  const file = async ({ key, sha256 }, rows) =>
    (await call('file', { authorization: 'Bearer ' + key }, { sha256, rows })).json()
  const withdraw = async (h, { id }) => (await call('withdraw', h, { id })).json()
  const mine = async h => (await (await call('mine', h)).json()).items
  const totals = async () => (await call()).json()
  return { db, env, helpers, call, person, start, file, withdraw, mine, totals }
}

test('Google session and cookie-free bearer have separate scopes and strict request shapes', async t => {
  const { db, env, call, person, start, file, mine, withdraw, totals } = setup(t)
  const h = await person(1), other = await person(2)
  assert.deepEqual(await totals(), empty)
  await assert.rejects(call('start'), { status: 401 })
  await assert.rejects(call('start', { origin }), { status: 401 })
  await assert.rejects(call('mine', { ...h, origin: 'https://elsewhere.test' }), { status: 403 })
  await assert.rejects(call('start?x=y', h), { status: 400 })
  await assert.rejects(call('start', h, { page: 14 }), { status: 400 })
  await assert.rejects(call('start', h, {}, 'GET'), { status: 405 })
  const now = Date.now()
  const r = await start(h)
  assert.match(r.id, /^[0-9a-f]{32}$/)
  assert.match(r.key, /^els_t_[0-9a-f]{64}$/)
  assert(r.expires >= now + 1_200_000 && r.expires <= Date.now() + 1_200_000)
  const volume = library.returns.find(v => v.year === r.year)
  assert(deck.includes(scan(r)) && r.page > 0 && r.page <= volume.pages)
  assert.equal(r.source, volume.pdf)
  assert.equal(r.sha256, volume.sha256)
  assert.equal(db.prepare('SELECT proof FROM transcription_runs').get().proof, await digest(r.key))
  const auth = { authorization: 'Bearer ' + r.key }
  await assert.rejects(call('mine', { ...h, ...auth }), { status: 401 })
  await assert.rejects(call('file', { ...h, ...auth }), { status: 403 })
  await assert.rejects(call('file', { ...auth, origin: 'https://elsewhere.test' }), { status: 403 })
  await assert.rejects(call('file'), { status: 401 })
  await assert.rejects(withdraw(other, r), { status: 404 })
  assert.deepEqual(await mine(other), [])
  assert.equal((await mine(h))[0].status, 'active')
  await assert.rejects(file({ ...r, sha256: '0'.repeat(64) }, [a]), { status: 400 })
  await assert.rejects(call('file', auth, { sha256: r.sha256, rows: [], date: '1906' }), { status: 400 })
  for (const rows of [null, [1], [[...a, 'extra']], [a, ['ASTER', 'net', '123']], Array(241).fill(a),
    [['Aster', 'net', 320]], [['Aster', 'loss.date', '1906']], [['<script>', 'net', '2']],
    [['A 1906-10-11', 'net', '2']], [['a@example.test', 'net', '2']], [['A 555 123 4567', 'net', '2']],
    ...['', '0', '01', '2.5', '-10', '12345678'].map(n => [['Aster', 'net', n]])])
    await assert.rejects(file(r, rows), { status: 400 })
  const rows = Array.from({ length: 240 }, (_, i) => ['Vessel ' + i, 'net', '1'])
  assert.deepEqual(await file(r, rows), { ok: true, count: 240 })
  env.LIMIT = { limit: ({ key }) => {
    assert.equal(key, 'transcription:mine:shared')
    return { success: false }
  } }
  await assert.rejects(mine(h), { status: 429 })
})

test('atomic reservations and identical retries produce only two blind votes on agreement', async t => {
  const { db, person, start, file, mine, totals } = setup(t)
  const h = await person(1), j = await person(2), k = await person(3)
  const attempts = await Promise.allSettled([start(h), start(h)])
  const [r] = attempts.filter(x => x.status === 'fulfilled').map(x => x.value)
  assert.deepEqual(attempts.filter(x => x.status === 'rejected').map(x => x.reason.status), [409])
  const s = await start(j)
  assert.equal(scan(s), scan(r))
  if (deck.length > 1) assert.notEqual(scan(await start(k)), scan(r))
  const result = { ok: true, count: 2 }
  assert.deepEqual(await Promise.all([file(r, [a, c]), file(s, [a, c]), file(r, [a, c])]), [result, result, result])
  await assert.rejects(file(r, [b, c]), { status: 409 })
  assert.deepEqual(await totals(), { ...empty, open: deck.length - 1, complete: 1 })
  const { id, year, page, source, expires } = r
  assert.deepEqual(await mine(h), [{
    id, year, page, source, expires, status: 'complete', count: 2, matching: 2, different: 0, missing: 0,
  }])
  assert.equal(db.prepare('SELECT count(*) n FROM transcription_runs WHERE reading IS NOT NULL').get().n, 2)
  assert(!db.prepare('SELECT summary FROM transcription_runs WHERE id=?').get(id).summary.includes('Aster'))
})

test('a blind third resolves disagreement and omission, withdrawal recomputes and erases', async t => {
  const { db, person, start, file, withdraw, mine, totals } = setup(t)
  const h = await person(1), j = await person(2), k = await person(3), l = await person(4)
  const r = await start(h)
  await file(r, [a, c])
  assert.equal((await mine(h))[0].status, 'waiting')
  assert.deepEqual(await totals(), { ...empty, open: deck.length - 1, reading: 1 })
  if (deck.length > 1) assert.notEqual(scan(await start(h)), scan(r))
  const s = await start(j)
  assert.equal(scan(r), scan(s))
  await file(s, [b])
  const [review] = await mine(j)
  assert.deepEqual([review.status, review.different, review.missing], ['review', 1, 1])
  const third = await start(k)
  assert.equal(scan(r), scan(third))
  if (deck.length > 1) assert.notEqual(scan(await start(l)), scan(r))
  assert.deepEqual(await file(third, [a, c]), { ok: true, count: 2 })
  assert.equal((await totals()).complete, 1)
  assert.deepEqual(await withdraw(k, third), { ok: true })
  assert.deepEqual(await withdraw(k, third), { ok: true })
  assert.equal((await mine(k))[0].status, 'withdrawn')
  assert.equal((await totals()).review, 1)
  await assert.rejects(file(third, [a, c]), { status: 401 })
  const gone = db.prepare('SELECT proof,reading,summary FROM transcription_runs WHERE id=?').get(third.id)
  assert.deepEqual(Object.values(gone), [null, null, null])
  await Promise.all([withdraw(h, r), withdraw(j, s)])
  assert.deepEqual(await totals(), empty)
  assert.equal((await mine(h)).at(-1).status, 'withdrawn')
})

test('empty passes can leave a held page, then a replacement can resolve it', async t => {
  const { person, start, file, mine, withdraw, totals } = setup(t)
  const h = await person(1), j = await person(2), k = await person(3)
  const r = await start(h)
  assert.deepEqual(await file(r, []), { ok: true, count: 0 })
  const s = await start(j)
  await file(s, [a])
  assert.equal((await totals()).review, 1)
  const third = await start(k)
  await file(third, [b])
  assert.equal((await totals()).held, 1)
  assert.equal((await mine(h))[0].status, 'held')
  await withdraw(k, third)
  const replacement = await start(await person(4))
  assert.equal(scan(replacement), scan(r))
  await file(replacement, [a])
  assert.equal((await totals()).complete, 1)
})

test('a filing retries if its peer is withdrawn after the page was read', async t => {
  const { helpers, person, start, file, withdraw, mine, totals } = setup(t)
  const h = await person(1), j = await person(2)
  const r = await start(h)
  await file(r, [a])
  const s = await start(j)
  const select = helpers.all
  helpers.all = async (...args) => {
    const snapshot = select(...args)
    helpers.all = select
    await withdraw(h, r)
    return snapshot
  }
  assert.deepEqual(await file(s, [a]), { ok: true, count: 1 })
  assert.equal((await mine(h))[0].status, 'withdrawn')
  assert.equal((await mine(j))[0].status, 'waiting')
  assert.deepEqual(await totals(), { ...empty, open: deck.length - 1, reading: 1 })
})

test('no eligible pages returns 409 and a long lease history cannot hide a filed reading', async t => {
  const { db, person, start, file, withdraw, mine } = setup(t)
  const h = await person(1)
  const r = await start(h)
  await file(r, [a])
  const { owner, started } = db.prepare('SELECT owner,started FROM transcription_runs WHERE id=?').get(r.id)
  // Simulate an earlier deck of withdrawn assignments and many expired leases.
  db.prepare(`INSERT INTO transcription_runs(id,owner,scan,started,expires)
    SELECT lower(hex(randomblob(16))),?,value,0,0 FROM json_each(?) WHERE value<>?`)
    .run(owner, JSON.stringify(deck), scan(r))
  await assert.rejects(start(h), { status: 409 })
  db.prepare(`INSERT INTO transcription_runs(id,owner,scan,started,expires,proof)
    SELECT lower(hex(randomblob(16))),?,?,?,0,lower(hex(randomblob(32))) FROM json_each(?)`)
    .run(owner, scan(r), started, JSON.stringify(Array(60).fill(0)))
  const items = await mine(h)
  assert.equal(items.length, 51)
  assert.equal(items.at(-1).id, r.id)
  await withdraw(h, r)
  assert.equal(db.prepare('SELECT count(*) n FROM transcription_runs WHERE reading IS NOT NULL').get().n, 0)
})

test('expired and revoked keys cannot file, reservations reopen and caps hold under contention', async t => {
  const { db, person, start, file, withdraw, mine, totals } = setup(t)
  const h = await person(1)
  const r = await start(h)
  db.prepare('UPDATE transcription_runs SET expires=? WHERE id=?').run(Date.now(), r.id)
  await assert.rejects(file(r, [a]), { status: 410 })
  assert.equal((await mine(h))[0].status, 'expired')
  const next = await start(h)
  await withdraw(h, next)
  await assert.rejects(file(next, [a]), { status: 401 })
  assert.deepEqual((await mine(h)).map(r => r.status), ['withdrawn', 'expired'])
  assert.deepEqual(await totals(), empty)
  const people = await Promise.all(Array.from({ length: 35 }, (_, i) => person(i + 2)))
  const attempts = await Promise.allSettled(people.map(start))
  const granted = attempts.filter(r => r.status === 'fulfilled')
  assert.equal(granted.length, Math.min(deck.length * 2, 28))
  assert(attempts.every(r => r.status === 'fulfilled' || r.reason.status === 409))
  assert(db.prepare('SELECT max(n) n FROM (SELECT count(*) n FROM transcription_runs WHERE proof IS NOT NULL AND expires>? GROUP BY scan)').get(Date.now()).n <= 2)
})

test('an incomplete reading triggers blind review even if both agents returned identical rows', async t => {
  const { person,start,call,file,totals,withdraw } = setup(t)
  const [h,j,k] = await Promise.all([person(1),person(2),person(3)])
  const first = await start(h)
  const mark = incomplete => call('file',{authorization:'Bearer '+first.key},{sha256:first.sha256,rows:[a],incomplete})
  await assert.rejects(mark('yes'),{status:400})
  assert.equal((await mark(true)).status,200)
  await assert.rejects(mark(false),{status:409})
  const second = await start(j)
  await file(second,[a])
  assert.equal((await totals()).review,1)
  const third = await start(k)
  assert.equal(scan(first),scan(third))
  await file(third,[a])
  assert.equal((await totals()).complete,1)
  await withdraw(k,third)
  assert.equal((await totals()).review,1)
})
