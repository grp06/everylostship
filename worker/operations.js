import { dailyLimit } from './open-sources.js'
const hour = 3600000
const fail = (status = 400) => Response.json({ error: 'Action unavailable.' }, { status })
const changes = {
  note: 'DELETE FROM coast_publications WHERE note=?',
  item: 'UPDATE research_items SET shared=0 WHERE id=?',
  reading: 'UPDATE identity_readings SET shared=0 WHERE id=?',
  evidence: 'UPDATE evidence SET withdrawn=1 WHERE id=?',
}
export async function operations(req, env, actor) {
  const q = (s, ...a) => env.DB.prepare(s).bind(...a)
  const rows = async (...a) => (await q(...a).all()).results
  const one = (...a) => q(...a).first()
  const now = Date.now()
  if (req.method === 'GET') {
    const since = Date.parse(new Date(now).toISOString().slice(0, 10)) - 6 * 24 * hour
    const search = new URL(req.url).searchParams.get('find')?.trim() || ''
    if (search.length > 80) return fail()
    const match = search.toLowerCase()
    const [limits, events, results, traffic, content, runs, people, holds, audit, trend] = await Promise.all([
      one('SELECT paused,daily FROM ops_limits WHERE id=1'),
      rows(
        "SELECT event,sum(total) total FROM welcome_totals WHERE day>=date('now','-6 days') GROUP BY event",
      ),
      one(
        `SELECT (SELECT count(*) FROM runs WHERE started>=?) starts,
 (SELECT count(DISTINCT person) FROM runs WHERE started>=?) researchers,
 (SELECT count(DISTINCT run) FROM (SELECT run FROM coast_tasks WHERE finished>=? UNION SELECT run FROM work WHERE finished>=?)) finished,
 (SELECT count(*) FROM coast_notes WHERE created>=? AND state IN ('matched','proposed','comparison')) + (SELECT count(*) FROM research_items WHERE created>=?) +
 (SELECT count(*) FROM identity_readings WHERE created>=?) + (SELECT count(*) FROM work WHERE finished>=? AND verdict IN ('supports','challenges')) saves,
 (SELECT count(*) FROM ops_public WHERE created>=? AND NOT EXISTS (SELECT 1 FROM coast_notes WHERE id=ops_public.id AND kind='attempt')) published,
 (SELECT count(*) FROM shared_investigations) shared,
 (SELECT count(*) FROM (SELECT question FROM (SELECT question,person FROM coast_visible WHERE kind!='attempt' UNION SELECT question,person FROM research_public UNION SELECT t.question,i.person FROM visible_readings v JOIN identity_readings i ON i.id=v.id JOIN coast_tasks t ON t.id=i.task) GROUP BY question HAVING count(DISTINCT person)>1)) collaborations,
 (SELECT count(*) FROM source_checks WHERE day=?) checks`,
        ...Array(9).fill(since),
        Math.floor(now / 86400000),
      ),
      rows(
        'SELECT route,status,bucket,sum(hits) hits,sum(elapsed) elapsed,sum(cached) cached,sum(reads) reads,sum(writes) writes FROM ops_metrics WHERE hour>=? GROUP BY route,status,bucket',
        Math.floor(now / hour) - 23,
      ),
      rows(
        `SELECT c.kind,c.id,c.person,c.created,substr(c.summary,1,150) summary,substr(c.source,1,200) source,p.alias FROM ops_public c JOIN people p ON p.id=c.person WHERE ?='' OR instr(lower(c.id||' '||p.id||' '||p.alias||' '||ifnull(c.summary,'')||' '||ifnull(c.source,'')),?)>0 ORDER BY c.created DESC,c.id LIMIT 100`,
        match,
        match,
      ),
      rows(
        `SELECT r.id,r.person,p.alias,r.expires FROM runs r JOIN people p ON p.id=r.person WHERE stopped=0 AND expires>? AND instr(lower(r.id||' '||p.id||' '||p.alias),?)>0 ORDER BY started DESC LIMIT 100`,
        now,
        match,
      ),
      rows(
        `SELECT p.id,p.alias,s.person IS NOT NULL suspended FROM people p LEFT JOIN ops_suspended s ON p.id=s.person WHERE instr(lower(p.id||' '||p.alias),?)>0 ORDER BY suspended DESC,created DESC LIMIT 100`,
        match,
      ),
      rows(
        'SELECT kind,target FROM ops_holds WHERE instr(lower(target),?)>0 ORDER BY rowid DESC LIMIT 100',
        match,
      ),
      rows('SELECT at,actor,action,kind,target,reason FROM ops_audit ORDER BY seq DESC LIMIT 30'),
      rows(
        "SELECT day,total FROM welcome_totals WHERE event='landing' AND day>=date('now','-6 days') ORDER BY day",
      ),
    ])
    return Response.json({
      now,
      actor,
      release: env.RELEASE,
      limits,
      ceiling: dailyLimit(env),
      events: Object.fromEntries(events.map((r) => [r.event, r.total])),
      results,
      traffic,
      content,
      runs,
      people,
      holds,
      audit,
      trend,
    })
  }
  if (
    req.method !== 'POST' ||
    req.headers.get('origin') !== new URL(req.url).origin ||
    req.headers.get('content-type') !== 'application/json'
  )
    return fail(403)
  if (
    !/^[1-9]\d{0,3}$/.test(req.headers.get('content-length') || '') ||
    +req.headers.get('content-length') > 512
  )
    return fail(413)
  const { action, target, kind, reason } = (await req.json().catch(() => null)) || {}
  if (
    !['privacy', 'spam', 'safety', 'budget', 'recovery', 'test'].includes(reason) ||
    typeof target !== 'string' ||
    typeof kind !== 'string'
  )
    return fail()
  const batch = []
  if (
    action === 'limit' &&
    kind === 'daily' &&
    /^(0|[1-9]\d{0,4})$/.test(target) &&
    Number(target) <= dailyLimit(env)
  ) {
    batch.push(q('UPDATE ops_limits SET daily=?', Number(target)))
  } else if (action === 'pause' && kind === 'research' && ['0', '1'].includes(target)) {
    batch.push(q('UPDATE ops_limits SET paused=?', Number(target)))
  } else {
    if (!/^[a-zA-Z0-9:_-]{1,96}$/.test(target)) return fail()
    if (action === 'hold' && Object.hasOwn(changes, kind)) {
      if (!(await one('SELECT 1 FROM ops_public WHERE kind=? AND id=?', kind, target))) return fail(404)
      batch.push(q('INSERT INTO ops_holds VALUES(?,?)', kind, target), q(changes[kind], target))
    } else if (action === 'release' && Object.hasOwn(changes, kind)) {
      if (!(await one('SELECT 1 FROM ops_holds WHERE kind=? AND target=?', kind, target))) return fail(404)
      batch.push(q('DELETE FROM ops_holds WHERE kind=? AND target=?', kind, target))
    } else if (action === 'revoke' && kind === 'run') {
      if (!(await one('SELECT 1 FROM runs WHERE id=? AND stopped=0 AND expires>?', target, now)))
        return fail(404)
      batch.push(q('UPDATE runs SET stopped=1 WHERE id=?', target))
    } else if (action === 'suspend' && kind === 'person' && target !== actor) {
      if (!(await one('SELECT 1 FROM people WHERE id=?', target))) return fail(404)
      batch.push(
        q('INSERT INTO ops_suspended VALUES(?)', target),
        q('UPDATE runs SET stopped=1 WHERE person=?', target),
        q('DELETE FROM web_sessions WHERE person=?', target),
      )
    } else if (action === 'restore' && kind === 'person') {
      if (!(await one('SELECT 1 FROM ops_suspended WHERE person=?', target))) return fail(404)
      batch.push(q('DELETE FROM ops_suspended WHERE person=?', target))
    } else return fail()
  }
  batch.push(
    q(
      'INSERT INTO ops_audit(at,actor,action,kind,target,reason) VALUES(?,?,?,?,?,?)',
      now,
      actor,
      action,
      kind,
      target,
      reason,
    ),
  )
  try {
    await env.DB.batch(batch)
  } catch {
    return fail(409)
  }
  return Response.json({ ok: true })
}

