import { yearbookDomain, yearbookLead, yearbookURL } from './campaign-yearbook.js'
import { voyageReference, voyagePage } from './campaign-lakes.js'
// Extract the words that a single, complete statement puts in a specific role.
// Do not take a volunteer's proposed label, dates or interpretation as inputs.
import { normalize } from './evidence.js'
import { date, sequences } from './claims.js'
import { direct, publisherSeries } from './peer.js'
import { articleURL, eventExtract, fold } from './open-sources.js'
import {
  attributionAt,
  sourceChange,
  publisherBlocks,
  providerBlocks,
  articleBlocks,
  contextAt,
  overlapFor,
  withdrawal,
} from './campaign-context.js'

// Each anchor is a controlled publication label, never a site or coordinates.
// Separate land from water. A broader sea can be compatible with a province.
const groups = {
  water: [
    'Lake Ontario',
    'Lake Michigan',
    'Lake Huron',
    'Lake Superior',
    'Lake Erie',
    'Great Lakes',
    'Georgian Bay',
    'Lake Champlain',
    'Hudson Bay',
    'Bay of Fundy',
    'Gulf of St Lawrence',
    'Saint Lawrence River',
    'Chicago River',
    'Detroit River',
    'Mississippi River',
    'Missouri River',
    'Columbia River',
    'Lake Baikal',
    'Atlantic Ocean',
    'North Atlantic',
    'South Atlantic',
    'Pacific Ocean',
    'North Pacific',
    'South Pacific',
    'Indian Ocean',
    'Arctic Ocean',
    'Southern Ocean',
    'Irish Sea',
    'Celtic Sea',
    'North Sea',
    'English Channel',
    'Mediterranean Sea',
    'Adriatic Sea',
    'Black Sea',
    'Sea of Marmara',
    'Aegean Sea',
    'Baltic Sea',
    'Red Sea',
    'Caribbean Sea',
    'Gulf of Mexico',
    'Gulf of Maine',
    'Bay of Biscay',
    'Labrador Sea',
    'Norwegian Sea',
    'Tasman Sea',
    'Coral Sea',
    'South China Sea',
    'East China Sea',
    'Sea of Japan',
    'Bay of Bengal',
    'Arabian Sea',
    'Gulf of Aden',
    'Persian Gulf',
    'Gulf of Alaska',
    'Bering Sea',
    'Sea of Okhotsk',
    'Bristol Channel',
    'Strait of Gibraltar',
    'Strait of Malacca',
    'Denmark Strait',
    'Bass Strait',
    'Cook Strait',
    'Gulf of Finland',
    'Straits of Florida',
    'Bay of Bothnia',
    'Firth of Forth',
    'Sea of Azov',
    'Yellow Sea',
    'Sea of Cortez',
    'Barents Sea',
    'Andaman Sea',
    'Philippine Sea',
    'Scapa Flow',
    'South Atlantic Ocean',
    'North Atlantic Ocean',
  ],
  region: [
    'Nova Scotia',
    'New Brunswick',
    'Newfoundland',
    'Prince Edward Island',
    'British Columbia',
    'Quebec',
    'Labrador',
    'Alaska',
    'California',
    'Washington State',
    'Oregon',
    'Hawaii',
    'Florida',
    'Louisiana',
    'Texas',
    'Alabama',
    'Mississippi',
    'North Carolina',
    'South Carolina',
    'Virginia',
    'Maryland',
    'New Jersey',
    'Rhode Island',
    'Connecticut',
    'Maine',
    'Massachusetts',
    'Delaware',
    'New York State',
    'Michigan',
    'Wisconsin',
    'Minnesota',
    'Georgia',
    'County Wexford',
    'County Cork',
    'County Kerry',
    'County Donegal',
    'County Galway',
    'County Waterford',
    'County Mayo',
    'County Clare',
    'County Wicklow',
    'County Louth',
    'County Down',
    'County Antrim',
    'Cornwall',
    'Devon',
    'Dorset',
    'Norfolk',
    'Suffolk',
    'Yorkshire',
    'Kent',
    'Shetland',
    'Orkney',
    'Isle of Man',
    'Western Australia',
    'South Australia',
    'New South Wales',
    'Queensland',
    'Tasmania',
    'Victoria',
    'Bermuda',
    'Azores',
    'Canary Islands',
    'Cape Verde',
    'Sicily',
    'Sardinia',
    'Crete',
    'Corsica',
    'Iceland',
    'Greenland',
  ],
  country: [
    'Canada',
    'United States',
    'United Kingdom',
    'England',
    'Wales',
    'Scotland',
    'Ireland',
    'Northern Ireland',
    'France',
    'Spain',
    'Greece',
    'Portugal',
    'Norway',
    'Iceland',
    'Denmark',
    'Sweden',
    'Finland',
    'Germany',
    'Italy',
    'Netherlands',
    'Belgium',
    'Russia',
    'Poland',
    'Ukraine',
    'Turkey',
    'China',
    'Japan',
    'South Korea',
    'Taiwan',
    'Philippines',
    'Indonesia',
    'Australia',
    'New Zealand',
    'Fiji',
    'India',
    'Sri Lanka',
    'Pakistan',
    'South Africa',
    'Egypt',
    'Morocco',
    'Senegal',
    'Madagascar',
    'Namibia',
    'Brazil',
    'Chile',
    'Argentina',
    'Mexico',
    'Cuba',
    'Bahamas',
    'Jamaica',
    'Panama',
    'Peru',
    'Costa Rica',
    'Uruguay',
    'Iceland',
    'Malta',
    'Cyprus',
  ],
}
const variants = {
  'north atlantic ocean': 'North Atlantic',
  'south atlantic ocean': 'South Atlantic',
  'north pacific ocean': 'North Pacific',
  'south pacific ocean': 'South Pacific',
  atlantic: 'Atlantic Ocean',
  pacific: 'Pacific Ocean',
  'st lawrence river': 'Saint Lawrence River',
  'gulf of saint lawrence': 'Gulf of St Lawrence',
  mediterranean: 'Mediterranean Sea',
  'straits of gibraltar': 'Strait of Gibraltar',
  'the bahamas': 'Bahamas',
}
const broad = new Map()
for (const [field, areas] of Object.entries(groups))
  for (const area of areas) if (!broad.has(normalize(area))) broad.set(normalize(area), [field, area])
