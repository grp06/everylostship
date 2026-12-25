import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  environment,
  first,
  second,
  alternative,
  paper,
  journal,
  estimate,
  quote,
  claim,
} from './campaign-kit.js'

test('a corrected date at the original URL retires the old vote, fields, points and duplicate authority without changing the original note', async (t) => {
  const { start, brief, articles, awards, verify, call, owner, share, rows, db, counts, n } =
    await environment(t)
  const a = await start(1),
    x = await a.file(quote())
  const b = await start(2),
    y = await b.file(quote(journal, second))
  assert.equal(x.counted, true)
  assert.equal(y.counted, true)
  const before = await brief()
  assert.equal(before.backed, true)
  const original = rows('select * from campaign_receipts where note=?', x.id)[0]
  const old = awards()
  assert.equal(old.length, 2)
  const privateCopy = await start(3, { share: false })
  const copy = await privateCopy.file(quote())
  assert.equal(copy.shared, false)
  assert.equal(n('campaign_rechecks'), 0)
  articles.set(paper, alternative)
  const c = await start(4)
  const z = await c.file(quote(paper, alternative))
  const record = await brief()
  assert.equal(record.backed, false)
  assert.equal(record.checked, 2)
  const historical = record.citations.find((c) => c.id === x.id)
  assert.equal(historical.status, 'source changed')
  assert.equal(historical.recheck.result, 'changed')
  assert.deepEqual(historical.claims, {})
  assert.equal(z.counted, true)
  assert.equal(record.citations.find((s) => s.id === z.id).checked, true)
  assert.equal(record.disputed, true)
  assert.ok(!awards().some((r) => r.item === x.id))
  assert.deepEqual(rows('select * from campaign_receipts where note=?', x.id)[0], original)
  assert.equal(n('campaign_rechecks'), 1)
  assert.equal(n('campaign_reopening'), 0)
  assert.equal(n('campaign_checks', 'paused IS NOT NULL'), 2)
  assert.equal(n('recognition_ledger', "item=? AND delta<0 AND cause='source_changed'", x.id), 1)
  assert.equal((await a.file(quote())).sourceChange, 'changed')
  assert.equal((await a.file(quote())).signals, undefined)
  assert.equal((await call('campaign/me', a.auth, {})).notes[0].claims, undefined)
  assert.equal(JSON.stringify(record).includes(first), false)
  const detail = await call('community/contribution/' + x.id)
  assert.equal(detail.contribution.assessment, 'source_changed')
  assert.equal(detail.contribution.points, 0)
  assert.match(detail.contribution.summary, /changed/i)
  assert.equal((await call('community/me', a.auth)).profile.totals.points, 0)
  assert.equal((await call('community/me/ledger', a.auth)).items[0].delta < 0, true)
  assert.ok(record.precautions.some((p) => p.type === 'source changed'))
  await share(privateCopy.auth, copy.id, true)
  await share(a.auth, x.id, false)
  assert.equal((await brief()).citations.find((c) => c.id === copy.id).status, 'source changed')
  await share(c.auth, z.id, false)
  assert.equal((await brief()).checked, 1)
  assert.equal((await brief()).disputed, false)
  await share(b.auth, y.id, false)
  assert.deepEqual(awards(), [])
  db.exec(readFileSync('worker/campaign-checks.sql', 'utf8'))
  assert.equal((await brief()).checked, 0)
  assert.equal(n('campaign_rechecks'), 1)
  verify()
})

