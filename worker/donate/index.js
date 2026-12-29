import { packFolio, unpackFolio, pageCheck } from './folio.js'
import { records } from '../discovery/records.js'
import { reviewUpdate } from './review.js'
import { impactIssue, impactPool } from '../impact/questions.js'
import { observation, saveReading } from '../impact/filing.js'
import { receiptImpact, savedImpact } from '../impact/ledger.js'
import { account } from '../accounts.js'
import { assigned, deckIds, resolveTarget } from './resolve.js'
import { renderReceipt } from './receipt.js'
import { featured, resolution, shipDiscovery, shipStates } from '../discovery/state.js'
import { receiptId, progress, claimReceipt, privateResult } from './handoff.js'
import { checks, checkIssue } from './independent.js'
import { refine } from './brief.js'
import { publicEvidence, publish, savedPublication } from './publish.js'

const minute = 60_000
const day = 1440 * minute
const date = (time) => new Date(time).toISOString().slice(0, 10)
const publicPath = (id) => '/donate/receipt/' + id

// Count an active lease as work in flight. Prefer untouched questions and
// spread independent searches across the deck, even under concurrent starts.
// Quotas run in the same write as issuance, including across edge locations.
const issue = `INSERT INTO donation_runs(id,proof,task,started,expires)
  SELECT ?,?,d.value,?,? FROM json_each(?) d
  LEFT JOIN donation_runs r ON r.task=d.value AND (r.submitted IS NOT NULL OR r.expires>?)
  WHERE (SELECT count(*) FROM donation_runs WHERE started>=?) < 500
    AND (SELECT count(*) FROM donation_runs WHERE started>=?) < 30
  GROUP BY d.value ORDER BY count(r.id), random() LIMIT 1 ON CONFLICT(id) DO NOTHING RETURNING task`

