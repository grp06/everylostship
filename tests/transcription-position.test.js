import test from 'node:test'
import assert from 'node:assert/strict'
import { position } from '../research/transcription/position.mjs'
import { review, validatePacket } from '../public/folio/review.js'

const word = (text, x, y, width = 160, height = 80) => ({
  text, box: [x, y, x + width, y + height],
})
const packet = (...words) => validatePacket({
  schema: 'els.folio/1',
  document: { kind: 'pdf', title: 'Synthetic table', url: '', sha256: '0'.repeat(64) },
  pages: [{ number: 14, width: 1800, height: 2600, method: 'vision', words }],
})
const heading = (y, unit) => [word('Name', 800, y), word(unit, 2200, y)]
const rejected = results => {
  for (const result of results) {
    assert.deepEqual(Object.keys(result), ['reason'])
    assert.ok(result.reason)
  }
}

test('two tonnage columns use printed headings, original word offsets and tight boxes', async () => {
  const source = packet(
    word('Tons.', 2240, 100), word('No.', 250, 180), word('Vessel’s', 800, 180),
    word('Name.', 1000, 180), word('(Net.)', 2100, 250), word('[Gross.|', 2400, 247, 290),
    word('952', 260, 460), word('Silver', 790, 460), word('Kite...', 970, 462),
    word('...', 1450, 456), word('613', 2110, 470), word('1,018', 2420, 468, 265),
    word('613', 260, 620), word('Mica', 790, 620), word('952', 2410, 620, 250),
  )
  const before = structuredClone(source)
  const rows = [['Silver Kite', 'gross', '1018'], ['MICA', 'gross', '952'], ['Silver Kite', 'net', '613']]
  const results = position(source, rows)
  const boxes = (...indices) => indices.map(i => source.pages[0].words[i].box)
  assert.deepEqual(results, [
    { start: 7, end: 12, heading: boxes(5)[0], boxes: boxes(7, 8, 11) },
    { start: 13, end: 15, heading: boxes(5)[0], boxes: boxes(13, 14) },
    { start: 7, end: 11, heading: boxes(4)[0], boxes: boxes(7, 8, 10) },
  ])
  assert.deepEqual(source, before)
  const checks = await review(source, results.map(({ start, end }, i) => ({
    start, end, page: 14, vessel: rows[i][0], field: 'tonnage.' + rows[i][1], value: rows[i][2],
  })))
  assert.ok(checks.every(c => c.id))
  rejected(position(source, [
    ['Silver Kite', 'net', '1018'], ['Silver Kite', 'gross', '613'], ['Silver Kite', 'net', '952'],
    ['Mica', 'net', '952'], ['Mica', 'net', '613'], ['Silver', 'net', '613'], ['Kite', 'net', '613'],
  ]))
})

test('separate panels, repeated headings, incomplete sections and column-major OCR', () => {
  const source = packet(
    ...heading(100, 'Gross'), word('Lime', 800, 300), word('Plum', 800, 500),
    word('184', 2220, 500), word('123', 2220, 300),
    word('Name', 5100, 113), word('Net', 6400, 104), word('Teal', 5100, 300), word('182', 6400, 300),
    ...heading(750, 'Net'), word('Pear', 800, 950), word('126', 2200, 950),
    ...heading(1200, 'Tons'), word('Berry', 800, 1400), word('174', 2200, 1400),
  )
  const results = position(source, [
    ['Lime', 'gross', '123'], ['Teal', 'net', '182'], ['Pear', 'net', '126'],
    ['Lime', 'gross', '184'], ['Lime', 'net', '182'], ['Teal', 'gross', '123'],
    ['Pear', 'gross', '126'], ['Berry', 'net', '174'],
  ])
  assert.deepEqual(results.slice(0, 3).map(r => [r.start, r.end]), [[2, 6], [8, 10], [12, 14]])
  rejected(results.slice(3))
})

test('a build year, register number or unrelated numeric column cannot supply tonnage', () => {
  const source = packet(
    word('No.', 100, 200), word("Ship's", 800, 200), word('Name', 1000, 200),
    word('Year', 1600, 200), word('Built', 1600, 290), word('G.R.T.', 2200, 200),
    word('Cargo', 4000, 200), word('371', 100, 500), word('Amber', 800, 500, 500),
    word('1946', 1600, 500), word('3,024', 2180, 500, 215), word('826', 4000, 500),
    word('Topaz', 800, 700), word("...'87", 1600, 700), word('480', 2190, 710),
  )
  const results = position(source, [
    ['Amber', 'gross', '3024'], ['Topaz', 'gross', '480'],
    ...['371', '1946', '826', '480', '302', '24'].map(n => ['Amber', 'gross', n]),
    ['Topaz', 'gross', '87'],
  ])
  assert.deepEqual(results.slice(0, 2).map(r => r.boxes?.length), [2, 2])
  rejected(results.slice(2))
})

