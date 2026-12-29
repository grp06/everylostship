import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { community, Unavailable } from '../public/community/adapter.js'
import { fixture } from './community-demo.mjs'
import { stories } from '../worker/stories.js'
import { examples } from '../public/community/examples.js'
import { investigations } from '../worker/questions.js'

test('featured findings cite archive evidence and include an unsettled question', () => {
  assert.equal(examples.length, 3)
  assert.equal(new Set(examples.map((item) => item.href)).size, examples.length)
  for (const item of examples) {
    const slug = item.href.match(/^\/wrecks\/([a-z0-9-]+)#study$/)?.[1]
    const study = investigations.get(slug)
    assert.equal(study.name, item.name.toUpperCase())
    assert(study.links.some(([, url]) => url === item.source))
    assert.equal(study.outcome, item.status === 'Still open' ? 'conflict' : 'supported')
    assert(item.evidence && item.uncertainty)
  }
  assert(examples.some((item) => item.status === 'Still open'))
})

const publicURL = (path) => new URL('/api/community/' + path, 'https://everylostship.com')
const sample = () => structuredClone(fixture(publicURL('activity')))
const handle = 'q7L2kfN9'
const serve = (data) => community(async () => Response.json(data))
test('all six reads use opaque cursors, public profiles omit cookies and owner reads avoid caches', async () => {
  const visits = []
  const api = community(async (p, options) => {
    const url = new URL(p, 'https://everylostship.com')
    visits.push(url.pathname)
    assert.equal(options.method, 'GET')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.redirect, 'error')
    assert.equal(options.credentials, url.pathname.startsWith('/api/community/me') ? 'same-origin' : 'omit')
    if (url.searchParams.has('cursor')) assert.equal(url.searchParams.get('cursor'), 'demo=4')
    return Response.json(fixture(url))
  })
  const me = await api.me()
  assert.equal(me.unread, 2)
  assert.equal((await api.profile(handle)).totals.points, 65)
  const a = await api.history(handle)
  const b = await api.history(handle, { cursor: a.nextCursor })
  assert.equal(a.items.length + b.items.length, 6)
  assert.equal(b.nextCursor, null)
  assert.equal(b.items[1].status, 'disputed')
  assert.equal((await api.notifications({ handle })).items[2].action, 'extension')
  assert.equal((await api.board({ category: 'correction' })).items[1].rank, 1)
  assert.equal(
    (await api.activity({ type: 'source', area: 'English Channel', researcher: handle })).items.length,
    1,
  )
  assert.equal(new Set(visits).size, 6)
})
test('public projections omit private fields, tombstones, account references and anonymous credit', async () => {
  const data = sample(),
    row = data.items[0]
  Object.assign(row, { privateNote: 'hidden', email: 'hidden', accountId: 'hidden', key: 'hidden' })
  row.contributor.accountId = 'hidden'
  data.items = [
    row,
    { ...row, status: 'withdrawn' },
    { ...row, withdrawn: true },
    { ...row, status: 'pending' },
    { ...row, visibility: 'private' },
    { ...row, visibility: undefined },
    { ...row, anonymous: true, points: 900 },
  ]
  const projected = await serve(data).activity()
  assert.equal(projected.items.length, 2)
  assert(!JSON.stringify(projected).includes('hidden'))
  assert.equal(projected.items[1].contributor, null)
  assert.equal(projected.items[1].points, null)
  assert.equal(projected.items[1].explanation, '')
  assert.equal((await serve(data).history(handle)).items.length, 0)
  for (const value of [
    'reader@example.org',
    'els_a_fake',
    'els_p_fake',
    'Bearer secret',
    'https://example.org/',
  ]) {
    row.title = value
    await assert.rejects(serve(data).activity(), /Malformed/)
  }
})
test('withdrawal of either side hides a response and anonymous or private work never enters a ranking', async () => {
  const data = structuredClone(fixture(publicURL('me/notifications')))
  data.items[0].original.status = 'withdrawn'
  data.items[1].response.visibility = 'private'
  data.items[2].original.anonymous = true
  assert.deepEqual((await serve(data).notifications({ handle })).items, [])
  const board = structuredClone(fixture(publicURL('leaderboard')))
  board.items[0].contributor.anonymous = true
  board.items[1].featured.withdrawn = true
  board.items[2].visibility = 'private'
  const leaders = (await serve(board).board()).items
  assert.equal(leaders.length, 2)
  assert.equal(leaders[0].featured, null)
  const me = structuredClone(fixture(publicURL('me')))
  me.profile = null
  assert.deepEqual((await serve(me).me()).items, [])
})
test('rejects credential-like identifiers and unsafe source and research links', async () => {
  const data = sample()
  const r = data.items[0]
  const bad = [
    'javascript:alert(1)',
    '//example.org',
    'https://a.example/p?key=x',
    'https://a.example/%65ls_a_x',
    'https://user@example.org/test',
    'https://everylostship.com/api/logbook',
    '/api/logbook',
    '/atlas.html#logbook',
    '/discover/els_a_fake',
  ]
  r.evidence.push(...bad.map((url) => ({ ...r.evidence[0], url })))
  data.items = [r, ...bad.map((url) => ({ ...r, research: { ...r.research, url } }))]
  const result = await serve(data).activity()
  assert.equal(result.items.length, 1)
  assert.equal(result.items[0].evidence.length, 1)
  for (const handle of ['../x', 'me@email.test', '123', 'els_a_wrong'])
    await assert.rejects(serve({}).profile(handle))
})
test('all fixture ships resolve to real research pages and fixture names stay outside public files', async () => {
  for (const r of fixture(publicURL('profile/' + handle)).vessels) {
    const res = await stories(new Request('https://everylostship.com' + r.url), {}, async () => null)
    assert.equal(res.status, 308)
    assert.equal(res.headers.get('location'), r.url.replace('/discover/', '/wrecks/') + '#study')
  }
  for (const file of ['community.html', 'community/adapter.js', 'community/pages.js', 'community/examples.js']) {
    assert.doesNotMatch(
      readFileSync('public/' + file, 'utf8'),
      /Mara Vale|q7L2kfN9|community-demo|localStorage|sessionStorage|innerHTML/,
    )
  }
})
test('no fallback to fixtures on error, missing endpoint, HTML or hidden profile', async () => {
  for (const res of [
    new Response('sensitive', { status: 401 }),
    new Response('<html>private</html>'),
    Response.json({ visibility: 'private' }),
  ]) {
    await assert.rejects(
      community(async () => res).profile(handle),
      (e) => e instanceof Unavailable && !/sensitive|private/.test(e.message),
    )
  }
})

