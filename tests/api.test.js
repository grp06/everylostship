import { compare } from '../worker/evidence.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { database } from './local.js'
import worker, { validate } from '../worker/index.js'
import { cases, missions } from '../public/cases.js'
function setup() {
  const DB = database()
  async function call(path, key, b = {}, expect = 200) {
    const r = await worker.fetch(
      new Request('https://everylostship.com/api/' + path, {
        method:
          path === 'board' || path.startsWith('researcher/') || path.startsWith('case/')
            ? 'GET'
            : 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body:
          path === 'board' || path.startsWith('researcher/') || path.startsWith('case/')
            ? undefined
            : JSON.stringify(b),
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
test('each brief and source is identifiable', async () => {
  assert.equal(new Set(missions.map((m) => m.id)).size, missions.length)
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length)
  assert(cases.filter((c) => c.date).length >= 50)
  for (const c of cases) {
    assert.equal(missions.filter((m) => m.ship === c.id).length, 6)
    assert(missions.find((m) => m.ship === c.id).anchors.length)
    await validate(
      sample('test', 1),
      missions.find((m) => m.ship === c.id),
    )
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

const pilot = 'loss-19760712'
const entry = {
  ...sample('', 1, 'lead'),
  field: 'vessel',
  value: 'Sleipner',
  anchor: 'Marceli Nowotko',
  gap: 'dates',
  url: 'https://archive.org/download/HECCR1890/1976_djvu.txt',
  excerpt:
    'SLEIPNER 1965 500 GFR m. cargo Gdansk Newport Timber Beached after collision with Marceli Nowotko',
}
const gazette = 'https://www.thegazette.co.uk/notice/'
async function start({ call, DB }, n, settings = {}, account) {
  const owner = account || (await call('join', null, {}, 201))
  if (n)
    DB.db
      .prepare('UPDATE people SET github_id=?,github=? WHERE id=?')
      .run(n, 'reader' + n, (await call('me', owner.key)).challenge.split('/').at(-1))
  const session = await call(
    'start',
    owner.key,
    { minutes: 15, ship: pilot, share: true, ...settings },
    201,
  )
  const task = await call('next', session.key)
  return {
    owner,
    session,
    task,
    report: (params = {}, status = 200) =>
      call('report', session.key, { ...entry, ...params, assignment: task.assignment }, status),
  }
}
const readPage = (DB, path) => worker.fetch(new Request('https://everylostship.com/' + path), { DB })
test('regional searches cover fresh cases and a ship has six paths', async () => {
  const ctx = setup()
  for (const [ship, n] of [
    ['', 12],
    [pilot, 6],
  ]) {
    const { session } = await start(ctx, null, { minutes: 480, ship })
    const seen = new Set()
    for (let i = 0; i < n; i++) {
      const a = await ctx.call('next', session.key)
      seen.add(ship ? a.lane : a.ship)
      await ctx.call('report', session.key, {
        assignment: a.assignment,
        verdict: 'inconclusive',
        reasoning: entry.reasoning,
      })
    }
    assert.equal(seen.size, n)
    assert((await ctx.call('next', session.key)).done)
  }
})
test('an alias can reproduce a starter, then build on the finding with a new source', async (t) => {
  const ctx = setup(),
    { call, DB } = ctx
  const extra = 'The ship Sleipner was launched in 1965 as a general cargo vessel.'
  t.mock.method(
    globalThis,
    'fetch',
    async (url) => new Response(url === entry.url ? entry.excerpt : extra),
  )
  const a = await start(ctx, null, { mode: 'blind' })
  assert(!JSON.stringify(a.task).includes('Sleipner'))
  assert.equal(a.task.role, 'blind')
  assert(!('notebook' in a.task))
  const first = await a.report()
  assert(first.posted && first.starter)
  const again = await a.report()
  assert(again.repeat && again.posted)
  const { entries } = await call('case/' + pilot)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].alias, (await call('me', a.owner.key)).alias)
  assert.equal(entries[0].points, 0)
  const view = await readPage(DB, 'finding/' + first.receipt)
  assert.equal(view.status, 200)
  const html = await view.text()
  assert.match(html, /og:description/)
  assert(html.includes('target=' + first.receipt))
  for (const hidden of [entry.reasoning, entry.caveat, entry.excerpt, a.session.key, a.owner.key])
    assert(!html.includes(hidden))
  const second = await start(ctx, 1)
  assert.equal(second.task.role, 'blind')
  assert(!JSON.stringify(second.task).includes('Sleipner'))
  const next = await start(ctx, 2, { mode: 'extend', target: first.receipt })
  assert.equal(next.task.followUp, first.receipt)
  assert.equal(next.task.notebook[0].val, 'Sleipner')
  assert.equal(next.task.coverage[0].attempts, 1)
  const later = await next.report({
    anchor: 'Sleipner',
    url: gazette + 1,
    value: '1965',
    field: 'built',
    excerpt: extra,
  })
  assert(later.posted)
  assert.equal(
    (await call('case/' + pilot)).entries.find((e) => e.id === later.receipt).predecessor,
    first.receipt,
  )
  assert.equal((await call('board')).leaders[0].points, 1)
  await call('share', next.owner.key, { id: first.receipt, share: false }, 409)
  await call('share', a.owner.key, { id: first.receipt, share: false })
  assert.equal((await readPage(DB, 'finding/' + first.receipt)).status, 404)
  await call(
    'start',
    a.owner.key,
    { minutes: 15, mode: 'challenge', target: first.receipt, ship: pilot },
    409,
  )
  assert((await call('share', a.owner.key, { id: first.receipt, share: true })).posted)
  assert.equal((await readPage(DB, 'finding/' + first.receipt)).status, 200)
})
test('private readings, inaccessible or fabricated evidence and weak connections never publish', async (t) => {
  const ctx = setup()
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    seen.push(url)
    if (url === gazette + 2) return Response.redirect('https://untrusted.invalid/')
    if (url === gazette + 3) return new Response('x'.repeat(2000001))
    if (url === gazette + 4)
      return new Response('<script>' + entry.excerpt + '</script>', {
        headers: { 'Content-Type': 'text/html' },
      })
    return new Response(entry.excerpt)
  })
  const priv = await start(ctx, 1, { share: false })
  for (const invalid of [
    { field: ['built'] },
    { value: '<script>' },
    { value: 123 },
    { anchor: [] },
    { gap: ['primary'] },
    { excerpt: 'Position 54.20 N 17.40 E recorded during survey' },
  ])
    await priv.report(invalid, 400)
  const r = await priv.report()
  assert.equal(r.check, 'text matched')
  assert(!r.posted)
  await ctx.call('share', priv.owner.key, { id: r.receipt, share: true }, 409)
  for (const [change, expected] of [
    [{ url: 'https://untrusted.invalid.com/notes' }, 'manual source'],
    [{ url: gazette + 2 }, 'archive unavailable'],
    [{ url: gazette + 3 }, 'archive unavailable'],
    [{ url: gazette + 4 }, 'excerpt not found'],
    [{ url: gazette + 5, excerpt: entry.excerpt + ' and no survivors' }, 'excerpt not found'],
    [{ url: entry.url + '?anything=1' }, 'manual source'],
    [{ anchor: 'collision' }, 'connection missing'],
    [{ anchor: 'Sleipner' }, 'connection missing'],
    [{ value: 'Other' }, 'value missing from excerpt'],
  ]) {
    const result = await (await start(ctx)).report(change)
    assert.equal(result.check, expected)
    assert(!result.posted)
  }
  assert(seen.every((url) => url === entry.url || url.startsWith(gazette)))
  assert.deepEqual((await ctx.call('board')).credit, [])
  assert.equal((await ctx.call('case/' + pilot)).entries.length, 0)
})
test('duplicates cannot inflate points, dissent and independent work both retain credit', async (t) => {
  const ctx = setup(),
    { call, DB } = ctx
  const copies = entry.excerpt.toLowerCase().replace('1965', '... 1965')
  const urls = [
    'https://www.ibiblio.org/hyperwar/Vessels.html',
    'https://www.gutenberg.org/files/43/43.txt',
    gazette + 3,
    gazette + 4,
    gazette + 5,
  ]
  const passages = [
    entry.excerpt,
    copies,
    'Marceli Nowotko and Sleipner appear in a different report.',
    'The vessel was Aurora, struck by Marceli Nowotko at night.',
    'Another table records the maiden voyage of Aurora with Marceli Nowotko.',
  ]
  t.mock.method(globalThis, 'fetch', async (url) => new Response(passages[urls.indexOf(url)]))
  const data = (i) => ({
    url: urls[i],
    excerpt: passages[i],
    ...(i >= 3 ? { value: 'Aurora', verdict: 'challenges' } : {}),
  })
  const a = await start(ctx, 1)
  const first = await a.report(data(0))
  assert(first.posted)
  const dup = await (await start(ctx, 2)).report(data(1))
  assert(dup.duplicate && !dup.posted)
  const dup2 = await (await start(ctx, 3)).report(data(0))
  assert(dup2.duplicate && !dup2.posted)
  const b = await start(ctx, 4)
  assert.equal(b.task.role, 'blind')
  assert((await b.report(data(2))).posted)
  const url = 'finding/' + first.receipt
  assert.match(await (await readPage(DB, url)).text(), /separate blind search/)
  const c = await start(ctx, 5, { mode: 'challenge', target: first.receipt })
  assert.equal(c.task.role, 'challenge')
  assert((await c.report(data(3))).posted)
  assert.match(await (await readPage(DB, url)).text(), /Other readings differ/)
  const d = await start(ctx, 6)
  assert.equal(d.task.role, 'extend')
  assert((await d.report(data(4))).posted)
  const board = await call('board')
  assert.deepEqual(
    board.leaders.map((x) => x.github),
    ['reader1', 'reader4', 'reader5'],
  )
  const page = await call('researcher/Reader1')
  assert.equal(page.length, 1)
  assert(
    page.every(
      (x) => x.github === 'reader1' && !x.url && !x.person && !x.reasoning && !x.excerpt && !x.github_id,
    ),
  )
  assert(!JSON.stringify(board).includes(entry.reasoning))
})
test('one contributor only scores once per case even with multiple new records', async (t) => {
  const ctx = setup()
  t.mock.method(
    globalThis,
    'fetch',
    async (url) => new Response(entry.excerpt + ' reading ' + url.at(-1)),
  )
  const a = await start(ctx, 1)
  await a.report({ url: gazette + 1, excerpt: entry.excerpt + ' reading 1' })
  const b = await start(ctx, null, {}, a.owner)
  assert.equal(b.task.role, 'extend')
  await b.report({
    url: gazette + 2,
    field: 'built',
    value: '1965',
    excerpt: entry.excerpt + ' reading 2',
  })
  assert.deepEqual((await ctx.call('board')).leaders, [
    { github: 'reader1', points: 2, contributions: 2 },
  ])
})
test('deterministic comparisons identify inconsistent years, dimensions and official numbers', () => {
  const m = missions.find((x) => x.ship === pilot)
  assert.match(compare('built', '1980', m), /later/)
  assert.match(compare('lost', '1975', m), /differs/)
  assert.match(compare('tons', '501', m), /1 gross ton/)
  assert.match(
    compare(
      'number',
      '104238',
      missions.find((x) => x.ship === 'queen'),
    ),
    /agree/,
  )
  assert.match(
    compare(
      'length',
      '38.2',
      missions.find((x) => x.ship === 'loss-19841001'),
    ),
    /0.4 m/,
  )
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

test('both public hosts serve the site and API without redirects', async () => {
  const env = { DB: database(), ASSETS: { fetch: (url) => new Response(url) } }
  for (const origin of ['https://everylostship.com', 'https://www.everylostship.com']) {
    for (const [resource, asset] of [
      ['/', '/index.html'],
      ['/atlas?lat=20', '/atlas.html'],
      ['/join.txt', '/join.txt'],
    ]) {
      const page = await worker.fetch(new Request(origin + resource), env)
      assert.equal(page.status, 200)
      assert.equal(await page.text(), origin + asset)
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
