import { normalize } from './evidence.js'

// Match the catalog's *index* spelling (catalog/build.py search and POSTFIX).
// This is a conservative collision test, never proof of an identity. For
// example, "Mexico (SS)" and "SS Mexico" can block a vote for each other.
const ship = /^(?:ss|rms|hms|mv|sv|fv|mfv|hmt|uss|hmcs|hmsas|hmas|uscg|usns|hmhs|hmsm) /
export function registerTerm(name) {
  return normalize(name.replace(/^(.+?) \((SS|SV|HMS|RMS|MFV|MV|FV|HMCS)\)(.*)$/, '$2 $1$3')).replace(
    ship,
    '',
  )
}
export function registerBase(term) {
  return (
    term
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 30)
      .replace(/^-|-$/g, '') || 'record'
  )
}

// The early featured histories kept readable URLs when the inventory
// expanded. These 23 short, dated catalog IDs are the only exceptions to
// the form base-year-hash. The snapshot audit verifies the list, including
// historical names that differ from their short ID.
export const early = [
  'empress-of-britain-1940',
  'hms-audacious-1914',
  'hms-curacoa-1942',
  'hms-laurentic-1917',
  'hms-laurentic-1940',
  'rms-carpathia-1918',
  'rms-leinster-1918',
  'rms-lusitania-1915',
  'ss-arabic-1915',
  'ss-falaba-1915',
  'ss-justicia-1918',
  'tayleur-1854',
  'rms-titanic-1912',
  'ss-atlantic-1873',
  'ss-mont-blanc-1917',
  'ss-admella-1859',
  'star-of-greece-1888',
  'carl-d-bradley-1958',
  'daniel-j-morrell-1966',
  'edmund-fitzgerald-1975',
  'olympic-bravery-1976',
  'ss-eastland-1915',
  'ss-kamloops-1927',
]

export async function namesakes(db, subject) {
  // All dated subjects are indexed by slug. 34,603 have no dated opportunity
  // entry. An inner join through the opportunity table overlooks these.
  // Exact year first. A LIMIT must never hide a same-year collision.
  const term = registerTerm(subject.vessel)
  const base = registerBase(term)
  const match = subject.year
  const others = early.filter((v) => Math.abs(Number(v.slice(-4)) - match) <= 1)
  const query = `SELECT o.key,s.name,s.slug,s.year,s.craft FROM subject s
  LEFT JOIN opportunity o ON o.subject=s.id WHERE s.kind='catalog' AND s.slug<>?
    AND s.year BETWEEN ? AND ? AND (s.slug GLOB ? OR s.slug GLOB ? OR s.slug GLOB ?
    OR s.slug IN (SELECT value FROM json_each(?)))
    ORDER BY s.year=? DESC,s.id LIMIT 128`
  const hits = await db.all(
    query,
    subject.slug,
    match - 1,
    match + 1,
    ...[match, match - 1, match + 1].map((y) => base + '-' + y + '-????????????'),
    JSON.stringify(others),
    match,
  )
  const results = hits
    .filter((o) => registerTerm(o.name) === term)
    .slice(0, 8)
    .map((o) => ({ ...o, key: o.key || 'record-' + o.slug }))
  return { results, incomplete: hits.length === 128 }
}
