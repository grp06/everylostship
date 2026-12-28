import { allowed } from './evidence.js'

const limits = { fast: [100, 50], advanced: [25, 10], extract: [100, 50] }
const day = 86400000
const monday = (t) => Math.floor((t + 3 * day) / (7 * day)) * 7 * day - 3 * day
const install = 'https://docs.parallel.ai/search/search-mcp'
const topics = [
  'grounding',
  'sinking',
  'casualty',
  'salvage',
  'shipwreck',
  'voyage',
  'registry',
  'inquiry',
  'storm',
  'survivors',
]

async function available({ env, one }, person) {
  const today = Math.floor(Date.now() / day)
  return Boolean(
    env.PARALLEL_API_KEY &&
      (await one(
        `SELECT 1 FROM sponsor_pool WHERE enabled=1 AND spent<ceiling
 AND daily>CASE WHEN day=? THEN today ELSE 0 END AND day<=? AND EXISTS
 (SELECT 1 FROM google_accounts WHERE person=? AND person NOT IN (SELECT person FROM sponsor_blocks))`,
        today,
        today,
        person,
      )),
  )
}

export async function allowance(ctx) {
  const person = ctx.person.id
  const { remaining, bonus, weeklyReset, personalSetup, provider } = await balance(ctx, person, null)
  return ctx.data({
    provider,
    available: await available(ctx, person),
    remaining,
    bonus,
    weeklyReset,
    personalSetup,
  })
}

export async function optIn({ b, env, person, one, check, q }, id, now) {
  if (b.sponsored === undefined || b.sponsored === false) return []
  check(b.sponsored === true, 'Use a boolean for sponsored.')
  check(await available({ env, one }, person.id), 'Sponsorship unavailable.', 503)

  return [q('INSERT INTO sponsor_runs SELECT id,? FROM runs WHERE id=?', now, id)]
}

async function balance(ctx, person, run) {
  const now = Date.now(),
    start = monday(now)
  const usage = !run
    ? []
    : await ctx.all(
        `SELECT kind,count(*) AS total,sum(state='delivered') AS delivered,
    sum(state='uncertain') AS uncertain,sum(units) AS units FROM sponsor_calls WHERE run=? GROUP BY kind`,
        run,
      )
  const week = await ctx.all(
    'SELECT kind,count(*) AS used FROM sponsor_calls WHERE person=? AND created>=? GROUP BY kind',
    person,
    start,
  )
  const { bonus } = await ctx.one(
    `SELECT min(4,count(*))*25 AS bonus FROM sponsor_awards
    WHERE person=? AND granted BETWEEN ? AND ? AND revoked IS NULL`,
    person,
    start,
    now,
  )
  const remaining = {}
  for (const [kind, [weekly, trip]] of Object.entries(limits)) {
    const weeklyLeft = weekly + (kind === 'fast' ? bonus : 0) - (week.find((x) => x.kind === kind)?.used || 0)
    remaining[kind] = {
      week: Math.max(0, weeklyLeft),
      expedition: trip - (usage.find((x) => x.kind === kind)?.total || 0),
    }
  }
  return {
    provider: 'Parallel',
    remaining,
    bonus,
    weeklyReset: start + 7 * day,
    usage,
    personalSetup: install,
  }
}

export async function brief(ctx) {
  if (!ctx.env.PARALLEL_API_KEY || !(await ctx.one('SELECT 1 FROM sponsor_runs WHERE run=?', ctx.r.id)))
    return {}
  const { provider, remaining, weeklyReset } = await balance(ctx, ctx.r.person, ctx.r.id)
  return {
    sponsor: {
      provider,
      remaining,
      weeklyReset,
      topics,
      search: '/api/sponsor/search',
      extract: '/api/sponsor/extract',
    },
  }
}

export async function receipt(ctx, person) {
  ctx.check(
    typeof ctx.b.run === 'string' &&
      (await ctx.one(
        'SELECT 1 FROM sponsor_runs s JOIN runs r ON r.id=s.run WHERE s.run=? AND r.person=?',
        ctx.b.run,
        person.id,
      )),
    'No sponsored expedition.',
    404,
  )
  return ctx.data(await balance(ctx, person.id, ctx.b.run))
}

