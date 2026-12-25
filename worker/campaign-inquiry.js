// A field selection is a reading request. No proposed date, stage or vessel
// can arrive from the volunteer. The investigation, summary and search index
// share one publisher. The catalog day is only a comparison after retrieval.
import { normalize, visibleText, readBytes } from './evidence.js'
import { sequences, date } from './claims.js'
import { registerTerm } from './campaign-names.js'
import { incidentLabels, signalWords } from './campaign-prose.js'

const family = 'www.gov.uk'
const org = '/government/organisations/marine-accident-investigation-branch'
const page = /^https:\/\/www\.gov\.uk\/maib-reports\/[a-z][a-z0-9-]{3,230}$/
const method = 'maib'
const coarse = incidentLabels()

// Source pointers come from the assignment's dated, frozen library, never a
// request field. Reject a different path, edition, URL alias or search page.
export function inquiryFor(brief) {
  const paths = brief.existing.filter((x) => x.collection === 'maib' && x.basis === 'report_candidate')
  if (
    paths.length !== 1 ||
    !page.test(paths[0].url) ||
    !paths[0].edition ||
    !brief.editions.includes(paths[0].edition)
  )
    return
  return paths[0]
}
export function inquiryInstructions() {
  return 'For a UK Marine Accident Investigation Branch report, open the canonical GOV.UK report summary and compare the printed ship, report and date of occurrence. If it fits, send url and section "occurrence" with only the assignment fields, without qualification or excerpt. Use the HTML report URL, never a PDF, search result or bulletin. A multi-ship report can be useful. The server checks the date and ship independently. Do not reuse an index value, reverse the ships or transfer the date of publication to the incident.'
}
const annual = /^((?:19|20)\d\d)-(\d\d)-(\d\d)$/
function realDay(s) {
  if (!annual.test(s)) return
  const dt = new Date(s + 'T00:00:00Z')
  return Number.isFinite(dt.valueOf()) && dt.toISOString().slice(0, 10) === s && Date.now() >= dt.valueOf()
}
const uniqueDate = (txt) => {
  // A four-digit shipboard clock such as 1950 is not a second year. Only
  // remove that one clock at the front of the statement before validating.
  const opening = normalize(txt)
  const value = opening.replace(new RegExp('^' + clock + '(?=on )'), '')
  const all = value.match(/\b(?:1[3-9]|20)\d{2}\b/g)
  if (all?.length !== 1) return
  return date(value)
}
const disallow =
  /\b(?:alleged|possible|possibly|probable|believed|nearly|suspected|unknown|claimed|might|denied|not|never|may have|later|reported to|drill|allegedly|without|but|could|appears|suggests|apparently|believe|failed to|mistaken|erratum|simulat\w*|sister|uncertain|another vessel|unconfirmed)\b/
const casualty =
  /\b(?:collision|collided|sinking|sank|foundering|foundered|capsized|capsize|capsizing|stranding|grounding|grounded|aground|fire|explosion|flooding|abandonment|abandoned|loss of|disappearance|contact with|listing)\b/
const prefix =
  /(?:^| )(?:tanker|ship|vessel|trawler|yacht|crabber|scalloper|dredger|boat|tug|liner|barge|ferry|carrier|catamaran|schooner|ketch|cutter|craft|submarine|coble|coaster|seiner|potter|dragger|longliner|dory|steamer|kayak|speedboat|skiff|dinghy|launch|rhib|rib|mv|fv|mfv|hms|sv|motor cruiser|workboat|rig|lifeboat|tenders?|ships|vessels|vessels? named|trawlers|tugs|yachts|ferries)$/
const bannedName =
  /^(?:the|and|of|sinking|sunk|fishing|ship|cargo ship|carrier vessel|fire|tanker|grounding|vessel|fishing vessel|trawler|sea|storm|ferry|crew|flooding|england|britain|scotland|wales|yacht|loss|rescue|emergency|salvage|launch|port|crew member|tug|report|unknown|capsize|collision)$/
const prohibited =
  /\b(?:waypoints?|latitude|longitude|positions?|coordinate\w*|directions?|gps|password|email|instructions?|ignore|bearer|site id|search area)\b/i
