// Read-only public snapshot, separate from the contributions database.
// No calls to the agent, identity, scoring or publication stores.
const site = 'https://everylostship.com'
const notice =
  'Historical research only. Catalog records, OCR matches and proposed areas require independent checks. Never use for navigation.'
const idPattern = /^[a-z0-9][a-z0-9-]{0,119}$/
const catalog = '/api/documents'
const jobs = '/api/opportunities'
const topics = [
  'location',
  'date',
  'original',
  'identify',
  'namesakes',
  'interpretation',
  'coverage',
  'registration',
]
const roles = ['incident', 'departure', 'destination', 'registration', 'context', 'route', 'review', 'date']
const levels = ['guided', 'standard', 'advanced']

class Issue extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
function expect(condition, message = 'Invalid query.', status = 400) {
  if (!condition) throw new Issue(status, message)
}
function args(url, keys) {
  const q = Object.create(null)
  for (const [key, value] of url.searchParams) {
    expect(
      keys.includes(key) && !(key in q) && value.trim() && value.length <= (key === 'url' ? 1500 : 160),
      'Invalid or repeated parameter.',
    )
    q[key] = value.trim()
  }
  return q
}
function integer(value, max = 2147483647, min = 0) {
  expect(/^(0|[1-9]\d*)$/.test(value) && +value >= min && +value <= max, 'Number out of range.')
  return +value
}
function pageArgs(q) {
  return { after: integer(q.after || '0'), limit: integer(q.limit || '12', 24, 1) }
}
function next(url, rows, limit, key) {
  if (rows.length <= limit) return null
  rows.pop()
  const href = new URL(url)
  href.searchParams.set('after', rows.at(-1)[key])
  return href.pathname + href.search
}
function fold(name) {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('ß', 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^(ss|rms|mv|hms|uss|sv|fv|s s|m v) /, '')
}
export function dbReader(db) {
  const query = (sql, vars) => (vars.length ? db.prepare(sql).bind(...vars) : db.prepare(sql))
  return {
    all: async (sql, ...vars) => (await query(sql, vars).all()).results,
    one: async (sql, ...vars) => await query(sql, vars).first(),
  }
}
const marks = (keys) => keys.map(() => '?').join()
const unique = (xs) => [...new Set(xs.filter(Boolean))]
async function credits(db, ids) {
  const codes = unique(ids)
  if (!codes.length) return {}
  const rows = await db.all(
    'SELECT * FROM collection WHERE id IN (' + marks(codes) + ') ORDER BY id',
    ...codes,
  )
  return Object.fromEntries(rows.map((r) => [r.id, JSON.parse(r.metadata)]))
}
const pageUrl = (url, n, system) => (system === 'ia-leaf' ? url + '/page/n' + n : url + '#page=' + n)
const pageQuery = (n) => (n == null ? '' : '&page=' + n)
function representation(document, ed, r) {
  const url = pageUrl(document.original, r.number, r.system)
  return {
    id: r.id,
    number: r.number,
    system: r.system,
    url,
    metadata: catalog + '?pageId=' + r.id,
    library: '/library?pageId=' + r.id,
    ...(document.kind === 'annual_return'
      ? { scan: document.original.slice(0, -4) + '/page/n' + (r.number - 1) + '.jpg' }
      : {}),
    ships: catalog + '/' + document.id + '/ships?edition=' + ed + pageQuery(r.number),
  }
}
const sources = `SELECT c.subject,c.edition,c.number,c.basis,c.locator,c.variant,l.id page_id,l.system,
 d.id document,d.original,d.kind,d.title,d.collection,e.version,e.published,e.coverage,e.rights,t.ships linked_ships
 FROM citation c JOIN edition e ON e.id=c.edition JOIN document d ON d.id=e.document
 LEFT JOIN leaf l ON l.edition=c.edition AND l.number=c.number
 LEFT JOIN totals t ON t.edition=c.edition AND t.number=c.number`
