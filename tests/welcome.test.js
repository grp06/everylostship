import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker from '../worker/index.js'
import { investigations } from '../worker/questions.js'
import { examples } from '../public/community/examples.js'

const origin = 'https://everylostship.com'
const report = readFileSync('worker/welcome-report.sql', 'utf8')
function setup(t) {
  const DB = database()
  t.after(() => DB.db.close())
  const call = (body = 'landing', extra = {}, suffix = '', env = {}) =>
    worker.fetch(
      new Request(origin + '/api/welcome/count' + suffix, {
        method: 'POST',
        body,
        headers: {
          origin,
          'content-length': String(body.length),
          'content-type': 'text/plain;charset=UTF-8',
          ...extra,
        },
      }),
      { DB, ...env },
    )
  return { call, db: DB.db }
}
test('welcome counters store only aggregate day, action and total, and migration is repeatable', async (t) => {
  const { call, db } = setup(t)
  const r = await Promise.all(
    Array.from({ length: 12 }, () => call('landing', { cookie: 'private', 'x-data': 'ignore me' })),
  )
  assert(r.every((res) => res.status === 204 && res.headers.get('cache-control') === 'no-store'))
  db.exec(readFileSync('worker/welcome.sql', 'utf8'))
  assert.deepEqual(
    db
      .prepare('PRAGMA table_info(welcome_totals)')
      .all()
      .map((r) => r.name),
    ['day', 'event', 'total'],
  )
  assert.deepEqual(
    db
      .prepare(report)
      .all()
      .map((r) => ({ ...r })),
    [{ day: new Date().toISOString().slice(0, 10), event: 'landing', total: 12 }],
  )
})
test('cross-site, opt-out, rate limited and non-allowlisted requests never increment counters', async (t) => {
  const { call, db } = setup(t)
  for (const [body, headers, code, suffix] of [
    ['landing', { origin: 'https://other.example' }, 403],
    ['landing', { 'sec-fetch-site': 'same-site' }, 403],
    ['landing', { dnt: '1' }, 204],
    ['landing', { 'sec-gpc': '1' }, 204],
    ['landing', {}, 400, '?q=private'],
    ['landing', { 'content-type': 'application/json' }, 400],
    ['landing', { 'content-length': '300' }, 400],
    ['landing', { 'content-encoding': 'gzip' }, 400],
    ['{"event":"landing"}', {}, 400],
    ['private data', {}, 400],
    ['__proto__', {}, 400],
    ['submitted', {}, 400],
  ])
    assert.equal((await call(body, headers, suffix)).status, code)
  const res = await call('landing', {}, '', { LIMIT: { limit: async () => ({ success: false }) } })
  assert.equal(res.status, 429)
  assert.equal((await worker.fetch(new Request(origin + '/api/welcome/count'), {})).status, 405)
  assert.deepEqual(db.prepare(report).all(), [])
})
test('homepage leads to a single search and random open cases land on ships', async () => {
  const html = readFileSync('public/index.html', 'utf8')
  const open = [...investigations.values()].filter((s) => s.outcome !== 'supported')
  assert.match(html, /<form id="query" action="\/wrecks"/)
  assert(!html.includes('data-tour'))
  assert(!html.includes('href="/discover/'))
  for (let i = 0; i < 10; i++) {
    const r = await worker.fetch(new Request(origin + '/discover/random?show=open'), {})
    assert.equal(r.status, 302)
    assert(open.some((s) => '/wrecks/' + s.slug + '#study' === r.headers.get('location')))
  }
})

const home = readFileSync('public/index.html', 'utf8')
async function render(DB, path = '/', method = 'GET', LIMIT) {
  const ASSETS = {
    fetch: () => new Response(home, {
      headers: { 'Content-Type': 'text/html', ETag: 'static', 'Content-Length': String(Buffer.byteLength(home)) },
    }),
  }
  const response = await worker.fetch(new Request(origin + path, { method }), { DB, ASSETS, LIMIT })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('etag'), null)
  assert.equal(response.headers.get('content-length'), null)
  assert.match(response.headers.get('cache-control'), /no-cache/)
  return response.text()
}

test('the first HTML already links to an open question, never a stale guest assignment', async (t) => {
  const DB = database()
  t.after(() => DB.db.close())
  const slug = 'malmi-1979-10ff53a41266'
  const initial = await render(DB)
  assert(initial.includes('href="/wrecks/' + slug + '#study"'))
  assert(initial.includes('href="/donate?target=ship/' + slug + '/voyage"'))
  for (const port of ['Gdańsk', 'Koverhar', 'Gdynia', 'Turku']) assert(initial.includes(port))
  const submitted = DB.db.prepare(
    `INSERT INTO donation_runs(id, proof, task, started, expires, submitted, outcome, summary, reviewed)
      VALUES (?, ?, ?, 0, 2, 1, 'lead', 'Private note', 'retain')`,
  )
  const pause = (id) => submitted.run(id, id, JSON.stringify({ id }))
  pause('ship/' + slug + '/voyage')
  for (const path of ['/', '/index.html']) {
    const html = await render(DB, path)
    assert(!html.includes(slug))
    assert(!html.includes('Private note'))
    assert(html.includes('href="/donate?target=ship/thistlemor-1909-9d812442a747/log"'))
    assert(html.includes('href="/wrecks/thistlemor-1909-9d812442a747#discoveries"'))
  }
  // Simulate all remaining questions awaiting review.
  for (let i = 0; i < 10; i++) {
    const html = await render(DB)
    const next = html.match(/href="\/donate\?target=(ship\/[^"]+)"/)
    if (!next) break
    pause(next[1])
  }
  const review = await render(DB)
  assert.match(review, /Under review/)
  assert(!review.includes('/donate?target='))
  assert(review.includes('href="/donate">Try another question'))
})

test('without a guest queue the map, guest link and checked finding remain available', async () => {
  const DB = {
    prepare() {
      throw Error('Queue offline')
    },
  }
  assert.equal(await render(DB, '/', 'HEAD'), '')
  for (const html of [home, await render(DB)]) {
    assert(!html.includes('/donate?target='))
    assert(html.includes('href="/donate">Try a question with AI'))
    assert(html.includes('href="/atlas.html">Explore the map'))
    assert.match(html, /Thistlemor · Resolved/)
  }
})

test('a read limit preserves the homepage without touching the guest queue', async (t) => {
  const DB = database()
  t.after(() => DB.db.close())
  const query = t.mock.method(DB, 'prepare')
  const html = await render(DB, '/', 'GET', { limit: async () => ({ success: false }) })
  assert.equal(query.mock.callCount(), 0)
  assert(!html.includes('/donate?target='))
  assert(html.includes('href="/donate">Try a question with AI'))
  assert.match(html, /Thistlemor · Resolved/)
})

test('the homepage leads with the resolved rescue count and two archive findings before scripts run', async () => {
  const feed = (await render()).split('<div id="feed">')[1].split('</div>')[0]
  assert.equal(feed.match(/<a /g).length, 3)
  assert.match(feed.trim(), /^<a id="latest" href="\/wrecks\/thistlemor-1909-9d812442a747#discoveries">/)
  assert.match(feed, /Thistlemor · Resolved/)
  assert.match(feed, /nine.*Clement Busher/)
  const archive = examples.filter((item) => ['Revi', 'Yellowstone'].includes(item.name))
  assert.equal(archive.length, 2)
  for (const { href, title } of archive) {
    assert(feed.includes('href="' + href + '"'))
    assert(feed.includes(title))
  }
})