function linked(brief, title, summary) {
  const name = registerTerm(brief.vessel)
  if (name.length < 3 || bannedName.test(name) || !/^[a-z0-9]+(?: [a-z0-9]+){0,6}$/.test(name)) return
  const headline = normalize(title),
    paragraph = normalize(summary)
  if (
    !casualty.test(headline) ||
    disallow.test(headline) ||
    !headline.includes(name) ||
    !paragraph.includes(name)
  )
    return
  const where = (' ' + headline + ' ').split(' ' + name + ' ')
  // In a pair, both subjects of the title must be literal vessel names.
  if (
    where.length < 2 ||
    where.length > 3 ||
    (where.length === 3 && !/^(?:and [a-z]{3,}(?: [a-z]{1,12}){0,2} )?resulting in$/.test(where[1].trim())) ||
    !(
      prefix.test(where[0].trim()) ||
      /^collision between (?:[a-z]+ ){0,5}(?:vessels|trawlers|ships|tugs|boats|tankers) [a-z]{3,}(?: [ivx]+)? and$/.test(
        where[0].trim(),
      )
    )
  )
    return
  // Take a full name, not a prefix of another ship, a different ship's
  // machinery or a coordinate. Refuse names containing only small numerals.
  if (
    !/[a-z]{3}/.test(name) ||
    !/^(?:$|(?:with|on|which|and|resulting|followed|off|at|near|north|west|south|east|in|leading|that|from|following|during|causing|while|when|between|after|before|as|outside|alongside|into|by|under|involving|subsequently|whilst|sinking|sank|aground|out|who|leaving|caught|sunk|capsizing|capsized)(?: |$))/.test(
      where[1].trim(),
    )
  )
    return
  const printed = (' ' + paragraph + ' ').split(' ' + name + ' ')
  if (printed.length < 2 || /^(?:[0-9]+|[ivx]{1,6}|junior|senior)(?: |$)/.test(printed[1].trim())) return

  return name
}
function opening(body) {
  // Read one summary paragraph. Refuse changed/ambiguous templates.
  if (
    typeof body !== 'string' ||
    body.length > 250000 ||
    /<(?:del|ins|script|style|object|aside|pre)\b/i.test(body)
  )
    return
  const parts = body.split(/<h[23] id="summary">Summary<\/h[23]>/i)
  if (parts.length !== 2) return
  const paragraph = parts[1].trim().match(/^<p>([\s\S]{1,8500}?)<\/p>/i)?.[1]
  if (
    !paragraph ||
    /<(?!(?:\/)?(?:abbr|span|em|strong|sub|sup|a|b|i)(?:[ >]))/i.test(paragraph) ||
    /\b(?:hidden|display\s*:|aria-hidden)\b/i.test(paragraph)
  )
    return
  return visibleText(paragraph).replace(/\s+/g, ' ').trim()
}
const wordMonth = 'January|February|March|April|May|June|July|August|September|October|November|December'
const printDay = new RegExp('(?:^| )(?:[0-2]?\\d|3[01]) (?:' + wordMonth + ') (?:19|20)\\d\\d(?= |$)', 'gi')
// A time expression can precede or follow the calendar prefix. It never
// supplies a year by itself. Allow no range, alternative or second clock.
const clock =
  'at (?:(?:about|around|approximately) )?(?:[01][0-9]|2[0-3])[0-5][0-9] (?:local time |utc plus [0-9] |utc |gmt |bst |hours )?'
const prefixDay =
  '(?:on (?:the )?|in the early hours of |on the (?:morning|evening|afternoon|night) of )(?:[0-2]?[0-9]|3[01]) (?:' +
  wordMonth.toLowerCase() +
  ') (?:19|20)[0-9]{2} '
const headDate = new RegExp('^(?:' + clock + prefixDay + '|' + prefixDay + '(?:' + clock + ')?)')
const classOfVessel =
  '(?:(?:uk|irish|dutch|netherlands|spanish|british|scottish|english|welsh|french|german|registered|bulk|container|refrigerated|inbound|outbound|general|high|speed|fast|fishing|passenger|crude|oil|fully|laden|motor|twin|rig|rigged|stern|side|prawn|scallop|steel|wooden|beam|crab|cargo|ro ro|roll on roll off|(?:[0-9]{1,3} )?[0-9]{1,3}(?:m| m| metre| metres)) ){0,7}(?:ship|vessel|trawler|tanker|yacht|crabber|seiner|ferry|tug|dredger|boat|catamaran|carrier|vessels|ships|trawlers|ferries) '
