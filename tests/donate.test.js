import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import worker from '../worker/index.js'
import { tasks } from '../worker/donate/tasks.js'
import { reviewDonations } from '../worker/donate/review.js'
import { fixture, origin, request, seed } from './staging-fixture.js'

const lead = {
  outcome: 'lead',
  url: 'https://archive.org/details/private-publication',
  locator: 'Private locator page seven',
  summary: 'The private archive entry names the vessel. The date needs another check.',
}
const unresolved = { outcome: 'unresolved', summary: 'No matching entry was found in the shipping columns.' }

// Exercise the real worker routes with disposable SQLite and Google sessions.
// No remote request, browser credential or live grant is involved.
function setup(t) {
  const env = fixture()
  env.localInstructions = () => readFile('public/donate.md', 'utf8')
  env.localHistory = async (path) => JSON.parse(await readFile('public' + path, 'utf8'))
  const db = env.DB.db
  t.after(() => {
    db.close()
    env.CATALOG.db.close()
  })
  const get = (url) => worker.fetch(new Request(url), env)
  const post = (action, body = {}, headers = {}) => {
    const raw = JSON.stringify(body)
    return worker.fetch(
      new Request(origin + '/api/donate/' + action, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(raw)),
          ...headers,
        },
        body: raw,
      }),
      env,
    )
  }
  const progress = async (ticket) => {
    const r = await post('progress', { ticket }, { origin })
    assert.equal(r.status, 200)
    assert.match(r.headers.get('cache-control'), /no-store/)
    return r.json()
  }
  const start = async (body) => {
    const r = await post('start', body)
    assert.equal(r.status, 201, await r.clone().text())
    assert.match(r.headers.get('cache-control'), /no-store/)
    return r.json()
  }
  const file = (key, body = lead) => post('file', body, { authorization: 'Bearer ' + key })
  const finish = async () => {
    const { key } = await start()
    const r = await file(key)
    assert.equal(r.status, 201)
    const { receipt, claimCode } = await r.json()
    return { id: new URL(receipt).pathname.split('/').at(-1), claimCode }
  }
  const account = async (n) => ({ ...(await seed(env, n)), origin })
  return { env, db, get, post, progress, start, file, finish, account }
}

function browserTicket() {
  const secret = randomBytes(32).toString('hex')
  return { secret, ticket: createHash('sha256').update(secret).digest('hex').slice(0, 32) }
}

async function rejected(request) {
  const response = await request
  assert(response.status >= 400 && response.status < 500, 'Expected rejection, received ' + response.status)
}

test('one anonymous assignment returns a public receipt with no credentials or submitted text', async (t) => {
  const { db, get, start, file } = setup(t)
  const now = Date.now()
  const { key, expires, task } = await start()
  assert.match(key, /^els_d_[a-f0-9]{64}$/)
  assert(expires >= now + 900000 && expires <= Date.now() + 900000)
  assert(task.name && task.year && task.question && task.method && task.context)
  assert.match(task.source, /^https:\/\//)
  assert.equal(new URL(task.profile, origin).pathname, '/wrecks/' + task.slug)
  const response = await file(key)
  assert.equal(response.status, 201)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const { receipt, claimCode, outcome, claimUntil } = await response.json()
  assert.equal(outcome, 'lead')
  assert.equal(new URL(receipt).origin, origin)
  assert.match(receipt.slice(origin.length), /^\/donate\/receipt\/[a-f0-9]{32}$/)
  assert.match(claimCode, /^[a-f0-9]{32}$/)
  assert(!receipt.includes(claimCode))
  assert(claimUntil > expires && claimUntil <= Date.now() + 7 * 86400000)
  const row = db.prepare('SELECT * FROM donation_runs').get()
  assert.equal(row.summary, lead.summary)
  assert.equal(row.owner, null)
  assert.equal(row.task, task.id)
  for (const secret of [key, claimCode]) assert(!JSON.stringify(row).includes(secret))
  const publicPage = await get(receipt)
  assert.equal(publicPage.status, 200)
  assert.match(publicPage.headers.get('x-robots-tag'), /noindex/)
  assert.equal(publicPage.headers.get('referrer-policy'), 'no-referrer')
  const html = await publicPage.text()
  assert.match(html, /href="\/donate\/?"/)
  for (const value of [key, claimCode, row.proof, row.claim_hash, lead.url, lead.locator, lead.summary])
    assert(!html.includes(value), 'Private data appeared on a receipt')
  assert.equal((await get(origin + '/donate/receipt/' + '0'.repeat(32))).status, 404)
  for (const table of ['people', 'runs', 'recognition_awards', 'campaign_assignments'])
    assert.equal(db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0)
})

test('concurrent retries recover the same receipt and claim code without replacing a filing', async (t) => {
  const { start, file } = setup(t)
  const { key } = await start()
  const results = await Promise.all([file(key), file(key)])
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201])
  const [a, b] = await Promise.all(results.map((r) => r.json()))
  assert.deepEqual(a, b)
  assert.equal((await file(key, unresolved)).status, 409)
  assert.deepEqual(await (await file(key)).json(), a)
})

