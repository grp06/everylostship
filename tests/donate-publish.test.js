import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import worker from '../worker/index.js'
import { publishedEvidence } from '../worker/donate/publish.js'
import { reviewDonations } from '../worker/donate/review.js'
import { privateIds } from '../worker/impact/questions.js'
import { fixture, origin, request, seed } from './staging-fixture.js'

const slug = 'edmund-fitzgerald-1975'
const target = 'ship/' + slug
const article = 'https://www.nps.gov/articles/edmund-fitzgerald.htm'
const other = 'https://www.noaa.gov/history/lake-superior'
const third = 'https://www.iwm.org.uk/history/a-different-day'
const first = 'Edmund Fitzgerald sank on 10 November 1975 in Lake Superior.'
const second = 'On November 10, 1975, the Edmund Fitzgerald foundered under heavy seas near Whitefish Bay.'
const conflict = 'The freighter Edmund Fitzgerald sank in a violent storm on 11 November 1975.'
const summary = 'Private claim that Edmund Fitzgerald sank on 14 November 1975.'
const locator = 'Private locator for review'

function setup(t) {
  const env = fixture()
  env.PACKED = false
  const db = env.DB.db
  db.exec(readFileSync('worker/donate/publication.sql', 'utf8'))
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  t.after(() => {
    db.close()
    env.CATALOG.db.close()
  })
  const pages = new Map()
  const calls = []
  function page(url, text, canonical = url) {
    pages.set(url, '<html><head><link rel="canonical" href="' + canonical + '"></head>' +
      '<body><main><p>' + text + '</p></main></body></html>')
  }
  page(article, first)
  page(other, second)
  page(third, conflict)
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push(url)
    assert.equal(options.redirect, 'manual')
    assert.deepEqual(Object.keys(options.headers), ['User-Agent'])
    const html = pages.get(url)
    if (typeof html === 'function') return html()
    return new Response(html, { status: html ? 200 : 404, headers: { 'Content-Type': 'text/html' } })
  })
  const post = (action, body, headers) => worker.fetch(request('/api/donate/' + action, headers, body), env)
  const get = (query = '?slug=' + slug) => worker.fetch(request('/api/donate/evidence' + query), env)
  const evidence = async () => (await (await get()).json()).evidence
  const account = i => seed(env, i)
  async function file(url = article, assignment = target) {
    const start = await post('start', { target: assignment })
    assert.equal(start.status, 201, await start.clone().text())
    const { key } = await start.json()
    const result = await post('file', url ? { outcome: 'lead', summary, locator, url } :
      { outcome: 'unresolved', summary }, { authorization: 'Bearer ' + key })
    assert.equal(result.status, 201, await result.clone().text())
    const { receipt, claimCode } = await result.json()
    return { id: receipt.split('/').at(-1), claimCode }
  }
  async function save(owner, url, keepReport = true, assignment) {
    const claim = await file(url, assignment)
    const result = await post('claim', { ...claim, keepReport }, owner)
    assert.equal(result.status, 200)
    return claim.id
  }
  const publish = (owner, id, action = 'publish') => post('publish', { id, action }, owner)
  return { env, db, pages, calls, page, post, get, evidence, account, file, save, publish }
}

