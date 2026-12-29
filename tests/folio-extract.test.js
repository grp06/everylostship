import test from 'node:test'
import assert from 'node:assert/strict'
import { extract } from '../public/folio/extract.js'

const words = text => text.split(/\s+/).map(text => ({ text, box: null }))
const page = (text, number = 1) => ({ number, width: 800, height: 1200, method: 'text', words: words(text) })
const packet = (...pages) => ({
  schema: 'els.folio/1',
  document: { kind: 'text', title: 'Shipping intelligence', url: '', sha256: '0'.repeat(64) },
  pages,
})
const read = (text, subjects) => extract(packet(page(text)), subjects)
const fields = proposals => Object.fromEntries(proposals.map(p => [p.field, p.value]))
const dates = proposals => proposals.filter(p => p.field.endsWith('.date'))

test('a shipping notice supplies identity, route, tonnage, casualty and a complete original citation', () => {
  const note = 'The Norwegian barque Northern Light, 1,246 tons gross and 953 tons net, bound from New York to Lisbon, foundered off Cape Clear on the 3rd of March, 1891.'
  const source = packet(page('Other notices.'), page('Shipping intelligence. ' + note + ' Prices unchanged.', 7))
  const before = structuredClone(source)
  const claims = extract(source, ['Imaginary', 'Northern'])
  assert.deepEqual(source, before)
  assert.deepEqual(fields(claims), {
    'vessel.name': 'Northern Light', 'vessel.flag': 'Norwegian', 'vessel.kind': 'barque',
    'tonnage.gross': '1246', 'tonnage.net': '953', 'voyage.origin': 'New York',
    'voyage.destination': 'Lisbon', 'incident.area': 'Cape Clear', 'sinking.date': '1891-03-03',
  })
  assert.equal(claims.length, 9)
  for (const p of claims) {
    assert.deepEqual(p, { page: 7, start: 2, end: 2 + words(note).length, vessel: 'Northern Light', field: p.field, value: p.value })
    assert.equal(source.pages[1].words.slice(p.start, p.end).map(w => w.text).join(' '), note)
  }
})

test('inquiry and register language, abbreviations, leap years and multiple distinct stages', () => {
  const inquiry = 'The Court finds that the British steamship “White Rose” was stranded on the 29th day of Feb., 1896, near St. Ives.'
  assert.deepEqual(fields(read(inquiry)), {
    'vessel.name': 'White Rose', 'vessel.flag': 'British', 'vessel.kind': 'steamship',
    'grounding.date': '1896-02-29', 'incident.area': 'St. Ives',
  })
  const report = 'The S.S. Ivy, gross tonnage 1,234, net tonnage 840, caught fire on May 2, 1899, was abandoned on May 3, 1899, and sank on 1899-05-04.'
  assert.deepEqual(fields(read(report)), {
    'vessel.name': 'Ivy', 'tonnage.gross': '1234', 'tonnage.net': '840',
    'fire.date': '1899-05-02', 'abandonment.date': '1899-05-03', 'sinking.date': '1899-05-04',
  })
  assert.equal(fields(read('On 6 Sept. 1878 the brig Mercy was wrecked in the Bay of Biscay.'))['loss.date'], '1878-09-06')
  assert.equal(fields(read('On 6 Sept. 1878 the brig Mercy was wrecked in the Bay of Biscay.'))['incident.area'], 'Bay of Biscay')
})

test('hints require an exact printed identity, never supplying a vessel, date or location', () => {
  assert.deepEqual(read('She sank on 7 May 1907 near Brest.', ['Dawn']), [])
  assert.deepEqual(read('The ship was lost at sea.', ['Dawn']), [])
  assert.deepEqual(read('Dawn II was abandoned on 10 June 1906.', ['Dawn']), [])
  assert.equal(fields(read('Dawn was abandoned on 10 June 1906.', ['DAWN']))['abandonment.date'], '1906-06-10')
  assert.equal(fields(read('The schooner Dawn II foundered on 10 June 1906.', ['Dawn']))['vessel.name'], 'Dawn II')
})

