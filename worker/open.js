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

export async function openData(req, env, url, helpers) {
  const { check, read, one, data } = helpers
  check(!url.search, 'No parameters expected.')
  if (url.pathname === '/api/open') {
    check(['GET', 'HEAD'].includes(req.method), 'Use GET.', 405)
    if (req.method === 'HEAD') return new Response(null, { headers: data({}).headers })
    return data(await openClaims(helpers))
  }
  check(req.method === 'POST', 'Use POST.', 405)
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
        (Object.keys(b).length === 4 &&
          b.license === policy &&
          typeof b.release === 'boolean' &&
          Number.isSafeInteger(b.version) &&
          b.version >= 0)),
    'Check the receipt and license choice.',
  )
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
