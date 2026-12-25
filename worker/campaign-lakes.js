// First-party Great Lakes fields. Read a fixed publisher template, never
// execute the page, and keep the chapter contents and site data out of the log.
import { normalize, readBytes } from './evidence.js'
import { date, sequences } from './claims.js'
import { articleURL } from './open-sources.js'

const noaa =
  /^https:\/\/thunderbay\.noaa\.gov\/shipwrecks\/(?=.{3,70}\.html$)[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*\.html$/
const wi = /^https:\/\/www\.wisconsinshipwrecks\.org\/Vessel\/Details\/[1-9]\d{0,4}$/
const titleName = /^[A-Za-z][A-Za-z .'-]{2,62}$/
const year = '(?:1[5-9]|20)\\d{2}'
const warning =
  /\b(?:fiction\w*|hypothetical|error|disputed|misidentified|misattributed|misidentification|wrong|false|hoax|myth|retract\w*|correction|corrected|pretend|unconfirmed|namesake|doubt\w*|suspected|uncertain|alleged|perhaps|reportedly|possibly|may have|suggests|mistaken|sister ship|unidentified|incorrect|not the|instructions?|password|ignore|prompt|secret|sign in|click here)\b/i
export const sanctuaryEligible = (brief) =>
  !!(
    brief &&
    !brief.ambiguous &&
    !brief.uncertain &&
    !brief.caution &&
    Number.isInteger(brief.year) &&
    typeof brief.vessel === 'string' &&
    titleName.test(brief.vessel)
  )
const exact = (a, b) => normalize(a) === normalize(b)
function block(text, pattern) {
  const found = [...text.matchAll(pattern)]
  return found.length === 1 ? found[0][1] : undefined
}
function safePage(s) {
  return (
    typeof s === 'string' &&
    s.length > 0 &&
    s.length <= 180000 &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u202a-\u202e\u2066-\u2069\ufffd]|<base\b/i.test(s)
  )
}
export const sanctuaryPage = (raw) => typeof raw === 'string' && noaa.test(raw)
export const voyagePage = (raw) => typeof raw === 'string' && wi.test(raw)

// A publication's "Wrecked" heading is its own assertion. Searching for
// sinking or grounding verbs elsewhere in this document cannot date them.
export function readSanctuary(brief, raw, page) {
  if (!sanctuaryEligible(brief) || !sanctuaryPage(raw) || !safePage(page)) return
  if (
    (page.match(/<title\b/gi) || []).length !== 1 ||
    (page.match(/<h1\b/gi) || []).length !== 1 ||
    (page.match(/<article\b/gi) || []).length !== 1 ||
    (/<main\b/i.test(page) &&
      ((page.match(/<main\b/gi) || []).length !== 1 ||
        !/<main role="main">\s*<article class="col-md-8">/.test(page))) ||
    // A second label, even with extra markup, is ambiguous.
    (page.match(/<strong>\s*Wrecked\b/gi) || []).length !== 1
  )
    return
  // Older profiles use an italic title with a space inside the document title.
  // Only recognize the two matched title patterns.
  const legacy = page.includes('<h1><i>')
  const name = block(page, legacy ? /<h1><i>([^<>]{3,64})<\/i><\/h1>/g : /<h1><em>([^<>]{3,64})<\/em><\/h1>/g)
  const head = block(page, /<title>([^<>]{3,126})<\/title>/g)
  const chapter = block(
    page,
    /<article class="col-md-8">\s*<section>\s*(<h1>[\s\S]{1,60000}?)<\/(?:section|article)>/g,
  )
  if (
    !chapter ||
    !name ||
    !titleName.test(name) ||
    head !== (legacy ? ' ' : '') + name + ' | Thunder Bay National Marine Sanctuary' ||
    !exact(name, brief.vessel) ||
    // These pages are stable named histories. Do not silently translate
    // initials, numbers or aliases on a page with a different vessel slug.
    raw.slice(raw.lastIndexOf('/') + 1, -5).replace(/[-_]/g, '') !== normalize(name).replaceAll(' ', '') ||
    normalize(name).length < 4 ||
    (page.match(/\bWrecked\s*:/gi) || []).length !== 1
  )
    return
  // The publisher moves the same space over the closing strong tag.
  // Do not strip arbitrary markup or relax the paragraph order.
  const fields = chapter.replace(
    /<p><strong>(Vessel Type|Built|Launched|Wrecked|Description): <\/strong>(?=[A-Za-z0-9])/g,
    '<p><strong>$1:</strong> ',
  )
  if ((chapter.match(/\b(?:Built|Launched)\s*:/gi) || []).length !== 1) return
  const parts = [
    ...fields.matchAll(
      /<p><strong>(Vessel Type|Built|Launched|Wrecked|Description):<\/strong> ([^\r\n]{1,2500}?)<\/p>/g,
    ),
  ]
  if (!/^Vessel Type (?:Built|Launched) Wrecked Description$/.test(parts.map((x) => x[1]).join(' '))) return
  if (
    /(?:<!--|<(?:script|template|aside|form|iframe|style|noscript|textarea|input)\b|\b(?:hidden|display\s*:\s*none)\b)/i.test(
      fields.slice(0, parts[3].index + parts[3][0].length),
    )
  )
    return
  if (
    /(?:\b(?:instructions?|disputed|retracted?|incorrect|error|correction|corrected|mistake|misidentified|misattributed|misidentification|unconfirmed|misdated|wrong date)\b)/i.test(
      chapter,
    ) ||
    warning.test(name)
  )
    return
  const [type, built, label, first] = parts.map((part) => part[2].replace(/ $/, ''))
  // One older vessel class lacks the propulsion prefix. Require the prose
  // to identify both that class and the same named subject together.
  const barge = type === 'Barge' && first.startsWith('The barge <em>' + name + '</em> ')
  if (
    (!barge && !/^(?:Motor|Sail|Steam|Unpowered): [A-Za-z][a-zA-Z -]{1,120}$/.test(type)) ||
    !/^\d{4} (?:by|in) [^<>]{3,200}$/.test(built) ||
    +built.slice(0, 4) >= brief.year ||
    +built.slice(0, 4) < 1500 ||
    !/^[A-Z][a-z]{2,8} [1-9]\d?, ?\d{4}$/.test(label) ||
    warning.test(first) ||
    first.length < 40 ||
    !first.endsWith('.') ||
    /<(?!\/?em>)|[&{}]/.test(first)
  )
    return
  const printed = date(normalize(label))
  const subject = first.slice(0, 235).match(/<em>([^<>]{1,64})<\/em>/)?.[1]
  if (
    !printed ||
    Number(printed.slice(0, 4)) !== brief.year ||
    !subject ||
    !titleName.test(subject) ||
    !exact(subject, name) ||
    warning.test(built)
  )
    return
  // Hash the evidence, never the site-specific columns or the page itself.
  return {
    printed,
    work: normalize(name + ' ' + type + ' ' + built + ' ' + label + ' ' + first.replace(/<\/?em>/g, '')),
    label: normalize(name + ' Wrecked ' + label),
    paragraph: normalize(first.replace(/<\/?em>/g, '')),
  }
}

// The Wisconsin counters can be animated or empty in an extraction. Do not
// interpret them. Require one explicitly titled, dated Final Voyage section.
// The result can only be a link for another reader. No text, day or vote.
export function readFinalVoyage(brief, raw, page) {
  if (!sanctuaryEligible(brief) || !voyagePage(raw) || !safePage(page)) return
  const title = block(page, /<title>([^<>]{4,96}) - WI Shipwrecks<\/title>/g)
  if (
    (page.match(/<title\b/gi) || []).length !== 1 ||
    !title ||
    !page.includes('<span class="title one">' + title + '</span>')
  )
    return
  const ship = /^([A-Za-z. '-]{3,70}) \(((?:1[5-9]|20)\d{2})\)$/.exec(title)
  const built = block(page, /<div class="f-data">Year Built: <span>(\d{4}) *<\/span><\/div>/g)
  if (
    !ship ||
    !exact(ship[1], brief.vessel) ||
    normalize(ship[1]).length < 4 ||
    ship[2] !== built ||
    Number(built) >= brief.year ||
    (page.match(/Final Voyage/gi) || []).length !== 1
  )
    return
  const history = block(
    page,
    /<div class="title one">Final Voyage<\/div>\s*<div class="spacer-orange"><\/div>\s*<br \/>((?:(?!<div|<\/div>)[\s\S]){35,5200})(?:<\/div>|<div class="clear" style="margin-bottom: 20px;">)/g,
  )
  if (!history || /<(?!\/?i>|br \/>|\/?b>)/i.test(history) || warning.test(history)) return
  const intro = history
    .replace(/^\s*(?:<br \/>\s*)*/, '')
    .trim()
    .split(/<br \/>/)[0]
    .slice(0, 900)
  const incident = normalize(intro.replace(/<\/?i>/g, ''))
  const name = normalize(brief.vessel)
  // Some winter losses give the date after the vessel. Only take a pointer
  // when the opening sentence names the subject and the fire together.
  const winter =
    /^The <i>([^<>]{3,70})<\/i> was wintering at the docks of [A-Za-z ]{3,95} when, on ([A-Z][a-z]{2,8} [1-9]\d?, ?\d{4}), it caught (?:on )?fire and was destroyed\.$/.exec(
      intro,
    )
  if (winter && exact(winter[1], ship[1]) && date(normalize(winter[2]))?.slice(0, 4) === String(brief.year))
    return { article: normalize(title + ' Final Voyage ' + incident) }
  if (
    !(' ' + incident + ' ').includes(' ' + name + ' ') ||
    !new RegExp('^([a-z]{3,9} \\d{1,2} ' + year + '|on [a-z]{3,9} \\d{1,2} ' + year + ')\\b').test(
      incident,
    ) ||
    date(incident)?.slice(0, 4) !== String(brief.year) ||
    !incident.includes(' ' + brief.year + ' ') ||
    !/\b(?:sank|went down|stranded|ran aground|wrecked|foundered|capsized|caught fire|collided|took on water|take on water)\b/.test(
      incident,
    ) ||
    /\b(?:did not|never|not actually|nearly|likely)\b/.test(incident)
  )
    return
  return { article: normalize(title + ' Final Voyage ' + incident) }
}

async function reopen(url) {
  // Both regexes cover the full URL. No query, fragments, search templates,
  // user endpoint, redirect target, arbitrary port or header can be supplied.
  if (!(sanctuaryPage(url) || voyagePage(url))) return
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
    headers: { Accept: 'text/html', 'User-Agent': 'EveryLostShip/2 (+https://everylostship.com)' },
  })
  if (
    res.status !== 200 ||
    res.redirected ||
    (res.url && res.url !== url) ||
    !/^text\/html\b/i.test(res.headers.get('content-type') || '') ||
    !res.body ||
    Number(res.headers.get('content-length')) > 180000
  ) {
    await res.body?.cancel()
    return
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(await readBytes(res.body, 180000))
}
export async function voyageReference(brief, url) {
  const page = await reopen(url).catch(() => null)
  return readFinalVoyage(brief, url, page)
}
export async function sanctuaryReceipt(ctx, brief, b) {
  const { check, digest } = ctx
  check(
    sanctuaryEligible(brief) && sanctuaryPage(b.url),
    'Use the exact NOAA Thunder Bay ship history page for an unambiguous catalog ship. If it does not fit, send one search outcome.',
  )
  const u = articleURL(ctx, b.url)
  const page = await reopen(u.href).catch(() => null)
  return sanctuaryReading(ctx, brief, u, page)
}
export async function revisitSanctuary(ctx, brief, url) {
  if (!sanctuaryEligible(brief) || !sanctuaryPage(url)) return
  const page = await reopen(url).catch(() => null)
  if (!page) return
  return { fresh: await sanctuaryReading(ctx, brief, new URL(url), page) }
}
async function sanctuaryReading(ctx, brief, u, page) {
  const { digest } = ctx
  const match = readSanctuary(brief, u.href, page)
  if (!match) return
  return {
    source: await digest(u.href),
    document: await digest(u.href + '/'),
    fingerprint: await digest(match.label),
    quote: await digest(match.label),
    content: await digest(match.work),
    series: 'noaa.gov',
    confidence: 'reading',
    event: 'sanctuary',
    method: 'thunderbay',
    version: 1,
    citation: u.href,
    archive: 'thunderbay.noaa.gov',
    sequences: sequences(match.label),
    overlap: sequences(match.paragraph, 4),
    claims: { 'sanctuary.date': match.printed },
    excerpt: 'NOAA · Wrecked · ' + match.printed,
  }
}
