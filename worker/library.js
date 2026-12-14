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

async function range(env, section, term, after, limit) {
  const lower = section + (after ? after + '!' : term)
  const response = await env.CATALOG.prepare('SELECT payload FROM blocks WHERE hi>=? ORDER BY hi LIMIT 2')
    .bind(lower)
    .all()
  const pairs = response.results
    .flatMap((r) => JSON.parse(r.payload))
    .filter((p) => typeof p[0] === 'string' && p[0].startsWith(section + term) && p[0] >= lower)
  const unique = Array.from(new Map(pairs.map(([k, v]) => [v[0], [k, v]])).values())
  return {
    items: unique.slice(0, limit).map((p) => unpack(p[1])),
    after: unique.length > limit ? unique[limit - 1][0].slice(section.length) : null,
  }
}
export async function search(env, { q = '', year, region = '', after = '', limit = 30 } = {}) {
  const term = fold(q)
  limit = Math.min(50, Math.max(1, limit))
  if (!env.PACKED) {
    const where = ['search>=?', 'search<?'],
      args = [term, term + '\u{10ffff}']
    if (region) {
      where.push('region=?')
      args.push(region === 'France' ? 'French waters' : region)
    }
    if (year) {
      where.push('year=?')
      args.push(year)
    }
    const rows = await env.CATALOG.prepare(
      'SELECT slug,name,year,region,kind FROM wrecks WHERE ' +
        where.join(' AND ') +
        ' ORDER BY search,slug LIMIT ?',
    )
      .bind(...args, limit)
      .all()
    return { items: rows.results, after: null }
  }
  const section = region
    ? year
      ? 't|' + region + '|' + year + '|'
      : 'r|' + region + '|'
    : year
      ? 'y|' + year + '|'
      : 'n|'
  const secondary = after.startsWith('~')
  const result = secondary ? { items: [], after: null } : await range(env, section, term, after, limit)
  if (!region && !year && term.length >= 3 && !result.after && result.items.length < limit) {
    const more = await range(env, 'w|', term, secondary ? after.slice(1) : '', limit - result.items.length)
    result.items.push(
      ...more.items.filter(
        (x) => !result.items.some((y) => y.slug === x.slug) && !fold(x.name).startsWith(term),
      ),
    )
    result.after = more.after ? '~' + more.after : null
  }
  return result
}
