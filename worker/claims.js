// Interpret an already matched passage. Only the public value can supply a
// name, date, time or registry. Surrounding words can disqualify it.
import { normalize } from './evidence.js'
import { losses } from '../public/inventory.js'

const inventory = new Map(losses.map((c) => [c.id, c]))

const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const fullDate =
  /\b(?:(\d{1,2})(?:st|nd|rd|th)? (\w+)|([a-z]+) (\d{1,2})(?:st|nd|rd|th)?) ((?:1[5-9]|20)\d{2})\b/g
const events = {
  attack: /\b(?:attack\w*|torpedo\w*|bombed|air raid|missile strike)\b/,
  sinking: /\b(?:sink|sank|sunk|sinking|foundered|went down)\b/,
  grounding: /\b(?:grounding|grounded|stranded|aground|stranding)\b/,
  collision: /\b(?:collision|collided|rammed)\b/,
  fire: /\b(?:fire|burned|burnt|explosion|exploded)\b/,
  mine: /\b(?:mine|mined)\b/,
}
const pad = (n) => String(n).padStart(2, '0')
const uncertain =
  /\b(?:possibly|probably|perhaps|unconfirmed|alleged|apparently|believed|might|could|may have|uncertain|unknown|if|rumou?red|doubt\w*)\b/
const negative = /\b(?:not|never|failed|unable|unsuccessful|without|didn t|couldn t|wasn t)\b/
export function date(text) {
  const matches = [...text.matchAll(fullDate)]
  if (matches.length !== 1) return
  const [, a, b, c, d, y] = matches[0]
  const word = b || c
  if (
    !/^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/.test(
      word,
    )
  )
    return
  const day = Number(a || d)
  const month = months.indexOf(word.slice(0, 3))
  const stamp = new Date(Date.UTC(Number(y), month, day))
  if (stamp.getUTCMonth() !== month || stamp > new Date()) return
  return [y, pad(month + 1), pad(day)].join('-')
}
function onlyEvent(context) {
  const kinds = Object.keys(events).filter((key) => events[key].test(context))
  return kinds.length === 1 ? kinds[0] : undefined
}
function clock(value) {
  const times = [
    ...value.toLowerCase().matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*(?:([ap])\.?\s?m\.?)?\b/g),
  ]
  if (times.length !== 1) return
  const [, h, m, amPm] = times[0]
  const late = /\b(?:evening|afternoon|night)\b/i.test(value)
  const early = /\bmorning\b/i.test(value)
  if ((late && early) || (late && amPm === 'a') || (early && amPm === 'p')) return
  const suffix = amPm || (late ? 'p' : early ? 'a' : '')
  if (!suffix && +h <= 12 && !h.startsWith('0') && !/\b(?:hours?|hrs?|utc|gmt)\b/i.test(value)) return
  if (suffix && (+h > 12 || +h === 0)) return
  const hour = suffix ? (+h % 12) + (suffix === 'p' ? 12 : 0) : +h
  return pad(hour) + ':' + m
}