// All admission predicates, including pending work, are evaluated in the write.
// The AFTER INSERT trigger spends from both shared ceilings in the same transaction.
async function reserve(ctx, id, kind, fingerprint) {
  const { r, b, one } = ctx
  const [weekly, trip] = limits[kind],
    now = Date.now(),
    start = monday(now)
  const units = kind === 'advanced' ? 5 : 1
  const result = await one(
    `INSERT OR IGNORE INTO sponsor_calls(id,person,run,task,retry,fingerprint,created,kind,units)
 SELECT ?,r.person,r.id,t.id,?,?,?,?,? FROM runs r
 JOIN sponsor_runs s ON s.run=r.id JOIN coast_tasks t ON t.run=r.id
 JOIN google_accounts g ON g.person=r.person CROSS JOIN sponsor_pool p
 WHERE r.id=? AND t.id=? AND t.finished IS NULL AND r.stopped=0 AND r.expires>?
 AND NOT EXISTS(SELECT 1 FROM sponsor_blocks WHERE person=r.person)
 AND p.enabled=1 AND p.spent+?<=p.ceiling AND p.day<=?
 AND (CASE WHEN p.day=? THEN p.today ELSE 0 END)+?<=p.daily
 AND (SELECT count(*) FROM sponsor_calls WHERE run=r.id AND kind=?)<?
 AND (SELECT count(*) FROM sponsor_calls WHERE person=r.person AND kind=? AND created>=?) <
 ? + CASE WHEN ?='fast' THEN (SELECT min(4,count(*))*25 FROM sponsor_awards
 WHERE person=r.person AND granted BETWEEN ? AND ? AND revoked IS NULL) ELSE 0 END
 AND (SELECT count(*) FROM sponsor_calls WHERE person=r.person AND created>?)<12
 AND (SELECT count(*) FROM sponsor_calls WHERE person=r.person AND state='pending' AND created>?)<2
 AND (SELECT count(*) FROM sponsor_calls WHERE created>?)<240 RETURNING id`,
    id,
    b.retry,
    fingerprint,
    now,
    kind,
    units,
    r.id,
    b.assignment,
    now,
    units,
    Math.floor(now / day),
    Math.floor(now / day),
    units,
    kind,
    trip,
    kind,
    start,
    weekly,
    kind,
    start,
    now,
    now - 60000,
    now - 60000,
    now - 60000,
  )
  return result?.id === id
}

async function replay(ctx, fingerprint) {
  const { one, b, check, data } = ctx
  const row = await one(
    `SELECT retry,fingerprint,state,created,payload FROM sponsor_calls c LEFT JOIN sponsor_cache d
 ON c.id=d.id AND d.expires>? WHERE task=? AND (retry=? OR fingerprint=?) ORDER BY (retry=?) DESC LIMIT 1`,
    Date.now(),
    b.assignment,
    b.retry,
    fingerprint,
    b.retry,
  )
  if (!row) return
  check(
    row.retry === b.retry && row.fingerprint === fingerprint,
    'Duplicate operation or conflicting retry key.',
    409,
  )
  check(
    row.payload,
    row.state === 'pending' && Date.now() - row.created < 60000
      ? 'Request in progress. Retry with the same key.'
      : 'Request already reserved. Results unavailable.',
    409,
  )
  return data({ ...JSON.parse(row.payload), replayed: true })
}