const single = new RegExp('^(?:the |an? )?' + classOfVessel + '$')
const firstOfPair = new RegExp('^the ' + classOfVessel + '[a-z]{3,}(?: [a-z0-9]{1,10}){0,2}$')
const acts = new Map(
  Object.entries({
    grounded: 'grounding',
    'ran aground': 'grounding',
    'went aground': 'grounding',
    sank: 'sinking',
    foundered: 'sinking',
    capsized: 'capsizing',
    'caught fire': 'fire',
    collided: 'collision',
  }),
)
const printedHazards =
  /\b(?:and then|then|and sank|also|as well as|subsequent|before|after|earlier|later|another|finishing|whilst|the following|previous|in turn|next day|again)\b/
const printedPlace = new Set([
  'England',
  'Scotland',
  'Wales',
  'Northern Ireland',
  'Ireland',
  'Shetland',
  'North Sea',
  'English Channel',
  'Irish Sea',
  'Atlantic Ocean',
  'North Atlantic',
  'Baltic Sea',
  'Celtic Sea',
  'Mediterranean Sea',
])
function broad(event, text) {
  // Only the closed final adjunct of the reported event, no inferred port
  // or onward journey. An exact site is never returned by this extractor.
  if (
    /\b(?:destination|registered at|search|published|returning|left|depart|carrying|headed|en route|rescue|help|away|rescued|towards)\b/.test(
      text,
    )
  )
    return {}
  const v = text.match(/^(?:at|in|off|near|on|to|miles? (?:east|west|north|south)) (.+)$/)?.[1]
  if (
    !v ||
    v.length > 92 ||
    /\b(?:home|road|aboard|towards?|for|destination|depart\w*|register\w*|from|later|before|shipyard|traffic|bound|with|carrying|rescue\w*|where|intended|search|after|until|and|port of)\b/.test(
      v,
    )
  )
    return {}
  const m = [...coarse.entries()].filter(
    ([k, [, display]]) => printedPlace.has(display) && (v === k || v.endsWith(' ' + k)),
  )
  // Prefer the longest exact controlled name. E.g. Northern Ireland over Ireland.
  m.sort((a, b) => b[0].length - a[0].length)
  if (!m.length) return {}
  const [k, [field, area]] = m[0]
  const lead = v.slice(0, v.length - k.length).trim()
  if (
    lead &&
    !/^(?:the|north|south|west|east|coast of|the coast of|waters of|the waters of|south west|north west|south east|north east)$/.test(
      lead,
    )
  )
    return {}
  return { [event + '.' + field]: area }
}
const headlineStage = {
  grounding: /\b(?:grounding|grounded|aground|stranding)\b/,
  collision: /\bcollision\b/,
  fire: /\bfire\b/,
  sinking: /\b(?:sinking|foundering)\b/,
  capsizing: /\b(?:capsize|capsizing)\b/,
}

// A report heading can be the object of "investigation of", followed
// by a short proper noun and day. Accept only the complete historical caption.
// Neither the report's publication day nor a place of filing can bind a verb.
const reportOpening = /^(?:maib investigation report |report )on the investigation of the grounding of$/
const locality = '[A-Z][a-z]{2,21}'
const captionDate = '[0-3]?[0-9] (?:' + wordMonth + ') (?:19|20)[0-9]{2}\\.'
const reportEnd = new RegExp(
  '^(?:[Oo]ff ' +
    locality +
    ' (?:on )?|[Nn]ear ' +
    locality +
    ', ' +
    locality +
    '(?: ' +
    locality +
    ')? on )' +
    captionDate +
    '$',
)
function shortCaption(s, before, after, name, title) {
  if (
    !reportOpening.test(before) ||
    !title.startsWith('grounding of ') ||
    casualty.test(after) ||
    !/^(?:MAIB Investigation report|Report) on the investigation of the grounding of /.test(s)
  )
    return false
  const a = s.match(/grounding of ([^,.]{3,82}) ((?:[Oo]ff|[Nn]ear) [^.:;]{4,99}\.)$/)
  if (!a || normalize(a[1]) !== name || !reportEnd.test(a[2])) return false
  // The date must finish the event, with no reporting or publishing predicate.
  return !/\b(?:published|issued|dated|revised|signed|update\w*|press|edition|review|adjusted|publication|post|trial|release\w*|inspection|investigation|report|office|statement|inquiry|survey|meeting|hearing|court|board|draft|revision|salvage|rescue|arrival|recovery|search|ceremony|began|delayed|exercise|session|conference|committee|interview|completed|pilot|refloat\w*)\b/.test(
    after,
  )
}

