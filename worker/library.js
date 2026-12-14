import { normalize } from './evidence.js'
import { investigations } from './questions.js'
import prospective from '../research/prospective/results.json' with { type: 'json' }
import { cases, studies } from '../public/cases.js'
import { caseAliases } from '../public/connections.js'
import featureRows from '../catalog/features.json' with { type: 'json' }

export const features = new Map(featureRows.map((f) => [f.slug, f]))
const prefix = /^(?:ss|rms|hms|mv|sv|fv|mfv|hmt|uss|hmcs|hmas|hmsas|uscg|usns|hmhs|hmsm|s s|r m s|h m s) /
export const fold = (q) => normalize(q).replace(prefix, '')
const unpack = ([slug, name, year, region, kind, source, records, date]) => ({
  slug,
  name,
  year,
  region,
  kind,
  source,
  records,
  ...(date ? { date } : {}),
})

// The immutable blocks index is sorted by the last key in each block.
// An exact lookup reads one block. A page can straddle at most two.
export async function block(env, key) {
  const result = await env.CATALOG.prepare('SELECT payload FROM blocks WHERE hi=?').bind(key).first()
  return result ? JSON.parse(result.payload) : null
}
export async function record(env, slug) {
  if (!env.CATALOG || !/^[a-z0-9-]{1,100}$/.test(slug)) return null
  if (!env.PACKED) {
    const row = await env.CATALOG.prepare('SELECT * FROM wrecks WHERE slug=?').bind(slug).first()
    if (row && features.has(slug))
      row.detail = JSON.stringify({ ...JSON.parse(row.detail), ...features.get(slug) })
    return row || null
  }
  const hit = await env.CATALOG.prepare(
    "SELECT payload FROM blocks WHERE hi>=? AND hi<'s}' ORDER BY hi LIMIT 1",
  )
    .bind('s|' + slug)
    .first()
  const found = hit && JSON.parse(hit.payload).find((x) => x[0] === slug)
  if (!found) return null
  const [, name, year, region, kind, search, detail] = found
  const feature = features.get(slug)
  if (feature) {
    const { timeline, insight, summary, links, question } = feature
    Object.assign(detail, { timeline, insight, summary, links, question })
  }
  return { slug, name, year, region, kind, search, detail: JSON.stringify(detail) }
}
export async function comparisonPage(env, page) {
  const values = await block(env, 'comparisons|' + page)
  return values?.map(unpack)
}

// A second stream indexes later words. Each key records the shortest query
// that does not hit the same ship earlier. This also works across page breaks.
async function range(env, section, term, after, take, promoted) {
  const prefix = section + term
  let lower = after ? section + after + '!' : prefix
  const rows = []
  const letters = [...term].length
  while (rows.length < take) {
    const { results } = await env.CATALOG.prepare(
      'SELECT hi,payload FROM blocks WHERE hi>=? AND hi<? ORDER BY hi LIMIT 2',
    )
      .bind(lower, section[0] + '}')
      .all()
    for (const { hi, payload } of results) {
      for (const [key, card, minimum = 0] of JSON.parse(payload)) {
        if (key >= lower && key.startsWith(prefix) && letters >= minimum && !promoted.has(card[0]))
          rows.push([key.slice(section.length), unpack(card)])
        if (rows.length === take) return rows
      }
      if (!hi.startsWith(prefix)) return rows
      lower = hi + '!'
    }
    if (results.length < 2) break
  }
  return rows
}

// Only the small local fixture lacks packed indexes. Mirror the same rules
// there so a contributor can test aliases and filtered surnames offline.
async function fixture(env, region, year, q) {
  const { results } = await env.CATALOG.prepare(
    "SELECT * FROM wrecks WHERE (?='' OR region=?) AND (? IS NULL OR year=?) AND json_extract(detail,'$.redirect') IS NULL",
  )
    .bind(region, region === 'France' ? 'French waters' : region, year ?? null, year ?? null)
    .all()
  const rows = []
  for (const r of results) {
    const d = { sources: [], ...JSON.parse(r.detail) }
    const forms = [r.search, ...(d.aliases || []).map(fold), fold(r.name)]
    const name = forms.find((s) => s.startsWith(q))
    const suffix =
      !name &&
      q.length >= 3 &&
      forms
        .flatMap((s) => {
          const words = s.split(' ')
          return words.slice(1).map((_, i) => words.slice(i + 1).join(' '))
        })
        .sort()
        .find((s) => s.startsWith(q))
    if (!name && !suffix) continue
    const rank = d.aliases ? 0 : d.sources.length > 1 ? 1 : 2
    const key =
      (suffix && !d.aliases ? '~' : '') + (name || suffix).replaceAll(' ', '_') + '!' + rank + '-' + r.slug
    rows.push([
      key,
      unpack([
        r.slug,
        r.name,
        r.year,
        r.region === 'French waters' ? 'France' : r.region,
        r.kind,
        d.sources[0]?.id || '',
        d.sources.length,
      ]),
    ])
  }
  return rows.sort(([a], [b]) => (a < b ? -1 : 1))
}