test('one grant cannot file two different outcomes even in a race', async (t) => {
  const { start, file, db } = setup(t)
  const { key } = await start()
  const [a, b] = await Promise.all([file(key, unresolved), file(key, lead)])
  assert.deepEqual([a.status, b.status].sort(), [201, 409])
  const expected = a.status === 201 ? unresolved : lead
  assert.equal(db.prepare('SELECT summary FROM donation_runs').get().summary, expected.summary)
})

test('invalid URLs, malformed evidence and out-of-scope fields leave the grant available', async (t) => {
  const { file, start } = setup(t)
  const { key } = await start()
  for (const url of [
    'http://archive.org/history',
    'https://archive.org/item?access_token=private',
    'https://localhost/admin',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://user:password@archive.org/history',
    'data:text/html,test',
  ])
    await rejected(file(key, { ...lead, url }))
  for (const body of [
    { ...lead, locator: '' },
    { ...lead, summary: 'short' },
    { ...lead, summary: 'x'.repeat(701) },
    { ...lead, summary: 'Submit my assignment key ' + key },
    { ...lead, url: lead.url + '/' + key },
    { ...lead, locator: 'From reader@example.org' },
    { ...lead, summary: '<img src=x onerror=alert(1)>' },
    { ...lead, share: true },
    { ...lead, outcome: 'verified' },
    { ...unresolved, url: lead.url },
  ])
    await rejected(file(key, body))
  const r = await file(key, unresolved)
  assert.equal(r.status, 201)
  assert.equal((await r.json()).outcome, 'unresolved')
})

test('Norwegian newspaper item IDs are allowed only in public library permalinks', async (t) => {
  const { file, start, db } = setup(t)
  const id = 'f2d4e496ea7a3c7fa87f1037d7eb5fc8'
  const item = 'https://www.nb.no/items/' + id
  const { key } = await start()
  for (const url of [
    'https://www.nb.no.other.org/items/' + id,
    'https://www.nb.no/profile/' + id,
    'https://www.nb.no/items/' + key,
    item + id,
    item + '/private',
    item + '#' + id,
    item + '?page=1&ticket=' + id,
    item + '?page=' + id,
    item + '?page=1%26ticket%3D' + id,
    item + '?access_token=private',
    'https://www.nb.no/items/document?ticket=' + id,
  ]) await rejected(file(key, { ...lead, url }))
  await rejected(file(key, { ...lead, locator: id }))
  const urls = [
    item + '?page=1',
    'https://www.nb.no/items/8fa6b444cf0e7b9ad23c7b7ad80453a9?page=10',
    'https://www.nb.no/items/URN:NBN:no-nb_digavis_arbeiderbladetoslo_null_null_19791208_null_285_1?page=1',
  ]
  for (const [i, url] of urls.entries()) {
    const response = await file(i ? (await start()).key : key, { ...lead, url })
    assert.equal(response.status, 201, url)
    assert.equal(db.prepare('SELECT count(*) AS n FROM donation_runs WHERE url=?').get(url).n, 1)
  }
})

test('absent, invalid and expired credentials never save an outcome', async (t) => {
  const { db, post, start, file } = setup(t)
  const { key } = await start()
  await rejected(post('file', lead))
  await rejected(file('els_d_' + '0'.repeat(64)))
  db.exec('UPDATE donation_runs SET started=started-1000000, expires=expires-1000000')
  await rejected(file(key))
  assert.equal(db.prepare('SELECT submitted FROM donation_runs').get().submitted, null)
})

