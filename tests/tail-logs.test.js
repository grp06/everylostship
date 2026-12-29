import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gzipSync } from 'node:zlib'
import logs from '../worker/tail-logs.json' with { type: 'json' }
import { logLead } from '../worker/tail-logs.js'

test('the offline CLIWOC sample has named voyages, unique days and sorted latitude bands', () => {
  assert.ok(gzipSync(JSON.stringify(logs)).length < 260_000)
  const entries = new Set()
  const voyages = new Set()
  for (const [band, encoded] of Object.entries(logs.bands)) {
    let previous = -90
    for (const [lat, lon, doi, date, wind, weather, estimated] of JSON.parse(encoded)) {
      assert.ok(lat >= previous && lat <= 90 && Math.abs(lon) <= 180)
      assert.equal(Math.floor(lat), Number(band))
      previous = lat
      assert.ok(Number.isInteger(doi) && doi >= 745984 && doi <= 753076)
      const [name, from, to] = logs.ships[doi]
      assert.ok(name && !/unknown|desconocido|inconnu|\?/i.test(name))
      assert.ok((!from && !to) || (from && to && from !== to))
      voyages.add(doi)
      const key = doi + '/' + date
      assert.ok(!entries.has(key))
      entries.add(key)
      const iso = String(date).replace(/^(....)(..)(..)$/, '$1-$2-$3')
      assert.equal(new Date(iso).toISOString().slice(0, 10), iso)
      assert.ok(date >= 17500101 && date < 18550101)
      assert.ok(Number.isInteger(weather) && weather >= 0 && weather < 128)
      assert.ok(weather || (Number.isInteger(wind) && wind >= 1 && wind <= 362))
      assert.ok(estimated === 0 || estimated === 1)
    }
  }
  assert.equal(entries.size, 20975)
  assert.equal(voyages.size, 1002)
  assert.equal(voyages.size, Object.keys(logs.ships).length)
})

// Checked against PANGAEA's published daily tables, independent of the JSON generator.
test('the dated voyage link identifies a real daily observation without a map marker', () => {
  const lead = logLead({ lat: 11.03, lon: -23.77, radiusKm: 1 })
  assert.equal(lead.kind, 'log')
  assert.equal(lead.name, 'Henriette Clasina')
  assert.equal(lead.year, 1836)
  assert.equal(lead.km, 0)
  assert.equal(lead.publisher, 'PANGAEA')
  assert.equal(lead.url, 'https://doi.org/10.1594/PANGAEA.749569')
  assert.match(lead.title, /Henriette Clasina.*Amsterdam to Batavia.*1836-10-02/)
  assert.match(lead.summary, /1836-10-02.*calm conditions.*position and date are approximate/)
  assert.match(lead.question, /1836-10-02.*wind/)
  assert.doesNotMatch(JSON.stringify(lead), /11\.03|-23\.77|sank|wreck|grounded/i)
  for (const field of ['slug', 'cell', 'lat', 'lon', 'position', 'href']) assert.ok(!(field in lead))
})

test('an approximate historical entry must still land within the exact search radius', () => {
  const area = { lat: 13.09, lon: -59.6 }
  assert.equal(logLead({ ...area, radiusKm: 10 }), undefined)
  const lead = logLead({ ...area, radiusKm: 11 })
  assert.ok(lead.km > 10.9 && lead.km < 11)
  assert.equal(lead.name, 'Echo')
  assert.equal(lead.url, 'https://doi.org/10.1594/PANGAEA.748774')
  assert.match(lead.summary, /1837-03-19.*variable winds.*about 11 km from/)
  assert.equal(logLead({ lat: 0, lon: 0, radiusKm: 1 }), undefined)
})

test('entries retain reported weather and disclose dead reckoning', () => {
  const fog = logLead({ lat: -61.08, lon: -74.8, radiusKm: 1 })
  assert.equal(fog.url, 'https://doi.org/10.1594/PANGAEA.747943')
  assert.match(fog.summary, /1820-12-02.*Conway.*rain and fog/)
  const estimate = logLead({ lat: -32.95, lon: 16, radiusKm: 1 })
  assert.match(estimate.summary, /1840-03-26.*west.*dead reckoning.*approximate/)
  const ice = logLead({ lat: 70.1, lon: 1.82, radiusKm: 1 })
  assert.match(ice.summary, /1791-05-04.*Hoop.*ice at sea/)
  assert.equal(ice.url, 'https://doi.org/10.1594/PANGAEA.749630')
})