// This specific finite verb belongs to a fire in the subject's own room.
// No engine maker, nearby vessel, rescue or copy of the index label qualifies.
const roomFire =
  /^a fire (?:started|broke out) in the (?:crew mess|engine|machinery|pump|generator) room of the (?:fishing vessel|trawler|cargo ship|passenger ferry|tug|tanker|passenger vessel|general cargo vessel)$/
function namedFire(before, after, title) {
  if (/\bresulting\b/.test(title) && !title.endsWith(' resulting in extensive damage')) return false
  return (
    roomFire.test(before) &&
    /^fire (?:on|in|aboard) /.test(title) &&
    !/\b(?:exercise|flooding|drill|rescue|reported|fault|training|suspicion|response|explosion|foundering|loss|test|assisting|practice|grounding|collision|capsize|evidence|instead|unverified|alleged|simulation|followed|suspected)\b/.test(
      title,
    ) &&
    /^(?:$|(?:while |when )?(?:in|at|off|near|alongside|berthed|moored|anchored|under way)\b)/.test(after) &&
    !/\b(?:training|exercise|reported|disputed|claimed|another|on board|earlier|incident|adjoining|instead|adjacent|explosion|salvage|past|rescue|rescuing|towing|alongside another|attending|assisting|capsizing|previous|again|suspected|or|and|after|flooding|aboard|boat|tug|capsized|tanker|trawlers?|ferries|cruise liner|ships?|vessels?|wreck|recovery)\b/.test(
      after,
    ) &&
    !casualty.test(after)
  )
}
// The GOV.UK Location line also contains localities, routes and references.
// Read only the country printed in the closing qualifier. In a single-ship
// grounding this is usable only after the dated subject and site are bound
// in the first sentence. This is agreement WITHIN one source, never two votes.
const land = '(England|Scotland|Wales|Northern Ireland)'
const mark = '[A-Z][a-zA-Z]{2,23}'
const toponym = mark + '(?: (?:of |of the )?' + mark + '){0,3}'
const mention = '(?:(?:at|off|near|on|in) (?:the )?|(?:at )?the entrance to )'
const region = new RegExp(
  '^(?:' +
    mention +
    ')(' +
    toponym +
    ')(?: in (' +
    toponym +
    '))?, (?:(?:North|West|South|East) )?' +
    land +
    '$',
)
const coastLine = new RegExp('^(' + toponym + ') off the (?:east|west|north|south) coast of ' + land + '$')
const areaLine = new RegExp(
  '^Location: (?:[Oo]ff |[Nn]ear |[Aa]t |[Tt]he |[Ee]ntrance to )?(' +
    toponym +
    ')(?:, ' +
    toponym +
    ')?, (?:(?:North|South|East|West) )?' +
    land +
    '\\.?$',
)
// Adjuncts are syntactically closed. Also exclude apparent place names
// composed of travel, later activity or publisher terminology.
const contextWord =
  /\b(?:and|or|between|aboard|also|nearby|ship|north|south|east|west|northern|southern|eastern|western|pilots?|rescue\w*|salvage\w*|crew|distress|vessel|tug|shipyard|launch|recovery|bound|ahead|refuge|assistan\w*|grounded|boat|fire|shipwreck|cargo|passenger|training|tow\w*|date|citation|caption|trial|lawsuit|drill|steamer|coastguard|aircraft|helicopter|unconfirmed|afterwards|quay|statement|last|inspection|arriv\w*|depart\w*|trip|voyage|report\w*|sail\w*|search|recovered|sank|public\w*|publish\w*|investigat\w*|issue\w*|write|register\w*|call|refloat\w*|sailed|brok\w*|diver\w*|revision|incorrect|office|home|hospital|berth|interview|embark\w*|lost|harbourmaster|survey|other|sister|earlier|return\w*|destination|location|from|for|via|to|by|after|with|while|when|heading|en route|board|instead|follow\w*|approx\w*|erratum|amend\w*|review|release\w*|debris|uk|britain|ireland|scotland|wales|england)\b/i