test('a separate owner choice publishes only a source-checked observation and retries are inert', async t => {
  const { env, db, calls, post, get, account, save, publish } = setup(t)
  const owner = await account(1)
  const id = await save(owner)
  const saved = async () => (await (await post('saved', { id }, owner)).json()).publication
  assert.deepEqual(await saved(), { id, slug, status: 'private' })
  assert.equal(await publishedEvidence(env, slug), '')
  assert.equal(calls.length, 0)
  const res = await publish(owner, id)
  assert.equal(res.status, 200, await res.clone().text())
  const result = await res.json()
  assert.deepEqual(result, {
    predicate: 'sinking', day: '1975-11-10', source: article,
    published: new Date().toISOString().slice(0, 10), status: 'reported',
  })
  assert.deepEqual(await (await publish(owner, id)).json(), result)
  assert.deepEqual(await saved(), { id, slug, ...result })
  assert.deepEqual(calls, [article])
  const response = await get()
  assert.match(response.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await response.json(), { slug, evidence: [result] })
  const html = await publishedEvidence(env, slug)
  assert.match(html, /1975-11-10/)
  assert(html.includes('href="' + article + '"'))
  const row = db.prepare('SELECT * FROM donation_publications').get()
  const receipt = await (await worker.fetch(request('/donate/receipt/' + id), env)).text()
  assert(!receipt.includes(article))
  for (const secret of [summary, locator, first, 'Test reader', owner.cookie, id, row.fingerprint]) {
    assert(!html.includes(secret))
    if (secret !== id && secret !== row.fingerprint) assert(!JSON.stringify(row).includes(secret))
  }
  assert.equal(db.prepare('SELECT reviewed FROM donation_runs').get().reviewed, null)
})

test('same-origin session, owner, retained private report and explicit action are all required', async t => {
  const { account, post, get, file, save, publish, calls, evidence } = setup(t)
  const owner = await account(1)
  const stranger = await account(2)
  const { id, claimCode } = await file()
  const body = { id, action: 'publish' }
  assert.equal((await publish(owner, id)).status, 403)
  assert.equal((await post('claim', { id, claimCode, keepReport: true, action: 'publish' }, owner)).status, 400)
  assert.equal((await post('claim', { id, claimCode, keepReport: true }, owner)).status, 200)
  for (const action of ['publish', 'withdraw', 'status']) {
    assert.equal((await publish({}, id, action)).status, 401)
    assert.equal((await publish(stranger, id, action)).status, 403)
    assert.equal((await publish({ ...owner, origin: 'https://example.org' }, id, action)).status, 403)
    assert.equal((await publish({ ...owner, 'sec-fetch-site': 'cross-site' }, id, action)).status, 403)
    assert.equal((await publish({ ...owner, authorization: 'Bearer ' + claimCode }, id, action)).status, 401)
  }
  for (const invalid of [{ id }, { ...body, claimCode }, { ...body, url: other },
    { ...body, predicate: 'fire' }, { ...body, day: '1975-11-10' }, { ...body, action: true }])
    assert.equal((await post('publish', invalid, owner)).status, 400)
  assert.equal((await post('publish?secret=private', body, owner)).status, 400)
  assert.equal((await post('evidence', {}, owner)).status, 405)
  for (const query of ['', '?slug=' + slug + '&slug=' + slug, '?slug=bad%2Fkey', '?slug=x&x=y'])
    assert.equal((await get(query)).status, 400)
  assert.equal((await publish(owner, await save(owner, article, false))).status, 403)
  assert.equal((await publish(owner, await save(owner, null))).status, 422)
  assert.equal((await publish(owner, await save(owner, article, true, 'story/gale/0'))).status, 422)
  assert.deepEqual(await evidence(), [])
  assert.equal(calls.length, 0)
})