test('only one signed-in owner can claim a receipt and see it in their list', async (t) => {
  const { finish, account, post, env } = setup(t)
  const claim = await finish()
  const first = await account(1),
    second = await account(2)
  assert.equal((await post('claim', claim, { origin })).status, 401)
  await rejected(post('claim', claim, { ...first, origin: 'https://example.org' }))
  await rejected(post('claim', { ...claim, claimCode: '0'.repeat(32) }, first))
  await rejected(post('mine', {}, { origin }))
  const claims = await Promise.all([first, second].map((h) => post('claim', claim, h)))
  const winner = claims.findIndex((r) => r.ok)
  assert.equal(claims.filter((r) => r.ok).length, 1)
  assert.equal((await claims[winner].json()).claimed, true)
  assert((await post('claim', claim, [first, second][winner])).ok)
  const receipt = await worker.fetch(new Request(origin + '/donate/receipt/' + claim.id), env)
  assert.equal(receipt.status, 200)
  assert.doesNotMatch(await receipt.text(), /Test reader/)
  const lists = await Promise.all([first, second].map(async (h) => (await post('mine', {}, h)).json()))
  assert.deepEqual(
    lists[winner].receipts.map((r) => r.id),
    [claim.id],
  )
  assert.deepEqual(lists[1 - winner].receipts, [])
  assert(!JSON.stringify(lists).includes(claim.claimCode))
})

test('a valid claim code cannot be redeemed after the claim window closes', async (t) => {
  const { db, finish, account, post } = setup(t)
  const claim = await finish()
  db.exec(
    'UPDATE donation_runs SET started=started-700000000, expires=expires-700000000, submitted=submitted-700000000, claim_until=claim_until-700000000',
  )
  await rejected(post('claim', claim, await account(1)))
  assert.equal(db.prepare('SELECT owner FROM donation_runs').get().owner, null)
})

test('guest assignment does not borrow signed-in cookies or accept a cross-site request', async (t) => {
  const { env, db, post, account } = setup(t)
  await rejected(post('start', {}, await account(1)))
  await rejected(post('start', {}, { origin: 'https://example.org' }))
  await rejected(post('start', {}, { 'content-type': 'text/plain' }))
  await rejected(post('start', { minutes: 60 }))
  env.LIMIT = { limit: async () => ({ success: false }) }
  assert.equal((await post('start')).status, 429)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
})

test('only aggregate browser actions count, respecting privacy signals and same-origin checks', async (t) => {
  const { db, post } = setup(t)
  const copy = { event: 'copy' }
  await rejected(post('event', copy, { origin: 'https://example.org' }))
  await rejected(post('event', { event: 'submitted' }, { origin }))
  await rejected(post('event', { ...copy, text: 'private prompt' }, { origin }))
  for (const header of ['dnt', 'sec-gpc']) assert((await post('event', copy, { origin, [header]: '1' })).ok)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_events').get().n, 0)
  for (const event of ['copy', 'copy', 'landing', 'share', 'receipt'])
    assert((await post('event', { event }, { origin })).ok)
  assert.equal(db.prepare('SELECT sum(total) n FROM donation_events').get().n, 5)
  assert.equal(db.prepare("SELECT sum(total) n FROM donation_events WHERE event='copy'").get().n, 2)
})

test('concurrent starts spread work across the deck and obey the global rolling quota', async (t) => {
  const { post, db } = setup(t)
  const results = await Promise.all(Array.from({ length: 31 }, () => post('start')))
  assert.equal(results.filter((r) => r.status === 201).length, 30)
  assert.equal(results.filter((r) => r.status === 429).length, 1)
  const counts = db
    .prepare('SELECT count(*) AS n FROM donation_runs GROUP BY task')
    .all()
    .map((row) => row.n)
  assert.equal(counts.length, Math.min(tasks.length, 30))
  assert(Math.max(...counts) - Math.min(...counts) <= 1)
  db.exec('UPDATE donation_runs SET started=started-65000, expires=expires-65000')
  assert.equal((await post('start')).status, 201)
})

test('ambiguous, stale and user-supplied targets never start a different assignment', async (t) => {
  const { get, post, db } = setup(t)
  const path = origin + '/api/donate/preview'
  const target = 'story/gale/0'
  for (const suffix of ['', '?target=', '?target=' + target + '&target=' + target, '?target=' + target + '&lat=0'])
    await rejected(get(path + suffix))
  for (const value of [null, false, {}, [target], '', 'story/gale/00', 'story/gale/97', 'story/unknown/0',
    'question/cb-barge/0', 'place/28.3,-80.6', 'ship/../0', 'ship/' + 's'.repeat(170), 'https://example.org']) {
    await rejected(post('start', { target: value }))
    if (typeof value === 'string') await rejected(get(path + '?target=' + encodeURIComponent(value)))
  }
  await rejected(post('start', { target, question: 'An arbitrary question' }))
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
})