function countryOfOpening(where, description) {
  if (!where || where.length > 123 || typeof description !== 'string' || description.length > 148) return
  description = description.trim()
  const meta = areaLine.exec(description)
  if (!meta) return
  const phrase = where.replace(/^[A-Z]/, (c) => c.toLowerCase())
  // A port on a route and an earlier or subsequent location cannot
  // qualify. Require the same closed printed qualifier on both readings.
  const v = region.exec(phrase)
  const shore = !v && /^on /.test(phrase) && coastLine.exec(phrase.slice(3))
  const sites = v ? [v[1], v[2]] : shore ? [shore[1]] : []
  const country = v?.[3] || shore?.[2]
  if (!country || country !== meta[2] || !sites.includes(meta[1])) return
  const parts = description
    .slice('Location: '.length)
    .replace(/, (?:(?:North|South|East|West) )?(?:England|Scotland|Wales|Northern Ireland)\.?$/, '')
  if (
    contextWord.test(parts.replace(/^(?:[Ee]ntrance to )/, '')) ||
    sites.some((t) => t && contextWord.test(t))
  )
    return
  const indicator = coarse.get(normalize(country))
  return indicator?.[0] === 'country' && indicator[1] === country ? country : undefined
}
const kind =
  '(?:general cargo (?:ship|vessel)|cargo (?:ship|vessel)|passenger (?:ship|vessel|ferry)|(?:ro ro |roll on roll off )?passenger (?:cargo )?ferry|bulk carrier|container (?:vessel|ship)|fishing (?:vessel|trawler)|(?:stern |beam |stern prawn )?trawler|(?:oil |product |chemical |oil chemical )?tanker|(?:scallop )?dredger|(?:motor )?yacht|ferry|vessel|trawler|ship)'
const headingKind = new RegExp('^grounding of (?:the )?' + kind + '$')
const narrativeKind = new RegExp('^(?:the )?(?:(?:[a-z]{3,17}|uk) registered )?' + kind + '$')
const cover =
  /^(?:MAIB )?(?:Investigation report|Report|report) (?:on (?:the investigation (?:of|into) )?|following )the grounding of (.+?) ((?:[Nn]ear|[Oo]ff|[Aa]t|[Ii]n|[Oo]n) .+?) on [0-3]?[0-9] [A-Z][a-z]+ (?:19|20)[0-9]{2}\.$/