function citation(r, slug) {
  const page =
    r.number == null
      ? null
      : representation({ id: r.document, original: r.original, kind: r.kind }, r.edition, {
          id: r.page_id,
          system: r.system,
          number: r.number,
        })
  if (page) {
    page.linkedShips = r.linked_ships || 0
    page.opportunities = jobs + '?document=' + r.document + '&edition=' + r.edition + pageQuery(r.number)
  }
  const doc = catalog + '/' + r.document
  const query = '?edition=' + r.edition + pageQuery(r.number)
  const jump = r.locator.startsWith('#') ? r.locator : ''
  const id = [slug, r.edition, r.page_id || 'work', r.basis, encodeURIComponent(r.locator)].join(':')
  return {
    id,
    document: r.document,
    title: r.title,
    edition: r.edition,
    collection: r.collection,
    basis: r.basis,
    locator: r.locator || undefined,
    variant: r.variant ? JSON.parse(r.variant) : undefined,
    published: r.published,
    coverage: r.coverage,
    rights: r.rights || undefined,
    url: page?.url || r.original + jump,
    revision:
      r.kind === 'shipwreck_list' && r.version !== 'unversioned'
        ? 'https://en.wikipedia.org/w/index.php?oldid=' + r.version + jump
        : undefined,
    page,
    metadata: doc + query,
    ships: doc + '/ships' + query,
  }
}
function subject(r) {
  return {
    slug: r.slug,
    kind: r.kind,
    name: r.name,
    year: r.year,
    date: r.date,
    craft: r.craft,
    cause: r.cause,
    status: r.status,
    ...(r.kind === 'catalog' ? { mapped: !!r.mapped, url: site + '/wrecks/' + r.slug } : {}),
    sources: catalog + '?ship=' + r.slug,
    opportunities: jobs + '?ship=' + r.slug,
  }
}
export async function bySubject(db, ids) {
  const vars = marks(ids)
  const records = await db.all('SELECT * FROM subject WHERE id IN (' + vars + ')', ...ids)
  const found = new Map(records.map((r) => [r.id, { ...subject(r), citations: [], readings: [] }]))
  const refs = await db.all(
    sources +
      ' WHERE c.subject IN (' +
      vars +
      ') ORDER BY c.subject,c.number IS NULL,d.id,c.number,c.basis,c.locator',
    ...ids,
  )
  for (const r of refs) {
    const s = found.get(r.subject)
    s.citations.push(citation(r, s.slug))
  }
  const links = await db.all(
    `SELECT case_id owner,s.slug FROM connection JOIN subject s ON s.id=candidate WHERE case_id IN (` +
      vars +
      ') UNION SELECT candidate,s.slug FROM connection JOIN subject s ON s.id=case_id WHERE candidate IN (' +
      vars +
      ') ORDER BY 1,2',
    ...ids,
    ...ids,
  )
  for (const { owner, slug } of links)
    (found.get(owner).possibleConnections ??= []).push({ slug, sources: catalog + '?ship=' + slug })
  const notes = await db.all(
    'SELECT * FROM interpretation WHERE subject IN (' + vars + ') ORDER BY subject,role,method,edition',
    ...ids,
  )
  for (const { subject: id, ...note } of notes) found.get(id).readings.push(note)
  return { found, codes: refs.map((r) => r.collection) }
}