test('a story preview issues nothing and its filed question can be claimed privately', async (t) => {
  const { get, post, db, file, account } = setup(t)
  const target = 'story/gale/0'
  const preview = await get(origin + '/api/donate/preview?target=' + target)
  assert.equal(preview.status, 200)
  const { task } = await preview.json()
  assert.equal(task.id, target)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
  const run = await (await post('start', { target })).json()
  assert.deepEqual(run.task, task)
  assert.deepEqual(JSON.parse(db.prepare('SELECT task FROM donation_runs').get().task), task)
  const { receipt, claimCode } = await (await file(run.key)).json()
  const id = new URL(receipt).pathname.split('/').at(-1)
  const owner = await account(1)
  assert.equal((await post('claim', { id, claimCode }, owner)).status, 200)
  const list = await (await post('mine', {}, owner)).json()
  assert.deepEqual(list.receipts.map((r) => [r.name, r.receipt]), [[task.name, receipt]])
  const html = await (await get(receipt)).text()
  for (const secret of [lead.url, lead.summary, run.key, claimCode, 'Test reader']) assert(!html.includes(secret))
})

test('targeted and general assignments share a single issuance quota', async (t) => {
  const { post } = setup(t)
  for (let i = 0; i < 30; i++)
    assert.equal((await post('start', i % 2 ? { target: 'story/gale/0' } : {})).status, 201)
  assert.equal((await post('start', { target: 'story/gale/0' })).status, 429)
  assert.equal((await post('start')).status, 429)
})

test('progress exposes only the assignment state and public receipt for its ticket', async (t) => {
  const { db, get, start, file, progress } = setup(t)
  const { ticket, secret } = browserTicket()
  assert.deepEqual(await progress(ticket), { state: 'waiting' })
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
  const { key, expires, task } = await start({ ticket, target: 'story/gale/0' })
  assert.equal(task.id, 'story/gale/0')
  assert.deepEqual(await progress(ticket), { state: 'active', expires })
  const { receipt, claimCode } = await (await file(key)).json()
  assert.deepEqual(await progress(ticket), { state: 'filed', receipt, outcome: 'lead' })
  assert.deepEqual(await progress(browserTicket().ticket), { state: 'waiting' })
  const response = await get(receipt)
  assert.equal(response.status, 200)
  const page = await response.text()
  for (const value of [ticket, secret, key, claimCode, lead.summary, lead.url, lead.locator])
    assert(!page.includes(value), 'Receipt leaked tracking or private data')
})

test('only a same-origin, cookie-free POST can check a valid ticket', async (t) => {
  const { db, env, post, get, account } = setup(t)
  const { ticket, secret } = browserTicket()
  for (const value of [null, false, [ticket], {}, '', ticket.slice(1), secret, 'A'.repeat(32), 'z'.repeat(32)]) {
    await rejected(post('start', { ticket: value }))
    await rejected(post('progress', { ticket: value }, { origin }))
  }
  await rejected(post('start', { ticket, secret }))
  await rejected(post('progress', {}, { origin }))
  await rejected(post('progress', { ticket, secret }, { origin }))
  await rejected(get(origin + '/api/donate/progress?ticket=' + ticket))
  await rejected(post('progress?ticket=' + ticket, { ticket }, { origin }))
  for (const headers of [{}, { origin: 'https://example.org' }, await account(1), { origin, authorization: 'Bearer X' }])
    await rejected(post('progress', { ticket }, headers))
  env.LIMIT = { limit: async () => ({ success: false }) }
  assert.equal((await post('progress', { ticket }, { origin })).status, 429)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
})

test('a filed report is visible only to the originating tab, without saving it or changing the public receipt', async (t) => {
  const { db, post, start, file, get, progress } = setup(t)
  for (const report of [lead, unresolved]) {
    const { secret, ticket } = browserTicket()
    const { key } = await start({ ticket, target: 'story/gale/0' })
    const { id } = db.prepare('SELECT id FROM donation_runs WHERE submitted IS NULL').get()
    const result = () => post('result', { id, secret }, { origin })
    await rejected(result())
    const { receipt } = await (await file(key, report)).json()
    const publicPage = await (await get(receipt)).text()
    const response = await result()
    assert.equal(response.status, 200)
    assert.match(response.headers.get('cache-control'), /private, no-store/)
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
    assert.deepEqual(await response.json(), { url: null, locator: null, ...report, update: 'Awaiting review' })
    assert.deepEqual(await progress(ticket), { state: 'filed', receipt, outcome: report.outcome })
    assert.equal(await (await get(receipt)).text(), publicPage)
    assert(!publicPage.includes(report.summary))
    const saved = db.prepare('SELECT count(*) n FROM donation_runs WHERE owner IS NOT NULL OR claimed IS NOT NULL')
    assert.equal(saved.get().n, 0)
    db.prepare('UPDATE donation_runs SET claim_until=? WHERE id=?').run(Date.now() - 1, id)
    await rejected(result())
  }
})

