import library from '../public/data/library.json' with { type: 'json' }
import deck from './transcription-deck.json' with { type: 'json' }
import { compare, cell, validRow } from '../public/transcription/match.js'
import { account } from './accounts.js'

const minute = 60_000
const volumes = new Map(library.returns.map(v => [v.year, v]))
function pageInfo(scan) {
  const [year, page] = scan.split('-').map(Number)
  const volume = volumes.get(year)
  if (!volume || scan !== year + '-' + page || !Number.isInteger(page) || page < 1 || page > volume.pages)
    throw new Error('Invalid transcription scan.')
  return { year, page, source: volume.pdf, sha256: volume.sha256 }
}
const scans = JSON.stringify([...new Set(deck)])
for (const scan of deck) pageInfo(scan)

// Reserve both initial slots independently. Only an unresolved pair opens a
// third slot. All caps and owner exclusions run inside the same SQLite write.
const issue = `WITH active AS MATERIALIZED (
    SELECT scan,owner FROM transcription_runs WHERE proof IS NOT NULL AND reading IS NULL AND expires>?1
  ), busy AS (SELECT scan,count(*) n FROM active GROUP BY scan)
  INSERT INTO transcription_runs(id,owner,scan,started,expires,proof)
  SELECT ?2,?3,d.value,?1,?4,?5 FROM json_each(?6) d
  LEFT JOIN busy b ON b.scan=d.value
  LEFT JOIN transcription_runs r ON r.scan=d.value AND r.reading IS NOT NULL
  WHERE (SELECT count(*) FROM active)<100 AND NOT EXISTS(SELECT 1 FROM active WHERE owner=?3)
    AND (SELECT count(*) FROM transcription_runs WHERE started>=?7)<30
    AND (SELECT count(*) FROM transcription_runs WHERE started>=?8)<1000
    AND NOT EXISTS(SELECT 1 FROM transcription_runs WHERE scan=d.value AND owner=?3 AND proof IS NULL)
  GROUP BY d.value
  HAVING count(r.id) + coalesce(b.n,0) < CASE WHEN max(r.summary->>'state')='review' THEN 3 ELSE 2 END
    AND coalesce(max(r.owner=?3),0)=0
  ORDER BY count(r.id) DESC, coalesce(b.n,0) DESC, random() LIMIT 1
  RETURNING scan`

const totals = `SELECT state,count(*) n FROM (
    SELECT coalesce(max(r.summary->>'state'),'open') state FROM json_each(?) d
    LEFT JOIN transcription_runs r ON r.scan=d.value AND r.reading IS NOT NULL
    GROUP BY d.value
  ) GROUP BY state`

function validate({ rows, sha256, incomplete }, { check, clean }) {
  check(incomplete === undefined || typeof incomplete === 'boolean', 'Use a boolean incomplete flag.')
  check(typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256), 'Supply the edition digest.')
  check(Array.isArray(rows) && rows.length <= 240, 'Send up to 240 rows.')
  const seen = new Set()
  for (const row of rows) {
    check(validRow(row), 'Use a printed vessel name, net or gross and whole tons as strings.')
    clean({ vessel: row[0] }, 'vessel', 1, 70)
    const id = cell(...row)
    check(!seen.has(id), 'Omit duplicate vessel and unit pairs.')
    seen.add(id)
  }
}

// A reading is immutable until erased. Its id therefore versions the pass.
// Recheck the entire set and the grant in the update. A racing file or
// withdrawal retries against the new set. No accepted text enters a summary.
const update = `WITH current_passes AS MATERIALIZED (
    SELECT id FROM transcription_runs WHERE scan=?5 AND reading IS NOT NULL ORDER BY id LIMIT 4
  )
  UPDATE transcription_runs SET
    proof=CASE WHEN id=?1 THEN ?2 ELSE proof END,
    reading=CASE WHEN id=?1 THEN ?3 ELSE reading END,
    summary=CASE WHEN id=?1 AND ?2 IS NULL THEN NULL ELSE ?4 END
  WHERE id IN (SELECT id FROM current_passes UNION ALL SELECT ?1)
    AND (SELECT json_group_array(id) FROM current_passes)=?6
    AND EXISTS(SELECT 1 FROM transcription_runs WHERE id=?1 AND proof IS NOT NULL
      AND (?2 IS NULL OR (expires>?7 AND reading IS NULL)))
  RETURNING id`

