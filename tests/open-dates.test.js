import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { DomUtils, parseDocument } from 'htmlparser2'
import { dateChoice } from '../public/donate/date-choice.js'
import app from '../worker/index.js'
import { reviewDonations } from '../worker/donate/review.js'
import { fixture, request, seed } from './staging-fixture.js'

const slug = 'edmund-fitzgerald-1975'
const article = 'https://www.nps.gov/articles/edmund-fitzgerald.htm'
const second = 'https://www.noaa.gov/history/lake-superior'
const root = 'https://www.noaa.gov/'
const nps = { url: article, family: 'www.nps.gov' }
const noaa = { url: root, family: 'noaa.gov' }
const firstText = 'Edmund Fitzgerald sank on 10 November 1975 in Lake Superior.'
const otherText = 'On November 10, 1975, the Edmund Fitzgerald foundered under heavy seas near Whitefish Bay.'
const feed = '/api/open/dates'
const choice = feed + '/choice'
const day = '1975-11-10'
const empty = { schema: 1, dates: [] }

function entry(status, sources, value = day, field = 'sinking.date') {
  const id = createHash('sha256').update(JSON.stringify([slug, field, value])).digest('hex')
  return { id, slug, field, value, status, sources }
}

function setup(t) {
  const env = fixture()
  env.PACKED = false
  const db = env.DB.db
  db.exec(readFileSync('worker/open-dates.sql', 'utf8'))
  env.CATALOG.db.exec(readFileSync('catalog/fixture.sql', 'utf8'))
  t.after(() => {
    db.close()
    env.CATALOG.db.close()
  })
  const pages = new Map()
  t.mock.method(globalThis, 'fetch', async url => {
    assert(pages.has(url), 'Unexpected publisher request')
    return new Response(`<html><head><link rel="canonical" href="${url}"></head>
      <body><main><p>${pages.get(url)}</p></main></body></html>`, { headers: { 'Content-Type': 'text/html' } })
  })
  async function api(path, body, headers, status = 200) {
    const res = await app.fetch(request(path, headers, body), env)
    const result = await res.json()
    assert.equal(res.status, status, path + ' ' + JSON.stringify(result))
    if (path.startsWith(feed)) assert.match(res.headers.get('cache-control'), /no-store/)
    return result
  }
  async function save(index, url = article, text = firstText) {
    const owner = await seed(env, index)
    const grant = await api('/api/donate/start', { target: 'ship/' + slug }, {}, 201)
    const agent = { authorization: 'Bearer ' + grant.key }
    const { receipt, claimCode } = await api('/api/donate/file', {
      outcome: 'lead', url, summary: 'Private research notes about another date.', locator: 'Private page number',
    }, agent, 201)
    const id = receipt.split('/').at(-1)
    await api('/api/donate/claim', { id, claimCode, keepReport: true }, owner)
    pages.set(url, text)
    const publish = (action = 'publish') => api('/api/donate/publish', { id, action }, owner)
    const preview = () => api(choice, { id }, owner)
    const decide = async (release = true) => {
      const { version, license, fact } = await preview()
      return api(choice, { id, version, license, fact, release }, owner)
    }
    return { id, owner, agent, publish, preview, decide }
  }
  return { env, db, api, save, dates: () => api(feed) }
}