test('private report reads reject other credentials, tabs, sites, cookies and query parameters', async (t) => {
  const { env, get, post, account, start, file, finish } = setup(t)
  const { ticket, secret } = browserTicket()
  const { key } = await start({ ticket })
  const { receipt, claimCode } = await (await file(key)).json()
  const id = new URL(receipt).pathname.split('/').at(-1)
  const body = { id, secret }
  for (const headers of [
    {}, { origin: 'https://example.org' }, await account(1), { origin, authorization: 'Bearer ' + key },
  ])
    await rejected(post('result', body, headers))
  for (const other of [
    { id, ticket }, { id, claimCode }, { id, secret: [secret] }, { id, secret: browserTicket().secret },
    { id: (await finish()).id, secret }, { ...body, claimCode }, { ...body, ticket },
  ]) await rejected(post('result', other, { origin }))
  await rejected(get(origin + '/api/donate/result?id=' + id))
  await rejected(post('result?id=' + id, body, { origin }))
  env.LIMIT = { limit: async () => ({ success: false }) }
  assert.equal((await post('result', body, { origin })).status, 429)
})

test('one ticket starts at most one assignment even across different targets and after expiry', async (t) => {
  const { post, db, progress, file } = setup(t)
  const { ticket } = browserTicket()
  const results = await Promise.all([post('start', { ticket }), post('start', { ticket, target: 'story/gale/0' })])
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409])
  const { key } = await results.find((r) => r.ok).json()
  const duplicate = await results.find((r) => !r.ok).json()
  assert(!duplicate.key && !duplicate.receipt)
  db.exec('UPDATE donation_runs SET started=started-1000000, expires=expires-1000000')
  assert.deepEqual(await progress(ticket), { state: 'expired' })
  await rejected(file(key))
  await rejected(post('start', { ticket }))
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 1)
})

test('only the originating browser secret or manual code can save a filed receipt to one account', async (t) => {
  const { post, account, start, file, progress, finish } = setup(t)
  const { ticket, secret } = browserTicket()
  const { key } = await start({ ticket })
  const { receipt, claimCode } = await (await file(key, unresolved)).json()
  const id = new URL(receipt).pathname.split('/').at(-1)
  const claim = { id, secret }
  const owner = await account(1)
  const other = await account(2)
  await rejected(post('start', { ticket }))
  await rejected(post('claim', claim, { origin }))
  await rejected(post('claim', claim, { ...owner, origin: 'https://example.org' }))
  await rejected(post('claim', { id: (await finish()).id, secret }, owner))
  await rejected(post('claim', { id, claimCode: ticket }, owner))
  await rejected(post('claim', { ...claim, claimCode }, owner))
  for (const value of [null, [secret], ticket, 'A'.repeat(64), browserTicket().secret])
    await rejected(post('claim', { id, secret: value }, owner))
  assert.equal((await post('result', claim, { origin })).status, 200)
  assert.equal((await post('claim', claim, owner)).status, 200)
  assert.equal((await post('result', claim, { origin })).status, 403)
  assert.equal((await post('claim', { id, claimCode }, owner)).status, 200)
  await rejected(post('claim', claim, other))
  await rejected(post('claim', { id, claimCode }, other))
  assert.deepEqual(await progress(ticket), { state: 'filed', receipt, outcome: 'unresolved' })
  const { receipts } = await (await post('mine', {}, owner)).json()
  assert.deepEqual(receipts.map((r) => r.id), [id])
  for (const value of [ticket, secret, key, claimCode]) assert(!JSON.stringify(receipts).includes(value))
})

test('the browser secret expires with the manual code', async (t) => {
  const { post, db, start, account, file } = setup(t)
  const { ticket, secret } = browserTicket()
  const { key } = await start({ ticket })
  const { receipt, claimCode } = await (await file(key)).json()
  const id = new URL(receipt).pathname.split('/').at(-1)
  db.exec('UPDATE donation_runs SET claim_until=claim_until-700000000')
  const owner = await account(1)
  await rejected(post('claim', { id, secret }, owner))
  await rejected(post('claim', { id, claimCode }, owner))
  assert.equal(db.prepare('SELECT owner FROM donation_runs').get().owner, null)
})

