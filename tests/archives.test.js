import test from 'node:test'
import assert from 'node:assert/strict'
import features from '../catalog/features.json' with { type: 'json' }
import { allowed, inspect, safeValue } from '../worker/evidence.js'

const task = { anchors: ['Justicia'], topic: 'ss-justicia-1918' }
const citation = {
  url: 'https://www.rmg.co.uk/stories/maritime-history/a-tug-log',
  field: 'answer',
  anchor: 'Justicia',
  value: 'at 9.15 a.m.',
  excerpt: 'The tug took Justicia in tow at 9.15 a.m. under escort.',
  page: 'Tug log',
}
test('the reviewed archive routes include featured citations and reject unrelated paths and queries', () => {
  for (const row of features) for (const [, url] of row.links) assert.ok(allowed(url), url)
  for (const url of [
    'https://www.titanicinquiry.org/downloads/unknown.pdf',
    'https://www.archives.gov/unknown',
    'https://www.archives.gov.evil.example/chicago/highlights/eastland',
    'https://www.rmg.co.uk/stories/maritime-history/a-tug-log?next=other',
    'https://info@www.rmg.co.uk/stories/maritime-history/a-tug-log',
    'http://www.rmg.co.uk/stories/maritime-history/a-tug-log',
  ])
    assert.equal(allowed(url), undefined)
})
test('a relevant phrase matches the actual passage with whitespace and case tolerance only', async (t) => {
  const html = '<p>The tug took <i>Justicia</i> in tow AT&nbsp;9.15 a.m.\nunder escort.</p>'
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(html, { headers: { 'content-type': 'text/html' } }),
  )
  assert.ok(safeValue('answer', citation.value))
  assert.equal((await inspect(citation, task)).state, 'text matched')
  const check = async (value, excerpt) => (await inspect({ ...citation, value, excerpt }, task)).state
  assert.equal(await check('at 9.10 a.m.', citation.excerpt.replace('9.15', '9.10')), 'excerpt not found')
  assert.equal(
    await check('at 9.15 a.m.', citation.excerpt.replace('escort.', 'escort!')),
    'excerpt not found',
  )
  const n = fetch.mock.callCount()
  assert.equal(await check('under escort', citation.excerpt), 'answer off topic')
  assert.equal(
    await check('at 9.15 a.m.', citation.excerpt.replace('Justicia', 'Lucia')),
    'connection missing',
  )
  assert.equal(fetch.mock.callCount(), n)
})

// A tiny two-page document with real PDF objects and one relevant sentence.
// Generate it locally so CI exercises the parser without a network or a binary fixture.
function report() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    ...[6, 7].map(
      (id) =>
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 600] /Resources << /Font << /F1 5 0 R >> >> /Contents ' +
        id +
        ' 0 R >>',
    ),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ...['Preface', citation.excerpt].map((s) => {
      const data = 'BT /F1 12 Tf 10 400 Td (' + s + ') Tj ET\n'
      return '<< /Length ' + data.length + ' >>\nstream\n' + data + 'endstream'
    }),
  ]
  let pdf = '%PDF-1.4\n'
  let xref = 'xref\n0 8\n0000000000 65535 f \n'
  for (const [i, obj] of objects.entries()) {
    xref += String(pdf.length).padStart(10, '0') + ' 00000 n \n'
    pdf += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  }
  return pdf + xref + 'trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n' + pdf.length + '\n%%EOF'
}

test('only the cited physical page of a fixed public PDF can verify the passage', async (t) => {
  const url = 'https://www.titanicinquiry.org/downloads/LusitaniaInquiry.pdf'
  const fetch = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(report(), { headers: { 'content-type': 'application/pdf' } }),
  )
  const check = async (page) => (await inspect({ ...citation, url, page }, task)).state
  assert.equal(await check('Introduction'), 'PDF page required')
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(await check('PDF page 2'), 'text matched')
  assert.equal(await check('p. 1'), 'excerpt not found')
  assert.equal(await check('PDF page 3'), 'archive unavailable')
  fetch.mock.mockImplementation(
    async () => new Response(citation.excerpt, { headers: { 'content-type': 'application/pdf' } }),
  )
  assert.equal(await check('PDF page 2'), 'archive unavailable')
  fetch.mock.mockImplementation(
    async () =>
      new Response(report(), { headers: { 'content-type': 'application/pdf', 'content-length': '5000001' } }),
  )
  assert.equal(await check('PDF page 2'), 'archive unavailable')
})
