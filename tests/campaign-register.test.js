import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { openIndex } from '../research/documents/local.js'
import { loadBrief } from '../worker/campaign-brief.js'
import { registerPointer } from '../worker/campaign-register.js'
import tables from '../worker/campaign-tables.json' with { type: 'json' }
import refs from '../research/campaign/museum-readings.json' with { type: 'json' }
import frozen from '../research/campaign/fixed.json' with { type: 'json' }
import { environment } from './campaign-kit.js'

const id = 'gap-attainment-1920-e9df21c59678'
test('read the labeled column of one licensed edition, keep the physical inventory private', async (t) => {
  const index = openIndex('index.sqlite')
  t.after(() => index.db.close())
  const ctx = { env: { DOCUMENT_INDEX: index.binding }, check: assert.ok }
  const total = { ie: 0, ns: 0 }
  let broad = 0,
    stage = 0
  const issued = new Set()
  for (const [c, pub] of Object.entries(tables.publications)) {
    const file = readFileSync('public/data/' + c + '.csv.gz')
    assert.equal(createHash('sha256').update(file).digest('hex'), pub.sha256)
  }
  for (const key of Object.keys(tables.records)) {
    const b = await loadBrief(ctx, key),
      h = b.registerHint
    if (!h) {
      assert.ok(b.ambiguous || b.uncertain)
      continue
    }
    const [c, n, , name, day, w, code, area] = tables.records[key]
    const pub = tables.publications[c]
    assert.equal(b.vessel, name)
    assert.equal(b.catalogDate, day)
    assert.equal(h.day, day)
    assert.equal(h.role, c === 'ns' ? 'Date of Wreck' : 'Date of Loss')
    assert.equal(h.stage, code || undefined)
    assert.equal(h.label, w || undefined)
    assert.equal(h.area, area || undefined)
    assert.equal(h.publicRow, n)
    assert.equal(h.publicFile, '/data/' + c + '.csv.gz')
    assert.equal(issued.has(h.document), false)
    issued.add(h.document)
    assert.equal(h.digest, pub.sha256)
    assert.match(h.licence, /^https:\/\//)
    assert.match(h.attribution, /Ireland|Maritime Museum/)
    assert.equal(h.support, 0)
    assert.ok(
      !/(?:Wreck ID|site|coordinates|rawRow|inventoryRow|latitude|longitude|geometry)/i.test(
        JSON.stringify(h),
      ),
    )
    if (h.stage) {
      assert.equal(h.label, b.cause)
      assert.equal(c, 'ns')
      stage++
    }
    if (h.area) {
      assert.match(h.area, /^(?:Bay of Fundy|County (?:Wexford|Donegal|Galway))$/)
      broad++
    }
    total[c]++
  }
  assert.deepEqual([total, stage, broad], [{ ns: 192, ie: 106 }, 161, 9])
  const b = await loadBrief(ctx, id)
  assert.equal(b.registerHint.areaType, 'water')
  for (const change of [
    { ambiguous: true },
    { uncertain: true },
    { catalogDate: null },
    { slug: b.slug + '-1' },
    { year: 1922 },
    { cause: 'Lost' },
    { vessel: 'Attainment I' },
    { key: '__proto__' },
    ...[
      { basis: 'list' },
      { collection: 'ie' },
      { edition: 'unknown' },
      { url: 'https://example.org/' },
      { id: 'row-1' },
    ].map((o) => ({ existing: b.existing.map((i) => ({ ...i, ...o })) })),
  ]) {
    assert.equal(registerPointer({ ...b, ...change }), undefined)
  }
})

test('all blind transcriptions remain bound to their original row, including generic events', () => {
  assert.deepEqual(
    refs.map((r) => r.key),
    frozen.museum,
  )
  assert.equal(new Set(refs.map((r) => r.task)).size, 70)
  assert.equal(new Set(refs.map((r) => r.packet)).size, 70)
  for (const r of refs) {
    const [c, , , name, day, , stage] = tables.records[r.key]
    assert.ok(r.subject && r.literal && !r.repeat && name && day && c === 'ns')
    assert.equal(r.claim, stage)
    if (stage) assert.ok(r.readerDay && r.specific && r.reader === stage && r.register === stage && r.paired)
    else assert.ok(!r.paired && !r.reference)
  }
  assert.equal(refs.filter((r) => r.paired).length, 59)
  assert.equal(refs.filter((r) => r.paired && !r.prior).length, 51)
})

test('the catalog predecessor is available for follow-up and cannot vote, advertise a position or unblind a search', async (t) => {
  const { brief, start, awards } = await environment(t)
  const open = await start('informed', { key: id }),
    blind = await start('blind', { key: id, blind: true })
  const p = await brief(id)
  assert.deepEqual(p.brief.registerHint, open.plan.anchor.registerHint)
  assert.ok(
    open.plan.how.some((v) => v.includes('Stranded') && v.includes('Bay of Fundy') && v.includes('copies')),
  )
  assert.doesNotMatch(
    JSON.stringify(blind.plan),
    /registerHint|Bay of Fundy|data\.novascotia|Stranded|1920-04-25|Date of Wreck|:work:catalog|\.csv\.gz/,
  )
  assert.equal(p.revision, 0)
  for (const k of ['fields', 'events', 'citations', 'chronology']) assert.deepEqual(p[k], [])
  assert.equal(p.checked, 0)
  assert.deepEqual(awards(), [])
})