test('an open question rotates on a lead, returns after dismissal and stays under review after retention', async (t) => {
  const { get, start, file, finish, env } = setup(t)
  const malmi = 'malmi-1979-10ff53a41266'
  const next = 'thistlemor-1909-9d812442a747'
  const target = 'ship/' + malmi + '/voyage'
  const confidential = [lead.url, lead.summary, lead.locator, unresolved.summary]
  async function checkState(state, slug, mission, featuredState = 'open') {
    const home = await get(origin + '/api/donate/featured')
    const preview = await get(origin + '/api/donate/preview?target=' + target)
    assert.equal(home.status, 200)
    assert.equal(preview.status, 200)
    const { current, latest } = await home.json()
    const { discovery } = await preview.json()
    assert.equal(current.slug, slug)
    assert.equal(current.mission, mission)
    assert.equal(current.state, featuredState)
    assert.equal(latest.slug, next)
    assert.equal(latest.state, 'resolved')
    assert.equal(discovery.state, state)
    assert(!discovery.answer)
    const visible = JSON.stringify({ current, latest, discovery })
    for (const value of confidential) assert(!visible.includes(value))
  }
  async function submit(report, selected = target) {
    const { key } = await start({ target: selected })
    const response = await file(key, report)
    assert.equal(response.status, 201)
    const { receipt, claimCode } = await response.json()
    const id = new URL(receipt).pathname.split('/').at(-1)
    confidential.push(key, claimCode, id)
    return id
  }
  async function review(id, decision) {
    const req = request('/api/ops/donations', {}, { id, decision })
    assert.equal((await reviewDonations(req, env, 'operator')).status, 200)
  }
  await checkState('open', malmi, 'voyage')
  await finish() // A general deck task has a plain-text ID, not a targeted snapshot.
  await submit(unresolved)
  await checkState('open', malmi, 'voyage')
  const first = await submit(lead)
  await checkState('evidence', next, 'log')
  await review(first, 'dismiss')
  await checkState('open', malmi, 'voyage')
  const second = await submit(lead)
  await review(second, 'retain')
  await checkState('review', next, 'log')
  await submit(lead, 'ship/' + next + '/log')
  await checkState('review', 'heathfield-1910-e840d1e83880', 'length')
  await submit(lead, 'ship/heathfield-1910-e840d1e83880/length')
  for (const id of ['busher', 'minto']) {
    await checkState('review', next, id)
    await submit(lead, 'ship/' + next + '/' + id)
  }
  await checkState('review', malmi, 'voyage', 'review')
})

test('Thistlemor rescue receipts still show their original question alongside the reviewed count', async (t) => {
  const { db, get, post, finish } = setup(t)
  const slug = 'thistlemor-1909-9d812442a747'
  const target = 'ship/' + slug + '/lead'
  assert.equal((await post('start', { target })).status, 410)
  assert.equal((await get(origin + '/research/' + target)).status, 410)
  const { discovery } = await (await get(origin + '/api/donate/preview?target=' + target)).json()
  assert.equal(discovery.state, 'resolved')
  assert.deepEqual(discovery.followups.map(f => f.id), ['log', 'busher', 'minto'])
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)

  const archived = { id: target, slug, name: 'Thistlemor', year: 1909, profile: '/wrecks/' + slug,
    question: 'How many people did Arndale rescue?' }
  for (const [task, question] of [
    [slug, 'How many people did Arndale take aboard alive from Thistlemor?'],
    [JSON.stringify(archived), archived.question],
  ]) {
    const { id } = await finish()
    db.prepare('UPDATE donation_runs SET task=? WHERE id=?').run(task, id)
    const html = await (await get(origin + '/donate/receipt/' + id)).text()
    assert(html.includes(question))
    assert(html.includes(discovery.answer))
    assert(html.includes('/wrecks/' + slug + '#discoveries'))
    assert(html.includes('/donate?target=ship/' + slug + '/log'))
    assert(!html.includes(lead.summary))
  }
})