test('do not attach a departure, discovery, hearing, rescue or disputed date to an incident', () => {
  for (const line of [
    'The steamer Finch sailed from Hull on 1 July 1891 and later sank off Lundy.',
    'On 1 July 1891 the court opened an inquiry into the loss of the steamer Finch.',
    'The wreck of the steamer Finch was discovered on 1 July 1891.',
    'On 1 July 1891 the crew of the steamer Finch was rescued after she sank.',
    'The steamer Finch ran aground off Dover and was refloated on 1 July 1891.',
    'The steamer Finch was reported lost on 1 July 1891.',
    'On 1 July 1891 the schooner Finch sank another ship.',
    'The steamer Finch was not lost on 1 July 1891.',
    'It is feared the steamer Finch foundered on 1 July 1891.',
    'The steamer Finch almost ran aground on 1 July 1891.',
    'The steamer Finch sank on 1 July 1891 but the date is disputed.',
    'The steamer Finch sank on 1 July 1891 or 2 July 1891.',
    ...['29 Feb 1900', '31st April 1888', '3th March 1887', '1898-14-13', '1-3 May 1890', '2 March', 'about 3 March 1888', '03/04/1898'].map(d => 'The steamer Finch sank on ' + d + '.'),
  ]) assert.deepEqual(dates(read(line)), [], line)
})

test('keep independent accounts and separate vessels tied to their own evidence', () => {
  const snippets = [
    'The schooner Lark sank on June 8, 1896.',
    'The brig Martin was lost on 7 June 1896.',
    'The schooner Lark sank on June 9, 1896.',
  ]
  const source = page(snippets.join(' '))
  const proposals = dates(extract(packet(source)))
  assert.deepEqual(proposals.map(p => [p.vessel, p.value]), [['Lark', '1896-06-08'], ['Martin', '1896-06-07'], ['Lark', '1896-06-09']])
  assert.deepEqual(proposals.map(p => source.words.slice(p.start, p.end).map(w => w.text).join(' ')), snippets)
  assert.deepEqual(dates(read('The steamer Rose rescued the crew of the brig Lily which sank on 1 May 1882.')), [])
  assert.deepEqual(dates(read('The brig Lily sank on 1 May 1882 but sank on 2 May 1882.')), [])
})

test('a collision partner is not the source of the subject’s particulars or later fate', () => {
  const claims = read('The S.S. Amber was in collision with the French barque Pearl off Dover on 2 May 1891 and the latter sank on 3 May 1891.')
  assert.deepEqual(fields(claims), { 'vessel.name': 'Amber', 'collision.date': '1891-05-02', 'incident.area': 'Dover' })
})

function row(y, cells) {
  return cells.flatMap(([x, text]) => words(text).map((word,i) => ({
    ...word, box: [x + i*160, y+i%3, x + i*160+125, y+i%3+70],
  })))
}