test('only a same-origin owner can release the exact public preview of a saved, published date', async t => {
  const { env, api, save, dates } = setup(t)
  const { id, owner, agent, publish, preview } = await save(1, second, otherText)
  await api(choice, { id }, owner, 404)
  await publish()
  const info = await preview()
  assert.match(info.fact, /^[a-f0-9]{64}$/)
  assert.deepEqual(info, {
    license: 'CC0-1.0', version: 0, released: false, fact: info.fact, ship: 'Edmund Fitzgerald',
    slug, predicate: 'sinking', day, source: root, family: 'noaa.gov',
  })
  const body = { id, license: info.license, fact: info.fact, version: 0, release: true }
  for (const headers of [{}, agent, { ...owner, ...agent }]) await api(choice, body, headers, 401)
  await api(choice, body, await seed(env, 2), 404)
  await api(choice, body, { ...owner, origin: 'https://elsewhere.invalid' }, 403)
  await api(choice, body, { ...owner, 'sec-fetch-site': 'cross-site' }, 403)
  for (const change of [{ license: 'CC-BY' }, { release: 1 }, { version: -1 }, { fact: undefined }, { url: second }])
    await api(choice, { ...body, ...change }, owner, 400)
  await api(choice, { ...body, fact: 'a'.repeat(64) }, owner, 409)
  await api(choice + '?id=x', body, owner, 400)
  await api(choice, undefined, owner, 405)
  await api(feed, body, owner, 405)
  await api(feed + '?id=x', undefined, owner, 400)
  assert.deepEqual(await dates(), empty)
  const result = await api(choice, body, owner)
  assert.deepEqual(result, { ...info, released: true, version: 1 })
  assert.deepEqual(await dates(), { schema: 1, dates: [entry('checked', [noaa])] })
  assert.deepEqual(await api('/api/open'), { schema: 1, claims: [] })
  assert.equal(globalThis.fetch.mock.callCount(), 1)
})

test('only released families count and stopping export leaves the site unchanged', async t => {
  const { save, dates, api } = setup(t)
  const a = await save(1), b = await save(2, second, otherText)
  await a.publish()
  await b.publish()
  const site = await a.publish('status')
  assert.equal(site.status, 'corroborated')
  assert.deepEqual(await dates(), empty)
  const { fact, license } = await a.decide()
  const single = { schema: 1, dates: [entry('checked', [nps])] }
  assert.deepEqual(await dates(), single)
  await b.decide()
  assert.deepEqual(await dates(), { schema: 1, dates: [entry('corroborated', [noaa, nps])] })
  await b.decide(false)
  assert.deepEqual(await dates(), single)
  assert.deepEqual(await a.publish('status'), site)
  await a.decide(false)
  await api(choice, { id: a.id, fact, license, version: 0, release: true }, a.owner, 409)
  assert.deepEqual(await dates(), empty)
  assert.deepEqual(await a.publish('status'), site)
  const saved = await api('/api/donate/saved', { id: a.id }, a.owner)
  assert.equal(saved.publication.status, 'corroborated')
})

test('a private disagreement cannot change open status, withdrawal removes only its vote', async t => {
  const { save, dates, api } = setup(t)
  const a = await save(1), b = await save(2, second, otherText.replace('10,', '11,'))
  await a.publish()
  assert.equal((await b.publish()).status, 'disputed')
  await a.decide()
  const single = { schema: 1, dates: [entry('checked', [nps])] }
  assert.deepEqual(await dates(), single)
  await b.decide()
  const entries = [entry('disputed', [nps]), entry('disputed', [noaa], '1975-11-11')]
  assert.deepEqual(await dates(), { schema: 1, dates: entries.sort((a, b) => a.id.localeCompare(b.id)) })
  await b.publish('withdraw')
  await api(choice, { id: b.id }, b.owner, 404)
  assert.deepEqual(await dates(), single)
  await api('/api/donate/forget', { id: a.id }, a.owner)
  assert.deepEqual(await dates(), empty)
  await api(choice, { id: a.id }, a.owner, 404)
})

test('different events stay independent and operator dismissal immediately removes the date', async t => {
  const { env, save, dates, api } = setup(t)
  const a = await save(1)
  const b = await save(2, second, 'Edmund Fitzgerald ran aground on 9 November 1975 in Lake Superior.')
  for (const item of [a, b]) {
    await item.publish()
    await item.decide()
  }
  const entries = [entry('checked', [nps]), entry('checked', [noaa], '1975-11-09', 'grounding.date')]
  assert.deepEqual(await dates(), { schema: 1, dates: entries.sort((a, b) => a.id.localeCompare(b.id)) })
  const decision = request('/ops/donations', {}, { id: a.id, decision: 'dismiss' })
  assert.equal((await reviewDonations(decision, env, 'operator')).status, 200)
  await api(choice, { id: a.id }, a.owner, 404)
  assert.deepEqual(await dates(), { schema: 1, dates: [entry('checked', [noaa], '1975-11-09', 'grounding.date')] })
})

