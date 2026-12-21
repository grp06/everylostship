import test from 'node:test'
import assert from 'node:assert/strict'
import { build, checkVolume, lines } from '../research/archive/index.js'
import { resolvePage, search } from '../research/archive/search.js'

const word = (str, x, y) => ({ str, width: str.length * 5, transform: [1, 0, 0, 1, x, y] })
const table = lines([
  word('7,066', 170, 719), word('CHUNG', 78, 720), word('MÍNG', 54, 720),
  word('NEIGHBOR', 50, 711), word('3 449', 170, 711), word('PRIVATE', 430, 720)
], [0, 0, 600, 840])
const volume = [{ year: '1979', pages: [{ rows: [] }, { rows: table }] }]
const find = args => search(volume, args).hits

test('group by baseline and horizontal distance, even out of reading order', () => {
  assert.deepEqual(table, [['MING CHUNG', '7 066'], ['NEIGHBOR', '3 449']])
  const hits = find({ name: 'ming-chung', number: 7066 })
  assert.deepEqual(hits, [{ year: '1979', page: 2, match: 'exact',
    url: 'https://archive.org/download/HECCR1890/1979.pdf#page=2' }])
  assert.deepEqual(find({ name: 'MING CHUNG', number: 3449 }), [])
  assert.deepEqual(find({ name: 'Chung Neighbor' }), [])
  assert.deepEqual(find({ name: 'Chung 7066' }), [])
  assert.deepEqual(find({ number: '449' }), [])
  assert.equal(find({ number: '3449' }).length, 1)
})

test('variants require opt-in and a long enough name, with whole token boundaries', () => {
  assert.deepEqual(find({ name: 'MING CHANG' }), [])
  assert.deepEqual(find({ name: 'ING' }), [])
  assert.throws(() => find({ name: 'MING', variants: true }))
  for (const name of ['Ming Chang', 'Min Chung', 'Ming Chunng']) {
    assert.equal(find({ name, variants: true })[0].match, 'variant')
  }
  assert.deepEqual(find({ name: 'Ming Sheng', variants: true }), [])
})

test('missing volumes and malformed queries are distinct from zero hits', () => {
  for (const args of [{}, { name: '...' }, { number: '10.0' }, { name: 'Alpha', year: 1980 }]) {
    assert.throws(() => find(args))
  }
  const report = search(volume, { year: 1979, name: 'Alpha' })
  assert.deepEqual(report.hits, [])
  assert.deepEqual(report.coverage, [{ year: '1979', pages: 2, searchable: 1 }])
  assert.doesNotMatch(JSON.stringify(report), /MING|PRIVATE/)
})

test('printed numbers resolve only when unique and supported by adjacent pagination', () => {
  const pages = [
    { rows: [], printed: 8 }, { rows: [], printed: 9 },
    { directory: true, rows: [['MING CHUNG', '9', 'ANOTHER SHIP', '8']] }
  ]
  const hits = search([{ year: '1979', pages }], { name: 'Ming Chung' }).hits
  assert.equal(hits[0].match, 'index reference')
  assert.equal(hits[0].page, 2)
  assert.equal(hits[0].printed, 9)
  assert.equal(hits[0].via, hits[1].url)
  assert.equal(hits[1].directory, true)
  assert.equal(resolvePage([...pages, { printed: 9 }], 9), null)
  assert.equal(resolvePage([{ printed: 9 }], 9), null)
  assert.equal(resolvePage(pages, 10), null)
  assert.equal(search([{ year: '1985', pages }], { name: 'Ming Chung' }).hits.length, 1)
})

test('reject unpinned scans and keep local index files outside the repository', async () => {
  assert.throws(() => checkVolume(Buffer.from('wrong edition'), '1979'), /Unexpected PDF/)
  await assert.rejects(build('.', '.', '1979'), /outside the checkout/)
})
