// Exercise the actual Worker entry point over read-only local SQLite.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { openIndex } from './local.js'
import { documentIndex } from '../../worker/document-index.js'
const { db, fetch } = openIndex(process.argv[2])
const request = (p, method = 'GET') => new Request(new URL(p, 'http://localhost'), { method })
let requests = 0
async function get(path, status = 200) {
  const response = await fetch(request(path))
  requests++
  assert.equal(response.status, status, path)
  const text = await response.text()
  assert.doesNotMatch(
    text,
    /"(?:coordinates|longitude|latitude|lat|lon|lng|excerpt|position|html|token|ocr_text)":/i,
  )
  if (status === 200)
    assert.equal(
      response.headers.get('cache-control'),
      path.startsWith('/api/opportunities/random') ? 'no-store' : 'public, max-age=300',
    )
  return JSON.parse(text)
}
async function collect(url, key) {
  const list = [],
    seen = new Set()
  while (url) {
    assert(!seen.has(url))
    seen.add(url)
    const response = await get(url)
    list.push(...response[key])
    url = response.next
  }
  return list
}
const query = (sql) => db.prepare(sql).all()
const single = (sql) => Object.values(db.prepare(sql).get())[0]
const doc = '/api/documents',
  jobs = '/api/opportunities'
assert.equal(await fetch(request('/api/documentsx')), null)
assert.equal((await documentIndex(request(doc), {})).status, 503)
assert.equal((await fetch(request(jobs, 'POST'))).status, 405)
assert.equal((await fetch(request(doc, 'HEAD'))).body, null)
assert.throws(() => db.exec('DELETE FROM subject WHERE id=-1'), /readonly/)
assert.deepEqual(query('PRAGMA foreign_key_check'), [])
assert.equal(single('PRAGMA integrity_check'), 'ok')
const m = await get(doc + '/manifest')
for (const [name, n] of Object.entries(m.counts)) {
  assert.match(name, /^[a-z_]+$/)
  assert.equal(single('SELECT count(*) FROM ' + name), n)
}
assert.equal(single('SELECT max(id) FROM opportunity'), m.counts.opportunity)
assert.equal(
  single(
    'SELECT count(*) FROM opportunity o WHERE NOT EXISTS(SELECT 1 FROM citation c WHERE c.subject=o.subject)',
  ),
  0,
)
assert.equal(
  single(
    "SELECT count(*) FROM document WHERE original NOT LIKE 'https://%' AND original NOT LIKE 'http://%'",
  ),
  0,
)
assert.equal(single("SELECT count(*) FROM interpretation WHERE certainty IN ('verified','confirmed')"), 0)
assert.equal(single("SELECT count(*) FROM citation WHERE basis='ocr_candidate' AND number IS NULL"), 0)
assert.equal(single("SELECT count(*) FROM opportunity WHERE key GLOB '*[^a-z0-9-]*'"), 0)
assert.equal(
  single(
    "SELECT count(*) FROM interpretation i JOIN citation c USING(subject) WHERE i.method='wrong_ship' AND c.basis='ocr_candidate'",
  ),
  0,
)
assert.equal(
  single(
    "SELECT count(*) FROM citation c JOIN edition e ON e.id=c.edition WHERE c.basis='register_candidate' AND e.rights IS NOT 'https://creativecommons.org/licenses/by-sa/4.0/'",
  ),
  0,
)
for (const path of [
  jobs + '?limit=25',
  jobs + '?page=2',
  jobs + '?priority=A&priority=B',
  jobs + '?from=2000&to=1999',
  jobs + '?difficulty=easy',
  jobs + '?country=GBR',
  jobs + '?type=other',
  jobs + '?vessel=%25',
  jobs + '?sort=year',
  doc + '?url=javascript:foo',
  doc + '?url=https://user:pass@invalid/',
  doc + '/return-1906?page=-1',
  doc + '?ship=x&url=y',
]) {
  await get(path, 400)
}
for (const path of [
  jobs + '/missing',
  doc + '/missing',
  doc + '/return-1906?page=0',
  doc + '/return-1906?page=9999',
  doc + '/return-1906?edition=unrelated',
  doc + '?url=https://invalid.test/',
  jobs + '/random?vessel=no-such-ship-43210',
]) {
  await get(path, 404)
}
const documents = await collect(doc + '?limit=50', 'documents')
assert.equal(new Set(documents.map((d) => d.id)).size, m.counts.document)
assert.equal(new Set(documents.map((d) => d.original)).size, documents.length)
const aliases = query(`SELECT original url,id FROM document UNION
  SELECT r.url,e.document id FROM representation r JOIN edition e ON e.id=r.edition`)
