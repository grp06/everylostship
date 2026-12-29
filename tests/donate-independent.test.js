import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { publisherSeries } from '../worker/peer.js'
import worker from '../worker/index.js'
import { fixture, request } from './staging-fixture.js'

const slug = 'edmund-fitzgerald-1975'
const target = 'verify/' + slug + '/sinking'
const next = 'verify/next'
const calendar = 'https://www.history.com/this-day-in-history/november-10/shipwreck'
const ticket = 'a'.repeat(32)

function setup(t) {
  const env = fixture()
  env.PACKED = false
  env.localInstructions = path => readFileSync('public' + path, 'utf8')
  const db = env.DB.db
  const catalog = env.CATALOG.db
  catalog.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  t.after(() => {
    db.close()
    catalog.close()
  })
  const get = path => worker.fetch(request(path), env)
  const preview = id => get('/api/donate/preview?target=' + id)
  const post = (action, body, headers) => worker.fetch(request('/api/donate/' + action, headers, body), env)
  const start = (target, extra) => post('start', { target, ...extra })
  let seq = 0
  function add(source = calendar, day = '1975-11-10', predicate = 'sinking', ship = slug) {
    const id = 'fixture-' + ++seq
    db.prepare('INSERT INTO people(id,secret,alias,created) VALUES(?,?,?,1)').run(id, id, id)
    db.prepare(`INSERT INTO donation_runs(id,proof,task,started,expires,submitted,outcome,owner,keep_report,url,summary,locator)
      VALUES(?,?,?,1,2,2,'lead',?,1,'https://private.invalid','private-notes','private-locator')`)
      .run(id, id, '{"id":"ship/private"}', id)
    db.prepare(`INSERT INTO donation_publications VALUES(?,?,?,?,?,?,?,'[]',?,NULL)`)
      .run(id, ship, predicate, day, source, publisherSeries(new URL(source).hostname) || 'internal-family', 'internal-fingerprint', Date.now())
    return id
  }
  return { env, db, catalog, get, preview, post, start, add }
}

