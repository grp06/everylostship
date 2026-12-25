import { date, sequences } from './claims.js'
import { normalize, readBytes, visibleText } from './evidence.js'
import { eventExtract } from './open-sources.js'

// Direct access is limited to editorial and institutional hosts. Never follow
// a reader-provided redirect to a new site, or fetch arbitrary hosts ourselves.
// Group aliases and related publishers before comparing evidence.
const families = [
  ['loc.gov', 'www.loc.gov', 'guides.loc.gov'],
  ['archives.gov', 'www.archives.gov'],
  ['history.navy.mil', 'www.history.navy.mil', 'www.dco.uscg.mil', 'www.history.uscg.mil'],
  [
    'noaa.gov',
    'oceanservice.noaa.gov',
    'incidentnews.noaa.gov',
    'sanctuaries.noaa.gov',
    'monitor.noaa.gov',
    'www.noaa.gov',
  ],
  ['history.state.gov'],
  ['www.whoi.edu', 'whoi.edu'],
  ['www.nps.gov'],
  ['www.smithsonianmag.com', 'americanhistory.si.edu', 'www.si.edu'],
  ['rmg.co.uk', 'www.rmg.co.uk'],
  ['www.iwm.org.uk'],
  ['www.royalnavy.mod.uk'],
  ['www.liverpoolmuseums.org.uk'],
  ['www.nationalarchives.gov.uk'],
  ['hansard.parliament.uk', 'api.parliament.uk'],
  ['www.thegazette.co.uk'],
  ['www.britannica.com'],
  ['www.bbc.com', 'www.bbc.co.uk'],
  ['www.theguardian.com'],
  ['www.itopf.org'],
  ['cedre.fr', 'www.cedre.fr'],
  ['archives.novascotia.ca'],
  ['www.canada.ca', 'library-archives.canada.ca'],
  ['www.musikautomaten.ch'],
  ['euaculture.gr', 'www.euaculture.gr'],
  ['www.nam.ac.uk'],
  ['www.naval-history.net'],
  ['www.awm.gov.au'],
  ['www.sea.museum'],
  ['www.nationalgeographic.com', 'www.natgeokids.com', 'education.nationalgeographic.org'],
  ['www.history.com'],
  ['www.historyextra.com'],
  ['www.nationalww2museum.org'],
  ['www.titanicbelfast.com'],
  ['www.maritimequest.com'],
  ['www.nationalmuseumsni.org'],
  ['www.titanicinquiry.org'],
  ['www.britishpathe.com'],
  ['www.britishnewspaperarchive.co.uk'],
  ['www.historynet.com'],
  ['www.encyclopedia.com'],
  ['www.thecanadianencyclopedia.ca', 'thecanadianencyclopedia.ca'],
  ['www.thehistorypress.co.uk'],
  ['www.npshistory.com'],
  ['www.naval-encyclopedia.com'],
  ['www.nma.gov.au'],
  ['www.titanichistoricalsociety.org', 'titanichistoricalsociety.org'],
  ['www.royalmint.com'],
  ['www.nationalarchives.ie'],
  ['www.rte.ie'],
  ['www.irishtimes.com'],
  ['www.irishcentral.com'],
  ['www.cobhheritage.com'],
  ['www.historyireland.com'],
  ['www.merseysidemaritimemuseum.org.uk'],
  ['www.bl.uk'],
]
const publishers = new Map(families.flatMap((group) => group.map((host) => [host, group[0]])))
export const publisherSeries = (hostname) => publishers.get(hostname)
export const seriesForCheck = [...new Set(publishers.values())]
const verbs = {
  grounding: /\b(?:grounded|ran aground|went aground|stranded|grounding)\b/,
  collision: /\b(?:collided|collision|rammed|(?:struck|hit) (?:an? |the )?iceberg)\b/,
  fire: /\b(?:caught fire|fire broke out|on fire)\b/,
  explosion: /\b(?:exploded|explosion)\b/,
  breakup: /\b(?:broke (?:up|apart|in two)|split in two|breakup)\b/,
  abandonment: /\b(?:abandoned|abandonment)\b/,
  rescue: /\b(?:rescued|rescue)\b/,
  bombing: /\b(?:bombed|bombing|air strike)\b/,
  sinking: /\b(?:sank|sunk|foundered|went down|sinking of)\b/,
  refloating: /\b(?:refloated|refloating)\b/,
  arrival: /\b(?:arrived|arrival)\b/,
  scuttling: /\b(?:scuttled|scuttling)\b/,
  scrapping: /\b(?:scrapped|broken up for scrap)\b/,
}
const uncertain =
  /\b(?:probably|purportedly|apparently|possibly|if|unconfirmed|no|never|not|neither|denied|denies|didn t|wasn t|couldn t|without|possible|likely|allegedly|perhaps|reportedly|uncertain|rumou?red|fictional|wrong|reported|reporting|attributed|incorrect|mistaken|might|failed to|would|could|anniversary|believed|said to|may have|namesake|sister ship|according to|transcribed|reprinted|copied|reproduced|syndicated|reuters|associated press|quoting|excerpt from)\b/
