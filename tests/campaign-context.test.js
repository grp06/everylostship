import { readFileSync } from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectPassage } from '../worker/campaign-prose.js'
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

const subject = { vessel: 'Mexico', year: 1914, catalogDate: '1914-02-20', craft: 'Schooner' }
const reading = (...paragraphs) => inspectPassage(subject, first, paragraphs)
const notice = 'The editors have withdrawn this article.'
const common =
  'When the tide receded the volunteers returned to the village with a trunk of soaked letters and a cracked clock.'
const normal = 'The morning mail collector found two broken oars and a bundle of flags.'
const fixtures = [
  ['The earlier dispatch misidentified this vessel.', first],
  ['The following story was withdrawn.', first],
  [first, 'Correction. The day is incorrect.'],
  ['By The Associated Press', first],
  ['First published in the local newspaper. Reprinted here by permission.', first],
  ['Reproduced with permission of the Press Association, 1914', first],
  ['Correction for the schooner Mexico.', first],
  ['The year of stranding has been challenged.', first],
  [first + ' Reproduced from an early local press account.'],
  [first + ' Source: Herald, 1914.'],
  [first + ' A dispatch which we have received from our correspondent.'],
  ['The report in the newspaper was mistaken. ' + first],
  [first + ' Published by permission of the editors.'],
  ['Our earlier reference to the schooner Mexico was a mistake.', first],
  ['Retraction', first],
  ['The boat was a different Mexico of that name.', first],
  ['This story is fake.', first],
  ['For a school play we made up the following line.', first],
]
test('preserve reproducible leads without pulling votes from the middle of an attributed or disputed account', () => {
  const votes = fixtures
    .map((p, i) => (reading(...p)?.confidence === 'reading' ? i : null))
    .filter((i) => i !== null)
  assert.deepEqual(votes, [])
  for (const parts of fixtures) {
    const result = reading(...parts)
    assert.equal(result.confidence, 'passage')
    assert.deepEqual(result.claims, {})
  }
  for (const surrounding of [
    [normal, first, common],
    ['Public records available by appointment.', first],
    ['We withdrew the old lifeboats from service.', first],
    [first, 'Photo courtesy of the local archive.'],
    ['All rights reserved.', first],
    [first, 'There were no injuries that morning.'],
  ])
    assert.equal(reading(...surrounding).confidence, 'reading')
})

test('a credit outside the quoted block overrules declarations of originality with either extraction method', async (t) => {
  const { articles, start, brief, awards, verify } = await environment(t)
  const doc = await (await start('anchor')).file(quote())
  assert.equal(doc.counted, true)
  for (const [id, prior, later] of [
    ['wire', '<h2>By The Associated Press</h2>', ''],
    ['archive', '<h3>Reprinted with permission</h3>', ''],
    ['after', '', '<footer>Reproduced from a press dispatch.</footer>'],
    ['markup', '<div>Redistributed by Reu<span>ters</span></div>', ''],
    ['footer', '', '<small>Used by permission of the newspaper.</small>'],
    ['marked', '<header>Source: Herald, 1914</header>', ''],
    ['note', '', '<div>Editor’s note: the previous paragraph is not true.</div>'],
    ['hidden', '<div hidden>', '</div>'],
    ['hidden-style', '<div style="display: none">', '</div>'],
    ['struck', '<del>', '</del>'],
    ['remarks', '<section id="reader-comments">', '</section>'],
    ['reprint', '<blockquote>', '</blockquote>'],
  ]) {
    articles.set(
      journal,
      () =>
        new Response('<main>' + prior + '<p>' + second + '</p>' + later + '</main>', {
          headers: { 'Content-Type': 'text/html' },
        }),
    )
    const reply = await (await start(id)).file(quote(journal, second))
    assert.equal(reply.counted, false, id)
    assert.equal(reply.credit, null, id)
    assert.deepEqual(reply.signals || {}, {}, id)
    assert.equal((await brief()).checked, 1)
  }
  const record = await brief()
  assert.equal(record.backed, false)
  assert.equal(awards().length, 1)
  assert.doesNotMatch(JSON.stringify(record), /local newspaper|press dispatch|Herald|Associated Press/i)
  verify()
})