test('aligned loss returns use row-local evidence and the printed section and year', () => {
  const title = row(100, [[3500, 'FOUNDERED 1892']])
  const header = row(300, [[100, 'No.'], [900, 'Name'], [2100, 'Net'], [2700, 'Gross'], [3400, 'Flag'], [4100, 'Description'], [5100, 'Voyage'], [6500, 'Cargo'], [7400, 'Circumstances and Place'], [9000, 'Date']])
  const first = row(500, [[100, '3004'], [900, 'Silver Bell'], [2100, '730'], [2700, '1,001'], [3400, 'British'], [4100, 'Steamer'], [5100, 'Hull to Riga'], [6500, 'Coal'], [7400, 'Off Cape Race'], [9000, '5th Feb.']])
  const second = row(680, [[100, '3005'], [900, 'Robin'], [2100, '220'], [3400, 'Dutch'], [4100, 'Brig'], [5100, 'Brest to Cork'], [7400, 'Near Lundy'], [9000, 'Prior to 9th Feb.']])
  const source = packet({ ...page('', 4), method: 'embedded', words: [...title, ...header, ...first, ...second] })
  const claims = extract(source)
  const start = title.length + header.length
  const silver = claims.filter(p => p.vessel === 'Silver Bell')
  assert.deepEqual(fields(silver), {
    'vessel.name': 'Silver Bell', 'vessel.kind': 'steamer', 'vessel.flag': 'British', 'tonnage.net': '730',
    'tonnage.gross': '1001', 'voyage.origin': 'Hull', 'voyage.destination': 'Riga',
    'incident.area': 'Cape Race', 'sinking.date': '1892-02-05',
  })
  for (const p of silver) assert.deepEqual([p.page, p.start, p.end], [4, start, start + first.length])
  assert.deepEqual(fields(claims.filter(p => p.vessel === 'Robin')), {
    'vessel.name': 'Robin', 'vessel.kind': 'brig', 'vessel.flag': 'Dutch', 'tonnage.net': '220',
    'voyage.origin': 'Brest', 'voyage.destination': 'Cork', 'incident.area': 'Lundy',
  })
})

test('ignore untrusted hints, invalid packets, overlong sentences and oversized pages', () => {
  for (const invalid of [null, {}, packet(null), packet({ number: 2, words: [null] }), packet(page('x'.repeat(500))), packet(page('word '.repeat(105) + 'SS Grey sank on 4 May 1910.'))]) {
    assert.deepEqual(extract(invalid, [null, {}, '.*']), [])
  }
  assert.deepEqual(extract(packet({ number: 1, words: Array(100001).fill({ text: 'Sank', box: null }) })), [])
})

test('an explicit inquiry finding can date an event, a hearing cannot', () => {
  const claim = 'The Court finds that the loss of the steamship Queen of the North occurred off Cape Clear on 9 June 1856.'
  assert.deepEqual(fields(read(claim)), {
    'vessel.name': 'Queen of the North', 'vessel.kind': 'steamship',
    'loss.date': '1856-06-09', 'incident.area': 'Cape Clear',
  })
  assert.deepEqual(dates(read('An inquiry into the loss of the barque Winter was held on 9 June 1856.')), [])
  assert.deepEqual(dates(read('On 9 June 1856 the barque Winter was lost on 7 June 1856.')), [])
  assert.deepEqual(dates(read('Did the barque Winter sink on 9 June 1856?')), [])
  assert.deepEqual(dates(read('The barque Winter sank on 9 June 1856?')), [])
  assert.deepEqual(read('Dawn appeared in the newspaper.', ['Dawn']), [])
})

test('adjacent pronouns retain the antecedent in the citation and never cross pages', () => {
  const first = 'The steamer Evening Star left Cork for Bristol on 9 May 1876.'
  const next = 'She ran aground on the rocks off Lundy on 11 May 1876.'
  const claims = read(first + ' ' + next)
  assert.equal(fields(claims)['voyage.origin'], 'Cork')
  assert.equal(fields(claims)['voyage.destination'], 'Bristol')
  assert.equal(fields(claims)['incident.area'], 'Lundy')
  assert.deepEqual(dates(claims), [{
    page: 1, start: 0, end: words(first + ' ' + next).length,
    vessel: 'Evening Star', field: 'grounding.date', value: '1876-05-11',
  }])
  assert.deepEqual(dates(extract(packet(page(first), page(next, 3)))), [])
  assert.deepEqual(dates(read(first + ' Correspondence follows. ' + next)), [])
  assert.deepEqual(dates(read('SS Violet collided with SS Rose. ' + next)), [])
})

test('different subjects with separate predicates are quoted independently', () => {
  const left = 'The schooner Ruby was lost off Brest on 3 May 1880'
  const right = 'the brig Opal sank off Cork on 7 May 1880.'
  const claims = dates(read(left + ' and ' + right))
  assert.deepEqual(claims.map(p => [p.vessel, p.value, p.start, p.end]), [
    ['Ruby', '1880-05-03', 0, words(left).length],
    ['Opal', '1880-05-07', words(left).length + 1, words(left + ' and ' + right).length],
  ])
})