// Require one affirmative reading. No inferred years, cross-paragraph
// combinations or interpretation of tables with several ships on a line.
export function matchEvent(paragraphs, name, predicate, value) {
  const ship = normalize(name)
  if (ship.length < 3 || !Object.hasOwn(verbs, predicate)) return
  for (const p of paragraphs) {
    if (p.length > 12000) continue
    for (const sentence of p.split(/[;!\n]|\.(?=\s+[A-Z]|$)/u)) {
      // A comparison of historical significance can open with “no other”
      // even when the event clause itself is unqualified.
      if (sentence.includes('?')) continue
      const words = normalize(sentence).replace(
        /^(?:perhaps )?no other [a-z ]{1,90} more than the (?=sinking of )/,
        '',
      )
      if (
        words.length > 520 ||
        !(' ' + words + ' ').includes(' ' + ship + ' ') ||
        uncertain.test(words) ||
        !verbs[predicate].test(words) ||
        date(words) !== value ||
        (words.match(/\b(?:1[5-9]|20)\d{2}\b/g) || []).length !== 1
      )
        continue
      if (Object.keys(verbs).some((other) => other !== predicate && verbs[other].test(words))) continue
      // A dated clause may introduce its own explicit subject.
      const clause = words
        .replace(' when the ' + ship + ' ', ' ' + ship + ' ')
        .replace(' when ' + ship + ' ', ' ' + ship + ' ')
      if (
        /\b(?:while(?! sailing )|when(?! (?:she|it) (?:struck|hit|sank) )|before|after|until|but|however|another|other|news of|report of|announced|published|discovered|survivors? of|sank the (?:ss|rms|hms|mv))\b/.test(
          clause,
        )
      )
        continue
      if (
        /\b\d{1,2}(?:st|nd|rd|th)? (?:and|or|to|through) \d{1,2}\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december) \d{1,2} (?:and|or|to)\b/.test(
          words,
        )
      )
        continue
      const stripped = words.replace(ship, '')
      const pos = (' ' + words + ' ').indexOf(' ' + ship + ' ')
      const prefix = words
        .slice(0, pos)
        .replace(/(?:the )?(?:ss |rms |hmhs |hms |mv )?$/, '')
        .trimEnd()
      if (
        predicate === 'sinking' &&
        /\b(?:with|alongside|survived|witnessed|watched|rescued|from|of)$/.test(prefix) &&
        !/\bsinking of$/.test(prefix)
      )
        continue
      if (
        /\b(?:rms|hms|ss|hmhs|uss|mv)\b/g.test(stripped.replace(/\b(?:rms|hms|ss|hmhs|uss|mv)\b/, '')) ||
        /\b(?:sank|sunk) (?:the |an? )?(?:ship|vessel|liner|submarine|destroyer|cruiser|tanker|battleship|steamer)\b/.test(
          stripped,
        )
      )
        continue
      const action = words.search(verbs[predicate])
      // A vessel named as the nearby ship or rescuer is not the casualty.
      if (
        predicate === 'sinking' &&
        action < pos &&
        /\b(?:near|beside|alongside|with|watched|survivors|by the|close to)\b/.test(words.slice(action, pos))
      )
        continue
      if (
        predicate === 'sinking' &&
        action > pos &&
        /\b(?:watched|survived|escaped|rescued|witnessed|helped|saw|as|and|when|while|ss|hms|rms|hmhs|uss|mv)\b/.test(
          words
            .slice(pos + ship.length, action)
            .replace(/\bwhile sailing\b|\bwhen (?:she|it) (?:struck|hit)\b|\band\s*$/g, ' '),
        )
      )
        continue
      if (
        action > pos &&
        /\b(?:sank|sunk) (?:the |an? )?[\p{L}]+/u.test(words.slice(action)) &&
        !/^(?:sank|sunk) (?:on|off|at|in|by|during|near|with|within|after|about|around|under|south|north|east|west|from|as|and|just|out|between|beneath|while|some|following|into|taking|minutes|less|early|later|that|there|outside|almost|approximately|quickly|en|to|a few|shortly)\b/.test(
          words.slice(action),
        )
      )
        continue
      return words
    }
  }
}
// For campaign articles, an archive may have reorganized its directory.
// Only fetch a new path on the same editorial host and section with an
// unchanged non-generic slug. The caller must independently confirm the
// new canonical URL in the received page before inspecting its evidence.
function movedArticle(u, to) {
  if (u.host !== to.host || u.search || to.search || to.hash) return false
  const split = (path) => path.replace(/\/$/, '').split('/').slice(1)
  const a = split(u.pathname),
    b = split(to.pathname),
    slug = a.at(-1)
  const directory = /^[a-z0-9][a-z0-9-]{0,65}$/i
  return (
    a.length >= 3 &&
    b.length >= 3 &&
    a.length <= 8 &&
    b.length <= 8 &&
    a[0] === b[0] &&
    a.slice(0, -1).every((x) => directory.test(x)) &&
    b.slice(0, -1).every((x) => directory.test(x)) &&
    slug === b.at(-1) &&
    /^[a-z0-9][a-z0-9-]{5,118}(?:\.html?)?$/i.test(slug) &&
    !/^(?:index|archive|default|search|article|stories|category|sitemap|content|latest)(?:\.html?)?$/i.test(
      slug,
    ) &&
    !b.some((p) =>
      /^(?:user|message|login|logout|auth|account|profile|profiles|comments?|search|blog|discussion|forum|feedback|suggest|submit|wordpress|admin|redirect|api)$/i.test(
        p,
      ),
    )
  )
}
export async function direct(u, complete = false, inspectHTML, acceptMove) {
  let target = new URL(u)
  const signal = AbortSignal.timeout(7000)
  for (let i = 0; i < 3; i++) {
    const r = await fetch(target.href, {
      signal,
      redirect: 'manual',
      headers: { 'User-Agent': 'EveryLostShip/2 (+https://everylostship.com)' },
    })
    if ([301, 302, 303, 307, 308].includes(r.status)) {
      await r.body?.cancel()
      if (!r.headers.has('location')) return
      const to = new URL(r.headers.get('location'), target)
      if (
        to.protocol !== 'https:' ||
        to.port ||
        to.username ||
        to.password ||
        to.search !== u.search ||
        !!to.hash ||
        to.hostname.replace(/^www\./, '') !== u.hostname.replace(/^www\./, '') ||
        (!publishers.has(to.hostname) && to.hostname !== u.hostname) ||
        (to.pathname.replace(/\/$/, '') !== u.pathname.replace(/\/$/, '') &&
          !(inspectHTML && acceptMove?.(to) && movedArticle(u, to)))
      )
        return
      target = to
      continue
    }
    if (
      !r.ok ||
      (complete &&
        (r.status !== 200 ||
          r.headers.has('content-range') ||
          r.redirected ||
          (r.url && r.url !== target.href))) ||
      !/^text\/html\b/i.test(r.headers.get('content-type') || '') ||
      Number(r.headers.get('content-length')) > 1500000
    )
      return
    const html = new TextDecoder('utf-8', { fatal: complete }).decode(await readBytes(r.body, 1500000))
    if (inspectHTML) {
      const moved = target.pathname.replace(/\/$/, '') !== u.pathname.replace(/\/$/, '')
      return inspectHTML(html, moved ? target.href : undefined)
    }
    const content = html
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|template|head|footer|nav|table|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    // Some government CMS templates wrap the entire news release in an
    // aside. Use it only when it is the main page's sole substantive text.
    const main = content.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)?.[1]
    const withoutAsides = (markup) => markup.replace(/<aside\b[^>]*>[\s\S]*?<\/aside\s*>/gi, ' ')
    const body =
      main &&
      u.hostname === 'www.canada.ca' &&
      /<aside\b/i.test(main) &&
      /<h2\b[^>]*>\s*News Release\s*<\/h2>/i.test(main) &&
      visibleText(withoutAsides(main)).trim().replace(/\s+/g, ' ').length < 300
        ? main
        : withoutAsides(content)
    return [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi)]
      .filter((m) => !/<(?:br|table|td|th|tr)\b/i.test(m[1]))
      .map((m) => visibleText(m[1]).replace(/\s+/g, ' '))
  }
}
export function evidenceStatus(r) {
  return {
    status: r.confidence,
    records: r.support,
    matched: !!r.matched,
    counted: !!r.counted,
    countReason: r.countReason,
  }
}