export async function donate(req, env, u, helpers) {
  const { data, check, read, uuid, one, all, run, clean, sourceURL, digest } = helpers
  const path = u.pathname
  const t = Date.now()
  const receipt = path.match(/^\/donate\/receipt\/([a-f0-9]{32})$/)
  if (receipt && ['GET', 'HEAD'].includes(req.method)) {
    const row = await one(
      'SELECT task,submitted,outcome FROM donation_runs WHERE id=? AND submitted IS NOT NULL',
      receipt[1],
    )
    const task = row && assigned(row.task)
    check(task, 'Receipt not found.', 404)
    // Blind briefs omit record links until the search has been filed.
    if (!task.profile && task.slug) task.profile = '/wrecks/' + task.slug
    const answer = resolution(task.id)
    const record = answer || records.find(r => r.slug === task.slug || task.id?.startsWith('ship/' + r.slug + '/'))
    const states = record ? await shipStates(env, record.slug) : null
    const next = record?.followups.find(f => {
      const id = 'ship/' + record.slug + '/' + f.id
      return id !== task.id && !states.has(id) && !resolution(id)
    })
    const html = renderReceipt({
      id: receipt[1], task, day: date(row.submitted), outcome: row.outcome,
      answer, record, next, impact: await receiptImpact(env.DB, receipt[1], task),
    }, u.origin)
    return new Response(req.method === 'HEAD' ? null : html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store, no-transform',
        'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
        'X-Robots-Tag': 'noindex, follow',
      },
    })
  }
  if (path === '/api/donate/featured') {
    check(req.method === 'GET' && !u.search, 'Use GET without parameters.', 405)
    return data(await featured(env))
  }
  if (path === '/api/donate/preview') {
    check(req.method === 'GET', 'Use GET.', 405)
    check([...u.searchParams.keys()].join() === 'target', 'Choose one public question.')
    const result = await resolveTarget(env, u.searchParams.get('target'))
    check(result, 'This research question is unavailable.', 404)
    const [kind, slug, mission] = result.task.id.split('/')
    if (kind === 'ship' && mission && result.target !== 'verify/next') {
      const discovery = await shipDiscovery(env, slug, mission)
      if (discovery) result.discovery = discovery
    }
    return data(result)
  }
  if (path === '/api/donate/evidence') {
    check(req.method === 'GET', 'Use GET.', 405)
    return publicEvidence(env, u, helpers)
  }
  const action = path.match(/^\/api\/donate\/(start|file|claim|mine|saved|forget|event|progress|result|publish)$/)?.[1]
  check(action, 'Unknown donation endpoint.', 404)
  check(req.method === 'POST', 'Use POST.', 405)
  check(!u.search, 'Send parameters in the JSON body.')
  const origin = req.headers.get('origin')
  const guest = action === 'start' || action === 'file'
  check(origin === u.origin || (guest && origin === null), 'Use the same origin.', 403)
  if (guest) check(!req.headers.has('cookie'), 'Use a separate request without cookies.', 403)
  if (action !== 'file') check(!req.headers.has('authorization'), 'Unexpected credentials.', 401)
  if (env.LIMIT) {
    const ip = req.headers.get('CF-Connecting-IP') || 'shared'
    check((await env.LIMIT.limit({ key: 'donate:' + action + ':' + ip })).success, 'Try again later.', 429)
  }
  const b = await read(req)
  const fields = (...allowed) =>
    check(
      Object.keys(b).every((k) => allowed.includes(k)),
      'Unexpected field.',
    )
  if (action === 'result') {
    fields('id', 'secret')
    check(!req.headers.has('cookie'), 'Check the report without cookies.', 403)
    return privateResult(b, t, helpers)
  }
  if (action === 'progress') {
    fields('ticket')
    check(!req.headers.has('cookie'), 'Check progress without cookies.', 403)
    return progress(b, u.origin, t, helpers)
  }
  if (action === 'event') {
    fields('event')
    check(['landing', 'copy', 'receipt', 'share', 'handoff'].includes(b.event), 'Unknown event.')
    if (req.headers.get('DNT') !== '1' && req.headers.get('Sec-GPC') !== '1')
      await run(
        'INSERT INTO donation_events(day,event) VALUES(?,?) ON CONFLICT(day,event) DO UPDATE SET total=total+1',
        date(t),
        b.event,
      )
    return data({ ok: true })
  }
  if (action === 'start') {
    const impact = typeof b.target === 'string' && /^impact(?:\/|$)/.test(b.target)
    fields('target', 'ticket', ...(impact ? ['share'] : []))
    const runId = Object.hasOwn(b, 'ticket') ? await receiptId(b.ticket, digest, check) : uuid()
    const verify = typeof b.target === 'string' && b.target.startsWith('verify/')
    let ids = deckIds
    if (verify) {
      const pool = await checks(env, b.target)
      ids = pool.length ? JSON.stringify(pool) : null
    } else if (impact) {
      check(b.share === true, 'Only use impact with explicit permission to share a checked reading.')
      ids = impactPool(b.target)
      check(ids, 'Unknown impact assignment.', 404)
    } else if (Object.hasOwn(b, 'target')) {
      const result = await resolveTarget(env, b.target)
      check(result, 'This research question is unavailable.', 404)
      check(!resolution(result.task.id), 'This question has been resolved. Choose another question.', 410)
      // json_each binds the single approved snapshot as text. Use the same
      // atomic global caps as a random assignment.
      ids = JSON.stringify([JSON.stringify(result.task)])
    }
    const key = 'els_d_' + uuid() + uuid()
    const expires = t + 15 * minute
    const proof = await digest(key)
    let row
    if (verify) {
      if (ids) row = await one(checkIssue, t - day, ids, t, runId, proof, expires, t - minute)
    } else if (impact) row = await one(impactIssue, ids, runId, proof, t, expires, t, t - day, t - minute)
    else row = await one(issue, runId, proof, t, expires, ids, t, t - day, t - minute)
    if (!row && b.ticket && (await one('SELECT id FROM donation_runs WHERE id=?', runId)))
      check(false, 'This research link was already used. Open the original tab to check progress.', 409)
    if (verify) check(ids, 'This check is no longer available. Choose another at /verify.', 404)
    check(row, impact || verify ? 'No matching check is available right now. Stop here.' : 'The guest queue is full. Please try later.', 429)
    const task = refine(assigned(row.task))
    // A map link is for the visitor. The agent only needs the broad place.
    if (task.id.startsWith('place/') || task.id.startsWith('question/')) delete task.profile
    return data({ key, expires, task }, 201)
  }
  if (action === 'file') {
    const key = req.headers.get('authorization')?.match(/^Bearer (els_d_[a-f0-9]{64})$/)?.[1]
    check(key, 'A donation key is required.', 401)
    const proof = await digest(key)
    const lead = b.outcome === 'lead'
    check(lead || b.outcome === 'unresolved', 'Choose lead or unresolved.')
    const structured = lead && Object.hasOwn(b, 'reading')
    const page = lead && Object.hasOwn(b, 'folio')
    check(!page || !structured, 'Use one reading format.')
    fields('outcome', ...(page ? ['folio'] : []), 'summary', ...(lead ? ['url', 'locator'] : []), ...(structured ? ['reading','share','tokens'] : []))
    let summary = clean(b, 'summary', 20, 700)
    const locator = lead ? clean(b, 'locator', 3, 160) : null
    const url = lead ? clean(b, 'url', 12, 900) : null
    if (url) {
      check(!/[\s\\]/.test(url), 'Remove spaces or backslashes from the document URL.')
      sourceURL(url)
      // The National Library of Norway issues 32-hex document IDs. Match the
      // entire public item URL so no other path, parameter or fragment is exempt.
      const newspaper = /^https:\/\/www\.nb\.no\/items\/[a-f0-9]{32}(?:\?page=\d{1,6})?$/.test(url)
      check(
        newspaper || !/els_d_|[a-f0-9]{32,}|[<>]/i.test(decodeURIComponent(url)),
        'Remove credentials or long tokens from the URL. Try the archive’s permanent link.',
      )
    }
    check(
      !/https?:\/\/|[<>]|[\x00-\x1f]|\S+@\S+|[a-f0-9]{32}/i.test(summary + ' ' + (locator || '')),
      'Use plain text without links, personal details or credentials.',
    )
    // Recreate the same private code after a lost response. Neither token
    // is stored in cleartext. The bearer never grants read or account access.
    const claimCode = (await digest('claim:' + key)).slice(0, 32)
    let value, comparison
    if (structured || page) {
      const grant = await one('SELECT task FROM donation_runs WHERE proof=?', proof)
      check(grant, 'Unknown donation key.', 401)
      const task = assigned(grant.task)
      if (page) {
        summary = packFolio(task, b, summary, helpers)
        comparison = pageCheck(task, b.folio.rows)
      } else value = await observation(task, b, helpers)
    }
    const update = helpers.q(
      `UPDATE donation_runs SET submitted=?,outcome=?,summary=?,url=?,locator=?,claim_hash=?,claim_until=?
      WHERE proof=? AND submitted IS NULL AND expires>? RETURNING id,claim_until`,
      t,
      b.outcome,
      summary,
      url,
      locator,
      await digest(claimCode),
      t + 7 * day,
      proof,
      t,
    )
    // Both writes see the unspent grant or neither does. A competing plain
    // filing cannot attach a reading to an earlier private report.
    const saved = value
      ? (await env.DB.batch([saveReading(helpers.q, proof, t, value), update]))[1].results[0]
      : await update.first()
    const row = saved || (await one('SELECT * FROM donation_runs WHERE proof=?', proof))
    check(row, 'Unknown donation key.', 401)
    if (!saved) {
      check(row.expires > t, 'This assignment expired.', 410)
      const previous = assigned(row.task)?.reading && await one('SELECT * FROM impact_readings WHERE receipt=?', row.id)
      check(
        (!previous ? !value : value && Object.keys(value).every(k => previous[k] === value[k])) &&
        row.outcome === b.outcome && row.summary === summary && row.url === url && row.locator === locator,
        'Already filed. Only an identical retry is allowed.',
        409,
      )
    }
    const reading = value && { matched: !!value.matched, sharedAtFiling: !!(value.matched && value.shared) }
    return data(
      { receipt: u.origin + publicPath(row.id), claimCode, claimUntil: row.claim_until, outcome: b.outcome, reading, pageCheck: comparison },
      saved ? 201 : 200,
    )
  }
  const person = await account({ ...helpers, req, env, path, b, t })
  if (action === 'publish') {
    fields('id', 'action')
    check(!req.headers.has('sec-fetch-site') || req.headers.get('sec-fetch-site') === 'same-origin',
      'Use the same origin.', 403)
    return publish(env, b, person.id, helpers)
  }
  if (action === 'mine') {
    fields('page', 'id')
    const specific = b.id !== undefined
    check(!specific || (typeof b.id === 'string' && /^[a-f0-9]{32}$/.test(b.id) && b.page === undefined), 'Invalid receipt.')
    const page = b.page ?? 0
    check(Number.isSafeInteger(page) && page >= 0 && page <= 1000000, 'Invalid page.')
    const rows = await all(
      `SELECT id,task,submitted,outcome,reviewed,keep_report FROM donation_runs
       WHERE owner=? ${specific ? 'AND id=?' : ''} ORDER BY submitted DESC,id DESC LIMIT 51 OFFSET ?`,
      person.id, ...(specific ? [b.id] : []), page * 50,
    )
    const more = rows.length > 50
    if (more) rows.pop()
    const updates = await savedImpact(env.DB, rows)
    return data({
      ...(more ? { more } : {}),
      receipts: rows.map((r) => {
        const task = assigned(r.task)
        return {
          impact: updates.get(r.id) || (resolution(task?.id) ? 'Question answered' : reviewUpdate(r.task, r.reviewed)),
          id: r.id,
          ...(r.keep_report ? { keepReport: true } : {}),
          name: task?.name || 'Ship research',
          day: date(r.submitted),
          outcome: r.outcome,
          receipt: u.origin + publicPath(r.id),
        }
      }),
    })
  }
  if (action === 'saved' || action === 'forget') {
    fields('id')
    check(typeof b.id === 'string' && /^[a-f0-9]{32}$/.test(b.id), 'Invalid receipt.')
    if (action === 'forget') {
      const row = await one('UPDATE donation_runs SET keep_report=0 WHERE id=? AND owner=? RETURNING id', b.id, person.id)
      check(row, 'This receipt is unavailable.', 403)
      return data({ forgotten: true })
    }
    const row = await one(
      `SELECT outcome,summary,url,locator,task,reviewed FROM donation_runs
       WHERE id=? AND owner=? AND keep_report=1`, b.id, person.id,
    )
    check(row, 'This report is unavailable.', 403)
    const { task, reviewed, ...report } = row
    const publication = await savedPublication(env, b.id, row, helpers)
    return data({ ...unpackFolio(assigned(task), report), question: assigned(task)?.question, update: reviewUpdate(task, reviewed), publication })
  }
  fields('id', Object.hasOwn(b, 'secret') ? 'secret' : 'claimCode', 'keepReport')
  return claimReceipt(b, person.id, t, helpers)
}
