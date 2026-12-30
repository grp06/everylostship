import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chart } from '../research/coastal/charts.mjs'
import { chartLead } from '../worker/tail-charts.js'
import charts from '../worker/tail-charts.json' with { type: 'json' }
import { distance } from '../worker/geometry.js'

test('the chart index has bounded local sheets and auditable, scale-ordered links', () => {
  assert.equal(charts.length, 443)
  const ids = new Set()
  let lastScale = 0
  for (const row of charts) {
    const [south, north, west, east, scale, id, revision, number, name, year] = row
    assert.equal(row.length, 10)
    assert.ok(-90 <= south && south < north && north <= 90)
    assert.ok(-180 <= west && west < east && east <= 180 && east - west < 10)
    const r = Math.PI / 180
    const km = distance(south * r, north * r, (east - west) * r)
    assert.ok(km > 0 && km <= 180)
    assert.ok(Number.isInteger(scale) && scale >= Math.max(lastScale, 1000) && scale <= 250000)
    lastScale = scale
    assert.ok(Number.isSafeInteger(id) && id > 0 && !ids.has(id))
    assert.ok(Number.isSafeInteger(revision) && revision > 0)
    ids.add(id)
    assert.match(number, /^\d+[A-Za-z]?$/)
    assert.ok(name.trim() && Number.isInteger(year) && year >= 1800 && year <= 1975)
    const lead = chartLead({ lat: (south + north) / 2, lon: (west + east) / 2, radiusKm: 1 })
    assert.match(lead.url, /^https:\/\/commons\.wikimedia\.org\/\?curid=\d+$/)
    assert.match(lead.summary, /Never use it for navigation/)
    assert.ok(lead.question.endsWith('?'))
    assert.deepEqual(Object.keys(lead).sort(),
      ['kind', 'name', 'publisher', 'question', 'summary', 'title', 'url', 'year'])
  }
})

test('only center containment counts, respecting signed hemispheres and overlap priority', () => {
  const lead = chartLead({ lat: 12.769, lon: 44.91, radiusKm: 1 })
  assert.equal(lead.kind, 'chart')
  assert.equal(lead.name, 'Little Aden Harbour')
  assert.equal(lead.year, 1957)
  assert.equal(lead.title, 'Admiralty Chart No. 3662')
  assert.equal(lead.url, 'https://commons.wikimedia.org/?curid=144783679')
  assert.equal(lead.publisher, 'UK Hydrographic Office via Wikimedia Commons')
  assert.match(lead.summary, /1:7,200/)
  assert.equal(chartLead({ lat: 12.769, lon: 44.85, radiusKm: 250 }), undefined)
  assert.equal(chartLead({ lat: -21.12, lon: -175.2 }).name, 'Tongatabu')
  assert.equal(chartLead({ lat: -21.12, lon: 175.2 }), undefined)
  assert.equal(chartLead({ lat: -1.5, lon: 174.95 }).name, 'Tabiteuea South Lagoon')
  assert.equal(chartLead({ lat: 1.5, lon: 174.95 }), undefined)
  assert.equal(chartLead({ lat: -1.5, lon: -174.95 }), undefined)
  assert.equal(chartLead({ lat: NaN, lon: 0 }), undefined)
  // The smaller-scale sheet here is older and ranks second.
  assert.equal(chartLead({ lat: 35.9, lon: 14.51 }).year, 1909)
})

test('reject ambiguous scales, dates, titles, licensing and malformed or inverted map bounds', () => {
  const text = `{{Map
|description={{en|1=Nautical chart of Little Aden Harbour, at a scale of 1:7,200.}}
|date=1957-11-08
|author={{Creator:United Kingdom Hydrographic Office}}
|scale=7200
|warp_status=warped
|latitude=12.75/12.78
|longitude=44.88/44.93
}}

=={{int:license-header}}==
{{PD-UKGov}}

[[Category:Admiralty Charts 3401-4000|3662_1957]]
[[Category:Admiralty Charts Region H: Southern Indian Ocean]]`
  const parse = (source, title = 'File:Admiralty Chart No 3662 Little Aden Harbour, Published 1957.jpg') =>
    chart({ pageid: 1, title, revisions: [{ revid: 2, slots: { main: { '*': source } } }] })
  assert.deepEqual(parse(text), [12.75, 12.78, 44.88, 44.93, 7200, 1, 2, '3662', 'Little Aden Harbour', 1957])
  for (const [key, replacement] of [
    ['12.75/12.78', '12.78/12.75'],
    ['12.75/12.78', '12.75/92.78'],
    ['12.75/12.78', '12.75/15.78'],
    ['44.88/44.93', '179.98/-179.98'],
    ['44.88/44.93', '44.88/44.88'],
    ['44.88/44.93', '-44.93/-44.88'],
    ['44.88/44.93', '44.88/unknown'],
    ['44.88/44.93', '44.88/44.93\n|longitude=44/45'],
    ['warp_status=warped', 'warp_status=unwarped'],
    ['PD-UKGov', 'CC-BY'],
    ['date=1957', 'date=1954'],
    ['date=1957-11-08', 'date=1957-02-30'],
    ['scale=7200', 'scale=500000'],
    ['scale=7200', 'scale=72000'],
    ['1:7,200', '1:7,500'],
    ['Little Aden Harbour', 'River Harbour'],
    ['3662_1957', '3663_1957'],
  ]) assert.equal(parse(text.replace(key, replacement)), undefined, replacement)
  assert.equal(parse(text, 'File:Admiralty Chart No 3662 Little Aden Harbour, Published 1957, New Edition 1981.jpg'), undefined)
})
