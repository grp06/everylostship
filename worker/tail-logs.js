import logs from './tail-logs.json' with { type: 'json' }
import { nearest } from './coastal-spatial.js'

// CLIWOC release 2.1, adapted from García-Herrera (2007), CC BY 3.0.
// Observation history only. See research/coastal/logbooks.md for selection and attribution.
const directions = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']

function conditions(wind, weather) {
  // Seven "reported" flags. A zero can mean the log was silent.
  const events = ['gusts', 'rain', 'fog', 'snow', 'thunder or lightning', 'hail', 'ice at sea']
    .filter((event, i) => weather & (64 >> i))
  if (events.length) return events.slice(0, 2).join(' and ')
  if (wind === 361) return 'calm conditions'
  if (wind === 362) return 'variable winds'
  return 'wind from the ' + directions[Math.round(wind / 45) % 8]
}

export function logLead(scope) {
  const delta = scope.radiusKm / 111
  let match
  // Skip unrelated latitude bands. No fetching, track interpolation or radius expansion.
  for (let band = Math.floor(scope.lat - delta); band <= Math.floor(scope.lat + delta); band++) {
    const slice = logs.bands[band]
    if (!slice) continue
    const found = nearest(JSON.parse(slice), scope)
    if (found && (!match || found.km < match.km)) match = found
  }
  if (!match) return
  const { row: [, , doi, date, wind, weather, estimated], km } = match
  const [name, origin, destination] = logs.ships[doi]
  const day = String(date).replace(/^(....)(..)(..)$/, '$1-$2-$3')
  const distance = km < 1 ? 'within 1 km of' : `about ${Math.round(km)} km from`
  const uncertainty = estimated
    ? 'One coordinate comes from dead reckoning. The position and date are approximate.'
    : 'Both the position and date are approximate.'
  const voyage = origin ? `${name}, ${origin} to ${destination}` : name
  return {
    kind: 'log',
    name,
    year: Math.floor(date / 10000),
    km,
    summary: `On ${day}, the log for ${name} records ${conditions(wind, weather)}. CLIWOC places this entry ${distance} the center. ${uncertainty}`,
    question: `Find ${day} in the voyage table. How did the wind change in the surrounding entries?`,
    title: `${voyage} · ${day} (CLIWOC)`,
    publisher: 'PANGAEA',
    url: `https://doi.org/10.1594/PANGAEA.${doi}`,
  }
}