// Advance both the observation and the clock used by D1 leases. Tests never
// alter the recognition ledger to simulate points.
function after(t) {
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  return (minutes = 16) => {
    now += minutes * 60000
  }
}
test('queries, private searches, blind sessions, malformed input and run credentials never authorize a reopen', async (t) => {
  const { start, brief, articles, call, counts, owner, share, n } = await environment(t)
  const a = await start(1, { share: false })
  const receipt = await a.file(quote())
  const id = receipt.id
  const reader = await owner(12)
  const check = (b, code) => call('campaign/check', reader, b, code)
  await check({ id }, 404)
  await check({ id, url: journal }, 400)
  await check({ id, observed: 0 }, 400)
  await check({ id: 'not-a-note' }, 400)
  await check({ id: 'b'.repeat(32) }, 404)
  await call('campaign/check', a.headers, { id }, 401)
  assert.equal(counts[paper], 1)
  await share(a.auth, id, true)
  await brief()
  assert.equal(counts[paper], 1)
  articles.set(paper, 'This unrelated profile was last reviewed on 12 April 2021.')
  assert.equal((await check({ id })).result, 'inconclusive')
  await check({ id }, 409)
  assert.equal(counts[paper], 2)
  assert.equal(n('campaign_rechecks'), 1)
  const rec = await brief()
  assert.equal(rec.checked, 1)
  assert.equal(rec.citations[0].recheck.hold, null)
  assert.equal(rec.citations[0].recheck.since, null)
  assert.equal(rec.citations[0].status, 'counted')
  await share(a.auth, id, false)
  await check({ id }, 404)
  assert.equal(counts[paper], 2)
  assert.equal(JSON.stringify(await brief()).includes(id), false)
})

test('a positive comparison restores support after later HTTP failures, with no transfer of old credit or quotation leakage', async (t) => {
  const { start, brief, articles, awards, call, owner, n, rows, verify, db } = await environment(t)
  const x = await (await start(1)).file(quote())
  await (await start(2)).file(quote(journal, second))
  const auth = await owner(99)
  const check = (code) => {
    db.exec('UPDATE web_sessions SET expires=' + (Date.now() + 9999999))
    return call('campaign/check', auth, { id: x.id }, code)
  }
  const initial = awards()
  const original = await brief()
  const go = after(t)
  const cases = [
    [
      () => {
        throw Error('offline')
      },
      'unavailable',
    ],
    [() => new Response('', { status: 410 }), 'unavailable'],
    [
      () =>
        new Response('<p>' + alternative + '</p>', { status: 206, headers: { 'content-type': 'text/html' } }),
      'unavailable',
    ],
    [
      () => new Response('<p>' + alternative + '</p>', { headers: { 'content-type': 'application/pdf' } }),
      'unavailable',
    ],
    [
      () => new Response(null, { status: 302, headers: { location: 'https://unrelated.gov/wrecks' } }),
      'unavailable',
    ],
    [() => new Response(Uint8Array.of(255), { headers: { 'content-type': 'text/html' } }), 'unavailable'],
    ['We could not confirm your session. Please sign in.', 'inconclusive'],
    [second + ' ' + alternative, 'inconclusive'],
    [second, 'inconclusive'],
    ['A correction calls the first sinking story false. ' + alternative, 'inconclusive'],
    [first + ' An unrelated closing note with other words.', 'same'],
    ['This is a hypothetical exercise. ' + alternative, 'inconclusive'],
    [first + ' ' + alternative, 'same'],
  ]
  for (const [page, decision] of cases) {
    go(361)
    articles.set(paper, page)
    const result = await check()
    assert.equal(result.result, decision, typeof page === 'string' ? page : decision)
    assert.deepEqual(Object.keys(result).sort(), ['id', 'observed', 'result'])
    assert.deepEqual(awards(), initial)
    assert.equal((await brief()).backed, true)
    verify()
  }
  await check(409)
  go(361)
  articles.set(paper, alternative)
  assert.equal((await check()).result, 'changed')
  const retired = await brief()
  assert.equal(retired.backed, false)
  assert.equal(retired.checked, 1)
  assert.ok(retired.revision > original.revision)
  assert.equal(retired.citations.find((c) => c.id === x.id).recheck.hold, 'changed')
  assert.equal(awards().length, 1)
  go()
  articles.delete(paper)
  assert.equal((await check()).result, 'unavailable')
  const partial = await brief()
  assert.equal(partial.citations.find((c) => c.id === x.id).recheck.hold, 'changed')
  assert.equal(partial.checked, 1)
  go()
  articles.set(paper, 'The collection was digitized recently. ' + first)
  assert.equal((await check()).result, 'same')
  const restored = await brief()
  assert.equal(restored.backed, true)
  assert.equal(restored.citations.find((c) => c.id === x.id).recheck.hold, null)
  assert.deepEqual(awards(), initial)
  assert.deepEqual(
    rows(
      "SELECT cause,delta FROM recognition_ledger WHERE item=? AND cause GLOB 'source_*' ORDER BY rowid",
      x.id,
    ).map((r) => [r.cause, Math.sign(r.delta)]),
    [
      ['source_changed', -1],
      ['source_same', 1],
    ],
  )
  assert.throws(() => db.exec("UPDATE campaign_rechecks SET result='same'"), /append/i)
  assert.throws(() => db.exec('DELETE FROM campaign_rechecks'), /retain/i)
  assert.equal(n('campaign_reopening'), 0)
  verify()
})

