import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker from '../worker/index.js'
import { cases, missions } from '../public/cases.js'
function setup() {
  const DB = database()
  async function call(path, key, b = {}, expect = 200) {
    const r = await worker.fetch(
      new Request('https://everylostship.com/api/' + path, {
        method: path === 'board' || path.startsWith('researcher/') ? 'GET' : 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: path === 'board' || path.startsWith('researcher/') ? undefined : JSON.stringify(b),
      }),
      { DB },
    )
    const d = await r.json()
    assert.equal(r.status, expect, JSON.stringify(d))
    return d
  }
  return { call, DB }
}
const sample = (assignment, n, verdict = 'supports') => ({
  assignment,
  verdict,
  url: 'https://library' + n + '.org/historical/3',
  page: 'vol 1 page 10',
  excerpt: 'Individual record from a test archive.',
  reasoning: 'Primary record contains the hull number as well as a date and shipyard.',
  caveat: 'The book gives only the date entered.',
})
test('each brief and source is identifiable', () => {
  assert.equal(new Set(missions.map((m) => m.id)).size, missions.length)
  for (const c of cases) {
    assert.equal(c.claims.length, 2)
    for (const a of c.sources) assert.equal(new URL(a[1]).protocol, 'https:')
  }
})
test('sessions expire, handle retries and hide evidence', async () => {
  const { call, DB } = setup()
  const { key } = await call('join', null, {}, 201)
  await call('start', key, { minutes: 11 }, 400)
  const r = await call('start', key, { minutes: 15, area: 'Southeast Asia' }, 201)
  const a = await call('next', r.key)
  assert.equal(a.region, 'Southeast Asia')
  assert.deepEqual(a, await call('next', r.key))
  await call('me', r.key, {}, 403)
  await call('report', r.key, { ...sample(a.assignment, 1), url: 'https://127.0.0.1/hello' }, 400)
  await call('report', r.key, { ...sample(a.assignment, 1), url: a.sources[0][1] }, 409)
  await call(
    'report',
    r.key,
    { ...sample(a.assignment, 1), excerpt: 'There were 51.12345 degrees' },
    400,
  )
  const s = sample(a.assignment, 1)
  await call('report', r.key, s)
  assert.equal((await call('report', r.key, s)).repeat, true)
  assert.equal((await call('next', r.key)).done, true)
  const board = await call('board')
  assert.equal(board.totals.reports, 1)
  assert(!JSON.stringify(board).includes('library'))
  assert.equal(board.leaders.length, 0)
  assert.equal((await call('me', key)).work[0].url, s.url)
  await call('stop', key, { id: r.id })
  await call('next', r.key, {}, 401)
  const r2 = await call('start', key, { minutes: 15 }, 201)
  DB.db.exec('UPDATE runs SET expires=0')
  await call('next', r2.key, {}, 401)
})
test('same account cannot review itself, duplicate source rejected, conflicting claims suspend points', async () => {
  const { call, DB } = setup()
  let first
  for (let i = 1; i <= 4; i++) {
    const p = await call('join', null, {}, 201)
    DB.db.prepare('UPDATE people SET github_id=?,github=? WHERE github IS NULL').run(i, 'tester' + i)
    const r = await call('start', p.key, { minutes: 60, ship: 'lorikeet' }, 201)
    for (let j = 0; j < 2; j++) {
      const a = await call('next', r.key)
      if (i === 1 && j === 0) first = a.id
      if (a.id === first) {
        if (i === 2) await call('report', r.key, sample(a.assignment, 1), 409)
        await call('report', r.key, sample(a.assignment, i, i === 4 ? 'challenges' : 'supports'))
      } else await call('report', r.key, { ...sample(a.assignment, i), verdict: 'inconclusive' })
    }
    assert.equal((await call('next', r.key)).done, true)
    const b = await call('board')
    assert.equal(b.leaders.length, [0, 0, 2, 3, 0][i])
    if (i === 3) assert.equal(b.leaders[0].points, 3)
    if (i === 4) {
      assert.equal(b.findings[0].status, 'Contested')
      assert.equal(b.findings[0].verdict, null)
      assert.equal(b.credit.length, 4)
    }
  }
})
test('GitHub ownership requires the current browser challenge, and a new proof restores credit', async (t) => {
  const { call } = setup()
  let content = 'wrong'
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ owner: { login: 'holder', id: 123 }, files: { 'everylostship.txt': { content } } }),
  )
  const gist = 'a'.repeat(32)
  const p = await call('join', null, {}, 201)
  const me = await call('me', p.key)
  await call('github', p.key, { gist }, 400)
  content = me.challenge
  await call('github', p.key, { gist })
  const p2 = await call('join', null, {}, 201)
  await call('github', p2.key, { gist }, 400)
  content = (await call('me', p2.key)).challenge
  await call('github', p2.key, { gist })
  assert.equal((await call('me', p2.key)).alias, me.alias)
  await call('me', p.key, {}, 401)
})

