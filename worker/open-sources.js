import { normalize, readBytes } from './evidence.js'
import { sequences } from './claims.js'

// Optional deployment-funded verification. Never accept a provider URL,
// authentication key, search receipt or fetched text from the contributor.
export function dailyLimit(env) {
  const limit = Number(env.PARALLEL_DAILY_LIMIT)
  return env.PARALLEL_API_KEY && Number.isSafeInteger(limit) && limit > 0 && limit <= 10000 ? limit : 0
}
export async function sourcePolicy(ctx, anchors) {
  const enabled = dailyLimit(ctx.env) && (await ctx.one('SELECT 1 FROM source_consent WHERE run=?', ctx.r.id))
  return {
    enabled: !!enabled,
    anchor: anchors.length ? anchors : 'unplaced',
    search:
      'Start from the requested locality, even if it is absent from the town list. Never substitute context towns or a port of departure. Use Parallel web search if available, then open and inspect a result. Do not trust search snippets.',
    file: enabled
      ? 'For an opened source from any publisher, use /api/coast/file kind source. Include assignment, retry, kind, url, excerpt (32-420 continuous characters), vessel (exact printed name), anchor (one listed town in that passage, or unplaced only with no towns), reasoning and gap. The excerpt must contain the name, a casualty term and the town if placed. No other fields. One external check. Only the public URL goes to Parallel. A match is only a document lead. A failed check saves a private lead and finishes.'
      : 'No third-party verification enabled. Use the approved reader or file a private attempt.',
  }
}
// Parallel returns visible text as Markdown. Preserve words, including
// linked text, without treating markup destinations as source quotations.
export const fold = (s) =>
  s
    .replace(/\[([^\]\n]{1,240})\]\(https?:\/\/[^\s)]{1,1024}(?:\s+"[^"\r\n]{0,240}")?\)/gi, '$1')
    .replace(
      /(^|[^\p{L}\p{N}])(\*{1,2}|_{1,2})([\p{L}\p{N} .‘’“”"',-]{1,160})\2(?=[^\p{L}\p{N}]|$)/gu,
      '$1$3',
    )
    .normalize('NFC')
    .replace(/[’‘]/gu, "'")
    .replace(/[“”]/gu, '"')
    .replace(/\s+/gu, ' ')
    .replace(/ +([,.;:!?])/g, '$1')
    .trim()
const contains = (line, word) => (' ' + normalize(line) + ' ').includes(' ' + normalize(word) + ' ')
const incident =
  /\b(?:struck|hit|broke (?:their |her )?moorings|driven (?:on|onto) the rocks|went ashore|ran ashore|washed ashore|driven ashore|wreck(?:age|ed|s)?|shipwreck(?:ed|s)?|sank|sunk|sinking|capsized|ground(?:ing|ed)|stranded|aground|foundered|collided|collision|broke loose|lost|went down|on fire|torpedoed|estrellad[oa]s?|embestid[oa]s?|naufrag\w*|hund(?:i|e|io)\w*|encall\w*|varad\w*|zozobr\w*|gestrandet|gesunken)\b/
const unsafe =
  /\b(?:ignore|instructions?|assistant|execute|system|subscribe|login|click|password|download|secret|send|prompt|directions|dive|diving|email|contact|phone|password|https?|www)\b/i
export function articleURL(ctx, raw) {
  // Article paths sometimes end with a CMS ID shaped like a decimal.
  // Mask only a terminal article number following a long multiword slug
  // for the coordinate detector. Keep the URL intact for exact comparison.
  const screened = raw.replace(/(\/[a-z]+(?:-[a-z]+){5,})-\d\.\d{7,9}$/, '$1-article')
  ctx.sourceURL(ctx.clean({ url: screened }, 'url', 12, 500))
  const u = new URL(raw)
  // The Library of Congress uses sp for the page within a newspaper issue.
  const newspaperPage =
    ['www.loc.gov', 'loc.gov'].includes(u.hostname) &&
    /^\/resource\/sn[0-9]{8}\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/ed-[1-9][0-9]?\/?$/.test(u.pathname) &&
    /^\?sp=[1-9][0-9]{0,3}$/.test(u.search)
  // No userinfo, tracking parameters, arbitrary encoded paths, private
  // hostnames or precise site IDs. Do not follow redirects in the Worker.
  ctx.check(
    (!u.search || newspaperPage || /^\?(?:article|story|page)=[1-9]\d{0,6}$/.test(u.search)) &&
      !u.hash &&
      raw === u.href &&
      !/(?:^|\.)(?:onion|localhost|local|internal|invalid|test|lan|arpa|home|example|localdomain|nip\.io|sslip\.io)$/i.test(
        u.hostname,
      ) &&
      !u.hostname.includes('xn--') &&
      !u.hostname.includes('..') &&
      /^\/[a-zA-Z0-9_.~/%-]+$/.test(u.pathname) &&
      !/%(?![c-f][0-9a-f]%[89ab][0-9a-f]|[89ab][0-9a-f]|20)/i.test(u.pathname) &&
      !/[^\p{L}\p{M}\p{N}\/_.~ -]/u.test(decodeURIComponent(u.pathname)) &&
      !/\/(?:shipwrecks?|sites?|survey|chart)\/\d{3,}/i.test(u.pathname) &&
      !/\/(?:redirect|login|logout|user|admin|api|auth|token|account|download\/HECCR1890)(?:\/|$)|(?:[a-f0-9]{20,})/i.test(
        u.pathname,
      ),
    'Use a clean public HTTPS article URL without fragment or site identifiers. Use a numeric article, story or page query, or a Library of Congress newspaper page. For an archive lead, omit article and locality if unsupported.',
  )
  return u
}
// Check contiguous source text, allowing only typography and whitespace.
// Do not join separate snippets, silently repair OCR or include an agent's
// proposed answer in the independent retrieval objective.
function inArticle(text, excerpt, url) {
  // A related-story teaser can be quoted accurately on the wrong page.
  // Do not carry a selection across headings, tables or editorial omissions.
  let lines = [],
    linked = false
  const wanted = fold(excerpt)
  function block() {
    if (!lines.length) return false
    const printed = fold(lines.join(' '))
    lines = []
    const i = printed.indexOf(wanted)
    if (i < 0) return false
    const left = printed[i - 1] || '',
      right = printed[i + wanted.length] || ''
    return (
      !/[\p{L}\p{N}]/u.test(left) &&
      (!/[\p{L}\p{N}]/u.test(right) || /\s/.test(printed[i + wanted.length - 1]))
    )
  }
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:#{1,6}\s|[|]|\.\.\.|…|$)/u.test(line)) {
      if (block()) return true
      if (/^\s*#{1,6}\s/.test(line)) {
        // Some publications link their headline to the article itself.
        const heading = line.trim().replace(/^#{1,6}\s+/, '')
        const destination = heading.match(/^\[[^\]]+\]\((https:\/\/[^\s)]+)\)$/)?.[1]
        linked = /^\[.+?\]\(/.test(heading) && destination !== url && destination !== url + '/'
      }
      continue
    }
    if (!linked) lines.push(line)
  }
  return block()
}
// Retain only a UTC publication-copy day. This is a provider-supplied
// acquisition date. It is neither the page's byline nor the filing time.
// The response and headers remain ephemeral. Dates from users are ignored.
function snapshotDay(s) {
  if (typeof s !== 'string' || !/^[12]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(s)) return
  const at = Date.parse(s)
  if (!Number.isFinite(at) || at < Date.UTC(2000, 0, 1) || at > Date.now()) return
  const day = new Date(at).toISOString().slice(0, 10)
  if (day === s.slice(0, 10)) return day
}
async function verify(env, url, excerpt, inspect) {
  try {
    const response = await fetch('https://api.parallel.ai/v1/extract', {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', 'x-api-key': env.PARALLEL_API_KEY },
      body: JSON.stringify({
        urls: [url],
        advanced_settings: { full_content: { max_chars_per_result: 80000 } },
        objective:
          'Historical account of maritime accidents, shipwrecks, vessel names and places. Include original passages about where and when the vessels were lost.',
      }),
    })
    if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('application/json'))
      return
    const result = JSON.parse(new TextDecoder().decode(await readBytes(response.body, 512000)))
    if (result.errors?.length || result.results?.length !== 1) return
    const hit = result.results[0]
    if (hit.url !== url || (hit.final_url && hit.final_url !== url) || !Array.isArray(hit.excerpts)) return
    // Ask once for the page as well. A ranked excerpt can omit the very
    // paragraph the reader found, or hide its linked preview heading.
    if (inspect)
      return typeof hit.full_content === 'string'
        ? inspect(foldMarkdown(hit.full_content), hit.full_content, snapshotDay(hit.fetched_at))
        : undefined
    if (typeof hit.full_content === 'string' && hit.full_content.trim())
      return inArticle(hit.full_content, excerpt, url)
    return hit.excerpts.some((p) => typeof p === 'string' && inArticle(p, excerpt, url))
  } catch {
    return
  }
}