test('do not borrow headings from another page, a footer, or a unitless table', () => {
  const data = [word('Cobalt', 800, 500), word('241', 2200, 500)]
  const rows = [['Cobalt', 'gross', '241']]
  for (const source of [
    packet(...heading(100, 'Tons'), ...data, word('gross', 2200, 1000)),
    packet(...heading(100, 'Net/Gross'), ...data),
    packet(word('Gross', 2200, 100), ...data),
    packet(...data, ...heading(1000, 'Gross')),
    packet(...heading(100, 'Gross'), data[0], { text: '241', box: null }),
  ]) rejected(position(source, rows))
  const source = packet(...heading(100, 'Gross'), ...data)
  source.pages[0].method = 'text'
  rejected(position(source, rows))
  source.pages[0].method = 'vision'
  source.pages.push({ ...source.pages[0], number: 15 })
  rejected(position(source, rows))
})

test('reject ambiguous rows, straddling numbers, fragments, and digit guesses', () => {
  const source = packet(...heading(100, 'Net'),
    word('Elm', 800, 300), word('438', 2200, 300),
    word('Elm', 800, 500), word('438', 2200, 500),
    word('Oak', 800, 700), word('37', 2140, 700, 100), word('1', 2270, 700, 75),
    word('Ash', 800, 900), word('Fir', 800, 1000), word('500', 2200, 950),
  )
  rejected(position(source, [
    ['Elm', 'net', '438'], ['Oak', 'net', '37'], ['Oak', 'net', '371'],
    ['Ash', 'net', '500'], ['Fir', 'net', '500'],
  ]))
  for (const token of ['038', '3.8', '38.5', '38?', '3B', '3,8', '-38', '1,038', '38/40', '38th']) {
    rejected(position(packet(...heading(100, 'Net'), word('Oak', 800, 500), word(token, 2200, 500)),
      [['Oak', 'net', '38']]))
  }
})

test('one result per input, including malformed readings and empty pages', () => {
  const source = packet(...heading(100, 'Net'), word('Fir', 800, 400), word('518', 2200, 400))
  const rows = [null, ['Fir', 'net', 518], ['Fir', 'net', '0518'], ['Fir', 'net', '518', 'more'],
    ['Fir', 'date', '518'], ['Fir', 'gross', '518'], ['Fir', 'net', '518']]
  const results = position(source, rows)
  assert.equal(results.length, rows.length)
  rejected(results.slice(0, -1))
  assert.equal(results.at(-1).start, 2)
  rejected(position(packet(), rows))
  assert.deepEqual(position(source, []), [])
})

test('do not reuse a unit across a damaged header or attach a personal name or total', () => {
  const data = [word('Rook', 800, 700), word('234', 2200, 700)]
  for (const extra of [
    [word('Owner’s', 500, 100)], [word('of', 1000, 100), word('Master', 1200, 100)],
    [word('Tons', 2200, 410), word('Net', 2200, 495)], [word('II', 1400, 754)],
  ]) rejected(position(packet(...heading(100, 'Gross'), ...extra, ...data), [['Rook', 'gross', '234']]))
  rejected(position(packet(...heading(100, 'Gross'), word('Total', 800, 700), data[1]),
    [['Total', 'gross', '234']]))
})

test('read reversed headings, but reject cells between or spanning both columns', () => {
  const source = packet(...heading(100, 'Gross'), word('Net', 2500, 100),
    word('Quartz', 800, 400), word('392', 2200, 400), word('140', 2500, 400),
    word('Opal', 800, 600), word('245', 2350, 600),
    word('Ruby', 800, 800), word('536491', 2270, 800, 430),
  )
  const results = position(source, [
    ['Quartz', 'gross', '392'], ['Quartz', 'net', '140'], ['Quartz', 'net', '392'],
    ['Opal', 'gross', '245'], ['Opal', 'net', '245'], ['Ruby', 'net', '536491'],
  ])
  assert.deepEqual(results.slice(0, 2).map(r => r.end), [5, 6])
  rejected(results.slice(2))
})

test('a close year column and an empty gross column do not establish gross tonnage', () => {
  const source = packet(word('Name', 800, 100), word('Year', 2000, 100), word('Gross', 2220, 100, 400),
    word('Quartz', 800, 400), word('1987', 2120, 400))
  rejected(position(source, [['Quartz', 'gross', '1987']]))
})

test('a second line of the same heading stays with its unit', () => {
  const source = packet(...heading(100, 'Gross'), word('Tonnage', 2200, 200),
    word('Wren', 800, 400), word('470', 2200, 400))
  const [result] = position(source, [['Wren', 'gross', '470']])
  assert.deepEqual([result.start, result.end], [3, 5])
})

test('spaced thousands require an explicit single gross tonnage column and two aligned groups', () => {
  const data = packet(word('Name',800,100),word('Gross',2200,100,280),word('Tonnage',2160,180,320),
    word('Crown',800,500),word('5',2190,500,68),word('007',2280,500,180),
    word('Ship',5000,550),word('Violet',800,800),word('525',2230,800))
  const result = position(data,[['Crown','gross','5007'],['Violet','gross','525']])
  assert.equal(result[0].boxes.length,3)
  assert.deepEqual(result[0].heading,data.pages[0].words[1].box)
  assert.equal(result[1].boxes.length,2)
  rejected(position(data,[['Crown','gross','5'],['Crown','gross','7'],['Crown','net','5007']]))
  data.pages[0].words[2].text='Cargo'
  rejected(position(data,[['Crown','gross','5007']]))
})
