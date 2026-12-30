// From the repository root: node research/coastal/holdout.mjs > research/coastal/holdout.json
// Sampling frame: GeoNames cities5000 (CC BY 4.0, https://www.geonames.org/)
// centers as selected and rounded for the public atlas, with GSHHG 2.3.6
// shoreline vertices. See public/atlas.html for the source and license details.
// These geographic strata balance broad coverage. They do not model traffic,
// port activity or population. The sample misses small settlements, favors
// irregular shorelines and can include estuaries and urban districts.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { indexCoast, S } from '../../public/atlas/coast.js'
import { distance } from '../../worker/geometry.js'

const bands = [
  ['Americas', 25, 'AG AI AR AW BB BL BM BQ BR BS BZ CA CL CO CR CU CW DM DO EC FK GD GF GL GP GT GY HN HT JM KN KY LC MF MQ MS MX NI PA PE PM PR SR SV SX TC TT US UY VC VE VG VI'],
  ['Europe', 20, 'AL AX BE BG CY DE DK EE ES FI FO FR GB GG GI GR HR IE IM IS IT JE LT LV MC ME MT NL NO PL PT RO SE SI SJ UA'],
  ['Africa', 20, 'AO BJ CD CG CI CM CV DJ DZ EG EH ER GA GH GM GN GQ GW KE KM LR LY MA MG MR MU MZ NA NG RE SC SD SL SN SO ST TG TN TZ YT ZA'],
  ['Asia', 25, 'AE BD BH BN CN GE HK ID IL IN IQ IR JO JP KH KP KR KW LB LK MM MO MV MY OM PH PK PS QA SA SG SY TH TL TR TW VN YE'],
  ['Oceania', 10, 'AS AU CC CK CX FJ FM GU KI MH MP NC NF NR NU NZ PF PG PN PW SB TK TO TV VU WF WS'],
]
const unpack = (file) => gunzipSync(readFileSync('public/atlas/' + file + '.gz'))
const { xs, ys, groups, rings } = indexCoast(unpack('coast.bin'))
const rad = Math.PI / 180
const separation = (a, b) => distance(a.lat * rad, b.lat * rad, (a.lon - b.lon) * rad)

// In the atlas's even-odd fill, lake shores and islands inside lakes
// are nested rings. Only accept exterior rings bordering open water.
function coastRing(group) {
  const vertex = group ? groups[group - 1] : 0
  const x = xs[vertex], y = ys[vertex]
  for (let k = 0; k < rings.length; k += 6) {
    const first = rings[k + 4], end = rings[k + 5]
    if (group >= first && group < end) continue
    if (x < rings[k] || x > rings[k + 2] || y < rings[k + 1] || y > rings[k + 3]) continue
    let inside = false
    for (let i = first ? groups[first - 1] : 0, j = groups[end - 1] - 1; i < groups[end - 1]; j = i++) {
      if ((ys[i] > y) === (ys[j] > y)) continue
      if (x < ((xs[j] - xs[i]) * (y - ys[i])) / (ys[j] - ys[i]) + xs[i]) inside = !inside
    }
    if (inside) return false
  }
  return true
}

// Require an actual shoreline vertex within 5 km. The padded Mercator box
// skips runs of 64 vertices, then the atlas great-circle distance decides.
function coastal(city) {
  const a = city.lat * rad
  const x = S * (0.5 + city.lon / 360)
  const y = S * (0.5 - Math.asinh(Math.tan(a)) / (2 * Math.PI))
  const pad = (S * 6) / (2 * Math.PI * 6371.0088 * Math.cos(a))
  for (let i = 0; i < groups.length; i += 5) {
    if (groups[i] > x + pad || groups[i + 1] > y + pad || groups[i + 2] < x - pad || groups[i + 3] < y - pad) continue
    for (let j = i ? groups[i - 1] : 0; j < groups[i + 4]; j++) {
      const b = Math.atan(Math.sinh((0.5 - ys[j] / S) * 2 * Math.PI))
      if (distance(a, b, ((xs[j] - x) / S) * 2 * Math.PI) <= 5) {
        if (coastRing(i)) return true
        break
      }
    }
  }
  return false
}