test('different quotations in the same dispatch vote once and a new publisher still has a path to corroborate', async (t) => {
  const { articles, start, brief, awards, rows, share, verify } = await environment(t)
  const shared = 'The watchman and a volunteer had already begun mending the damaged boards in the cabin.'
  const text1 = first + '</p><p>' + common + '</p><p>' + shared
  const text2 = second + '</p><p>' + normal + '</p><p>' + common.toUpperCase().replace('FLAGS', 'symbols')
  articles.set(paper, text1)
  articles.set(journal, text2)
  const a = await start('one')
  const x = await a.file(quote())
  const b = await start('two')
  const y = await b.file(quote(journal, second))
  assert.equal(x.counted, true)
  assert.equal(y.confidence, 'reading')
  assert.equal(y.counted, false)
  assert.equal(y.credit, null)
  assert.equal(claim(await brief()).state, 'one reading')
  const overlap = rows('SELECT overlap FROM campaign_receipts WHERE note=?', y.id)[0].overlap
  assert.doesNotMatch(overlap, /tide|cracked|soaked/i)
  assert.ok(JSON.parse(overlap).length <= 310)
  const original = 'The schooner Mexico grounded in County Wexford on 20 February 1914.'
  articles.set(
    estimate,
    original + '</p><p>Winter had left the nets torn and sheets of ice covered the beach.',
  )
  const own = await (await start('three')).file(quote(estimate, original))
  assert.equal(own.counted, true)
  assert.equal(awards().length, 2)
  await share(a.auth, x.id, false)
  assert.equal(claim(await brief()).state, 'corroborated')
  assert.ok(awards().some((d) => d.item === y.id))
  await share(a.auth, x.id, true)
  assert.equal(awards().length, 2)
  assert.ok(!awards().some((d) => d.item === y.id))
  verify()
})

test('private bytes from a provider cannot erase an editorial note, structural boundary or attribution', async (t) => {
  const { articles, env, start, brief, rows, awards, verify } = await environment(t)
  env.PARALLEL_API_KEY = 'fixture'
  env.PARALLEL_DAILY_LIMIT = '50'
  env.DB.db.exec('UPDATE ops_limits SET daily=50 WHERE id=1')
  articles.delete(paper)
  let page = ''
  const extractor = 'https://api.parallel.ai/v1/extract'
  articles.set(extractor, ({ body }) => {
    assert.deepEqual(JSON.parse(body).urls, [paper])
    return Response.json({ results: [{ url: paper, excerpts: [first], full_content: page }] })
  })
  const evidence = [
    '## Reprinted from the Daily Times\n\n' + first,
    first + '\n\n> Source: Daily Times',
    'Source: Dispatch\n\n' + normal + '\n\n' + common + '\n\n' + first,
    first + '\n\n# Correction\n\nThat account was wrong.',
    '> ' + first,
    '<blockquote>\n\n' + first + '\n\n</blockquote>',
    first + '\n\n*Reprinted* by permission of the publisher.',
    'By [The Associated Press](https://publisher.test)\n\n' + first,
    'This story has been retracted.\n\n' + first,
    '<del>' + first + '</del>',
    '~~~text\n\n' + first + '\n\n~~~',
    '### The date is disputed\n\n' + first,
    first + '\n\nPreviously published in The Gazette.',
  ]
  for (let i = 0; i < evidence.length; i++) {
    page = evidence[i]
    let report = await (await start('reader-' + i, { checkSources: true })).file(quote())
    assert.equal(report.counted, false, 'case ' + i)
    assert.ok(['passage', null].includes(report.confidence), 'case ' + i + ' ' + report.confidence)
    assert.deepEqual(report.signals || {}, {})
  }
  assert.equal((await brief()).checked, 0)
  assert.equal(awards().length, 0)
  assert.equal(rows("SELECT count(*) c FROM campaign_receipts WHERE method='parallel'").at(0).c >= 9, true)
  page = 'We hold records from:\n\n# Herald building\n\n' + first + '\n\nImage credit: The local newspaper.'
  const independent = estimate
  articles.delete(independent)
  articles.set(extractor, ({ body }) => {
    assert.deepEqual(JSON.parse(body).urls, [independent])
    return Response.json({ results: [{ url: independent, excerpts: [first], full_content: page }] })
  })
  const good = await (await start('overview', { checkSources: true })).file(quote(independent))
  assert.equal(good.method, 'parallel')
  assert.equal(good.confidence, 'reading')
  assert.equal(good.counted, true)
  verify()
})