test('current independent dates corroborate, conflict and revert on withdrawal, dismissal or removal', async t => {
  const { env, account, save, publish, post, evidence } = setup(t)
  const a = await account(1), b = await account(2), c = await account(3)
  const one = await save(a), two = await save(b, other), three = await save(c, third)
  const statuses = async () => (await evidence()).map(r => r.status)
  assert.equal((await publish(a, one)).status, 200)
  assert.equal((await publish(b, two)).status, 200)
  assert.deepEqual(await statuses(), ['corroborated', 'corroborated'])
  assert((await evidence()).some(item => item.source === 'https://www.noaa.gov/'))
  assert(!(await publishedEvidence(env, slug)).includes('/history/lake-superior'))
  assert.equal((await publish(c, three)).status, 200)
  assert.deepEqual(await statuses(), ['disputed', 'disputed', 'disputed'])
  assert.equal((await (await publish(a, one, 'status')).json()).status, 'disputed')
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await (await publish(c, three, 'withdraw')).json(), { status: 'withdrawn' })
  assert.equal((await publish(c, three)).status, 409)
  assert.deepEqual(await statuses(), ['corroborated', 'corroborated'])
  const decision = request('/ops/donations', {}, { id: two, decision: 'dismiss' })
  assert.equal((await reviewDonations(decision, env, 'operator')).status, 200)
  assert.deepEqual(await statuses(), ['reported'])
  assert.deepEqual(await (await publish(b, two, 'status')).json(), { status: 'hidden' })
  assert.equal((await publish(b, two)).status, 409)
  assert.equal((await post('forget', { id: one }, a)).status, 200)
  assert.deepEqual(await evidence(), [])
  assert.equal(await publishedEvidence(env, slug), '')
  assert.equal((await publish(a, one)).status, 403)
})

test('one contributor, publisher aliases, copied sentences and overlapping wording cannot add votes', async t => {
  const { page, account, save, publish, evidence } = setup(t)
  const a = await account(1), b = await account(2)
  const alias = 'https://noaa.gov/articles/alternate-history'
  page(alias, conflict)
  const id = await save(a, other)
  assert.equal((await publish(a, id)).status, 200)
  for (const [owner, url] of [[a, third], [b, alias], [b, other]])
    assert.equal((await publish(owner, await save(owner, url))).status, 409)
  page(article, second)
  const dup = await save(b)
  assert.equal((await publish(b, dup)).status, 409)
  page(article, 'Edmund Fitzgerald sank on 11 November 1975 under heavy seas near Whitefish Bay.')
  assert.equal((await publish(b, dup)).status, 409)
  assert.equal((await evidence()).length, 1)
  await publish(a, id, 'withdraw')
  assert.equal((await publish(b, dup)).status, 200)
  assert.equal((await evidence())[0].status, 'reported')
})

test('reject unsafe and noncanonical saved URLs before retrieval, including legacy rows', async t => {
  const { db, save, account, publish, calls } = setup(t)
  const owner = await account(1)
  const id = await save(owner)
  for (const url of [
    'http://www.nps.gov/articles/ship.htm', 'https://untrusted.invalid/article', article + '?', article + '#',
    article + '?story=123', article + '#section', article.replace('gov/', 'gov:443/'),
    article.replace('gov/', 'gov/abc/../'), article.replace('gov/', 'gov/%2f/'),
    article.replace('www.', 'name@www.'), article.replace('www.', 'WWW.'),
    'https://www.nps.gov/articles/password-reset', 'https://www.nps.gov/forum/posts',
    'https://www.nps.gov/shipwrecks/12345', 'https://www.nps.gov/articles/els_d_' + 'a'.repeat(64),
    'https://www.nps.gov/articles/ship-5f9ab210-dead-beef-cafe-123abcd456ef.htm',
    'https://www.history.com/this-day-in-history/june-1/account-reset',
    danfs.replace('edmund-', 'preview-'), legacy.replace('edmund-', 'ship_session-'),
    danfs.replace('edmund-', 'guest-'), danfs.replace('edmund-', 'wreck-id-832-'),
    danfs.replace('edmund-', 'secret.'), danfs.replace('edmund-', 'bearer-'),
    'https://www.nps.gov/articles/54.33890', 'https://www.nps.gov/redirect/example',
  ]) {
    db.prepare('UPDATE donation_runs SET url=? WHERE id=?').run(url, id)
    assert.equal((await publish(owner, id)).status, 422, url)
  }
  assert.deepEqual(calls, [])
})