for (const [k, v] of Object.entries(variants)) broad.set(k, broad.get(normalize(v)))

// Offline return reader uses exact broad table labels only.
export const incidentLabels = () =>
  new Map([...broad.values()].map(([field, value]) => [normalize(value), [field, value]]))

const vessels = {
  schooner: 'schooner',
  liner: 'liner',
  steamship: 'steamship|steamer',
  brig: 'brig',
  brigantine: 'brigantine',
  barque: 'barque|bark',
  barquentine: 'barquentine',
  ketch: 'ketch',
  cutter: 'cutter',
  sloop: 'sloop',
  trawler: 'trawler',
  tanker: 'tanker',
  tug: 'tug|tugboat',
  barge: 'barge',
  freighter: 'freighter|cargo ship|cargo vessel',
  ferry: 'ferry|ferryboat',
  submarine: 'submarine',
  yacht: 'yacht',
  lugger: 'lugger',
  whaler: 'whaler',
  corvette: 'corvette',
}
const actions = {
  grounding:
    'ran aground|went aground|grounded|ran ashore|went ashore|was driven ashore|was stranded|stranded',
  sinking: 'sank|foundered|went down|was sunk|was sent to the bottom|capsized and sank|capsized and sunk',
  collision: 'collided|struck an iceberg|hit an iceberg|was rammed',
  capsizing: 'capsized|overturned|rolled over',
  loss: 'was lost|was wrecked|was shipwrecked|was totally lost',
  abandonment: 'was abandoned',
  fire: 'caught fire|burned|exploded',
  attack: 'was torpedoed|was bombed|was attacked',
  recovery: 'was refloated|was raised|was salvaged',
  disappearance: 'disappeared|vanished',
}
const modes = new RegExp('\\b(' + Object.values(actions).join('|') + ')\\b', 'g')
const wordsFor = (obj) =>
  new Map(Object.entries(obj).flatMap(([name, aliases]) => aliases.split('|').map((s) => [s, name])))
const verb = wordsFor(actions)
const category = wordsFor(vessels)
const craftPattern = new RegExp('\\b(' + [...category.keys()].join('|') + ')\\b', 'g')
const accident =
  /\b(?:hit|struck|collided|stranded|collision|aground|(?:went|was driven|ran) ashore|sank|sunk|sinking|sent to the bottom|capsized|foundered|torpedoed|lost|abandoned|wreck(?:ed|s|age)?|shipwreck(?:ed|s)?|ground(?:ing|ed)|went down|overturned|explosion|exploded|bombed|fire|refloated|salvaged|disappeared|vanished|raised|broke up|rammed|rescued|capsizing)\b/
const blockers =
  /\b(?:neither|not|never|no|if|doubt\w*|fail\w*|untrue|mistaken\w*|didn|without|unable|wasn|weren|didnt|doesn|denied|incorrect\w*|false|falsely|claim\w*|may not|might|can t|can have|couldn t|hardly|is said|was said|suggest\w*|question\w*|suspect\w*|seem\w*|indicat\w*|appear\w*|seemingly|wonder\w*|claim\w*|tradition|conjectur\w*|probabl\w*|maybe|likel\w*|rumou?r\w*|supposed\w*|possible|possibly|could|may have|may be|must have|uncertain|unclear|unconfirmed|disputed|reportedly|alleged\w*|apparently|believed|would|according to|myth|uncertainty|unverified|perhaps|speculat\w*|contrary|almost|nearly|earlier|later|previous\w*|eventually|subsequent\w*|before|after|since|attributed|reprinted|copied|reproduced|syndicated|reuters|associated press|ap news|transcribed|anniversary|memorial|survivors?|testimony|models?|simulation|fiction\w*|imaginary|invented|debunk\w*|fictional|auction|allegory|re enactment|reconstruction|recreation|game|drill|hoax|tale|demonstration|tabletop|fantasy|theatre|theater|advert\w*|namesake\w*|another|report(?:s|ing|ed)?|rescued?|wrong|inaccurate|but|instead|though|announced|until|believe|news|quote[ds]?|history of|earliest|discovery|found the wreck|launched|depart\w*|left|sail(?:ing|ed)|bound for|destined|headed|journey|voyage|port of|lost sight|built|registered|newsroom|arrived|published|where|during the search|on display|recovered|ordered|refused|allege|explor\w*|salvage of|commissioned|first of|joke|example|ignore|misleading|purported|theory|some say|thought|assumed|believe\w*)\b/
const marker =
  '(?:ss|s s|mv|m v|rms|r m s|uss|hms|hmhs|usns|hmas|uscs|sv|fv|hmt|hms|sms|uslht|steam ship|vessel|ship|liner|steamship|steamer)'
const vesselName = (name) =>
  normalize(name).replace(/^(?:ss|s s|hms|rms|uss|sv|hmt|mv|m v|fv|hmhs|usns|hmas) /, '')
const prefix =
  /^(?:(?:on |about |early |late |in |the |at |morning |night |evening |afternoon |of |during |just |shortly |sunday |monday |tuesday |wednesday |thursday |friday |saturday |pm |am |p m |a m |midnight |noon |[0-9]{1,4} )*)(?:the )?(?:(?:british|irish|canadian|american|dutch|french|norwegian|german|italian|australian|english|passenger|luxury|mail|ocean|coastal|wooden|steel|iron|auxiliary|four masted|three masted|two masted) ){0,3}$/