const flags = {
  GB: 'british|uk|united kingdom|great britain',
  US: 'american|usa|united states',
  PA: 'panamanian|panama',
  GR: 'greek|greece',
  NO: 'norwegian|norway',
  DE: 'german|germany',
  FR: 'french|france',
  SE: 'swedish|sweden',
  NL: 'dutch|netherlands',
  IE: 'irish|ireland',
  IT: 'italian|italy',
  LR: 'liberian|liberia',
  MT: 'maltese|malta',
  CA: 'canadian|canada',
  DK: 'danish|denmark',
  CY: 'cypriot|cyprus',
  BE: 'belgian|belgium',
  FI: 'finnish|finland',
  JP: 'japanese|japan',
  AU: 'australian|australia',
  NZ: 'new zealand',
  ES: 'spanish|spain',
  TR: 'turkish|turkey',
  AR: 'argentine|argentina',
  EE: 'estonian|estonia',
  LV: 'latvian|latvia',
  BR: 'brazilian|brazil',
  EG: 'egyptian|egypt',
  CN: 'chinese|china',
  DO: 'dominican republic',
  LB: 'lebanese|lebanon',
}
const flagTerms = Object.entries(flags).map(([code, names]) => [code, new RegExp('\\b(?:' + names + ')\\b')])
function flag(text) {
  if (
    !/\b(?:flag|flagged|registry|registered under)\b/.test(text) ||
    /\b(?:owner|owned|previously|former|changed|transfer\w*)\b/.test(text)
  )
    return
  const countries = flagTerms.filter(([, re]) => re.test(text))
  return countries.length === 1 ? countries[0][0] : undefined
}
function vessel(text) {
  const name = text.replace(/^(?:s s|m v|ss|mv|hms|rms|uss|hmas|hmcs|sv|fv|mfv|hmt|hmhs) /, '')
  if (
    !/^[\p{L}][\p{L}\p{M} ]{2,39}$/u.test(name) ||
    /\b(?:possible|unidentified|steamship|sank|sunk|ship|vessel|collision|known as|or)\b/.test(name)
  )
    return
  return name
}

// Use a short allowlist between a named vessel and the event attributed to it.
// A second name or an intervening clause is enough to keep the match private.
function connects(b, task) {
  const { field, value, excerpt } = b
  const anchor = normalize(b.anchor || '')
  const context = ' ' + normalize(excerpt) + ' '
  const text = normalize(value)
  const loss = inventory.get(task.ship)
  if (field === 'vessel' && loss) {
    // A named collision partner or route in the inventory cannot identify
    // the missing vessel. A weight of cargo cannot identify gross tonnage.
    const name = vessel(text)
    if (!name || loss.anchors.some((a) => vessel(normalize(a)) === name)) return false
    if (/^\d+(?: \d+)?$/.test(anchor)) {
      const units = loss.details.some((d) => normalize(d) === anchor + ' gross tons')
        ? '(?:gross tons?|gross tonnage|grt|gr tons?)'
        : '(?:m|metres?|meters?)'
      if (!new RegExp(' ' + anchor + ' ' + units + ' ').test(context)) return false
    }
  }
  if (!anchor) return true
  const after = context.split(' ' + anchor + ' ')
  if (after.length !== 2) return false
  const subject = after[1]
  if (
    task.topic === 'refloat' &&
    field === 'answer' &&
    /\b(?:re ?floated|got back afloat|back afloat|towed off|freed from the reef|returned to service)\b/.test(
      text,
    )
  ) {
    return /^(?:(?:was|had|been|is|has|then|later|subsequently|eventually|successfully|finally|never|not|again) ){0,5}(?:re ?floated|got back afloat|back afloat|towed off|freed from the reef|returned to service)\b/.test(
      subject,
    )
  }
  if (
    task.topic === 'date' &&
    (field === 'answer' || field === 'attack' || field === 'sinking') &&
    date(text)
  ) {
    const event = onlyEvent(text) || onlyEvent(context)
    if (event) {
      const predicate = subject.replace(
        /^(?:(?:was|had|been|then|first|last|later|subsequently|finally|also) ){0,5}/,
        '',
      )
      return events[event].exec(predicate)?.index === 0 && date(context) === date(text)
    }
  }
  if (task.topic === 'collision' && field === 'answer' && vessel(text)) {
    return ['collision with', 'collided with', 'rammed by', 'struck by'].some((p) =>
      context.includes(' ' + p + ' ' + text + ' '),
    )
      ? /^(?:was |in |was in |had a |was in a )?(?:collision with|collided with|rammed by|struck by) /.test(
          subject,
        )
      : true
  }
  if (task.topic === 'registry' && field === 'answer' && flag(text)) {
    const name = flagTerms.find(([code]) => code === flag(text))[1]
    const candidate = subject.replace(
      /^(?:(?:was|had|been|is|then|flew|flying|the|under|registered|flag|of|flagged|with|a|an) ){0,6}/,
      '',
    )
    return name.exec(candidate)?.index === 0 || after[0].endsWith(' ' + text) || after[0] === text
  }
  if (task.topic === 'ss-justicia-1918' && field === 'answer') {
    return (
      /^(?:was )?(?:taken in tow|towed|taken under tow) by (?:the )?(?:tug )?sonia\b/.test(subject) ||
      (/\bsonia took$/.test(after[0]) && /^in tow\b/.test(subject)) ||
      /\bsonia towed$/.test(after[0])
    )
  }
  if (task.topic === 'build' && field === 'built') {
    return new RegExp('^(?:was |originally )?(?:built|constructed) (?:in )?' + text + ' ').test(subject)
  }
  if (
    task.topic === 'tow' &&
    task.ship === 'w:falmouth-1916-62f182a5f09c' &&
    field === 'answer' &&
    clock(value)
  ) {
    // A time for a torpedo strike or for losing a tow is not a start time.
    return (
      /^(?:was )?(?:first )?taken (?:in|under) tow\b/.test(subject) ||
      (/\b(?:tug|tugs)(?: [a-z]+)? took$/.test(after[0]) && /^(?:in|under) tow\b/.test(subject))
    )
  }
  return true
}

