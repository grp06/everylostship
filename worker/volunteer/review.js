import notes from '../../research/volunteer/notes.json' with { type: 'json' }
import { tasks, isAnswer, catalogDates, checks } from './tasks.js'

const byId = new Map(tasks.map((task) => [task.id, task]))
const methods = {
  progress: 'GET',
  results: 'GET',
  next: 'POST',
  read: 'POST',
  history: 'POST',
  withdraw: 'POST',
}
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}
const send = (body) => Response.json(body, { headers })
const fail = (status, error) => Response.json({ error }, { status, headers })

// Bound streamed bodies too. An absent Content-Length is normal on HTTP/2.
async function json(request) {
  const stream = request.body?.getReader()
  if (!stream) return null
  const bytes = new Uint8Array(4096)
  let size = 0
  for (;;) {
    const { done, value } = await stream.read()
    if (done) break
    if (size + value.length > bytes.length) {
      await stream.cancel()
      return null
    }
    bytes.set(value, size)
    size += value.length
  }
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {}
  return null
}

async function readerHash(token) {
  const bytes = new TextEncoder().encode('volunteer/v1/' + token)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('')
}

// Only different browser keys can count. They may still belong to one person,
// and even perfect agreement is a transcription of just one source.
// Restrict single-task checks inside the aggregation so SQLite can seek
// directly to that task. Never cache an agreement across a withdrawal.
const review = (single = false, publish = false) => `WITH counts AS (
  SELECT task,answer,count(*) AS votes FROM volunteer_readings
  WHERE answer IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM volunteer_archive a WHERE a.task=volunteer_readings.task AND a.reader=volunteer_readings.reader
  ) ${single ? 'AND task=?' : ''} GROUP BY task,answer
), tally AS (
  SELECT task,sum(votes) AS readings,
         sum(CASE WHEN answer<>'unclear' THEN votes ELSE 0 END) AS clear,
         max(CASE WHEN answer<>'unclear' THEN votes ELSE 0 END) AS matching
  FROM counts GROUP BY task
), classified AS (
SELECT task, readings, matching,
  CASE
    WHEN matching>=2 AND matching=clear THEN 'agreed'
    WHEN matching>=3 AND matching*3>=clear*2 THEN 'agreed'
    WHEN clear>=5 OR readings-clear>=3 THEN 'flagged'
    WHEN clear>matching THEN 'disputed'
    ELSE 'pending'
  END AS status
FROM tally
)
${
  publish
    ? `SELECT c.task,c.readings,c.status,v.answer FROM classified c
     LEFT JOIN counts v ON c.status='agreed' AND v.task=c.task
       AND v.votes=c.matching AND v.answer<>'unclear'
     WHERE c.status IN ('agreed','flagged') ORDER BY c.task`
    : 'SELECT task,readings,status FROM classified'
}`

const closed = (status) => status === 'agreed' || status === 'flagged'
const daily = (now) => tasks[Math.floor(now / 86400000) % tasks.length].id

async function progress(q, now) {
  const counts = {
    total: tasks.length,
    open: tasks.length,
    pending: 0,
    disputed: 0,
    agreed: 0,
    flagged: 0,
    readings: 0,
    daily: daily(now),
    day: new Date(now).toISOString().slice(0, 10),
  }
  for (const row of (await q(review()).all()).results) {
    if (!byId.has(row.task)) continue
    counts.open--
    counts[row.status]++
    counts.readings += row.readings
  }
  return send(counts)
}

