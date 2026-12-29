import { dateFamily } from '../open/archive/date-source.mjs'
import { account } from './accounts.js'
import { ships } from './impact/questions.js'
import { methods } from './impact/methods.js'
import { classify } from './impact/ledger.js'

const policy = 'CC0-1.0'
const active = "r.shared=1 AND r.matched=1 AND r.hidden IS NULL AND r.source IN ('list','check')"
const current = (r) => r && ships.get(r.slug)?.sources[r.source]?.version === r.version

// Derive status again from *only* the released subset. Site-only votes
// cannot silently support a claim or disclose a disagreement in a mirror.
export async function openClaims({ all, digest }) {
  const rows = await all(
    `SELECT r.slug,r.source,r.version,r.method,r.day
    FROM open_choices o JOIN impact_readings r ON r.receipt=o.receipt
    JOIN donation_runs d ON d.id=r.receipt
    WHERE ${active} AND o.released=1 AND o.policy=? AND d.owner IS NOT NULL
    AND coalesce(d.reviewed,'')!='dismiss' ORDER BY r.slug,r.source`,
    policy,
  )
  const claims = []
  for (const [slug, list] of Map.groupBy(rows.filter(current), (row) => row.slug)) {
    const state = classify(ships.get(slug), new Map(list.map((r) => [r.source, r])))
    const status = { single: 'checked', supported: 'corroborated', disputed: 'disputed' }[state]
    for (const [value, group] of Map.groupBy(list, (row) => row.method)) {
      const field = 'cause'
      const id = await digest(JSON.stringify([slug, field, value]))
      claims.push({ id, slug, field, value, status, sources: group.map((r) => r.source) })
    }
  }
  return { schema: 1, claims }
}

const dateColumns = 'a.slug,a.predicate,a.day,a.source,a.family,o.fact'
const visible = `a.predicate IN ('sinking','grounding','collision','fire','abandonment')
  AND length(date(a.published/1000,'unixepoch'))=10 AND length(a.day)=10
  AND length(a.slug) BETWEEN 1 AND 100 AND length(a.source) BETWEEN 1 AND 1024
  AND length(a.family) BETWEEN 1 AND 253`

// Read just the current catalog names and years in one indexed lookup per
// slug, in a single D1 request. Packed blocks use the same keys as record().
async function dateCatalog(env, rows) {
  const slugs = [...new Set(rows.map(r => r.slug))]
  if (!slugs.length) return new Map()
  const sql = env.PACKED
    ? `SELECT s.value slug,json_extract(w.value,'$[1]') name,json_extract(w.value,'$[2]') year
       FROM json_each(?) s CROSS JOIN json_each((
         SELECT payload FROM blocks WHERE hi>='s|'||s.value AND hi<'s}' ORDER BY hi LIMIT 1
       )) w WHERE json_extract(w.value,'$[0]')=s.value
       AND json_extract(w.value,'$[6].redirect') IS NULL
       AND coalesce(json_array_length(w.value,'$[6].possible'),0)=0`
    : `SELECT slug,name,year FROM wrecks WHERE slug IN (SELECT value FROM json_each(?))
       AND json_extract(detail,'$.redirect') IS NULL
       AND coalesce(json_array_length(detail,'$.possible'),0)=0`
  const { results } = await env.CATALOG.prepare(sql).bind(JSON.stringify(slugs)).all()
  return new Map(results.map(ship => [ship.slug, ship]))
}

async function dateFact({ slug, predicate, day, source, family }, ship, digest) {
  if (!ship?.name || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug) || /[a-f0-9]{32}/.test(slug) ||
      !/^(?:1[5-9]\d\d|20\d\d)-\d\d-\d\d$/.test(day) || ship.year !== Number(day.slice(0, 4)) ||
      !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day ||
      !family || dateFamily(source) !== family) return
  return digest(JSON.stringify([slug, ship.name, predicate, day, source, family]))
}