// Search the small editorial collection before the immutable name index. This
// keeps new investigations searchable without rebuilding the whole catalog.
// Region, source and record count always come from the original catalog entry.
const reports = [
  ...investigations.values(),
  ...prospective.cases.filter((row) => row.built && row.page && row.url && !investigations.has(row.slug)),
].map(({ slug, name, year }) => ({
  slug,
  year,
  term: fold(name),
  plain: fold(name.replace(/\s*\((probably|possibly|stern section)\)$/i, '')),
}))
const questions = cases.map(({ id, name, year, region, type, title, anchors = [] }) => {
  const candidate = studies[id]?.candidate
  const terms = [name, candidate, ...(caseAliases[id] || []), ...anchors.filter((a) => /\p{L}{3}/u.test(a))]
  return {
    terms: terms.filter(Boolean).map(fold),
    titles: [title, studies[id]?.title].filter(Boolean).map(fold),
    item: {
      caseId: id,
      name,
      year,
      region,
      kind: type,
      ...(candidate ? { candidate } : {}),
      url: '/case/' + id,
    },
  }
})

async function highlights(env, matches, term, year, region, includeCases) {
  if (!term && !year) return []
  const rows = await Promise.all(
    matches.map(async ({ slug }) => {
      const row = await record(env, slug)
      if (!row || (region && row.region !== region)) return null
      const { sources = [], redirect } = JSON.parse(row.detail)
      if (redirect) return null
      return {
        slug,
        name: row.name,
        year: row.year,
        region: row.region,
        kind: row.kind,
        source: sources[0]?.id || '',
        records: sources.length,
        study: true,
      }
    }),
  )
  const items = rows.filter(Boolean)
  if (includeCases) {
    const partial = []
    for (const { terms, titles, item } of questions) {
      if ((year && item.year !== year) || (region && item.region !== region)) continue
      if (!term || terms.includes(term) || titles.includes(term)) items.push(item)
      else if (term.length >= 3 && terms.some((s) => s.startsWith(term) || s.includes(' ' + term)))
        partial.push(item)
    }
    items.push(...partial)
  }
  return items
}

export async function search(
  env,
  { q = '', year, region = '', after = '', limit = 30, includeCases = false } = {},
) {
  const folded = fold(q)
  const term = folded.replaceAll(' ', '_')
  limit = Math.min(50, Math.max(1, limit))
  const matches = reports.filter(
    (r) => (!year || r.year === year) && (folded ? r.term === folded || r.plain === folded : !!year),
  )
  const promoted = new Set(matches.map((r) => r.slug))
  // A reserved cursor never collides with packed keys, whose rank always
  // precedes the slug. It also works on a year-only page with no name.
  const index = after.match(/^research!(\d+)$/)?.[1]
  const offset = index ? Number(index) : 0
  const top = after && !index ? [] : await highlights(env, matches, folded, year, region, includeCases)
  const first = top.slice(offset, offset + limit)
  if (offset + first.length < top.length && first.length === limit)
    return { items: first, after: 'research!' + (offset + first.length) }
  const cursor = index ? '' : after.replaceAll(' ', '_')
  const secondary = cursor.startsWith('~')
  const start = secondary ? cursor.slice(1) : cursor
  if (start && !start.startsWith(term)) return { items: [], after: null }
  const remaining = limit - first.length
  let rows
  if (env.PACKED) {
    const section = region
      ? year
        ? 't|' + region + '|' + year + '|'
        : 'r|' + region + '|'
      : year
        ? 'y|' + year + '|'
        : 'n|'
    rows = secondary ? [] : await range(env, section, term, start, remaining + 1, promoted)
    // One lookahead across all streams also handles a full page of studies
    // or names, followed by more register matches or surnames.
    if (term.length >= 3 && rows.length <= remaining) {
      const more = await range(
        env,
        'w|' + section,
        term,
        secondary ? start : '',
        remaining + 1 - rows.length,
        promoted,
      )
      rows.push(...more.map(([key, card]) => ['~' + key, card]))
    }
  } else {
    rows = (await fixture(env, region, year, folded)).filter(
      ([key, card]) => key > cursor && !promoted.has(card.slug),
    )
  }
  return {
    items: first.concat(rows.slice(0, remaining).map(([, card]) => card)),
    after:
      rows.length <= remaining
        ? null
        : remaining
          ? rows[remaining - 1][0].replaceAll('_', ' ')
          : 'research!' + (offset + first.length),
  }
}