test('stale previews, invalid citations, family mismatches and corrupt publications fail closed', async t => {
  const { db, env, save, api, dates } = setup(t)
  const a = await save(1)
  await a.publish()
  const { fact, license } = await a.decide()
  for (const [field, value] of [
    ['source', article + '?private=1'], ['source', 'http://www.nps.gov/'], ['source', ''],
    ['source', 'https://example.org/'], ['family', ''], ['family', 'noaa.gov'],
    ['day', '1976-02-29'], ['slug', 'missing-1975'], ['published', 999999999999999],
  ]) {
    db.exec('SAVEPOINT invalid')
    db.prepare(`UPDATE donation_publications SET ${field}=?`).run(value)
    assert.deepEqual(await dates(), empty)
    await api(choice, { id: a.id }, a.owner, 404)
    db.exec('ROLLBACK TO invalid; RELEASE invalid')
  }
  db.exec("UPDATE donation_publications SET day='1975-11-11'")
  assert.deepEqual(await dates(), empty)
  assert.equal((await a.preview()).released, false)
  await api(choice, { id: a.id, version: 1, fact, license, release: true }, a.owner, 409)
  db.exec("UPDATE donation_publications SET day='1975-11-10'")
  env.CATALOG.db.prepare('UPDATE wrecks SET year=1976 WHERE slug=?').run(slug)
  assert.deepEqual(await dates(), empty)
  await api(choice, { id: a.id }, a.owner, 404)
})

test('packed catalog lookups require an exact unambiguous ship and a valid calendar date', async t => {
  const { db, env, save, api, dates } = setup(t)
  const a = await save(1)
  await a.publish()
  await a.decide()
  env.PACKED = true
  const catalog = env.CATALOG.db
  catalog.exec('CREATE TABLE blocks(hi TEXT PRIMARY KEY,payload TEXT NOT NULL) WITHOUT ROWID')
  const update = (key, year, details) => catalog.prepare('INSERT OR REPLACE INTO blocks VALUES (?,?)')
    .run('s|z', JSON.stringify([[key, 'Edmund Fitzgerald', year, '', '', '', details]]))
  update(slug, 1975, {})
  assert.deepEqual(await dates(), { schema: 1, dates: [entry('checked', [nps])] })
  for (const args of [['other', 1975, {}], [slug, 1975, { redirect: 'other' }],
    [slug, 1975, { possible: ['other'] }], [slug, 1974, {}]]) {
    update(...args)
    assert.deepEqual(await dates(), empty)
    await api(choice, { id: a.id }, a.owner, 404)
  }
  db.exec('PRAGMA ignore_check_constraints=ON')
  for (const value of ['1975-02-29', '1975-13-01', '1975-01-00', '1975-1-2', '1499-12-31', '2100-01-01']) {
    update(slug, Number(value.slice(0, 4)), {})
    db.prepare('UPDATE donation_publications SET day=?').run(value)
    await api(choice, { id: a.id }, a.owner, 404)
  }
})

test('two decisions for the same revision cannot both win', async t => {
  const { env, save, dates } = setup(t)
  const a = await save(1)
  await a.publish()
  const { fact, version, license } = await a.preview()
  const send = release => app.fetch(request(choice, a.owner, { id: a.id, fact, license, version, release }), env)
  const responses = await Promise.all([send(true), send(false)])
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 409])
  const current = await a.preview()
  assert.equal(current.version, 1)
  assert.equal(current.released, responses[0].ok)
  assert.equal((await dates()).dates.length, Number(current.released))
})

test('a concurrent removal or projection change between validation and write blocks release', async t => {
  const { env, db, save, api, dates } = setup(t)
  const a = await save(1)
  await a.publish()
  const { fact, version, license } = await a.preview()
  const prepare = env.DB.prepare.bind(env.DB)
  let mutation
  t.mock.method(env.DB, 'prepare', sql => {
    if (sql.includes('INSERT INTO open_date_choices')) db.exec(mutation)
    return prepare(sql)
  })
  for (mutation of [
    'UPDATE donation_runs SET keep_report=0', "UPDATE donation_runs SET reviewed='dismiss'",
    'UPDATE donation_publications SET withdrawn=1', "UPDATE donation_publications SET day='1975-11-11'",
    "UPDATE donation_publications SET source='https://www.noaa.gov/',family='noaa.gov'",
  ]) {
    db.exec('SAVEPOINT race')
    await api(choice, { id: a.id, fact, version, license, release: true }, a.owner, 409)
    assert.equal(db.prepare('SELECT count(*) n FROM open_date_choices').get().n, 0)
    assert.deepEqual(await dates(), empty)
    db.exec('ROLLBACK TO race; RELEASE race')
  }
})