// Derive the public list and each winning answer in one statement. Reopening a
// task takes it out of subsequent responses, including links to earlier pages.
async function results(q, params) {
  const filter = params.get('status')
  const raw = params.get('offset') ?? '0'
  for (const key of params.keys()) {
    if (!['status', 'offset'].includes(key) || params.getAll(key).length !== 1)
      return fail(400, 'Invalid results filter.')
  }
  if (![null, 'agreed', 'flagged', 'differences'].includes(filter) || !/^(0|[1-9]\d{0,8})$/.test(raw))
    return fail(400, 'Invalid results filter.')
  const offset = Number(raw)
  const page = { items: [], total: 0, agreed: 0, flagged: 0, next: null }
  for (const { task, status, answer, readings } of (await q(review(false, true)).all()).results) {
    const item = byId.get(task)
    if (!item) continue
    // Suppress stale values after a change in the task's validation rules.
    if (status === 'agreed' && (!isAnswer(item, answer) || answer === 'unclear')) continue
    page[status]++
    // Only compare an agreed, exact day with a full catalog date.
    const catalogDate = status === 'agreed' ? catalogDates.get(task) : undefined
    const differs =
      catalogDate?.length === 10 && /^\d{2}-\d{2}$/.test(answer) && catalogDate.slice(5) !== answer
    if (filter === 'differences' ? !differs : filter && filter !== status) continue
    const n = page.total++
    if (n < offset || n >= offset + 20) continue
    const { vessel, year, kind, source } = item
    page.items.push({
      task,
      vessel,
      year,
      kind,
      source,
      status,
      answer: status === 'agreed' ? answer : null,
      ...(differs && { catalogDate }),
      readings,
    })
  }
  if (offset + 20 < page.total) page.next = offset + 20
  return send(page)
}

function context(item) {
  if (item.source === 'returns')
    return {
      catalogDate: catalogDates.get(item.id),
      ...(Object.hasOwn(notes, item.slug) && { followUp: notes[item.slug] }),
    }
  if (item.source === 'register' && catalogDates.has('day-' + item.slug))
    return { related: 'day-' + item.slug }
  return {}
}

async function next(db, q, reader, body, now, indexed) {
  const { mode = 'any', skip = [], task } = body
  if (
    !['any', 'scan', 'record', 'local', 'review', 'check', 'daily'].includes(mode) ||
    !Array.isArray(skip) ||
    skip.length > 32 ||
    skip.some((id) => !byId.has(id))
  )
    return fail(400, 'Invalid reading queue.')
  if (task !== undefined && !byId.has(task)) return fail(404, 'Unknown task.')
  const requested = task ?? (mode === 'daily' ? daily(now) : null)
  if (requested !== null) {
    const [state, own] = await db.batch([
      q(review(true, true), requested),
      q('SELECT answer FROM volunteer_readings WHERE task=? AND reader=?', requested, reader),
    ])
    const item = byId.get(requested)
    const result = state.results[0]
    const agreed = result?.status === 'agreed' && isAnswer(item, result.answer) && result.answer
    const personal = own.results[0]?.answer
    return send({
      task: item,
      closed: closed(result?.status),
      seen: own.results.length > 0,
      ...(personal && { personal }),
      ...(agreed && { agreed }),
      ...((personal || agreed) && context(item)),
      ...((personal || agreed) && indexed && { research: '/wrecks/' + item.slug + '#research' }),
    })
  }
  const [states, own] = await db.batch([
    q(review()),
    q('SELECT task FROM volunteer_readings WHERE reader=?', reader),
  ])
  const status = new Map(states.results.map((row) => [row.task, row.status]))
  const omit = new Set([...skip, ...own.results.map((row) => row.task)])
  // Start with a local facsimile so a new visitor needn't wait on an
  // external archive. Move to another register once the first is closed.
  if (!omit.size && (mode === 'any' || mode === 'local')) {
    const first = tasks.find((t) => t.source === 'register' && !closed(status.get(t.id)))
    if (first) return send({ task: first, closed: false, seen: false })
    // After the short register set closes, keep the first visit local.
    const account = tasks.find((t) => t.source === 'ireland' && !closed(status.get(t.id)))
    if (account) return send({ task: account, closed: false, seen: false })
  }
  let pick = null
  let rank = 0
  // Rotate the starting point to spread the load over the collection.
  const start = skip.length
    ? tasks.indexOf(byId.get(skip.at(-1))) + 1
    : parseInt(reader.slice(0, 8), 16) % tasks.length
  for (let i = 0; i < tasks.length; i++) {
    const item = tasks[(start + i) % tasks.length]
    const state = status.get(item.id)
    if (omit.has(item.id) || closed(state)) continue
    if (mode === 'scan' && item.source !== 'returns' && item.source !== 'register') continue
    if (mode === 'record' && item.source !== 'ireland') continue
    if (mode === 'local' && item.source === 'returns') continue
    if (mode === 'review' && !state) continue
    if (mode === 'check' && !checks.has(item.id)) continue
    const priority = state === 'disputed' ? 3 : state === 'pending' ? 2 : 1
    if (priority > rank) {
      pick = item
      rank = priority
    }
  }
  return send({ task: pick, closed: false, seen: false })
}

