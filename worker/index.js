import { proof } from './github.js'
import { cases, missions } from '../public/cases.js'

const site = 'https://everylostship.com'
const pick = (id) => missions.find((m) => m.id === id)
const uuid = () => crypto.randomUUID().replaceAll('-', '')
const digest = async (s) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
const now = () => Date.now()
const data = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    },
  })
class Invalid extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
function check(cond, message, status) {
  if (!cond) throw new Invalid(message, status)
}
const issue = 'Use a new session from everylostship.com.'
async function read(request) {
  check(
    request.headers.get('content-type')?.split(';')[0] === 'application/json',
    'Send application/json.',
    415,
  )
  check(Number(request.headers.get('content-length') || 0) <= 12000, 'Request too large.', 413)
  const reader = request.body?.getReader()
  check(reader, 'Body required.')
  let raw = '',
    size = 0
  const decoder = new TextDecoder()
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    check(size <= 12000, 'Request too large.', 413)
    raw += decoder.decode(value, { stream: true })
  }
  let parsed
  try {
    parsed = JSON.parse(raw + decoder.decode())
  } catch {
    throw new Invalid('Invalid JSON.')
  }
  check(parsed && typeof parsed === 'object' && !Array.isArray(parsed), 'Send an object.')
  return parsed
}
function store(db) {
  function q(sql, ...values) {
    return db.prepare(sql).bind(...values)
  }
  return {
    q,
    one: (...a) => q(...a).first(),
    all: async (...a) => (await q(...a).all()).results,
    run: (...a) => q(...a).run(),
  }
}
const forbidden =
  /[°º′″]|\b(?:lat(?:itude)?|lon(?:gitude)?|waypoint|bearings?|gps|coordinates?|northing|easting|UTM|password|token|secret|api[_-]?key)\b|[-+]?\d{1,3}\.\d{4,}|\b\d{1,3}[ -]\d{1,2}[. -]\d{1,4}\s*[NSEW]\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i
function clean(b, k, min, max) {
  const s = typeof b[k] === 'string' ? b[k].trim() : ''
  check(s.length >= min && s.length <= max, k + ' must contain ' + min + ' to ' + max + ' characters.')
  check(!forbidden.test(s), 'Remove sensitive information from ' + k + '.')
  return s
}
function sourceURL(raw) {
  let u
  try {
    u = new URL(raw)
  } catch {
    throw new Invalid('Supply a public HTTPS source.')
  }
  check(
    u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(u.hostname) &&
      !/(^|\.)(?:local|internal|localhost|example|invalid|test|everylostship\.com|example\.(com|org|net))$/i.test(
        u.hostname,
      ),
    'Use a public HTTPS source, without credentials.',
  )
  try {
    check(!forbidden.test(decodeURIComponent(raw)), 'Remove sensitive data from the citation.')
  } catch {
    throw new Invalid('Use a public citation without locations or credentials.')
  }
  u.hash = ''
  for (const k of [...u.searchParams.keys()])
    if (/^utm_|^ref$|^fbclid$/i.test(k)) u.searchParams.delete(k)
  u.searchParams.sort()
  u.hostname = u.hostname.replace(/^www\./, '')
  return u
}
export async function validate(b, mission) {
  check(
    ['supports', 'challenges', 'inconclusive'].includes(b.verdict),
    'Use supports, challenges or inconclusive.',
  )
  const reasoning = clean(b, 'reasoning', 50, 1200)
  if (b.verdict === 'inconclusive') return [b.verdict, null, null, null, null, null, reasoning, null]
  const url = clean(b, 'url', 12, 850),
    u = sourceURL(url)
  check(
    mission.sources.every(([, link]) => sourceURL(link).href !== u.href),
    'Find a source beyond the starting links or submit inconclusive.',
    409,
  )
  const page = clean(b, 'page', 2, 120),
    excerpt = clean(b, 'excerpt', 15, 300),
    caveat = clean(b, 'caveat', 15, 500)
  check(
    new Set([reasoning, excerpt, caveat]).size === 3,
    'Explain the reading separately from the quote and caveat.',
  )
  const parts = u.hostname.split('.')
  const host = parts
    .slice(/^(?:co|com|org|gov|ac|edu)\.[a-z]{2}$/.test(parts.slice(-2).join('.')) ? -3 : -2)
    .join('.')
  return [
    b.verdict,
    url,
    host,
    await digest(u.href.replace(/\/$/, '')),
    page,
    excerpt,
    reasoning,
    caveat,
  ]
}

