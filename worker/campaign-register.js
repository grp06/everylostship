import editions from './campaign-tables.json' with { type: 'json' }
import { incidentLabels } from './campaign-prose.js'
import { normalize } from './evidence.js'

const areas = incidentLabels()
// Only return a pointer to our public CSV projection. Never expose the row
// ordinal of an individual site in the original spatial inventory.
export function registerPointer(brief) {
  if (brief.ambiguous || brief.uncertain || !Object.hasOwn(editions.records, brief.key)) return
  const [collection, line, , name, day, literal, stage, broad] = editions.records[brief.key]
  if (
    brief.slug !== brief.key.slice(4) ||
    brief.vessel !== name ||
    brief.catalogDate !== day ||
    String(brief.year) !== day.slice(0, 4) ||
    (literal && brief.cause !== literal)
  )
    return
  const pub = editions.publications[collection]
  const doc = brief.existing.find(
    (c) =>
      c.basis === 'catalog' &&
      c.collection === collection &&
      c.edition === pub.edition &&
      c.url === pub.url &&
      c.id === brief.slug + ':' + pub.edition + ':work:catalog:row-' + line,
  )
  if (!doc) return
  const ns = collection === 'ns'
  const [kind, value] = (broad && areas.get(normalize(broad))) || []
  return {
    method: 'register-1',
    status: 'catalog reading',
    support: 0,
    document: doc.id,
    source: doc.title,
    edition: pub.edition,
    version: pub.version,
    url: pub.url,
    licence: pub.licence,
    attribution: pub.credit,
    publicFile: '/data/' + collection + '.csv.gz',
    publicRow: line,
    digest: pub.sha256,
    originalDigest: pub.rawSha256,
    day,
    role: ns ? 'Date of Wreck' : 'Date of Loss',
    ...(stage ? { label: literal, stage } : {}),
    ...(broad ? { area: broad, areaField: pub.locator, ...(value === broad ? { areaType: kind } : {}) } : {}),
    inspect:
      'Find ' +
      name +
      ' and ' +
      day +
      ' in the ' +
      pub.version +
      ' register. ' +
      (stage
        ? 'Read the event term “' + literal + '” alongside the date. '
        : 'The day alone does not identify a specific stage. ') +
      (broad
        ? 'Check “' + broad + '” in the incident field. The region gives broad context only.'
        : 'Read the incident field independently.'),
    warning:
      'This register supplied our catalog. The date is a register entry. A stranding, a later loss and a rescue can have different dates. The same register and its copies cannot count as additional evidence.',
    next: 'Find a different account with the vessel and incident in one passage. Test the event and area before using either. Check for a namesake or a later report.',
  }
}

export function registerInstructions(hint) {
  return [hint.inspect, hint.warning, hint.next].join(' ')
}
