import { centers } from '../geometry.js'

// Starting points, never evidence by themselves. Use the same public archives
// as an area expedition, and the original report for the Cocoa Beach barge.
function archive(country, key, lastYear) {
  if (key === 'cb-barge') return 'https://www.wftv.com/news/local/barge-beached-brevard/287786756'
  if (country === 'US')
    return lastYear > 1960
      ? 'https://www.ntsb.gov/investigations/Pages/CAROL.aspx'
      : 'https://www.loc.gov/collections/chronicling-america/'
  if (country === 'AU') return 'https://trove.nla.gov.au/'
  if (country === 'NZ') return 'https://paperspast.natlib.govt.nz/'
  if (country === 'GB') return 'https://www.gov.uk/maib-reports'
  return 'https://everylostship.com/library'
}

// A link can name an editorial question or a public gazetteer entry. Never
// use a browser's circle, raw search term, private grid, or contributor notes.
export async function areaTarget(env, kind, key) {
  if (typeof key !== 'string') return null
  let name, country, lat, lon, question, first, last, params
  if (kind === 'question') {
    if (!env.DB || !/^[a-z][a-z0-9-]{0,60}$/.test(key)) return null
    const row = await env.DB.prepare(
      `SELECT q.place,q.prompt,q.first_year,q.last_year,p.name
       FROM coast_questions q JOIN coast_places p ON p.id=q.place WHERE q.id=?`,
    )
      .bind(key)
      .first()
    if (!row || !centers.has(row.place)) return null
    ;[lat, lon] = centers.get(row.place)
    name = row.name + ', Florida'
    country = 'US'
    question = row.prompt
    first = row.first_year
    last = row.last_year
    params = { tab: 'questions', question: key }
  } else if (kind === 'place') {
    if (!env.WORLD_INDEX || !env.CATALOG || !/^(?:gn|ne-510)-\d{1,12}$/.test(key)) return null
    const row = await env.CATALOG.prepare('SELECT name,country,admin,kind,lat,lon FROM gazetteer WHERE id=?')
      .bind(key)
      .first()
    if (!row || /[<>@?#:\n\r]|\b(?:www|https?|duplicate of)\b/i.test(row.name)) return null
    ;({ country, lat, lon } = row)
    const admin = /^[A-Z]{2,3}$/.test(row.admin) ? row.admin : ''
    name = [row.name, admin, country].filter(Boolean).join(', ')
    const where = row.kind === 'city' ? 'near ' + name : 'in ' + name
    question = 'Can you find a dated account of a ship in trouble ' + where + '?'
    params = { place: key }
  } else return null
  const period = !first ? '' : first === last ? ' in ' + first : ' between ' + first + ' and ' + last
  // Only map links need a town center. Keep them within the map's display bounds.
  const profile =
    '/atlas.html?' +
    new URLSearchParams({
      lat: +Math.min(85, Math.max(-85, lat)).toFixed(6),
      lon: +lon.toFixed(6),
      radiusKm: 25,
      ...params,
    })
  return {
    task: {
      id: kind + '/' + key,
      name,
      year: first && first === last ? first : '',
      question,
      source: archive(country, key, last),
      context:
        'Look for one incident around ' +
        name +
        period +
        '. A newspaper dateline, home port or nearby chart square alone cannot establish where it happened.',
      method:
        key === 'cb-barge'
          ? 'Check the day of the grounding. Look for a follow-up from the Coast Guard or local reporters. Distinguish a plan to free the barge from evidence that it was moved.'
          : 'Search shipping news, rescue logs and marine inquiries for a grounding, collision, sinking or rescue. Try local spellings. Cite the original passage naming the vessel, date and broad locality. Explain any uncertainty. Omit coordinates and directions.',
      profile,
    },
    extended: profile + '&extended=1',
  }
}