// D1 first() omits metadata. Use all() for single rows while collecting read volume.
export function metered(db, stats) {
  const tally = (r) => {
    stats.reads += r.meta?.rows_read || 0
    stats.writes += r.meta?.rows_written || 0
    stats.queries++
    return r
  }
  const wrap = (s) => ({
    statement: s,
    bind: (...args) => wrap(s.bind(...args)),
    run: async () => tally(await s.run()),
    all: async () => tally(await s.all()),
    first: async (key) => {
      const row = tally(await s.all()).results[0]
      return key ? (row?.[key] ?? null) : (row ?? null)
    },
  })
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: async (qs) => (await db.batch(qs.map((q) => q.statement))).map(tally),
  }
}
export async function record(db, path, status, ms, s) {
  const route = path.startsWith('/api/atlas')
    ? 'Atlas'
    : path.startsWith('/api/auth/')
      ? 'Sign in'
      : path.startsWith('/api/welcome/')
        ? 'Welcome'
        : path.startsWith('/api/')
          ? 'Research'
          : path.startsWith('/discover')
            ? 'Discovery'
            : 'Pages'
  const bucket = [50, 100, 200, 500, 1000, 2000, 5000].find((x) => x >= ms) ?? 99999
  return db
    .prepare(
      `INSERT INTO ops_metrics VALUES(?,?,?,?,1,?,?,?,?)
 ON CONFLICT(hour,route,status,bucket) DO UPDATE SET hits=hits+1,elapsed=elapsed+excluded.elapsed,
 cached=cached+excluded.cached,reads=reads+excluded.reads,writes=writes+excluded.writes`,
    )
    .bind(Math.floor(Date.now() / hour), route, status, bucket, ms, +s.cached, s.reads, s.writes)
    .run()
}