test('summaries, ambiguous subjects and contradictory or hidden source text cannot establish an event', async t => {
  const { env, db, account, save, publish, page, calls, pages, evidence } = setup(t)
  const owner = await account(1)
  const id = await save(owner)
  for (const text of [
    'No written evidence survives.', 'Edmund Fitzgerald sank in 1975.', first.replace('1975', '1974'),
    first.replace('10 November', '31 February'), first.replace('sank', 'possibly sank'),
    first.replace('sank', 'never sank'), first.replace('Edmund Fitzgerald', 'Another ship'),
    first + ' ' + conflict, first + '</p><p>' + conflict, first + ' ' + conflict.replace('1975', '1974'),
    'Edmund Fitzgerald witnessed the vessel that sank on 10 November 1975.',
    '</p><p hidden>' + first, '</p><p class="comments">' + first,
    'This account is based on the newspaper.</p><p>' + first,
  ]) {
    page(article, text)
    assert.equal((await publish(owner, id)).status, 422, text)
  }
  page(article, first, other)
  assert.equal((await publish(owner, id)).status, 422)
  pages.set(article, '<p>' + first + '</p>')
  assert.equal((await publish(owner, id)).status, 422)
  pages.set(article, () => new Response(null, { status: 302, headers: { location: other } }))
  assert.equal((await publish(owner, id)).status, 422)
  assert(!calls.includes(other))
  page(article, first)
  const reads = calls.length
  env.CATALOG.db.exec(`INSERT INTO wrecks SELECT 'namesake',name,year,region,kind,search,detail
    FROM wrecks WHERE slug='edmund-fitzgerald-1975'`)
  assert.equal((await publish(owner, id)).status, 422)
  for (const task of [privateIds[0], privateIds[0].replace('private/', 'impact/') + '/list',
    { id: target, slug, year: 1974, name: 'Edmund Fitzgerald' },
    { id: target, slug, year: 1975, name: 'Wrong ship' }]) {
    db.prepare('UPDATE donation_runs SET task=? WHERE id=?').run(typeof task === 'string' ? task : JSON.stringify(task), id)
    assert.equal((await publish(owner, id)).status, 422)
  }
  assert.equal(calls.length, reads)
  assert.deepEqual(await evidence(), [])
})

test('a concurrent removal while the source is being checked prevents publication', async t => {
  const { post, pages, account, save, publish, db, evidence } = setup(t)
  const owner = await account(1)
  const id = await save(owner)
  const html = pages.get(article)
  pages.set(article, async () => {
    await post('forget', { id }, owner)
    return new Response(html, { headers: { 'Content-Type': 'text/html' } })
  })
  assert.equal((await publish(owner, id)).status, 409)
  assert.equal(db.prepare('SELECT count(*) n FROM donation_publications').get().n, 0)
  assert.deepEqual(await evidence(), [])
})

test('different stages stay separate and unsafe stored links cannot support a public date', async t => {
  const { env, db, page, account, save, publish, evidence } = setup(t)
  const a = await account(1), b = await account(2)
  const one = await save(a), two = await save(b, other)
  const three = await save(a, third)
  page(third, 'Edmund Fitzgerald ran aground on 9 November 1975 in Lake Superior.')
  for (const [owner, id] of [[a, one], [b, two], [a, three]])
    assert.equal((await publish(owner, id)).status, 200)
  assert.deepEqual((await evidence()).map(r => [r.predicate, r.status]), [
    ['grounding', 'reported'], ['sinking', 'corroborated'], ['sinking', 'corroborated'],
  ])
  for (const invalid of ['javascript:alert(1)', article + '?code=private', 'https://www.nps.gov/articles/secret.htm',
    'https://www.noaa.gov/history/lake-superior', 'https://www.noaa.gov/?', 'https://www.history.navy.mil/',
    'https://www.noaa.gov/"><script>alert(1)</script>', 'https://unsupported.invalid/']) {
    db.prepare('UPDATE donation_publications SET source=? WHERE receipt=?').run(invalid, two)
    assert.deepEqual((await evidence()).map(r => r.status), ['reported', 'reported'])
    assert(!(await publishedEvidence(env, slug)).includes(invalid))
  }
})

