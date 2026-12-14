import { block } from './library.js'
import regions from '../catalog/regions.json' with { type: 'json' }
import { answerHint } from './questions.js'
import { catalog } from './catalog.js'
import {
  bylines,
  catalogShip,
  entries,
  hrefFor,
  listProposals,
  manual,
  newLoss,
  proposalsFor,
  regionalSubjects,
  subject,
  tasks,
} from './contribute.js'
import { page } from './page.js'
import { proof } from './github.js'
import { cases, missions, fields, gaps, studies } from '../public/cases.js'
import { inspect, normalize, safeValue, compare } from './evidence.js'

const { answer, ...facts } = fields
const publicFields = (task) => (task.topic ? fields : facts)
const researchAreas = Array.from(new Set([...regions.map((r) => r[1]), ...cases.map((c) => c.region)])).sort()

const assignmentIndex = new Map(missions.map((m) => [m.id, m]))
const pick = (id) => assignmentIndex.get(id)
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
  /[°º′″]|\bels_[ap]_[a-f\d]{32}\b|\b(?:UKHO|survey|wreck|chart|site)[ _-]*(?:id|no|number|#)?[\s.:_-]*\d{3,}\b|\b(?:bearer|access[_-]token|refresh[_-]token|signature|auth[_-]token|client[_-]secret|x-amz-signature|x-goog-signature)\b|\b(?:lat(?:itude)?|lon(?:gitude)?|chart id|survey id|wreck id|ukho id|site id|waypoint|bearings?|gps|coordinates?|northing|easting|UTM|password|token|secret|api[_-]?key)\b|[-+]?\d{1,3}\.\d{4,}|\b\d{1,3}\.\d+\s*[NSEW]\b|\b\d{1,3}\.\d+\s*[,/ ]\s*-?\d{1,3}\.\d+|\b\d{1,3}[ -]\d{1,2}[. -]\d{1,4}\s*[NSEW]\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i
// A public catalog reference whose DOI happens to resemble a position.
const isDOI = (s) => s === 'https://link.springer.com/article/10.1007/s11457-020-09268-8'
function clean(b, k, min, max) {
  const s = typeof b[k] === 'string' ? b[k].trim() : ''
  check(s.length >= min && s.length <= max, k + ' must contain ' + min + ' to ' + max + ' characters.')
  check((k === 'url' && isDOI(s)) || !forbidden.test(s), 'Remove sensitive information from ' + k + '.')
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
    check(
      (isDOI(raw) || !forbidden.test(decodeURIComponent(raw))) &&
        !Array.from(u.searchParams.keys()).some((k) =>
          /^(?:sig|signature|auth|password|key|api_key|access_token|code)$/i.test(k),
        ),
      'Remove sensitive data from the citation.',
    )
  } catch {
    throw new Invalid('Use a public citation without locations or credentials.')
  }
  return canonicalURL(u)
}
// A published source may include a DOI that resembles a decimal coordinate.
// Compare its URL without applying volunteer text filters to the catalog.
function canonicalURL(u) {
  u.hash = ''
  u.pathname = u.pathname.replace(/\/$/, '')
  for (const k of [...u.searchParams.keys()]) if (/^utm_|^ref$|^fbclid$/i.test(k)) u.searchParams.delete(k)
  u.searchParams.sort()
  u.hostname = u.hostname.replace(/^www\./, '')
  return u
}
// A Lloyd’s scan and its searchable transcription are the same publication.
function publication(u) {
  const link = canonicalURL(u)
  if (link.hostname === 'archive.org' && /^\/download\/HECCR1890\/\d{4}\.pdf$/.test(link.pathname))
    link.pathname = link.pathname.replace(/\.pdf$/, '_djvu.txt')
  return link.href
}
export async function validate(b, mission, fromForm = false) {
  check(
    ['lead', 'supports', 'challenges', 'inconclusive'].includes(b.verdict),
    'Use lead, supports, challenges or inconclusive.',
  )
  const reasoning = fromForm && !b.reasoning ? null : clean(b, 'reasoning', 50, 1200)
  if (b.verdict === 'inconclusive') return [b.verdict, null, null, null, reasoning, null]
  const url = clean(b, 'url', 12, 850),
    u = sourceURL(url)
  check(
    fromForm || mission.sources.every(([, link]) => publication(new URL(link)) !== publication(u)),
    'Find a source beyond the starting links or submit inconclusive.',
    409,
  )
  const page = clean(b, 'page', 2, 120),
    excerpt = clean(b, 'excerpt', 15, 300),
    caveat = fromForm && !b.caveat ? null : clean(b, 'caveat', 15, 500)
  check(
    new Set([reasoning, excerpt, caveat].filter(Boolean)).size === 1 + Number(!!reasoning) + Number(!!caveat),
    'Explain the reading separately from the quote and caveat.',
  )
  return [b.verdict, url, page, excerpt, reasoning, caveat]
}