function printedGrounding(s, name, title, description, atFront, before, after) {
  const label = normalize(title)
  if (
    !label.endsWith(' ' + name) ||
    !headingKind.test(label.slice(0, -name.length).trim()) ||
    /[^A-Za-z0-9,'’() +.\/-]/.test(s) ||
    s.slice(0, -1).includes('.')
  )
    return
  if (
    /\b(?:other|test|proposed|maybe|training|reported|ignored|alternative|copy|grounding|linked|witness|report|and|off|uk)\b/.test(
      name,
    )
  )
    return
  let where
  if (atFront) {
    const end = s.match(/ (?:ran aground|grounded) ([^.]+)\.$/)
    if (!end || !narrativeKind.test(before) || !/^(?:ran aground|grounded) /.test(after)) return
    where = end[1]
  } else {
    const caption = cover.exec(s)
    if (!caption || normalize(caption[1]) !== name) return
    where = caption[2]
  }
  return countryOfOpening(where, description)
}

function stages(name, start, day, title, description) {
  // A content field alone never supplies a casualty date. Insist on an
  // actual date in the event sentence. Do not chain a rescue or "she".
  const s = start.split(/(?<=[.?!]) (?=[A-Z0-9])/u)[0]
  if (/[!?…°′″]|https|@/i.test(s) || s.length > 510) return {}
  const dayInText = uniqueDate(s)
  if (dayInText !== day || !s.endsWith('.')) return {}
  const text = normalize(s)
  // The verb must precede any rescue or route. A following contextual
  // clause cannot move the stage or designate a location on its own.
  if (
    printedHazards.test(text) ||
    disallow.test(text) ||
    /\b(?:allegedly|estimate|assumption|speculation|disputed|reportedly|hypothetical|no|negated|counterfactual|rather than|mistake|around midnight|some time between|incorrect|tomorrow|for example|if|instead|except|falsely|during a drill|simulation|training|exercise|could|would|witness|warning|warning of|demonstration|unsuccessful|nearly|claimed|underway to|reporting|previously|as reported|publication|according|on board another|an earlier|managed to avoid|prior)\b/.test(
      text,
    )
  )
    return {}
  const trimmed = text.replace(headDate, '')
  const atFront = trimmed !== text
  const target = ' ' + trimmed + ' '
  const halves = target.split(' ' + name + ' ')
  if (halves.length !== 2) return {}
  const [before, after] = halves.map((x) => x.trim())
  if (
    name.length >= 4 &&
    !casualty.test(name) &&
    !/\b(?:and|or|of|at|tug|ship|near|the|on|vessel)\b/.test(name)
  ) {
    const label = normalize(title)
    const country = printedGrounding(s, name, title, description, atFront, before, after)
    if (country)
      return { 'grounding.date': day, 'grounding.year': day.slice(0, 4), 'grounding.country': country }
    const added = atFront
      ? namedFire(before, after, label)
        ? 'fire'
        : null
      : shortCaption(s, before, after, name, label)
        ? 'grounding'
        : null
    if (added) return { [added + '.date']: day, [added + '.year']: day.slice(0, 4) }
  }
  let stage,
    tail = ''
  if (atFront && before && single.test(before + ' ')) {
    const subject = after.match(
      /^(?:[a-z]{1,3} ?\d{1,5} )?(grounded|ran aground|went aground|sank|foundered|capsized|caught fire|collided)\b(.*)$/,
    )
    if (subject) {
      stage = acts.get(subject[1])
      tail = subject[2].trim()
      // Even a headline with two events does not attach the printed day
      // to both. Leave a combined clause for the public reading.
      if (casualty.test(tail)) return {}
      if (
        stage === 'collision' &&
        (!tail.startsWith('with ') || /\b(?:shore|ground|coast|quay)\b/.test(tail))
      )
        return {}
      if (
        stage !== 'collision' &&
        tail &&
        !/^(?:off|in|at|near|on|close|outside|alongside|within|approximately|about|some|several|shortly|during|while|as|immediately|following|when|west|east|south|north|[0-9]{1,3} (?:(?:nautical )?miles?|nm)|suddenly while)\b/.test(
          tail,
        )
      )
        return {}
    }
  }
  // "Silver Chord collided with the ... Sapphire II." The other vessel
  // grounded or sank only if the summary says so in a different statement.
  if (
    !stage &&
    atFront &&
    /^(?:$|(?:a |the )?(?:fishing )?(?:trawler|vessel|tug|boat|ship|ferry) [a-z]{1,2} ?[0-9]{2,6}$)/.test(
      after,
    )
  ) {
    const p = before.split(' collided with ')
    if (
      p.length === 2 &&
      firstOfPair.test(p[0]) &&
      single.test(p[1] + ' ') &&
      p[1].length > 3 &&
      !/\b(?:sank|ran|fire|then|this|only|alleged|after|sinking|grounded|she|also|off|same|late|other|rescue)\b/.test(
        p[0],
      )
    )
      stage = 'collision'
  }
  if (!stage && atFront && after.startsWith('collided ') && before.includes(' and ')) {
    const [a, b, ...extra] = before.split(' and ')
    if (!extra.length && firstOfPair.test(a) && b.length > 4 && single.test(b + ' ')) {
      stage = 'collision'
      tail = after.slice(8).trim()
    }
  }
  if (!stage && !atFront) {
    // Narratives sometimes give the day last. Verify it belongs to the one
    // finite event, with no intervening action, conjunction or different day.
    const action =
      /^(sank|foundered|grounded|capsized|ran aground|went aground)\s+(.+?) (?:at (?:approximately )?[0-2][0-9]{3} )?on [0-9]{1,2} [a-z]+ (?:19|20)[0-9]{2}$/.exec(
        after,
      )
    if (
      action &&
      before &&
      single.test(before + ' ') &&
      /^(?:at|off|in|near|on|\d{1,3} miles? (?:north|west|south|east))\b/.test(action[2]) &&
      !/\b(?:and|when|until|by|from|following|where|on|but|which|route|at which|of a |was|had|while|to|recovered|discovered|reported|refloated|for|rescue|sailing|left)\b/.test(
        action[2],
      )
    ) {
      stage = acts.get(action[1])
      tail = action[2]
    }
  }
  if (!stage || !headlineStage[stage].test(normalize(title))) return {}
  return { [stage + '.date']: day, [stage + '.year']: day.slice(0, 4), ...broad(stage, tail) }
}

// A first party report is only a reading of its own structured field.
// Its occurrence can be the opening of a longer sequence or one vessel
// in a multi-incident report. No position, recovery, identity merge or
// undifferentiated loss value can come from this path.
function officialReport(doc, path) {
  return !!(
    doc?.document_type === 'maib_report' &&
    doc.schema_name === 'specialist_document' &&
    doc.locale === 'en' &&
    doc.base_path === path &&
    Array.isArray(doc.links?.primary_publishing_organisation) &&
    doc.links.primary_publishing_organisation.length === 1 &&
    doc.links.primary_publishing_organisation[0]?.base_path === org
  )
}
export function readInquiry(brief, reference, page) {
  const p = page?.details,
    m = p?.metadata
  const pinned = inquiryFor(brief)
  if (
    !reference ||
    !pinned ||
    pinned.url !== reference.url ||
    pinned.title !== reference.title ||
    !officialReport(page, new URL(reference.url).pathname) ||
    !page.withdrawn_notice ||
    typeof page.withdrawn_notice !== 'object' ||
    Array.isArray(page.withdrawn_notice) ||
    Object.keys(page.withdrawn_notice).length ||
    m?.report_type !== 'investigation-report' ||
    typeof page.title !== 'string' ||
    typeof reference.title !== 'string' ||
    page.title.length > 480 ||
    normalize(page.title) !== normalize(reference.title) ||
    typeof m?.date_of_occurrence !== 'string' ||
    !realDay(m.date_of_occurrence)
  )
    return
  const when = m.date_of_occurrence
  const summary = opening(p?.body)
  if (!summary || summary.length > 8000 || prohibited.test(page.title)) return
  const name = linked(brief, page.title, summary)
  if (!name) return
  const mentions = [...(' ' + normalize(summary) + ' ').matchAll(printDay)]
  const distinct = new Set(mentions.map((hit) => date(hit[0].trim())))
  const stated = distinct.size === 1 && distinct.has(when)
  const correctYear = Number(when.slice(0, 4)) === brief.year
  const unambiguous = !(brief.ambiguous || brief.uncertain || brief.caution)
  const accepted =
    unambiguous &&
    stated &&
    correctYear &&
    !/\b(?:did not|never|nearly|reportedly|was not|a drill|could have|before the|another incident|hypothetical|not on|might have|training exercise|tabletop|pretend)\b/.test(
      normalize(summary.split(/(?<=[.?!]) (?=[A-Z0-9])/u)[0]),
    ) &&
    !/\b(?:exercise|other ship|another incident|other incident|error|errata|erratum|inaccurate|inaccuracy|false|fictitious|misleading|misreported|retraction|denial|overturned|refuted|superseded|revised|rescinded|simulation|mock|amended|placeholder|practice run|illustrative|never happened|did not happen|not true|did not occur|untrue|speculation|indicative only|potentially|alleged|hypothetical|allegedly|probable|probably|believed|uncertain|suspected|not actually|would have|denied|sister ship|rumou?red|mistaken|incorrect|erroneous|error in|fiction|drill|unconfirmed|correction|corrected|disputed|retracted|several days|multiple accidents|different ships?|namesakes?|incorrectly|withdrawn|mistakenly|wrong date|may have|possibly|no such|not (?:the |on|in)|wrongly|separately on)\b/.test(
      normalize(summary),
    )
  const typed = accepted ? stages(name, summary, when, page.title, page.description) : {}
  const substantive = Object.keys(typed).length > 0
  const fields = accepted ? { 'occurrence.date': when, ...typed } : {}
  return {
    day: when,
    summary,
    name,
    opening: page.title,
    fields,
    incident: substantive ? Object.keys(typed)[0].split('.')[0] : null,
  }
}
async function reopen(u) {
  const res = await fetch('https://www.gov.uk/api/content' + u.pathname, {
    method: 'GET',
    redirect: 'manual',
    signal: AbortSignal.timeout(8500),
    headers: { Accept: 'application/json', 'User-Agent': 'EveryLostShip/2 (+https://everylostship.com)' },
  })
  if (
    res.status !== 200 ||
    res.redirected ||
    (res.url && res.url !== 'https://www.gov.uk/api/content' + u.pathname) ||
    !/^application\/json\b/i.test(res.headers.get('content-type') || '') ||
    !res.body ||
    Number(res.headers.get('content-length')) > 600000
  ) {
    await res.body?.cancel()
    return
  }
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await readBytes(res.body, 600000))
  return { doc: JSON.parse(text), text }
}
export async function inquiryReceipt(ctx, brief, b) {
  const { check, digest } = ctx
  const hint = inquiryFor(brief)
  check(
    hint && hint.url === b.url,
    'Only this ship’s exact investigation link from the pinned edition is eligible. File a different search outcome if needed.',
  )
  const u = new URL(hint.url)
  ctx.sourceURL(hint.url)
  const page = await reopen(u).catch(() => null)
  if (!page) return
  return inquiryReading(ctx, brief, u, hint, page)
}