test('concurrent copies cannot both publish, even with separate accounts and publishers', async t => {
  const { page, account, save, publish, evidence } = setup(t)
  const a = await account(1), b = await account(2)
  page(other, first)
  const one = await save(a), two = await save(b, other)
  const responses = await Promise.all([publish(a, one), publish(b, two)])
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
  assert.deepEqual((await evidence()).map(r => r.status), ['reported'])
})

test('a historical present date enters the blind queue, withdrawal removes it and a transitive verb is rejected', async t => {
  const { env, account, save, publish, page } = setup(t)
  const owner = await account(1)
  const calendar = 'https://www.history.com/this-day-in-history/november-10/shipwreck'
  const id = await save(owner, calendar)
  const queue = async () => {
    const response = await worker.fetch(request('/api/verify?source=guest&q=Fitzgerald'), env)
    assert.equal(response.status, 200)
    return (await response.json()).items
  }
  page(calendar, 'On November 10, 1975, the Edmund Fitzgerald sinks a fishing boat.')
  assert.equal((await publish(owner, id)).status, 422)
  page(calendar, 'On November 10, 1975, the S.S. Edmund Fitzgerald sinks in Lake Superior.')
  const result = await publish(owner, id)
  assert.equal(result.status, 200)
  assert.equal((await result.json()).source, calendar)
  const [job] = await queue()
  assert.equal(job.status, 'checked')
  assert.equal(job.evidence.href, '/wrecks/' + slug + '#guest-evidence')
  for (const secret of [id, calendar, '1975-11-10', summary]) assert(!JSON.stringify(job).includes(secret))
  assert.equal((await publish(owner, id, 'withdraw')).status, 200)
  assert.deepEqual(await queue(), [])
})

const danfs = 'https://www.history.navy.mil/research/histories/ship-histories/danfs/e/edmund-fitzgerald.html'
const legacy = danfs.replace('/research/', '/content/history/nhhc/research/')
const noaa = 'https://sanctuaries.noaa.gov/whalingfleet/edmund_fitzgerald_shipwreck.html'
const historyPage = (text, title = 'Edmund Fitzgerald', metadata = '') =>
  '<html><head><title>' + title + '</title>' + metadata + '</head><body><main><p>' +
  text + '</p></main></body></html>'

test('named ship histories without canonical links still require independent prose and publisher families', async t => {
  const { pages, account, save, publish, calls, evidence, db } = setup(t)
  const a = await account(1), b = await account(2)
  const passive = 'On the 10th of November 1975, S.S. Edmund Fitzgerald is sunk in a storm.'
  pages.set(danfs, historyPage(passive, 'Edmund Fitzgerald | Naval History'))
  pages.set(legacy, historyPage(conflict))
  pages.set(noaa, historyPage(second))
  const one = await save(a, danfs)
  const two = await save(b, legacy)
  const three = await save(b, noaa)
  assert.equal((await publish(a, one)).status, 200)
  assert.equal((await publish(b, two)).status, 409)
  const result = await publish(b, three)
  assert.equal(result.status, 200)
  assert.deepEqual((await evidence()).map(r => [r.source, r.day, r.status]), [
    ['https://sanctuaries.noaa.gov/', '1975-11-10', 'corroborated'],
    [danfs, '1975-11-10', 'corroborated'],
  ])
  assert.deepEqual(calls, [danfs, legacy, noaa])
  assert.equal(db.prepare('SELECT family FROM donation_publications WHERE receipt=?').get(one).family, 'history.navy.mil')
  await publish(a, one, 'withdraw')
  await publish(b, three, 'withdraw')
  assert.equal((await (await publish(b, two)).json()).source, 'https://www.history.navy.mil/')
})

