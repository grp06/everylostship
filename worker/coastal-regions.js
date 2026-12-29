import regions from './coastal-regions.json' with { type: 'json' }

// The atlas already selected the towns inside the circle and the waters
// containing its center. No outside fallback towns or inferred ship geometry.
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
    if (!Object.hasOwn(regions.seas, name)) continue
    const row = regions.seas[name]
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
