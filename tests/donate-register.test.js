import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import worker, { digest } from '../worker/index.js'
import { registerSource, readRegister, diaryHost, listHost } from '../worker/donate/register.js'
import { ships } from '../worker/impact/questions.js'
import { dateFamily } from '../open/archive/date-source.mjs'
import { publisherSeries } from '../worker/peer.js'
import { fixture, request, seed } from './staging-fixture.js'

const slug = 'robert-morris-1917-866e7e0a5cbf'
const ship = ships.get(slug)
const list = ship.sources.list.url
const diary = ship.sources.check.url
const listed = 'ROBERT MORRIS, a 146-gross-ton vessel, sank on 1917-11-20 after a submarine used bombs.'
const observed = 'On 1917-11-20, U-90 stopped ROBERT MORRIS before sinking it with a demolition charge.'

test('separate permanent citation policy rejects paths, link secrets and third-party collections', () => {
  for (const url of [list, diary, 'https://www.nps.gov/articles/auth-private.htm',
    'https://www.nps.gov/articles/ship.htm?', 'https://www.nps.gov/articles/ship.htm#foo',
    'https://user@www.noaa.gov/', 'https://www.noaa.gov:443/', 'https://www.noaa.gov/./',
    'https://monitor.noaa.gov/obxtrail/?id=1', 'https://www.nps.gov/articles/shipwreck-123.htm'])
    assert.equal(dateFamily(url), undefined, url)
  for (const url of ['https://www.nps.gov/articles/edmund-fitzgerald.htm', 'https://monitor.noaa.gov/obxtrail/',
    'https://history.navy.mil/', 'https://www.canada.ca/', 'https://www.noaa.gov/'])
    assert.equal(dateFamily(url), publisherSeries(new URL(url).hostname))
})

test('a loss-list fingerprint or diary anchor binds one vessel and day to one reviewed edition', async () => {
  assert.equal(registerSource(slug, list), listHost)
  assert.equal(registerSource(slug, diary), diaryHost)
  for (const [url, text] of [[list, listed], [diary, observed]]) {
    assert.equal((await readRegister(ship, url, text, digest)).day, '1917-11-20')
    for (const changed of [text + ' The next day.', text + ' 1917-11-21.', text.replace('-20', '-21'),
      text.replace('ROBERT MORRIS', 'ROBERT'), text.replace('1917-', '1918-'), 'Probably ' + text])
      assert.equal(await readRegister(ship, url, changed, digest), undefined)
    assert.equal(await readRegister(ship, url + '#copy', text, digest), undefined)
  }
  for (const changed of [listed.replace('146', '147'), listed.replace('bombs', 'gunfire'), listed.replace('gross', 'net')])
    assert.equal(await readRegister(ship, list, changed, digest), undefined)
  assert.equal(await readRegister(ship, diary, observed.replace('demolition charge', 'gunfire'), digest), undefined)
  const laconia = ships.get('laconia-1917-12ea1c12c20f')
  assert.equal(await readRegister(laconia, laconia.sources.list.url,
    'Laconia, 18099 GRT, sank on 1917-02-25 after a torpedo hit.', digest), undefined)
  assert.equal(registerSource(laconia.slug, laconia.sources.check.url), undefined)
})

test('an empty ledger assigns a register then a blind diary, respects ownership, withdrawal and rights', async t => {
  const env = fixture()
  env.PACKED = false
  const db = env.CATALOG.db
  db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  db.prepare('INSERT INTO wrecks VALUES(?,?,?,?,?,?,?)').run(slug, ship.name, ship.year, '', 'schooner',
    'robert morris', JSON.stringify({ sources: [{ id: 'ukho', name: ship.name, date: ship.day }], possible: ['another'] }))
  t.after(() => { db.close(); env.DB.db.close() })
  const call = async (path, body, actor, expected = 200) => {
    const response = await worker.fetch(request('/api/' + path, actor, body), env)
    const data = await response.json()
    assert.equal(response.status, expected, JSON.stringify(data))
    return data
  }
  const grant = async () => {
    const result = await call('donate/start', { target: 'verify/next' }, {}, 201)
    assert.equal(result.task.slug, slug)
    assert.doesNotMatch(JSON.stringify(result.task), /1917-11|demolition charge|profile|context/)
    return result
  }
  const submit = async ({ key, task }, summary, actor, expected = 200) => {
    const filed = await call('donate/file', {
      url: task.source, outcome: 'lead', locator: 'Entry for the schooner', summary,
    }, { authorization: 'Bearer ' + key }, 201)
    const id = filed.receipt.split('/').at(-1)
    await call('donate/claim', { id, claimCode: filed.claimCode, keepReport: true }, actor)
    const reading = await call('donate/publish', { id, action: 'publish' }, actor, expected)
    return { id, reading }
  }
  const a = await seed(env, 1)
  const b = await seed(env, 2)
  const first = await grant()
  assert.match(first.task.source, /AttackedMNDate1917/)
  const entry = await submit(first, listed, a)
  assert.equal(entry.reading.status, 'reported')
  await call('open/dates/choice', { id: entry.id }, a, 404)
  const second = await grant()
  assert.equal(second.task.source, diary)
  assert.deepEqual(second.task.excludePublishers, [listHost])
  await submit(second, observed, a, 409)
  const other = await submit(await grant(), observed, b)
  assert.equal(other.reading.status, 'corroborated')
  const next = await call('donate/start', { target: 'verify/next' }, {}, 201)
  assert.notEqual(next.task.slug, slug)
  await call('donate/publish', { id: entry.id, action: 'withdraw' }, a)
  assert.equal((await call('donate/publish', { id: other.id, action: 'status' }, b)).status, 'reported')
  assert.equal((await grant()).task.source, first.task.source)
  await call('donate/forget', { id: other.id }, b)
  assert.deepEqual((await call('donate/evidence?slug=' + slug)).evidence, [])
})