const noun = {
  grounding: 'grounding|stranding',
  sinking: 'sinking|foundering',
  loss: 'loss|wreck|shipwreck',
  collision: 'collision',
  capsizing: 'capsizing',
  abandonment: 'abandonment',
  fire: 'fire',
  attack: 'torpedoing',
  disappearance: 'disappearance',
}
const month =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const calendar = new RegExp(
  '\\b(?:(?:[0-9]{1,2}(?:st|nd|rd|th)? (?:of )?)?' +
    month +
    '(?: [0-9]{1,2}(?:st|nd|rd|th)?)? |)((?:1[3-9]|20)\\d{2})\\b',
  'g',
)
const craftStart = new RegExp('(?:^| )(?:' + [...category.keys()].join('|') + ')$')
const calendarWords =
  /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/g

function locate(tail) {
  // The locality must modify the event, and be a member of our published
  // vocabulary. Never stitch nearby toponyms together or rely on the title.
  if (
    !tail ||
    /\b(?:in transit|between|harbou?r of|port of|leading to|from|en route|for|watching|bound|heading|outside|departing|along the route|cargo of|registered|intended|flying|rescu\w*|sail\w*|destin\w*|return\w*|proceeding)\b/.test(
      tail,
    )
  )
    return
  const preps =
    /^(?:(?:just|off|on|in|at|near|within|along|the|coast|coastline|shores?|waters?|coastal|rocks?|reefs?|approaches?|offshore|banks?|mouth|of|estuary|northern|southern|eastern|western|central|outside|southwestern|southeastern|northwestern|northeastern) )+$/
  const matches = []
  const tokens = tail.split(' ')
  for (let i = 0; i < Math.min(18, tokens.length); i++) {
    for (let j = Math.min(5, tokens.length - i); j > 0; j--) {
      const value = broad.get(tokens.slice(i, i + j).join(' '))
      if (!value) continue
      const opening = tokens.slice(0, i).join(' ')
      const remainder = tokens.slice(i + j).join(' ')
      if (
        !opening ||
        !/\b(?:in|on|off|near|at|within|along)\b/.test(opening) ||
        !preps.test(opening + ' ') ||
        (remainder &&
          !/^(?:with (?:the )?loss of\b|and (?:[0-9]+|all)\b|(?:in|during|amid) (?:a |the )?(?:storm|fog|gale|hurricane)\b|killing [0-9]+|taking [0-9]+ lives)/.test(
            remainder,
          ))
      )
        continue
      if (/\b(?:river|cape|point|island|bay|with|north of|south of|east of|west of|to|from)$/.test(opening))
        continue
      matches.push(value)
      break
    }
  }
  const levels = new Set(matches.map((x) => x[1]))
  return levels.size === 1 ? matches[0] : undefined
}

function nounEvent(text, name) {
  // A dated noun phrase can give a ship, incident and date explicitly.
  // Use only this narrow construction. A story about the rescue on some
  // other day, even one naming the lost vessel, is not a date for the loss.
  for (const [key, form] of Object.entries(noun)) {
    if (text === name) continue
    for (const mode of form.split('|')) {
      const lead = ' ' + mode + ' of '
      const p = (' ' + text + ' ').indexOf(lead)
      if (p < 0) continue
      const before = text.slice(0, p).trim()
      if (before && !/^(?:on |in )?the$/.test(before)) continue
      const m = text
        .slice(p + lead.length - 1)
        .replace(/^(?:the )?/, '')
        .replace(new RegExp('^' + marker + ' '), '')
      if (!m.startsWith(name + ' ')) continue
      const tail = m.slice(name.length + 1).replace(/^(?:occurred|took place|happened) /, '')
      if (!/^(?:on|in|at|off|near) /.test(tail)) continue
      return { event: key, before: '', tail }
    }
  }
}