export async function checkEvent(ctx, anchor, note, hash) {
  const { b, digest } = ctx
  const u = new URL(note.citation)
  const family = publishers.get(u.hostname)
  const inspect = (paragraphs) => matchEvent(paragraphs, anchor.name, b.predicate, b.value)
  let found,
    method = 'direct'
  if (
    u.hash ||
    /\b(?:search|comments?|forum|profile|users?|community)\b/i.test(u.pathname) ||
    ['reprint', 'namesake', 'different_voyage', 'unclear_identity'].includes(b.qualification)
  )
    return
  if (family && !u.search) {
    const paragraphs = await direct(u).catch(() => null)
    if (paragraphs) found = inspect(paragraphs)
  }
  if (!found) {
    method = 'parallel'
    found = await eventExtract(ctx, hash, u.href, inspect)
  }
  if (!found) return
  // Vessel, event and calendar words are common to independent accounts.
  // Compare exact sentences as well as runs of four other descriptive words.
  const context = found
    .replace(normalize(anchor.name), ' ')
    .replace(verbs[b.predicate], ' ')
    .split(' ')
    .filter(
      (w) =>
        w.length > 2 &&
        !/^(?:\d+\w*|and|the|for|from|was|were|off|with|she|her|that|had|its|which|this|rms|uss|hmhs|hms|january|february|march|april|may|june|july|august|september|october|november|december)$/.test(
          w,
        ),
    )
  return {
    method,
    family: family || null,
    fingerprint: await digest(found),
    sequences: sequences(context.join(' '), 4),
  }
}

