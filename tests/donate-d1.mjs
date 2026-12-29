// Run with ELS_RUNTIME_MODULES pointing at Wrangler's node_modules.
import { createHash, randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { reviewDonations } from '../worker/donate/review.js'
import { request } from './staging-fixture.js'
import { apply } from './google-d1.js'
const load = createRequire(import.meta.url)
const modules = process.env.ELS_RUNTIME_MODULES
const { Miniflare, convertV4MiniflareOptions } = load(resolve(modules, 'miniflare'))
const { buildSync } = load(resolve(modules, 'esbuild'))
const bundle = buildSync({
  entryPoints: ['worker/index.js'],
  bundle: true,
  format: 'esm',
  target: 'es2022',
  platform: 'browser',
  write: false,
})
const mf = new Miniflare(
  convertV4MiniflareOptions({
    host: '127.0.0.1',
    workers: [
      {
        modules: true,
        script: bundle.outputFiles[0].text,
        compatibilityDate: '2026-05-01',
        d1Databases: ['DB', 'CATALOG'],
        bindings: { WORLD_INDEX: '1' },
        outboundService(req) {
          assert.equal(req.url, 'https://www.nps.gov/articles/edmund-fitzgerald.htm')
          return new Response('<html><head><link rel="canonical" href="' + req.url + '"></head>' +
            '<body><main><p>Edmund Fitzgerald sank on 10 November 1975 in Lake Superior.</p></main></body></html>',
            { headers: { 'content-type': 'text/html' } })
        },
        serviceBindings: {
          ASSETS(req) {
            const path = new URL(req.url).pathname
            assert.match(path, /^\/histories\/data\/[0-9a-f]{2}\.json$/)
            return new Response(readFileSync('public' + path), { headers: { 'content-type': 'application/json' } })
          },
        },
      },
    ],
  }),
)
try {
  const db = await mf.getD1Database('DB')
  for (const name of ['schema', 'coast', 'research', 'accounts', 'donate/schema', 'impact/schema', 'donate/retention', 'open', 'donate/publication', 'open-dates']) await apply(db, 'worker/' + name + '.sql')
  const feed = await mf.dispatchFetch('https://everylostship.com/api/open')
  assert.deepEqual(await feed.json(), { schema: 1, claims: [] })
  const published = await mf.dispatchFetch('https://everylostship.com/api/donate/evidence?slug=edmund-fitzgerald-1975')
  assert.deepEqual((await published.json()).evidence, [])
  const catalog = await mf.getD1Database('CATALOG')
  await apply(catalog, 'catalog/world.sql')
  await catalog
    .prepare("INSERT INTO gazetteer VALUES ('gn-4151441','Cocoa Beach','US','FL','city',28.32,-80.61,11595)")
    .run()
  const origin = 'https://everylostship.com'
  const post = (action, body = {}, key) =>
    mf.dispatchFetch(origin + '/api/donate/' + action, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }) },
      body: JSON.stringify(body),
    })
  const ship = 'ship/heathfield-1910-e840d1e83880/'
  const resolved = ship + 'lead'
  const past = await mf.dispatchFetch(origin + '/api/donate/preview?target=' + resolved)
  assert.equal(past.status, 200)
  assert.equal((await past.json()).discovery.state, 'resolved')
  assert.equal((await post('start', { target: resolved })).status, 410)

  const target = ship + 'length'
  const preview = await mf.dispatchFetch(origin + '/api/donate/preview?target=' + target)
  assert.equal(preview.status, 200)
  const { task } = await preview.json()
  assert.equal(task.id, target)
  assert.match(task.question, /Heathfield/i)
  assert.equal((await post('start', { target: target + '/unknown' })).status, 404)
  assert.equal(await db.prepare('SELECT count(*) n FROM donation_runs').first('n'), 0)

  const secret = randomBytes(32).toString('hex')
  const ticket = createHash('sha256').update(secret).digest('hex').slice(0, 32)
  const start = await post('start', { target, ticket })
  assert.equal(start.status, 201)
  const issued = await start.json()
  assert.deepEqual(issued.task, task)
  const privateNote = {
    outcome: 'lead',
    url: 'https://www.nb.no/items/f2d4e496ea7a3c7fa87f1037d7eb5fc8?page=1',
    locator: 'Private page reference',
    summary: 'The test record mentions a shipyard. A second source is needed.',
  }
  const filed = await post('file', privateNote, issued.key)
  assert.equal(filed.status, 201)
  const { receipt, claimCode } = await filed.json()
  const receiptId = new URL(receipt).pathname.split('/').at(-1)
  const result = await mf.dispatchFetch(origin + '/api/donate/result', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ id: receiptId, secret }),
  })
  assert.equal(result.status, 200)
  assert.deepEqual(await result.json(), { ...privateNote, update: 'Awaiting review' })
  assert.equal(await db.prepare('SELECT owner FROM donation_runs WHERE id=?').bind(receiptId).first('owner'), null)
  const stage = async () => {
    const response = await mf.dispatchFetch(origin + '/api/donate/preview?target=' + target)
    return (await response.json()).discovery.state
  }
  assert.equal(await stage(), 'evidence')
  const shared = await (await mf.dispatchFetch(receipt)).text()
  assert(shared.includes(task.name))
  for (const privateValue of [issued.key, claimCode, secret, ticket, privateNote.url, privateNote.locator, privateNote.summary])
    assert(!shared.includes(privateValue), 'Private guest data appeared on a receipt')

  // The operator sees the selected question alongside the private report.
  const path = '/api/ops/donations'
  const queue = request(path)
  assert.equal((await reviewDonations(queue, { DB: db }, null)).status, 403)
  const { items } = await (await reviewDonations(queue, { DB: db }, 'operator')).json()
  assert.equal(items.length, 1)
  assert.equal(items[0].id, receiptId)
  assert.deepEqual(items[0].task, task)
  assert.equal(items[0].summary, privateNote.summary)
  const audit = readFileSync('worker/ops.sql', 'utf8').match(/CREATE TABLE IF NOT EXISTS ops_audit [^;]+;/)[0]
  await db.prepare(audit).run()
  const retain = request(path, {}, { id: items[0].id, decision: 'retain' })
  assert.equal((await reviewDonations(retain, { DB: db }, 'operator')).status, 200)
  assert.equal(await stage(), 'review')
  assert.equal(await (await mf.dispatchFetch(receipt)).text(), shared)
  console.log('PASS resolved preview, follow-up, private guest report and operator review on local D1')

  for (const id of ['story/gale/0', 'place/gn-4151441', 'question/cb-barge']) {
    const response = await mf.dispatchFetch(origin + '/api/donate/preview?target=' + id)
    assert.equal(response.status, 200, id)
    const { task: expected } = await response.json()
    assert.equal(expected.id, id)
    if (!id.startsWith('story/')) {
      assert.match(expected.profile, /^\/atlas\.html\?/)
      delete expected.profile
    }
    const grant = await post('start', { target: id })
    assert.equal(grant.status, 201, id)
    assert.deepEqual((await grant.json()).task, expected)
  }
  console.log('PASS investigation and atlas assignments, excluding map links from agent instructions')

  const grants = await Promise.all(
    Array.from({ length: 5 }, async () => {
      const res = await post('start')
      assert.equal(res.status, 201)
      return res.json()
    }),
  )
  assert.equal(new Set(grants.map((g) => g.task.id)).size, 5)
  const report = { outcome: 'unresolved', summary: 'Fixture report with no independent match.' }
  const file = () => post('file', report, grants[0].key)
  const pair = await Promise.all([file(), file()])
  assert.deepEqual(pair.map((r) => r.status).sort(), [200, 201])
  const first = await pair[0].json()
  assert.deepEqual(await pair[1].json(), first)
  assert.equal(
    (await post('file', { ...report, summary: 'Changed report on a repeated submission.' }, grants[0].key))
      .status,
    409,
  )
  const html = await (await mf.dispatchFetch(first.receipt)).text()
  assert(
    html.includes(grants[0].task.name) && !html.includes(first.claimCode) && !html.includes(report.summary),
  )
  console.log('PASS guest issuance, concurrent replay, conflict, anonymous receipt on local D1')

  const slug = 'saint-mirren-1917-c21655170585'
  const grant = () => post('start', { target:'impact/' + slug, share:true })
  const race = await Promise.all([grant(),grant()])
  assert.deepEqual(race.map(r=>r.status).sort(), [201,429])
  const author = await race.find(r=>r.ok).json()
  assert.equal(author.task.id, 'impact/' + slug)
  const read = (session,reading) => post('file',{
    outcome:'lead', url:session.task.source, locator:'Private locator',
    summary:'Private test report about 39 shells on the named vessel.',
    reading, share:true,
  },session.key)
  const upload = () => read(author,{method:'gunfire',day:'1917-05-26'})
  const filings = await Promise.all([upload(),upload()])
  assert.deepEqual(filings.map(r=>r.status).sort(), [200,201])
  assert.deepEqual(await filings[0].json(),await filings[1].json())
  const checkGrant = await (await post('start',{target:'impact',share:true})).json()
  assert.equal(checkGrant.task.id,author.task.id+'/check')
  const answer = await (await read(checkGrant,{method:'gunfire'})).json()
  assert.equal(answer.reading.sharedAtFiling,true)
  const totals = async () => (await (await mf.dispatchFetch(origin+'/api/impact')).json()).totals
  assert.equal((await totals()).added,1)
  const id = answer.receipt.split('/').at(-1)
  const person = randomBytes(16).toString('hex')
  const token = randomBytes(32).toString('hex')
  await db.prepare("INSERT INTO people(id,secret,alias,created) VALUES(?,?,'Test reader',1)").bind(person,person).run()
  await db.prepare('INSERT INTO google_accounts VALUES(?,?)').bind(person,person).run()
  await db.prepare('INSERT INTO web_sessions VALUES(?,?,?)').bind(createHash('sha256').update(token).digest('hex'),person,Date.now()+60000).run()
  const owner = (route, body) => mf.dispatchFetch(origin + '/api/' + route, {
    method: 'POST', headers: { origin, 'content-type': 'application/json', cookie: '__Host-els-session=' + token },
    body: JSON.stringify(body),
  })
  assert.equal((await owner('donate/claim', {id, claimCode:answer.claimCode})).status,200)
  const release = () => owner('open/choice', {id, version:0, license:'CC0-1.0', release:true})
  const attempts = await Promise.all([release(),release()])
  assert.deepEqual(attempts.map(r=>r.status).sort(), [200,409])
  const releasedClaims = async () => (await (await mf.dispatchFetch(origin+'/api/open')).json()).claims
  assert.deepEqual((await releasedClaims()).map(c=>c.status),['checked'])
  const remove = request(path,{}, {id,decision:'dismiss'})
  assert.equal((await reviewDonations(remove,{DB:db},'operator')).status,200)
  assert.deepEqual(await releasedClaims(),[])
  assert.equal((await totals()).added,0)
  assert.equal((await totals()).single,1)
  assert.equal(await db.prepare('SELECT count(*) n FROM impact_readings').first('n'),2)
  await apply(catalog, 'catalog/fixture.sql')
  const vessel = 'edmund-fitzgerald-1975'
  const guest = await (await post('start', {target:'ship/' + vessel})).json()
  const reportData = await (await post('file', {outcome:'lead',
    url:'https://www.nps.gov/articles/edmund-fitzgerald.htm', locator:'Page 2',
    summary:'A private report should never appear on the public record.'}, guest.key)).json()
  const item = reportData.receipt.split('/').at(-1)
  assert.equal((await owner('donate/claim', {id:item, claimCode:reportData.claimCode, keepReport:true})).status,200)
  const change = action => owner('donate/publish', {id:item, action})
  const live = async () => (await (await mf.dispatchFetch(origin+'/api/donate/evidence?slug='+vessel)).json()).evidence
  const response = await change('publish')
  assert.equal(response.status,200,await response.clone().text())
  assert.deepEqual((await live()).map(r=>r.day),['1975-11-10'])
  const verify = 'verify/' + vessel + '/sinking'
  const checks = await Promise.all([post('start', {target:verify}),post('start', {target:verify})])
  assert.deepEqual(checks.map(r => r.status).sort(), [201,429])
  const { task: verification } = await checks.find(r => r.status === 201).json()
  assert.deepEqual(verification.excludePublishers, ['www.nps.gov'])
  assert.doesNotMatch(JSON.stringify(verification), /1975-11-10|https:/)
  const releasedDates = async () => (await (await mf.dispatchFetch(origin+'/api/open/dates')).json()).dates
  assert.deepEqual(await releasedDates(), [])
  const decision = 'open/dates/choice'
  const { version, license, fact } = await (await owner(decision, {id:item})).json()
  const dedicate = () => owner(decision, {id:item,version,license,fact,release:true})
  assert.deepEqual((await Promise.all([dedicate(),dedicate()])).map(r => r.status).sort(), [200,409])
  assert.deepEqual((await releasedDates()).map(r => r.value), ['1975-11-10'])
  assert.equal((await change('withdraw')).status,200)
  assert.deepEqual(await releasedDates(), [])
  assert.equal((await post('start', {target:verify})).status,404)
  assert.deepEqual(await live(),[])
  console.log('PASS D1 opt-in race, removal, checked guest date and withdrawal')
  console.log('PASS exclusive impact grant, concurrent filing, independent support and correction on local D1')
  {
    const pageGrant = await post('start', {target:'folio/1906/14'})
    assert.equal(pageGrant.status,201)
    const grant = await pageGrant.json()
    const reading = {outcome:'lead',url:grant.task.source,locator:'PDF page 14',
      summary:'I read the printed net tonnage for one ship.',
      folio:{sha256:grant.task.sha256,rows:[['Sebago','tonnage.net','255']]}}
    const submitted = await post('file',reading,grant.key)
    assert.equal(submitted.status,201)
    assert.deepEqual((await submitted.json()).pageCheck,{matching:1,different:0,unchecked:0})
    assert.equal((await post('file',reading,grant.key)).status,200)
    console.log('PASS private page submission with a matching reference on local D1')
  }
} finally {
  await mf.dispose()
}