const privateRows = `SELECT r.task,r.answer,r.created,r.withdrawn,a.revision IS NOT NULL archived
  FROM volunteer_readings r LEFT JOIN volunteer_archive a USING(task,reader)`
const receipt = (row, state) => ({
  ...row,
  archived: Boolean(row.archived),
  status: row.archived ? 'archived' : (state?.status ?? 'open'),
  readings: row.archived ? 0 : (state?.readings ?? 0),
})
async function history(db, q, reader, { offset = 0 }) {
  if (!Number.isSafeInteger(offset) || offset < 0) return fail(400, 'Invalid history offset.')
  const [page, count, states] = await db.batch([
    q(`${privateRows} WHERE r.reader=? ORDER BY r.created DESC,r.task LIMIT 20 OFFSET ?`, reader, offset),
    q('SELECT count(*) AS total FROM volunteer_readings WHERE reader=?', reader),
    q(review()),
  ])
  const total = count.results[0].total
  const status = new Map(states.results.map((row) => [row.task, row]))
  const items = page.results.map((row) => {
    const { vessel, year, kind } = byId.get(row.task) ?? { vessel: 'Retired task', year: null, kind: null }
    return { ...receipt(row, status.get(row.task)), vessel, year, kind }
  })
  const end = offset + items.length
  return send({ items, total, next: end < total ? end : null })
}

async function record(db, q, reader, { task, answer }, now, withdraw, indexed) {
  if (typeof task !== 'string' || !task || (!withdraw && !byId.has(task))) return fail(404, 'Unknown task.')
  if (!withdraw && (typeof answer !== 'string' || !isAnswer(byId.get(task), answer)))
    return fail(400, 'Choose a valid reading or mark it unclear.')
  // D1 batches are atomic. Test closure inside the write itself, then return
  // the original receipt even if another tab saved this answer first.
  const write = withdraw
    ? q(
        `UPDATE volunteer_readings SET answer=NULL, withdrawn=?
         WHERE task=? AND reader=? AND withdrawn IS NULL`,
        now,
        task,
        reader,
      )
    : q(
        `INSERT INTO volunteer_readings(task,reader,answer,created)
         SELECT ?,?,?,? WHERE NOT EXISTS (
           SELECT 1 FROM (${review(true)}) WHERE status IN ('agreed','flagged')
         ) ON CONFLICT(task,reader) DO NOTHING`,
        task,
        reader,
        answer,
        now,
        task,
      )
  const [, own, state] = await db.batch([
    write,
    q(`${privateRows} WHERE r.task=? AND r.reader=?`, task, reader),
    q(review(true), task),
  ])
  const row = own.results[0]
  if (!row) return withdraw ? fail(404, 'Reading not found.') : fail(409, 'This task is closed.')
  if (!withdraw && row.answer !== answer)
    return fail(409, 'This browser already read this task. See your history.')
  const saved = receipt(row, state.results[0])
  if (withdraw) return send(saved)
  const item = byId.get(task)
  return send({ ...saved, ...context(item), ...(indexed && { research: '/wrecks/' + item.slug + '#research' }) })
}