test('a complete publisher withdrawal around an unchanged original quote pauses votes. Unrelated disclaimers cannot do this', async (t) => {
  const { articles, start, brief, awards, rows, owner, call, verify, db } = await environment(t)
  const one = await start(1)
  const x = await one.file(quote())
  await (await start(2)).file(quote(journal, second))
  const reader = await owner(44)
  const original = await brief()
  assert.equal(original.backed, true)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  async function check(body) {
    now += 8 * 60 * 60 * 1000
    db.exec('UPDATE web_sessions SET expires=' + (now + 9999999))
    articles.set(paper, body)
    return (await call('campaign/check', reader, { id: x.id })).result
  }
  for (const page of [
    'The dispute over a different loss is unsolved.</p><p>' + first,
    notice + '</p><p>' + alternative,
    'A witness questioned that statement.</p><p>' + first + '<p>The date is disputed.',
    first + '</p><blockquote><p>' + notice + '</p></blockquote><p>',
    first + '</p><section class="comments"><p>' + notice + '</p></section><p>',
    first + '</p><section id="discussion"><p>' + notice + '</p></section><p>',
    first + '</p><p>' + normal + '</p><article><p>' + notice + '</p></article><p>',
    first + '</p><article><p>' + notice + '</p></article><p>',
    first + '</p><p>' + normal + '</p><p>' + notice,
    first + '</p><p>' + notice + '</p><p>' + alternative,
    first + '</p><p>' + notice + '</p><p>' + notice,
  ]) {
    assert.notEqual(await check(page), 'withdrawn')
    assert.equal((await brief()).backed, true)
  }
  assert.equal(await check(first + '</p><h2>' + notice + '</h2><p>'), 'withdrawn')
  const after = await brief()
  assert.equal(after.checked, 1)
  assert.equal(after.backed, false)
  assert.equal(after.citations.find((c) => c.id === x.id).recheck.hold, 'withdrawn')
  assert.equal(awards().length, 1)
  assert.equal(rows('select reader from campaign_rechecks order by seq desc limit 1')[0].reader, 3)
  assert.equal(await check(first + '</p><p>Reprinted by permission.'), 'inconclusive')
  assert.equal((await brief()).checked, 1)
  assert.equal(await check(first), 'same')
  assert.equal((await brief()).backed, true)
  assert.deepEqual(awards().length, 2)
  verify()
})

