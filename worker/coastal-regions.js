import shores from './coastal-shores.json' with { type: 'json' }
import { nearest } from './coastal-spatial.js'
import watersIndex from './coastal-water-links.json' with { type: 'json' }
import regions from './coastal-regions.json' with { type: 'json' }

// The atlas already selected the towns inside the circle and the waters
// containing its center. No outside fallback towns or inferred ship geometry.
const waterLeads = { ...watersIndex, ...regions.seas }
const archives = new Map(regions.archives.flatMap((r) => r.towns.map((id) => [id, r])))

function lead(row, area, basis) {
  const { slug, name, year, title, url, cause, candidate } = row
  const question = candidate
    ? `Is the possible match on PDF page ${candidate} of the ${year} Lloyd’s casualty returns the same vessel? Compare the name, date and incident.`
    : cause === 'wrecked/aground'
      ? 'Did the vessel get back afloat? Look for a salvage notice or a later arrival under the same master.'
      : cause === 'foundered'
        ? 'What day did the vessel sink? Compare the list date with a contemporary shipping notice.'
        : 'What can a dated notice tell us about the vessel? Check the master’s name and tonnage.'
  return {
    slug,
    role: 'region',
    name,
    year,
    area,
    basis,
    question,
    // OCR identifies a page to inspect, never a verified match.
    ...(candidate && { scan: 'https://archive.org/download/HECCR1890/' + year + '.pdf#page=' + candidate }),
    publisher: row.date ? 'Wikipedia contributors' : title,
    url,
    href: '/wrecks/' + slug,
  }
}

export function regionalLeads({ waters = [], towns = [] } = {}) {
  const leads = new Map()
  for (const { id, name, country } of towns) {
    const row = regions.towns[id]
    if (row && row.place === name && row.country === country) {
      const basis = `The shipwreck list for ${row.date} mentions ${name} in its account. Check the link to the town against a second source.`
      leads.set(row.slug, lead(row, name, basis))
    }
  }
  for (const { name } of waters) {
    if (!Object.hasOwn(waterLeads, name)) continue
    const row = waterLeads[name]
    const basis = `The shipwreck list for ${row.date} mentions the wider ${name}. The incident could have happened elsewhere in those waters.`
    leads.set(row.slug, lead(row, name, basis))
  }
  for (const { id, country } of towns) {
    const row = archives.get(id)
    if (row && row.country === country && !leads.has(row.slug)) {
      const basis = `The ${row.area} collection lists this vessel. Its register covers the wider region and the incident may have happened elsewhere.`
      leads.set(row.slug, lead(row, row.area, basis))
    }
  }
  return [...leads.values()].slice(0, 3)
}

// On land the center-in-polygon test may miss a sea intersecting the circle.
// A boundary vertex inside is sufficient for a *regional* suggestion only.
// Do not infer links to towns, reports, markers or voyage endpoints from it.
export function borderingWater(scope) {
  const match = nearest(shores.rows, scope)
  if (!match) return
  const area = shores.labels[match.row[2]]
  const row = waterLeads[area]
  const basis = `Part of the atlas boundary for the ${area} falls inside this circle. The shipwreck list for ${row.date} mentions those wider waters. The incident could have been far outside the circle.`
  return { ...lead(row, area, basis), role: 'water' }
}
