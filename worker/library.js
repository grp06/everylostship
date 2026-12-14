import { normalize } from './evidence.js'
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
async function range(env, section, term, after, take) {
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
        if (key >= lower && key.startsWith(prefix) && letters >= minimum)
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

export async function search(env, { q = '', year, region = '', after = '', limit = 30 } = {}) {
  const folded = fold(q)
  const term = folded.replaceAll(' ', '_')
  const cursor = after.replaceAll(' ', '_')
  const secondary = cursor.startsWith('~')
  const start = secondary ? cursor.slice(1) : cursor
  if (start && !start.startsWith(term)) return { items: [], after: null }
  limit = Math.min(50, Math.max(1, limit))
  let rows
  if (env.PACKED) {
    const section = region
      ? year
        ? 't|' + region + '|' + year + '|'
        : 'r|' + region + '|'
      : year
        ? 'y|' + year + '|'
        : 'n|'
    rows = secondary ? [] : await range(env, section, term, start, limit + 1)
    // One lookahead across both streams also handles an exact full page of
    // names followed by surnames. The cursor always points at a displayed row.
    if (term.length >= 3 && rows.length <= limit) {
      const more = await range(env, 'w|' + section, term, secondary ? start : '', limit + 1 - rows.length)
      rows.push(...more.map(([key, card]) => ['~' + key, card]))
    }
  } else {
    rows = (await fixture(env, region, year, folded)).filter(([key]) => key > cursor)
  }
  return {
    items: rows.slice(0, limit).map(([, card]) => card),
    after: rows.length > limit ? rows[limit - 1][0].replaceAll('_', ' ') : null,
  }
}
