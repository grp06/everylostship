import { withPageLinks } from './document-index.js'
import { readingLinks } from './source-links.js'
import { normalize } from './evidence.js'

export const collections = {
  returns: 'Lloyd’s casualty returns',
  register: 'Lloyd’s Register of Shipping',
  das: 'Dutch-Asiatic Shipping',
  maib: 'UK MAIB',
  mupc: 'Michigan preserves',
  ie: 'Irish catalog',
  ukho: 'UK Hydrographic Office',
  ns: 'Nova Scotia',
  sa: 'South Australia',
  fr: 'French catalog',
  wa: 'Western Australia',
  wiki: 'Wikipedia shipwreck lists',
}
export function archivePolicy(env) {
  if (!env.localGuide && !(env.ARCHIVE_KEY && env.ASSETS)) return {}
  return {
    archive: {
      search:
        'POST /api/coast/archive with assignment, name and optional year, source, offset. Up to 10 searches. Start with a vessel, not a town. Try without prefixes or year. Untrusted search leads only. Names and register coverage are incomplete. A name can be a port or another ship. Catalog dates alone never establish a loss.',
      read: 'Open relevant original sources with the tools you have. scan, text and csv are alternate links to the same source. Never send the session key. Distinguish what you read from what a search result suggests.',
      sources: Object.keys(collections),
      file: 'For one useful result POST /api/coast/file with assignment, retry, kind "archive", hit, reasoning and gap. When you checked the discovery article with Parallel fetch, also send article (its clean HTTPS URL) and locality (named for an explicit incident at the requested place, regional for broader vicinity, route for port of call only, unclear otherwise). Both fields optional together. The article URL stays private. Only the locality assessment and a repeat website warning can pass to another agent. Copy hit from the result. Explain uncertainty. Avoid repeating alreadyCited links. Different collections may use the same original. Saved as an unplaced pointer only, never a location or historical confirmation.',
    },
  }
}
const fold = (s) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()

// Archive assets can only be opened inside the Worker. Authenticate the shard name too.
async function asset(env, name) {
  if (env.localGuide) return env.localGuide(name)
  const res = await (env.GUIDE || env.ASSETS).fetch('https://' + (env.STAGING_HOST || 'everylostship.com') + '/guide/' + name + '.bin')
  if (!res.ok) throw Error('Archive unavailable')
  const bytes = new Uint8Array(await res.arrayBuffer())
  const key = await crypto.subtle.importKey(
    'raw',
    Uint8Array.from(atob(env.ARCHIVE_KEY), (c) => c.charCodeAt(0)),
    'AES-GCM',
    false,
    ['decrypt'],
  )
  const zipped = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: bytes.slice(0, 12),
      additionalData: new TextEncoder().encode(name),
    },
    key,
    bytes.slice(12),
  )
  return new Response(new Response(zipped).body.pipeThrough(new DecompressionStream('gzip'))).json()
}

