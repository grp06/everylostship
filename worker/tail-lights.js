import lights from './tail-lights.json' with { type: 'json' }
import { nearest } from './coastal-spatial.js'

// Navigation history only. The recorded year can predate the present tower.
// Source, changes and license: research/coastal/lights.md.
export function lightLead(scope) {
  const match = nearest(lights, scope)
  if (!match) return
  const { row: [, , id, name, year], km } = match
  const distance = km < 1 ? 'within 1 km of' : `about ${Math.round(km)} km from`
  const summary = `The lighthouse survey places this site ${distance} the center.` +
    (year ? ` It lists ${year}, possibly for an earlier light here.` : '')
  const question = year
    ? `Do ships’ logs mention this light around ${year}? Check a chart from that period for older spellings.`
    : 'What name did sailors use for this light? Check a historical chart, then look for that name in ships’ logs.'
  return {
    kind: 'light',
    name,
    ...(year && { year }),
    km,
    summary,
    question,
    title: `${name} (Q${id})`,
    publisher: 'Wikidata',
    url: `https://www.wikidata.org/wiki/Q${id}`,
  }
}