// Ambiguous phrases remain visible evidence. They can neither supply a
// conflicting value nor make a claim independently reproducible.
export function classify(b, task) {
  const { field, value, excerpt } = b
  const { topic, ship } = task
  const text = normalize(value),
    context = normalize(excerpt)
  const hint = { claim_type: 'unclassified', claim_value: text, is_main: 0 }
  const typed = (type, value, main = false) =>
    value ? { claim_type: type, claim_value: value, is_main: Number(main) } : hint
  if (!connects(b, task) || uncertain.test(context)) return hint
  if (field === 'answer' && topic === 'refloat') {
    // An unsuccessful attempt, a delay, or salvaging part of the hull says
    // nothing conclusive about whether the whole vessel got back afloat.
    if (
      /\b(?:section|bow|stern|part|temporarily|try|attempt\w*|plans?|proposed|hopes?|efforts?|would|might|will|to be)\b/.test(
        context,
      )
    )
      return hint
    if (
      /(?:^| )(?:(?:was |were )?not re ?floated|never (?:was )?(?:re ?floated|freed|raised|returned to service)|was never (?:re ?floated|freed|raised)|never got back afloat)\b/.test(
        text,
      ) &&
      !/\b(?:until|yet|then|later|eventually|initially|before|after|during|that|first)\b/.test(context)
    )
      return typed('refloat', 'no', true)
    if (
      !negative.test(context) &&
      /\b(?:re ?floated|got back afloat|back afloat|towed off|freed from the reef|returned to service)\b/.test(
        text,
      )
    )
      return typed('refloat', 'yes', true)
    return hint
  }
  if (negative.test(context)) return hint
  if (field === 'vessel' || field === 'alias')
    return typed(
      field,
      vessel(text),
      field === 'vessel' && (topic === 'identity' || ship?.startsWith('loss-')),
    )
  if (field === 'built' && topic === 'build') return typed('built', value, true)
  if (['built', 'lost', 'number', 'length', 'tons'].includes(field))
    return typed(field, field === 'length' ? String(Number(value)) : value)
  if (
    field === 'attack' ||
    field === 'sinking' ||
    (field === 'answer' && ['date', 'incident'].includes(topic))
  ) {
    const day = date(text)
    // A date-only quote needs one clear event and one date in its context.
    // A passage may include both attack and loss if the public answer quotes
    // the specific event as well as its date.
    const event = onlyEvent(text) || (date(context) === day && onlyEvent(context))
    if (
      !event ||
      !day ||
      (field !== 'answer' && field !== event) ||
      /\b(?:published|reported on|report dated|news received)\b/.test(context)
    )
      return hint
    const asked = onlyEvent(normalize((task.question || task.title || '').split('?')[0]))
    return typed(event, day, topic === 'date' && (!asked || event === asked))
  }
  if (field !== 'answer') return hint
  if (
    topic === 'registry' &&
    /\b(?:flag|registered under)\b/.test(normalize(task.question || task.title || 'flag'))
  )
    return typed('flag', flag(text), true)
  if (
    ((topic === 'ss-justicia-1918' && /\bsonia\b/.test(context)) ||
      (topic === 'tow' && ship === 'w:falmouth-1916-62f182a5f09c' && b.anchor)) &&
    /\b(?:tow|towing|towed)\b/.test(context) &&
    clock(value) === clock(excerpt) &&
    !/\b(?:torpedoed|attack|struck|sank|parted|broke|lost|second|another|again|until)\b/.test(context)
  )
    return typed('tow_time', clock(value), true)
  if (
    topic === 'collision' &&
    ['collision with', 'collided with', 'rammed by', 'struck by'].some((p) =>
      (' ' + context + ' ').includes(' ' + p + ' ' + text + ' '),
    )
  )
    return typed('collision_partner', vessel(text), true)
  return hint
}