test('a reading opened through Parallel can follow an editorial correction back to a first-party publisher without paid retrieval', async (t) => {
  const { articles, env, db, counts, owner, call, start, share, brief, awards, n, verify } =
    await environment(t)
  env.PARALLEL_API_KEY = 'fixture'
  env.PARALLEL_DAILY_LIMIT = '20'
  db.exec('UPDATE ops_limits SET daily=20 WHERE id=1')
  const api = 'https://api.parallel.ai/v1/extract'
  articles.set(api, ({ body }) => {
    assert.deepEqual(JSON.parse(body).urls, [paper])
    return Response.json({
      results: [{ url: paper, excerpts: [first], full_content: first, fetched_at: '2024-01-31T01:02:03Z' }],
    })
  })
  articles.set(paper, () => new Response('blocked', { status: 403 }))
  const a = await start('fallback', { checkSources: true })
  const saved = await a.file(quote())
  assert.equal(saved.counted, true)
  assert.equal(saved.method, 'parallel')
  assert.equal(saved.snapshotDay, '2024-01-31')
  const check = await owner(50)
  await (await start(2)).file(quote(journal, second))
  assert.equal((await brief()).backed, true)
  assert.equal((await brief()).citations.find((c) => c.id === saved.id).canCheck, true)
  assert.equal(counts[api], 1)
  assert.equal((await brief()).citations.find((c) => c.id === saved.id).snapshotDay, '2024-01-31')
  const recheck = (id = saved.id) => call('campaign/check', check, { id })
  const count = () => n('campaign_checks', 'paused is not null')
  let time = Date.now()
  t.mock.method(Date, 'now', () => time)
  function go() {
    time += 7 * 60 * 60 * 1000
    db.exec('UPDATE web_sessions SET expires=' + (time + 3000000))
  }
  assert.equal((await recheck()).result, 'unavailable')
  assert.equal((await brief()).backed, true)
  go()
  articles.set(paper, alternative)
  assert.equal((await recheck()).result, 'changed')
  assert.equal(count(), 1)
  assert.equal(awards().length, 1)
  assert.equal((await brief()).backed, false)
  // A provider mirror or a direct path may still see the original after it
  // was removed. A different artifact identifier cannot dodge the hold.
  await share(a.auth, saved.id, false)
  articles.set(paper, first)
  const stale = await (await start('direct')).file(quote(paper, first.slice(0, -1)))
  assert.equal(stale.method, 'direct')
  assert.equal(stale.sourceChange, 'changed')
  assert.equal(stale.counted, false)
  assert.equal(stale.signals, undefined)
  assert.equal(count(), 2)
  go()
  articles.set(paper, 'This is not accessible in this region.')
  assert.equal((await recheck(stale.id)).result, 'inconclusive')
  assert.equal(count(), 2)
  // Several versions can still be visible while a publisher rolls out a
  // correction. Partial restoration, in either order, cannot settle the date.
  for (const mixed of [
    [first, alternative],
    [alternative, first],
  ]) {
    articles.set(paper, mixed.join('</p><p>'))
    go()
    assert.equal((await recheck(stale.id)).result, 'inconclusive')
    assert.equal((await brief()).backed, false)
    assert.equal(count(), 2)
    assert.equal(awards().length, 1)
  }
  articles.set(paper, first)
  go()
  assert.equal((await recheck(stale.id)).result, 'same')
  assert.equal((await brief()).backed, true)
  assert.equal(count(), 0)
  assert.equal(counts[api], 1)
  assert.equal(n('source_checks'), 1)
  assert.equal(n('campaign_rechecks'), 6)
  assert.equal(awards().length, 2)
  await share(a.auth, saved.id, true)
  assert.equal((await brief()).backed, true)
  assert.equal(awards().length, 2)
  verify()
})

test('a recognized publisher can validate externally opened news without broadening the redirect or programmatic access policy', async (t) => {
  const { articles, env, db, counts, owner, call, start, brief, verify } = await environment(t)
  env.PARALLEL_API_KEY = 'fixture'
  env.PARALLEL_DAILY_LIMIT = '20'
  db.exec('UPDATE ops_limits SET daily=20 WHERE id=1')
  const api = 'https://api.parallel.ai/v1/extract'
  articles.set(api, ({ body }) => {
    const url = JSON.parse(body).urls[0]
    return Response.json({ results: [{ url, excerpts: [first], full_content: first }] })
  })
  const checked = 'https://www.newberry.org/news/archive-research'
  const item = await (await start(1, { checkSources: true })).file(quote(checked))
  assert.equal(item.counted, true)
  assert.equal(item.method, 'parallel')
  assert.equal(counts[checked], undefined)
  const user = await owner(80)
  const page = async (opt) => {
    assert.equal(opt.redirect, 'manual')
    assert.equal(opt.headers.authorization, undefined)
    assert.equal(opt.headers['x-api-key'], undefined)
    assert.equal(opt.body, undefined)
    return new Response('<html><main><p>' + first + '</p></main></html>', {
      headers: { 'Content-Type': 'text/html' },
    })
  }
  articles.set(checked, page)
  assert.equal((await call('campaign/check', user, { id: item.id })).result, 'same')
  assert.equal(counts[checked], 1)
  const sites = [
    'https://www.newberry.org/collection/recovered',
    'https://www.newberry.org/news/press/people',
    'https://www.newberry.org/news/archive-research?story=1',
    'https://www.unrecognized-history.org/ship-profile',
  ]
  for (let i = 0; i < sites.length; i++) {
    const raw = sites[i],
      report = await (await start('manual' + i, { checkSources: true })).file(quote(raw))
    if (!report.visible) continue
    await call('campaign/check', user, { id: report.id }, 404)
    assert.equal((await brief()).citations.find((x) => x.id === report.id).canCheck, undefined)
    assert.equal(counts[raw], undefined)
  }
  assert.equal(counts[api], sites.length + 1)
  verify()
})