for (const { url, id } of aliases) {
  const match = await get(doc + '?url=' + encodeURIComponent(url))
  assert.equal(match.document.id, id)
  assert(match.credits[match.document.collection].license)
}
const sample = await get(doc + '/return-1906?page=14')
const page = sample.pages[0]
assert.equal(page.number, 14)
assert.match(page.scan, /n13\.jpg$/)
assert.equal(sample.ships, m.priorityOnly ? 12 : 15)
assert.equal((await collect(sample.shipsUrl + '&limit=4', 'ships')).length, sample.ships)
assert.equal((await collect(sample.opportunities + '&limit=4', 'opportunities')).length, sample.ships)
assert.equal((await get(page.metadata)).pages[0].id, page.id)
const reading = JSON.parse(readFileSync(new URL('./readings.json', import.meta.url)))
assert.equal(page.url, reading.source)
for (const url of [page.url, page.scan]) {
  const match = await get(doc + '?url=' + encodeURIComponent(url))
  assert.equal(match.pages[0].id, page.id)
}
for (const format of sample.representations) {
  assert.equal((await get(doc + '?url=' + encodeURIComponent(format.url))).selected, sample.selected)
}
const sebago = (await get(jobs + '/random?vessel=SS+Sebago&from=1906&to=1906&type=date')).opportunity
assert.equal(sebago.id, 'gap-sebago-1906-0c0099b9a97f')
assert.equal(sebago.known.readings.find((n) => n.page === page.id)?.certainty, 'disputed')
assert.equal((await get(jobs + '/random')).opportunity.known.citations.length > 0, true)
assert.equal((await get(jobs + '?vessel=no-such-ship-43210')).opportunities.length, 0)

const shared = (await get(jobs + '?shared=true&priority=A')).opportunities
assert(shared.length > 0)
for (const lead of shared)
  assert(lead.known.citations.some((c) => c.basis === 'ocr_candidate' && c.page.linkedShips > 1))