async function change(body, proof, owner, { all, check }) {
  const filing = proof !== null
  const reading = filing ? JSON.stringify({rows:body.rows, incomplete:body.incomplete===true}) : null
  for (let attempt = 0; attempt < 4; attempt++) {
    const rows = await all(
      `SELECT r.id,r.scan,r.proof,r.expires,p.id peer,p.reading
       FROM transcription_runs r LEFT JOIN transcription_runs p ON p.scan=r.scan AND p.reading IS NOT NULL
       WHERE ${filing ? 'r.proof=?' : 'r.id=? AND r.owner=?'} ORDER BY p.id LIMIT 3`,
      ...(filing ? [proof] : [body.id, owner]),
    )
    const target = rows[0]
    if (filing) {
      check(target, 'Unknown transcription key.', 401)
      check(target.expires > Date.now(), 'This assignment expired.', 410)
      check(body.sha256 === pageInfo(target.scan).sha256, 'Use the assigned edition digest.')
    } else {
      check(target, 'Unknown assignment.', 404)
      if (!target.proof) return
    }
    const peers = rows.filter(r => r.peer)
    const previous = peers.find(r => r.peer === target.id)
    if (filing && previous) {
      check(previous.reading === reading, 'Only an identical retry is allowed.', 409)
      return
    }
    const passes = peers.filter(r => r !== previous).map(r => JSON.parse(r.reading))
    if (filing) {
      check(passes.length < 3, 'This page is full.', 409)
      passes.push(JSON.parse(reading))
    }
    const { state, matching, different, missing } = compare(passes.map(r => r.rows), 240,
      passes.filter(r => r.incomplete).length)
    const saved = await all(update, target.id, proof, reading, JSON.stringify({ state, matching, different, missing }),
      target.scan, JSON.stringify(peers.map(r => r.peer)), Date.now())
    if (saved.length) return
  }
  check(false, 'The page changed. Please retry.', 409)
}

export async function transcription(req, env, u, helpers) {
  const { data, check, read, uuid, one, all, digest } = helpers
  const path = u.pathname
  const action = path === '/api/transcription' ? 'totals'
    : path.match(/^\/api\/transcription\/(start|file|mine|withdraw)$/)?.[1]
  check(action, 'Unknown transcription endpoint.', 404)
  check(!u.search, 'Do not use URL parameters.')
  check(req.method === (action === 'totals' ? 'GET' : 'POST'), 'Unsupported method.', 405)
  if (env.LIMIT) {
    const ip = req.headers.get('CF-Connecting-IP') || 'shared'
    check((await env.LIMIT.limit({ key: 'transcription:' + action + ':' + ip })).success, 'Try again later.', 429)
  }
  if (action === 'totals') {
    const counts = { total: 0, open: 0, reading: 0, review: 0, complete: 0, held: 0 }
    for (const { state, n } of await all(totals, scans)) {
      counts[state] = n
      counts.total += n
    }
    return data(counts)
  }
  const b = await read(req)
  const fields = { start: [], mine: [], withdraw: ['id'], file: ['sha256', 'rows', 'incomplete'] }
  check(Object.keys(b).every(k => fields[action].includes(k)), 'Unexpected field.')
  if (action === 'file') {
    check(!req.headers.has('cookie') && (!req.headers.has('origin') || req.headers.get('origin') === u.origin),
      'File without cookies or a foreign origin.', 403)
    const key = req.headers.get('authorization')?.match(/^Bearer (els_t_[a-f0-9]{64})$/)?.[1]
    check(key, 'Use a transcription key.', 401)
    validate(b, helpers)
    await change(b, await digest(key), null, helpers)
    return data({ ok: true, count: b.rows.length })
  }
  check(req.headers.has('cookie'), 'Sign in with Google.', 401)
  const t = Date.now()
  const { id: owner } = await account({ ...helpers, req, env, path, b, t })
  if (action === 'start') {
    // The signed-in start action is the opt-in to private comparison.
    const id = uuid(), key = 'els_t_' + uuid() + uuid(), expires = t + 20 * minute
    const row = await one(issue, t, id, owner, expires, await digest(key), scans, t - minute, t - 1440 * minute)
    check(row, 'No assignment available. Check your current work or try later.', 409)
    return data({ id, key, expires, ...pageInfo(row.scan) }, 201)
  }
  if (action === 'withdraw') {
    check(typeof b.id === 'string' && /^[a-f0-9]{32}$/.test(b.id), 'Invalid assignment.')
    await change(b, null, owner, helpers)
    return data({ ok: true })
  }
  // Keep filed work reachable for withdrawal even after many expired leases.
  const rows = await all(
    `WITH recent AS (
       SELECT rowid FROM transcription_runs WHERE owner=?1 AND reading IS NULL
       ORDER BY started DESC,rowid DESC LIMIT 50
     ), filed AS (
       SELECT rowid FROM transcription_runs WHERE owner=?1 AND reading IS NOT NULL
       ORDER BY started DESC,rowid DESC LIMIT 250
     )
     SELECT id,scan,expires,proof IS NULL withdrawn,json_array_length(reading,'$.rows') n,summary
     FROM transcription_runs WHERE rowid IN (SELECT rowid FROM recent UNION ALL SELECT rowid FROM filed)
     ORDER BY started DESC,rowid DESC`, owner)
  return data({ items: rows.map(r => {
    const { year, page, source } = pageInfo(r.scan)
    const { state, matching = 0, different = 0, missing = 0 } = JSON.parse(r.summary) || {}
    const status = r.withdrawn ? 'withdrawn' : state === 'reading' ? 'waiting' :
      state || (r.expires > t ? 'active' : 'expired')
    return { id: r.id, year, page, source, status, expires: r.expires, count: r.n ?? 0, matching, different, missing }
  }) })
}