test('one document lease across 50 readers. Withdrawal and republishing during the fetch change the sequence and invalidate the old observation', async (t) => {
  const { start, brief, articles, html, call, owner, n, share, counts, verify, rows } = await environment(t)
  const a = await start('original')
  const x = await a.file(quote())
  const reader = await owner('caller')
  const post = (code = 200) => call('campaign/check', reader, { id: x.id }, code)
  let open, finish
  const pending = new Promise((r) => (open = r))
  const body = new Promise((r) => (finish = r))
  articles.set(paper, async (opt) => {
    assert.equal(opt.headers.authorization, undefined)
    assert.equal(opt.headers.cookie, undefined)
    assert.equal(opt.redirect, 'manual')
    open()
    await body
    return html(alternative)
  })
  const older = post(409)
  await pending
  try {
    await Promise.all(Array.from({ length: 49 }, () => post(409)))
    assert.equal(counts[paper], 2)
    assert.equal(n('campaign_reopening'), 1)
    await share(a.auth, x.id, false)
    await post(404)
    await share(a.auth, x.id, true)
  } finally {
    finish()
  }
  await older
  assert.equal(n('campaign_reopening'), 0)
  assert.equal(n('campaign_rechecks'), 0)
  assert.equal((await brief()).checked, 1)
  assert.equal((await post()).result, 'changed')
  assert.equal((await brief()).checked, 0)
  assert.equal(n('campaign_rechecks'), 1)
  verify()
})

test('when a lease expires only the replacement response can count, even if it arrives earlier', async (t) => {
  const { start, articles, html, brief, call, owner, n, verify } = await environment(t)
  const x = await (await start('one')).file(quote())
  const auth = await owner(15)
  const advance = after(t)
  const { promise: request, resolve: entered } = Promise.withResolvers()
  const { promise: waiting, resolve: done } = Promise.withResolvers()
  articles.set(paper, async () => {
    entered()
    await waiting
    return html(first)
  })
  const original = call('campaign/check', auth, { id: x.id }, 409)
  await request
  try {
    advance(1)
    articles.set(paper, alternative)
    assert.equal((await call('campaign/check', auth, { id: x.id })).result, 'changed')
  } finally {
    done()
  }
  await original
  assert.equal((await brief()).checked, 0)
  assert.equal(n('campaign_rechecks'), 1)
  assert.equal(n('campaign_reopening'), 0)
  verify()
})

