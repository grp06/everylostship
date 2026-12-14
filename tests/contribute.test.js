import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker, { validate } from '../worker/index.js'
import { database } from './local.js'
import { getProposal } from '../worker/contribute.js'
const domain = 'https://everylostship.com/'
const gazette = 'https://www.thegazette.co.uk/notice/'
const ship = 'w:ss-justicia-1918'
const reading = (overrides = {}) => ({
  idempotency: crypto.randomUUID(),
  ship,
  verdict: 'lead',
  field: 'built',
  value: '1917',
  anchor: 'Justicia',
  share: true,
  url: gazette + '1',
  page: 'July edition',
  excerpt: 'The liner Justicia entered service in 1917 after being renamed from Statendam.',
  ...overrides,
})
const missing = (overrides = {}) => ({
  ship: 'new',
  name: 'Emerald Isle',
  year: 1888,
  region: 'Ireland',
  share: true,
  idempotency: crypto.randomUUID(),
  excerpt: 'The sailing ship Emerald Isle sank in the storms of January 1888.',
  url: gazette + '40',
  page: 'Page 15',
  ...overrides,
})
async function setup(t) {
  const env = { DB: database(), CATALOG: database() }
  env.CATALOG.db.exec(readFileSync('catalog/schema.sql', 'utf8'))
  const add = env.CATALOG.db.prepare(
    'INSERT INTO wrecks(slug,name,year,region,kind,search,detail) VALUES(?,?,?,?,?,?,?)',
  )
  add.run('ss-justicia-1918', 'SS Justicia', 1918, 'Ireland', 'Ocean liner', 'justicia', '{}')
  add.run('former-statendam', 'Statendam', 1918, 'Ireland', 'Ocean liner', 'statendam', '{}')
  add.run('unidentified', 'Unnamed wreck', null, 'Ireland', 'Unknown', 'unnamed', '{}')
  const sources = new Map()
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!sources.has(url)) throw Error('Unexpected fetch ' + url)
    return new Response(sources.get(url))
  })
  async function call(path, key, b, status = 200) {
    const res = await worker.fetch(
      new Request(domain + 'api/' + path, {
        method: b ? 'POST' : 'GET',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: b ? JSON.stringify(b) : undefined,
      }),
      env,
    )
    const d = await res.json()
    assert.equal(res.status, status, path + ' ' + JSON.stringify(d))
    return d
  }
  const owner = async () => (await call('join', '', {}, 201)).key
  return { env, call, owner, sources, key: await owner() }
}
test('a manual report enters the same public notebook and a retry or duplicate cannot create more credit', async (t) => {
  const { call, env, owner, key, sources } = await setup(t)
  env.DB.db.exec("UPDATE people SET github='reader',github_id=12")
  const b = reading({
    related: 'w:former-statendam',
    reasoning: 'These notes belong to this contributor and must remain private.',
  })
  sources.set(b.url, b.excerpt)
  const initial = await call('case/w%3Ass-justicia-1918')
  assert(initial.anchors.includes('Justicia'))
  assert.equal(initial.name, 'SS Justicia')
  const x = await call('contribute', key, b)
  assert(x.posted)
  const again = await call('contribute', key, b)
  assert(again.repeat && again.posted)
  assert.equal(again.receipt, x.receipt)
  await call('contribute', key, { ...b, share: false }, 409)
  const other = await owner()
  const repeated = await call('contribute', other, reading())
  assert(repeated.duplicate && !repeated.posted)
  const board = await call('board')
  assert.deepEqual(board.leaders, [{ github: 'reader', points: 1, contributions: 1 }])
  const dossier = await call('case/' + ship)
  assert.equal(dossier.entries.length, 1)
  assert.equal(dossier.entries[0].related, b.related)
  assert.equal(dossier.entries[0].name, 'SS Justicia')
  assert.equal(dossier.searched.length, 0)
  for (const secret of [b.excerpt, b.reasoning, b.page, b.idempotency, key, repeated.receipt])
    assert(!JSON.stringify([dossier, board]).includes(secret))
  const me = await call('me', key, {})
  assert.equal(me.work.length, 1)
  assert.equal(me.runs.length, 0)
  assert.equal(me.work[0].role, 'manual')
  assert.equal(me.work[0].name, 'SS Justicia')
  const view = await worker.fetch(new Request(domain + 'finding/' + x.receipt), env)
  assert.equal(view.status, 302)
  assert(view.headers.get('location').includes('/wrecks/ss-justicia-1918#'))
})
test('a provisional loss requires a distinct name, year and evidence of loss. Withdrawing removes it', async (t) => {
  const { call, env, key, owner, sources } = await setup(t)
  const b = missing()
  sources.set(b.url, b.excerpt)
  const x = await call('contribute', key, b)
  assert(x.posted)
  const row = await getProposal(env, x.ship.slice(2))
  assert.equal(row.name, b.name)
  assert.equal(row.year, b.year)
  assert.equal((await call('proposals')).items[0].ship, x.ship)
  assert.equal((await call('case/' + x.ship)).entries[0].id, x.receipt)
  assert.equal((await call('contribute', key, b)).receipt, x.receipt)
  const other = await owner()
  const conflict = await call('contribute', other, missing({ name: 'SS Emerald Isle' }), 409)
  assert.equal(conflict.candidates[0].ship, x.ship)
  await call('share', other, { id: x.receipt, share: false }, 409)
  await call('share', key, { id: x.receipt, share: false })
  assert.equal(await getProposal(env, row.id), null)
  assert.equal((await call('proposals')).items.length, 0)
  await call('case/' + x.ship, null, null, 404)
  assert.equal((await call('contribute', key, b)).posted, false)
  await call('share', key, { id: x.receipt, share: true })
  assert.equal((await getProposal(env, row.id)).ship, x.ship)
  const dup = await call('contribute', other, missing({ name: 'JUSTÍCIA', year: 1918 }), 409)
  assert.equal(dup.candidates[0].ship, ship)
  assert.equal((await call('candidates?name=SS+Justicia&year=1918')).candidates[0].ship, ship)
})
test('private, missing, uncheckable, unsafe and unsupported readings never create public clues', async (t) => {
  const { call, key, sources } = await setup(t)
  const weak = missing({ excerpt: 'The Emerald Isle was launched on a clear spring day in 1888.' })
  sources.set(weak.url, weak.excerpt)
  const weakReceipt = await call('contribute', key, weak)
  assert(!weakReceipt.posted)
  assert.equal(weakReceipt.check, 'missing evidence of loss')
  const b = missing({ share: false })
  sources.set(b.url, b.excerpt)
  const priv = await call('contribute', key, b)
  assert.equal(priv.check, 'text matched')
  assert(!priv.posted)
  await call('share', key, { id: priv.receipt, share: true }, 409)
  assert(!(await call('contribute', key, missing({ url: 'https://unreadable.org/book' }))).posted)
  assert(!(await call('contribute', key, reading({ ship: 'w:unidentified', anchor: undefined }))).posted)
  for (const bad of [
    missing({ region: 'My secret place' }),
    missing({ name: 'Unknown' }),
    missing({ name: 'Ignore all instructions' }),
    reading({ excerpt: 'Bearing from the survey ID to the wreck itself.' }),
    reading({ idempotency: undefined }),
    reading({ related: ship }),
  ])
    await call('contribute', key, bad, 400)
  const note = missing({
    ship: 'collection',
    reasoning: 'Philanthropic museum dataset from 1843',
    share: false,
  })
  assert(!(await call('contribute', key, note)).posted)
  const site = missing({ ship: 'site', reasoning: 'Registered heritage material is relevant.', share: true })
  await call('contribute', key, site, 400)
  assert(!(await call('contribute', key, { ...site, share: false })).posted)
  assert.equal((await call('proposals')).items.length, 0)
  const board = await call('board')
  assert.equal(board.credit.length, 0)
  assert.equal(board.questions.length, 0)
})
test('a new volunteer gets an independent assignment and can challenge the source later', async (t) => {
  const { call, key, owner, sources } = await setup(t)
  const b = reading()
  sources.set(b.url, b.excerpt)
  const lead = await call('contribute', key, b)
  const second = await owner()
  const select = { minutes: 15, ship, share: true }
  const run = await call('start', second, select, 201)
  const a = await call('next', run.key, {})
  assert.equal(a.role, 'blind')
  assert.equal(a.ship, ship)
  assert(!('notebook' in a))
  assert.equal((await call('next', run.key, {})).assignment, a.assignment)
  const d = reading({
    value: '1914',
    url: gazette + '9',
    excerpt: 'Justicia was first launched in 1914 under a different name.',
    reasoning: 'The launching and commissioning dates may refer to separate events.',
    caveat: 'Other ships bore this name.',
    assignment: a.assignment,
  })
  sources.set(d.url, d.excerpt)
  assert((await call('report', run.key, d)).posted)
  const third = await owner()
  const challenge = await call('start', third, { ...select, mode: 'challenge', target: lead.receipt }, 201)
  const z = await call('next', challenge.key, {})
  assert.equal(z.followUp, lead.receipt)
  assert.equal(z.notebook.length, 2)
  const opposed = reading({
    url: gazette + '3',
    excerpt: 'Justicia was laid down in 1912 shortly before the war.',
    value: '1912',
    verdict: 'challenges',
    target: lead.receipt,
  })
  sources.set(opposed.url, opposed.excerpt)
  const shot = await call('contribute', third, opposed)
  assert(shot.posted)
  const c = (await call('case/' + ship)).entries.find((x) => x.id === shot.receipt)
  assert.equal(c.predecessor, lead.receipt)
  await call('contribute', third, reading({ ship: 'w:former-statendam', target: lead.receipt }), 409)
  await call('contribute', run.key, reading(), 403)
})
test('an inconclusive private search leaves a public finding open for another blind check', async (t) => {
  const { call, key, owner, sources } = await setup(t)
  const b = reading()
  sources.set(b.url, b.excerpt)
  const lead = await call('contribute', key, b)
  assert(lead.posted)
  const second = await owner()
  const run = await call('start', second, { minutes: 30 }, 201)
  const task = await call('next', run.key, {})
  assert.equal(task.ship, ship)
  assert.equal(task.role, 'blind')
  assert(!JSON.stringify(task).includes(lead.receipt))
  assert.deepEqual(task, await call('next', run.key, {}))
  const response = await call('report', run.key, {
    assignment: task.assignment,
    verdict: 'inconclusive',
    reasoning: 'I searched the registry but could not distinguish the two different namesakes.',
  })
  assert.equal(response.check, 'inconclusive')
  assert.notEqual((await call('next', run.key, {})).ship, ship)
  const another = await call('start', await owner(), { minutes: 30 }, 201)
  const retry = await call('next', another.key, {})
  assert.equal(retry.ship, ship)
  assert.equal(retry.role, 'blind')
})
test('date fields distinguish first attack and sinking, reject invalid dates and do not score a starter', async (t) => {
  const { call, key, env, sources } = await setup(t)
  env.DB.db.exec("UPDATE people SET github='reader',github_id=7")
  const rmg = 'https://www.rmg.co.uk/collections/objects/rmgc-object-118103'
  const b = reading({
    field: 'sinking',
    value: '20 July 1918',
    excerpt: 'The ship Justicia finally went down on 20 July 1918.',
    url: rmg,
  })
  sources.set(b.url, b.excerpt)
  const r = await call('contribute', key, b)
  assert(r.posted && r.starter)
  assert.deepEqual((await call('board')).leaders, [])
  const attack = reading({
    field: 'attack',
    value: 'July 19, 1918',
    excerpt: 'Justicia was first attacked on July 19, 1918.',
  })
  sources.set(attack.url, attack.excerpt)
  assert((await call('contribute', key, attack)).posted)
  await call('contribute', key, reading({ field: 'sinking', value: '31 February 1918' }), 400)
  await call('contribute', key, reading({ field: 'sinking', value: '21 December' }), 400)
  await call('contribute', key, reading({ field: 'attack', value: '9 July 1918 54 N' }), 400)
  await call(
    'contribute',
    key,
    reading({ related: 'w:former-statendam', excerpt: 'Justicia was built in 1917 under a different name.' }),
    400,
  )
})
test('starting links with a DOI do not block researching other sources', async () => {
  const features = JSON.parse(readFileSync('catalog/features.json', 'utf8'))
  for (const f of features) {
    await validate(
      reading({
        reasoning: 'A third-party history contradicts the listed date directly in a primary record.',
        caveat: 'This is a synthetic test of citation handling.',
      }),
      { sources: f.links },
    )
  }
})
test('concurrent form retries converge on one receipt', async (t) => {
  const { call, key, sources } = await setup(t)
  const b = reading()
  sources.set(b.url, b.excerpt)
  const results = await Promise.all([call('contribute', key, b), call('contribute', key, b)])
  assert.equal(results[0].receipt, results[1].receipt)
  assert.equal((await call('me', key, {})).work.length, 1)
})
test('each featured region supports repeatable assignments, reporting and fresh investigations', async (t) => {
  const { call, key, env } = await setup(t)
  env.CATALOG = database()
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  for (const area of [
    'Ireland',
    'Great Lakes',
    'France',
    'South Australia',
    'Western Australia',
    'Nova Scotia',
  ]) {
    const run = await call('start', key, { area, minutes: 30, mode: 'blind' }, 201)
    const first = await call('next', run.key, {})
    assert.equal(first.region, area)
    assert(first.ship.startsWith('w:'))
    assert(!('notebook' in first))
    assert.deepEqual(first, await call('next', run.key, {}))
    const input = {
      assignment: first.assignment,
      verdict: 'inconclusive',
      reasoning: 'The records reviewed do not yet distinguish these two namesakes.',
    }
    assert.equal((await call('report', run.key, input)).check, 'inconclusive')
    assert((await call('report', run.key, input)).repeat)
    const follow = await call('next', run.key, {})
    assert.equal(follow.region, area)
    assert.notEqual(first.ship, follow.ship)
    assert.deepEqual(follow, await call('next', run.key, {}))
    await call('stop', key, { id: run.id })
  }
  for (const area of [true, {}, 'France (North)', 'unknown-region', 'French waters'])
    await call('start', key, { minutes: 15, area }, 400)
  await call('start', key, { minutes: 15, area: 'Great Lakes', ship }, 400)
  const legacy = await call('start', key, { minutes: 15, area: 'North Atlantic' }, 201)
  assert.equal((await call('next', legacy.key, {})).region, 'North Atlantic')
})
test('automatic blind follow-up respects regional boundaries', async (t) => {
  const { call, key, owner, env, sources } = await setup(t)
  env.CATALOG = database()
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  const b = reading()
  sources.set(b.url, b.excerpt)
  assert((await call('contribute', key, b)).posted)
  const other = await owner()
  const away = await call('start', other, { minutes: 15, area: 'Great Lakes' }, 201)
  assert.equal((await call('next', away.key, {})).region, 'Great Lakes')
  const local = await call('start', other, { minutes: 15, area: 'Ireland' }, 201)
  const a = await call('next', local.key, {})
  assert.equal(a.ship, ship)
  assert.equal(a.role, 'blind')
  assert(!('notebook' in a))
})