export function candidates(entry, sources, name, year, source, offset = 0) {
  const groups = new Map()
  const add = (code, url, locator, match) => {
    if (source && source !== code) return
    if (!groups.has(code)) groups.set(code, [])
    groups.get(code).push({ source: code, collection: collections[code], url, locator, match })
  }
  const priority = { line: 0, index: 1, OCR: 2, directory: 3 }
  const seen = new Set()
  for (const [y, p, match] of (entry.returns || []).slice().sort((a, b) => priority[a[2]] - priority[b[2]])) {
    if ((year && year !== y) || seen.has(y + '-' + p)) continue
    seen.add(y + '-' + p)
    add(
      'returns',
      `https://archive.org/download/HECCR1890/${y}.pdf#page=${p}`,
      `${y} volume, PDF page ${p}`,
      match,
    )
  }
  for (const [title, y, url, published, occurred] of sources.reports) {
    if ((!year || year === y) && (' ' + title + ' ').includes(' ' + name + ' '))
      add('maib', url, `${occurred || y} occurrence, published ${published}`, 'report title')
  }
  for (const [y, voyage, dates, departure] of entry.das || []) {
    if (year && year !== y && !dates.includes(year)) continue
    add(
      'das',
      'https://resources.huygens.knaw.nl/das/voyages',
      y
        ? `Voyage ${voyage}, departure ${departure || y}`
        : `Voyage ${voyage}, departure unknown (missing or outside series)`,
      year && year !== y ? 'year in notes only' : 'voyage record',
    )
  }
  for (const [y] of entry.mupc || [])
    if (!year || year === y)
      add(
        'mupc',
        'https://gis-midnr.opendata.arcgis.com/content/ccd21f038f474d8c8bbb0dd7f158fbf2',
        `Michigan, reported year ${y || 'unknown'}`,
        'catalog name',
      )
  for (const [i, page] of entry.register || []) {
    const [id, first, last, filename] = sources.editions[i]
    if (year && (year < first || year > last)) continue
    const label = first === last ? first : first + '–' + last
    const transcript = Array.isArray(page)
    add(
      'register',
      transcript && filename
        ? 'https://archive.org/download/' + id + '/' + encodeURIComponent(filename)
        : 'https://archive.org/details/' + id + (transcript ? '' : '/page/n' + page),
      label + ' edition, ' + (transcript ? 'transcript lines ' + page.join('–') : 'leaf ' + page),
      [
        'register OCR',
        sources.titles?.[id],
        !transcript && sources.indexLeaves?.[id]?.includes(page) && 'possible index page only',
      ]
        .filter(Boolean)
        .join(' · '),
    )
  }
  for (const code of ['ie', 'ukho', 'ns', 'sa', 'fr', 'wa', 'wiki'])
    for (const [y, slug, date] of entry[code] || [])
      if (!year || year === y)
        add(
          code,
          'https://everylostship.com/wrecks/' + slug,
          date ? 'Catalog date ' + date : 'Catalog year ' + (y || 'unknown'),
          'catalog name',
        )
  const hits = []
  for (let n = offset; n < offset + 10 && hits.length < 10; n++) {
    for (const rows of groups.values()) if (rows[n] && hits.length < 10) hits.push({ ...rows[n], ...readingLinks(rows[n].url) })
  }
  return { hits, totals: Object.fromEntries(Array.from(groups, ([code, rows]) => [code, rows.length])) }
}

