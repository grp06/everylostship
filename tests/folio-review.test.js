import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { compare, review, validatePacket } from '../public/folio/review.js'

function packet(text = 'Lost off Cape Clear on 3d Sept. 1892') {
  const words = text.split(' ').map((text, i) => ({
    text, box: i % 2 ? null : [i * 10, 0, i * 10 + 10, 10000], confidence: i % 2,
  }))
  return {
    schema: 'els.folio/1',
    document: { title: 'Casualties', url: '', kind: 'pdf', sha256: 'a'.repeat(64) },
    pages: [{ number: 7, width: 600, height: 900, method: 'embedded', words }],
  }
}

function claim(changes) {
  return { page: 7, start: 0, end: 4, vessel: 'Swan', field: 'incident.area', value: 'Cape Clear', ...changes }
}

async function check(text, value, field = 'loss.date', year) {
  const source = packet(text)
  if (year !== undefined) source.document.year = year
  const [item] = await review(source, [claim({ end: source.pages[0].words.length, field, value })])
  return item.status
}

test('validates source numbers independently of page offsets and accepts blank pages', () => {
  const source = packet()
  source.document.url = 'https://example.org/ships?volume=2#page=7'
  source.document.year = 1892
  for (const [i, method] of ['text', 'vision', 'tesseract'].entries())
    source.pages.push({ number: i + 1, width: 1, height: 1, method, words: [] })
  for (const kind of ['pdf', 'text', 'html', 'image']) {
    source.document.kind = kind
    assert.equal(validatePacket(source), source)
  }
  assert.throws(() => validatePacket({ ...source, pages: [...source.pages, source.pages[0]] }), /unique/)
})

test('invalid packet structures give localized errors', () => {
  const source = packet()
  const page = source.pages[0]
  for (const input of [null, [], {}, { ...source, schema: 'other' }, { ...source, pages: [] },
    { ...source, pages: [null] }, { ...source, pages: new Array(1) }])
    assert.throws(() => validatePacket(input), /packet|page/i)
  for (const changes of [{ title: ' ' }, { kind: 'xml' }, { sha256: 'A'.repeat(64) }, { sha256: 'aa' },
    { year: 1892.5 }, { year: '1892' }, { url: undefined }, { url: 'http://example.org' },
    { url: 'https://user:pass@example.org' }, { url: 'https:///file' }, { url: 'javascript:alert(1)' }])
    assert.throws(() => validatePacket({ ...source, document: { ...source.document, ...changes } }), Error)
  for (const changes of [{ number: 0 }, { number: 1.1 }, { number: 2 ** 53 }, { width: '1' },
    { height: 0 }, { method: 'ocr' }, { words: {} }, { words: new Array(2) }])
    assert.throws(() => validatePacket({ ...source, pages: [{ ...page, ...changes }] }), /page/i)
  for (const changes of [{ text: '' }, { text: 'x'.repeat(257) }, { text: 'a\0b' }, { confidence: NaN },
    { confidence: -0.01 }, { confidence: 1.01 }, { confidence: '1' }, { box: undefined },
    ...[[0, 0, 1], [0, 0, 1, 1, 2], [0.1, 0, 2, 2], [0, 1, 1, 1], [1, 0, 0, 1],
      [-1, 0, 3, 4], [1, 2, 3, 10001], new Array(4)].map(box => ({ box }))]) {
    page.words = [{ text: 'ok', box: null, ...changes }]
    assert.throws(() => validatePacket(source), /Page 7, word 0/)
  }
})

test('caps pages and total words across pages, allowing exact limits', () => {
  const source = packet()
  const words = Array(2000).fill({ text: 'a', box: null })
  source.pages = Array.from({ length: 100 }, (_, i) => ({ ...source.pages[0], number: i + 1, words }))
  source.pages[0].words = [{ text: 'é'.repeat(256), box: null }, ...words.slice(1)]
  assert.equal(validatePacket(source), source)
  source.pages[0].words.push(words[0])
  assert.throws(() => validatePacket(source), /200,000/)
  source.pages.push({ ...source.pages[0], number: 101, words: [] })
  assert.throws(() => validatePacket(source), /100 pages/)
})

test('image checks the JPEG envelope, alphabet, markers and decoded size', () => {
  const source = packet()
  const prefix = 'data:image/jpeg;base64,'
  const jpeg = '/9j/2Q=='
  const limit = '/9j/' + 'A'.repeat(16 * 1024 * 1024 - 8) + 'AP/Z'
  for (const body of [jpeg, limit]) {
    source.pages[0].image = prefix + body
    assert.equal(validatePacket(source), source)
  }
  for (const image of [null, 'https://example.org/file.jpg', 'data:image/svg+xml;base64,' + jpeg,
    prefix + 'AAAA2Q==', prefix + '/9j/AAAA', prefix + '/9j/==??', prefix + '/9j/2Q=', prefix + '/9j/' + limit]) {
    source.pages[0].image = image
    assert.throws(() => validatePacket(source), /JPEG/)
  }
})