// One field per active reader. Never take an explicit assignment, repeat
// your own check, or treat an older citation as proof. Stop at three records.
export async function verification(ctx, task, question, followUp) {
  const { r, one, run } = ctx
  const now = Date.now()
  await run(
    `INSERT OR IGNORE INTO peer_leases(task,subject,predicate,expires)
 SELECT ?1,s.subject,s.predicate,?2 FROM peer_state s JOIN recognition_entries e ON e.id=s.item
 WHERE s.question=?3 AND s.status IN ('reported','corroborated','disputed')
 AND e.person<>?4 AND (?5 IS NULL OR s.subject=?5)
 AND NOT EXISTS(SELECT 1 FROM peer_state z JOIN recognition_entries x ON x.id=z.item
   WHERE z.subject=s.subject AND z.predicate=s.predicate AND x.person=?4)
 AND NOT EXISTS(SELECT 1 FROM peer_leases l JOIN coast_tasks t ON t.id=l.task JOIN runs a ON a.id=t.run
   WHERE l.subject=s.subject AND l.predicate=s.predicate AND (t.run=?6 OR
   (t.finished IS NULL AND a.stopped=0 AND a.expires>?7 AND l.expires>?7)))
 AND NOT EXISTS(SELECT 1 FROM reading_leases l JOIN coast_tasks t ON t.id=l.task JOIN runs a ON a.id=t.run
   WHERE l.subject=s.subject AND l.task<>?1 AND t.finished IS NULL AND a.stopped=0 AND a.expires>?7 AND l.expires>?7)
 AND NOT EXISTS(SELECT 1 FROM coast_readings d WHERE d.note=s.subject AND d.signal='archive' AND ?5 IS NULL)
 ORDER BY s.status='disputed' DESC,s.support,e.created,s.item LIMIT 1`,
    task.id,
    Math.min(now + 900000, r.expires),
    question,
    r.person,
    followUp?.subject || null,
    r.id,
    now,
  )
  const info = await one(
    `SELECT s.subject,s.predicate,s.item AS target,s.status,s.value,s.support,n.name vessel,l.expires
 FROM peer_leases l JOIN peer_state s ON s.subject=l.subject AND s.predicate=l.predicate
 JOIN coast_notes n ON n.id=s.subject JOIN recognition_entries e ON e.id=s.item
 WHERE l.task=? AND l.expires>? AND s.question=? AND e.person<>? AND s.status IN ('reported','corroborated','disputed')
 ORDER BY s.support,s.matched DESC,e.created,s.item LIMIT 1`,
    task.id,
    now,
    question,
    r.person,
  )
  if (!info) return null
  const prior = await ctx.all(
    `SELECT e.id,e.value,e.citation,p.family publisher FROM peer_state s
 JOIN recognition_entries e ON e.id=s.item LEFT JOIN peer_checks p ON p.item=s.item
 WHERE s.subject=? AND s.predicate=? AND s.status<>'superseded' ORDER BY e.created LIMIT 12`,
    info.subject,
    info.predicate,
  )
  return {
    ...info,
    prior,
    prompt:
      (info.status === 'disputed' ? 'Compare conflicting dates. ' : '') +
      'Check ' +
      info.vessel +
      ' · ' +
      info.predicate +
      ' on ' +
      info.value +
      ' in a separately created record. Seek contrary evidence. Open the source and check if it repeats an earlier account. File kind event with subject and target above, even when the date agrees. Never infer a date. If sources are exhausted leave the question open.',
  }
}