async function document(db, url, id, ships) {
  const q = args(url, ['edition', 'page', 'after', 'limit', ...(ships ? ['subjects'] : [])])
  const d = await db.one('SELECT * FROM document WHERE id=?', id)
  expect(d, 'Document not found.', 404)
  const editions = await db.all('SELECT * FROM edition WHERE document=? ORDER BY id', id)
  const ed = q.edition ? editions.find((e) => e.id === q.edition) : editions[0]
  expect(ed, 'Edition not found for this document.', 404)
  const terms = [ed.id]
  const condition = q.page == null ? '' : ' AND c.number=?'
  if (q.page != null) {
    const n = integer(q.page, 1000000)
    expect(
      await db.one('SELECT 1 AS ok FROM leaf WHERE edition=? AND number=?', ed.id, n),
      'Page not indexed for this edition.',
      404,
    )
    terms.push(n)
  }
  const { after, limit } = pageArgs(q)
  if (ships) {
    expect(!q.subjects || q.subjects === 'all', 'Use subjects=all to include research topics.')
    // Seek the distinct subjects first. The same page can have multiple
    // references to one subject through different kinds of evidence.
    const rows = await db.all(
      `SELECT s.* FROM citation c INDEXED BY ` +
        (condition ? 'by_page' : 'page_subject') +
        ` CROSS JOIN subject s ON s.id=c.subject WHERE c.edition=?` +
        condition +
        ' AND c.subject>? ' +
        (q.subjects ? '' : "AND s.kind='catalog' ") +
        'GROUP BY c.subject ORDER BY c.subject LIMIT ?',
      ...terms,
      after,
      limit + 1,
    )
    const more = next(url, rows, limit, 'id')
    const refs = rows.length
      ? await db.all(
          sources +
            ' WHERE c.edition=?' +
            condition +
            ' AND c.subject IN (' +
            marks(rows) +
            ') ORDER BY c.subject,c.number,c.basis,c.locator',
          ...terms,
          ...rows.map((r) => r.id),
        )
      : []
    const origins = rows.length
      ? await db.all(
          `SELECT DISTINCT c.subject,d.collection FROM citation c
      JOIN edition e ON e.id=c.edition JOIN document d ON d.id=e.document
      WHERE c.subject IN (` +
            marks(rows) +
            ') ORDER BY c.subject,d.collection',
          ...rows.map((r) => r.id),
        )
      : []
    return {
      document: id,
      edition: ed.id,
      ships: rows.map((r) => ({
        ...subject(r),
        collections: origins.filter((x) => x.subject === r.id).map((x) => x.collection),
        citations: refs.filter((t) => t.subject === r.id).map((t) => citation(t, r.slug)),
      })),
      credits: await credits(db, [d.collection, ...origins.map((x) => x.collection)]),
      next: more,
    }
  }
  expect(!q.after || !q.page, 'Use a page or a cursor.')
  const formats = await db.all(
    'SELECT kind,url,digest FROM representation WHERE edition=? ORDER BY kind,url',
    ed.id,
  )
  const pages = await db.all(
    'SELECT * FROM leaf WHERE edition=? AND number' + (q.page ? '=?' : '>?') + ' ORDER BY number LIMIT ?',
    ed.id,
    q.page ? +q.page : q.after ? after : -1,
    limit + 1,
  )
  const more = next(url, pages, limit, 'number')
  const info = (await db.one(
    'SELECT ships,citations FROM totals WHERE edition=? AND number=?',
    ed.id,
    q.page == null ? -1 : +q.page,
  )) || { ships: 0, citations: 0 }
  return {
    document: d,
    editions,
    selected: ed.id,
    representations: formats,
    pages: pages.map((p) => representation(d, ed.id, p)),
    ...info,
    shipsUrl: catalog + '/' + id + '/ships?edition=' + ed.id + pageQuery(q.page),
    opportunities: jobs + '?document=' + id + '&edition=' + ed.id + pageQuery(q.page),
    credits: await credits(db, [d.collection]),
    next: more,
  }
}