test('review preserves proposal identity, raw passage and positioned boxes in reading order', async () => {
  const source = packet()
  const before = structuredClone(source)
  const proposal = Object.freeze(claim({ start: 1, end: 5 }))
  const [item] = await review(source, [proposal])
  assert.equal(item.proposal, proposal)
  assert.equal(item.status, 'anchored')
  assert.equal(item.passage, 'off Cape Clear on')
  assert.deepEqual(item.boxes, [[20, 0, 30, 10000], [40, 0, 50, 10000]])
  assert.deepEqual(source, before)
  const encoded = JSON.stringify([source.document.sha256, 7, 1, 5, ['off', 'Cape', 'Clear', 'on'],
    'Swan', 'incident.area', 'Cape Clear'])
  assert.equal(item.id, createHash('sha256').update(encoded).digest('hex'))
})

test('IDs bind the original tokens, source, page, span and claim independently of metadata', async () => {
  const source = packet()
  const id = async (changes = {}) => (await review(source, [claim(changes)]))[0].id
  const original = await id()
  source.pages[0].words[0].box = null
  source.document.title = 'Another heading'
  assert.equal(await id({ reviewer: 'B' }), original)
  const ids = [original, await id({ vessel: 'Jane' }), await id({ field: 'voyage.origin' }),
    await id({ value: 'CAPE CLEAR' }), await id({ start: 1 }), await id({ end: 5 })]
  source.pages[0].words[0].text = 'LOST'
  ids.push(await id())
  source.pages[0].number = 8
  ids.push(await id({ page: 8 }))
  source.document.sha256 = 'b'.repeat(64)
  ids.push(await id({ page: 8 }))
  assert(!ids.includes(null))
  assert.equal(new Set(ids).size, ids.length)
})

test('bad proposals are isolated, ordered and never anchored by text outside the selected span', async () => {
  const proposals = [null, undefined, 'claim', 1, [], {}, ...[
    { page: 1 }, { page: '7' }, { start: -1 }, { start: 1.5 }, { start: 4 }, { end: 9 }, { end: NaN },
    { end: '4' }, { end: 3 }, { vessel: ' ' }, { vessel: null }, { vessel: 'a'.repeat(257) },
    { field: 'date' }, { field: '__proto__' }, { field: 'rescue.date' }, { value: '!!!' },
    { value: 3 }, { value: 'Clearwater' }, { value: 'Cape on' }, { value: 'a'.repeat(513) },
  ].map(claim), claim()]
  const items = await review(packet(), proposals)
  assert.equal(items.length, proposals.length)
  for (const [i, item] of items.slice(0, -1).entries()) {
    assert.equal(item.proposal, proposals[i])
    assert.equal(item.status, 'rejected')
    assert.equal(item.id, null)
    assert(item.reason)
  }
  assert.equal(items.at(-1).status, 'anchored')
  assert.equal(items.at(-2).passage, 'Lost off Cape Clear')
  assert.deepEqual(items[0].boxes, [])
  assert.equal(items[0].passage, '')
})

test('bounds batches and per-claim work and rejects invalid packets before review', async () => {
  await assert.rejects(review({}, []), /packet/)
  await assert.rejects(review(packet(), {}), /array/)
  await assert.rejects(review(packet(), new Array(2001)), /2,000/)
  assert.equal((await review(packet(), new Array(2000))).length, 2000)
  assert.deepEqual(await review(packet(), []), [])
  const source = packet()
  source.pages[0].words.push(...Array(513).fill({ text: 'a'.repeat(32), box: null }))
  const items = await review(source, [claim({ end: 513 }), claim({ end: 400 })])
  assert(items.every(item => item.status === 'rejected' && !item.passage))
})

test('accepts historical date forms, clear numeric orders and limited OCR errors', async () => {
  for (const [text, value, year] of [
    ['the 3d day of Sept., 1892', '1892-09-03'], ['Sept. the 3rd, 1892', '1892-09-03'],
    ['2d Jany. 1801', '1801-01-02'], ['Novr. 11th 1901', '1901-11-11'],
    ['I5th of April, I9I2', '1912-04-15'], ['Oct 21st', '1888-10-21', 1888],
    ['29 Feby. 1904', '1904-02-29'], ['1892-09-03', '1892-09-03'],
    ['15/04/1912', '1912-04-15'], ['04.15.1912', '1912-04-15'], ['15/04', '1912-04-15', 1912],
    ['04 th of Mch. in the year 1802', '1802-03-04'], ['Jan. 3 A.D. 1790', '1790-01-03'],
  ]) assert.equal(await check(text, value, 'loss.date', year), 'anchored', text)
  for (const field of ['sinking.date', 'grounding.date', 'collision.date', 'fire.date', 'abandonment.date'])
    assert.equal(await check('May 1, 1900', '1900-05-01', field), 'anchored')
})

