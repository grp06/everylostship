import test from 'node:test'
import assert from 'node:assert/strict'
import { environment, quote, second, journal, paper, first, estimate, alternative } from './campaign-kit.js'
import { community } from '../public/community/adapter.js'

test('public question, contributor, library and ledger refer to the same publication and reverse together', async (t) => {
  const { start, brief, share, call, review, awards } = await environment(t)
  const a = await start('historian', { share: false })
  const rec = await a.file(quote())
  const viewer = community(async (url) => Response.json(await call(url.slice(5))))
  const detail = 'community/contribution/' + rec.id
  assert.equal((await brief()).sourceCount, 0)
  assert.deepEqual((await call('community/activity')).items, [])
  await call(detail, {}, undefined, 404)
  assert.equal((await call('community/me', a.auth)).profile, null)
  assert.deepEqual(await share(a.auth, rec.id, true), { shared: true, visible: true })
  const { contribution: r } = await call(detail)
  const profile = 'community/profile/' + r.contributor.handle
  const report = await brief(),
    one = report.citations[0]
  assert.equal(one.contributor.handle, r.contributor.handle)
  assert.equal(one.contributor.name, r.contributor.name)
  assert.equal(one.contributor.profile, '/community.html?profile=' + r.contributor.handle)
  assert.equal('/api/' + detail, one.contribution)
  assert.equal(one.recognition.points, 5)
  assert.equal(r.type, 'discovery')
  assert.equal(r.points, 5)
  assert.equal(r.assessment, 'reading')
  assert.equal(r.record, report.record)
  assert.equal(r.research.url, report.record + '#item-' + rec.id)
  assert.equal(r.evidence[0].url, paper)
  assert.equal(r.evidence[1].url, report.record)
  const link = r.research.url
  assert.equal((await viewer.activity()).items[0].research.url, link)
  assert.equal((await viewer.board()).items[0].featured.research.url, link)
  assert.equal((await call(profile)).totals.points, 5)
  assert.equal((await call('community/me', a.auth)).profile.totals.points, 5)
  assert.equal((await call('community/me/ledger', a.auth)).items[0].research.url, link)
  const publicCopy = JSON.stringify([r, report, await call(profile), await call('community/activity')])
  for (const value of [first, a.session.id, a.session.key, a.plan.stamp, a.plan.assignment])
    assert.equal(publicCopy.includes(value), false)
  await share(a.auth, rec.id, false)
  for (const route of [detail, profile, profile + '/contributions']) await call(route, {}, undefined, 404)
  assert.equal((await brief()).citations.length, 0)
  assert.equal((await viewer.activity()).items.length, 0)
  assert.equal((await viewer.board()).items.length, 0)
  const history = await call('community/me/ledger', a.auth)
  assert.equal(
    history.items.reduce((n, e) => n + e.delta, 0),
    0,
  )
  assert.ok(history.items.every((e) => !e.research))
  await share(a.auth, rec.id, true)
  const hold = await review(rec.id, 'decline', 0, 'wrong_event')
  assert.equal((await call(detail)).contribution.assessment, 'not_supported')
  assert.equal((await call(profile)).totals.points, 0)
  assert.equal((await brief()).citations[0].status, 'excluded')
  assert.equal(awards().length, 0)
  await review(rec.id, 'reopen', hold.revision, 'review_error')
  assert.equal((await call(profile)).totals.points, 5)
  assert.equal((await brief()).citations[0].checked, true)
})

test('overlap earns no points and the next eligible contributor inherits the reading only after withdrawal', async (t) => {
  const { start, call, share, brief, awards, articles } = await environment(t)
  const copy = 'https://www.loc.gov/articles/mexico'
  articles.set(copy, first + ' The investigating committee sat for twelve days and issued its report.')
  const a = await start('one'),
    f = await a.file(quote())
  const b = await start('another'),
    s = await b.file(quote(copy, first))
  const record = async (x) => (await call('community/contribution/' + x.id)).contribution
  assert.equal((await record(s)).assessment, 'lead')
  assert.equal((await record(s)).points, 0)
  assert.deepEqual(
    awards().map((x) => x.item),
    [f.id],
  )
  await share(a.auth, f.id, false)
  assert.equal((await record(s)).assessment, 'reading')
  assert.equal((await record(s)).points, 5)
  const c = await start('independent'),
    d = await c.file(quote(journal, second))
  assert.equal((await record(d)).type, 'corroboration')
  const e = await start('difference'),
    g = await e.file(quote(estimate, alternative))
  assert.equal((await record(g)).status, 'disputed')
  assert.equal((await brief()).disputed, true)
  await share(e.auth, g.id, false)
  assert.equal((await brief()).disputed, false)
  assert.equal((await record(d)).status, 'published')
  const board = await call('community/leaderboard')
  assert.equal(board.items.length, 2)
  assert.equal(
    board.items.reduce((n, r) => n + r.value, 0),
    10,
  )
  assert.equal((await call('community/activity')).items.length, 2)
})
test('private notebook uses a unique tie break and validates the complete cursor', async (t) => {
  const { start, call } = await environment(t)
  const a = await start('one', { share: false }),
    file = await a.file(quote()),
    ts = (await call('campaign/me', a.auth, {})).notes[0].created
  const n = async (cursor) => (await call('campaign/me', a.auth, { cursor })).notes.length
  assert.equal(await n(ts), 0)
  assert.equal(await n(ts + 1), 1)
  assert.equal(await n(ts + ':' + file.id), 0)
  assert.equal(await n(ts + ':' + 'f'.repeat(32)), 1)
  for (const cursor of ['0:abc', ts + '', ts + ':../', ts + ':' + file.id + ':more', {}, false, -1])
    await call('campaign/me', a.auth, { cursor }, 400)
})
