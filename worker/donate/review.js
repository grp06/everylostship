import { assigned } from './resolve.js'

const send = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    },
  })
const fail = (status, error) => send({ error }, status)

// The operator router authenticates the actor. Never dereference submitted
// links, publish guest text or treat a triage decision as evidence.
export async function reviewDonations(req, env, actor) {
  const url = new URL(req.url)
  const h = req.headers
  if (
    !actor ||
    (h.has('origin') && h.get('origin') !== url.origin) ||
    (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin')
  )
    return fail(403, 'Operator access required.')
  if (url.search) return fail(400, 'Unexpected query parameters.')
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args)
  if (req.method === 'GET') {
    const { results } = await q(
      `SELECT id,task,date(submitted / 1000,'unixepoch') day,outcome,url,locator,summary
       FROM donation_runs WHERE reviewed IS NULL AND submitted IS NOT NULL
         AND task NOT GLOB 'impact/*' AND task NOT GLOB 'private/*'
       ORDER BY submitted,id LIMIT 30`,
    ).all()
    return send({ items: results.map((row) => ({ ...row, task: assigned(row.task) ?? null })) })
  }
  if (req.method !== 'POST') return fail(405, 'Use GET or POST.')
  if (h.get('origin') !== url.origin) return fail(403, 'Use the operator page on this site.')
  if (h.get('content-type') !== 'application/json' || h.has('content-encoding'))
    return fail(415, 'Send application/json.')
  if (!/^[1-9]\d{0,2}$/.test(h.get('content-length') || '')) return fail(413, 'Invalid request size.')
  const body = await req.json().catch(() => null)
  const { id, decision } = body || {}
  if (
    typeof id !== 'string' ||
    !/^[a-f0-9]{32}$/.test(id) ||
    !['retain', 'dismiss'].includes(decision) ||
    Object.keys(body).length !== 2
  )
    return fail(400, 'Choose a receipt and a decision.')

  // An operator can still remove a reported reading by its exact receipt ID.
  // The two statements run in one transaction. Only the first decision on
  // a filed report can pass these identical predicates and write an audit row.
  const pending = 'WHERE id=? AND submitted IS NOT NULL AND reviewed IS NULL'
  const [, result] = await env.DB.batch([
    q(
      `INSERT INTO ops_audit(at,actor,action,kind,target,reason)
       SELECT ?,?,?,'donation',id,'triage' FROM donation_runs ${pending}`,
      Date.now(),
      actor,
      decision,
      id,
    ),
    q(`UPDATE donation_runs SET reviewed=? ${pending}`, decision, id),
  ])
  if (!result.meta.changes) return fail(409, 'This receipt is no longer awaiting review.')
  return send({ id, decision })
}

// Only for an authenticated owner or the originating tab. A review decision
// describes this report. Publication is a separate decision about the question.
export function reviewUpdate(task, reviewed) {
  if (task.startsWith('impact/') || task.startsWith('private/')) return
  if (reviewed === 'retain') return 'Kept for further research'
  if (reviewed === 'dismiss') return 'Reviewed and set aside'
  return 'Awaiting review'
}
