// Publication context can veto a reading. It can never supply a missing
// name, event, date or water. The parser is streaming and does not execute
// scripts, load subresources or persist article text.
import { Parser } from 'htmlparser2'
import { normalize } from './evidence.js'
import { sequences } from './claims.js'
import { fold } from './open-sources.js'

const skip =
  /^(?:head|script|style|noscript|template|nav|form|svg|iframe|object|math|canvas|textarea|input|select|button|audio|video|dialog)$/
// Separate cells are never joined. A number of older editorial sites
// publish their only article paragraphs inside presentation tables.
const layout = (tag, attrs) =>
  tag === 'table' && attrs.class !== 'CS_Layout_Table' && !/^(?:presentation|none)$/i.test(attrs.role)
const embed =
  /^(?:q|blockquote|cite|aside|del|s|strike|code|pre|figure|figcaption|footer|address|samp|summary|details|kbd)$/
const boundary =
  /^(?:article|p|div|footer|header|aside|section|li|ol|ul|blockquote|body|main|figure|caption|h[1-6]|hr|br|dt|dd|table|tr|td|address|pre|form|nav|th|tfoot|thead|tbody)$/
const warningContainer = /^(?:header|aside|footer|div|section|p|small|h[1-6])$/
const credit =
  /(?:^|[^\p{L}])(?:reader[\s_-]*)?(?:comments?|replies|discussion|reader-response|feedback|suggestions?|contributions?|guestbook|menu|reviews?|related|responses?)(?:$|[^\p{L}])/iu
const invisible = (a) =>
  Object.hasOwn(a, 'hidden') ||
  Object.hasOwn(a, 'inert') ||
  /^true$/i.test(a['aria-hidden']) ||
  /(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|opacity\s*:\s*0(?:\D|$)|font-size\s*:\s*0(?:px|em|;|$))/i.test(
    (a.style || '').replace(/\/\*.*?\*\//gs, ''),
  ) ||
  /(?:^|\s)(?:hidden|visually-hidden|sr-only|screen-reader-text|d-none)(?:\s|$)/i.test(a.class)

// Keep non-paragraph editorial material as negative context only. Headings,
// credits and notes must not silently disappear between a quote and a warning.
export function publisherBlocks(html, movedTo) {
  if (typeof html !== 'string' || !html || html.length > 1500000) return
  const frames = [],
    blocks = [],
    canonical = [],
    excluded = []
  let body = false
  const reject = (text) => {
    if (text.trim()) excluded.push(text)
  }
  let parts = [],
    length = 0,
    eligible = false,
    blocked = false
  const flush = () => {
    if (parts.length) {
      const text = parts.join('').replace(/\s+/g, ' ').trim()
      if (text)
        blocks.push({
          text,
          eligible: eligible && !blocked,
          section: frames.at(-1)?.section,
          editorial: !!frames.at(-1)?.editorial,
        })
      parts = []
      length = 0
    }
  }
  let size = 0
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (++size > 65000 || frames.length > 512) throw Error('publisher markup exceeds bounds')
      if (tag === 'body') body = true
      if (
        movedTo &&
        tag === 'link' &&
        !body &&
        frames.at(-1)?.tag === 'head' &&
        /^canonical$/i.test(attrs.rel || '')
      )
        canonical.push(attrs.href)
      const parent = frames.at(-1)
      const ignore = !!parent?.ignore || skip.test(tag) || invisible(attrs)
      const restricted =
        ignore ||
        layout(tag, attrs) ||
        !!parent?.restricted ||
        embed.test(tag) ||
        credit.test([attrs.id, attrs.class, attrs.role].join(' '))
      const editorial = !restricted && (warningContainer.test(tag) || !!parent?.editorial)
      if (boundary.test(tag)) {
        if (tag === 'br' && parent?.paragraph) blocked = true
        flush()
        eligible = tag === 'p'
        blocked = !!restricted || tag === 'br'
      } else if (parent?.paragraph && (ignore || restricted)) blocked = true
      frames.push({
        section: /^(?:article|section|main|aside|footer|nav)$/.test(tag) ? size : parent?.section,
        ignore,
        restricted,
        editorial,
        tag,
        paragraph: tag === 'p' || (!boundary.test(tag) && !!parent?.paragraph),
      })
    },
    ontext(s) {
      if (frames.at(-1)?.ignore) {
        reject(s)
        return
      }
      if ((length += s.length) > 88000 || blocks.length > 3900) throw Error('publisher text exceeds bounds')
      parts.push(s)
    },
    oncomment: reject,
    onclosetag(tag) {
      if (!frames.length || frames.at(-1).tag !== tag) throw Error('ambiguous paragraph')
      if (boundary.test(tag)) {
        flush()
        eligible = false
        blocked = false
      }
      frames.pop()
    },
  })
  try {
    parser.end(html)
    flush()
  } catch {
    return
  }
  if (movedTo && (canonical.length !== 1 || canonical[0] !== movedTo)) return
  // Content removed from the DOM, including a struck quote or hidden block,
  // may also appear in a cached plain-text extraction. Only use this private
  // comparison to refuse a match. No missing words can be supplied by it.
  if (excluded.length) Object.defineProperty(blocks, 'excluded', { value: fold(excluded.join(' ')) })
  return blocks
}

