import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { issuePointer, issueInstructions } from '../worker/campaign-issues.js'
import slips from '../worker/campaign-issues.json' with { type: 'json' }
import { openIndex } from '../research/documents/local.js'
import { loadBrief } from '../worker/campaign-brief.js'
import { environment } from './campaign-kit.js'

const id = 'gap-helen-irvine-1861-202e471f3860'
const sample =
  'https://www.uspcs.org/resource-center/research-projects/lloyds-list-newspapers-2/?uspcs-year-month=1861-02'
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const row = () => {
  const f = readFileSync('public/data/ie.csv.gz')
  assert.equal(hash(f), slips.digest)
  return gunzipSync(f).toString('utf8').trimEnd().split('\n')
}

test('the public register leads to a newspaper month without a claim or a second publication', async (t) => {
  const index = openIndex('index.sqlite')
  t.after(() => index.db.close())
  const ctx = { env: { DOCUMENT_INDEX: index.binding }, check: assert.ok }
  const lines = row()
  let exposed = 0,
    hidden = 0,
    papers = 0
  const identity = new Set(),
    dates = new Map(),
    no = new Map()
  for (const [key, [line, name, loss, periodicals]] of Object.entries(slips.subjects)) {
    const brief = await loadBrief(ctx, key)
    assert.equal(brief.vessel, name)
    assert.equal(brief.catalogDate, loss)
    assert.equal(brief.year, Number(loss.slice(0, 4)))
    assert.ok(lines[line].startsWith([brief.slug, name, brief.year, loss].join(',') + ','))
    assert.ok(periodicals.length >= 1 && periodicals.length <= 3)
    for (const [idx, day] of periodicals) {
      if (dates.has(idx)) assert.equal(dates.get(idx), day)
      if (no.has(day)) assert.equal(no.get(day), idx)
      dates.set(idx, day)
      no.set(day, idx)
    }
    if (brief.ambiguous || brief.uncertain) {
      hidden++
      assert.equal(brief.issueHint, undefined)
      continue
    }
    const h = brief.issueHint
    assert.ok(h)
    assert.equal(h.status, 'register citation')
    assert.equal(h.support, 0)
    assert.equal(h.publicRow, line)
    assert.equal(h.digest, slips.digest)
    assert.equal(h.originalDigest, slips.raw)
    assert.equal(h.edition, slips.edition)
    assert.match(h.credit, /National Monuments Service/)
    assert.match(h.licence, /^https:\/\/creativecommons\.org\/licenses\/by\/4\.0\//)
    assert.ok(brief.existing.some((x) => x.id === h.document && x.url === h.url && x.edition === h.edition))
    assert.ok(!identity.has(h.document))
    identity.add(h.document)
    assert.equal(brief.registerHint, undefined)
    assert.equal(h.newspapers.length, periodicals.length)
    assert.doesNotMatch(
      JSON.stringify(h),
      /positionID|placeOfLoss|wreckNo|rawRow|coordinates?|rawId|siteDetails|longitude|latitude|\d[°″]|@/,
    )
    h.newspapers.forEach((p, i) => {
      assert.deepEqual([p.issue, p.published], periodicals[i])
      assert.equal(p.title, 'Lloyd’s List')
      assert.equal(p.browse, sample.slice(0, -7) + p.published.slice(0, 7))
      const elapsed = (Date.parse(p.published) - Date.parse(brief.catalogDate)) / 86400000
      assert.ok(elapsed >= 0 && elapsed <= 62)
    })
    assert.match(issueInstructions(h), /no independent support/)
    exposed++
    papers += h.newspapers.length
  }
  assert.deepEqual(
    { size: Object.keys(slips.subjects).length, exposed, hidden, papers },
    { size: 2004, exposed: 553, hidden: 1451, papers: 611 },
  )
})
test('pin exactly one public subject in the original edition and suppress drift and malformed dates', async (t) => {
  const index = openIndex('index.sqlite')
  t.after(() => index.db.close())
  const ctx = { env: { DOCUMENT_INDEX: index.binding }, check: assert.ok }
  const subject = await loadBrief(ctx, id)
  const hint = issuePointer(subject)
  assert.deepEqual(hint.newspapers[0], {
    title: 'Lloyd’s List',
    issue: 14620,
    published: '1861-02-12',
    browse: sample,
  })
  assert.equal(subject.catalogDate, '1861-02-09')
  for (const changes of [
    { vessel: 'Irvine' },
    { slug: subject.slug + '-other' },
    { year: 1862 },
    { catalogDate: '1861-02-12' },
    { key: '__proto__' },
    { key: 'toString' },
    { uncertain: true },
    { ambiguous: true },
    { existing: [] },
    ...[
      { basis: 'list' },
      { collection: 'ns' },
      { url: 'https://invalid.local/' },
      { edition: 'wrong' },
      { id: hint.document + '1' },
    ].map((e) => ({ existing: subject.existing.map((c) => ({ ...c, ...e })) })),
  ]) {
    assert.equal(issuePointer({ ...subject, ...changes }), undefined)
  }
  const row = slips.subjects[id],
    frozen = row[3]
  try {
    for (const entries of [
      null,
      [],
      [[]],
      [[14620, '1861-02-29']],
      [[14620, '1861-02-10']],
      [[null, '1861-02-12']],
      [[14620, '1861-02-08']],
      [[14620, '1861-07-03']],
      [[14620, '1861-02-12?test=1']],
      [[14620, '1861-02-12', 'https://example.org']],
      [
        [14620, '1861-02-12'],
        [0, 'bad'],
      ],
    ]) {
      row[3] = entries
      assert.equal(issuePointer(subject), undefined)
    }
  } finally {
    row[3] = frozen
  }
})
test('an informed reader and the public brief get the same locator while a blind assignment and credit ledger stay empty', async (t) => {
  const { start, brief, awards, rows } = await environment(t)
  const informed = await start('paper', { key: id })
  const b = await brief(id)
  assert.deepEqual(b.brief.issueHint, informed.plan.anchor.issueHint)
  assert.equal(b.checked, 0)
  assert.equal(b.sourceCount, 0)
  assert.deepEqual(b.citations, [])
  assert.deepEqual(b.fields, [])
  assert.match(informed.plan.how.join(' '), /14620, published 1861-02-12/)
  assert.match(informed.plan.how.join(' '), /cannot establish a wreck day/)
  const separate = await start('other-reader', { key: id, blind: true })
  assert.doesNotMatch(
    JSON.stringify(separate.plan),
    /Lloyd.s List|uspcs\.org|issueHint|1861-02-12|14620|Date of Loss|:work:catalog|ie\.csv|1861-02-09/,
  )
  assert.equal(awards().length, 0)
  assert.deepEqual(rows('SELECT * FROM campaign_support'), [])
})
