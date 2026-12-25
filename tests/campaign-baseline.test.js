import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compassCell, together } from '../research/campaign/baseline-read.mjs'
import { compareColumns } from '../research/campaign/context-score.mjs'

const anchor = { row: 960, nameStart: 131, column: 844, status: 'named' }
const make = (words) => ({
  items: words.split(' ').map((word, i) => ({ word, x: 639 + 30 * i, end: 664 + 30 * i, y: 960, h: 13 })),
})
const sample = 'In the North Sea...'
const cell = (text) => compassCell(make(text), anchor)

test('a water can only be a printed relation on a named line', () => {
  const one = cell(sample)
  assert.deepEqual(one, { relation: 'in the', wording: 'North Sea', begin: 639, finish: 754 })
  assert.deepEqual(together(one, one, anchor, anchor), ['in the', 'water', 'North Sea'])
  for (const text of [
    'to the North Sea',
    'off the North Sea',
    'In North Sen',
    'in the North Sea en route',
    'in the North Sea 19',
    'in the 3 North Sea',
    'North Sea',
    'in the No.rth Sea',
    'in the North S',
  ])
    assert.equal(cell(text), undefined, text)
  assert.equal(compassCell(make(sample), { ...anchor, status: 'ambiguous' }), undefined)
})
test('reject split ink, neighbouring words, malformed layouts and offsets between scans', () => {
  const cells = make(sample)
  for (let delta of [
    { x: 589, end: 658 },
    { word: null },
    { y: 965.9 },
    { h: undefined },
    { h: 33 },
    { x: 619 },
    { y: 953 },
    { end: 639 },
  ])
    assert.equal(
      compassCell({ items: [{ ...cells.items[0], ...delta }, ...cells.items.slice(1)] }, anchor),
      undefined,
    )
  assert.equal(
    compassCell({ items: [...cells.items, { word: 'from', x: 606, end: 678, y: 960, h: 10 }] }, anchor),
    undefined,
  )
  const a = cell(sample)
  for (let change of [{ column: 900 }, { row: 974 }, { nameStart: 162 }, { column: undefined }])
    assert.equal(together(a, a, anchor, { ...anchor, ...change }), undefined)
  assert.equal(together(a, cell('in the Irish Sea'), anchor, anchor), undefined)
  assert.equal(together(a, { ...a, finish: 799 }, anchor, anchor), undefined)
})
test('a single wrong relation, title, name or missing word loses the entire comparison', () => {
  const p = { identity: 'Valley', expected: ['in the', 'water', 'North Sea'] }
  const a = {
    vessel: 'Valley',
    heading: 'Circumstances and place of casualty',
    wording: 'North Sea',
    relation: 'in the',
    same: true,
    plain: true,
  }
  assert.equal(compareColumns(p, a).complete, true)
  for (let b of [
    { same: false },
    { plain: false },
    { vessel: 'Valley II' },
    { heading: 'Destination' },
    { relation: 'to' },
    { wording: null },
    { wording: 'North' },
  ])
    assert.equal(compareColumns(p, { ...a, ...b }).complete, false)
})