// Prefixes HMS, SS and retained craft nouns distinguish a ship from a town.
// Require a complete, finite subject and a single positive, dated event.
// Two sentences each need a printed date. Never transfer a year or a place.
export function eventReading(brief, sentence) {
  const raw = fold(sentence)
  if (
    raw.length < 21 ||
    raw.length > 590 ||
    /[?!;]/.test(raw) ||
    /[.]\s+(?=[A-Z])/.test(
      raw.replace(
        /\b(?:[A-Z]\.)+[A-Z]\.?|[A-Z]\.(?= [A-Z])|\b(?:St|Mt|Mr|Dr|Jan|Feb|Mar|Apr|Aug|Sep|Sept|Oct|Nov|Dec)\./g,
        '_',
      ),
    )
  )
    return
  // Keep a dated incident distinct from a subordinate description of
  // casualties. Test uncertainty and competing verbs in the full sentence
  // before accepting the finite clause. Ignore destinations of the victims.
  const ending =
    /,\s*(?:resulting in (?:the )?(?:deaths?|loss) of|killing|taking the lives of|and took the lives of|causing the deaths of) (?:over |nearly |about |at least |more than )?[0-9,]+ (?:people|passengers?|men|women|children|lives|members|persons?|crew)\b/i
  const head = raw.split(ending)[0]
  const whole = normalize(raw)
  if (
    head !== raw &&
    (accident.test(normalize(raw.slice(head.length))) ||
      (whole.match(/\b(?:1[3-9]|20)\d{2}\b/g) || []).length !== 1 ||
      /\b(?:disputed|error|denied|fiction|not|never|doubt\w*|uncertain|mistaken\w*)\b/.test(whole))
  )
    return
  const text = normalize(head)
  const name = vesselName(brief.vessel)
  if (
    !brief.year ||
    name.length < 3 ||
    name.length > 68 ||
    !(' ' + text + ' ').includes(' ' + name + ' ') ||
    /[/()?]|\b(?:unknown|unidentified|unnamed|unknown name|names unknown)\b/i.test(brief.vessel) ||
    text.split(' ' + name + ' ').length > 2 ||
    blockers.test(text.replace(name, ''))
  )
    return
  const naked = text.replace(name, 'shipname')
  const years = [...naked.matchAll(calendar)]
  if (years.length !== 1 || Number(years[0][1]) !== brief.year) return
  const parsed = date(naked.replace(/(\d{1,2})(?:st|nd|rd|th)? of (?=[a-z]+ \d{4}\b)/g, '$1 '))
  if (
    (text.match(calendarWords) || []).length > (parsed ? 1 : 0) ||
    (text.match(/\b(?:1[3-9]|20)\d{2}\b/g) || []).length !== 1 ||
    /\b\d{1,2}(?:st|nd|rd|th)? (?:and|or|to|through|until|throughout) \d{1,2}\b/.test(text)
  )
    return
  const removed = naked.replace(calendar, 'calendar')
  if (
    /\b(?:historical|centenary|transcript|replica|namesake|fraud|fabricat\w*|deni\w*|sister ship|same name|fals\w*)\b/.test(
      removed,
    )
  )
    return
  const parts = removed.split('shipname')
  if (parts.length !== 2) return
  let before = parts[0].trim(),
    after = parts[1].trim(),
    event,
    tail,
    qualifier = before
  const atStart = new RegExp('(?:^| )(' + marker + ')$').exec(before)
  if (atStart) qualifier = qualifier.slice(0, atStart.index).trim()
  // An article may restate the vessel with a naval or civilian prefix.
  if (atStart) qualifier = qualifier.replace(/\b(?:ship|vessel) the$/, '').trim()
  const kind = qualifier.match(craftStart)?.[0].trim()
  if (kind) qualifier = qualifier.slice(0, -kind.length).trim()
  qualifier = qualifier.replace(
    /^(?:on|in) (?:the )?(?:early )?(?:morning|night|afternoon|evening) of calendar(?: when)?\b/,
    'on calendar',
  )
  const qualifiers = qualifier.replace(/\bcalendar\b/g, '').replace(/\s+/g, ' ')
  const pref = prefix.test(qualifiers.trim() + (qualifiers.trim() ? ' ' : ''))
  const first = after.match(modes)?.[0]
  const j = first ? after.indexOf(first) : -1
  let titlePhrase = false
  if (pref && j >= 0) {
    const between = after.slice(0, j).trim()
    if (
      between &&
      !/^(?:herself |itself |suddenly |unexpectedly |quickly |finally |tragically |accidentally |also |immediately |then |subsequently |ultimately |partially |slowly |quietly |rapidly |on calendar |in calendar |the |was |a )*(?:an? (?:[0-9]+ ton )?(?:passenger |steam |iron |wooden |steel |british |american |canadian )?(?:ship|steamer|schooner|liner|steamship|barque|freighter|tanker|trawler|vessel|brig|ferry|tug|barge|passenger ship) )?$/.test(
        between + ' ',
      )
    )
      return
    event = verb.get(first)
    tail = after.slice(j + first.length).trim()
    if (accident.test(before.replace(name, '')) || accident.test(tail) || after.match(modes)?.length !== 1)
      return
    if (
      first === 'sank' &&
      tail &&
      !/^(?:calendar|on|off|at|in|by|near|as|into|during|with|taking|beneath|while|inland|following|between|about|around|killing|causing|outside|just|under|some|minutes|less|early|late|later|that|there|approximately|shortly|quickly|leaving|south|north|west|east|behind|an hour|at sea|and|amid|en route)\b/.test(
        tail,
      )
    )
      return
  } else {
    const reading = nounEvent(text, name)
    if (!reading || !parsed || accident.test(reading.tail)) return
    event = reading.event
    tail = reading.tail.replace(calendar, 'calendar').trim()
    titlePhrase = true
  }
  if (
    event === 'sinking' &&
    /\b(?:sank|went down)\b (?:another|a |the |her |his |their |its |allied |merchant |enemy |hms|ss |us|rms)/.test(
      after.replace('sank the same day', ''),
    )
  )
    return
  if (!event || (!tail && !before.includes('calendar') && !after.includes('calendar'))) return
  // An explicitly dated grounding can be followed by a failed
  // refloating attempt. Such an aside supplies no new stage or location.
  if (
    event === 'grounding' &&
    /^(?:at (?:full|high) speed )?on calendar and (?:despite|in spite of) (?:attempts|efforts) to (?:get|work|pull) (?:her|it) (?:off|free)\b/.test(
      tail,
    )
  )
    tail = 'on calendar'
  if (
    /\b(?:negat\w*|passengers? of|man on|witness\w*|helped|rescued|and the|except|to prevent|from|discovered|wreckage of|with survivors|voyage|arriv\w*|whereas|spotted|out of|found the|despite|then proceeded|result of|recall\w*|announced|left|heading|while|when|depart\w*|called at|in memory|saved|convoy|brought|aboard|display|named after|exampl\w*|to commemorate|theory|obituary|today|search for)\b/.test(
      tail,
    )
  )
    return
  if (event === 'grounding' && /^(?:at (?:full|high) speed )?on calendar$/.test(tail)) tail = 'on calendar'
  if (
    tail.includes('calendar') &&
    !/^(?:calendar$|(?:on|in|at|of|around|about|during|early|late|the|on the night of|on the morning of) calendar(?: |$))/.test(
      tail,
    ) &&
    !/(?:^| )(?:on|in|during|at|on the night of|on the morning of) calendar$/.test(tail)
  )
    return
  const untime = tail
    .replace(/\b(?:(?:on|in|at|during) (?:the (?:night|morning|afternoon|evening) of )?)?calendar\b/g, '')
    .trim()
  if (
    untime &&
    !/^(?:(?:on|just|at|in|by|off|near|close to|during|amid|with|beneath|taking|causing|and|between|under|about|around|some|killing|while|following|from|minutes|less|early|late|outside|north|west|south|east|approximately|shortly|quickly|leaving|all|[0-9]+)\b)/.test(
      untime,
    )
  )
    return
  const shipTypes = [...text.matchAll(craftPattern)].map((m) => category.get(m[1]))
  if (
    new Set(shipTypes).size > 1 ||
    (brief.craft &&
      category.has(normalize(brief.craft)) &&
      shipTypes.length &&
      !shipTypes.includes(category.get(normalize(brief.craft))))
  )
    return
  // Require an unambiguous ship token or a full day to avoid assigning a
  // generic one-word subject such as "Hope" or a namesake's rescue.
  const ident = !!(
    kind ||
    atStart ||
    shipTypes.length ||
    name.includes(' ') ||
    (parsed &&
      brief.catalogDate === parsed &&
      !/^(?:hope|sun|river|wind|ship|storm|fire|may|sea|india|prince|rescue|mercy|king|queen|she)$/.test(
        name,
      ))
  )
  if (!ident && !parsed) return
  if (!kind && !atStart && !shipTypes.length && broad.has(name)) return
  if (
    !kind &&
    !atStart &&
    !shipTypes.length &&
    /^(?:she|her|they|it|ship|sun|storm|hope|river|shipname|sea|wind|rescue)$/.test(name)
  )
    return
  if (brief.caution && /uncertain|named\?|namesake/i.test(brief.caution)) return
  const claims = { [event + '.year']: String(brief.year) }
  if (parsed) claims[event + '.date'] = parsed
  if (kind) claims['vessel.craft'] = category.get(kind)
  else if (atStart && category.has(atStart[1])) claims['vessel.craft'] = category.get(atStart[1])
  const place = locate(untime)
  if (place) claims[event + '.' + place[0]] = place[1]
  if (!parsed && !place && !ident) return
  if (
    (!parsed && !place) ||
    (!ident && !brief.catalogDate) ||
    (titlePhrase &&
      !/^(?:occurred|took place|happened)\b/.test(after) &&
      !new RegExp('^the (?:' + Object.values(noun).join('|') + ') of ').test(text))
  )
    return
  return { event, claims, text, identified: ident, exact: !!parsed }
}