test('revised entries and reprints keep one vote, even with separate rescue questions', async () => {
  const revised = 'https://www.naval-history.net/WW1NavyBritishShips-Locations10AttackedMNDate1917.htm'
  const summary = 'Robert Morris (146 GRT) sank on 1917-11-20 after bombs were used. The crew’s fate is unclear.'
  for (const url of [revised, revised.replace('www.', ''), list]) {
    assert.equal(registerSource(slug, url), listHost)
    assert.equal((await readRegister(ship, url, summary, digest)).day, ship.day)
    assert.equal(await readRegister(ship, url, summary + ' The crew disputed the date.', digest), undefined)
  }
  assert.equal(registerSource(slug, revised.replace('1917', '1916')), undefined)
  const mirren = ships.get('saint-mirren-1917-c21655170585')
  const detail = 'Saint Mirren sank on 1917-05-26. The list gives 39 shells. It does not specify how many hit.'
  assert.equal((await readRegister(mirren, mirren.sources.check.url, detail, digest)).day, '1917-05-26')
  assert.equal(await readRegister(mirren, mirren.sources.check.url, detail.replace('sank', 'did not sink'), digest), undefined)
  const rowanmore = ships.get('rowanmore-1916-eb0b4232d44f')
  const text = 'Rowanmore sank on 1916-10-26. The engine room was hit. Hours later the crew saw the ship go down.'
  assert.equal((await readRegister(rowanmore, rowanmore.sources.check.url, text, digest)).day, '1916-10-26')
  assert.equal(await readRegister(rowanmore, rowanmore.sources.check.url, text.replace('Hours later', 'A day later'), digest), undefined)
})

test('reviewed scans bind the exact page, subject, event, and date and reject changes to the document', async t => {
  const { scans, scanSource, matchesScan, checkedPDF } = await import('../worker/donate/scans.js')
  const reports = [
    ['Thistlemor foundered on 1909-12-03.', 'Court finding, page 1'],
    ['Heathfield stranded on 1910-10-13.', 'Page 2, question 2'],
    ['Flora Ross, 134 net tons, grounded on 1890-11-06.', 'Printed page 11, row 483'],
  ]
  for (const [i, s] of scans.entries()) {
    const [summary, locator] = reports[i]
    const task = { name: s.name, year: Number(s.day.slice(0, 4)) }
    assert.ok(matchesScan(s, task, summary, locator))
    assert.equal(scanSource(s.slug, s.url + '#page=99'), undefined)
    assert.equal(scanSource(s.slug, s.url + '?tracking'), undefined)
    assert.equal(dateFamily(s.url), undefined)
    for (const change of ['Possibly ' + summary, summary.replace(s.day, '1909-12-02'), summary.replace(new RegExp(s.name, 'i'), 'Other')])
      assert.ok(!matchesScan(s, task, change, locator))
    assert.ok(!matchesScan(s, task, summary, 'Page 12'))
  }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, settings) => {
    calls.push(url)
    assert.equal(settings.redirect, 'manual')
    if (url.startsWith('https://archive.org/'))
      return Response.redirect('https://example.org/items/HECCR1890/1890.pdf')
    return new Response('Changed', { headers: { 'content-type': 'application/pdf' } })
  })
  for (const scan of scans) assert.equal(await checkedPDF(scan), false)
  assert.deepEqual(calls, scans.map(s => s.url))
})