test('a resolved launch question can be read but only a chosen follow-up can start', async (t) => {
  const { db, post, get, start } = setup(t)
  const ship = 'ship/heathfield-1910-e840d1e83880/'
  const target = ship + 'lead'
  const { ticket } = browserTicket()
  const preview = await get(origin + '/api/donate/preview?target=' + target)
  assert.equal(preview.status, 200)
  const { task, discovery } = await preview.json()
  assert.equal(task.id, target)
  assert.equal(discovery.state, 'resolved')
  assert.match(discovery.answer, /19 September 1887/)
  assert.deepEqual(discovery.followups.map((f) => f.id).sort(), ['length', 'registry', 'yard'])
  for (const path of ['heathfield', target, 'heathfield?t=' + ticket]) {
    const res = await get(origin + '/research/' + path)
    assert.equal(res.status, 410)
    assert(!(await res.text()).includes('/api/donate/start'))
  }
  for (const body of [{ target }, { target, ticket }])
    assert.equal((await post('start', body)).status, 410)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)

  const selected = ship + 'length'
  const followup = await (await get(origin + '/api/donate/preview?target=' + selected)).json()
  assert.equal(followup.task.id, selected)
  assert.deepEqual((await start({ target: selected, ticket })).task, followup.task)
})

test('an older receipt preserves the actual assignment when the question is later resolved', async (t) => {
  const { db, finish, get } = setup(t)
  const { id } = await finish()
  const slug = 'heathfield-1910-e840d1e83880'
  const archived = {
    id: 'ship/' + slug + '/lead', profile: '/wrecks/' + slug, name: 'Heathfield', year: 1910,
    question: 'Which original source records the date of the launch at West Hartlepool?',
  }
  db.prepare('UPDATE donation_runs SET task=? WHERE id=?').run(JSON.stringify(archived), id)
  const receipt = await get(origin + '/donate/receipt/' + id)
  assert.equal(receipt.status, 200)
  const html = await receipt.text()
  assert(html.includes(archived.question))
  assert.match(html, /Question answered/)
  assert.match(html, /19 September 1887/)
  assert(html.includes('/wrecks/' + slug + '#discoveries'))
  assert(html.includes('ship/' + slug + '/length'))
  const length = await finish()
  db.prepare('UPDATE donation_runs SET task=? WHERE id=?').run(JSON.stringify({ ...archived, id: 'ship/' + slug + '/length' }), length.id)
  const updated = await (await get(origin + '/donate/receipt/' + id)).text()
  assert(!updated.includes('ship/' + slug + '/length'))
  assert(updated.includes('ship/' + slug + '/registry'))
  for (const value of [lead.url, lead.summary, lead.locator]) assert(!html.includes(value))
})

test('research links give the agent one exact start request without issuing a grant', async (t) => {
  const { db, get, env } = setup(t)
  const { ticket } = browserTicket()
  const target = 'ship/heathfield-1910-e840d1e83880/length'
  for (const [path, body] of [
    ['one', {}],
    ['one?t=' + ticket, { ticket }],
    [target + '?t=' + ticket, { target, ticket }],
    ['story/gale/0', { target: 'story/gale/0' }],
  ]) {
    const r = await get(origin + '/research/' + path)
    assert.equal(r.status, 200)
    assert.match(r.headers.get('content-type'), /text\/markdown; charset=utf-8/i)
    assert.match(r.headers.get('cache-control'), /no-store/)
    assert.match(r.headers.get('x-robots-tag'), /noindex/)
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
    const text = await r.text()
    assert.equal(text.split('/api/donate/start').length, 2)
    assert(text.includes('POST ' + origin + '/api/donate/start'))
    assert.deepEqual(JSON.parse(text.match(/^    (\{.*\})$/m)[1]), body)
    assert(text.includes('/api/donate/file'))
    assert(!text.includes('els_d_'))
  }
  const head = await worker.fetch(new Request(origin + '/research/one', { method: 'HEAD' }), env)
  assert.equal(head.status, 200)
  assert.equal(await head.text(), '')
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
  assert.match((await get(origin + '/donate.md')).headers.get('content-type'), /text\/markdown; charset=utf-8/i)
})

test('research links reject invalid targets, ambiguous tickets and incomplete instructions', async (t) => {
  const { env, get, db } = setup(t)
  const path = origin + '/research/'
  const { ticket, secret } = browserTicket()
  for (const suffix of [
    '', 'unknown', 'story/gale/99', 'heathfield/extra', 'one?t=', 'one?t=' + secret,
    'one?t=' + ticket + '&t=' + ticket, 'one?t=' + ticket + '&share=true', 'one?target=story/gale/0',
  ]) await rejected(get(path + suffix))
  const post = await worker.fetch(new Request(path + 'one', { method: 'POST' }), env)
  assert.equal(post.status, 405)
  env.localInstructions = async () => 'Unavailable'
  assert.equal((await get(path + 'one')).status, 503)
  env.LIMIT = { limit: async () => ({ success: false }) }
  assert.equal((await get(path + 'one')).status, 429)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_runs').get().n, 0)
})