test('an independent comparison is atomic even when a later credit write fails, and a failed check does not retain the lease', async (t) => {
  const { start, db, brief, articles, call, owner, n, verify } = await environment(t)
  const x = await (await start('one')).file(quote())
  await (await start('two')).file(quote(journal, second))
  const auth = await owner(60)
  const post = (code = 200) => call('campaign/check', auth, { id: x.id }, code)
  articles.set(paper, alternative)
  db.exec(
    "CREATE TRIGGER transient_failure BEFORE INSERT ON recognition_ledger WHEN NEW.delta<0 BEGIN SELECT RAISE(ABORT,'injected ledger rollback'); END;",
  )
  const old = await brief()
  t.mock.method(console, 'error', () => {})
  await post(503)
  assert.equal(n('campaign_rechecks'), 0)
  assert.equal(n('campaign_checks'), 0)
  assert.equal(n('campaign_reopening'), 0)
  assert.deepEqual(await brief(), old)
  verify()
  db.exec('DROP TRIGGER transient_failure')
  assert.equal((await post()).result, 'changed')
  assert.equal((await brief()).checked, 1)
  verify()
})

test('a new public engaged assignment checks an old citation. Private, blind and repeated tasks cannot direct the reader', async (t) => {
  const { start, brief, articles, db, counts, rows, n, verify, owner, begin } = await environment(t)
  const auth = await owner('veteran')
  const a = await start(1)
  await a.file(quote())
  await (await start(2)).file(quote(journal, second))
  const advance = after(t)
  advance(8 * 1440)
  db.exec('UPDATE web_sessions SET expires=' + (Date.now() + 9999999))
  articles.set(paper, alternative)
  await brief()
  assert.deepEqual(counts, { [paper]: 1, [journal]: 1 })
  const trial = await start(3, { blind: true })
  assert.equal(n('campaign_rechecks'), 0)
  await trial.stop()
  const quiet = await start(4, { share: false })
  assert.equal(n('campaign_rechecks'), 0)
  await quiet.stop()
  const r = await start(5)
  assert.equal(n('campaign_rechecks'), 1)
  assert.equal(counts[paper], 2)
  assert.equal(counts[journal], 1)
  await r.next()
  assert.equal(n('campaign_rechecks'), 1)
  assert.equal((await brief()).backed, false)
  verify()
})

test('stale publisher text filed after a change inherits the hold even with a different excerpt and no active public original', async (t) => {
  const { start, brief, articles, awards, verify, call, owner, share, n, rows } = await environment(t)
  const initial = await start(1)
  const before = await initial.file(quote())
  await (await start(2)).file(quote(journal, second))
  articles.set(paper, alternative)
  const reader = await owner(25)
  assert.equal((await call('campaign/check', reader, { id: before.id })).result, 'changed')
  await share(initial.auth, before.id, false)
  assert.equal((await brief()).checked, 1)
  // A stale CDN node serves the original line. This ordinary untrusted
  // submission cannot supersede the public check or move the balance.
  articles.set(paper, first)
  const shorter = first.slice(3, -1)
  const late = await start(3)
  const fresh = await late.file(quote(paper, shorter))
  assert.equal(fresh.shared, true)
  assert.equal(fresh.sourceChange, 'changed')
  assert.equal(fresh.signals, undefined)
  assert.equal(n('campaign_checks', 'paused IS NOT NULL'), 2)
  assert.equal(n('campaign_rechecks'), 1)
  assert.equal((await brief()).checked, 1)
  assert.equal(awards().length, 1)
  assert.equal(
    rows('SELECT count(DISTINCT quote) n FROM campaign_receipts WHERE note IN (?,?)', before.id, fresh.id)[0]
      .n,
    1,
  )
  const held = await start(4, { share: false })
  const old = await held.file(quote())
  assert.equal(old.shared, false)
  assert.equal(old.sourceChange, undefined)
  await share(held.auth, old.id, true)
  assert.equal((await brief()).citations.find((c) => c.id === old.id).status, 'source changed')
  assert.equal((await brief()).checked, 1)
  const go = after(t)
  go()
  assert.equal((await call('campaign/check', reader, { id: fresh.id })).result, 'same')
  assert.equal((await brief()).checked, 2)
  assert.equal(n('campaign_checks', 'paused IS NOT NULL'), 0)
  assert.ok(awards().some((c) => c.item === fresh.id))
  assert.ok(awards().every((c) => c.item !== before.id))
  verify()
})
