import { unpackFolio } from './folio.js'
import { reviewUpdate } from './review.js'
import { impactPool } from '../impact/questions.js'
import { assigned, resolveTarget } from './resolve.js'
import { resolution } from '../discovery/state.js'

const valid = (value) => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)

// Only a tab with the original secret can save a receipt. The prompt's ticket
// permits a status check but is never itself a receipt ID or a claim code.
export async function receiptId(ticket, digest, check) {
  check(valid(ticket), 'Invalid research link.')
  return (await digest('guest-receipt:' + ticket)).slice(0, 32)
}

export async function progress(b, origin, t, { one, digest, check, data }) {
  const id = await receiptId(b.ticket, digest, check)
  const row = await one('SELECT expires,submitted,outcome FROM donation_runs WHERE id=?', id)
  if (!row) return data({ state: 'waiting' })
  if (row.submitted)
    return data({ state: 'filed', receipt: origin + '/donate/receipt/' + id, outcome: row.outcome })
  return data(row.expires > t ? { state: 'active', expires: row.expires } : { state: 'expired' })
}

async function verifyTab(b, { digest, check }) {
  check(valid(b.id) && typeof b.secret === 'string' && /^[a-f0-9]{64}$/.test(b.secret), 'Invalid receipt.')
  const ticket = (await digest(b.secret)).slice(0, 32)
  check(b.id === await receiptId(ticket, digest, check), 'Use the private code from your agent.', 403)
}

// Status tickets alone never authorize reading the report. The save action
// ends tab access even if a copy of the old secret remains in storage.
export async function privateResult(b, t, helpers) {
  const { one, check, data } = helpers
  await verifyTab(b, helpers)
  const row = await one(
    'SELECT outcome,summary,url,locator,task,reviewed FROM donation_runs WHERE id=? AND submitted IS NOT NULL AND owner IS NULL AND claim_until>?',
    b.id, t,
  )
  check(row, 'This report is unavailable. Check your agent chat.', 403)
  const { task, reviewed, ...report } = row
  return data({ ...unpackFolio(assigned(task), report), update: reviewUpdate(task, reviewed) })
}

export async function claimReceipt(b, owner, t, helpers) {
  const { one, check, data, digest } = helpers
  check(!Object.hasOwn(b, 'keepReport') || typeof b.keepReport === 'boolean', 'Invalid report choice.')
  const tab = Object.hasOwn(b, 'secret')
  if (tab) await verifyTab(b, helpers)
  else check(valid(b.id) && valid(b.claimCode), 'Check your receipt and code.')
  // Only the first claim sets consent. Retrying an old request cannot restore
  // access after the owner removes it, or drop access on a duplicate click.
  const saved = await one(
    `UPDATE donation_runs SET owner=?,claimed=coalesce(claimed,?),
       keep_report=CASE WHEN owner IS NULL THEN ? ELSE keep_report END
     WHERE id=? AND submitted IS NOT NULL AND claim_until>? AND (owner IS NULL OR owner=?)
       ${tab ? '' : 'AND claim_hash=?'} RETURNING keep_report`,
    owner, t, b.keepReport ? 1 : 0, b.id, t, owner, ...(tab ? [] : [await digest(b.claimCode)]),
  )
  check(saved, tab ? 'This receipt has expired or was already saved.' : 'This code is invalid, expired or already used.', 403)
  return data({ claimed: true, ...(saved.keep_report ? { keepReport: true } : {}) })
}

export async function instructions(req, env, u, check) {
  check(['GET', 'HEAD'].includes(req.method), 'Use GET.', 405)
  const path = u.pathname.slice('/research/'.length)
  const target = path === 'heathfield' ? 'ship/heathfield-1910-e840d1e83880/lead' : path
  check(!resolution(target), 'Already resolved. See the ship record for the evidence and choose a new question.', 410)
  const body = {}
  const impact = /^impact(?:\/|$)/.test(target)
  if (impact) {
    check(impactPool(target), 'This ship is outside the research study.', 404)
    body.target = target
    body.share = true
  } else if (target !== 'one') {
    check(await resolveTarget(env, target), 'This research question is unavailable.', 404)
    body.target = target
  }
  if (u.search) {
    check([...u.searchParams.keys()].join() === 't' && valid(u.searchParams.get('t')), 'Invalid research link.')
    body.ticket = u.searchParams.get('t')
  }
  const pathToGuide = target.startsWith('folio/') ? '/folio/assignment.md' : impact ? '/impact.md' : '/donate.md'
  const source = env.localInstructions
    ? await env.localInstructions(pathToGuide)
    : await (await env.ASSETS.fetch('https://everylostship.com' + pathToGuide)).text()
  const begin = source.indexOf('POST /api/donate/start exactly once.')
  const end = source.indexOf('If the request fails,')
  check(begin > 0 && end > begin, 'Instructions unavailable.', 503)
  let rest = source.slice(end)
  if (target.startsWith('verify/')) {
    // The automatic selector resolves to a concrete subject only at start.
    if (target === 'verify/next') rest = rest.replace(
      'For a targeted search, confirm task.id matches the requested identifier before doing any work.',
      'verify/next selects one concrete task. Expect a verify/ ship event or a ship/ editorial question. Use the returned task only.',
    )
    rest = 'Work blind. Skip Every Lost Ship profiles and prior answers. Find an independent original record. ' +
      'Avoid the listed publisher families and copies of their reporting. File only a private lead or unresolved report.\n\n' +
      rest.replace('Open task.source, or find another accessible contemporary or institutional account if unavailable.',
        'If a document is assigned, check it directly. Otherwise find an accessible contemporary or institutional account.')
  }
  const text = source.slice(0, begin) +
    'POST ' + u.origin + '/api/donate/start exactly once with this exact JSON body. Preserve every field.\n\n    ' +
    JSON.stringify(body) + '\n\n' + rest
  return new Response(req.method === 'HEAD' ? null : text, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