async function request(ctx, task) {
  const { b, path, one, check, clean } = ctx
  if (path === '/api/sponsor/extract') {
    check(
      Object.keys(b).every((k) => ['assignment', 'retry', 'search', 'index'].includes(k)) &&
        typeof b.search === 'string' &&
        Number.isInteger(b.index) &&
        b.index >= 0 &&
        b.index < 10,
      'Choose a returned search result.',
    )
    const hit = await one(
      `SELECT payload FROM sponsor_cache d JOIN sponsor_calls c USING(id)
    WHERE id=? AND task=? AND kind IN ('fast','advanced') AND expires>?`,
      b.search,
      b.assignment,
      Date.now(),
    )
    const url = hit && JSON.parse(hit.payload).results[b.index]?.url
    check(url, 'Result unavailable for this assignment.', 409)
    return {
      kind: 'extract',
      body: {
        urls: [url],
        mode: 'fast',
        objective: task.prompt,
        max_chars_total: 5000,
        advanced_settings: { full_content: false },
      },
    }
  }
  check(
    Object.keys(b).every((k) =>
      ['assignment', 'retry', 'topic', 'year', 'terms', 'mode', 'anchor'].includes(k),
    ) &&
      topics.includes(b.topic) &&
      ['fast', 'advanced'].includes(b.mode ?? 'fast'),
    'Choose a maritime topic and search mode.',
  )
  const anchors = task.anchors ? JSON.parse(task.anchors).map((x) => x.name) : [task.name]
  const anchor = b.anchor ?? anchors[0] ?? 'open ocean'
  check(
    anchors.length ? anchors.includes(anchor) : b.anchor === undefined,
    'Choose a place from this assignment.',
  )
  const year = b.year
  check(
    year === undefined || (Number.isInteger(year) && year >= task.first_year && year <= task.last_year),
    'Year outside assignment.',
  )
  const terms = b.terms === undefined ? '' : clean(b, 'terms', 2, 52)
  check(
    !terms || (/^[\p{L}\p{M} '’-]+$/u.test(terms) && terms.split(/\s+/).length <= 6),
    'Use a short vessel or archive name.',
  )
  const query = [anchor, year, task.focus_craft, b.topic, terms]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  const kind = b.mode ?? 'fast'
  return {
    kind,
    body: {
      mode: kind,
      objective: 'Find historical maritime evidence. ' + task.prompt,
      search_queries: [query],
      max_chars_total: 6000,
      advanced_settings: { max_results: 10 },
    },
  }
}

async function parallel(ctx, id, kind, body) {
  const extract = kind === 'extract'
  const res = await fetch('https://api.parallel.ai/v1/' + (extract ? 'extract' : 'search'), {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(25000),
    headers: { 'content-type': 'application/json', 'x-api-key': ctx.env.PARALLEL_API_KEY },
    body: JSON.stringify(body),
  })
  if (res.status !== 200 || !res.body) throw Error()
  const reader = res.body.getReader(),
    decoder = new TextDecoder()
  let raw = '',
    n = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if ((n += value.byteLength) > 256000) {
      await reader.cancel()
      throw Error()
    }
    raw += decoder.decode(value, { stream: true })
  }
  const result = JSON.parse(raw + decoder.decode())
  if (!Array.isArray(result.results)) throw Error()
  const results = []
  for (const x of result.results.slice(0, extract ? 1 : 10)) {
    if (typeof x?.url !== 'string' || x.url.length > 850 || (extract && x.url !== body.urls[0])) continue
    try {
      ctx.sourceURL(x.url)
      if (x.final_url) ctx.sourceURL(x.final_url)
    } catch {
      continue
    }
    const excerpts = Array.isArray(x.excerpts)
      ? x.excerpts
          .filter((y) => typeof y === 'string')
          .slice(0, 6)
          .join('\n')
          .slice(0, extract ? 5000 : 1200)
      : ''
    results.push({
      url: x.url,
      title: typeof x.title === 'string' ? x.title.slice(0, 180) : '',
      excerpts,
      archiveSupported: !!allowed(x.url),
    })
  }
  if (extract && !results.length) throw Error()
  return { id, kind, provider: 'Parallel', results }
}

export async function sponsored(ctx) {
  const { b, env, check, one, r, digest, uuid, data, q } = ctx
  check(env.PARALLEL_API_KEY, 'Sponsored research unavailable.', 503)
  check(
    typeof b.assignment === 'string' && typeof b.retry === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(b.retry),
    'Supply an assignment and retry key.',
  )
  const task = await one(
    `SELECT a.*,p.name,d.anchors FROM coast_tasks t JOIN coast_questions a ON a.id=t.question
 JOIN coast_places p ON p.id=a.place JOIN sponsor_runs s ON s.run=t.run LEFT JOIN discovery_context d ON d.run=t.run
 WHERE t.id=? AND t.run=? AND t.finished IS NULL AND NOT EXISTS(SELECT 1 FROM sponsor_blocks WHERE person=?)`,
    b.assignment,
    r.id,
    r.person,
  )
  check(task, 'Use an active sponsored assignment.', 403)
  const { kind, body } = await request(ctx, task)
  const operation = { ...ctx, b: { ...b, retry: await digest(b.assignment + '|' + b.retry) } }
  const fingerprint = await digest(
      JSON.stringify([
        b.assignment,
        kind === 'extract'
          ? body
          : { ...body, search_queries: body.search_queries.map((q) => q.toLowerCase()) },
      ]),
    ),
    id = uuid()
  if (!(await reserve(operation, id, kind, fingerprint))) {
    const prior = await replay(operation, fingerprint)
    if (prior) return prior
    check(false, 'Sponsorship paused, busy or exhausted. Stop sponsored requests.', 429)
  }
  let reply
  try {
    reply = await parallel(ctx, id, kind, body)
  } catch {
    await ctx.run("UPDATE sponsor_calls SET state='uncertain' WHERE id=?", id)
    check(false, 'No usable response. Budget held to prevent double spending.', 502)
  }
  await env.DB.batch([
    q("UPDATE sponsor_calls SET state='delivered' WHERE id=?", id),
    q('INSERT INTO sponsor_cache VALUES(?,?,?)', id, r.expires, JSON.stringify(reply)),
    q(
      'DELETE FROM sponsor_cache WHERE id IN (SELECT id FROM sponsor_cache WHERE expires<=? LIMIT 100)',
      Date.now(),
    ),
  ])
  return data(reply)
}