test('keep filtered activity and paginated owner views scoped to the same public identity', async () => {
  const data = sample()
  data.items.push({ ...data.items[2], anonymous: true })
  const filtered = await serve(data).activity({ researcher: handle })
  assert.equal(filtered.items.length, 1)
  assert.equal(filtered.items[0].contributor.handle, handle)
  const me = structuredClone(fixture(publicURL('me')))
  await assert.rejects(serve(me).me({ handle: 'different' }), (e) => e.status === 401)
  const api = serve(fixture(publicURL('me/notifications')))
  assert.deepEqual((await api.notifications()).items, [])
  assert.deepEqual((await api.notifications({ handle: 'different' })).items, [])
  me.profile.milestones[0].status = 'withdrawn'
  assert.equal((await serve(me).me()).profile.milestones.length, 2)
})

test('expeditions use public handles only and retain a valid shared page cursor', async () => {
  const id = 'a'.repeat(32),
    next = 'c'.repeat(32)
  const row = { id, prompt: 'Where was the ship bound?', byline: 'A reader', contributions: 2 }
  const api = community(async (path, opts) => {
    assert.equal(path, '/api/investigations?after=' + next)
    assert.equal(opts.credentials, 'omit')
    assert.equal(opts.cache, 'no-store')
    return Response.json({
      investigations: [
        row,
        { ...row, id: 'unsafe' },
        { ...row, visibility: 'private' },
        { ...row, withdrawn: true },
      ],
      next,
    })
  })
  const page = await api.expeditions({ cursor: next })
  assert.equal(page.items.length, 1)
  assert.equal(page.items[0].research.url, '/discover/shared/' + id)
  assert.equal(page.nextCursor, next)
})