async function api(req, env, path) {
  const { one, all, run, q } = store(env.DB)
  const t = now()
  const bound = req.headers.get('Origin')
  check(!bound || bound === new URL(req.url).origin, 'Origin mismatch.', 403)
  if (req.method === 'GET' && path === '/api/regions') return data({ regions: researchAreas })
  if (req.method === 'GET' && path === '/api/candidates') {
    const { name, year } = newLoss(Object.fromEntries(new URL(req.url).searchParams), check)
    return data({ candidates: await proposalsFor(env, name, year, digest) })
  }
  if (req.method === 'GET' && path === '/api/proposals') {
    const page = Number(new URL(req.url).searchParams.get('page') || 1)
    check(Number.isInteger(page) && page >= 1 && page <= 10000, 'Choose a valid page.')
    return data(await listProposals(env, page))
  }
  const profile = path.match(/^\/api\/researcher\/([a-z0-9-]{1,39})$/i)
  const dossier = path.match(/^\/api\/case\/((?:(?:w|p)(?::|%3[Aa]))?[a-z0-9-]{1,180})$/)
  if (req.method === 'GET' && (path === '/api/board' || profile || dossier)) {
    if (profile)
      return data(
        await all(bylines + ' WHERE github=? COLLATE NOCASE ORDER BY finished DESC LIMIT 200', profile[1]),
      )
    if (dossier) {
      const ship = decodeURIComponent(dossier[1])
      const c = await subject(env, ship)
      check(c, 'No such case.', 404)
      const searched = await all(
        "SELECT mission,COUNT(*) AS n FROM work w JOIN evidence e ON w.id=e.id WHERE e.ship=? AND w.finished IS NOT NULL AND w.role!='manual' GROUP BY mission",
        ship,
      )
      return data({
        ship,
        name: c.name,
        year: c.year,
        region: c.region,
        anchors: c.anchors,
        question: c.title,
        answerHint: answerHint(c.topic),
        fields: publicFields(c),
        entries: await entries(env, ship),
        searched,
      })
    }
    const totals = await one(
      'SELECT COUNT(*) AS reports, COUNT(DISTINCT person) AS people FROM work WHERE finished IS NOT NULL',
    )
    const active = await all(
      `SELECT mission,COUNT(*) AS n FROM work JOIN runs ON work.run=runs.id WHERE finished IS NULL AND expires>? AND stopped=0 AND mission NOT LIKE 'p:%' GROUP BY mission LIMIT 200`,
      t,
    )
    const questions = await all(
      `SELECT mission,COUNT(*) AS n,MAX(finished) AS last FROM work WHERE finished IS NOT NULL AND role!='manual' AND mission NOT LIKE 'p:%' GROUP BY mission ORDER BY last DESC LIMIT 360`,
    )
    const leaders = await all(
      'SELECT github,alias,SUM(points) AS points,COUNT(*) AS contributions FROM notebook GROUP BY person HAVING SUM(points)>0 ORDER BY points DESC,COALESCE(github,alias) LIMIT 100',
    )
    const credit = await all(bylines + ' ORDER BY finished DESC LIMIT 100')
    const index = await all(
      `SELECT DISTINCT ship,val FROM notebook WHERE ship NOT LIKE 'w:%' AND ship NOT LIKE 'p:%' LIMIT 500`,
    )
    return data({
      totals,
      active,
      questions,
      leaders: leaders.map(({ github, alias, ...r }) => (github ? { github, ...r } : { alias, ...r })),
      credit,
      index,
      findings: [],
    })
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
    await run('INSERT INTO people(id,secret,alias,created) VALUES(?,?,?,?)', id, await digest(key), alias, t)
    return data({ key }, 201)
  }
  check(bearer, issue, 401)
  const secret = await digest(bearer)
  if (bearer.startsWith('els_a_')) {
    const r = await one('SELECT * FROM runs WHERE token=?', secret)
    check(r && r.expires > t && !r.stopped, 'Search expired or stopped.', 401)
    const current = await one('SELECT * FROM work WHERE run=? AND finished IS NULL', r.id)

    const settings = await one('SELECT * FROM preferences WHERE run=?', r.id)
    const shipID = current ? current.mission.slice(0, current.mission.lastIndexOf(':')) : r.ship
    let catalogCase = catalogShip(shipID) ? await subject(env, shipID) : null
    if (catalogShip(shipID)) check(catalogCase, 'This record is no longer public.', 409)
    // On an unrestricted volunteer run, give one newly published catalog clue
    // to a different researcher for a blind check. Never put findings in the brief.
    if (!current && path === '/api/next' && !r.ship && settings?.mode === 'discover') {
      const queued = await one(
        `SELECT n.ship FROM notebook n JOIN submission s ON n.id=s.id
        WHERE n.ship LIKE 'w:%' AND NOT EXISTS (
          SELECT 1 FROM notebook mine WHERE mine.ship=n.ship AND mine.person=?
        ) AND (?='' OR s.region=?)
          AND NOT EXISTS(SELECT 1 FROM work WHERE run=?)
          AND (n.field='answer' OR NOT EXISTS(SELECT 1 FROM notebook x WHERE x.ship=n.ship AND x.field='answer'))
          AND NOT EXISTS(SELECT 1 FROM work w JOIN runs r ON r.id=w.run
             WHERE w.mission LIKE n.ship||':%' AND w.role='blind'
               AND w.assigned>=n.finished AND (w.finished IS NOT NULL OR (r.stopped=0 AND r.expires>?)))
        GROUP BY n.ship HAVING COUNT(*)=1 AND
          (SELECT COUNT(*) FROM notebook x WHERE x.ship=n.ship AND (n.field!='answer' OR x.field='answer'))=1
        ORDER BY n.field='answer' DESC,n.finished LIMIT 1`,
        r.person,
        r.area,
        r.area,
        r.id,
        t,
      )
      if (queued) catalogCase = await subject(env, queued.ship)
    }
    const regional = !catalogCase && !r.ship && env.CATALOG ? regionalSubjects(r.area) : []
    // Draw a small rotating selection from the immutable regional queue. A
    // resumed assignment is always looked up by its stored ID, even after a refresh.
    if (!catalogCase && !r.ship && env.PACKED && path === '/api/next') {
      const pool = await block(env, 'pool|' + (r.area || 'any'))
      if (pool?.length) {
        const offset = Math.floor(Math.random() * pool.length)
        const picks = await Promise.all(
          Array.from({ length: Math.min(4, pool.length) }, (_, i) =>
            subject(env, 'w:' + pool[(offset + i) % pool.length]),
          ),
        )
        regional.push(...picks.filter((x) => x?.anchors.length))
      }
    }
    const options = catalogCase
      ? tasks(catalogCase)
      : [
          ...regional.flatMap(tasks),
          ...missions.filter((m) => (!r.area || r.area === m.region) && (!r.ship || r.ship === m.ship)),
        ]
    const findTask = (id) => options.find((m) => m.id === id)
    if (path === '/api/next') {
      const assigned = async (w) => {
        const m = findTask(w.mission)
        check(m, 'Start a new search to use the updated cases.', 409)
        const blind = w.role === 'blind'
        const clues = blind
          ? []
          : await all(
              'SELECT id,field,val,anchor,verdict,archive,record,gap FROM notebook WHERE ship=? ORDER BY id=? DESC,finished DESC LIMIT 8',
              m.ship,
              settings?.target || '',
            )
        const tried = blind
          ? []
          : await all(
              "SELECT mission,COUNT(*) AS attempts,SUM(CASE WHEN verdict='inconclusive' THEN 1 ELSE 0 END) AS inconclusive FROM work w JOIN evidence e ON e.id=w.id WHERE e.ship=? AND w.role!='manual' GROUP BY mission",
              m.ship,
            )
        const c = catalogCase || regional.find((c) => c.id === m.ship) || cases.find((c) => c.id === m.ship)
        return data({
          assignment: w.id,
          role: w.role,
          deadline: new Date(r.expires).toISOString(),
          ...m,
          share: !!settings?.share,
          ...(blind
            ? {}
            : {
                anchors: studies[c.id] ? [...m.anchors, studies[c.id].candidate] : m.anchors,
                notebook: clues.map((e) => ({ ...e, comparison: compare(e.field, e.val, m) })),
                coverage: tried.map((a) => ({ ...a, lane: findTask(a.mission)?.lane })),
                followUp: settings?.target || null,
                otherLeads: c.claims.map(([, claim, brief]) => ({ claim, brief })),
                editorial: studies[c.id]?.summary || null,
              }),
          fields: publicFields(m),
          answerHint: answerHint(m.topic),
          gaps,
          archiveHint:
            !m.year || m.year < 1891 || m.year > 2000
              ? 'Look for contemporary reporting and compare original records.'
              : 'Search casualty returns for the named year and adjacent editions. Earlier records can appear in later supplements. Cross-check the scan. https://archive.org/download/HECCR1890/' +
                m.year +
                '_djvu.txt',
        })
      }
      if (current) return assigned(current)
      const prior = await all('SELECT mission FROM work WHERE run=?', r.id)
      if (prior.length >= r.allowance) return data({ done: true, reason: 'Session limit reached.' })
      const counts = await all(
        `SELECT mission,COUNT(*) AS total, SUM(CASE WHEN work.person=? AND (finished IS NULL OR verdict!='inconclusive') THEN 1 ELSE 0 END) AS mine
        FROM work JOIN runs ON work.run=runs.id WHERE role!='manual' AND (finished IS NOT NULL OR (stopped=0 AND expires>?)) AND mission IN (SELECT value FROM json_each(?)) GROUP BY mission`,
        r.person,
        t,
        JSON.stringify(options.map((m) => m.id)),
      )
      const stats = new Map(counts.map((x) => [x.mission, x]))
      const visited = new Set(prior.map((x) => x.mission.slice(0, x.mission.lastIndexOf(':'))))
      const linked = await all(
        `SELECT ship,COUNT(*) AS hits, SUM(CASE WHEN person=? THEN 1 ELSE 0 END) AS mine FROM notebook WHERE ship IN (SELECT value FROM json_each(?)) GROUP BY ship`,
        r.person,
        JSON.stringify([...new Set(options.map((m) => m.ship))]),
      )
      const eligible = options.filter(
        (m) =>
          (settings?.mode !== 'blind' || !visited.has(m.ship)) &&
          !stats.get(m.id)?.mine &&
          !prior.some((x) => x.mission === m.id),
      )
      if (!eligible.length) return data({ done: true, reason: 'No further assignments for this selection.' })
      const coverage = new Map()
      for (const row of counts) {
        const ship = findTask(row.mission)?.ship
        coverage.set(ship, (coverage.get(ship) || 0) + row.total)
      }
      const rank = (m) =>
        (r.area && regional.length && !m.ship.startsWith('w:') ? 1 : 0) +
        (visited.has(m.ship) && !r.ship ? 100000 : 0) +
        (stats.get(m.id)?.total || 0) * 100 +
        (coverage.get(m.ship) || 0) * 2 +
        (m.id.endsWith(':open') ? 0 : 1)
      const ranked = eligible.map((m) => ({ m, rank: rank(m) }))
      const min = Math.min(...ranked.map((x) => x.rank))
      const best = ranked.filter((x) => x.rank === min)
      const m = best[Math.floor(Math.random() * best.length)].m
      const previous = linked.find((x) => x.ship === m.ship)
      const mode = settings?.mode || 'discover'
      let role = mode
      if (mode === 'discover') {
        role = previous || studies[m.ship] ? 'extend' : 'explore'
        if (!prior.length && !previous?.mine && (previous?.hits === 1 || (catalogCase && !r.ship)))
          role = 'blind'
      }
      await run(
        'INSERT OR IGNORE INTO work (id,run,person,mission,role,assigned) VALUES(?,?,?,?,?,?)',
        uuid(),
        r.id,
        r.person,
        m.id,
        role,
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
    if (done) {
      const result = await one(
        'SELECT e.state,e.ship,n.points FROM evidence e LEFT JOIN notebook n ON n.id=e.id WHERE e.id=?',
        done.id,
      )
      return data({
        receipt: done.id,
        recorded: true,
        repeat: true,
        check: result?.state,
        ship: result?.ship,
        posted: result?.points != null,
        points: result?.points ?? 0,
        duplicate: result?.state === 'duplicate',
      })
    }
    check(current && current.id === b.assignment, 'Wrong active assignment.', 409)
    const task = findTask(current.mission)
    check(task, 'Start a new search to use the updated cases.', 409)
    return saveReading(env, b, { task, current, r, settings })
  }
  const person = await one('SELECT * FROM people WHERE secret=?', secret)
  check(person, issue, 401)

  if (path === '/api/contribute') {
    const prepare = () => manual(env, person, { ...b }, { check, clean, digest, sourceURL, data, one })
    const input = await prepare()
    if (input instanceof Response) return input
    try {
      return await saveReading(env, input.body, input)
    } catch (error) {
      // A concurrent retry might have committed the same idempotency key.
      if (!/UNIQUE constraint failed: runs/i.test(error.message)) throw error
      const replay = await prepare()
      if (replay instanceof Response) return replay
      throw error
    }
  }

  if (path === '/api/share') {
    check(typeof b.id === 'string' && typeof b.share === 'boolean', 'Specify the report and visibility.')
    const entry = await one(
      "SELECT e.id,w.run FROM evidence e JOIN work w ON e.id=w.id JOIN preferences pr ON pr.run=w.run WHERE e.id=? AND w.person=? AND e.state='text matched' AND pr.share=1",
      b.id,
      person.id,
    )
    check(entry, 'Only a matched reading can be shared.', 409)
    await run('UPDATE evidence SET withdrawn=? WHERE id=?', b.share ? 0 : 1, b.id)
    return data({ posted: !!(await one('SELECT id FROM notebook WHERE id=?', b.id)) })
  }

  if (path === '/api/me') {
    const runs = await all(
      'SELECT r.id,r.area,r.ship,r.started,r.expires,r.stopped,(SELECT name FROM submission s JOIN work w ON w.id=s.id WHERE w.run=r.id LIMIT 1) AS name FROM runs r WHERE person=? AND allowance>0 ORDER BY started DESC LIMIT 20',
      person.id,
    )
    const work = await all(
      'SELECT s.kind,s.name,e.ship,s.linked AS related,w.id,w.mission,w.role,w.assigned,w.finished,w.verdict,w.url,w.page,w.excerpt,w.reasoning,w.caveat,w.run,e.val,e.field,e.state,e.withdrawn,pr.share,n.points FROM work w LEFT JOIN submission s ON s.id=w.id LEFT JOIN evidence e ON e.id=w.id LEFT JOIN preferences pr ON pr.run=w.run LEFT JOIN notebook n ON n.id=w.id WHERE w.person=? ORDER BY assigned DESC',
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
    } else await run('UPDATE people SET github=?,github_id=? WHERE id=?', owner.login, owner.id, person.id)
    return data({ github: owner.login })
  }
  if (path === '/api/start') {
    const { minutes, ship = '', area = '', mode = 'discover', target = null, share = false } = b
    check(
      ['discover', 'blind', 'extend', 'challenge'].includes(mode) &&
        typeof share === 'boolean' &&
        typeof ship === 'string' &&
        typeof area === 'string',
      'Invalid search settings.',
    )
    if (target !== null)
      check(
        typeof ship === 'string' &&
          (mode === 'challenge' || mode === 'extend') &&
          typeof target === 'string' &&
          !!(await one('SELECT 1 FROM notebook WHERE id=? AND ship=?', target, ship)),
        'That lead is no longer visible.',
        409,
      )
    check([15, 30, 60, 120, 480].includes(minutes), 'Choose a valid time.')
    check(
      (catalogShip(ship) && area === '' && (await subject(env, ship))) ||
        (ship === '' &&
          env.CATALOG &&
          (regionalSubjects(area).length > 0 ||
            (env.PACKED && researchAreas.includes(area) && (await block(env, 'pool|' + area))?.length))) ||
        cases.some((c) => (area === '' || area === c.region) && (ship === '' || ship === c.id)),
      'Unknown ship or region.',
    )
    const id = uuid(),
      key = 'els_a_' + uuid(),
      expires = t + minutes * 60000
    const [result] = await env.DB.batch([
      q(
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
      ),
      q(
        'INSERT INTO preferences(run,share,mode,target) SELECT id,?,?,? FROM runs WHERE id=?',
        share ? 1 : 0,
        mode,
        target,
        id,
      ),
    ])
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
async function saveReading(env, b, { task, current, r, settings, submission }) {
  const { one, q } = store(env.DB)
  const values = submission?.notes
    ? [
        'lead',
        submission.kind === 'collection' ? b.url : null,
        null,
        null,
        clean(b, 'reasoning', 15, 1200),
        null,
      ]
    : await validate(b, task, !!submission)
  const gap = b.gap ?? 'primary'
  check(typeof gap === 'string' && Object.hasOwn(gaps, gap), 'Select a valid next question.')
  const hasFact =
    !submission?.notes && b.verdict !== 'inconclusive' && (b.field !== undefined || b.value !== undefined)
  if (hasFact) {
    check(
      safeValue(b.field, b.value),
      'Supply one short vessel fact, or omit field and value for a private note.',
    )
    if (b.field === 'answer') {
      check(task.topic, 'This assignment needs a structured fact.')
      clean(b, 'value', 3, 140)
    }
    if (b.anchor !== undefined) clean(b, 'anchor', 3, 70)
  }
  const parent = settings?.target
    ? await one('SELECT id,field,val FROM notebook WHERE ship=? AND id=?', task.ship, settings.target)
    : null
  const result = hasFact
    ? await inspect(
        b,
        current.role !== 'blind' && studies[task.ship]
          ? { ...task, anchors: [...task.anchors, studies[task.ship].candidate] }
          : task,
        parent,
      )
    : { state: b.verdict === 'inconclusive' ? 'inconclusive' : 'private note' }
  if (
    submission?.kind === 'new' &&
    result.state === 'text matched' &&
    !/\b(?:sank|sunk|foundered|lost|stranded|wrecked|capsized|scuttled|grounded|torpedoed|shipwrecked|sinking|destroyed|went down|abandoned|wreck|total loss|ran aground)\b/i.test(
      b.excerpt,
    )
  )
    result.state = 'missing evidence of loss'
  const matched = result.state === 'text matched'
  // A reading can reproduce project research, but the featured source is already known.
  const alreadyKnown =
    matched &&
    ((b.field === 'lost' && Number(b.value) === task.year) ||
      (b.field === 'built' && task.story?.includes('built in ' + b.value)))
  const starter =
    matched &&
    ((!!studies[task.ship] &&
      result.record === 'https://archive.org/download/HECCR1890/' + task.year + '_djvu.txt') ||
      task.sources.some(([, url]) => publication(new URL(url)) === publication(new URL(result.record))))
  const fingerprint = matched ? await digest(normalize(b.excerpt)) : null

  const priorHit =
    matched &&
    (await one(
      'SELECT n.id FROM notebook n JOIN evidence e ON e.id=n.id WHERE n.ship=? AND (n.record=? OR e.fingerprint=?) LIMIT 1',
      task.ship,
      result.record,
      fingerprint,
    ))
  // A repeated record stays in the owner's log but cannot create a second public byline.
  // Private and duplicate readings cannot reserve an archive for the rest of the site.
  const at = now()
  const submitted = submission
    ? [
        q(
          'INSERT INTO runs(id,token,person,area,ship,started,expires,allowance,stopped) VALUES(?,?,?,?,?,?,?,0,1)',
          r.id,
          'closed:' + r.id,
          r.person,
          '',
          task.ship,
          at,
          at,
        ),
        q(
          'INSERT INTO preferences(run,share,mode,target) VALUES(?,?,?,?)',
          r.id,
          settings.share ? 1 : 0,
          'manual',
          settings.target || null,
        ),
        q(
          'INSERT INTO work(id,run,person,mission,role,assigned,finished,verdict,url,page,excerpt,reasoning,caveat) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
          current.id,
          r.id,
          r.person,
          task.id,
          current.role,
          at,
          at,
          ...values,
        ),
      ]
    : [
        q(
          `UPDATE OR IGNORE work SET finished=?,verdict=?,url=?,page=?,excerpt=?,reasoning=?,caveat=? WHERE id=? AND finished IS NULL AND EXISTS(SELECT 1 FROM runs WHERE id=? AND stopped=0 AND expires>?)`,
          at,
          ...values,
          current.id,
          r.id,
          at,
        ),
      ]
  const saved = await env.DB.batch([
    ...submitted,
    q(
      `INSERT OR IGNORE INTO evidence(id,ship,anchor,field,val,value_key,gap,record,archive,state,fingerprint,predecessor,starter)
       SELECT id,?,?,?,?,?,?,?,?,?,?,?,? FROM work WHERE id=? AND finished=?`,
      task.ship,
      matched ? normalize(b.anchor) : null,
      hasFact ? b.field : null,
      hasFact ? b.value : null,
      hasFact ? normalize(b.value) : null,
      gap,
      result.record || null,
      result.archive || null,
      result.state,
      fingerprint,
      parent?.id || null,
      starter || alreadyKnown ? 1 : 0,
      current.id,
      at,
    ),
    q(
      'INSERT OR IGNORE INTO submission(id,kind,name,year,region,linked,payload_hash) SELECT id,?,?,?,?,?,? FROM work WHERE id=? AND finished=?',
      submission?.kind || 'agent',
      task.name,
      task.year || null,
      task.region || '',
      submission?.related || null,
      submission?.hash || null,
      current.id,
      at,
    ),
    // Do this inside the write transaction. A reading the contributor saw
    // saved privately must not become public if the original is withdrawn.
    ...(matched && settings?.share
      ? [
          q(
            "UPDATE evidence SET state='duplicate' WHERE id=? AND state='text matched' AND NOT EXISTS(SELECT 1 FROM notebook WHERE id=?)",
            current.id,
            current.id,
          ),
        ]
      : []),
  ])
  check(
    saved[0].meta.changes === 1,
    'Duplicate reading or expired search. Try another record or mark inconclusive.',
    409,
  )
  const publicRow =
    matched && settings?.share && (await one('SELECT points FROM notebook WHERE id=?', current.id))
  const posted = !!publicRow
  return data({
    receipt: current.id,
    ship: task.ship,
    recorded: true,
    check: matched && settings?.share && !posted ? 'duplicate' : result.state,
    posted,
    points: publicRow?.points || 0,
    alreadyKnown,
    starter,
    duplicate: !!priorHit || !!(matched && settings?.share && !posted),
    notice: 'A match locates text only. Ship identities remain provisional.',
  })
}
export default {
  async fetch(req, env) {
    const u = new URL(req.url)
    try {
      if (env.LIMIT && req.method === 'GET' && /^\/(api|case|finding)\//.test(u.pathname))
        check(
          (await env.LIMIT.limit({ key: 'read:' + (req.headers.get('CF-Connecting-IP') || 'shared') }))
            .success,
          'Try again in a minute.',
          429,
        )
      if (['GET', 'HEAD'].includes(req.method)) {
        const result = await catalog(req, env)
        if (result) return result
        if (/^\/finding\/[a-f0-9]{32}$/.test(u.pathname)) {
          const row = await store(env.DB).one(
            'SELECT ship FROM notebook WHERE id=?',
            u.pathname.split('/')[2],
          )
          if (catalogShip(row?.ship))
            return new Response(null, {
              status: 302,
              headers: {
                location: hrefFor(row.ship) + '#finding-' + u.pathname.split('/')[2],
                'cache-control': 'no-store',
              },
            })
        }
      }
      if (u.pathname.startsWith('/api/')) return await api(req, env, u.pathname)
      if (!['GET', 'HEAD'].includes(req.method)) return data({ error: 'Method not allowed.' }, 405)
      if (/^\/(case|finding)\//.test(u.pathname)) {
        const result = await page(
          req,
          store(env.DB),
          (id) =>
            pick(id) ||
            (id.includes(':manual:')
              ? { ...pick(id.split(':')[0] + ':open'), lane: 'Submitted by a reader' }
              : null),
        )
        if (u.pathname.startsWith('/finding/')) result.headers.set('X-Robots-Tag', 'noindex')
        return result
      }
      const origin = new URL(env.FRONTEND)
      origin.pathname = u.pathname
      const res = await fetch(origin, {
        method: req.method,
        redirect: 'manual',
        headers: { Accept: req.headers.get('Accept') || '*/*' },
      })
      const h = new Headers(res.headers)
      h.delete('set-cookie')
      if (/\.(js|css|txt)$/.test(u.pathname) || u.pathname === '/')
        h.set('Cache-Control', 'no-cache, no-transform')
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