test('public credit starts with a named reading and requires distinct domains for points', async () => {
  const { call, DB } = setup()
  for (let i = 1; i <= 2; i++) {
    const p = await call('join', null, {}, 201)
    DB.db.prepare('UPDATE people SET github_id=?,github=? WHERE github IS NULL').run(i, 'reader' + i)
    const r = await call('start', p.key, { minutes: 30, ship: 'queen' }, 201)
    for (let j = 0; j < 2; j++) {
      const a = await call('next', r.key)
      const report = sample(a.assignment, i)
      report.url = 'https://archive.library.org/book/' + i
      await call('report', r.key, report)
    }
    const board = await call('board')
    assert.equal(board.leaders.length, 0)
    assert.equal(board.credit.length, i * 2)
    const page = await call('researcher/Reader1')
    assert.equal(page.length, 2)
    assert(page.every((x) => x.github === 'reader1' && !x.url && !x.person && !x.reasoning))
    assert(board.credit.every((x) => x.points === 0 && x.verdict === 'supports'))
    assert.equal(board.findings[0].sources, 1)
    assert(!JSON.stringify(board).includes('library.org'))
  }
})
test('when GitHub limits API requests, a verified proof still requires a matching canonical author', async (t) => {
  const { call } = setup()
  const p = await call('join', null, {}, 201)
  const { challenge } = await call('me', p.key)
  const gist = 'a'.repeat(32),
    login = 'reader'
  const root = 'https://gist.github.com/' + gist
  let owner = 'wrong'
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.startsWith('https://api.github.com/')) return new Response(null, { status: 403 })
    if (url === root) return Response.redirect('https://gist.github.com/' + login + '/' + gist, 302)
    if (url === 'https://gist.githubusercontent.com/' + login + '/' + gist + '/raw/everylostship.txt')
      return new Response(challenge + '\n')
    if (url === 'https://gist.github.com/' + login + '/' + gist)
      return new Response(
        '<a data-hovercard-type="user" href="/' +
          owner +
          '"><img class="avatar avatar-user" src="https://avatars.githubusercontent.com/u/123?s=64"></a><h1>',
      )
    throw Error('unexpected URL')
  })
  await call('github', p.key, { gist }, 502)
  owner = login
  assert.equal((await call('github', p.key, { gist })).github, login)
})

test('both public hosts serve the site and API without redirects', async (t) => {
  const env = { DB: database(), FRONTEND: 'https://everylostship.vercel.app' }
  t.mock.method(globalThis, 'fetch', async (url) => new Response(url.href))
  for (const origin of ['https://everylostship.com', 'https://www.everylostship.com']) {
    for (const resource of ['/', '/join.txt']) {
      const page = await worker.fetch(new Request(origin + resource), env)
      assert.equal(page.status, 200)
      assert.equal(await page.text(), env.FRONTEND + resource)
    }
    const board = await worker.fetch(new Request(origin + '/api/board'), env)
    assert.equal(board.status, 200)
    assert.equal((await board.json()).totals.reports, 0)
    const post = (from) =>
      worker.fetch(
        new Request(origin + '/api/join', {
          method: 'POST',
          headers: { Origin: from, 'Content-Type': 'application/json' },
          body: '{}',
        }),
        env,
      )
    assert.equal((await post(origin)).status, 201)
    assert.equal((await post('https://example.com')).status, 403)
  }
})
