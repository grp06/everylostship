// Public search history is confined to a small vocabulary. Raw search terms,
// private reports, passages and credentials never go into subsequent briefs.
import { gaps } from '../public/cases.js'

export const methods = {
  registry: 'Ship registers',
  press: 'Newspapers',
  casualty: 'Casualty returns',
  voyage: 'Port and voyage records',
  prior: 'Earlier research',
  inquiry: 'Inquiries',
  photographs: 'Photographs',
  insurance: 'Insurance records',
}
export const sharedMethod = 'CASE WHEN a.id IS NOT NULL AND pr.share=1 AND e.withdrawn=0 THEN 1 ELSE 0 END'
export const attempts = (all, ship) =>
  all(
    `SELECT a.attempted,e.gap,COUNT(*) AS n FROM attempts a
     JOIN evidence e ON e.id=a.id JOIN work w ON w.id=a.id JOIN preferences pr ON pr.run=w.run
     WHERE e.ship=? AND w.verdict='inconclusive' AND pr.share=1 AND e.withdrawn=0
     GROUP BY a.attempted,e.gap ORDER BY MAX(w.finished) DESC`,
    ship,
  )
export function pastSearches(rows) {
  if (!rows.length) return ''
  return (
    '<section><h2>What people tried</h2><p>These searches came up empty. A different spelling or edition could change that.</p>' +
    rows
      .map(
        (r) =>
          '<div class="pair"><span>' +
          methods[r.attempted] +
          ' · ' +
          r.n +
          '</span><span class="quiet">' +
          gaps[r.gap] +
          '</span></div>',
      )
      .join('') +
    '</section>'
  )
}

// Recognition is always derived from visible evidence. Withdrawing one of a
// pair removes the milestone for the other until it has support again.
export const claimJoin = ` LEFT JOIN claim_progress cp ON cp.ship=n.ship
  AND cp.claim_type=n.claim_type AND cp.claim_value=n.claim_value `
export const recognition = `n.claim_type,n.claim_value,n.is_main,n.origin,cp.status,
  CASE WHEN cp.status='corroborated' AND n.id=cp.blind_id THEN 'Corroborated a finding'
       WHEN cp.status='corroborated' AND n.id=cp.first_id THEN 'First to report a corroborated finding'
       WHEN n.verdict='challenges' AND n.starter=0 THEN 'Contributed counterevidence'
       WHEN cp.first_id=n.id AND n.is_main=1 AND n.starter=0 THEN 'First to report this claim'
  END AS milestone`
export const receipt = (one, id) =>
  one(
    `SELECT e.state,e.ship,n.points,${recognition},${sharedMethod} AS sharedMethod
   FROM evidence e JOIN work w ON w.id=e.id JOIN preferences pr ON pr.run=w.run
   LEFT JOIN attempts a ON a.id=w.id LEFT JOIN notebook n ON n.id=e.id ${claimJoin}
   WHERE e.id=?`,
    id,
  )
export const replay = async (one, id) => {
  const { state, points, ...details } = await receipt(one, id)
  return {
    ...details,
    receipt: id,
    recorded: true,
    repeat: true,
    check: state,
    posted: points != null,
    points: points ?? 0,
    duplicate: state === 'duplicate',
  }
}

const escape = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const labels = {
  vessel: 'Proposed name',
  refloat: 'Refloated',
  built: 'Built',
  lost: 'Loss year',
  number: 'Official number',
  tons: 'Gross tons',
  length: 'Length in metres',
  alias: 'Also known as',
  tow_time: 'Tow time',
  flag: 'Flag',
  collision_partner: 'Collision partner',
}
const statusLabels = {
  candidate: 'Needs another source',
  disputed: 'Accounts differ',
  corroborated: 'Corroborated',
}
export function claimTable(rows) {
  const grouped = new Map()
  for (const r of rows) {
    if (!r.claim_type || r.claim_type === 'unclassified') continue
    const key = r.claim_type + ':' + r.claim_value
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key).push(r)
  }
  if (!grouped.size) return ''
  return (
    '<section><h2>Claims under review</h2>' +
    [...grouped.values()]
      .map((group) => {
        const r = group[0],
          label = labels[r.claim_type] || r.claim_type.replaceAll('_', ' ')
        const value = ['vessel', 'alias', 'collision_partner'].includes(r.claim_type) ? r.val : r.claim_value
        const sources = group
          .map(
            (x) =>
              '<a href="/finding/' +
              x.id +
              '">' +
              escape(x.github ? '@' + x.github : x.alias) +
              ' · ' +
              escape(x.archive) +
              '</a>',
          )
          .join(' · ')
        return (
          '<article class="entry"><div class="quiet">' +
          escape(statusLabels[r.status] || statusLabels.candidate) +
          '</div><h3>' +
          escape(label) +
          ' · ' +
          escape(value) +
          '</h3><p>' +
          sources +
          '</p></article>'
        )
      })
      .join('') +
    '<p class="quiet">A blind check in a different record series can support a claim. Two accounts may still share a source. A name remains provisional.</p></section>'
  )
}
