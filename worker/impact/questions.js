import { methods } from './methods.js'
import edition from './edition.json' with { type: 'json' }
import diaries from '../../research/impact/diaries.json' with { type: 'json' }
import accounts from '../../research/impact/accounts.json' with { type: 'json' }

// Source families are attached to a particular claim by the edition, never
// inferred from a domain, supplied by an agent or multiplied by retries.
const witnesses = new Map([...diaries, ...accounts].map((r) => [r.slug, r]))
export const ships = new Map(
  Object.entries(edition).map(([slug, [name, tons, day, known, part, fingerprint]]) => {
    const sources = {
      list: {
        label: 'British Vessels Lost at Sea, 1919',
        url: 'https://www.naval-history.net/WW1LossesBrMS' + part + '.htm',
        family: 'hmso',
        version: fingerprint,
        note: 'Naval-History.net transcribed the uncorrected British list. It gives a loss date, which may differ from the first attack.',
      },
    }
    const r = witnesses.get(slug)
    if (r)
      sources.check = {
        label: r.lineage ? 'Contemporary account' : 'German patrol diary',
        url: r.url,
        family: r.lineage || 'patrol-diary',
        locator: r.locator,
        note: r.note,
        method: r.method,
        ask: r.ask,
        anchor: r.anchor,
        version: [r.url, r.method, r.anchor, r.lineage || 'patrol-diary'].join('|'),
      }
    return [slug, { slug, name, tons, year: Number(day.slice(0, 4)), day, known, sources }]
  }),
)
export const privateIds = [...ships.keys()].map((slug) => 'private/' + slug)
export function assignment(id) {
  const [mode, slug, kind = 'list', extra] = id.split('/')
  if (
    !['private', 'impact'].includes(mode) ||
    extra !== undefined ||
    !['list', 'check', 'search'].includes(kind)
  )
    return
  const ship = ships.get(slug)
  if (!ship) return
  const { name, year, tons } = ship
  if (kind === 'search')
    return {
      id,
      slug,
      name,
      year,
      tons,
      profile: '/wrecks/' + slug + '#impact',
      search: true,
      question: 'What caused the loss of ' + name + ' in ' + year + ', according to a firsthand account?',
      context:
        'The vessel measured ' +
        tons +
        ' gross tons. Check for namesakes. The British loss list and compilations derived from it are already covered.',
      method:
        'Find a diary, inquiry, witness statement or contemporary dispatch. Establish who observed the incident, distinguish the final loss from an earlier attack and give the specific section. This search is private and cannot establish independent support on its own.',
      reading: { fields: ['method'], methods: Object.keys(methods), canShare: false },
    }
  const doc = ship.sources[kind]
  if (!doc) return
  const list = kind === 'list'
  return {
    id,
    slug,
    name,
    year,
    tons,
    source: doc.url,
    profile: '/wrecks/' + slug + '#impact',
    question:
      'What sank ' +
      name +
      ' in ' +
      year +
      ' according to this ' +
      (list ? 'British loss list? Give the listed day too.' : 'account?'),
    context:
      'Look for ' +
      name +
      ', ' +
      tons +
      ' gross tons. Distinguish namesakes and separate the first attack from the eventual sinking.',
    method: list
      ? 'Find the exact ship and gross tonnage under a matching month and year. Read the complete entry. Do not infer a cause from damage alone.'
      : 'Read the original account at ' +
        doc.locator +
        '. Check the identity and event against the narrative. Separate other ships and earlier attacks. Include this detail in your private summary in English. ' +
        doc.ask,
    reading: {
      fields: list ? ['method', 'day'] : ['method'],
      methods: Object.keys(methods),
      canShare: mode === 'impact',
    },
  }
}

// Only offer a second reading after the first one. Both its brief and source
// are fixed before any agent files. A single INSERT owns the lease and quotas.
// Queue exactly one fresh search after a promising private lead. This only
// changes ordering. The next agent sees no private text, URL or earlier answer.
export const impactIssue = `WITH choices AS (
  SELECT value->>0 slug, value->>1 original, value->>2 alternate FROM json_each(?)
), next AS (
  SELECT c.slug, 'impact/'||c.slug||CASE WHEN a.receipt IS NULL THEN ''
      WHEN c.alternate IS NOT NULL THEN '/check' ELSE '/search' END job,
    iif(a.receipt IS NULL,0,1) followup, c.alternate IS NOT NULL alternate
  FROM choices c
  LEFT JOIN impact_readings a ON a.slug=c.slug AND a.source='list' AND a.version=c.original AND a.shared=1 AND a.matched=1 AND a.hidden IS NULL
  LEFT JOIN impact_readings b ON b.slug=c.slug AND b.source='check' AND b.version=c.alternate AND b.shared=1 AND b.matched=1 AND b.hidden IS NULL
  WHERE a.receipt IS NULL OR b.receipt IS NULL
)
INSERT INTO donation_runs(id,proof,task,started,expires)
 SELECT ?,?,job,?,? FROM next
 LEFT JOIN donation_runs d ON d.task=job AND (d.submitted IS NOT NULL OR d.expires>?)
 LEFT JOIN impact_readings candidate ON candidate.receipt=d.id AND candidate.source='search'
 WHERE (SELECT count(*) FROM donation_runs WHERE started>=?) < 500
   AND (SELECT count(*) FROM donation_runs WHERE started>=?) < 30
 GROUP BY job HAVING count(d.id)=count(d.submitted)
 ORDER BY
   CASE WHEN followup AND NOT alternate AND count(d.id)=1 AND count(candidate.receipt)=1 THEN 1 ELSE 0 END DESC,
   count(d.id), alternate DESC, followup DESC, random() LIMIT 1 ON CONFLICT(id) DO NOTHING RETURNING task`
const choice = (ship) => [ship.slug, ship.sources.list.version, ship.sources.check?.version ?? null]
const pool = JSON.stringify([...ships.values()].map(choice))
export function impactPool(target) {
  if (target === 'impact') return pool
  const slug = target.slice(7)
  const ship = ships.get(slug)
  return ship && JSON.stringify([choice(ship)])
}