// Draw in SHA-256 order, at most three per country, only centers with
// population at least 20,000 and 75 km separation from any other sample center.
// The only use of the original centers is to exclude nearby towns. No
// catalog, readings, archival leads or atlas query results enter this draw.
// Once the 22 gaps in the diagnostic set had been seen, draw a separate
// validation set in a different stable order for measuring the final build.
// Freeze an untouched fourth draw on top of the three previously published
// cohorts. No discovery results, atlas counts or source availability in the seed.
// The gap audit deliberately conditions on NO prior shipped lead in the
// previous release. Only this draw uses pinned old outcomes. It is a stress
// test and cannot be pooled with the unconditional draws.
// Independent check after the data freeze. Only smaller towns. No API
// queries or conditioning on whether we found anything in these locations.
const small = process.argv[2] === '--small'
const gaps = process.argv[2] === '--empty'
const fresh = small || gaps || process.argv[2] === '--fresh'
const validation = fresh || process.argv[2] === '--validation'
assert.ok(process.argv.length === (validation ? 3 : 2))
const original = JSON.parse(readFileSync('research/coastal/locations.json'))
if (validation) original.push(...JSON.parse(readFileSync('research/coastal/holdout.json')))
if (fresh) original.push(...JSON.parse(readFileSync('research/coastal/validation.json')))
if (gaps || small) original.push(...JSON.parse(readFileSync('research/coastal/fresh.json')))
if (small) original.push(...JSON.parse(readFileSync('research/coastal/empty.json')))
const candidates = JSON.parse(unpack('places'))
  .filter((r) => small ? r[5] >= 5000 && r[5] < 20000 : r[5] >= (gaps ? 5000 : 20000))
  .map(([town, country, , lon, lat]) => ({
    name: town + ', ' + country,
    country,
    lat,
    lon,
    rank: createHash('sha256').update(small ? 'coastal-small:' : gaps ? 'coastal-empty:' : fresh ? 'coastal-discovery-4:' : validation ? 'validation:' : '').update(JSON.stringify([town, country, lat, lon])).digest('hex'),
  }))
  .sort((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0))

const callBaseline = gaps ? (await import('node:url')).pathToFileURL(process.env.COASTAL_BASE + '/research/coastal/local.mjs') : null
async function draw(call) {
  const gapBuffer = (gaps || small) ? 50 : 75
  const sample = []
  const byCountry = new Map()
  for (const [region, quota, countries] of bands) {
    const codes = new Set(countries.split(' '))
    let count = 0
    for (const city of candidates) {
      const { name, country, lat, lon } = city
      if (!codes.has(country) || (byCountry.get(country) || 0) >= 3) continue
      if (original.some((p) => separation(p, city) < gapBuffer)) continue
      if (sample.some((p) => p.name === name || separation(p, city) < gapBuffer)) continue
      if (!coastal(city)) continue
      if (call) {
        const area = await call('/api/atlas?' + new URLSearchParams({ lat, lon, radiusKm: 25 }))
        const d = area.discovery.coastal
        assert.ok(!d.history)
        if (area.totalRecords || d.readings.length || d.regional.length || area.studies.length || area.questions.length) continue
      }
      sample.push({ name, region, lat, lon, radiusKm: 25 })
      byCountry.set(country, (byCountry.get(country) || 0) + 1)
      if (++count === quota && !gaps) break
    }
    if (!gaps) assert.equal(count, quota, region)
  }
  // Some bands cannot fill the original quota with blank circles. Round
  // robin available places in the original band order, without replacement.
  if (gaps) {
    const pools = bands.map(([name]) => sample.filter((r) => r.region === name))
    sample.length = 0
    while (sample.length < 100) {
      assert.ok(pools.some((pool) => pool.length), 'Not enough empty locations')
      for (const pool of pools) {
        if (pool.length) sample.push(pool.shift())
        if (sample.length === 100) break
      }
    }
  }
  assert.equal(sample.length, 100)
  console.log('[\n' + sample.map((p) => '  ' + JSON.stringify(p)).join(',\n') + '\n]')
}
if (gaps) await (await import(callBaseline)).withAtlas(draw)
else await draw()