test('do not project a section across a new header or use undated or conflicting cells', () => {
  const header = y => row(y, [[400, 'Vessel'], [1800, 'Gross'], [3400, 'From'], [4800, 'To'], [6400, 'Place'], [8500, 'Date']])
  const entry = (y, name, area, date) => row(y, [[400, name], [1800, '450'], [3400, 'Malta'], [4800, 'Hull'], [6400, area], [8500, date]])
  const source = packet({ ...page('', 9), method: 'vision', words: [
    ...row(100, [[3300, 'COLLISION']]), ...header(250),
    ...entry(400, 'Primrose', 'Off Dover', '3rdMay'),
    ...entry(600, 'Thistle', 'Sank off Cork', '3 May 1890'),
    ...row(800, [[3300, 'BURNT']]), ...header(950),
    ...entry(1100, 'Daisy', 'At Lisbon', '12th June 1890'),
    ...entry(1300, 'Lilac', 'At Brest', 'do.'),
  ] })
  assert.deepEqual(dates(extract(source)).map(p => p.vessel), ['Daisy'])
  source.document.year = 1890
  const events = dates(extract(source))
  assert.deepEqual(events.map(p => [p.vessel, p.field, p.value]), [
    ['Daisy', 'fire.date', '1890-06-12'],
  ])
  const plain = packet(page('The steamer Primrose caught fire on 3 May.'))
  plain.document.year = 1890
  assert.deepEqual(dates(extract(plain)), [])
})

test('bounded deterministic output on a long page and malformed word arrays', () => {
  const many = page('The schooner Bluebell sank off Cork on 3 May 1890. '.repeat(2500).trim())
  const result = extract(packet(many))
  assert.equal(result.length, 2000)
  assert.deepEqual(extract(packet(many)), result)
  assert.deepEqual(extract(packet({ number: 1, words: Array(10) })), [])
})

test('distinguish the cause of sinking from a date bound and respect a withdrawn report', () => {
  assert.equal(fields(read('The steamer Violet was sunk by a mine off Dover on 8 May 1917.'))['sinking.date'], '1917-05-08')
  assert.deepEqual(dates(read('The steamer Violet had sunk by 8 May 1917.')), [])
  assert.deepEqual(dates(read('The steamer Violet sank on 8 May 1917. That report was false.')), [])
  const passage = 'On 5 May 1891 the steamer Robin was on passage from Hull to Riga when she foundered in a gale off Skagen.'
  assert.deepEqual(fields(read(passage)), {
    'vessel.name': 'Robin', 'vessel.kind': 'steamer', 'voyage.origin': 'Hull',
    'voyage.destination': 'Riga', 'incident.area': 'Skagen', 'sinking.date': '1891-05-05',
  })
})

test('broken OCR and headline verbs are not ship names',()=>{
  for(const notice of ['LINER FOUNDERS IN TERRIFIC STORM.', 'MANY The steamer also sustained damage.', 'The s.s. Thist!emor left Cardiff.'])
    assert.deepEqual(read(notice),[])
})

test('inquiry opening distinguishes a dated loss from an approximate one',()=>{
  const intro='A hearing on 8 May 1901 into the circumstances attending the loss of the British steamship “CORAL,” of Bristol, in or near Lyme Bay, on '
  const exact=fields(read(intro+'the 4th day of February, 1901, whereby loss of life ensued.'))
  assert.equal(exact['loss.date'],'1901-02-04')
  assert.equal(exact['incident.area'],'in or near Lyme Bay')
  assert.deepEqual(dates(read(intro+'or about the 4th of February, 1901.')),[])
  assert.deepEqual(read('The s.s. " Brok!en" left port.'),[])
})
