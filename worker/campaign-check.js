// Reproduce a public reading without accepting a URL, quote, proof, result
// or proposed replacement from the client. The original source and report
// stay immutable. These checks never call an external extraction service.
import { revisitPassage } from './campaign-prose.js'
import { revisitInquiry } from './campaign-inquiry.js'
import { revisitSanctuary } from './campaign-lakes.js'

const hour = 3600000
const cooldown = 15 * 60000
const day = 24 * hour
const lifetime = 30000
// Change this when observation semantics change, separately from the
// frozen passage reader version on the original filing.
const reader = 1
export const checkable = (c) =>
  c.confidence === 'reading' &&
  supported.includes(c.method) &&
  ['eligible', 'source changed'].includes(c.eligibility)
const supported = ['direct', 'maib', 'thunderbay']
const methods = "('" + supported.join("','") + "')"
const eligible = `r.eligibility IN ('eligible','source changed') AND r.confidence='reading' AND r.method IN ${methods}`
const fields = `r.note,r.seq,w.seq publication,r.created,r.question,r.citation,r.event,r.method,r.version,r.document,r.quote,r.claims,r.checked_at,r.last_result,r.paused,k.snapshot`
const current = `FROM campaign_public r JOIN coast_publications w ON w.note=r.note JOIN campaign_cases k ON k.question=r.question WHERE ${eligible}`

async function compare(ctx, row) {
  const subject = JSON.parse(row.snapshot)
  const retrieved =
    row.method === 'maib'
      ? await revisitInquiry(ctx, subject, row.citation)
      : row.method === 'thunderbay'
        ? await revisitSanctuary(ctx, subject, row.citation)
        : await revisitPassage(ctx, subject, row)
  if (!retrieved) return { result: 'unavailable' }
  if (retrieved.result === 'withdrawn') return retrieved
  const { fresh } = retrieved
  if (
    !fresh ||
    fresh.confidence !== 'reading' ||
    fresh.version !== row.version ||
    fresh.citation !== row.citation ||
    fresh.method !== row.method ||
    fresh.event !== row.event ||
    !Object.keys(fresh.claims).length
  )
    return { result: 'inconclusive' }
  const old = JSON.parse(row.claims)
  // A different paragraph can carry the same limited claim, or an extra
  // field. Neither case is a positive contradiction of this reading.
  if (fresh.quote === row.quote && JSON.stringify(fresh.claims) === row.claims)
    return { result: 'same', proof: fresh.quote }
  const contradictory = Object.entries(old).some(
    ([k, v]) => Object.hasOwn(fresh.claims, k) && fresh.claims[k] !== v,
  )
  return contradictory && fresh.quote !== row.quote
    ? { result: 'changed', proof: fresh.quote }
    : { result: 'inconclusive' }
}

