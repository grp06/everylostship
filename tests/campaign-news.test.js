import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openIndex } from '../research/documents/local.js'
import { loadBrief } from '../worker/campaign-brief.js'
import { listPointer, newsInstructions } from '../worker/campaign-news.js'
import nearby from '../worker/campaign-areas.json' with { type: 'json' }
import { incidentLabels } from '../worker/campaign-prose.js'
import rows from '../worker/campaign-news.json' with { type: 'json' }
import { environment } from './campaign-kit.js'

const key = 'gap-clovelly-1926-059702ebf5b1'
test('each paper lookup belongs to exactly one row and the current list revision', async (t) => {
  const index = openIndex('index.sqlite')
  t.after(() => index.db.close())
  const ctx = { env: { DOCUMENT_INDEX: index.binding }, check: assert.ok },
    seen = new Set()
  let count = 0,
    papers = 0,
    words = 0,
    scans = 0,
    differences = 0,
    attached = 0
  for (const id of Object.keys(rows)) {
    const b = await loadBrief(ctx, id),
      hint = b.listHint
    if (!hint) {
      assert.ok(b.ambiguous || !b.existing.some((x) => x.basis === 'list'))
      continue
    }
    assert.equal(hint.support, 0)
    assert.equal(hint.tableDay, b.catalogDate)
    assert.equal(hint.rowDigest.length, 64)
    assert.ok(hint.section && Number.isInteger(hint.tableRow) && hint.tableRow > 0)
    assert.match(
      hint.url,
      /^https:\/\/en\.wikipedia\.org\/w\/index\.php\?title=List_of_shipwrecks_in_[^&]+&oldid=\d+#\d{1,2}_/,
    )
    assert.match(hint.history, /&action=history$/)
    assert.match(hint.licence, /by-sa\/4.0/)
    assert.equal(seen.has(hint.url + ':' + hint.tableRow), false)
    seen.add(hint.url + ':' + hint.tableRow)
    for (const paper of hint.newspapers) {
      assert.ok(paper.published >= hint.tableDay)
      assert.match(paper.page, /^\d{1,4}$/)
      assert.ok(!/[<>{}@:/0-9]/.test(paper.title))
    }
    if (nearby[id]) {
      const [hash, wording, relation, context, field, value] = nearby[id]
      assert.equal(hash, hint.rowDigest)
      assert.equal(hint.searchArea.value, value)
      assert.equal(hint.searchArea.field, field)
      assert.equal(hint.searchArea.wording, wording)
      assert.equal(hint.searchArea.relation, relation)
      assert.equal(hint.searchArea.support, 0)
      assert.equal(hint.searchArea.status, 'search term only')
      assert.ok(!Object.hasOwn(hint.searchArea, 'claims'))
      assert.doesNotMatch(hint.searchArea.value, /[°º′″@\d]/)
      attached++
    } else assert.equal(hint.searchArea, undefined)
    count++
    if (hint.wording) words++
    if (hint.newspapers.length) papers++
    if (b.archiveHint) scans++
    if (hint.newspapers.length && b.archiveHint?.dayCheck === 'different month or day') differences++
  }
  assert.ok(attached > 150)
  assert.deepEqual([count, papers, words, scans, differences], [551, 245, 391, 271, 28])
  const b = await loadBrief(ctx, key)
  assert.deepEqual(b.listHint.newspapers[0], {
    title: 'The Times',
    published: '1926-01-19',
    page: '22',
    issue: '44173',
  })
  assert.match(newsInstructions(b.listHint), /issue 44173, p. 22/)
  for (const changed of [
    { ambiguous: true },
    { uncertain: true },
    { key: key + 'x' },
    { slug: 'other' },
    { vessel: 'Clovelly II' },
    { year: 1925 },
    { catalogDate: '1926-01-19' },
    ...[
      { edition: 'z' },
      { url: 'https://en.wikipedia.org.example/wiki/List_of_shipwrecks_in_1926' },
      { basis: 'detached' },
      { collection: 'detached' },
    ].map((ch) => ({ existing: b.existing.map((x) => ({ ...x, ...ch })) })),
  ])
    assert.equal(listPointer({ ...b, ...changed }), undefined)
})

test('a news reference is uninspected and excluded from blind research, evidence and awards', async (t) => {
  const { brief, start, awards } = await environment(t)
  const a = await start('informed', { key })
  const b = await start('blind', { key, blind: true })
  const c = await brief(key)
  assert.equal(c.brief.listHint.searchArea.value, 'Spain')
  assert.equal(a.plan.anchor.listHint.searchArea.support, 0)
  assert.deepEqual(c.brief.listHint, a.plan.anchor.listHint)
  assert.ok(a.plan.how.some((x) => x.includes('Spain') && x.includes('search terms')))
  assert.ok(!JSON.stringify(b.plan).includes('Spain'))
  assert.ok(a.plan.how.some((x) => x.includes('The Times') && x.includes('44173')))
  assert.doesNotMatch(
    JSON.stringify(b.plan),
    /listHint|44173|The Times|oldid=|cite_note|1926-01-19|1926-01-17|ran aground|#17_January/,
  )
  assert.equal(c.revision, 0)
  assert.deepEqual(c.fields, [])
  assert.deepEqual(c.events, [])
  assert.deepEqual(c.citations, [])
  assert.equal(c.checked, 0)
  assert.deepEqual(awards(), [])
})

test('regional pointers fail closed on table drift or a label outside the approved vocabulary', async (t) => {
  const vocabulary = incidentLabels()
  for (const [id, [fingerprint, word, prep, how, field, value]] of Object.entries(nearby)) {
    assert.ok(Object.hasOwn(rows, id))
    assert.equal(rows[id][6], fingerprint)
    assert.ok(new Set([...vocabulary.values()].map((x) => x.join('/'))).has([field, value].join('/')))
    assert.match(word, /^[a-z ]{3,27}$/)
    assert.match(prep, /^(?:off|near|at|in|on|outside|close to|north of|south of|east of|west of)$/)
    assert.ok(['literal', 'qualifier', 'water', 'coast'].includes(how))
  }
  const index = openIndex('index.sqlite')
  t.after(() => index.db.close())
  const ctx = { env: { DOCUMENT_INDEX: index.binding }, check: assert.ok }
  const b = await loadBrief(ctx, key)
  assert.ok(listPointer(b)?.searchArea)
  const original = nearby[key]
  try {
    nearby[key] = ['f'.repeat(64), ...original.slice(1)]
    assert.equal(listPointer(b).searchArea, undefined)
    nearby[key] = [...original.slice(0, -1), 'small site']
    assert.equal(listPointer(b).searchArea, undefined)
    nearby[key] = [...original.slice(0, -2), 'water', 'Spain']
    assert.equal(listPointer(b).searchArea, undefined)
  } finally {
    nearby[key] = original
  }
})