test('missing metadata exception cannot override conflicting addresses, page identity, or editorial checks', async t => {
  const { pages, account, save, publish, evidence } = setup(t)
  const owner = await account(1)
  const id = await save(owner)
  const valid = historyPage(first, 'The loss of the Edmund Fitzgerald')
  for (const html of [
    valid.replace('</head>', '<link rel="canonical" href="' + other + '"></head>'),
    valid.replace('</head>', '<link rel="alternate CANONICAL" href="' + other + '"></head>'),
    valid.replace('</head>', '<link rel="canonical"></head>'),
    valid.replace('</head>', '<meta property="og:url" content="' + other + '"></head>'),
    valid.replace('</head>', ('<link rel="canonical" href="' + article + '">').repeat(2) + '</head>'),
    valid.replace('</head>', '<title>Second page</title></head>'),
    valid.replace('</body></html>', ''), historyPage(first, 'Edmund Fitzgeraldson'),
    valid.replace('</head>', '<meta http-equiv="refresh" content="0"></head>'),
    valid.replace('<body>', '').replace('</body>', '<body></body>'),
    historyPage(first, 'Page not found | Edmund Fitzgerald'), historyPage(first, 'Ship History'),
    historyPage('She sank on 10 November 1975.'), historyPage('Edmund Fitzgerald. She sank on 10 November 1975.'),
    historyPage('Edmund Fitzgerald sank.', first), valid.replace('<main>', '<main hidden>'),
    valid.replace('<main>', '<main class="reader-comments">'),
    valid.replace('<main>', '<main><p>Based on the account in a local paper.</p>'),
    valid.replace('<main>', '<main><blockquote>'),
  ]) {
    pages.set(article, html)
    assert.equal((await publish(owner, id)).status, 422, html)
  }
  for (const url of [other, third, article.replace('/articles/', '/unlisted/'), danfs.replace('edmund-', 'another-')]) {
    pages.set(url, valid)
    assert.equal((await publish(owner, await save(owner, url))).status, 422, url)
  }
  assert.deepEqual(await evidence(), [])
  pages.set(article, valid)
  assert.equal((await publish(owner, id)).status, 200)
})

test('passive and historical present normalize only an explicit subject and a single full date', async t => {
  const { page, publish, account, save } = setup(t)
  const owner = await account(1)
  for (const [predicate, text] of [
    ['sinking', 'On 10 November 1975, the Edmund Fitzgerald sinks.'],
    ['sinking', 'Edmund Fitzgerald was sent to the bottom on 10 November 1975.'],
    ['sinking', 'Edmund Fitzgerald founders in Lake Superior on November 10, 1975.'],
    ['sinking', 'The Edmund Fitzgerald was sunk on the 10th of November 1975.'],
    ['grounding', 'Edmund Fitzgerald runs aground on 10 November 1975.'],
    ['grounding', 'Edmund Fitzgerald goes aground on 10 November 1975.'],
    ['grounding', 'Edmund Fitzgerald was driven aground on 10 November 1975.'],
    ['abandonment', 'Edmund Fitzgerald is abandoned on 10 November 1975.'],
    ['collision', 'Edmund Fitzgerald is rammed on 10 November 1975.'],
    ['fire', 'On November 10, 1975, Edmund Fitzgerald catches fire in Lake Superior.'],
  ]) {
    page(article, text)
    const id = await save(owner)
    const result = await publish(owner, id)
    assert.equal(result.status, 200, text + ' ' + await result.clone().text())
    const item = await result.json()
    assert.equal(item.predicate, predicate, text)
    assert.equal(item.day, '1975-11-10', text)
    await publish(owner, id, 'withdraw')
  }
})