async function openDates(env, { all, check, digest }) {
  const rows = await all(
    `SELECT ${dateColumns} FROM open_date_choices o JOIN donation_active a ON a.receipt=o.receipt
     WHERE o.released=1 AND o.policy=? AND ${visible} LIMIT 501`, policy,
  )
  // Never present a truncated set as agreement.
  check(rows.length <= 500, 'Date export exceeds its limit.', 503)
  const catalog = await dateCatalog(env, rows)
  const votes = []
  for (const row of rows) {
    const fact = await dateFact(row, catalog.get(row.slug), digest)
    if (fact && row.fact === fact) votes.push(row)
  }
  const dates = []
  for (const group of Map.groupBy(votes, r => r.slug + '.' + r.predicate).values()) {
    const { slug, predicate } = group[0]
    const field = predicate + '.date'
    // A family with conflicting dates cannot cast a vote for either.
    const unique = []
    group.sort((a, b) => compare(a.source, b.source))
    for (const family of Map.groupBy(group, r => r.family).values()) {
      if (family.every(r => r.day === family[0].day)) unique.push(family[0])
    }
    const days = Map.groupBy(unique, r => r.day)
    for (const [value, readings] of days) {
      const id = await digest(JSON.stringify([slug, field, value]))
      const status = days.size > 1 ? 'disputed' : readings.length > 1 ? 'corroborated' : 'checked'
      const sources = readings.map(({ source: url, family }) => ({ url, family }))
      dates.push({ id, slug, field, value, status, sources })
    }
  }
  return { schema: 1, dates: dates.sort((a, b) => compare(a.id, b.id)) }
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0

async function dateChoice(env, { check, one, digest, data }, owner, b, peek) {
  const from = `FROM donation_active a LEFT JOIN open_date_choices o ON o.receipt=a.receipt
    WHERE a.receipt=? AND a.owner=? AND ${visible}`
  const row = await one(
    `SELECT ${dateColumns},coalesce(o.version,0) version,o.released ${from}`, b.id, owner,
  )
  const ship = row && (await dateCatalog(env, [row])).get(row.slug)
  const fact = row && await dateFact(row, ship, digest)
  check(fact, 'No eligible date for this account.', 404)
  const { slug, predicate, day, source, family } = row
  let version = row.version, released = !!row.released && row.fact === fact
  if (!peek) {
    check(b.fact === fact, 'The date or citation changed. Reload to review it.', 409)
    // Repeat eligibility, the exact preview and the revision in the write.
    const saved = await one(
      `INSERT INTO open_date_choices(receipt,policy,fact,version,released,decided)
       SELECT a.receipt,?,?,coalesce(o.version,0)+1,?,? ${from}
       AND a.slug=? AND a.predicate=? AND a.day=? AND a.source=? AND a.family=?
       AND coalesce(o.version,0)=?
       ON CONFLICT(receipt) DO UPDATE SET fact=excluded.fact,version=excluded.version,
         released=excluded.released,decided=excluded.decided RETURNING version`,
      policy, fact, Number(b.release), Date.now(), b.id, owner, slug, predicate, day, source, family, b.version,
    )
    check(saved, 'The choice changed. Reload to review it.', 409)
    version = saved.version
    released = b.release
  }
  return data({ license: policy, version, released, fact, ship: ship.name, slug, predicate, day, source, family })
}

export async function openData(req, env, url, helpers) {
  const { check, read, one, data } = helpers
  check(!url.search, 'No parameters expected.')
  const dates = url.pathname === '/api/open/dates'
  if (dates || url.pathname === '/api/open') {
    check(['GET', 'HEAD'].includes(req.method), 'Use GET.', 405)
    if (req.method === 'HEAD') return new Response(null, { headers: data({}).headers })
    return data(dates ? await openDates(env, helpers) : await openClaims(helpers))
  }
  check(req.method === 'POST', 'Use POST.', 405)
  const dateDecision = url.pathname === '/api/open/dates/choice'
  if (dateDecision)
    check(!req.headers.has('sec-fetch-site') || req.headers.get('sec-fetch-site') === 'same-origin',
      'Use the same origin.', 403)
  if (env.LIMIT)
    check(
      (await env.LIMIT.limit({ key: 'release:' + (req.headers.get('CF-Connecting-IP') || 'shared') }))
        .success,
      'Try again later.',
      429,
    )
  const b = await read(req)
  const person = await account({ ...helpers, req, env, path: url.pathname, b, t: Date.now() })
  const peek = Object.keys(b).length === 1
  check(
    typeof b.id === 'string' &&
      /^[a-f0-9]{32}$/.test(b.id) &&
      (peek ||
        (Object.keys(b).length === (dateDecision ? 5 : 4) &&
          (!dateDecision || (typeof b.fact === 'string' && /^[a-f0-9]{64}$/.test(b.fact))) &&
          b.license === policy &&
          typeof b.release === 'boolean' &&
          Number.isSafeInteger(b.version) &&
          b.version >= 0)),
    'Check the receipt and license choice.',
  )
  if (dateDecision) return dateChoice(env, helpers, person.id, b, peek)
  const from = `FROM impact_readings r JOIN donation_runs d ON d.id=r.receipt
    LEFT JOIN open_choices o ON o.receipt=r.receipt WHERE r.receipt=? AND d.owner=?
    AND ${active} AND coalesce(d.reviewed,'')!='dismiss'`
  const row = await one(
    `SELECT r.slug,r.source,r.version,r.method,coalesce(o.version,0) revision,
    coalesce(o.released,0) released ${from}`,
    b.id,
    person.id,
  )
  check(current(row), 'No eligible reading for this account.', 404)
  const ship = ships.get(row.slug)
  let version = row.revision,
    released = !!row.released
  if (!peek) {
    const saved = await one(
      `INSERT INTO open_choices(receipt,policy,version,released,decided)
      SELECT r.receipt,?,coalesce(o.version,0)+1,?,? ${from} AND r.version=? AND coalesce(o.version,0)=?
      ON CONFLICT(receipt) DO UPDATE SET version=excluded.version,released=excluded.released,decided=excluded.decided
      RETURNING version`,
      policy,
      Number(b.release),
      Date.now(),
      b.id,
      person.id,
      row.version,
      b.version,
    )
    check(saved, 'The choice changed. Reload to review it.', 409)
    version = saved.version
    released = b.release
  }
  return data({
    license: policy,
    version,
    released,
    ship: ship.name,
    cause: methods[row.method],
    source: ship.sources[row.source].label,
  })
}
