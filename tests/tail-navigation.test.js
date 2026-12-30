import assert from 'node:assert/strict'
import { test } from 'node:test'
import gauges from '../worker/tail-gauges.json' with { type: 'json' }
import ports from '../worker/tail-ports.json' with { type: 'json' }
import storms from '../worker/tail-storms.json' with { type: 'json' }
import voyages from '../worker/tail-voyages.json' with { type: 'json' }
import { navigationHistory } from '../worker/tail-navigation.js'

function checkLead(lead) {
  assert.ok(lead.name && lead.title && lead.label && lead.publisher && lead.summary)
  assert.ok(lead.question.includes('?'))
  assert.equal(new URL(lead.url).protocol, 'https:')
  for (const field of ['cell', 'slug', 'href', 'lat', 'lon', 'position', 'reports']) assert.ok(!(field in lead))
}

test('navigation point snapshots remain latitude sorted, traceable and unambiguous', () => {
  for (const [rows, count] of [[ports, 3803], [gauges, 3458], [storms, 23994]]) {
    assert.equal(rows.length, count)
    const seen = new Set()
    let prev = -90
    for (const [lat, lon, id, name, when, type] of rows) {
      assert.ok(prev <= lat && lat <= 90 && Math.abs(lon) <= 180)
      prev = lat
      assert.equal(name.trim(), name)
      assert.ok(name)
      if (rows === storms) {
        // Several dated points can legitimately belong to the same track.
        assert.match(id, /^\d{7}[NS]\d{5}$/)
        assert.equal(new Date(when).toISOString().slice(0, 10), when)
        assert.ok(when < '2025')
        assert.doesNotMatch(name, /^(unnamed|unknown|noname)$/i)
      } else {
        assert.ok(Number.isSafeInteger(id) && id > 0)
        if (rows === gauges) {
          assert.ok(Number.isInteger(when) && when >= 1600 && when <= 2025)
          assert.ok([1, 2, 4, 5, 8].includes(type))
        }
      }
      const key = rows === storms ? [lat, lon, id, when].join('/') : id
      assert.ok(!seen.has(key))
      seen.add(key)
    }
  }
})

test('only a confirmed tide gauge entry inside the circle supplies the station link and event year', () => {
  const scope = { lat: 40.533, lon: 141.533, radiusKm: 1 }
  const get = (lat) => navigationHistory({ ...scope, lat }).find((r) => r.kind === 'gauge')
  const station = get(scope.lat)
  checkLead(station)
  assert.equal(station.name, 'HACHINOHE')
  assert.equal(station.label, 'Tide gauge')
  assert.equal(station.year, 2025)
  assert.equal(station.km, 0)
  assert.match(station.summary, /tsunami event in 2025/)
  assert.equal(station.url, 'https://www.ngdc.noaa.gov/hazel/view/hazards/tsunami/runup-more-info/40763')
  assert.equal(get(scope.lat + 0.01), undefined)
})

test('a field survey or eyewitness account is never described as a station', () => {
  for (const [lat, lon, id, description] of [
    [2.444, -77.972, 9748, 'eyewitness measurement'],
    [-12.06913, -77.16673, 18054, 'post-event water height survey'],
  ]) {
    const entry = navigationHistory({ lat, lon, radiusKm: 1 }).find((r) => r.kind === 'gauge')
    checkLead(entry)
    assert.equal(entry.km, 0)
    assert.equal(entry.label, 'Coastal observation')
    assert.ok(entry.url.endsWith('/' + id))
    assert.ok(entry.summary.includes(description))
  }
})

test('date-line searches use distance to a track point without assuming a local impact', () => {
  const scope = { lat: -17.2, lon: -179.99 }
  const get = (radiusKm) => navigationHistory({ ...scope, radiusKm }).find((r) => r.kind === 'storm')
  assert.equal(get(10), undefined)
  const storm = get(13)
  checkLead(storm)
  assert.ok(storm.km > 11 && storm.km < 12)
  assert.equal(storm.year, 2016)
  assert.match(storm.summary, /Winston.*2016-02-20 UTC.*nothing about damage/)
  assert.equal(storm.url, 'https://ncics.org/ibtracs/index.php?name=v04r01-2016041S14170')
})

test('overlapping sources give one link per collection and retain their own selection and priority', () => {
  const leads = navigationHistory({ lat: 29.3, lon: -94.8, radiusKm: 25 })
  for (const lead of leads) checkLead(lead)
  assert.deepEqual(leads.map((r) => r.kind), ['light', 'storm', 'port'])
  const [, storm, port] = leads
  assert.match(storm.url, /v04r01-2008245N17323$/)
  assert.equal(port.name, 'Galveston')
  assert.ok(port.km > 2 && port.km < 3)
  assert.equal(new URL(port.url).searchParams.get('where'), 'World_Port_Index_Number=9150')
  assert.equal(new URL(port.url).searchParams.get('returnGeometry'), 'false')
  assert.deepEqual(navigationHistory({ lat: 0, lon: 0, radiusKm: 1 }), [])
})

test('whaling log links need a town in scope with the same gazetteer ID, spelling and country', () => {
  const scope = { lat: 0.3365, lon: 6.7273, radiusKm: 5 }
  const voyage = (towns) => navigationHistory(scope, towns).find((r) => r.kind === 'voyage')
  const town = { id: 'gn-2410763', name: 'São Tomé', country: 'ST' }
  assert.equal(Object.keys(voyages).length, 34)
  assert.equal(voyage([]), undefined)
  for (const changed of [{ id: 'gn-1' }, { name: 'Sao Tome' }, { country: 'BR' }]) {
    assert.equal(voyage([{ ...town, ...changed }]), undefined)
  }
  const lead = voyage([town])
  checkLead(lead)
  assert.equal(lead.name, 'Barclay')
  assert.equal(lead.year, 1851)
  assert.match(lead.summary, /1851-09-17.*Sao Tome.*cannot prove a port call/)
  assert.equal(lead.url, 'https://whalinghistory.org/av/logs/aowl/?av=AV01579')
  assert.ok(!('km' in lead))
  for (const [id, [name, country, place, vessel, ref, date, source]] of Object.entries(voyages)) {
    const [row] = navigationHistory(scope, [{ id, name, country }, town])
    assert.equal(row.kind, 'voyage')
    assert.equal(row.name, vessel)
    assert.match(ref, /^AV\d{5}$/)
    assert.equal(new URL(row.url).searchParams.get('av'), ref)
    assert.ok(row.summary.includes(place) && row.summary.includes(date) && row.summary.includes(source))
  }
})