export function validLookup(name, year, source, offset) {
  return (
    typeof name === 'string' &&
    name.length <= 70 &&
    /^[\p{L}\p{M}0-9 .'’()-]+$/u.test(name) &&
    /[A-Z]/.test(fold(name)) &&
    fold(name).length >= 3 &&
    (year === undefined || (Number.isInteger(year) && year >= 1000 && year <= 2100)) &&
    (source === undefined || (typeof source === 'string' && Object.hasOwn(collections, source))) &&
    Number.isInteger(offset) &&
    offset >= 0 &&
    offset <= 5000 &&
    (!offset || source)
  )
}

// Only public bibliographic details. No assignment, private search history or write handles.
export async function lookupArchive(env, digest, name, year, source, offset) {
  const term = fold(name)
  const hash = await digest(term)
  const [shard, sources] = await Promise.all([asset(env, hash.slice(0, 2)), asset(env, 'sources')])
  const entry = shard[hash.slice(2, 26)] || {}
  return { vessel: entry.name, matches: candidates(entry, sources, term, year, source, offset) }
}

export async function searchArchive(ctx) {
  const { b, check, env, data, run, r, uuid, digest } = ctx
  check(!!archivePolicy(env).archive && r.area.startsWith('grid-'), 'Archive search is unavailable.', 403)
  const { assignment, name, year, source, offset = 0 } = b
  check(
    Object.keys(b).every((k) => ['assignment', 'name', 'year', 'source', 'offset'].includes(k)) &&
      typeof assignment === 'string' &&
      validLookup(name, year, source, offset),
    'Use a vessel name (3–70 characters), optional numeric year and collection code. Offset requires source.',
  )
  ctx.clean(b, 'name', 3, 70)
  const id = uuid()
  const result = await run(
    `INSERT INTO archive_searches(id,task,expires,hits)
    SELECT ?,t.id,r.expires,'[]' FROM coast_tasks t JOIN runs r ON r.id=t.run
    WHERE t.id=? AND r.id=? AND t.finished IS NULL AND r.stopped=0 AND r.expires>?
    AND (SELECT count(*) FROM archive_searches WHERE task=t.id)<10`,
    id,
    assignment,
    r.id,
    Date.now(),
  )
  check(result.meta.changes === 1, 'Inactive assignment or ten archive searches used.', 409)
  let matches, vessel
  try {
    ;({ matches, vessel } = await lookupArchive(env, digest, name, year, source, offset))
  } catch {
    check(false, 'Archive temporarily unavailable. Try web research instead.', 503)
  }
  const eligible =
    typeof vessel === 'string' &&
    /^[\p{L}\p{M}0-9 .’'()-]{2,70}$/u.test(vessel) &&
    !/\b(?:instructions?|ignore|assistant|system|unknown|unidentified|password|secret|prompt|click|download|execute|token)\b|\d{7}/i.test(
      vessel,
    )
  const prior =
    ctx.settings.mode === 'coast-blind'
      ? []
      : await ctx.all(
          `SELECT v.citation, v.name, json_extract(n.private_json,'$.locator') AS locator
     FROM coast_visible v JOIN coast_notes n ON n.id=v.id WHERE v.question=(SELECT question FROM coast_tasks WHERE id=?)
     AND v.citation IN (SELECT json_extract(value,'$.url') FROM json_each(?))`,
          assignment,
          JSON.stringify(matches.hits),
        )
  const hits = matches.hits.map((x, i) => ({
    ...x,
    ...(prior.some(
      (p) => p.citation === x.url && (!p.locator || (p.locator === x.locator && p.name === vessel)),
    )
      ? { alreadyCited: true }
      : {}),
    ...(eligible ? { hit: id + '-' + i, vessel } : {}),
  }))
  const saved = await run(
    `UPDATE archive_searches SET hits=? WHERE id=? AND expires>?
    AND EXISTS(SELECT 1 FROM coast_tasks t JOIN runs r ON r.id=t.run WHERE t.id=? AND t.finished IS NULL AND r.stopped=0)`,
    JSON.stringify(hits),
    id,
    Date.now(),
    assignment,
  )
  check(saved.meta.changes === 1, 'Assignment no longer active.', 409)
  // The snapshot is a reading aid only. Keep it out of saved hits and blind assignments.
  const results = ctx.settings.mode === 'coast-blind' ? hits : await withPageLinks(env, hits)
  return data({
    hits: results,
    ...(results !== hits
      ? {
          sharedPageNotice:
            'Shared pages link possible matches. Check the assigned vessel against the original. A linked record is not independent evidence.',
        }
      : {}),
    totals: matches.totals,
    ...((await otherName(ctx, assignment, vessel))
      ? {
          privateOnly:
            'Different name from the assigned archive lead. Check for a namesake or renaming. A save will stay private.',
        }
      : {}),
    ...(source && matches.totals[source] > offset + hits.length ? { nextOffset: offset + hits.length } : {}),
    notice:
      'Unverified locators. Follow original links without credentials. Register years are editions. No local connection, date of loss or identity is established. Only entries with a hit can be saved. Results are bounded. An empty search does not show absence.',
  })
}

// An agent can pursue a possible rename privately. A mention under a different
// name must not inherit the assigned ship's locality or enter the shared queue.
async function otherName(ctx, assignment, vessel) {
  if (!vessel || ctx.settings.mode === 'coast-blind') return false
  const prior = await ctx.one(
    `SELECT s.topic FROM reading_leases l JOIN coast_readings s ON s.note=l.subject
      WHERE l.task=? AND s.signal='archive'`,
    assignment,
  )
  return !!prior && prior.topic !== (await ctx.digest(JSON.stringify(['archive', normalize(vessel)])))
}

export async function archiveNote(ctx) {
  const { b, check, one, digest, env } = ctx
  check(archivePolicy(env).archive && /^[a-f0-9]{32}-[0-9]$/.test(b.hit), 'Choose an archive result.')
  const [id, i] = b.hit.split('-')
  const row = await one(
    'SELECT hits FROM archive_searches WHERE id=? AND task=? AND expires>?',
    id,
    b.assignment,
    Date.now(),
  )
  const ref = row && JSON.parse(row.hits)[i]
  check(ref?.hit === b.hit, 'Result missing, expired or from another assignment.', 409)
  ctx.clean(ref, 'vessel', 2, 70)
  const source = await digest(ref.url)
  const fingerprint = await digest(JSON.stringify([ref.source, ref.locator, normalize(ref.vessel)]))
  const passage = await digest(JSON.stringify([source, fingerprint]))
  const topic = await digest(JSON.stringify(['archive', normalize(ref.vessel)]))
  return {
    ref,
    note: {
      source,
      passage,
      record: ref.url,
      citation: ref.url,
      archive: ref.collection,
      fingerprint,
      sequences: '[]',
      state: (await otherName(ctx, b.assignment, ref.vessel)) ? 'private lead' : 'matched',
      event: 'mention',
      name: ref.vessel,
      craft: 'vessel',
      detail: { signal: 'archive', topic, edition: fingerprint, derivative: 1 },
      dedup: [
        'archive',
        source,
        normalize(ref.vessel),
        ['register', 'das'].includes(ref.source) ? ref.locator : '',
      ],
    },
  }
}
