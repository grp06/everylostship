// Local reading suggestions. Offsets always refer to the original words, even
// when punctuation, whitespace or the order of cells is normalized for matching.
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const month = /(?:jan(?:uary|y)?|feb(?:ruary|y)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?/.source
const day = /(\d{1,2})(st|nd|rd|th)?/.source
const calendar = new RegExp(
  String.raw`\b(?:(\d{4})-(\d\d)-(\d\d)|(?:${day} (?:day )?(?:of )?(${month})|(${month}) ${day})(?:,? (\d{4}))?)(?![\w-])`, 'gi',
)

function iso(match, year) {
  const [, y, m, d, first, a, left, right, last, b, printed] = match
  const yyyy = Number(y || printed || year)
  const mm = m ? +m : months.indexOf((left || right).slice(0, 3).toLowerCase()) + 1
  const dd = +(d || first || last)
  const suffix = dd > 10 && dd < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[dd % 10] || 'th'
  if ((a || b || suffix).toLowerCase() !== suffix || !(yyyy >= 1000 && yyyy <= 9999)) return
  if (mm < 1 || mm > 12 || dd < 1 || dd > new Date(Date.UTC(yyyy, mm, 0)).getUTCDate()) return
  return [yyyy, mm, dd].map(n => String(n).padStart(2, '0')).join('-')
}

const kinds = /\b(?:steam ship|steamship|steamer|steam vessel|steam tug|screw steamship|screw steamer|paddle steamer|motor ship|motorship|motor vessel|cargo ship|cargo vessel|sailing vessel|sailing ship|steam schooner|steam trawler|steam yacht|fishing vessel|fishing boat|fishing trawler|schooner|brigantine|brig|barquentine|barkentine|barque|bark|sloop|ketch|cutter|trawler|tanker|collier|freighter|liner|tugboat|tug|yacht|ferry|barge|lugger|smack|corvette|frigate|destroyer|cruiser|submarine|ship|vessel)\b/i
const prefixes = /\b(?:s\.? ?s|m[./]? ?[vs]|h\.?m\.?s|u\.?s\.?s|r\.?m\.?s)\.?(?= )/i
const flags = /\b(?:British|English|Scottish|Irish|Norwegian|Swedish|Danish|Finnish|German|Dutch|French|Greek|Spanish|Portuguese|Italian|Austrian|Belgian|Russian|American|Canadian|Australian|Japanese|Chinese|Panamanian|Liberian|Brazilian|Chilean|Turkish|Icelandic|New Zealand)\b/i
const number = /(?:[1-9]\d{0,2}(?:,\d{3}){1,2}|[1-9]\d{0,7})(?:\.\d{1,2})?/.source
const tonnage = new RegExp(String.raw`(?<![\d.,-])\b(?:${number}) (?:tons? )?(gross|net|grt|nrt)\b|\b(gross|net) (?:(?:register )?(?:tons?|tonnage)(?: of| was|:)? )?(${number})(?![\d.,]\d)\b`, 'gi')
const events = {
  sinking: /sank|sunk|foundered|went down|went to the bottom/,
  grounding: /ran (?:aground|ashore)|went (?:aground|ashore)|grounded|stranded|struck (?:a |the )?(?:reef|rocks?|shoal)|driven (?:ashore|aground|on(?:to)? (?:the )?rocks)/,
  collision: /collided|came into collision|was in collision|was run down/,
  fire: /caught fire|took fire|burnt(?: out| to the waterline)?|burned(?: out| to the waterline)?|was destroyed by fire/,
  abandonment: /(?:was |were |been )?abandoned/,
  loss: /(?:was |became |been )?(?:lost|wrecked|a total loss)/,
}
const event = new RegExp('\\b(?:' + Object.values(events).map(r => r.source).join('|') + ')\\b', 'gi')
const eventField = word => Object.keys(events).find(key => events[key].test(word.toLowerCase()))
const doubtful = /[?]|\b(?:no|not|never|neither|nor|without|failed|den(?:y|ied|ies|ial)|untrue|false|incorrect|mistaken|disputed|contradicted|debunked|retracted|unconfirmed|unverified|rumou?rs?|rumou?red|alleg\w+|perhaps|possibly|possible|probably|presumed|believed|feared|thought|apparently|supposed\w*|reportedly|may have|might|could|would|if|uncertain|unclear|unknown|doubt\w*|avoided|nearly|almost|narrowly|fiction\w*|replica|model|hoax|or|between|circa|about|approximately|around|prior to|before|by the time|unsubstantiated|inaccurate|mistake|refuted|corrected|erroneous|unfounded|seems?|appears?|likely|suspected|presumably|reputed|said to|understood to|believe|fear that|escaped)\b/i

// Read a bounded proper name, preserving the source spelling. Stop before
// all-caps verbs and prepositions, common in newspaper notices.
const stop = /^(?:the|a|an|and|but|was|were|has|had|is|on|in|off|near|at|by|for|to|from|bound|with|of|which|when|while|ran|went|sank|sunk|stranded|wrecked|foundered|grounded|collided|lost|caught|burnt|abandoned|sailed|left|carrying|gross|net|tons?|master|captain|crew|she|it|he|her|this|that|during|then|later|reported|rescued|unknown|many|founders|sinks|reports|arrives|sails|burns|collides|wrecks|rescues|missing)$/i
function proper(s) {
  const parts = []
  for (const word of s.trim().split(' ', 8)) {
    const part = word.match(/^(?:[\p{Lu}\p{Lt}][\p{L}\p{M}'’-]*\.?|\d{1,3})(?=$|[,;:!."()])/u)?.[0]
    if (!part || stop.test(part) || (!parts.length && /^\d/.test(part))) break
    parts.push(part)
    if (part !== word || (part.endsWith('.') && !/^(?:St|Mt|[A-Z])\.$/i.test(part))) break
  }
  const value = parts.join(' ').replace(/\.$/, '')
  if (value.length > 1 && value.length <= 80 && parts.length < 8) return value
}

function vesselName(text) {
  const first = proper(text)
  if (!first) return
  // Ordinary ports of registry ("Rose of Hull") are separate from names.
  const extra = text.slice(first.length).match(/^ of (?:the )?(.+)/i)
  if (extra && /^(?:Queen|King|Prince|Princess|Duke|Duchess|Earl|City|Isle|Star|Pride|Lady|Empress|Maid|Lord)$/i.test(first)) {
    const last = proper(extra[1])
    if (last) return text.slice(0, text.length - extra[1].length + last.length)
  }
  return first
}

function place(s) {
  const text = s.replace(/^(?:the )?(?:(?:coast|port|mouth) of )?/i, '')
  const name = proper(text)
  if (!name || /^(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Board|Fire|Full|Midnight|January|February|March|April|May|June|July|August|September|October|November|December)$/i.test(name)) return
  if (/^(?:Gulf|Bay|Strait[s]?|Firth|Isle|Sea|Cape|Channel|Sound|Lake|Bight)$/i.test(name)) {
    const rest = text.slice(name.length).match(/^ of (?:the )?(.+)/i)
    const next = rest && proper(rest[1])
    return next ? name + ' of ' + next : undefined
  }
  return name
}

function route(s, emit) {
  const pair = /\b(?:from|left|departed) (.{1,72}?) (?:bound )?(?:to|for) (.+)/i.exec(s)
  if (pair) {
    const from = place(pair[1]), to = place(pair[2])
    if (from && to && pair[1].replace(/,$/, '') === from) {
      emit('voyage.origin', from)
      emit('voyage.destination', to)
    }
  } else {
    const dest = /\b(?:bound|sailed|sailing|destined|departed) (?:for|to) (.+)/i.exec(s)
    const origin = /\b(?:sailed|sailing|departed|bound|out) from (.+)/i.exec(s)
    if (dest) emit('voyage.destination', place(dest[1]))
    if (origin) emit('voyage.origin', place(origin[1]))
  }
}

const marker = new RegExp(kinds.source + '|' + prefixes.source, 'gi')
function identity(s, hints) {
  const names = []
  for (const m of s.matchAll(marker)) {
    const after = s.slice(m.index + m[0].length).replace(/^\s+(?:named |called )?/i, '')
    const name = vesselName(after)
    if (!name || /^[!?][a-z]/i.test(after.slice(name.length)) || kinds.test(name) || prefixes.test(name + ' ')) continue
    const flag = s.slice(0, m.index).match(new RegExp(flags.source + '(?:-flagged)? $', 'i'))?.[0]
    names.push({ name, start: m.index - (flag?.length || 0), end: s.length - after.length + name.length,
      kind: kinds.test(m[0]) ? m[0] : null, flag: flag?.replace(/(?:-flagged)? $/i, '') })
  }
  if (names.length) return names
  // A hint can disambiguate a printed bare name, never supply missing text.
  const lead = s.replace(/^(?:(?:on |at \d{3,4} on )?(?:the )?#\d+,? )?(?:the )?/i, '')
  const name = vesselName(lead)
  if (!name) return []
  const end = s.length - lead.length + name.length
  const tail = s.slice(end)
  const hinted = hints.has(name.toLowerCase()) && (tail.match(event) || kinds.test(tail) ||
    /\b(?:sailed|bound|tons?|gross|net|voyage|flag|grt|nrt)\b/i.test(tail))
  if (!hinted && !/^(?:,? (?:was |had |has )?(?:sank|foundered|sunk|ran aground|went ashore|was wrecked|collided with|stranded)\b|,? (?:a |an |was a |was an )?\w* ?(?:steamer|steamship|schooner|barque|brig|ship|vessel)\b)/i.test(tail)) return []
  return [{ name, start: end - name.length, end }]
}

function casualty(s, emit, collision) {
  const hits = [...s.matchAll(event)]
  if (hits.length > 8) return
  for (const [i, hit] of hits.entries()) {
    const field = eventField(hit[0])
    if (hit.index < s.indexOf('@')) continue
    if (collision && field !== 'collision') continue
    const before = s.slice(i ? hits[i - 1].index + hits[i - 1][0].length : 0, hit.index)
    const after = s.slice(hit.index + hit[0].length, hits[i + 1]?.index)
      .replace(/^ by (?:her |the |its )?crew\b/i, '')
    if (/\b(?:latter|former|other|passengers|master|crew|cargo|boats?|lifeboats?|men) (?:was |were |had )?$/i.test(before)) continue
    if (/^(?:lost|abandoned|sank|burned|burnt|wrecked|grounded|stranded)$/i.test(hit[0]) &&
        /^ (?!on\b|at\b|off\b|in\b|near\b|and\b|by\b|during\b|with\b|#|the following day\b)/i.test(after)) continue
    if (/^ (?:from|sight|contact|her|his|their|a |another|the |all |one |two |three |\d+ |in (?:an? (?:auction|election|game|race|contest)|the (?:auction|election)))/i.test(after) && field !== 'collision') continue
    const tail = after.split(/\b(?:and|but|then|after|while|when|following|during|was|were|had|has|reported|rescued|arrived|reached|died|opened|held|saved|landed|sailed|departed|left|bound|towed|refloated|raised|discovered|found|recovered|published|survivors|crew|passengers|master|inquiry|rescue|salvage|cargo|from|en route|according)\b/i)[0]
    for (const prep of tail.matchAll(/\b(?:off|near|in|at|on|outside|alongside) /gi)) {
      const area = place(tail.slice(prep.index + prep[0].length))
      if (area) {
        emit('incident.area', area)
        break
      }
    }
    // A leading day may cross the subject and its description, but never
    // a report, departure, rescue or another incident.
    const leading = before.match(/(?:^|@,? (?:was )?|\b(?:and|then|but) )(?:at [\d:.]+ (?:[ap]\.m\. )?)?(?:on )?(?:the )?#(\d+)\b/i)
    const trailing = tail.match(/(?:^|[, ])(?:(?:on|dated) )?(?:the )?#(\d+)\b/i)
    if (leading && trailing && !/\b(?:sailed|arrived|departed|left|reported|rescued)\b/i.test(before)) continue
    if (trailing && /#\d+.*#\d+/.test(tail)) continue
    if (trailing && !/\b(?:by$|until|since|to|as of|from)\b|\d[-–]/i.test(tail.slice(0, trailing.index))) {
      emit(field + '.date', +trailing[1])
    } else if (!trailing && leading && !/\b(?:reported|stated|announced|heard|learned|received|said|reached|news|rescued|left|sailed|departed|arrived|seen|sighted|registered|built|launched|opened|held|dated|published|discovered|found|inquiry|crew|passengers|captain|when|while|had|and|then|later|yesterday|previously)\b/i.test(before.slice(leading.index + leading[0].length)
        .replace(/\b(?:gross|net)(?: tons?)? and [\d,.]+ (?:tons? )?(?:gross|net)\b/i, '')
        .replace(/\bwhen she $/i, ''))) {
      emit(field + '.date', +leading[1])
    }
  }
}

// Convert an explicit finding into the same event form as a direct verb.
// A heading such as "Inquiry into the loss of ..." alone supplies no day.
function finding(head, body) {
  const noun = /\b(loss|sinking|stranding|grounding|abandonment|fire) (?:of|aboard|on board) (?:the )?$/i.exec(head)
  const occurred = /^ (?:occurred|took place|happened|broke out)\b/i.exec(body)
  if (!noun || !occurred) return head + '@' + body
  const verbs = {
    loss: 'was lost', sinking: 'sank', stranding: 'stranded', grounding: 'grounded',
    abandonment: 'was abandoned', fire: 'caught fire',
  }
  return '@ ' + verbs[noun[1].toLowerCase()] + body.slice(occurred[0].length)
}

function prose(raw, hints, add, previous) {
  if (doubtful.test(raw) || /[#@]|\d\s*[-–/]\s*\d{1,2}\b(?!-)/.test(raw.replace(/\b\d{4}-\d\d-\d\d\b/g, ''))) return
  const dates = []
  const s = raw.replace(calendar, (...args) => '#' + (dates.push(iso(args)) - 1))
  const names = identity(s, hints)
  const reference = previous && s.match(/^(?:she|the vessel|the ship)\b/i)
  if (reference && !names.length) names.push({ name: previous, start: 0, end: reference[0].length })
  if (!names.length) return
  const { name, start, end, kind, flag } = names[0]
  const head = s.slice(0, start), body = s.slice(end)
  if (/\b(?:crew|passengers|master|captain|survivors|wreck|remains|lifeboat|boats?|boatswain) (?:of|from|aboard) (?:the )?$/i.test(head)) return
  const collision = names.length === 2 && /\b(?:collided with|in collision with|run down by) (?:the )?$/i.test(s.slice(end, names[1].start))
  if ((names.length > 1 && !collision) || /^ (?:and|or) (?:the )?\p{Lu}/u.test(body)) return
  const emit = (field, value) => add(name, field, typeof value === 'number' ? dates[value] : value)
  const detail = body.match(/^(?:, | was | is )(?:an? )?([^,]{1,50})/i)?.[1] || ''
  const description = detail.match(new RegExp('^(?:' + flags.source + ' )?' + kinds.source, 'i'))?.[0]
  const craft = kind || description?.match(kinds)?.[0]
  if (!reference) emit('vessel.name', name)
  if (craft && !/^(?:vessel|ship)$/i.test(craft)) emit('vessel.kind', craft.toLowerCase())
  const own = collision ? s.slice(0, names[1].start) : s
  emit('vessel.flag', flag || description?.match(flags)?.[0] ||
    own.match(new RegExp('(?:under|flying) (?:the )?(' + flags.source + ') flag', 'i'))?.[1])
  for (const m of own.matchAll(tonnage)) {
    const key = /^g/i.test(m[1] || m[2]) ? 'gross' : 'net'
    emit('tonnage.' + key, (m[3] || m[0].split(' ')[0]).replaceAll(',', ''))
  }
  route(own, emit)
  const introductory = body.split(event, 1)[0].replace(/\b(?:when she|while (?:bound|sailing|on a voyage))\b/i, '')
  if (/\b(?:rescued|assisted|towed|saw|sighted|reported|picked up|survivors of|crew of|when|while)\b/i.test(introductory)) return
  // Only the mutual collision is unambiguous once a second vessel appears.
  const statement = collision ? s.slice(end, names[1].start) + '@' + s.slice(names[1].end) : body
  casualty(finding(head, statement), emit, collision || /\b(?:collided|in collision) with\b/i.test(body))
  return !reference && !collision && !/\b(?:collision|collided|captain|rescued|crew of|another|other vessel|assisted)\b/i.test(s) ? name : null
}

const columns = {
  name: /^(?:vessel'?s? ?name|name|ship'?s? ?name)$/,
  gross: /^gross(?: register)?(?: tons?)?$/, net: /^net(?: register)?(?: tons?)?$/,
  kind: /^(?:type|description|rig|kind|class)$/, flag: /^(?:flag|country|nationality)$/,
  voyage: /^(?:voyage|route)$/, origin: /^(?:from|origin)$/, destination: /^(?:to|destination)$/,
  area: /^(?:circumstances(?: and place)?|location|position|place(?: of loss)?|area|where)$/,
  date: /^date(?: of (?:loss|wreck|sinking|collision|grounding|fire|abandonment))?$/,
  ignore: /^(?:cargo|no|number|official|year|built|master|owner|remarks|registry)$/,
}
const classes = {
  foundered: 'sinking', sunk: 'sinking', sinking: 'sinking', sank: 'sinking',
  collision: 'collision', collisions: 'collision', burnt: 'fire', burned: 'fire', fire: 'fire',
  abandoned: 'abandonment', abandonment: 'abandonment', stranded: 'grounding', grounding: 'grounding',
  wrecked: 'loss', wreck: 'loss', loss: 'loss', losses: 'loss',
}
const join = row => row.map(w => w.text).join(' ')
const clean = s => s.toLowerCase().replace(/[.:'’(),]/g, '').trim()

function tableRow(row, layout, add) {
  const cells = {}
  for (const word of row) {
    const nearest = layout.headers.reduce((a, b) => Math.abs(word.x - a.x) <= Math.abs(word.x - b.x) ? a : b)
    if (nearest.key !== 'ignore') (cells[nearest.key] ??= []).push(word.text)
  }
  const cell = key => (cells[key] || []).join(' ').replace(/^[|. ]+|[|. ]+$/g, '')
  const name = cell('name').replace(/^\d+ /, '').replace(/^(?:S\.?S\.?|M\.?V\.?|H\.?M\.?S\.?) /i, '')
  if (name.length > 80 || !/^\p{Lu}[\p{L}\p{M}.'’ -]*[\p{L}\d.]$/u.test(name) || stop.test(name) || /^(?:name|total|continued|vessel)$/i.test(name)) return
  const date = cell('date'), area = cell('area')
  const tons = key => new RegExp('^' + number + '$').test(cell(key)) && cell(key).replaceAll(',', '')
  if (!date && !area && !tons('gross') && !tons('net')) return
  const emit = (key, value) => add(name, key, value)
  emit('vessel.name', name)
  for (const key of ['gross', 'net']) emit('tonnage.' + key, tons(key))
  const craft = cell('kind').match(kinds)?.[0]
  if (craft) emit('vessel.kind', craft.toLowerCase())
  const flag = cell('flag')
  if (/^\p{Lu}[\p{L}. -]{1,31}$/u.test(flag) && !stop.test(flag)) emit('vessel.flag', flag)
  const voyage = cell('voyage')
  if (voyage && !doubtful.test(voyage)) route(voyage.replace(/^(?!from )/i, 'from '), emit)
  for (const key of ['origin', 'destination']) {
    if (cell(key) && place(cell(key)) === cell(key)) emit('voyage.' + key, cell(key))
  }
  if (doubtful.test(area)) return
  const hits = [...area.matchAll(event)]
  const location = area.replace(new RegExp('^' + event.source + ' ', 'i'), '').replace(/^(?:off|at|near|in|on) /i, '')
  if (location !== area || layout.place) emit('incident.area', place(location))
  const printed = date.replace(/^(\d{1,2}(?:st|nd|rd|th))(?=[a-z])/i, '$1 ')
  const day = printed.matchAll(calendar).next().value
  if (!day || day[0] !== printed || hits.length > 1) return
  const action = hits.length ? eventField(hits[0][0]) : null
  if (action && layout.field && layout.field !== 'loss' && action !== layout.field) return
  const field = action || layout.field
  if (field) emit(field + '.date', iso(day, layout.year))
}

// Group by baseline in reading order. A new heading resets the old layout.
// Header centres define the columns, so scans need no edition-specific scale.
function tables(words, collect) {
  if (!words.some(w => /^date\b/i.test(w.text))) return false
  const rows = []
  for (const w of words) {
    if (!w.box) return false
    const [l, t, r, b] = w.box
    const y = (t + b) / 2
    let row = rows.at(-1)
    if (!row || Math.abs(y - row[0].y) > Math.min(b - t, row[0].h) * 0.6) rows.push(row = [])
    row.push({ ...w, x: (l + r) / 2, y, h: b - t })
  }
  let layout, section, found = false
  for (const [i, row] of rows.entries()) {
    if (row.length > 96 || join(row).length > 2048) continue
    const line = clean(join(row))
    const title = line.match(/^(?:[a-z] )?(foundered|sunk|wrecked|burnt|fire|abandoned|collision[s]?|stranded|grounding|losses)(?: at sea| continued| \d{4}){0,2}$/)
    if (/^(?:missing|broken up|condemned|sold|damaged|other cases)\b/.test(line)) {
      layout = section = null
      continue
    }
    if (title) {
      section = title[1]
      layout = null
      continue
    }
    if (row.some(w => columns.date.test(clean(w.text))) && row.length >= 2) {
      layout = null
      const band = [...row]
      for (const other of [rows[i - 1], rows[i + 1]]) {
        if (other && other.length < 24 && other.every(w => !/\d/.test(w.text)) &&
            other.some(w => /^(name|gross|net|tons|circumstances|description)$/i.test(clean(w.text)))) band.push(...other)
      }
      const headers = []
      for (const w of band) {
        const label = clean(w.text)
        const key = Object.keys(columns).find(k => columns[k].test(label))
        if (!key || (key === 'area' && headers.some(h => h.key === key))) continue
        headers.push({ key, x: w.x })
      }
      const has = k => headers.some(h => h.key === k)
      if (!has('name')) {
        const vessel = band.find(w => /^(?:vessel|ship)$/i.test(clean(w.text)))
        if (vessel) headers.push({ key: 'name', x: vessel.x })
      }
      if (!has('name') || !has('date') || headers.length < 3 || headers.length > 20) continue
      found = true
      const heading = rows.slice(Math.max(0, i - 3), i)
        .filter(r => r.length <= 20 && !r.some(w => /^\d{1,3}(?:,\d{3})?$/.test(w.text)))
        .map(join).join(' ')
      const years = new Set(heading.match(/\b[12]\d{3}\b/g))
      const label = line.match(/date of (loss|wreck|sinking|collision|grounding|fire|abandonment)\b/)?.[1]
      const lossTable = /\b(?:losses|casualties|loss|circumstances (?:and|&) place)\b/i.test(heading + ' ' + line)
      layout = {
        headers,
        place: /\b(?:place|area|location|position)\b/.test(line),
        year: years.size === 1 && !/\b(?:reg(?:ister)?|book)\b/i.test(heading) ? +[...years][0] : null,
        field: classes[label || section] || (lossTable ? 'loss' : null),
      }
      section = null
    } else if (layout && row.length >= 2) {
      tableRow(row, layout, collect(row[0].index, row.at(-1).index + 1))
    }
  }
  return found
}

const correction = /^(?:this|that|the) (?:report|account|claim|story|date|statement) (?:was |is |has been |proved |proved to be )?(?:false|wrong|untrue|mistaken|incorrect|inaccurate|disputed|debunked|retracted|denied|refuted|erroneous)\b/i
const abbreviation = /^(?:[a-z]|[a-z](?:\.[a-z])+|Mr|Capt|St|Mt|Messrs|Dr|No|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.$/i
const textOf = words => join(words).replace(/["“”‘]|’(?!\p{L})/gu, '').replace(/[.!;]+$/, '').trim()

// Formal inquiries often give the hearing date before the incident. Read
// only the loss clause, and keep "on or about" out of exact dates.
function inquiry(words, collect) {
  for (let i=0; i < words.length; i++) {
    if (words[i].text.toLowerCase() !== 'circumstances') continue
    const clause = words.slice(i,i+50)
    const raw = join(clause)
    const subject = /^circumstances attending the loss of the (?:British )?(steamship|screw steamship|steamer|schooner|barque|brig|sailing ship) ["“«]([\p{L}][\p{L}\d .’'\-]{1,60}?)\s*,?["”»],? (?:of [^,]{1,50}, )?/iu.exec(raw)
    if (!subject) continue
    const rest = raw.slice(subject[0].length)
    const incident = /^((?:in or near|on or near|off|at|near) [\p{L} ,.'’\-]{2,85}?), on (the |or about )/iu.exec(rest)
    if (!incident || /\b(?:and|or) (?:the |a )?(?:brig|ship|steamer|steamship)\b/i.test(incident[1])) continue
    const date = incident[2].toLowerCase()==='the ' &&
      [...rest.slice(incident[0].length).matchAll(calendar)][0]
    const day = date && !date.index && iso(date)
    const length = subject[0].length + incident[0].length + (day ? date[0].length : 0)
    const end = i+raw.slice(0,length).trim().split(/\s+/).length
    const emit = collect(i,end)
    const vessel = subject[2].trim()
    emit(vessel,'vessel.name',vessel)
    emit(vessel,'vessel.kind',subject[1])
    emit(vessel,'incident.area',incident[1])
    if (day) emit(vessel,'loss.date',day)
  }
}

function sentences(words, hints, collect) {
  inquiry(words, collect)
  let start = 0, depth = 0, previous
  for (const [i, word] of words.entries()) {
    if (word.text.includes('(')) depth++
    if (word.text.includes(')')) depth = Math.max(0, depth - 1)
    if (i + 1 < words.length && (!/[.!?;]["')]*$/.test(word.text) || abbreviation.test(word.text) ||
        (depth && word.text.endsWith(';')))) continue
    const end = i + 1
    const text = end - start <= 96 ? textOf(words.slice(start, end)) : ''
    const prior = previous
    previous = null
    if (text && text.length <= 2048 && !correction.test(textOf(words.slice(end, end + 10)))) {
      // Two independently named subjects with their own verbs need
      // different quotations. Never split a denial into a positive claim.
      const split = words.slice(start, end).findIndex((w, j) => j > 0 && /^(?:and|while|but|whereas)$/i.test(w.text))
      const left = split > 0 && textOf(words.slice(start, start + split))
      const right = split > 0 && textOf(words.slice(start + split + 1, end))
      if (left && !doubtful.test(text) && left.match(event) && right.match(event) &&
          identity(left, hints).length === 1 && identity(right, hints).length === 1) {
        prose(left, hints, collect(start, start + split))
        prose(right, hints, collect(start + split + 1, end))
      } else {
        // Resolve only an immediately adjacent, unambiguous reference. The
        // citation must still include the printed antecedent on this page.
        const link = prior && end - prior.start <= 96 && /^(?:she|the vessel|the ship)\b/i.test(text) && !identity(text, hints).length
        const name = prose(text, hints, collect(link ? prior.start : start, end), link && prior.name)
        if (name) previous = { name, start }
      }
    }
    start = end
    depth = 0
  }
}

/**
 * Read independent assertions from an els.folio/1 packet without resolving
 * conflicting accounts. Spans are half-open page word ranges. A table span
 * covers one row, with column roles and section supplied by its page layout.
 * Only a dated table heading can complete a partial date. No network or I/O.
 * Work limits are 512 pages, 200,000 words and 2,000 proposals per packet.
 */
export function extract(packet, subjects = []) {
  if (packet?.schema !== 'els.folio/1' || !Array.isArray(packet.pages)) return []
  const hints = new Set(Array.isArray(subjects) ? subjects.slice(0, 128)
    .filter(s => typeof s === 'string' && s.length <= 80).map(s => s.trim().toLowerCase()) : [])
  const result = []
  const seen = new Set()
  let remaining = 200000
  for (const page of packet.pages.slice(0, 512)) {
    if (!Number.isSafeInteger(page?.number) || page.number < 1 || seen.has(page.number) || !Array.isArray(page.words)) continue
    seen.add(page.number)
    if ((remaining -= page.words.length) < 0 || result.length >= 2000) break
    if (![...page.words].every(w => typeof w?.text === 'string' && w.text.length <= 256 &&
      (w.box == null || (Array.isArray(w.box) && w.box.length === 4 && w.box.every(Number.isInteger))))) continue
    const words = page.words.map((w, index) => ({ index, box: w.box, text: w.text.trim().replace(/\s+/g, ' ') }))
    const claims = new Map()
    const collect = (start, end) => (vessel, field, value) => {
      if (typeof value !== 'string' || !value || value.length > 100 || claims.size >= 2000) return
      const key = start + ':' + end + ':' + field
      const prior = claims.get(key)
      if (prior && prior.value !== value) claims.set(key, null)
      else if (!claims.has(key)) claims.set(key, { page: page.number, start, end, vessel, field, value })
    }
    if (!tables(words, collect)) sentences(words, hints, collect)
    for (const claim of claims.values()) if (claim && result.length < 2000) result.push(claim)
  }
  return result
}