async function api(req, env, path) {
  const { one, all, run, q } = store(env.DB)
  const t = now()
  const bound = req.headers.get('Origin')
  check(!bound || bound === new URL(req.url).origin, 'Origin mismatch.', 403)
  const profile = path.match(/^\/api\/researcher\/([a-z0-9-]{1,39})$/i)
  if (req.method === 'GET' && (path === '/api/board' || profile)) {
    if (env.LIMIT)
      check(
        (await env.LIMIT.limit({ key: 'read:' + (req.headers.get('CF-Connecting-IP') || 'shared') }))
          .success,
        'Try again in one minute.',
        429,
      )
    const bylines = `SELECT r.mission,r.github,r.finished,r.verdict,COALESCE(c.points,0) AS points
      FROM readings r LEFT JOIN credits c ON r.person=c.person AND r.mission=c.mission`
    if (profile)
      return data(
        await all(bylines + ' WHERE r.github=? COLLATE NOCASE ORDER BY r.finished DESC', profile[1]),
      )
    const totals = await one(
      'SELECT COUNT(*) AS reports, COUNT(DISTINCT person) AS people FROM work WHERE finished IS NOT NULL',
    )
    const active = await all(
      'SELECT mission,COUNT(*) AS n FROM work JOIN runs ON work.run=runs.id WHERE finished IS NULL AND expires>? AND stopped=0 GROUP BY mission',
      t,
    )
    const questions = await all(
      'SELECT mission,COUNT(*) AS n,MAX(finished) AS last FROM work WHERE finished IS NOT NULL GROUP BY mission ORDER BY last DESC',
    )
    const findings = await all(
      `SELECT mission,readers,sources,updated,status,CASE WHEN status!='Contested' THEN verdict END AS verdict FROM consensus ORDER BY updated DESC`,
    )
    const leaders = await all(
      'SELECT github,SUM(points) AS points,COUNT(*) AS contributions FROM credits GROUP BY github ORDER BY points DESC,github LIMIT 100',
    )
    const credit = await all(bylines + ' ORDER BY r.finished DESC LIMIT 500')
    return data({ totals, active, questions, findings, leaders, credit })
  }
  check(req.method === 'POST', 'Unknown endpoint.', 404)
  if (env.LIMIT) {
    const key = req.headers.get('CF-Connecting-IP') || 'shared'
    check((await env.LIMIT.limit({ key })).success, 'Too many requests. Wait one minute.', 429)
  }
  const b = await read(req)
  const bearer = (req.headers.get('authorization') || '').match(/^Bearer (els_[pa]_[0-9a-f]{32})$/)?.[1]
  if (path === '/api/join') {
    const id = uuid(),
      key = 'els_p_' + uuid()
    const alias =
      ['Osprey', 'Petrel', 'Tern', 'Puffin', 'Albatross', 'Gannet', 'Cormorant', 'Gull'][
        parseInt(id[0], 16) % 8
      ] +
      ' ' +
      id.slice(-6).toUpperCase()
    await run(
      'INSERT INTO people(id,secret,alias,created) VALUES(?,?,?,?)',
      id,
      await digest(key),
      alias,
      t,
    )
    return data({ key }, 201)
  }
  check(bearer, issue, 401)
  const secret = await digest(bearer)
  if (bearer.startsWith('els_a_')) {
    const r = await one('SELECT * FROM runs WHERE token=?', secret)
    check(r && r.expires > t && !r.stopped, 'Search expired or stopped.', 401)
    const current = await one('SELECT * FROM work WHERE run=? AND finished IS NULL', r.id)
    if (path === '/api/next') {
      const assigned = async (w) =>
        data({
          assignment: w.id,
          role: w.role,
          deadline: new Date(r.expires).toISOString(),
          ...pick(w.mission),
        })
      if (current) return assigned(current)
      const prior = await all('SELECT mission FROM work WHERE run=?', r.id)
      if (prior.length >= r.allowance) return data({ done: true, reason: 'Session limit reached.' })
      const counts = await all(
        `SELECT mission, COUNT(*) AS total, SUM(CASE WHEN finished IS NOT NULL AND verdict!='inconclusive' THEN 1 ELSE 0 END) AS readings,
        SUM(CASE WHEN work.person=? AND (verdict IN ('supports','challenges') OR finished IS NULL) THEN 1 ELSE 0 END) AS mine
        FROM work JOIN runs ON work.run=runs.id WHERE finished IS NOT NULL OR (stopped=0 AND expires>?) GROUP BY mission`,
        r.person,
        t,
      )
      const stats = (m) => counts.find((x) => x.mission === m.id) || { total: 0, readings: 0 }
      const pool = missions.filter(
        (m) =>
          (!r.area || m.region === r.area) &&
          (!r.ship || r.ship === m.ship) &&
          !stats(m).mine &&
          !prior.some((p) => p.mission === m.id),
      )
      if (!pool.length)
        return data({ done: true, reason: 'No other eligible questions for this selection.' })
      const rank = (m) => stats(m).total + (stats(m).readings === 1 ? -1 : 0)
      const min = Math.min(...pool.map(rank)),
        best = pool.filter((m) => rank(m) === min)
      const m = best[Math.floor(Math.random() * best.length)]
      const w = {
        id: uuid(),
        mission: m.id,
        role: ['explore', 'replicate', 'challenge'][Math.min(stats(m).readings, 2)],
      }
      await run(
        'INSERT OR IGNORE INTO work (id,run,person,mission,role,assigned) VALUES(?,?,?,?,?,?)',
        w.id,
        r.id,
        r.person,
        w.mission,
        w.role,
        t,
      )
      const task = await one('SELECT * FROM work WHERE run=? AND finished IS NULL', r.id)
      check(task, 'Request the next assignment again.', 409)
      return assigned(task)
    }
    check(path === '/api/report', 'Agent session only supports next and report.', 403)
    check(typeof b.assignment === 'string', 'Missing assignment.')
    const done = await one(
      'SELECT id,finished FROM work WHERE id=? AND run=? AND finished IS NOT NULL',
      b.assignment,
      r.id,
    )
    if (done) return data({ receipt: done.id, recorded: true, repeat: true })
    check(current && current.id === b.assignment, 'Wrong active assignment.', 409)
    const values = await validate(b, pick(current.mission))
    const result = await run(
      'UPDATE OR IGNORE work SET finished=?,verdict=?,url=?,host=?,source_hash=?,page=?,excerpt=?,reasoning=?,caveat=? WHERE id=? AND finished IS NULL AND EXISTS(SELECT 1 FROM runs WHERE id=? AND stopped=0 AND expires>?)',
      now(),
      ...values,
      current.id,
      r.id,
      now(),
    )
    check(
      result.meta.changes === 1,
      'Duplicate reading, source or expired session. Use a different original source or mark inconclusive.',
      409,
    )
    return data({
      receipt: current.id,
      recorded: true,
      notice: 'Recorded, not a confirmation. Request /api/next if time remains.',
    })
  }
  const person = await one('SELECT * FROM people WHERE secret=?', secret)
  check(person, issue, 401)
  if (path === '/api/me') {
    const runs = await all(
      'SELECT id,area,ship,started,expires,stopped FROM runs WHERE person=? ORDER BY started DESC LIMIT 20',
      person.id,
    )
    const work = await all(
      'SELECT id,mission,role,assigned,finished,verdict,url,page,excerpt,reasoning,caveat,run FROM work WHERE person=? ORDER BY assigned DESC LIMIT 100',
      person.id,
    )
    return data({
      alias: person.alias,
      github: person.github,
      challenge: 'everylostship.com/verify/' + person.id,
      runs,
      work,
    })
  }
  if (path === '/api/github') {
    check(
      typeof b.gist === 'string' && /^[a-f0-9]{20,40}$/.test(b.gist),
      'Use the ID of your verification gist.',
    )
    const owner = await proof(b.gist, 'everylostship.com/verify/' + person.id, check)
    const existing = await one('SELECT id FROM people WHERE github_id=?', owner.id)
    check(!person.github_id || person.github_id === owner.id, 'This profile is already linked.', 409)
    if (existing && existing.id !== person.id) {
      check(
        !(await one('SELECT 1 FROM runs WHERE person=?', person.id)),
        'Restore in a fresh browser before starting a search.',
        409,
      )
      await env.DB.batch([
        q('DELETE FROM people WHERE id=?', person.id),
        q('UPDATE people SET secret=?,github=? WHERE id=?', secret, owner.login, existing.id),
      ])
    } else
      await run('UPDATE people SET github=?,github_id=? WHERE id=?', owner.login, owner.id, person.id)
    return data({ github: owner.login })
  }
  if (path === '/api/start') {
    const { minutes, ship = '', area = '' } = b
    check([15, 30, 60, 120, 480].includes(minutes), 'Choose a valid time.')
    check(
      cases.some((c) => (area === '' || area === c.region) && (ship === '' || ship === c.id)),
      'Unknown ship or region.',
    )
    const id = uuid(),
      key = 'els_a_' + uuid(),
      expires = t + minutes * 60000
    const result = await run(
      'INSERT INTO runs(id,token,person,area,ship,started,expires,allowance) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM runs WHERE person=? AND expires>? AND stopped=0)<4',
      id,
      await digest(key),
      person.id,
      area,
      ship,
      t,
      expires,
      Math.min(12, Math.ceil(minutes / 15)),
      person.id,
      t,
    )
    check(result.meta.changes === 1, 'Stop a previous session in My log first.', 409)
    return data({ id, key, expires }, 201)
  }
  if (path === '/api/stop') {
    check(typeof b.id === 'string', 'Missing run.')
    await run('UPDATE runs SET stopped=1 WHERE id=? AND person=?', b.id, person.id)
    return data({ stopped: true })
  }
  throw new Invalid('Unknown endpoint.', 404)
}
export default {
  async fetch(req, env) {
    const u = new URL(req.url)
    if (u.hostname === 'www.everylostship.com')
      return Response.redirect(site + u.pathname + u.search, 308)
    try {
      if (u.pathname.startsWith('/api/')) return await api(req, env, u.pathname)
      if (!['GET', 'HEAD'].includes(req.method)) return data({ error: 'Method not allowed.' }, 405)
      const origin = new URL(env.FRONTEND)
      origin.pathname = u.pathname
      const res = await fetch(origin, {
        method: req.method,
        redirect: 'manual',
        headers: { Accept: req.headers.get('Accept') || '*/*' },
      })
      const h = new Headers(res.headers)
      h.delete('set-cookie')
      h.set(
        'Content-Security-Policy',
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      )
      h.set('Referrer-Policy', 'no-referrer')
      h.set('X-Content-Type-Options', 'nosniff')
      return new Response(res.body, { status: res.status, headers: h })
    } catch (e) {
      if (e instanceof Invalid) return data({ error: e.message }, e.status)
      return data({ error: 'Service temporarily unavailable. Try again later.' }, 503)
    }
  },
}