// Keep the extractor's original block separation. Markdown URLs and titles
// cannot supply text. Structural lines, including bylines, are vetoes only.
export function providerBlocks(page) {
  if (typeof page !== 'string' || page.length > 80000) return
  const parts = page.split(/\r?\n(?:[ \t]*\r?\n)+/)
  if (parts.length > 3900) return
  const dirty =
    /<\/?(?:pre|code|del|blockquote|s|script|style|template|strike|aside|details|table)\b|<!--/i.test(page)
  let fenced = false
  return parts.map((p) => {
    const mark = /^[ \t]*(?:\x60{3,}|~{3,})/gm
    const fence = p.match(mark)?.length || 0
    const eligible =
      !/^(?: {4}|\t)/m.test(p) &&
      !fenced &&
      !fence &&
      !/^[ \t]*(?:[|#>]|\[|[-*] )/m.test(p) &&
      !/<\/?[a-z][^>\n]*>|~~|<!--|[\u202a-\u202e\u2066-\u2069]/i.test(p)
    if (fence % 2) fenced = !fenced
    return {
      text: fold(p.replace(/[\t ]+/g, ' ').replace(/\s+/g, ' ')).replace(/\]\(\S+\)/g, ']'),
      eligible: eligible && !dirty,
    }
  })
}
const dispatch =
  /\b(?:reprinted|reprints?|republished|republication|reproduced (?:here |from |by |with )|transcribed (?:from|by)|copied from|distributed by|redistributed by|syndicat\w*|reuters|associated press|ap news|united press(?: international)?|press association|canadian press|press trust of india|wire (?:story|service|report)|news service|dispatch (?:from|which)|dispatches from|an? dispatch (?:we|which)|(?:first|previously|also|originally) (?:published|printed|appeared)|(?:published|distributed|reproduced|used|provided|reprinted|included|adapted|translated|supplied|shared|republished) (?:by |with )?(?:kind |express |the )?permission|(?:adapted|excerpted|taken|copied|translated|printed|abstracted|abridged|reproduced|supplied|drawn|excerpt|extract|excerpts|quotation|report reprinted) from|quoted (?:from|in)|courtesy of (?:the )?(?:editors?|author|newspaper|press)|same (?:dispatch|dispatches|press account)|[a-z]+ wire story)\b/
const caution =
  /\b(?:misidentifi\w*|misidentification|mistaken\w*|misleading|retract\w*|retraction|withdrawal of (?:this |the )?(?:account|report|story)|(?:account|article|passage|statement|story|report|item|post|line|quotation|dispatch|version|storyline) (?:is |was |has been |had been )?(?:wrong|fabricated|made up|withdrawn|false|discredited|a fake|fake|unsubstantiated|inaccurate)|made up (?:the|this)|fake (?:story|news|report)|incorrect|correction|erratum|errata|falsified|fabricated|untrue|not true|not accurate|not factual|not correct|did not happen|never took place|invented|misdated|different (?:ship|vessel|boat|event|day|year)|same name|disproven|no such (?:ship|event)|retraction|false|disputed|hoax|debunk\w*|fiction\w*|school play|namesake\w*|hypothetical|proven wrong|unconfirmed|there is no evidence|readers? comments?|no evidence for|(?:incident|account|report|day|year|date|identification|stranding|grounding|sinking|paragraph|claim|story|time) (?:is |was |has been |had been )?(?:a mistake|inaccurate|incorrect|challenged|disputed|contested|refuted|denied|unverified|not accurate|cannot be verified|wrong|in doubt)|earlier (?:reference|account|dispatch|report|story|version)|made a mistake|withdrawn (?:article|story)|the following is untrue)\b/
// Test start-of-block credits separately before punctuation is lost.
const source =
  /^(?:source|original|credit|attribution|reproduction|dispatch|reprint|from|text|by arrangement with)\s*[:：]|(?:^|\n)\s*(?:by\s+)?(?:ap|upi|afp|aap)\b|\b(?:wire copy|news agency|reprint|by permission|published with permission|reproduced with permission|borrowed from|used with permission|as published in|as printed in)\b/i
const notice =
  /^(?:editor(?: s|s)? note |retraction |publisher s notice )?(?:the editors have withdrawn|we (?:hereby )?(?:withdraw|retract)) (?:this|the following|the above) (?:article|story|account|report)(?: in full)?$|^(?:this|the following|the above) (?:article|story|account|report) (?:has been|is|was) (?:formally )?(?:withdrawn|retracted)(?: in full)?$/
const issue = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g

export function articleBlocks(input) {
  if (!Array.isArray(input) || input.length > 3900) return
  let size = 0
  const blocks = []
  for (const element of input) {
    const text = typeof element === 'string' ? element : element?.text
    if (typeof text !== 'string' || (size += text.length) > 1500000) return
    const line = fold(text)
    if (!line) continue
    const words = normalize(line.replace(issue, ''))
    const creditLine = line.replace(/^[>*#_\s\-]+/, '')
    const art =
      /^(?:illustration|photograph|photo|image|graphic|picture|map|banner|painting|scan|portrait)\b/.test(
        words,
      )
    const wire =
      (!art || element?.eligible === true) &&
      (dispatch.test(words) ||
        source.test(creditLine) ||
        /^(?:by )?(?:the )?(?:associated press|reuters|agence france presse|press association|afp|upi|ap|aap)$/.test(
          words,
        ))
    const localCredit =
      !art &&
      /\b(?:source|dispatch|reprint|by arrangement with)\s*[:：]|(?:compiled|adapted|culled|copied|transcribed|obtained|quoted|condensed) (?:from|by)|\b(?:dispatch|transcript) (?:of|from|which)\b|\b(?:thanks to|compiled by|material from) (?:the )?researchers? (?:from|at|of|with)/i.test(
        line,
      )
    blocks.push({
      line,
      words,
      section: element?.section,
      editorial: element?.editorial === true,
      wire,
      bad:
        wire ||
        localCredit ||
        caution.test(words) ||
        notice.test(words) ||
        /\b(?:different|another) \w+ of that name\b/.test(words),
      eligible: typeof element === 'string' || element.eligible === true,
    })
  }
  return blocks
}

export function contextAt(blocks, i) {
  const nearby = blocks.slice(Math.max(0, i - 2), i + 3)
  const group = blocks[i]
  if (!group.eligible || nearby.some((e) => e.bad)) return false
  // The wire-service byline and publication notice may be in separate
  // page furniture. It cannot lend support by moving beyond the local text.
  if (blocks.some((b) => b.wire || notice.test(b.words))) return false
  return true
}

// Exact publisher notices on a complete page can get a dated observation.
// A quote about another withdrawal, a vague correction or an inaccessible
// page has no such effect. Bind the proof to the original sentence as well.
export function withdrawal(blocks, index) {
  const candidates = blocks.filter((b) => b.editorial && notice.test(b.words))
  const b = candidates[0]
  if (
    candidates.length !== 1 ||
    blocks[index]?.section !== b.section ||
    Math.abs(blocks.indexOf(b) - index) !== 1
  )
    return
  // An article containing a separate signed report may quote a withdrawal
  // which is local to that other report. Never act on page chrome alone.
  if (blocks.some((p, i) => i !== index && p.eligible && p.words.length >= 12 && p !== b)) return
  return b.words
}

// Compare a few nearby chains of words as well as the actual statement.
// Only vetoes, never proof of shared reporting or an inference of truth.
export function overlapFor(text, neighbors) {
  const result = new Set(JSON.parse(sequences(text, 4)))
  for (const words of neighbors || []) {
    for (const hash of JSON.parse(sequences(words, 11))) result.add(hash)
  }
  return JSON.stringify([...result])
}