test('publication moves require a fresh same-host redirect with an exact canonical declaration and stable section and slug', async (t) => {
  const { articles, start, brief, owner, call, verify, db, counts } = await environment(t)
  const before = 'https://www.archives.gov/chicago/holdings/history-of-a-rescue'
  const after = 'https://www.archives.gov/chicago/highlights/history-of-a-rescue'
  const moved = () => new Response(null, { status: 302, headers: { Location: after } })
  const article =
    (content, link = after) =>
    () =>
      new Response(
        '<html><head><link rel="canonical" href="' +
          link +
          '"></head><body><main><article><p>' +
          content +
          '</p></article></main></body></html>',
        { headers: { 'content-type': 'text/html' } },
      )
  articles.set(before, moved)
  articles.set(after, article(second))
  const filing = await (await start('archive')).file(quote(before, second))
  assert.equal(filing.method, 'direct')
  assert.equal(filing.counted, true)
  const reader = await owner(7)
  let clock = Date.now()
  t.mock.method(Date, 'now', () => clock)
  async function check() {
    clock += 9 * 60 * 60 * 1000
    db.exec('UPDATE web_sessions SET expires=' + (clock + 9999999))
    return (await call('campaign/check', reader, { id: filing.id })).result
  }
  assert.equal(await check(), 'same')
  for (const bad of [
    after + '?track',
    after + '#intro',
    after.replace('chicago', 'pittsburgh'),
    after.replace('history-of-a-rescue', 'sample'),
    after.replace('highlights', 'forum'),
    after.replace('www.', ''),
    after.replace('gov', 'gov.invalid'),
    after.replace('highlights', 'user'),
    after.replace('highlights', '%2fprog'),
  ]) {
    articles.set(before, () => new Response(null, { status: 302, headers: { location: bad } }))
    assert.equal(await check(), 'unavailable')
    assert.equal(counts[bad], undefined)
  }
  articles.set(before, moved)
  for (const bad of [before, '', after + '?skip', 'https://unrelated.example/', './history-of-a-rescue']) {
    articles.set(after, article(alternative, bad))
    assert.equal(await check(), 'unavailable')
    assert.equal((await brief()).checked, 1)
  }
  articles.set(after, article(alternative))
  assert.equal(await check(), 'changed')
  assert.equal((await brief()).checked, 0)
  assert.equal((await brief()).citations[0].url, before)
  articles.set(after, article(second))
  assert.equal(await check(), 'same')
  assert.equal((await brief()).checked, 1)
  verify()
})

test('editorial exclusions survive a provider extraction which flattens the page', async (t) => {
  const { articles, env, start, brief, owner, rows, awards, verify, db } = await environment(t)
  env.PARALLEL_API_KEY = 'fixture'
  env.PARALLEL_DAILY_LIMIT = '20'
  db.exec('UPDATE ops_limits SET daily=20 WHERE id=1')
  const api = 'https://api.parallel.ai/v1/extract'
  articles.set(api, ({ body }) => {
    const url = JSON.parse(body).urls[0]
    return Response.json({ results: [{ url, excerpts: [first], full_content: first }] })
  })
  for (const [i, html] of [
    '<div hidden><p>' + first + '</p></div>',
    '<!-- ' + first + ' -->',
    '<p role="note">Reprinted by permission.</p><div>' + first + '</div>',
    '<div class="comments"><p>' + first + '</p></div>',
    '<script>var claim="' + first + '"</script>',
    '<blockquote><p>' + first + '</p></blockquote><p>' + first + '</p>',
    '<header>By Reuters</header><div>Related</div>',
    '<p>' + first + '</p><p hidden>' + first + '</p>',
    '<p>Correction: this date is disputed.</p><div>' + first + '</div>',
    '<p>' + first.replace('1914,', '1914') + '</p><p>This article is wrong.</p>',
    '<p hidden>' + first.toUpperCase() + '</p>',
    '<div class="comments">' + first.replace('Mexico', 'Me\u0301xico') + '</div>',
  ].entries()) {
    articles.set(
      paper,
      () =>
        new Response('<html><main>' + html + '</main></html>', { headers: { 'content-type': 'text/html' } }),
    )
    const x = await (await start(i, { checkSources: true })).file(quote())
    assert.equal(x.counted, false, 'server fabricated permit ' + i)
    assert.equal(x.points, undefined)
  }
  assert.equal((await brief()).checked, 0)
  assert.equal(awards().length, 0)
  verify()
})