const leads = await collect(jobs + '?priority=A&limit=24', 'opportunities')
assert.equal(leads.length, 877)
assert.equal(new Set(leads.map((o) => o.id)).size, 877)
const pages = new Map()
for (const o of leads) {
  assert.ok(o.interest && o.evidence && o.question && o.known.name && o.field)
  assert.equal(o.known.mapped, false)
  assert.deepEqual((await get(o.url)).opportunity, o)
  const { subject, credits } = await get(o.known.sources)
  assert.deepEqual(subject, o.known)
  for (const c of subject.citations) {
    assert(credits[c.collection].license && credits[c.collection].attribution)
    assert.match(c.url, /^https?:\/\//)
  }
  const candidates = subject.citations.filter((c) => c.basis === 'ocr_candidate')
  assert.equal(candidates.length, 1)
  const c = candidates[0]
  assert.equal(c.page.url, o.startHere)
  assert.equal(c.page.system, 'pdf')
  assert.equal(c.page.number > 0, true)
  if (!pages.has(c.page.id)) pages.set(c.page.id, { page: c.page, ids: [] })
  pages.get(c.page.id).ids.push(c.id)
}
assert.equal(pages.size, 473)
for (const [id, { page, ids }] of pages) {
  const resolved = await get(doc + '?url=' + encodeURIComponent(page.scan))
  assert.equal(resolved.pages[0].id, id)
  const ships = await collect(page.ships, 'ships')
  assert.equal(ships.length, resolved.ships)
  assert.equal(new Set(ships.map((s) => s.slug)).size, ships.length)
  const all = ships.flatMap((s) => s.citations)
  assert.equal(all.length, resolved.citations)
  assert(all.every((c) => c.page.id === id && c.page.linkedShips === ships.length))
  for (const key of ids) assert(all.some((c) => c.id === key))
}
if (!m.priorityOnly) {
  const wikiDraw = await get(jobs + '/random?document=catalog-wiki')
  assert(wikiDraw.opportunity.known.citations.some((c) => c.document === 'catalog-wiki'))
  await get(jobs + '/random?document=catalog-wiki&edition=unrelated', 404)
  const mont = (await get(jobs + '?ship=ss-mont-blanc-1917')).opportunities
  assert.equal(mont.length, 1)
  assert.equal(mont[0].priority, 'B')
  assert.equal(mont[0].alsoQueued[0].priority, 'C')
  assert.equal(mont[0].alsoQueued[0].collection, 'wiki')
  const rejected = (await get(doc + '?ship=avanti-1915-2e08960b2ecc')).subject
  assert(rejected.readings.some((n) => n.method === 'wrong_ship'))
  assert(!rejected.citations.some((c) => c.basis === 'ocr_candidate'))
  assert.equal(m.counts.opportunity, 225473)
  assert.equal(single("SELECT count(*) FROM subject WHERE kind='catalog'"), 268028)
  assert.equal(single('SELECT count(*) FROM subject WHERE mapped=1'), 42999)
  assert.equal(single('SELECT count(*) FROM opportunity WHERE priority IS NOT NULL'), 225011)
  for (const type of m.filters.type)
    assert.equal((await get(jobs + '/random?type=' + type)).opportunity.type, type)
  const all = await collect(jobs + '?type=coverage&limit=1', 'opportunities')
  assert.equal(all.length, 2)
  for (const o of all) assert((await get(o.explore)).opportunities.length > 0)
  const hebe = (await get(jobs + '/case-hebe')).opportunity.known
  assert.equal(hebe.possibleConnections.length, 4)
  const candidate = (await get(hebe.possibleConnections[0].sources)).subject
  assert(candidate.possibleConnections.some((c) => c.slug === hebe.slug))
  for (const name of ['alicia-1905-d6858547060d', 'captain-ufuk-2016-1b9a0a97ed64']) {
    const o = (await get(jobs + '/review-' + name)).opportunity
    assert.equal(o.type, 'date')
    assert(o.known.readings.some((r) => r.role === 'date' && r.certainty === 'disputed'))
  }
  if (m.registerPages) {
    const entry = (await get(doc + '?collection=register&q=1764')).documents[0]
    const zero = await get(entry.metadata + '?page=0')
    assert.match(zero.pages[0].url, /\/page\/n0$/)
    assert.equal(
      (await get(doc + '?url=' + encodeURIComponent(zero.pages[0].url))).pages[0].id,
      zero.pages[0].id,
    )
    assert.equal(
      single(
        "SELECT count(*) FROM leaf JOIN edition e ON e.id=leaf.edition JOIN document d ON e.document=d.id WHERE d.kind='register'",
      ),
      282363,
    )
  }
  if (m.registerMatches)
    assert(leads.some((o) => o.known.citations.some((c) => c.basis === 'register_candidate')))
  if (m.enriched) {
    const departures = (await get(jobs + '?country=gb&role=departure')).opportunities
    assert(departures.length)
    for (const o of departures)
      assert(o.known.readings.some((r) => r.country === 'GB' && r.role === 'departure'))
    const nearby = await collect(jobs + '?area=England&limit=24', 'opportunities')
    assert(nearby.length)
    for (const o of nearby)
      assert(
        o.known.readings.some(
          (r) => r.area === 'England' && ['incident', 'review', 'context'].includes(r.role),
        ),
      )
    assert.equal(nearby.length, m.facets.area.England)
  }
}
console.log(
  JSON.stringify({
    requests,
    opportunities: m.counts.opportunity,
    verifiedLeads: leads.length,
    verifiedPages: pages.size,
  }),
)
db.close()
