// Exercise the same Worker and the unfiltered first page the atlas renders.
// Do not count an expanded circle, context town, voyage mention, or chart
// feature as a local mapped report. A reading needs a named source and URL.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { withAtlas } from './local.mjs'

const load = (file) => JSON.parse(readFileSync('research/coastal/' + file + '.json'))
const baseline = load('baseline')
const snapshot = 'research/coastal/comparison.json'
const results = { edition: baseline.edition, samples: {} }
assert.deepEqual(process.argv.slice(2).filter((a) => a !== '--write'), [])
assert.equal(load('locations').length, baseline.rows.length)
const verified = new Set()
await withAtlas(async (call) => {
  for (const sample of ['locations', 'holdout', 'validation']) {
    const rows = []
    const points = load(sample)
    assert.equal(points.length, 100)
    for (const [i, { name, lat, lon, radiusKm }] of points.entries()) {
      const path = (radiusKm) => '/api/atlas?' + new URLSearchParams({ lat, lon, radiusKm })
      const area = await call(path(radiusKm))
      const { mapped, readings, regional, wider, otherTown, archive } = area.discovery.coastal
      const reports = area.totalRecords
      const prior = baseline.rows[i]
      const questions = area.studies.length + area.questions.length
      if (sample === 'locations') {
        assert.equal(prior.name, name)
        assert.equal(reports, prior.reports, name)
        assert.equal(questions, prior.studies + prior.questions, name)
      }
      if (mapped) {
        const match = area.records.find((r) => r.slug === mapped.slug)
        assert.ok(match && mapped.question?.trim(), name)
        const detail = await call(match.detail)
        assert.equal(detail.slug, mapped.slug)
        assert.ok(detail.sources.length)
        if (!mapped.source) assert.equal(detail.question, mapped.question, name)
      }
      assert.equal(Boolean(reports), Boolean(mapped), name)
      if (readings.some((r) => r.scope === 'local')) assert.equal(readings[0].scope, 'local', name)
      for (const r of [...readings, ...regional]) {
        assert.ok(r.publisher && r.year && (r.title || r.question).includes('?'), name)
        assert.equal(new URL(r.url).protocol, 'https:')
        assert.ok(r.summary || r.basis, name)
        if (r.href && !verified.has(r.href)) {
          const slug = r.href.slice('/wrecks/'.length)
          const detail = await call('/api/wrecks/' + slug)
          assert.equal(detail.slug, slug)
          verified.add(r.href)
        }
      }
      if (archive) {
        assert.ok(!reports && !readings.length && !regional.length)
        assert.ok(archive.query.startsWith(area.geography.towns[0].name + ' '))
        assert.equal(new URL(archive.url).protocol, 'https:')
      }
      if (otherTown) {
        assert.ok(!readings.length && !regional.length && otherTown.km > radiusKm && otherTown.km <= 150)
        const dest = new URL(otherTown.href, 'https://example.org')
        assert.equal(dest.pathname, '/atlas.html')
        dest.searchParams.delete('place') // Browser uses the ID only for the heading.
        const town = await call('/api/atlas?' + dest.searchParams)
        assert.equal(town.geography.towns[0].name, otherTown.name)
        const next = town.discovery.coastal
        assert.ok(next.readings.length || next.regional.length, otherTown.name)
      }
      if (wider) {
        assert.ok(!reports && wider.radiusKm > radiusKm && wider.radiusKm <= 250)
        const larger = await call(path(wider.radiusKm))
        assert.ok(wider.reports > 0)
        assert.equal(larger.totalRecords, wider.reports, name)
      }
      rows.push({
        name,
        reports,
        studiesOrTownQuestions: questions,
        featured: mapped?.slug || null,
        comparison: !!mapped?.source,
        accounts: readings.map((r) => [r.scope, r.vessel]),
        regional: regional.map((r) => [r.role, r.slug]),
        ...(archive && { search: archive.publisher }),
        ...(otherTown && { outside: otherTown.name }),
        expandKm: wider?.radiusKm || null,
      })
    }
    const count = (check) => rows.filter(check).length
    const lead = (r) => r.featured || r.accounts.length || r.regional.length
    const source = (r) => r.accounts.length || r.regional.length
    const local = (r) => r.accounts.some(([kind]) => kind === 'local')
    const summary = {
      circles: rows.length,
      reports: count((r) => r.reports),
      studiesOrTownQuestions: count((r) => r.studiesOrTownQuestions),
      reportsOrStudiesOrTownQuestions: count((r) => r.reports || r.studiesOrTownQuestions),
      // Use stricter alternatives to avoid treating route or regional
      // references as if they were readings about a local incident.
      reportOrLocalAccount: count((r) => r.reports || local(r)),
      reportOrSourceBeyondVoyage: count((r) => r.reports || r.accounts.length ||
        r.regional.some(([role]) => role === 'account' || role === 'region')),
      reportQuestion: count((r) => r.featured),
      compareSources: count((r) => r.comparison),
      account: count((r) => r.accounts.length),
      localAccount: count(local),
      regional: count((r) => r.regional.length),
      incidentMentions: count((r) => r.regional.some(([role]) => role === 'account')),
      voyageOnly: count((r) => r.regional.length && r.regional.every(([role]) => ['departure', 'destination'].includes(role))),
      regionalOrCurated: count(source),
      archiveSearchOnly: count((r) => r.search),
      outsideTown: count((r) => r.outside),
      emptyWithOutsideTown: count((r) => !r.reports && r.outside),
      newLead: count(lead),
      emptyWithSource: count((r) => !r.reports && source(r)),
      emptyWithLocalAccount: count((r) => !r.reports && local(r)),
      emptyWithVerifiedExpansion: count((r) => !r.reports && r.expandKm),
      sourceOrMappedQuestionOrAlternateSearch: count((r) => lead(r) || r.expandKm || r.outside),
      sourceOrMappedQuestionOrExpansion: count((r) => lead(r) || r.expandKm),
    }
    const pinned = sample === 'locations'
    assert.equal(summary.reports, { locations: 86, holdout: 75, validation: 80 }[sample])
    assert.equal(summary.reportQuestion, summary.reports)
    assert.ok(summary.reportOrLocalAccount >= (pinned ? 100 : sample === 'holdout' ? 86 : 80))
    assert.ok(summary.emptyWithSource >= (pinned ? 14 : sample === 'holdout' ? 25 : 2))
    assert.ok(summary.newLead >= (sample === 'validation' ? 82 : 100))
    console.log(sample, summary)
    results.samples[sample] = { summary, rows }
  }
})
if (process.argv.includes('--write')) {
  // Keep one location per line so the diff shows which leads changed.
  const parts = Object.entries(results.samples).map(([key, { summary, rows }]) =>
    '    "' + key + '": {\n' +
    '      "summary": ' + JSON.stringify(summary, null, 2).replaceAll('\n', '\n      ') + ',\n' +
    '      "rows": [\n' + rows.map((r) => '        ' + JSON.stringify(r)).join(',\n') + '\n      ]\n    }',
  )
  writeFileSync(snapshot, '{\n  "edition": "' + baseline.edition + '",\n  "samples": {\n' + parts.join(',\n') + '\n  }\n}\n')
} else assert.deepEqual(results, load('comparison'))