function blind(task) {
  assert.doesNotMatch(JSON.stringify(task),
    /profile|source":|context|discovery|https?:|fixture-|private-|internal-|1975-\d|november|Great Lakes|els_d_|290 feet|283\.3|nine|eight |Koverhar|Turku/i)
}

test('empty ledger supplies three blind editorial checks, then waits for a lease to clear', async t => {
  const { db, get, start, preview } = setup(t)
  db.exec('PRAGMA query_only=ON')
  const page = await (await get('/verify')).text()
  assert.match(page, /href="\/donate\?target=verify\/next">Give me a check/)
  assert.match(page, /href="\/open"/)
  const sample = await (await preview(next)).json()
  assert.equal(sample.target, next)
  blind(sample)
  assert.match(sample.task.id, /^ship\//)
  const guide = await (await get('/research/verify/next?t=' + ticket)).text()
  assert.deepEqual(JSON.parse(guide.match(/^    (\{.*\})$/m)[1]), { target: next, ticket })
  assert.doesNotMatch(guide, /confirm task.id matches|Open task.source|share":true/)
  assert.match(guide, /Work blind/)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
  db.exec('PRAGMA query_only=OFF')
  const grants = await Promise.all(Array.from({ length: 4 }, () => start(next)))
  assert.deepEqual(grants.map(r => r.status).sort(), [201, 201, 201, 429])
  const tasks = await Promise.all(grants.filter(r => r.ok).map(async r => (await r.json()).task))
  tasks.forEach(blind)
  assert.deepEqual(tasks.map(task => task.id.split('/')[2]).sort(), ['length', 'log', 'voyage'])
  assert.equal((await preview(next)).status, 404)
  db.prepare('UPDATE donation_runs SET expires=0 WHERE task=?').run(JSON.stringify(tasks[0]))
  assert.deepEqual((await (await start(next)).json()).task, tasks[0])
})

test('blind date preview, handoff, frozen task, private filing and anonymous receipt', async t => {
  const { db, get, preview, post, start, add } = setup(t)
  add()
  db.exec('PRAGMA query_only=ON')
  const queue = await (await get('/api/verify?source=guest')).json()
  assert.equal(queue.items[0].action.href, '/donate?target=' + target)
  assert.equal(queue.items[0].preview.href, '/api/donate/preview?target=' + target)
  const sample = await (await preview(next)).json()
  blind(sample)
  assert.deepEqual(sample.task, (await (await preview(target)).json()).task)
  const guide = await (await get('/research/' + target + '?t=' + ticket)).text()
  assert.deepEqual(JSON.parse(guide.match(/^    (\{.*\})$/m)[1]), { target, ticket })
  assert.match(guide, /confirm task.id matches/)
  assert.doesNotMatch(guide, /november|1975-11|www.history.com|Open task.source/i)
  db.exec('PRAGMA query_only=OFF')
  const grant = await start(target, { ticket })
  assert.equal(grant.status, 201)
  const { key, task } = await grant.json()
  assert.deepEqual(task, sample.task)
  assert.deepEqual(task, {
    id: target, slug, name: 'Edmund Fitzgerald', year: 1975, kind: 'Lake freighter',
    predicate: 'sinking', excludePublishers: ['www.history.com'], question: task.question, method: task.method,
  })
  assert.match(task.method, /independent original/)
  assert.deepEqual(JSON.parse(db.prepare('SELECT task FROM donation_runs WHERE submitted IS NULL').get().task), task)
  const headers = { authorization: 'Bearer ' + key }
  const report = { outcome: 'lead', summary: 'Private notes from an independent source.',
    url: 'https://www.nps.gov/articles/edmund-fitzgerald.htm', locator: 'Second paragraph' }
  assert.equal((await post('file', { ...report, share: true }, headers)).status, 400)
  const filed = await post('file', report, headers)
  assert.equal(filed.status, 201)
  const { receipt } = await filed.json()
  const page = await get(new URL(receipt).pathname)
  assert.equal(page.status, 200)
  assert.doesNotMatch(await page.text(), /Private notes|1975-11|history.com|nps.gov|private-locator/)
  assert.equal((await post('file', report, headers)).status, 200)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_publications').get().n, 1)
  assert.equal((await start(target, { ticket })).status, 409)
  assert.equal((await start(target)).status, 201)
})

test('automatic starts prioritize disputes, then single events, across simultaneous targeted requests', async t => {
  const { add, start, preview, db } = setup(t)
  add()
  add('https://oceanservice.noaa.gov/', '1975-11-11')
  add('https://www.nps.gov/', '1975-11-09', 'fire')
  const fire = 'verify/' + slug + '/fire'
  const { task } = await (await preview(next)).json()
  blind(task)
  assert.equal(task.id, target)
  assert.deepEqual(task.excludePublishers, ['noaa.gov', 'www.history.com'])
  const grants = await Promise.all([start(next), start(target), start(next)])
  const jobs = await Promise.all(grants.filter(r => r.ok).map(async r => (await r.json()).task))
  assert.equal(jobs.filter(job => job.id === target).length, 1)
  assert.deepEqual(jobs.find(job => job.id === fire).excludePublishers, ['www.nps.gov'])
  assert.equal((await start(target)).status, 429)
  assert.match((await (await start(next)).json()).task.id, /^ship\//)
  db.exec("UPDATE donation_runs SET expires=1 WHERE submitted IS NULL")
  const pair = await Promise.all([start(next, { ticket }), start(next, { ticket })])
  assert.deepEqual(pair.map(r => r.status).sort(), [201, 409])
  assert.equal((await pair.find(r => r.ok).json()).task.id, target)
  db.exec("UPDATE donation_runs SET expires=1 WHERE submitted IS NULL")
  assert.equal((await start(next, { ticket })).status, 409)
})

test('active leases do not crowd an available date out of the bounded sample', async t => {
  const { add, catalog, start } = setup(t)
  const ids = new Set()
  for (let n = 1; n <= 13; n++) {
    const ship = 'fixture-ship-' + n
    catalog.prepare("INSERT INTO wrecks VALUES(?,?,1975,'Ocean','Steamer',?,'{}')").run(ship, 'Ship ' + n, ship)
    add(calendar, '1975-11-10', 'sinking', ship)
    ids.add('verify/' + ship + '/sinking')
  }
  for (let n = 0; n < 13; n++) {
    const { task } = await (await start(next)).json()
    assert.ok(ids.delete(task.id))
  }
  assert.equal(ids.size, 0)
})

test('ineligible, stale and ambiguous targets never silently switch subjects', async t => {
  const { db, catalog, add, preview, start, get } = setup(t)
  const first = add()
  const second = add('https://www.nps.gov/')
  for (const id of [target, 'verify/' + slug + '/fire', 'verify/next/extra', target + '/extra', 'verify/a/b', 'verify/' + slug]) {
    assert.equal((await start(id)).status, 404)
    assert.equal((await preview(id)).status, 404)
  }
  assert.equal((await get('/research/' + target)).status, 404)
  db.prepare('UPDATE donation_publications SET withdrawn=1 WHERE receipt=?').run(second)
  assert.equal((await preview(target)).status, 200)
  assert.equal((await start(target, { share: true })).status, 400)
  assert.equal((await start(next, { ticket: 'bad' })).status, 400)
  assert.equal((await get('/research/' + target + '?t=' + ticket + '&t=' + ticket)).status, 400)
  db.prepare("UPDATE donation_runs SET reviewed='dismiss' WHERE id=?").run(first)
  assert.equal((await preview(target)).status, 404)
  db.prepare('UPDATE donation_runs SET reviewed=NULL,keep_report=0 WHERE id=?').run(first)
  add('https://private.invalid/')
  assert.equal((await start(target)).status, 404)
  db.exec("DELETE FROM donation_publications WHERE source='https://private.invalid/'; UPDATE donation_runs SET keep_report=1")
  catalog.prepare('UPDATE wrecks SET year=1976 WHERE slug=?').run(slug)
  assert.equal((await start(target)).status, 404)
  catalog.prepare('DELETE FROM wrecks WHERE slug=?').run(slug)
  assert.equal((await start(target)).status, 404)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs WHERE submitted IS NULL').get().n, 0)
})

test('a withdrawal after selection is rechecked inside the lease write', async t => {
  const { env, db, add, start } = setup(t)
  add()
  const prepare = env.DB.prepare
  env.DB.prepare = sql => {
    if (sql.startsWith('INSERT INTO donation_runs')) db.exec('UPDATE donation_publications SET withdrawn=1')
    return prepare(sql)
  }
  assert.equal((await start(target)).status, 429)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs WHERE submitted IS NULL').get().n, 0)
})

test('both global caps include unrelated grants and cannot be bypassed with a target', async t => {
  const { db, start, add } = setup(t)
  add()
  const insert = db.prepare('INSERT INTO donation_runs(id,proof,task,started,expires) VALUES(?,?,?, ?,0)')
  for (let i = 0; i < 500; i++) insert.run('id' + i, 'proof' + i, 'legacy', Date.now() - 120000)
  assert.equal((await start(next)).status, 429)
  db.exec("DELETE FROM donation_runs WHERE id='id499'")
  db.prepare("UPDATE donation_runs SET started=? WHERE rowid IN (SELECT rowid FROM donation_runs WHERE task='legacy' LIMIT 30)").run(Date.now())
  assert.equal((await start(target)).status, 429)
  db.exec("DELETE FROM donation_runs WHERE id='id0'")
  assert.equal((await start(target)).status, 201)
})

// Exercise the actual landing and progress modules with no network or browser storage.
test('the landing prompt keeps the requested selector and hides preview links', async t => {
  const { db, get, add } = setup(t)
  const element = () => ({ hidden: true, append() {}, replaceChildren() {}, setAttribute() {} })
  const fields = new Map()
  const byId = id => {
    if (!fields.has(id)) fields.set(id, element())
    return fields.get(id)
  }
  globalThis.window = { doNotTrack: '1', addEventListener() {} }
  globalThis.document = { getElementById: byId, createElement: element }
  t.after(() => {
    delete globalThis.location
    delete globalThis.document
    delete globalThis.window
  })
  t.mock.method(globalThis, 'fetch', path => get(path))
  async function open(id, pass) {
    fields.clear()
    globalThis.location = new URL('https://example.org/donate?target=' + id)
    const ready = Promise.withResolvers()
    Object.defineProperty(byId('loading'), 'hidden', { set(value) { if (value) ready.resolve() } })
    await import('../public/donate/landing.js?preview=' + pass)
    await ready.promise
    assert.equal(byId('ready').hidden, false)
    for (const field of ['profile', 'add-clue', 'extended']) assert.equal(byId(field).hidden, true)
    const prompt = byId('prompt').textContent
    assert.equal(new URL(prompt.split('\n').at(-1)).pathname, '/research/' + id)
    return prompt
  }
  assert.doesNotMatch(await open(next, 1), /Heathfield|Malmi|Thistlemor/)
  add()
  assert.doesNotMatch(await open(next, 2), /Fitzgerald|history.com/)
  assert.match(byId('context').textContent, /www.history.com/)
  assert.match(await open(target, 3), /Edmund Fitzgerald/)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs WHERE submitted IS NULL').get().n, 0)
})