test('legacy duplicates count once and conflicting readings from one family abstain', async t => {
  const { db, save, dates } = setup(t)
  const a = await save(1), b = await save(2, second, otherText)
  await a.publish()
  await a.decide()
  await b.publish()
  db.prepare('UPDATE donation_publications SET source=?,family=? WHERE receipt=?').run(article, nps.family, b.id)
  await b.decide()
  assert.deepEqual(await dates(), { schema: 1, dates: [entry('checked', [nps])] })
  db.prepare('UPDATE donation_publications SET day=? WHERE receipt=?').run('1975-11-11', b.id)
  await b.decide()
  assert.deepEqual(await dates(), empty)
  await b.decide(false)
  assert.deepEqual(await dates(), { schema: 1, dates: [entry('checked', [nps])] })
})

test('an oversized feed fails instead of silently dropping votes', async t => {
  const { db, save, api } = setup(t)
  const a = await save(1)
  await a.publish()
  await a.decide()
  db.exec(`
    WITH RECURSIVE ids(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM ids WHERE n<500)
    INSERT INTO donation_runs(id,proof,task,started,expires,submitted,outcome,owner,keep_report)
      SELECT printf('%032x',n),printf('%064x',n),task,started,expires,submitted,outcome,owner,1
      FROM ids CROSS JOIN donation_runs;
    INSERT INTO donation_publications
      SELECT r.id,p.slug,p.predicate,p.day,p.source,p.family,p.fingerprint,p.overlap,p.published,NULL
      FROM donation_runs r CROSS JOIN donation_publications p WHERE r.id!=p.receipt;
    INSERT INTO open_date_choices
      SELECT r.id,o.policy,o.fact,o.version,o.released,o.decided
      FROM donation_runs r CROSS JOIN open_date_choices o WHERE r.id!=o.receipt;
  `)
  await api(feed, undefined, undefined, 503)
})

test('the archive control displays the public citation before a separate unticked confirmation', async t => {
  const { env, save, dates } = setup(t)
  const { id, owner, publish } = await save(1, second, otherText)
  await publish()
  // Route the UI straight to the local Worker. Simulate only checkbox
  // validity and focus, using the control's rendered markup for everything else.
  globalThis.fetch.mock.mockImplementation((path, options) => {
    assert.equal(path, choice)
    return app.fetch(request(path, owner, JSON.parse(options.body)), env)
  })
  const box = {
    set innerHTML(html) {
      this.doc = parseDocument(html)
      const input = this.querySelector('input')
      if (input) {
        assert.equal(input.attribs.type, 'checkbox')
        assert(!Object.hasOwn(input.attribs, 'checked'))
        input.reportValidity = () => !Object.hasOwn(input.attribs, 'required') || input.checked
        input.focus = () => {}
      }
      this.querySelector('button').focus = () => {}
    },
    querySelector(tag) { return DomUtils.getElementsByTagName(tag, this.doc)[0] },
  }
  await dateChoice(box, id)
  assert.equal(box.querySelector('code').textContent, root)
  assert.equal(box.querySelector('p').textContent, 'Edmund Fitzgerald · sinking · ' + day)
  assert.match(DomUtils.textContent(box.querySelector('label')), /CC0.*forever.*copies/)
  await box.querySelector('button').onclick()
  assert.deepEqual(await dates(), empty)
  box.querySelector('input').checked = true
  await box.querySelector('button').onclick()
  assert.deepEqual(await dates(), { schema: 1, dates: [entry('checked', [noaa])] })
  assert.equal(DomUtils.textContent(box.querySelector('button')), 'Stop future exports')
  await box.querySelector('button').onclick()
  assert.deepEqual(await dates(), empty)
  assert(!box.querySelector('input').checked)
})