const fields = {
  next: ['mode', 'skip', 'task'],
  history: ['offset'],
  read: ['task', 'answer'],
  withdraw: ['task'],
}
export async function volunteer(request, env, url = new URL(request.url)) {
  const route = url.pathname.match(/^\/api\/volunteer\/([a-z]+)$/)?.[1]
  if (!Object.hasOwn(methods, route)) return fail(404, 'Unknown volunteer route.')
  if (request.method !== methods[route]) return fail(405, 'Unsupported method.')
  if (route !== 'results' && url.search) return fail(400, 'Unexpected query parameters.')
  const h = request.headers
  const q = (sql, ...args) => env.DB.prepare(sql).bind(...args)
  const now = Date.now()
  try {
    // GETs use the site's shared read limiter in worker/index.js.
    if (route === 'progress') return await progress(q, now)
    if (route === 'results') return await results(q, url.searchParams)
    if (
      h.get('origin') !== url.origin ||
      (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin')
    )
      return fail(403, 'Use the volunteer page on this site.')
    const token = h.get('authorization')?.match(/^Bearer ([0-9a-f]{64})$/)?.[1]
    if (!token) return fail(401, 'Missing or invalid browser key.')
    if (
      !/^application\/json(?:;\s*charset=utf-8)?$/i.test(h.get('content-type') || '') ||
      h.has('content-encoding')
    )
      return fail(415, 'Send application/json.')
    if (Number(h.get('content-length')) > 4096) return fail(413, 'Request too large.')
    const key = 'volunteer:' + (h.get('cf-connecting-ip') || 'shared')
    if (env.LIMIT && !(await env.LIMIT.limit({ key })).success)
      return fail(429, 'Too many requests. Try again in a minute.')
    const body = await json(request)
    if (!body || Object.keys(body).some((k) => !fields[route].includes(k)))
      return fail(400, 'Invalid request.')
    const reader = await readerHash(token)
    if (route === 'next') return await next(env.DB, q, reader, body, now, !!env.DOCUMENT_INDEX)
    if (route === 'history') return await history(env.DB, q, reader, body)
    return await record(env.DB, q, reader, body, now, route === 'withdraw', !!env.DOCUMENT_INDEX)
  } catch {
    return fail(503, 'Volunteer readings are temporarily unavailable. Please try again.')
  }
}

// Each insert, withdrawal and reopening advances this task's revision.
// A withdrawn record cannot be reinstated, even between two inspections.
const revisionSQL = `(SELECT count(*)+count(withdrawn) FROM volunteer_readings WHERE task=?)
  + (SELECT count(*) FROM volunteer_reopens WHERE task=?)`

// Called only by the authenticated operator gate. No reader identity, vote,
// or private receipt is available here. Leaving the task alone keeps it held.
export async function inspect(request, env, actor) {
  const url = new URL(request.url)
  const h = request.headers
  const q = (sql, ...values) => env.DB.prepare(sql).bind(...values)
  if (url.pathname !== '/api/ops/volunteer') return fail(404, 'Unknown route.')
  if (
    typeof actor !== 'string' ||
    !/^[a-f0-9]{32}$/.test(actor) ||
    (h.has('origin') && h.get('origin') !== url.origin) ||
    (h.has('sec-fetch-site') && h.get('sec-fetch-site') !== 'same-origin')
  )
    return fail(403, 'Operator access required.')
  if (request.method === 'GET') {
    const task = url.searchParams.get('task')
    if (url.searchParams.size !== 1 || !byId.has(task)) return fail(400, 'Choose one task.')
    const row = await q(
      `SELECT coalesce((SELECT status FROM (${review(true)})),'open') AS status, ${revisionSQL} AS revision`,
      task,
      task,
      task,
    ).first()
    return send({ task, ...row })
  }
  if (request.method !== 'POST') return fail(405, 'Unsupported method.')
  if (h.get('origin') !== url.origin) return fail(403, 'Use the operator page on this site.')
  if (h.get('content-type') !== 'application/json' || h.has('content-encoding'))
    return fail(415, 'Send application/json.')
  if (Number(h.get('content-length')) > 4096) return fail(413, 'Request too large.')
  const body = await json(request)
  const { task, decision, revision } = body ?? {}
  if (
    url.search ||
    !byId.has(task) ||
    decision !== 'reopen' ||
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    Object.keys(body).length !== 3
  )
    return fail(400, 'Check the task, decision and revision.')
  const result = await q(
    `INSERT INTO volunteer_reopens(task,revision,actor,at)
     SELECT ?,?,?,? WHERE ${revisionSQL}=? AND EXISTS (
       SELECT 1 FROM (${review(true)}) WHERE status='flagged'
     )`,
    task,
    revision,
    actor,
    Date.now(),
    task,
    task,
    revision,
    task,
  ).run()
  if (!result.meta.changes) return fail(409, 'Refresh this task before reviewing it.')
  return send({ task, status: 'open', revision: revision + 1 })
}