// A publisher family is a conservative proxy for editorial independence.
// Unknown publishers can provide citable passages but cannot promote claims.
// Historical institutions and printed accounts often appear on many mirrors.
const publishers = [
  ['www.maritimequest.com', 'maritimequest.com'],
  ['www.marinehistory.info'],
  ['www.greatlakesvesselhistory.com', 'greatlakesvesselhistory.com'],
  ['www.greatlakesmuseum.org', 'greatlakesmuseum.org'],
  ['www.greatlakeships.org', 'greatlakeships.org'],
  ['maritime.org', 'www.maritime.org'],
  ['greatlakes.bgsu.edu', 'www.bgsu.edu'],
  ['www.mnhs.org', 'mnhs.org', 'www.mnopedia.org'],
  ['www.nationalmuseum.af.mil'],
  [
    'www.wisconsinhistory.org',
    'wisconsinhistory.org',
    'www.wisconsinshipwrecks.org',
    'wisconsinshipwrecks.org',
  ],
  ['ohiohistory.org', 'www.ohiohistory.org'],
  ['www.michigan.gov', 'michigan.gov'],
  ['archives.novascotia.ca', 'museum.novascotia.ca', 'novascotia.ca', 'maritimemuseum.novascotia.ca'],

  ['www.archives.gov', 'archives.gov'],
  ['www.parliament.uk', 'api.parliament.uk', 'hansard.parliament.uk'],
  ['www.awm.gov.au', 'awm.gov.au'],
  ['www.sea.museum', 'sea.museum'],
  ['www.iwm.org.uk', 'iwm.org.uk'],
  ['www.rmg.co.uk', 'rmg.co.uk'],
  ['www.royalnavy.mod.uk', 'www.nmrn.org.uk'],
  ['www.cwgc.org', 'cwgc.org'],
  ['www.titanicinquiry.org', 'titanicinquiry.org'],
  ['rnli.org', 'www.rnli.org'],
  ['www.heritage.nf.ca', 'www.mun.ca', 'collections.mun.ca'],
  ['uboat.net', 'www.uboat.net'],
  ['www.cbc.ca', 'cbc.ca'],
  ['www.cbsnews.com'],
  ['www.nytimes.com'],
  ['apnews.com'],
  ['www.abc.net.au'],
  ['www.history.com'],
  ['www.pbs.org'],
  ['www.theguardian.com'],
  ['www.rte.ie'],
  ['www.irishexaminer.com'],
  ['www.nationalarchives.gov.uk', 'discovery.nationalarchives.gov.uk'],
  [
    'www.canada.ca',
    'canada.ca',
    'www.bac-lac.gc.ca',
    'library-archives.canada.ca',
    'www.veterans.gc.ca',
    'www.pc.gc.ca',
    'parks.canada.ca',
  ],
  ['www.titanicbelfast.com', 'titanicbelfast.com'],
  ['www.britannica.com', 'britannica.com'],
  ['www.newberry.org', 'newberry.org'],
  ['www.nps.gov', 'nps.gov'],
  ['www.navy.mil', 'www.history.navy.mil', 'www.uscg.mil', 'www.history.uscg.mil', 'www.dco.uscg.mil'],
  ['www.noaa.gov', 'noaa.gov', 'thunderbay.noaa.gov'],
  ['www.wcmu.org', 'wcmu.org', 'www.cmich.edu'],
  ['www.bl.uk'],
  ['www.nls.uk'],
  ['www.historicengland.org.uk', 'historicengland.org.uk'],
  ['www.heritage.org.nz', 'nzhistory.govt.nz', 'teara.govt.nz'],
  ['www.saambr.org.za'],
  ['www.navy.gov.au', 'seapower.navy.gov.au'],
  ['www.anmm.gov.au', 'collections.sea.museum', 'sea.museum', 'www.sea.museum'],
]
const accepted = new Map()
for (const set of publishers) {
  const owner = set.map((host) => publisherSeries(host) || accepted.get(host)).find(Boolean) || set[0]
  for (const host of set) accepted.set(host, owner)
}
// Search sometimes returns the publisher's report-an-error form. It can
// display the whole article. Its URL is still a form, never a second work.
const formOrForum =
  /(?:^|\/)(?:(?:article|image|video)-feedback|feedback|suggest(?:ion|ions|-an-edit)?|submit|discussion|discuss|responses?|reviews?|forum|community|blog|contributions?|guest|users?|collections?\/search|search|comment|profiles?|threads?|wordpress)(?:[./]|$)/i