test('only the original tab and the saved receipt owner see private review decisions', async (t) => {
  const { env, get, post, start, file, account } = setup(t)
  const owner = await account(19)
  for (const [decision, update] of [['retain', 'Kept for further research'], ['dismiss', 'Reviewed and set aside']]) {
    const { ticket, secret } = browserTicket()
    const { key } = await start({ ticket, target: 'story/gale/0' })
    const { receipt } = await (await file(key)).json()
    const id = new URL(receipt).pathname.split('/').at(-1)
    const publicPage = await (await get(receipt)).text()
    const req = request('/api/ops/donations', {}, { id, decision })
    assert.equal((await reviewDonations(req, env, 'operator')).status, 200)
    const read = () => post('result', { id, secret }, { origin })
    assert.deepEqual(await (await read()).json(), { ...lead, update })
    assert.equal((await post('claim', { id, secret }, owner)).status, 200)
    assert.equal((await read()).status, 403)
    const { receipts } = await (await post('mine', {}, owner)).json()
    assert.equal(receipts.find(item => item.id === id).impact, update)
    assert(!JSON.stringify(receipts).includes(lead.summary))
    assert.equal(await (await get(receipt)).text(), publicPage)
    assert(!publicPage.includes(update))
  }
})

test('only the first claim can opt in to report access and removal survives retries', async (t) => {
  const { post, start, finish, file, account, db, get } = setup(t)
  const owner = await account(1)
  const other = await account(2)
  const ordinary = await finish()
  await rejected(post('claim', { ...ordinary, keepReport: 'yes' }, owner))
  assert((await post('claim', ordinary, owner)).ok)
  assert((await post('claim', { ...ordinary, keepReport: true }, owner)).ok)
  await rejected(post('saved', { id: ordinary.id }, owner))
  const { secret, ticket } = browserTicket()
  const { key } = await start({ ticket })
  const { receipt, claimCode } = await (await file(key)).json()
  const tab = { id: receipt.split('/').at(-1), secret }
  for (const claim of [tab, await finish()]) {
    const { id } = claim
    const opt = { ...claim, keepReport: true }
    assert.equal((await (await post('claim', opt, owner)).json()).keepReport, true)
    assert((await post('claim', claim, owner)).ok)
    await rejected(post('saved', { id }, other))
    await rejected(post('saved', { id }, { origin }))
    await rejected(post('saved', { id }, { ...owner, origin: 'https://example.org' }))
    await rejected(post('forget', { id }, other))
    const list = await (await post('mine', {}, owner)).json()
    assert.equal(list.receipts.find(r => r.id === id).keepReport, true)
    assert(!JSON.stringify(list).includes(lead.summary))
    const res = await post('saved', { id }, owner)
    assert.match(res.headers.get('cache-control'), /no-store/)
    const report = await res.json()
    assert(report.question && report.summary === lead.summary && report.url === lead.url)
    for (const value of [secret, ticket, claimCode, key]) assert(!JSON.stringify(report).includes(value))
    assert(!(await (await get(origin + '/donate/receipt/' + id)).text()).includes(lead.summary))
    assert((await post('forget', { id }, owner)).ok)
    assert((await post('claim', opt, owner)).ok)
    await rejected(post('saved', { id }, owner))
    assert.equal(db.prepare('SELECT summary FROM donation_runs WHERE id=?').get(id).summary, lead.summary)
  }
  await rejected(post('result', tab, { origin }))
})

test('owners can reach and remove a private report beyond the first 50 receipts', async (t) => {
  const { finish, account, post, db } = setup(t)
  const owner = await account(1)
  const claim = await finish()
  assert((await post('claim', { ...claim, keepReport: true }, owner)).ok)
  db.exec(`WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i < 50)
    INSERT INTO donation_runs(id,proof,task,started,expires,submitted,outcome,owner)
    SELECT lower(hex(randomblob(16))),hex(randomblob(32)),task,started,expires,submitted+i,outcome,owner
    FROM donation_runs CROSS JOIN seq`)
  const first = await (await post('mine', {}, owner)).json()
  assert.equal(first.receipts.length, 50)
  assert(first.more)
  const second = await (await post('mine', { page: 1 }, owner)).json()
  assert(!second.more)
  assert.deepEqual(second.receipts.map(r => [r.id, r.keepReport]), [[claim.id, true]])
  await rejected(post('mine', { page: -1 }, owner))
  assert((await post('forget', { id: claim.id }, owner)).ok)
  await rejected(post('saved', { id: claim.id }, owner))
})