test('rejects inferred dates, unrelated dates, invalid calendars and contradicted packet years', async () => {
  for (const [text, value, year] of [
    ['May 2', '1901-05-02'], ['May 2 1902', '1901-05-02', 1901], ['2 May 02', '1901-05-02', 1901],
    ['May 2 1901', '1901-5-2'], ['31 April 1901', '1901-04-31'], ['29 Feb 1900', '1900-02-29'],
    ['May 12 1901', '1901-05-02'], ['2 men lost in May 1901', '1901-05-02'],
    ['May 1st, 1901 and June 2nd, 1901', '1901-05-02'], ['02/05/1901', '1901-05-02'],
    ['May 2nd 1901', 'May 2nd 1901'], ['1901-05-02', '1901-02-05'],
    ['2 May in the year 1902', '1901-05-02', 1901], ['15/4/1913', '1912-04-15', 1912],
    ['15/04/13', '1912-04-15', 1912], ['04/05', '1912-04-05', 1912],
  ]) assert.equal(await check(text, value, 'loss.date', year), 'rejected', text)
})

test('matches phrases at word boundaries, normalizing historical typography and line breaks', async () => {
  for (const [text, value, field] of [
    ['off St. John’s,', 'St Johns', 'incident.area'], ['New- foundland', 'Newfoundland', 'voyage.destination'],
    ['from L0ndon', 'London', 'voyage.origin'], ['ſchooner', 'Schooner', 'vessel.kind'],
    ['The Snow-Flake', 'snow flake', 'vessel.name'], ['ﬂag BRITISH.', 'British', 'vessel.flag'],
  ]) assert.equal(await check(text, value, field), 'anchored', text)
  for (const [text, value] of [['Ireland', 'land'], ['New South Wales', 'New Wales'], ['Paris', 'Parks']])
    assert.equal(await check(text, value, 'incident.area'), 'rejected')
})

test('tonnage allows OCR digits and grouping, and never matches part of a number', async () => {
  assert.equal(await check('Gross 1,2O3.5 tons', '1203.5', 'tonnage.gross'), 'anchored')
  assert.equal(await check('Net 1203', '1,203', 'tonnage.net'), 'anchored')
  assert.equal(await check('1,OOO tons', '1000 tons', 'tonnage.gross'), 'anchored')
  assert.equal(await check('Gross 1,203.5t', '1203.5', 'tonnage.gross'), 'anchored')
  assert.equal(await check('1,203.5t', '1203', 'tonnage.gross'), 'rejected')
  assert.equal(await check('1,203 GRT', '1203 NRT', 'tonnage.net'), 'rejected')
  assert.equal(await check('x1,203.5', '203.5', 'tonnage.gross'), 'rejected')
  for (const value of ['1', '203', '1203', '203.5', 'tons', '12,03.5'])
    assert.equal(await check('Gross 1,203.5 tons', value, 'tonnage.gross'), 'rejected', value)
})

test('comparison checks every duplicate for overlap across readers, ignoring adjacent and rejected spans', async () => {
  const source = packet('Cape Clear Cape Clear off Cape Clear')
  const left = await review(source, [claim({ end: 2 }), claim({ start: 5, end: 7 }), claim({ value: 'Elsewhere' })])
  const right = await review(source, [claim({ start: 2, end: 4 }), claim({ start: 4, end: 7 })])
  assert.deepEqual(compare(left, right.slice(0, 1)), [{ reading: left[0], state: 'single' }])
  assert.deepEqual(compare(left, right), [{ reading: left[1], state: 'agreement' }])
  assert.deepEqual(compare([...left, ...left], []), [{ reading: left[0], state: 'single' }])
  assert.deepEqual(compare([], right), [{ reading: right[0], state: 'single' }])
  assert.deepEqual(compare([], []), [])
})

test('competing values override agreement even within one review, isolated by page, vessel and field', async () => {
  const source = packet()
  source.pages.push({ ...source.pages[0], number: 9 })
  const left = await review(source, [claim(), claim({ value: 'Cape' }), claim({ page: 9 }),
    claim({ vessel: 'Other' }), claim({ field: 'voyage.origin' })])
  const right = await review(source, [claim(), claim({ value: 'Clear' })])
  assert.deepEqual(compare(left, []).map(item => item.state), ['conflict', 'conflict', 'single', 'single', 'single'])
  assert.deepEqual(compare(left, right).map(item => item.state),
    ['conflict', 'conflict', 'single', 'single', 'single', 'conflict'])
})

test('matching the same passage allows capitalization differences in the vessel name',async()=>{
  const a=await review(packet(),[claim()])
  const b=await review(packet(),[claim({vessel:'SWAN'})])
  assert.deepEqual(compare(a,b).map(x=>x.state),['agreement'])
})