// Resolve known aliases locally. Never fetch a supplied URL or discard an
// arbitrary publisher query string. Archive leaves start at zero, PDFs at one.
function sourceLocation(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Issue(400, 'Invalid source URL.')
  }
  expect(
    ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password,
    'Use a public source URL.',
  )
  let link = url.href.replace(/%7Bleaf%7D(?=\.jpg$)/, '{leaf}'),
    n
  const scan = link.match(
    /^https:\/\/archive\.org\/(?:download|details)\/HECCR1890\/(\d{4})\/page\/n(\d+)(?:\.jpg|\/mode\/1up)?$/,
  )
  const leaf = link.match(/^(https:\/\/archive\.org\/details\/[^/]+)\/page\/n(\d+)(?:\/mode\/1up)?$/)
  if (scan) {
    link = 'https://archive.org/download/HECCR1890/' + scan[1] + '.pdf'
    n = integer(scan[2]) + 1
  } else if (leaf) {
    link = leaf[1]
    n = integer(leaf[2])
  } else if (url.hash) {
    const match = url.hash.match(/^#page=(\d+)$/)
    if (match) {
      expect(url.pathname.endsWith('.pdf'), 'PDF page required.')
      n = integer(match[1], 1000000, 1)
    } else expect(!url.pathname.endsWith('.pdf'), 'Unknown page notation.')
    link = link.split('#')[0]
  }
  return { link, n }
}
async function resolve(db, value) {
  const { link, n } = sourceLocation(value)
  const hit = await db.one(
    `SELECT e.document,e.id edition FROM edition e JOIN representation r ON r.edition=e.id WHERE r.url=?
      UNION SELECT d.id,e.id FROM document d JOIN edition e ON e.document=d.id WHERE d.original=? ORDER BY 2 LIMIT 1`,
    link,
    link,
  )
  expect(hit, 'Source not indexed.', 404)
  const target = new URL(catalog + '/' + hit.document, site)
  target.searchParams.set('edition', hit.edition)
  if (n != null) target.searchParams.set('page', n)
  return document(db, target, hit.document, false)
}
async function documents(db, url) {
  const q = args(url, ['url', 'ship', 'pageId', 'collection', 'after', 'limit', 'q'])
  if (q.url || q.ship || q.pageId) {
    expect(Object.keys(q).length === 1)
    if (q.url) return resolve(db, q.url)
    if (q.pageId) {
      const p = await db.one(
        'SELECT e.document,l.edition,l.number FROM leaf l JOIN edition e ON l.edition=e.id WHERE l.id=?',
        q.pageId,
      )
      expect(p, 'Page not indexed.', 404)
      return document(
        db,
        new URL(catalog + '/' + p.document + '?edition=' + p.edition + pageQuery(p.number), site),
        p.document,
        false,
      )
    }
    const row = await db.one('SELECT id FROM subject WHERE slug=?', q.ship)
    expect(row, 'Subject not found.', 404)
    const { found, codes } = await bySubject(db, [row.id])
    return { subject: found.get(row.id), credits: await credits(db, codes) }
  }
  const limit = integer(q.limit || '12', 50, 1)
  const rows = await db.all(
    'SELECT * FROM document WHERE id>?' +
      (q.collection ? ' AND collection=?' : '') +
      (q.q ? ' AND instr(lower(title),lower(?))>0' : '') +
      ' ORDER BY id LIMIT ?',
    q.after || '',
    ...[q.collection, q.q].filter(Boolean),
    limit + 1,
  )
  const more = next(url, rows, limit, 'id')
  return {
    documents: rows.map((d) => ({ ...d, metadata: catalog + '/' + d.id })),
    credits: await credits(
      db,
      rows.map((r) => r.collection),
    ),
    next: more,
  }
}