// Recognize the publisher of specific record series, not the site hosting
// them. A general archive, catalog, newspaper or museum essay is insufficient.
// Duplicated wording is checked separately in claim_progress.
const originalSeries = {
  'www.thegazette.co.uk': 'The Gazette',
  'hansard.parliament.uk': 'UK Parliament',
  'api.parliament.uk': 'UK Parliament',
  'www.oireachtas.ie': 'Irish Parliament',
  'www.courtlistener.com': 'Court opinions',
  'cestat.gov.in': 'Indian customs appellate tribunal',
  'www.brasilmergulho.com': 'Brazilian Maritime Tribunal',
  'www.ntsb.gov': 'US National Transportation Safety Board',
  'www.dco.uscg.mil': 'US Coast Guard',
  'www.titanicinquiry.org': 'Inquiry testimony',
  'history.state.gov': 'US State Department',
}
export function sourceOrigin(b, result) {
  if (
    result.isReprint ||
    /\b(?:reprint\w*|copied|syndicat\w*|transcrib\w*|reproduc\w*|quot(?:ing|ed|es)|excerpt from|according to|original report|press association|reuters|associated press|united press|lloyd s list)\b/.test(
      normalize(b.excerpt),
    )
  )
    return null
  const { hostname, pathname } = new URL(result.record)
  if (hostname === 'archive.org' && pathname.startsWith('/download/HECCR1890/')) return 'Lloyd’s Register'
  if (hostname === 'heritage.lrfoundation.org.uk' && pathname.startsWith('/collections/archive/'))
    return 'Lloyd’s Register'
  return Object.hasOwn(originalSeries, hostname) ? originalSeries[hostname] : null
}

// Shared six-word sequences can indicate a copied passage even when two
// quotations start or stop at different places. These fingerprints are only
// a veto. A hash collision can never create corroboration. Never expose them.
export function sequences(passage, width = 6) {
  const words = normalize(passage).split(' ')
  return JSON.stringify(
    words.slice(width - 1).map((_, i) => {
      let hash = 0
      for (const c of words.slice(i, i + width).join(' ')) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) | 0
      return hash
    }),
  )
}
export function claimStatement(q, id, at, b, task, result) {
  if (!connects(b, task))
    return q(
      "UPDATE evidence SET state='connection missing' WHERE id=? AND state='text matched' AND EXISTS(SELECT 1 FROM work WHERE id=? AND finished=?)",
      id,
      id,
      at,
    )
  const { claim_type, claim_value, is_main } = classify(b, task)
  return q(
    `INSERT OR IGNORE INTO claim_details(id,claim_type,claim_value,is_main,origin,sequences,citation)
       SELECT e.id,?,?,?,?,?,? FROM evidence e JOIN work w ON w.id=e.id
       WHERE e.id=? AND w.finished=? AND e.state='text matched'`,
    claim_type,
    claim_value,
    is_main,
    sourceOrigin(b, result),
    sequences(b.excerpt),
    result.citation || null,
    id,
    at,
  )
}
