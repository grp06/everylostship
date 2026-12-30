// From the project root with Node 24+, run `node research/coastal/baseline.mjs`
// to replay the pinned snapshot without the databases. With all three public
// databases, --verify remeasures it locally. Only --write replaces the file.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const load = (file) => JSON.parse(readFileSync(file, 'utf8'))
const locations = load('research/coastal/locations.json')
const snapshot = 'research/coastal/baseline.json'
const atlas = load('public/data/atlas/index.json')
const locationsSha256 = createHash('sha256').update(JSON.stringify(locations)).digest('hex')

async function measure() {
  const { withAtlas } = await import('./local.mjs')
  return withAtlas(async (call) => {
    const rows = []
    for (const { name, lat, lon, radiusKm } of locations) {
      const path = '/api/atlas?' + new URLSearchParams({ lat, lon, radiusKm })
      const area = await call(path)
      const unique = new Set()
      let detailsChecked = 0,
        openDetails = 0,
        reports = 0,
        page = area,
        after = 0
      while (true) {
        for (const row of page.records) {
          if (!after && !unique.has(row.slug)) {
            const detail = await call(row.detail)
            assert.equal(detail.slug, row.slug)
            detailsChecked++
            if (detail.status === 'open' && detail.question?.trim()) openDetails++
          }
          unique.add(row.slug)
          reports++
        }
        if (page.next === null) break
        assert.ok(page.next > after, name)
        after = page.next
        page = await call(path + '&after=' + after)
      }
      assert.equal(reports, area.totalRecords, name)
      rows.push({
        name,
        reports,
        unique: unique.size,
        studies: area.studies.length,
        questions: area.questions.length,
        detailsChecked,
        openDetails,
      })
    }
    return { edition: atlas.edition, locationsSha256, rows }
  })
}

const mode = process.argv[2]
assert.ok([undefined, '--verify', '--write'].includes(mode) && process.argv.length <= 3, 'Use --verify or --write')
assert.equal(locations.length, 100)
assert.equal(new Set(locations.map((p) => p.name)).size, locations.length)
const result = mode ? await measure() : load(snapshot)
assert.equal(result.edition, atlas.edition)
assert.equal(result.locationsSha256, locationsSha256)
assert.equal(result.rows.length, locations.length)
for (const [i, row] of result.rows.entries()) {
  assert.equal(row.name, locations[i].name)
  const { reports, unique, questions, studies, detailsChecked, openDetails } = row
  for (const value of [reports, unique, questions, studies, detailsChecked, openDetails])
    assert.ok(Number.isSafeInteger(value) && value >= 0, row.name)
  assert.ok(studies <= unique && unique <= reports && !!unique === !!reports, row.name)
  assert.ok(openDetails <= detailsChecked && detailsChecked <= unique, row.name)
  assert.ok(reports <= 50 ? detailsChecked === unique : detailsChecked > 0 && detailsChecked <= 50, row.name)
}
if (mode === '--verify') assert.deepEqual(result, load(snapshot))
if (mode === '--write') {
  const { rows, ...metadata } = result
  const body = rows.map((row) => '    ' + JSON.stringify(row)).join(',\n')
  writeFileSync(snapshot, JSON.stringify(metadata).slice(0, -1) + ',"rows":[\n' + body + '\n]}\n')
}
const count = (f) => result.rows.filter(f).length
console.log({
  mode: mode || 'snapshot',
  circles: result.rows.length,
  withReports: count((r) => r.reports > 0),
  withStudies: count((r) => r.studies > 0),
  withTownQuestions: count((r) => r.questions > 0),
  withStudiesOrTownQuestions: count((r) => r.studies + r.questions > 0),
  withOpenQuestionInReportDetails: count((r) => r.openDetails > 0),
})