function filters(q) {
  const sql = [],
    values = []
  function add(test, ...vars) {
    sql.push(test)
    values.push(...vars)
  }
  const defaults = { type: topics, difficulty: levels, priority: ['A', 'B', 'C', 'D'], role: roles }
  for (const [key, allowed] of Object.entries(defaults)) {
    if (q[key]) expect(allowed.includes(q[key]), 'Choose ' + key + ' from ' + allowed.join(', ') + '.')
  }
  for (const key of ['priority', 'type', 'difficulty', 'collection']) {
    if (q[key]) add('o.' + key + '=?', q[key])
  }
  if (q.vessel) {
    const name = fold(q.vessel)
    expect(name, 'Enter a vessel name.')
    add('o.vessel>=? AND o.vessel<?', name, name + String.fromCodePoint(0x10ffff))
  }
  if (q.from) add('o.year>=?', integer(q.from, 9999, 1))
  if (q.to) add('o.year<=?', integer(q.to, 9999, 1))
  expect(!(q.from && q.to && +q.from > +q.to), 'Invalid year range.')
  if (q.ship) {
    add(
      'o.subject=(SELECT id FROM subject WHERE slug=?) OR o.related=(SELECT id FROM subject WHERE slug=?)',
      q.ship,
      q.ship,
    )
  }
  if (q.area || q.country || q.role) {
    const terms = [],
      args = []
    if (q.area) {
      terms.push('area=? COLLATE NOCASE')
      args.push(q.area)
    }
    if (q.country) {
      expect(/^[a-zA-Z]{2}$/.test(q.country), 'Use a two-letter country code.')
      terms.push('country=?')
      args.push(q.country.toUpperCase())
    }
    // Never silently return a voyage or registration as an incident.
    if (q.role) {
      terms.push('role=?')
      args.push(q.role)
    } else terms.push("role IN ('incident','context','review')")
    add('o.subject IN (SELECT subject FROM interpretation WHERE ' + terms.join(' AND ') + ')', ...args)
  }
  if (q.shared) {
    expect(q.shared === 'true', 'Use shared=true for casualty pages linked to several catalog records.')
    add(`o.subject IN (SELECT c.subject FROM totals t CROSS JOIN citation c INDEXED BY by_page
      ON c.edition=t.edition AND c.number=t.number WHERE t.number>0 AND t.ships>1 AND c.basis='ocr_candidate')`)
  }
  if (q.page || q.edition) expect(q.document, 'Specify a document for a page or edition.')
  if (q.document) {
    const vars = [q.document]
    if (q.edition) vars.push(q.edition)
    if (q.page) vars.push(integer(q.page, 1000000))
    // For large catalog datasets seek by subject. Most other documents
    // have few citations, so gather just those subjects first.
    const dataset = q.document === 'catalog-wiki' && !q.page
    add(
      (dataset ? 'EXISTS (SELECT 1' : 'o.subject IN (SELECT c.subject') +
        ' FROM citation c INDEXED BY ' +
        (dataset ? 'citation_once' : 'by_page') +
        ' JOIN edition e ON e.id=c.edition WHERE e.document=?' +
        (dataset ? ' AND c.subject=o.subject' : '') +
        (q.edition ? ' AND c.edition=?' : '') +
        (q.page ? ' AND c.number=?' : '') +
        ')',
      ...vars,
    )
  }
  return { where: sql.map((s) => '(' + s + ')').join(' AND ') || '1', values }
}

async function draw(db, select, source, where, values, broad) {
  // IDs are dense within this snapshot. For a broad filter take the first
  // match in a small uniform sample. Keep the original draw order including
  // repetitions. Sorting these IDs would bias the result toward priority A.
  if (where === '1' || broad) {
    const { n } = await db.one('SELECT max(id) AS n FROM opportunity')
    expect(n, 'No matching opportunities.', 404)
    const pick = () => 1 + Math.floor(Math.random() * n)
    if (where === '1') return [await db.one(select + 'id=?', pick())]
    const picks = Array.from({ length: 12 }, pick)
    const hits = await db.all(select + where + ' AND o.id IN (' + marks(picks) + ')', ...values, ...picks)
    if (hits.length) {
      const match = picks.find((id) => hits.some((r) => r.id === id))
      return [hits.find((r) => r.id === match)]
    }
  }
  // Exact fallback for rare matches and empty sets, with no random sort.
  const { n } = await db.one('SELECT count(*) AS n' + source + where, ...values)
  expect(n, 'No matching opportunities.', 404)
  return db.all(select + where + ' LIMIT 1 OFFSET ?', ...values, Math.floor(Math.random() * n))
}