test('upgrading prior checks unifies method twins once and repairs the graph and credit in both directions', async (t) => {
  const { articles, env, start, brief, awards, owner, call, share, verify, db, rows, n } =
    await environment(t)
  const migrate = (f) => db.exec(readFileSync('worker/' + f + '.sql', 'utf8'))
  db.exec('DROP VIEW campaign_proof_group')
  migrate('campaign-checks')
  env.PARALLEL_API_KEY = 'fixture'
  env.PARALLEL_DAILY_LIMIT = '20'
  db.exec('UPDATE ops_limits SET daily=20 WHERE id=1')
  const api = 'https://api.parallel.ai/v1/extract'
  const paperCopy = () => Response.json({ results: [{ url: paper, excerpts: [first], full_content: first }] })
  articles.set(api, paperCopy)
  const initial = await start('initial')
  const d = await initial.file(quote())
  await (await start('independent')).file(quote(journal, second))
  articles.set(paper, alternative)
  const reader = await owner(55)
  const post = (id) => call('campaign/check', reader, { id })
  assert.equal((await post(d.id)).result, 'changed')
  await share(initial.auth, d.id, false)
  articles.delete(paper)
  const copy = await start('provider', { checkSources: true })
  const mirror = await copy.file(quote(paper, first.slice(0, -1)))
  assert.equal(mirror.method, 'parallel')
  assert.equal((await brief()).checked, 2)
  assert.equal(awards().length, 2)
  const ledger = () => n('recognition_ledger')
  const before = ledger()
  // No new source records or votes are to be fabricated
  // during an upgrade. The historical check is reused as evidence.
  assert.equal(n('campaign_proof_group', 'anchor<>member'), 0)
  migrate('campaign-roots')
  assert.equal(n('campaign_proof_group', 'anchor<>member'), 2)
  assert.equal((await brief()).checked, 1)
  assert.equal((await brief()).citations.find((x) => x.id === mirror.id).status, 'source changed')
  assert.equal(awards().length, 1)
  assert.equal(n('campaign_rechecks'), 1)
  assert.equal(n('campaign_checks'), 2)
  assert.equal(n('campaign_checks', 'paused is not null'), 2)
  const after = ledger()
  assert.ok(after > before)
  const revision = (await brief()).revision
  assert.ok(Number.isInteger(revision))
  assert.equal(n('recognition_ledger', "cause='publisher_check' AND delta<0"), after - before)
  for (let i = 0; i < 2; i++) migrate('campaign-roots')
  assert.equal(ledger(), after)
  assert.equal((await brief()).revision, revision)
  assert.deepEqual(
    rows('SELECT DISTINCT latest FROM campaign_checks').map((r) => r.latest),
    [1],
  )
  assert.equal(n('recognition_refresh'), 0)
  let clock = Date.now() + 86400000
  t.mock.method(Date, 'now', () => clock)
  db.exec('UPDATE web_sessions SET expires=' + (clock + 9999999))
  articles.set(paper, first)
  assert.equal((await post(mirror.id)).result, 'same')
  assert.equal((await brief()).backed, true)
  assert.equal(n('campaign_checks', 'paused is not null'), 0)
  assert.equal(awards().length, 2)
  assert.equal(n('campaign_rechecks'), 2)
  assert.equal(n('source_checks'), 1)
  await share(copy.auth, mirror.id, false)
  // An old pair of divergent checks may contain a later unavailable
  // observation. It cannot undo the latest positive confirmation.
  db.exec('DROP VIEW campaign_proof_group')
  migrate('campaign-checks')
  await share(initial.auth, d.id, true)
  clock += 86400000
  db.exec('UPDATE web_sessions SET expires=' + (clock + 9999999))
  articles.delete(paper)
  assert.equal((await post(d.id)).result, 'unavailable')
  assert.equal(n('campaign_rechecks'), 3)
  assert.equal(n('campaign_checks', 'latest=3'), 1)
  const again = ledger()
  migrate('campaign-roots')
  assert.equal(n('campaign_checks', 'latest=3'), 2)
  assert.equal(n('campaign_checks', 'paused IS NOT NULL'), 0)
  assert.equal(n('campaign_checks', 'compared IS NOT NULL AND observed>compared'), 2)
  assert.equal(ledger(), again)
  await share(copy.auth, mirror.id, true)
  assert.equal((await brief()).checked, 2)
  verify()
})