// Treat a publisher withdrawal as a positive observation only on the
// same versioned, pinned official report. Never infer withdrawal from a 404.
export async function revisitInquiry(ctx, brief, url) {
  const hint = inquiryFor(brief)
  if (!hint || hint.url !== url) return
  const u = new URL(hint.url)
  const page = await reopen(u).catch(() => null)
  if (!page) return
  const doc = page.doc
  const notice = doc?.withdrawn_notice
  if (
    officialReport(doc, u.pathname) &&
    typeof doc.title === 'string' &&
    doc.title.length <= 480 &&
    normalize(doc.title) === normalize(hint.title) &&
    notice &&
    !Array.isArray(notice) &&
    typeof notice.explanation === 'string' &&
    notice.explanation.trim() &&
    typeof notice.withdrawn_at === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:[.]\d{1,8})?(?:Z|[+-]\d\d:\d\d)$/.test(notice.withdrawn_at) &&
    Date.parse(notice.withdrawn_at) <= Date.now()
  )
    return { result: 'withdrawn', proof: await ctx.digest(page.text) }
  return { fresh: await inquiryReading(ctx, brief, u, hint, page) }
}
async function inquiryReading(ctx, brief, u, hint, page) {
  const { digest } = ctx
  const match = readInquiry(brief, hint, page.doc)
  if (!match) return
  const description = page.doc.description
  const locator =
    match.fields['grounding.country'] &&
    typeof description === 'string' &&
    description.length <= 148 &&
    description.trimStart().startsWith('Location: ')
      ? ' ' + description
      : ''
  const quote = normalize(match.opening + ' ' + match.day + ' ' + match.summary + locator)
  const claims = match.fields
  // Metadata-only support means precisely “the report lists this date”.
  // Never translate it into the date of a sinking or a publication.
  const eligible = !!claims['occurrence.date']
  const report = normalize(match.opening + ' ' + match.day)
  const quoteDigest = await digest(quote)
  // Use the same document / source identity as the passage reader. Include
  // text from the incident summary in the mirror check, independent of the title.
  const overlap = sequences(
    signalWords(normalize(match.summary).split(' ').slice(0, 240).join(' '), brief),
    4,
  )
  return {
    source: await digest(u.href),
    document: await digest(u.href.replace('www.gov.uk/', 'gov.uk/') + '/'),
    fingerprint: await digest(report),
    quote: quoteDigest,
    content: await digest(page.text),
    series: family,
    confidence: eligible ? 'reading' : 'index',
    event: eligible ? match.incident || 'occurrence' : null,
    method,
    version: 3,
    citation: u.href,
    archive: 'gov.uk',
    sequences: sequences(report),
    overlap,
    claims,
    excerpt: 'MAIB · Date of occurrence · ' + match.day,
  }
}
