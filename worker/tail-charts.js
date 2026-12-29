import charts from './tail-charts.json' with { type: 'json' }

// These are the approximate sheet extents, never reported ship positions.
// Center containment only. A larger search radius cannot bring in other charts.
// Selection, attribution and limits in research/coastal/charts.md.
export function chartLead({ lat, lon }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return
  const match = charts.find(
    ([south, north, west, east]) => south <= lat && lat <= north && west <= lon && lon <= east,
  )
  if (!match) return
  const [, , , , scale, id, , number, name, year] = match
  return {
    kind: 'chart',
    name,
    year,
    summary: `The center falls inside the catalog bounds for this 1:${scale.toLocaleString('en-US')} chart. Check the scan for local detail and corrections since publication in ${year}. Never use it for navigation.`,
    question: 'Which older coastal place names on the chart also appear in shipping notices from that period?',
    title: 'Admiralty Chart No. ' + number,
    publisher: 'UK Hydrographic Office via Wikimedia Commons',
    url: 'https://commons.wikimedia.org/?curid=' + id,
  }
}