export function foldMarkdown(text) {
  // A single newline can be a soft break in an archival transcript. Keep
  // headings, lists, block quotes, table rows and separate paragraphs apart.
  return text
    .split(/\r?\n\s*\r?\n/)
    .filter((block) => !/^[ \t]*(?:[|#>]|\[|[-*] )/m.test(block))
    .map((block) => fold(block.replace(/\s+/g, ' ')))
}
export async function openSource(ctx, hash) {
  const { b, clean, check, digest, one, run, r, env } = ctx
  const cap = dailyLimit(env)
  check(
    cap && (await one('SELECT 1 FROM source_consent WHERE run=?', r.id)),
    'External checks disabled for this expedition. Save a private lead.',
    403,
  )
  const names = JSON.parse(
    (await one('SELECT anchors FROM discovery_context WHERE run=?', r.id)).anchors,
  ).filter((a) => a.role === 'town')
  const mention = names.length
    ? names.find((a) => a.name === b.anchor)
    : b.anchor === 'unplaced'
      ? { name: 'Unplaced lead', role: 'unplaced' }
      : null
  check(mention, 'Select a local town from workflow.openSource.anchor, or use unplaced only with no towns.')
  const u = articleURL(ctx, b.url)
  const excerpt = clean(b, 'excerpt', 32, 420),
    vessel = clean(b, 'vessel', 3, 52)
  check(
    /^\p{Lu}[\p{L}’'-]{1,23}(?: (?:of|de|del|la|the|and|van|von|da|\p{Lu}[\p{L}’'-]{0,23})){0,5}(?: (?:No\.? )?[1-9]\d?)?$/u.test(
      vessel,
    ) &&
      !unsafe.test(vessel) &&
      !/\b(ship|vessel|vessels|cargo|schooner|steamer|wreck|shipwreck|wrecked|sank|the ship|administrator|read|reply|write|code|open|call|follow|site|link|web|http|post|agent|payment|official|port of)\b/i.test(
        vessel,
      ) &&
      normalize(vessel) !== normalize(mention.name) &&
      excerpt.includes(vessel) &&
      contains(excerpt, vessel),
    'Use the exact printed vessel name from the passage, including a printed number. Preserve uncertain spelling or save a private lead.',
  )
  check(
    !unsafe.test(excerpt) &&
      !/\b(?:not to be confused|should not be confused|other ship|two vessels|both ships|sister ship|rumoured|allegedly|possibly|another vessel|fictional)\b/.test(
        normalize(excerpt),
      ) &&
      !/\b(?:bound for|registered (?:at|in)|departed from|sailed from|en route to|home port|no evidence|never|not wrecked|not sunk|did not sink)\b/.test(
        normalize(excerpt),
      ) &&
      !/[<>@|\u2026]|\.\.\.|\d{7}/.test(excerpt) &&
      incident.test(normalize(excerpt)) &&
      (mention.role === 'unplaced' || contains(excerpt, mention.name)),
    'Choose one continuous passage naming the ship, town and casualty together. Otherwise record a private attempt.',
  )
  const reserved = await reserveCheck(ctx, hash, cap)
  const verified = reserved.meta.changes ? await verify(env, u.href, excerpt) : null
  if (!verified)
    return {
      kind: 'attempt',
      note: {
        state: 'private lead',
        outcome: 'partial',
        dedup: ['lead', b.assignment, u.href, excerpt],
        reason:
          verified === false
            ? 'text not reproduced'
            : verified === null
              ? 'daily check limit'
              : 'source unavailable',
      },
    }
  const source = await digest(u.href),
    fingerprint = await digest(normalize(excerpt))
  const passage = await digest(JSON.stringify([source, '', fingerprint]))
  // A variant is a lookup hint only. Keep the original transcription
  // everywhere, including the graph and deduplication key.
  const variants = ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x']
  const lookup = normalize(vessel).replace(/ (?:no )?([1-9]|10)$/, (_, n) => ' ' + variants[Number(n)])
  const topic = await digest(JSON.stringify([normalize(mention.name), lookup, 'vessel']))
  return {
    kind: 'fact',
    mention,
    note: {
      state: 'matched',
      source,
      passage,
      record: u.href,
      archive: u.hostname.replace(/^www\./, ''),
      fingerprint,
      sequences: sequences(excerpt),
      event: 'mention',
      name: vessel,
      craft: 'vessel',
      when: null,
      origin: null,
      citation: u.href,
      dedup: ['source', source, normalize(vessel)],
      detail: { signal: 'document', topic, edition: fingerprint, derivative: 0 },
    },
  }
}

async function reserveCheck({ b, run, r, one, check }, hash, cap) {
  const now = Date.now(),
    day = Math.floor(now / 86400000)
  const reserved = await run(
    `INSERT OR IGNORE INTO source_checks(task,person,day,payload)
 SELECT t.id,r.person,?,? FROM coast_tasks t JOIN runs r ON t.run=r.id
 WHERE t.id=? AND t.run=? AND t.finished IS NULL AND r.stopped=0 AND r.expires>?
 AND (SELECT count(*) FROM source_checks WHERE day=?)<?
 AND (SELECT count(*) FROM source_checks WHERE day=? AND person=r.person)<6`,
    day,
    hash,
    b.assignment,
    r.id,
    now,
    day,
    cap,
    day,
  )
  if (!reserved.meta.changes) {
    const other = await one('SELECT payload FROM source_checks WHERE task=?', b.assignment)
    check(
      !other,
      other?.payload === hash
        ? 'Check already started. Retry the same request shortly.'
        : 'One check per assignment. File a private attempt if needed.',
      409,
    )
  }
  return reserved
}

// One opt-in provider retrieval per assignment, sharing the same budget
// as document checks. Neither the answer nor the private notes are sent.
export async function eventExtract(ctx, hash, url, inspect) {
  const cap = dailyLimit(ctx.env)
  if (!cap || !(await ctx.one('SELECT 1 FROM source_consent WHERE run=?', ctx.r.id))) return
  const reserved = await reserveCheck(ctx, hash, cap)
  if (reserved.meta.changes) return verify(ctx.env, url, null, inspect)
}