// A URL can back many different readings. Only one request to that
// document can be in flight. Cache negative results too. Never refresh
// the evidence graph because a publisher went offline.
async function reopen(ctx, row, cutoff, explicit) {
  const { run, q, env, uuid, check } = ctx
  const require = (condition, message, status = 409) => {
    if (!condition && explicit) check(false, message, status)
    return condition
  }
  const started = Date.now()
  const owner = uuid()
  const available = await run(
    `INSERT INTO campaign_reopening(item,owner,expires)
  SELECT r.note,?,? ${current} AND r.note=? AND r.seq=? AND w.seq=? AND coalesce(r.checked_at,0)<=?
  AND NOT EXISTS(SELECT 1 FROM campaign_reopening l JOIN campaign_receipts a ON a.note=l.item
     WHERE a.document=r.document AND l.expires>?)
  AND NOT EXISTS(SELECT 1 FROM campaign_receipts b JOIN campaign_checks h ON h.item=b.note
     WHERE b.document=r.document AND h.observed>?)
  ON CONFLICT(item) DO UPDATE SET owner=excluded.owner,expires=excluded.expires WHERE campaign_reopening.expires<=?`,
    owner,
    started + lifetime,
    row.note,
    row.seq,
    row.publication,
    cutoff,
    started,
    started - cooldown,
    started,
  )
  if (
    !require(available.meta
      .changes, 'This source is being checked, was checked recently or is no longer visible.')
  )
    return
  try {
    const { result, proof } = await compare(ctx, row).catch(() => ({ result: 'inconclusive' }))
    const observed = Date.now()
    // Recheck visibility, lease ownership and publication sequence in
    // the same serialized write as every support and ledger transition.
    const [saved] = await env.DB.batch([
      q(
        `INSERT INTO campaign_rechecks(item,owner,observed,result,reader,proof,flipped)
    SELECT r.note,?,?,?,?,?,CASE WHEN ? IN ('withdrawn','changed') THEN r.paused IS NULL WHEN ?='same' THEN r.paused IS NOT NULL ELSE 0 END ${current} AND r.note=? AND r.seq=? AND w.seq=? AND EXISTS(
     SELECT 1 FROM campaign_reopening l WHERE l.item=r.note AND l.owner=? AND l.expires>?)`,
        owner,
        observed,
        result,
        reader,
        proof || null,
        result,
        result,
        row.note,
        row.seq,
        row.publication,
        owner,
        observed,
      ),
      q('DELETE FROM campaign_reopening WHERE item=? AND owner=?', row.note, owner),
    ])
    if (!require(saved.meta.changes, 'This page or citation changed while it was being checked.')) return
    return { id: row.note, result, observed }
  } catch (err) {
    // Never release a subsequent worker's lease. A DB outage is bounded
    // by the same expiry even if the cleanup itself cannot be committed.
    try {
      await run('DELETE FROM campaign_reopening WHERE item=? AND owner=?', row.note, owner)
    } catch {}
    throw err
  }
}

export async function recheck(ctx) {
  const { b, one, data, check } = ctx
  check(typeof b.id === 'string' && /^[0-9a-f]{32}$/.test(b.id), 'Choose a public dated reading.')
  const row = await one(`SELECT ${fields} ${current} AND r.note=?`, b.id)
  check(row, 'No eligible public reading available for a first-party check.', 404)
  const cutoff = Date.now() - (row.last_result === 'same' ? 6 * hour : cooldown)
  return data(await reopen(ctx, row, cutoff, true))
}

// Never use a public GET, a private search or a blind trial to initiate
// a source check. Do at most one bounded re-read on an engaged question.
// A publisher block cannot prevent a volunteer from receiving a task.
export async function revisitDue(ctx, task, replacement) {
  if (
    !task.public ||
    (!replacement && task.blind) ||
    (replacement && !supported.includes(replacement.method))
  )
    return
  const cutoff = Date.now() - 7 * day
  const condition = replacement
    ? 'r.document=? AND r.citation=? AND r.quote<>? AND r.event=? AND r.paused IS NULL AND coalesce(r.checked_at,0)<=?'
    : "coalesce(r.checked_at,r.created)<CASE WHEN r.last_result IN ('unavailable','inconclusive') THEN ? ELSE ? END"
  const args = replacement
    ? [
        replacement.document,
        replacement.citation,
        replacement.quote,
        replacement.event,
        Date.now() - cooldown,
      ]
    : [Date.now() - day, cutoff]
  const row = await ctx.one(
    `SELECT ${fields} ${current} AND r.question=? AND ${condition}
  AND NOT EXISTS(SELECT 1 FROM campaign_receipts n JOIN campaign_checks h ON h.item=n.note
    WHERE n.document=r.document AND h.observed>?)
  ORDER BY coalesce(r.checked_at,r.created),r.seq LIMIT 1`,
    task.question,
    ...args,
    Date.now() - cooldown,
  )
  if (row)
    await reopen(
      ctx,
      row,
      replacement
        ? Date.now() - cooldown
        : row.last_result && ['unavailable', 'inconclusive'].includes(row.last_result)
          ? Date.now() - day
          : cutoff,
      false,
    )
}
