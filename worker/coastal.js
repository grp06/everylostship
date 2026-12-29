import returns from './coastal-returns.json' with { type: 'json' }
import notices from './coastal-notices.json' with { type: 'json' }
import accountsByPlace from './coastal-accounts.json' with { type: 'json' }
import { nearest } from './coastal-spatial.js'
import { navigationHistory } from './tail-navigation.js'
import { mentionLeads, townLeads } from './coastal-mentions.js'
import sources from './coastal-sources.json' with { type: 'json' }
import { borderingWater, regionalLeads } from './coastal-regions.js'
import neighbors from './coastal-neighbors.json' with { type: 'json' }
import regions from './coastal-regions.json' with { type: 'json' }
import collections from './coastal-archives.json' with { type: 'json' }
import { distance } from './geometry.js'
import { record } from './library.js'
import { brief, investigations, leads, reviewed } from './questions.js'

// Curated accounts have a connection to a place. Even a local connection
// can be a landing or a rescue. None can supply a report, cell or marker.
export function readings({ towns = [] }) {
  const found = []
  for (const { id, name, country } of towns) {
    const port = sources.ports[id]
    if (port && port.town === name && port.country === country) found.push(...port.readings)
  }
  // Prefer a direct local account before wider context. Stable sorting
  // keeps the atlas's nearest-town order for readings of equal scope.
  return found.sort((a, b) => Number(b.scope === 'local') - Number(a.scope === 'local')).slice(0, 3)
}

// Prefer reviewed questions and dated reports with named sources. Break ties
// by the existing, stable page order. Only open the selected report and its possible matches.
function priority({ slug, name, year, source }) {
  if (Object.hasOwn(sources.questions, slug)) return 7
  if (investigations.has(slug)) return 6
  if (leads.has(slug) || reviewed.has(slug)) return 5
  return (year ? 2 : 0) + (name ? 1 : 0) + (source === 'wiki' ? 1 : 0)
}

export async function mappedQuestion(env, reports) {
  const pick = reports.reduce((top, r) => (!top || priority(r) > priority(top) ? r : top), null)
  if (!pick) return
  const source = sources.questions[pick.slug]
  if (source?.question) return { slug: pick.slug, question: source.question, source }
  const row = await record(env, pick.slug)
  if (!row) return
  const detail = JSON.parse(row.detail)
  // Use the same background as the report page, including an unresolved
  // comparison. Reviewed links do not establish a shared identity.
  const candidates = await Promise.all((detail.possible || []).map((slug) => record(env, slug)))
  const others = candidates.filter(Boolean).map((r) => ({ source: JSON.parse(r.detail).sources[0] }))
  const { question } = brief(row, detail, others)
  return { slug: row.slug, question }
}

// A separate place to explore when there is no in-circle reading. Restrict
// the suggestion to the nearest town's country and to incident references
// or reviewed accounts. Routes are excluded. No additional catalog queries.
function nextTown(scope, { towns }) {
  const ports = neighbors[towns?.[0]?.country]
  if (!ports || scope.radiusKm >= 150) return
  const rad = Math.PI / 180
  let best
  for (const [id, lat, lon] of ports) {
    const km = distance(scope.lat * rad, lat * rad, (scope.lon - lon) * rad)
    if (km <= scope.radiusKm || km > 150 || (best && km >= best.km)) continue
    const port = sources.ports[id]
    const town = townLeads[id] || regions.towns[id]
    best = {
      km,
      name: port?.town || town.town || town.place,
      vessel: port?.readings[0].vessel || town.name,
      href: '/atlas.html?' + new URLSearchParams({ place: id, lat, lon, radiusKm: 5 }),
    }
  }
  if (best) return { ...best, km: Math.ceil(best.km) }
}

// Pre-fill a manual search. Never send a visitor's selection to a third
// party on load, claim a match, or use a context town from outside the area.
export function archiveSearch({ towns = [] }) {
  const town = towns[0]
  if (!town) return
  const archive = collections.find((r) => r.countries.includes(town.country))
    || collections.find((r) => r.countries.includes('*'))
  const query = town.name + ' ' + archive.terms
  return {
    query,
    publisher: archive.publisher,
    hint: archive.hint,
    url: archive.url.replace('{query}', encodeURIComponent(query)),
  }
}

// The index locates a place named in a source. Never expose the anchor,
// interpret distance as a loss position or use it to change the report grid.
export function incidentAccount(scope) {
  const match = nearest(accountsByPlace, scope)
  return match?.row[2]
}

// A citation attached to an individual ship in the pinned list. Access to
// some newspaper collections requires a library. Keep the printed locator.
function newspaper(slug) {
  const row = notices[slug]
  if (!row) return
  const [label, id, series] = row
  // A print locator can be useful without online access to the issue.
  if (!id) return { label }
  const url = typeof series === 'number'
    ? 'https://babel.hathitrust.org/cgi/pt?id=' + id + '&view=1up&seq=' + series
    : 'https://link.gale.com/apps/doc/' + id + '/' + series
  return { label, url }
}

// Dates in the list and the register may describe separate stages of
// a casualty. Keep both dates visible. Do not bind the ship to a grid cell.
function casualtyReturn(slug) {
  const row = returns[slug]
  if (!row) return
  const [year, page, leaf, date, detail] = row
  const when = new Date(date).toLocaleDateString('en-GB', {
    day: date.length === 7 ? undefined : 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  })
  return {
    label: 'Lloyd’s returns · ' + year + ' · p. ' + page + ' (PDF p. ' + leaf + ')',
    url: 'https://archive.org/download/HECCR1890/' + year + '.pdf#page=' + leaf,
    date,
    detail: when + ' · ' + detail,
  }
}

export function coastalDiscovery(geography, mapped, wider, scope, example) {
  const accounts = readings(geography)
  const seen = new Set(accounts.map((r) => r.href))
  const regional = []
  const regionalSources = regionalLeads(geography)
  const mentions = mentionLeads(geography)
  // Prefer incident descriptions over a vessel's intended route. If there
  // are multiple records, do not let voyage lists crowd out regional archives.
  const ordered = [
    ...mentions.filter((r) => r.role === 'account'),
    ...regionalSources,
    ...mentions.filter((r) => r.role !== 'account'),
  ]
  for (const lead of ordered) {
    if (seen.has(lead.href)) continue
    const notice = lead.slug && newspaper(lead.slug)
    const loss = lead.slug && casualtyReturn(lead.slug)
    regional.push(notice || loss ? { ...lead, ...(notice && { notice }), ...(loss && { loss }) } : lead)
    seen.add(lead.href)
    if (regional.length === 3) break
  }
  if (scope && !mapped && !accounts.length && !regional.length && geography.towns?.length) {
    const water = borderingWater(scope)
    if (water) regional.push(water)
  }
  const otherTown = !accounts.length && !regional.length && scope ? nextTown(scope, geography) : undefined
  const archive = !mapped && !accounts.length && !regional.length ? archiveSearch(geography) : undefined
  // These entries describe the history of navigation in the search circle.
  // Never feed them into report totals, markers or wider searches.
  const navigation = scope && !mapped && !accounts.length ? navigationHistory(scope, geography.towns) : []
  // A separate catalog example only when this circle lacks a ship account.
  const outside = wider && !mapped && !accounts.length && !regional.length ? example : undefined
  const account = scope && !mapped && !accounts.length ? incidentAccount(scope) : undefined
  return { mapped, readings: accounts, regional, wider, otherTown, archive, navigation, outside, ...(account && { account }) }
}
