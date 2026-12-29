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

test('the homepage offers the Malmi voyage question while the featured request loads', () => {
  const html = readFileSync('public/index.html', 'utf8')
  const slug = 'malmi-1979-10ff53a41266'
  const featured = html.match(/<section [^>]*aria-labelledby="mystery"[^>]*>([\s\S]+?)<\/section>/)[1]
  assert(featured.includes('href="/wrecks/' + slug + '#study"'))
  assert(featured.includes('href="/donate?target=ship/' + slug + '/voyage"'))
  assert(!featured.includes('heathfield'))
  for (const port of ['Gdańsk', 'Koverhar', 'Gdynia', 'Turku']) assert(featured.includes(port))
})

test('the homepage leads with the resolved launch and two archive findings before scripts run', () => {
  const html = readFileSync('public/index.html', 'utf8')
  const feed = html.split('<div id="feed">')[1].split('</div>')[0]
  assert.equal(feed.match(/<a /g).length, 3)
  assert.match(feed.trim(), /^<a id="latest" href="\/wrecks\/heathfield-1910-e840d1e83880#discoveries">/)
  assert.match(feed, /Heathfield · Resolved/)
  assert.match(feed, /19 September 1887/)
  const archive = examples.filter((item) => ['Revi', 'Yellowstone'].includes(item.name))
  assert.equal(archive.length, 2)
  for (const { href, title } of archive) {
    assert(feed.includes('href="' + href + '"'))
    assert(feed.includes(title))
  }
})
