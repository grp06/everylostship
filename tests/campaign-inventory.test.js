import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { openIndex } from '../research/documents/local.js'
import { loadBrief } from '../worker/campaign-brief.js'
import index from '../worker/campaign-inventory.json' with { type: 'json' }
import { inventoryPointer, inventoryInstructions } from '../worker/campaign-inventory.js'
import { environment } from './campaign-kit.js'

const question = Object.keys(index.rows)[0]
test('an inventory hit locates a printed page, without releasing sites, events or identities', async (t) => {
  assert.equal(
    createHash('sha256').update(readFileSync('public/data/wiki.csv.gz')).digest('hex'),
    index.catalog,
  )
  const cache = openIndex('index.sqlite')
  t.after(() => cache.db.close())
  const ctx = { env: { DOCUMENT_INDEX: cache.binding }, check: assert.ok }
  const entries = Object.entries(index.rows)
  assert.equal(entries.length, 154)
  for (const [id, row] of entries) {
    assert.equal(row.length, 4)
    const b = await loadBrief(ctx, id),
      r = b.inventoryHint
    assert.equal(r.support, 0)
    assert.equal(b.vessel, row[0])
    assert.equal(b.catalogDate, row[1])
    assert.ok(/^[A-Z][a-zA-Z ]{4,35}$/.test(row[0]))
    assert.equal(r.physicalPage, row[3])
    assert.equal(r.digest, index.pdf)
    assert.equal(new URL(r.pdf).hash, '#page=' + row[3])
    assert.equal(new URL(r.pdf).hostname, 'www.boem.gov')
    assert.equal(b.existing.find((x) => x.id === r.basedOn).edition, row[2])
    assert.match(r.warning, /matching|date|stage/i)
    assert.match(inventoryInstructions(r), /original (?:report|account)/)
    assert.deepEqual(Object.keys(r).sort(), [
      'basedOn',
      'digest',
      'inspect',
      'kind',
      'method',
      'next',
      'pdf',
      'physicalPage',
      'source',
      'support',
      'url',
      'version',
      'warning',
    ])
  }
  const b = await loadBrief(ctx, question)
  for (const change of [
    { key: question + 'x' },
    { key: '__proto__' },
    { vessel: b.vessel + ' II' },
    { year: b.year + 1 },
    { slug: b.slug + 'x' },
    { catalogDate: 'revised' },
    { ambiguous: true },
    { caution: 'reported' },
    { uncertain: true },
    { readings: [] },
    { existing: [] },
    ...[{ collection: 'other' }, { id: 'wrong' }, { edition: 'wrong' }, { basis: 'list' }].map((change) => ({
      existing: b.existing.map((x) => ({ ...x, ...change })),
    })),
  ])
    assert.equal(inventoryPointer({ ...b, ...change }), undefined)
  const original = index.rows[question]
  try {
    for (const bad of [
      null,
      ['new'],
      ...[1, 611, 499.5, 'street', '512', {}].map((q) => [...original.slice(0, 3), q]),
      [...original, 'note'],
    ]) {
      index.rows[question] = bad
      assert.equal(inventoryPointer(b), undefined)
    }
    index.rows[question] = original
    for (const k of ['pdf', 'catalog']) {
      const prev = index[k]
      try {
        index[k] = '0'.repeat(64)
        assert.equal(inventoryPointer(b), undefined)
      } finally {
        index[k] = prev
      }
    }
  } finally {
    index.rows[question] = original
  }
})

test('a proposed page is optional, unsupporting and only in the normal assignment', async (t) => {
  const { brief, start, awards, verify } = await environment(t)
  const a = await start('explorer', { key: question })
  const h = a.plan.anchor.inventoryHint
  assert.ok(h && h.support === 0)
  const b = await start('other', { key: question, blind: true })
  const snapshot = await brief(question)
  assert.deepEqual(snapshot.brief.inventoryHint, h)
  assert.ok(a.plan.how.includes(inventoryInstructions(h)))
  assert.doesNotMatch(
    JSON.stringify(b.plan),
    /inventoryHint|Alaska Shipwreck Table|boem\.gov|lookup alaska|#page=/i,
  )
  assert.deepEqual(snapshot.fields, [])
  assert.deepEqual(snapshot.events, [])
  assert.deepEqual(snapshot.citations, [])
  assert.equal(snapshot.checked, 0)
  assert.deepEqual(awards(), [])
  verify()
})