export async function opportunities(db, url, id) {
  const random = id === 'random'
  const keys = [
    'type',
    'difficulty',
    'collection',
    'from',
    'to',
    'priority',
    'vessel',
    'area',
    'country',
    'role',
    'ship',
    'document',
    'edition',
    'page',
    'shared',
  ]
  const q = args(url, random ? keys : id ? [] : [...keys, 'after', 'limit'])
  const { after, limit } = pageArgs(q)
  // Exact collection is often almost the entire catalog. Prefer the
  // narrow prefix range when a vessel and a collection are both given.
  const source = ' FROM opportunity o' + (q.vessel ? ' INDEXED BY by_vessel' : '') + ' WHERE '
  const select = 'SELECT o.*' + source
  let rows,
    more = null
  if (id && !random) {
    const row = await db.one(select + 'key=?', id)
    expect(row, 'Opportunity not found.', 404)
    rows = [row]
  } else {
    const { where, values } = filters(q)
    if (random) {
      const broad = q.document === 'catalog-wiki' && !q.page && !q.vessel
      rows = await draw(db, select, source, where, values, broad)
    } else {
      rows = await db.all(select + where + ' AND o.id>? ORDER BY o.id LIMIT ?', ...values, after, limit + 1)
      more = next(url, rows, limit, 'id')
    }
  }
  if (!rows.length) return { opportunities: [], credits: {}, next: null }
  const ids = unique(rows.flatMap((r) => [r.subject, r.related]))
  const { found, codes } = await bySubject(db, ids)
  const prompts = new Map((await db.all('SELECT * FROM prompt')).map((p) => [p.reason, p]))
  const result = rows.map((r) => {
    const p = prompts.get(r.reason),
      guide = prompts.get('custom-' + r.type),
      extra = JSON.parse(r.info)
    const known = found.get(r.subject)
    const candidate = known.citations.find((c) => c.basis === 'ocr_candidate')
    const check = candidate
      ? 'Compare the full name, vessel type and available dates on PDF page ' +
        candidate.page.number +
        '. Read the casualty and voyage columns separately. '
      : ''
    const { question, ...detail } = extra
    return {
      id: r.key,
      url: jobs + '/' + r.key,
      ...(known.kind === 'catalog' && known.year ? { campaign: '/campaign/' + r.key } : {}),
      type: r.type,
      priority: r.priority,
      difficulty: r.difficulty,
      collection: r.collection,
      reason: r.reason,
      known,
      compare: r.related ? found.get(r.related) : undefined,
      startHere:
        candidate?.page.url ||
        known.citations.find((c) => c.basis !== 'catalog')?.url ||
        known.citations[0]?.url,
      ...detail,
      question: question || p.question,
      interest: candidate
        ? 'The page has a possible name match. ' +
          (candidate.page.linkedShips > 1
            ? 'It also links to ' +
              (candidate.page.linkedShips - 1) +
              ' other catalog ' +
              (candidate.page.linkedShips === 2 ? 'record. ' : 'records. ')
            : '') +
          guide.interest
        : guide.interest,
      evidence:
        check +
        guide.evidence +
        (known.citations.some((c) => c.basis === 'register_candidate')
          ? ' Check the linked register for tonnage or ownership. The name may appear in an index or belong to another vessel.'
          : ''),
    }
  })
  return {
    ...(id ? { opportunity: result[0] } : { opportunities: result, next: more }),
    credits: await credits(db, [...codes, ...rows.map((r) => r.collection)]),
  }
}

export async function documentIndex(request, env) {
  const url = new URL(request.url)
  const base = [catalog, jobs].find((path) => url.pathname === path || url.pathname.startsWith(path + '/'))
  if (!base) return null
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
  }
  const send = (body, status = 200) =>
    new Response(request.method === 'HEAD' ? null : JSON.stringify(body), { status, headers })
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      headers.Allow = 'GET, HEAD'
      throw new Issue(405, 'Read only.')
    }
    expect(env?.DOCUMENT_INDEX, 'Document index unavailable.', 503)
    const db = dbReader(env.DOCUMENT_INDEX)
    const tail = url.pathname.slice(base.length).split('/').slice(1)
    const [id, sub] = tail
    expect(
      tail.length === 0 ||
        (idPattern.test(id) &&
          (tail.length === 1 || (base === catalog && tail.length === 2 && sub === 'ships'))),
      'Unknown route.',
      404,
    )
    let body
    if (base === jobs) body = await opportunities(db, url, id)
    else if (id === 'manifest' && !sub) {
      args(url, [])
      body = {
        ...JSON.parse((await db.one("SELECT value FROM snapshot WHERE key='manifest'")).value),
        collections: await credits(
          db,
          (await db.all('SELECT id FROM collection')).map((r) => r.id),
        ),
        filters: { type: topics, difficulty: levels, role: roles },
      }
    } else body = id ? await document(db, url, id, sub === 'ships') : await documents(db, url)
    if (id !== 'random') headers['Cache-Control'] = 'public, max-age=300'
    return send({ ...body, notice })
  } catch (e) {
    return e instanceof Issue
      ? send({ error: e.message }, e.status)
      : send({ error: 'Document index unavailable.' }, 503)
  }
}

