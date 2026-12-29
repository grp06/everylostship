// Offline before/after replay. Compare the real API including all fields
// outside the coastal reading room. Each area counts once, even if several
// leads or overlapping port names are returned.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { withAtlas } from './local.mjs'

const base = process.env.COASTAL_BASE
assert.ok(base, 'Set COASTAL_BASE to the previous release checkout.')
const { withAtlas: earlier } = await import(pathToFileURL(resolve(base, 'research/coastal/local.mjs')))
const result = {}
const clean = ({ discovery: { coastal, ...rest }, ...row }) => ({ ...row, discovery: rest })
const count = (rows, f) => rows.filter(f).length
const mentioned = (coast) => coast.regional.some((r) => r.role === 'account')
await earlier((before) => withAtlas(async (after) => {
  for (const cohort of ['empty', 'fresh', 'small', 'locations', 'holdout', 'validation']) {
    const points = JSON.parse(readFileSync(new URL(cohort + '.json', import.meta.url)))
    assert.equal(points.length, 100)
    const rows = []
    for (const point of points) {
      const { name, lat, lon, radiusKm } = point
      const path = '/api/atlas?' + new URLSearchParams({ lat, lon, radiusKm })
      const a = await before(path)
      const b = await after(path)
      assert.deepEqual(clean(b), clean(a), name)
      const prior = a.discovery.coastal
      const next = b.discovery.coastal
      const { account, mapped, regional, readings } = next
      if (cohort === 'empty') {
        assert.equal(b.totalRecords, 0)
        assert.equal(prior.readings.length, 0)
        assert.equal(prior.account, undefined)
      }
      if (account) {
        assert.ok(!b.totalRecords && !mapped && !readings.length)
        assert.ok(!('lat' in account || 'lon' in account || 'slug' in account || 'km' in account || 'year' in account))
        assert.equal(new URL(account.url).protocol, 'https:')
      }
      const sourceUrls = (x) => x.regional.map((r) => r.href)
      // Same town name on two islands. The removed crosswalk placed a
      // Santo Antão incident on Santiago.
      if (name === 'Tarrafal, CV') {
        assert.deepEqual(prior.regional.map((r) => r.slug), ['marcar-1967-69b74d1354e5'])
        assert.ok(!mentioned(next))
      } else assert.deepEqual(sourceUrls(prior), sourceUrls(next), name)
      rows.push({
        ...point, reports: b.totalRecords, substantive: Boolean(mapped || account || readings.length || regional.length || next.navigation?.length),
        prior: mentioned(prior), remaining: mentioned(next),
        previous: prior.regional.find((r) => r.role === 'account')?.name,
        registers: regional.filter((r) => r.loss).map((r) => r.loss),
        notices: regional.filter((r) => r.notice).map((r) => r.notice),
        account,
      })
    }
    result[cohort] = {
      summary: {
        mapped: count(rows, (r) => r.reports),
        anySource: count(rows, (r) => r.substantive),
        remainingMentions: count(rows, (r) => r.remaining),
        priorMentions: count(rows, (r) => r.prior),
        newSources: count(rows, (r) => r.account),
        vesselIncidents: count(rows, (r) => ['incident', 'group'].includes(r.account?.kind)),
        otherAccounts: count(rows, (r) => r.account && !['incident', 'group'].includes(r.account.kind)),
        withAdditionalCitation: count(rows, (r) => r.registers.length || r.notices.length),
        previouslyWithoutIncident: count(rows, (r) => r.account && !r.prior),
        registers: count(rows, (r) => r.registers.length),
        citations: count(rows, (r) => r.notices.length),
        linkedIssues: count(rows, (r) => r.notices.some((n) => n.url)),
        libraryOnly: count(rows, (r) => r.notices.some((n) => !n.url)),
        citedUnmapped: count(rows, (r) => !r.reports && (r.registers.length || r.notices.length)),
      },
      rows,
    }
    console.log(cohort, JSON.stringify(result[cohort].summary))
  }
}))
assert.equal(result.empty.summary.priorMentions, 6, 'Use the release before local accounts.')
assert.equal(result.empty.summary.anySource, 100)
assert.equal(result.empty.summary.remainingMentions, 5)
assert.equal(result.empty.summary.newSources, result.empty.summary.previouslyWithoutIncident + 6)
assert.equal(new Set(Object.values(result).flatMap((x) => x.rows.map((r) => r.lat + ',' + r.lon))).size, 600)
assert.equal(result.empty.summary.newSources, new Set(result.empty.rows.map((r) => r.account?.url).filter(Boolean)).size)
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(result, null, 2) + '\n')
