import mentions from './coastal-mentions.json' with { type: 'json' }
import linkedTowns from './coastal-town-links.json' with { type: 'json' }

export const townLeads = { ...linkedTowns, ...mentions }

// Adapted from Wikipedia contributors, CC BY-SA 4.0. Link the dated list
// revision, so anyone can inspect the full voyage and its references.
// A place in a narrative is a reading suggestion only. Never assign a cell.
const months = 'January February March April May June July August September October November December'.split(' ')

function lead({ slug, name, date, revision, role, town: area }) {
  const [year, month, day] = date.split('-').map(Number)
  const monthName = months[month - 1]
  const when = day + ' ' + monthName + ' ' + year
  const basis = role === 'account'
    ? `The shipwreck list for ${when} mentions ${area} in its account of the incident. The reference alone cannot confirm a site.`
    : role === 'departure'
      ? `The list for ${when} names ${area} in the voyage’s departure details. The incident may have happened far away.`
      : `The list for ${when} names ${area} as the intended destination. The vessel may never have arrived.`
  const question = role === 'account'
    ? `How did local papers describe the incident? Check the shipping news in ${area} that week against the list.`
    : role === 'departure'
      ? `When did the vessel leave ${area}? Check the master’s name in the outward shipping notices.`
      : `Was the vessel expected in ${area}? Compare the port’s arrival notices with the intended voyage.`
  return {
    slug,
    role,
    name,
    year,
    area,
    basis,
    question,
    publisher: 'Wikipedia contributors',
    url: `https://en.wikipedia.org/w/index.php?oldid=${revision}#${day}_${monthName}`,
    href: '/wrecks/' + slug,
  }
}

// Preserve the atlas's nearest-first order within each group. A destination
// lead can never outrank a reference in the incident account.
export function mentionLeads({ towns = [] } = {}) {
  const accounts = new Set()
  const voyages = new Set()
  for (const { id, name, country } of towns) {
    const row = townLeads[id]
    if (!row || row.town !== name || row.country !== country) continue
    if (row.role === 'account') accounts.add(row)
    else voyages.add(row)
  }
  return [...accounts, ...voyages].slice(0, 3).map(lead)
}