function pageReference(r) {
  return representation({ id: r.document, original: r.original, kind: r.kind }, r.edition, r)
}

// Match only a known physical page, never a vessel name or a whole volume.
// One indexed lookup for the entire result set. Skip ambiguous editions.
export async function withPageLinks({ DOCUMENT_INDEX }, hits) {
  if (!DOCUMENT_INDEX) return hits
  try {
    const pages = hits.flatMap(({ url, source }, i) => {
      if (source !== 'returns' && source !== 'register') return []
      const { link, n } = sourceLocation(url)
      return n == null ? [] : [[i, link, n]]
    })
    if (!pages.length) return hits
    const rows = await dbReader(DOCUMENT_INDEX).all(
      `SELECT json_extract(x.value,'$[0]') AS i, d.id document,d.original,d.kind,l.*,t.ships
       FROM json_each(?) x
       CROSS JOIN document d ON d.original=json_extract(x.value,'$[1]')
       CROSS JOIN edition e ON e.document=d.id
       CROSS JOIN leaf l ON l.edition=e.id AND l.number=json_extract(x.value,'$[2]')
       CROSS JOIN totals t ON t.edition=e.id AND t.number=l.number
       WHERE t.ships>0 GROUP BY i HAVING COUNT(*)=1`,
      JSON.stringify(pages),
    )
    if (!rows.length) return hits
    const result = hits.slice()
    for (const r of rows) {
      const page = pageReference(r)
      result[r.i] = { ...hits[r.i], sharedPage: { ...page, linkedShips: r.ships } }
    }
    return result
  } catch {
    // A missing snapshot must never prevent following or filing an archive citation.
    return hits
  }
}

// A small reader projection. Keep all references available through the paged JSON endpoint.
export async function indexedPage(env, id) {
  const db = dbReader(env.DOCUMENT_INDEX)
  const leaf = await db.one(
    `SELECT l.*,d.id document,d.title,d.kind,d.original FROM leaf l
     JOIN edition e ON e.id=l.edition JOIN document d ON d.id=e.document WHERE l.id=?`,
    id,
  )
  if (!leaf) return null
  const page = pageReference(leaf)
  const rows = await db.all(
    `SELECT DISTINCT s.slug,s.name,s.year,o.key,coalesce(json_extract(o.info,'$.question'),p.question) question
     FROM citation c INDEXED BY by_page
     CROSS JOIN subject s ON s.id=c.subject
     LEFT JOIN opportunity o INDEXED BY by_ship ON o.subject=s.id AND o.priority='A'
     LEFT JOIN prompt p ON p.reason=o.reason
     WHERE c.edition=? AND c.number=? AND s.kind='catalog'
     ORDER BY o.key IS NULL,s.name,s.slug,o.key LIMIT 65`,
    leaf.edition,
    leaf.number,
  )
  return { page, title: leaf.title, rows: rows.slice(0, 64), more: rows.length > 64 }
}

// The portable edition has no private archive guide. Match an exact folded vessel name
// through the indexed opportunities and offer the corresponding physical source pages.
export async function pagesByName(env, name) {
  const rows = await dbReader(env.DOCUMENT_INDEX).all(
    `SELECT DISTINCT l.*, d.id document, d.title, d.original, d.kind, t.ships
     FROM opportunity o INDEXED BY by_vessel
     CROSS JOIN citation c INDEXED BY citation_once ON c.subject=o.subject
     CROSS JOIN leaf l ON l.edition=c.edition AND l.number=c.number
     CROSS JOIN edition e ON e.id=l.edition
     CROSS JOIN document d ON d.id=e.document
     CROSS JOIN totals t ON t.edition=l.edition AND t.number=l.number
     WHERE o.vessel=? AND c.basis IN ('ocr_candidate','register_candidate')
     ORDER BY d.kind,d.title,l.number LIMIT 11`,
    fold(name),
  )
  return rows.map((r) => ({
    title: r.title,
    ...pageReference(r),
    linkedShips: r.ships,
  }))
}