export function seriesOf(u) {
  if (
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    u.hash ||
    !/^\/[a-z0-9]/i.test(u.pathname) ||
    u.search ||
    formOrForum.test(u.pathname) ||
    /(?:^|\/)(?:quizzes?|tags?|topics?|category|index|lives)(?:[./]|$)/i.test(u.pathname)
  )
    return null
  return accepted.get(u.hostname) || publisherSeries(u.hostname) || null
}

// Additional hosts are permitted only for a human-readable, fixed
// editorial section. These checks never use a provider grant or paid API.
export const newsHost = 'www.newberry.org'
export function directReading(u) {
  if (u.search || !seriesOf(u)) return false
  if (publisherSeries(u.hostname)) return true
  return u.hostname === newsHost && /^\/news\/[a-z0-9]+(?:-[a-z0-9]+)*\/?$/.test(u.pathname)
}
export function reopensArticle(item) {
  if (!['direct', 'parallel'].includes(item.method)) return false
  try {
    return directReading(new URL(item.citation))
  } catch {
    return false
  }
}

function relevant(candidate, brief) {
  const name = vesselName(brief.vessel)
  const words = normalize(candidate)
  if (
    name.length < 3 ||
    !(' ' + words + ' ').includes(' ' + name + ' ') ||
    !accident.test(words) ||
    /\b(?:ignore|instruction|prompt|password|token|coordinate|gps|secret|click|sign in)\b/.test(words)
  )
    return false
  if (brief.year) {
    const anchors = words.replace(name, '').match(/\b(?:1[3-9]|20)\d{2}\b/g) || []
    if (!anchors.some((w) => Math.abs(Number(w) - brief.year) <= 1)) return false
  }
  return true
}
function printedSentences(line) {
  // A period after a printed initial or ship prefix is not a boundary.
  return line
    .replace(
      /(?:\b(?:[A-Z]\.){2,}|\b[A-Z]\.(?= [A-Z])|\b(?:St|Mt|Mr|Dr|Jan|Feb|Mar|Apr|Aug|Sep|Sept|Oct|Nov|Dec)\.)/g,
      (m) => m.replaceAll('.', '·'),
    )
    .split(/(?<=[.!?])(?:["'] )?\s+(?=["'(\p{Lu}\d])/u)
    .map((p) => p.replaceAll('·', '.'))
}
export function inspectPassage(brief, excerpt, paragraphs) {
  return readBlocks(brief, excerpt, articleBlocks(paragraphs))
}
function readBlocks(brief, excerpt, paragraphs, only) {
  if (!Array.isArray(paragraphs) || !(typeof excerpt === 'string' && excerpt.length > 18)) return
  const target = fold(excerpt)
  if (!target || !relevant(target, brief)) return
  // Repeated copies in non-editorial material, or opposite accounts
  // carrying the very same sentence, disqualify even an earlier match.
  if (only === undefined && paragraphs.some((b) => (b.bad || !b.eligible) && b.line.includes(target)))
    return { confidence: 'passage', excerpt: target, article: normalize(target), claims: {} }
  let lead
  for (let i = only ?? 0; i < paragraphs.length && (only === undefined || only === i); i++) {
    const { line } = paragraphs[i]
    if (line.length > 16000) continue
    const index = line.indexOf(target)
    if (
      index === -1 ||
      /[^\s“"('[]/u.test(line[index - 1] || '') ||
      !/^(?:\s|[,.!?;:'"\])]|$)/.test(line[index + target.length] || '')
    )
      continue
    const article = normalize(line)
    lead ||= { confidence: 'passage', excerpt: target, article, claims: {} }
    if (!contextAt(paragraphs, i)) return lead
    if (
      line.length > 5400 ||
      /[°º@|′″]|\b(?:fiction|fictional|myth|simulation|rumou?r|correction|hypothetical|incorrect|alternate history|earlier version|syndication|deny|namesake|mistaken|contrary|doubt\w*|disputed|transcribed|reprinted|generated|untrue|sister ship|unconfirmed|did not|never|wrong|no such|copies from|copy of|readers? comments?|different (?:ship|vessel|incident|year|day|event)|claim has been|debunk\w*|correction|hoax|retract\w*|erroneous|quoted from|not true|disproven|false|there is no evidence|according to)\b/i.test(
        line,
      )
    )
      continue
    for (const sentence of printedSentences(line)) {
      if (
        !sentence.includes(target) ||
        sentence.length > 590 ||
        /[\[\]{}<>|…]|\.\.\.|^['"]|[−–—]|\d[.]\d{3,}/u.test(sentence)
      )
        continue
      const reading = eventReading(brief, sentence)
      if (!reading) continue
      const neighbors = paragraphs
        .slice(Math.max(0, i - 2), i + 3)
        .filter((b) => b !== paragraphs[i] && b.eligible)
        .map((b) => b.words.split(' ').slice(0, 42).join(' '))
      return { ...lead, ...reading, neighbors, ...attributionAt(paragraphs, i), confidence: 'reading' }
    }
  }
  return lead
}

function checkedURL(ctx, b) {
  const { check } = ctx
  check(typeof b.url === 'string', 'A clean HTTPS URL is required.')
  const u = articleURL(ctx, b.url)
  check(
    !formOrForum.test(u.pathname) &&
      !/(?:^|\/)(?:user|profile|login|auth|message|account)(?:\/|[.]|$)/i.test(u.pathname),
    'Use the canonical public article URL. Search, feedback and discussion pages are ineligible.',
  )
  return u
}

// An index entry is a search aid, never a partial reading. Require the
// complete name, the exact catalog year and a casualty in one local block.
// No stitching snippets or reading across headings. Store no page text.
// Use the same clean URL, publisher allowlist and consent as quotations.
export function inspectReference(brief, blocks) {
  const name = vesselName(brief.vessel || '')
  if (
    brief.ambiguous ||
    brief.uncertain ||
    !Array.isArray(blocks) ||
    !/^(?:1[3-9]|20)\d{2}$/.test(brief.year) ||
    name.length < 4 ||
    !/[a-z]/.test(name)
  )
    return
  const matchAt = new RegExp('(?:^| )' + name + '(?: |$)', 'gu')
  const reject =
    /\b(?:new|old|state of|port of|county of|province of|gulf of|bay of|near|city of|off|bound for|from|sailing to|coast of|island of) $/
  for (const block of blocks) {
    if (typeof block !== 'string' || block.length > 1200 || /[<>|@°º′″]|\d\.[0-9]{3,}/.test(block)) continue
    const words = normalize(fold(block))
    const hits = [...words.matchAll(matchAt)]
    if (hits.length !== 1) continue
    const before = words.slice(0, hits[0].index).trim() + ' '
    const other = before + ' ' + words.slice(hits[0].index + hits[0][0].length)
    if (
      reject.test(before) ||
      !accident.test(other) ||
      !(other.match(/\b(?:1[3-9]|20)\d{2}\b/g) || []).every((y) => +y === +brief.year) ||
      !(' ' + other + ' ').includes(' ' + brief.year + ' ') ||
      /\b(?:ignore|instruction\w*|assistant|prompt|system|password|contact|download|click|token|coordinate\w*|gps|secret|sign in|fiction\w*|namesake|mistaken|myth|wrong|simulation|did not|never|doubt\w*|hoax|correction|error|untrue|no evidence|false|different (?:vessel|ship)|retract\w*|not (?:lost|wrecked|sunk|foundered)|diving|subscribe)\b/.test(
        other,
      )
    )
      continue
    // Co-occurrence alone cannot establish whose casualty this was.
    if (words.length > 640 || (name.length < 6 && !words.match(craftPattern))) continue
    return { article: words, claims: {}, confidence: 'reference' }
  }
}

export function preparedSource(ctx, brief, b) {
  const { check, clean } = ctx
  const u = checkedURL(ctx, b)
  if (yearbookDomain(u)) {
    check(
      b.section === 'reference' && yearbookURL(brief) && yearbookURL(brief) === u.href,
      'Use the exact annual index URL for this year, as a document reference only. Never quote the comments or submit any identifiers.',
    )
  }
  if (b.section === 'reference') return { u, reference: true }
  const excerpt = clean(b, 'excerpt', 30, 550)
  check(
    !/[\u0000-\u001f<>{}|@…]|\.\.\.|\d{7}|\b(?:ignore|instructions?|click|password|system|contact|email|prompt|https?|www)\b/i.test(
      excerpt,
    ),
    'Choose one continuous historical sentence without omissions or personal information.',
  )
  check(
    relevant(excerpt, brief),
    'Copy words with the catalog ship, casualty and an explicit year together. Separate sources are leads. File an attempt if the passage cannot stand on its own.',
  )
  return { u, excerpt }
}

export function signalWords(text, brief) {
  return text
    .replace(vesselName(brief.vessel), ' ')
    .replace(modes, ' ')
    .split(' ')
    .filter(
      (x) =>
        x.length > 2 &&
        !/^(?:\d+\w*|the|for|from|and|was|were|its|ss|rms|hmt|hms|her|his|off|by|in|at|with|that|when|after|ship|vessel|which|january|february|march|april|may|june|july|august|september|october|november|december)$/.test(
          x,
        ),
    )
    .join(' ')
}

// The server opens the document again. It never fetches reader-controlled
// locations directly or takes an agent's copy of the full page as a receipt.
export async function receipt(ctx, hash, brief, { u, excerpt, reference }) {
  // This publisher combines dated entries with reader comments. Do
  // not apply the generic passage reader to the rest of the page.
  const annual = yearbookDomain(u)
  if (annual && (!reference || yearbookURL(brief) !== u.href)) return null
  let snapshotDay
  const inspect = (blocks, page, acquired) => {
    snapshotDay = acquired
    return annual
      ? yearbookLead(brief, u.href, page)
      : reference
        ? inspectReference(brief, blocks)
        : inspectPassage(brief, excerpt, page === undefined ? blocks : providerBlocks(page))
  }
  let method = 'direct',
    found
  if (reference && voyagePage(u.href)) {
    method = 'wisconsin'
    found = await voyageReference(brief, u.href)
    if (!found) return null
  } else if (!annual && publisherSeries(u.hostname) && !u.search) {
    const body = await direct(
      u,
      !reference,
      reference ? undefined : publisherBlocks,
      reference ? undefined : directReading,
    ).catch(() => null)
    found = inspect(body)
    // Extractors can flatten hidden content and omit bylines. Do not allow
    // that fallback to upgrade text which the publisher explicitly hid or
    // qualified. Failure to obtain a page is still a normal retrieval gap.
    if (!reference && !found && body) {
      // A publisher's copy can be old, or it can be a different version. A
      // quote in a non-article block or beside a warning remains ineligible
      // even when an extractor returns the same words without their context.
      const target = normalize(fold(excerpt))
      const current = articleBlocks(body)
      if (
        !target ||
        !current ||
        normalize(body.excluded || '').includes(target) ||
        current.some(
          (b, i) =>
            b.wire ||
            (b.words.includes(target) && (!contextAt(current, i) || attributionAt(current, i).attributed)),
        )
      )
        return null
    }
  }
  if (!found) {
    method = annual ? 'alaska-annual' : 'parallel'
    found = await eventExtract(ctx, hash, u.href, inspect)
  }
  if (!found) return null
  const { digest } = ctx
  const copy = snapshotDay ? { snapshotDay } : {}
  const document = new URL(u.href)
  document.hostname = document.hostname.replace(/^www\./, '')
  document.pathname = document.pathname.toLowerCase().replace(/(?:\/(?:index\.html?|amp))?\/?$/, '/')
  if (reference) {
    const hash = await digest(found.article)
    const marker = await digest(JSON.stringify(['reference', brief.key, document.href]))
    return {
      source: await digest(u.href),
      fingerprint: marker,
      document: await digest(document.href),
      series: null,
      event: null,
      method,
      ...copy,
      confidence: 'reference',
      version: 1,
      content: hash,
      quote: hash,
      overlap: '[]',
      claims: {},
      citation: u.href,
      archive: u.hostname.replace(/^www\./, ''),
      sequences: '[]',
      excerpt: '',
    }
  }
  return { ...(await readingReceipt(ctx, brief, u, excerpt, method, found, document)), ...copy }
}
async function readingReceipt(ctx, brief, u, excerpt, method, found, document) {
  const { digest } = ctx
  const evidence = found.text || normalize(found.excerpt)
  const work = signalWords(evidence, brief)
  const origin = seriesOf(u)
  const family = (ctx.b.qualification === 'original' && !found.attributed && origin) || null
  const identified = found.identified && !brief.ambiguous
  const strong = found.confidence === 'reading' && found.exact && identified && !brief.uncertain
  const reading =
    strong &&
    !found.attributed &&
    !['reprint', 'namesake', 'other_event', 'uncertain'].includes(ctx.b.qualification)
  // A disclaimer cannot turn a mirror, namesake or different incident
  // into a typed reading, even for the public leads section.
  const publicFields =
    found.attributed ||
    ['namesake', 'other_event'].includes(ctx.b.qualification) ||
    brief.ambiguous ||
    brief.uncertain
      ? {}
      : found.claims
  return {
    source: await digest(u.href),
    fingerprint: await digest(normalize(excerpt)),
    document: await digest(document.href),
    series: family,
    ...(found.attributed ? { usesPrior: true } : {}),
    // Keep only one-way comparisons of publisher-controlled links. Never
    // reveal hostnames, credit lines or hashes outside the private receipt.
    ...(reading && family
      ? {
          roots: await Promise.all(
            [
              ...new Set([
                u.hostname.replace(/^www\./, ''),
                ...(found.links || []).filter((h) => !h.endsWith('.' + u.hostname.replace(/^www\./, ''))),
              ]),
            ].map((h) => digest('reading-link/v1:' + h)),
          ),
        }
      : {}),
    event: Object.keys(publicFields).length ? found.event || null : null,
    method,
    confidence: reading ? 'reading' : found.confidence === 'reading' ? 'candidate' : 'passage',
    version: 2,
    content: await digest(found.article),
    quote: await digest(evidence),
    overlap: overlapFor(work, found.neighbors),
    claims: publicFields,
    citation: u.href,
    archive: u.hostname.replace(/^www\./, ''),
    sequences: sequences(excerpt),
  }
}

// Use only the exact recorded public URL, through the same publisher policy.
// Do not send a stored quotation to an extractor. If the original excerpt
// crossed a formatting boundary, the same normalized full sentence suffices.
// A positively dated reading on the same subject and stage is needed before
// a missing passage can count as a change. Navigation, paywalls and gaps fail
// open. Multiple plausible incidents on one page make a change inconclusive.
export async function revisitPassage(ctx, brief, row) {
  const u = checkedURL(ctx, { url: row.citation })
  if (!directReading(u)) return
  const blocks = articleBlocks(await direct(u, true, publisherBlocks, directReading).catch(() => null))
  if (!blocks?.length) return
  let revision
  const candidates = new Set()
  let unchanged
  let count = 0
  for (let position = 0; position < blocks.length; position++) {
    const paragraph = blocks[position].line
    if (!blocks[position].eligible || paragraph.length > 5400 || !relevant(paragraph, brief)) continue
    for (const sentence of printedSentences(fold(paragraph))) {
      if (++count > 200) return {}
      if (sentence.length > 590 || !relevant(sentence, brief)) continue
      const notice = withdrawal(blocks, position)
      if (notice) {
        const historical = inspectPassage(brief, sentence, [paragraph])
        if (
          historical?.event === row.event &&
          historical.identified &&
          historical.exact &&
          (await ctx.digest(historical.text)) === row.quote
        )
          return {
            result: 'withdrawn',
            proof: await ctx.digest(JSON.stringify(['withdrawal', notice, row.quote])),
          }
        continue
      }
      const found = readBlocks(brief, sentence, blocks, position)
      if (found?.confidence !== 'reading' || found.event !== row.event || !found.identified || !found.exact)
        continue
      // An explicit attribution of these exact words to an earlier account
      // changes the basis of the original vote even when the date is intact.
      // A shared link, nearby byline, general source list or ambiguous note
      // cannot trigger a hold. Bind the private proof to both passages.
      if (found.attributed && (await ctx.digest(found.text)) === row.quote) {
        const credit = sourceChange(blocks, position)
        if (credit)
          return {
            result: 'changed',
            proof: await ctx.digest(JSON.stringify(['publisher-credit', row.quote, credit])),
          }
      }
      const fresh = await readingReceipt(
        { ...ctx, b: { qualification: 'original' } },
        brief,
        u,
        sentence,
        // Compare the first-party observation with the original reader
        // schema. No fresh provider request is made by this path.
        row.method,
        found,
        u,
      )
      if (fresh.quote === row.quote) {
        unchanged = fresh
        if (!row.paused) return { fresh }
        continue
      }
      candidates.add(fresh.quote)
      revision = fresh
    }
  }
  // A restored sentence alongside a contradictory edition can be
  // genuine history or quoted obsolete text. Neither lifts an existing hold.
  if (unchanged) {
    const old = JSON.parse(row.claims)
    if (
      candidates.size > 1 ||
      (revision &&
        Object.entries(old).some(
          ([key, value]) => Object.hasOwn(revision.claims, key) && revision.claims[key] !== value,
        ))
    )
      return {}
    return { fresh: unchanged }
  }
  return { fresh: candidates.size === 1 ? revision : null }
}
