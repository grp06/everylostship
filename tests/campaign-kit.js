import assert from 'node:assert/strict'
import { verifyCampaign } from '../ops/campaign-audit.mjs'
import { readFileSync } from 'node:fs'
import app from '../worker/release.js'
import { openIndex } from '../research/documents/local.js'
import { fixture, request, seed } from './staging-fixture.js'

// Real HTTP and both database bindings. Only upstream article bodies are supplied
// by the test. No location, date, credit, publisher or review label is injected.
export const cohort = JSON.parse(readFileSync('research/campaign/cohort.json'))
export const mexico = cohort.development[0],
  eastland = cohort.development[4]
export const paper = 'https://www.nps.gov/articles/vessel-grounding.htm'
export const first = 'On February 20, 1914, the schooner Mexico ran aground off the coast of County Wexford.'
export const second = 'The wooden schooner Mexico was stranded in County Wexford on 20 February 1914.'
export const alternative = 'On 21 February 1914 the Norwegian schooner Mexico ran ashore in County Kerry.'
export const journal = 'https://www.archives.gov/chicago/highlights/mexico'
export const estimate = 'https://www.noaa.gov/articles/a-loss'

export async function environment(t) {
  const env = fixture()
  const index = openIndex('index.sqlite')
  env.DOCUMENT_INDEX = index.binding
  const db = env.DB.db
  const rows = (sql, ...args) => db.prepare(sql).all(...args)
  const n = (table, where = '1', ...args) =>
    rows('select count(*) n from ' + table + ' where ' + where, ...args)[0].n
  const articles = new Map([
    [paper, first],
    [journal, second],
    [estimate, alternative],
  ])
  const html = (paragraph) =>
    new Response('<html><main><p>' + paragraph + '</p></main></html>', {
      headers: { 'content-type': 'text/html' },
    })
  const counts = {}
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = String(url)
    counts[path] = (counts[path] || 0) + 1
    const doc = articles.get(path)
    return typeof doc === 'function' ? doc(options) : doc ? html(doc) : new Response('', { status: 404 })
  })
  const verify = () => {
    assert.deepEqual(rows('PRAGMA foreign_key_check'), [])
    verifyCampaign(db)
    for (const table of ['recognition_dirty', 'recognition_refresh']) assert.equal(n(table), 0)
    for (const [left, right] of [
      ['recognition_entries', 'recognition_inputs'],
      ['recognition_inputs', 'recognition_entries'],
    ])
      assert.deepEqual(rows('select * from ' + left + ' except select * from ' + right), [])
    assert.deepEqual(
      rows(`SELECT person,item,rule,sum(total) FROM (
   SELECT person,item,rule,delta total FROM recognition_ledger UNION ALL
   SELECT person,item,rule,-points FROM recognition_awards) GROUP BY person,item,rule HAVING sum(total)<>0`),
      [],
    )
    assert.deepEqual(rows(`SELECT item FROM campaign_support EXCEPT SELECT note FROM campaign_work`), [])
    assert.deepEqual(
      rows(`SELECT note FROM campaign_public WHERE note NOT IN (SELECT id FROM coast_visible)`),
      [],
    )
    assert.deepEqual(
      rows(`SELECT f.item FROM campaign_fields f WHERE NOT EXISTS
    (SELECT 1 FROM campaign_public p JOIN json_each(p.claims) j WHERE p.note=f.item AND j.key=f.field AND j.value=f.value)`),
      [],
    )
    assert.deepEqual(
      rows(
        `SELECT item FROM recognition_awards WHERE slot GLOB 'campaign:*' EXCEPT SELECT item FROM campaign_winners`,
      ),
      [],
    )
    assert.deepEqual(
      rows(
        `SELECT item FROM campaign_winners EXCEPT SELECT item FROM recognition_awards WHERE slot GLOB 'campaign:*'`,
      ),
      [],
    )
  }
  t.after(() => {
    try {
      verify()
    } finally {
      db.close()
      env.CATALOG.db.close()
      index.db.close()
    }
  })
  const call = async (path, headers = {}, body, code = 200) => {
    if (!headers.authorization && !headers.cookie) headers = { 'x-stage-access': env.STAGE_KEY }
    const res = await app.fetch(request('/api/' + path, headers, body), env)
    const raw = await res.text()
    assert.equal(
      res.status,
      code,
      'HTTP ' + res.status + ' ' + path.split('?')[0] + ' ' + (res.status === code ? '' : raw.slice(0, 165)),
    )
    assert.match(res.headers.get('cache-control'), /no-store/)
    return JSON.parse(raw)
  }
  const owner = (i) => seed(env, i)
  const admin = await seed(env, 0, 'operator')
  const begin = async (auth, { key = mexico, share = true, limit = 1, ...opts } = {}) => {
    const session = await call(
      'campaign/start',
      auth,
      { ...(!opts.area ? { key } : {}), share, limit, ...opts },
      201,
    )
    const headers = { authorization: 'Bearer ' + session.key }
    const next = () => call('next', headers, {})
    const submit = (task, b, code = 200) =>
      call('campaign/file', headers, { ...task.file.required, ...b }, code)
    return { session, auth, headers, next, submit, stop: () => call('stop', auth, { id: session.id }) }
  }
  const task = async (auth, opts) => {
    const x = await begin(auth, opts)
    const plan = await x.next()
    assert.ok(plan.file)
    return { ...x, plan, file: (b, code) => x.submit(plan, b, code) }
  }
  const start = async (i, opts) => task(await owner(i), opts)
  const share = (auth, id, share, code) => call('campaign/share', auth, { id, share }, code)
  const review = (item, verdict, revision, reason, code = 200) =>
    call('ops/review', admin, { item, verdict, revision, reason, replacement: null }, code)
  const brief = (key = mexico) => call('campaign/brief?key=' + key)
  const awards = () =>
    rows("select rule,points,item from recognition_awards where slot GLOB 'campaign:*' order by slot").map(
      (r) => ({ ...r }),
    )
  return {
    env,
    db,
    articles,
    html,
    counts,
    rows,
    n,
    verify,
    call,
    owner,
    begin,
    task,
    start,
    share,
    review,
    brief,
    awards,
  }
}
export function quote(url = paper, excerpt = first, qualification = 'original') {
  return { url, excerpt, qualification }
}
export const claim = (record, name = 'grounding.date') => record.fields.find((f) => f.field === name)