test('unresolved subjects, competing days, denials, attribution and aliases veto even a favorable sentence', async t => {
  const { page, publish, account, save, evidence } = setup(t)
  const owner = await account(1), id = await save(owner)
  for (const text of [
    'On 10 November 1975, Edmund Fitzgerald sinks two vessels.',
    'On 10 November 1975, Edmund Fitzgerald goes down in history.',
    'Edmund Fitzgerald is sunk in an exercise on 10 November 1975.',
    'On 10 November 1975, Edmund Fitzgerald sinks the steamer.',
    'On 10 November 1975, Edmund Fitzgerald watches as she sinks.',
    'On 10 November 1975, Edmund Fitzgerald II is sunk.',
    'On 10 November 1975, Edmund Fitzgerald and her escort are sunk.',
    'Edmund Fitzgerald is not sunk on the 10th of November 1975.',
    'Edmund Fitzgerald is sunk on 10-11 November 1975.',
    'Edmund Fitzgerald is sunk on the 31st of November 1975.',
    'Edmund Fitzgerald may have been sunk on the 10th of November 1975.',
    'Edmund Fitzgerald is sunk by HMS Example on 10 November 1975, or so they say.',
    '“Edmund Fitzgerald is sunk on 10 November 1975.”',
    'The log says Edmund Fitzgerald is sunk on 10 November 1975.',
    first + '</p><p>Edmund Fitzgerald did not sink that day.',
    first + '</p><p>She sank on 11 November 1975.',
    first + '</p><p>The sinking took place on 11 November 1975.',
    first + '</p><p>The correct date was 11 November 1975.',
    'Edmund Fitzgerald is sunk by 10 November 1975.',
    'Edmund Fitzgerald was sunk around November 10, 1975.',
    'Edmund Fitzgerald was sunk on approximately 10 November 1975.',
    first + '</p><p>The ship was actually sunk the next day.',
    first + '</p><p>Edmund Fitzgerald reportedly sank on 11 November 1975.',
    first + '</p><aside>' + conflict + '</aside>',
    first + '</p><p>Edmund Fitzgerald was sunk on 10 November 1975 or 11 November 1975.',
  ]) {
    page(article, text)
    assert.equal((await publish(owner, id)).status, 422, text)
  }
  assert.deepEqual(await evidence(), [])
})

test('a historical present rewrite cannot count as an independent copy', async t => {
  const { account, save, publish, page } = setup(t)
  const a = await account(1), b = await account(2)
  page(other, first.replace('sank', 'sinks').replace('10 November', 'the 10th of November'))
  assert.equal((await publish(a, await save(a))).status, 200)
  assert.equal((await publish(b, await save(b, other))).status, 409)
})

test('conflicting naval prefixes and catalog aliases cannot establish identity', async t => {
  const { env, page, account, save, publish, calls } = setup(t)
  const owner = await account(1)
  const id = await save(owner, article, true, 'ship/hms-audacious-1914')
  page(article, 'USS Audacious is sunk on 27 October 1914.')
  assert.equal((await publish(owner, id)).status, 422)
  page(article, 'H.M.S. Audacious is sunk on 27 October 1914.')
  assert.equal((await publish(owner, id)).status, 200)
  env.CATALOG.db.exec(`INSERT INTO wrecks VALUES (
    'different-ship', 'Different Ship', 1975, 'Great Lakes', 'Freighter', 'different ship',
    '{"aliases":["SS Edmund Fitzgerald"],"sources":[]}')`)
  assert.equal((await publish(owner, await save(owner))).status, 422)
  assert.deepEqual(calls, [article, article])
})

test('only DANFS accepts the dotted archive filename and retains an approved public path', async t => {
  const { pages, account, save, publish, calls } = setup(t)
  const owner = await account(1)
  const url = danfs.replace('edmund-fitzgerald', 'edmund.fitzgerald')
  const unrelated = url.replace('www.history.navy.mil', 'www.nps.gov')
  for (const u of [url, unrelated]) pages.set(u, historyPage(first))
  assert.equal((await publish(owner, await save(owner, unrelated))).status, 422)
  const result = await publish(owner, await save(owner, url))
  assert.equal(result.status, 200)
  assert.equal((await result.json()).source, url)
  assert.deepEqual(calls, [url])
})