test('snapshot day comes only from the copy read by the server. Stale and undated articles receive a bounded first-party check on handoff', async (t) => {
  const { articles, env, db, start, brief, counts, owner, task, n, share, call, verify } =
    await environment(t)
  env.PARALLEL_API_KEY = 'fixture'
  env.PARALLEL_DAILY_LIMIT = '20'
  db.exec('UPDATE ops_limits SET daily=20 WHERE id=1')
  const api = 'https://api.parallel.ai/v1/extract'
  let fetched = '2025-02-30T01:02:03Z'
  articles.set(api, ({ body }) => {
    const url = JSON.parse(body).urls[0]
    return Response.json({
      results: [
        { url, excerpts: [first], full_content: first, fetched_at: fetched, published_at: '2014-02-20' },
      ],
    })
  })
  await (await start('witness')).file(quote(journal, second))
  const latest = new Date(Date.now() - 86399000).toISOString()
  const items = [
    [latest, latest.slice(0, 10), false],
    ['2004-01-31T01:02:03.075Z', '2004-01-31', true],
    [undefined, undefined, true],
    ['2025-02-30T01:02:03Z', undefined, true],
    [{ data: 'secret' }, undefined, true],
    ['2999-10-10T12:00:00Z', undefined, true],
    ['2010-01-11', undefined, true],
  ]
  const stored = []
  for (const [i, [stamp, expected, due]] of items.entries()) {
    const url = 'https://www.nps.gov/articles/tally-' + i
    articles.set(url, () => new Response('blocked', { status: 403 }))
    fetched = stamp
    const reader = await start('opener' + i, { checkSources: true, blind: true })
    await reader.file({ ...quote(url), snapshotDay: '2002-01-01' }, 400)
    const saved = await reader.file(quote(url))
    assert.equal(saved.method, 'parallel')
    assert.equal(saved.snapshotDay, expected)
    assert.equal((await reader.file(quote(url))).snapshotDay, expected)
    const b = await brief()
    const copy = b.citations.find((c) => c.id === saved.id)
    assert.equal(copy.snapshotDay, expected)
    assert.equal(copy.canCheck, true)
    assert.equal(copy.recheck, undefined)
    assert.doesNotMatch(
      JSON.stringify([b, saved]),
      /fetched_at|published_at|secret|2999-10|2025-02-30|2014-02-20/,
    )
    assert.equal(
      saved.counted,
      true,
      'support ' + i + ' ' + copy.status + ' ' + copy.eligibility + ' ' + copy.series,
    )
    stored.push([reader, saved])
    await share(reader.auth, saved.id, false)
    assert.equal(counts[url], 1)
  }
  for (const [i, [reader, saved]] of stored.entries()) {
    const url = 'https://www.nps.gov/articles/tally-' + i
    const due = items[i][2]
    await share(reader.auth, saved.id, true)
    articles.set(url, first)
    await (await start('silent' + i, { blind: true })).stop()
    await (await start('private' + i, { share: false })).stop()
    assert.equal(counts[url], 1)
    await (await start('next' + i, { blind: false })).stop()
    assert.equal(counts[url], due ? 2 : 1, 'aged copy ' + i)
    assert.equal(
      (await brief()).citations.find((x) => x.id === saved.id).recheck?.result,
      due ? 'same' : undefined,
    )
    await share(reader.auth, saved.id, false)
  }
  assert.equal(n('campaign_rechecks'), items.length - 1)
  assert.equal(n('source_checks'), items.length)
  assert.equal(counts[api], items.length)
  verify()
})
