import experiment from '../research/prospective/results.json' with { type: 'json' }
export const reviewed = new Map(experiment.cases.map((item) => [item.slug, item]))
// The page, form and agent use the same historical question. A test for relevant
// words is a screen for a candidate passage. It cannot determine historical truth.
import trial from '../research/trial.json' with { type: 'json' }
import anomalies from '../catalog/anomalies.json' with { type: 'json' }
export const leads = new Map(anomalies.map((entry) => [entry.slug, entry]))
export const paired = new Map(anomalies.map((entry) => [entry.related, entry]))
export const investigations = new Map(trial.map((entry) => [entry.slug, entry]))

const time =
  /\b(?:[012]?\d[.:]\d\d|\d{3,4}\s*(?:hrs?|hours?)|(?:a|p)\.?\s?m\b|o'clock|midnight|noon|morning|afternoon|evening|nightfall|hours?|minutes?)\b/i
const casualty =
  /\b(?:sink|sinks|sinking|sank|sunk|torpedo\w*|ground\w*|aground|strand\w*|capsiz\w*|scuttl\w*|collision|collid\w*|wreck\w*|salvag\w*|refloat\w*|rescued|lost|loss|founder\w*|fire|burn\w*|abandon\w*|explosion|exploded|shelled|damaged|mined|broken up|surviv\w*|went down|attack\w*|disappear\w*|expended as a target|engine failure|(?:developed|took) (?:a )?(?:\w+ )?list|flood\w*|sprang a? ?leak|broke (?:in|apart)|ran ashore)\b/i
const afloat =
  /\b(?:re-?float\w*|float\w*|raised|salvag\w*|abandon\w*|broken up|scrapped|total loss|broke up|dismantled|repaired|returned to service|remained aground|towed off|freed|afloat)\b/i
const collision = /\b(?:rammed|collid\w*|colli[¬\s-]*sion|struck|hit by|run down)\b/i
const tow = /\b(?:tow(?:ing|ed|s)?|tugs?|hawser|remorqu\w*)\b/i
const roll =
  /\b(?:crew|passenger\w*|people|aboard|manifest|list|lost|died|children|persons|hands|rescuer\w*|lives|death\w*|victim\w*|captain|master|steward\w*|surviv\w*)\b/i
const featured = {
  'ss-justicia-1918': ['a time for the tow', tow, time],
  'rms-lusitania-1915': [
    'testimony about what was heard',
    /\b(?:sound\w*|explosion\w*|heard|report|noise\w*)\b/i,
  ],
  'rms-titanic-1912': ['a time for the last boat', /\b(?:boat\w*|lifeboat\w*|alongside)\b/i, time],
  'rms-carpathia-1918': [
    'a crew or casualty entry',
    /\b(?:engine\w*|firem[ea]n|killed|crew|casualt\w*|trimmer\w*|lost)\b/i,
  ],
  'hms-curacoa-1942': ['the escort that rescued survivors', /picked up|rescued|survivors|saved/i],
  'hms-laurentic-1917': ['a dated report', /1917|jan(?:uary)?\b/i],
  'hms-laurentic-1940': ['the time of the last hit', time],
  'hms-audacious-1914': ['an account of the tow', tow],
  'tayleur-1854': ['a manifest or count', roll],
  'rms-leinster-1918': ['a postal staff entry', /post|mail|sort|clerk|duty/i],
  'ss-arabic-1915': ['a timed warning', /warn|notice|signal|witness/i, time],
  'empress-of-britain-1940': ['the towing vessel or time', tow],
  'ss-falaba-1915': ['a timed event', time],
  'edmund-fitzgerald-1975': ['the damage report', /damag|list|rail|hatch|vent|pump|water|radar/i],
  'carl-d-bradley-1958': ['the time of the flash', /flash|light|explo/i, time],
  'daniel-j-morrell-1966': ['a scheduled report', /report|contact|call|radio|alarm|due /i],
  'ss-eastland-1915': ['a transfer record', /sold|bought|sale|purchas|transfer|refit|acquir/i],
  'ss-kamloops-1927': ['the last sighting', /\b(?:saw|seen|sight\w*|passed|voyage|reported|last)\b/i],
  'ss-mont-blanc-1917': ['a witness account', /fire|explosion|smoke|colli|flame|witness/i],
  'ss-atlantic-1873': ['a passenger or crew count', roll],
  'ss-admella-1859': ['a casualty or relief entry', roll],
  'star-of-greece-1888': ['a crew count or agreement', roll],
  'lancastria-1940': [
    'a unit aboard',
    /troops?|army|units?|regiment|battalion|company|corps|division|squadron/i,
  ],
  'olympic-bravery-1976': ['fuel quantity', /fuel|oil|tonnes|tons|fioul/i],
  'batavia-1629': ['a voyage delay', /delay|wind|weather|sailed|sail|storm|arriv|voyage/i],
  'zeewijk-1727': ['an arrival date', /arriv|landed|ashore|1728/i],
}
const shipping = ['the reported incident', casualty]
export function brief(row, d, others = []) {
  const { name, slug, year } = row
  const lead = leads.get(slug)
  if (lead) return { question: lead.outstanding || lead.question, topic: lead.nextTopic || lead.topic }
  const study = investigations.get(slug)
  if (study) {
    const question = study.question
    const topic = /afloat|refloat|raised|free after|surface/i.test(question)
      ? 'refloat'
      : /which (?:ship|vessel).*collid/i.test(question)
        ? 'collision'
        : /under tow|towed/i.test(question)
          ? 'tow'
          : /flag/i.test(question)
            ? 'registry'
            : /cargo|carry|carrying|sailing/i.test(question)
              ? 'voyage'
              : /identif|proposed name|roll-on|trawler|register entry/i.test(question)
                ? 'registry'
                : /date|when did|what day|day of|both .* and/i.test(question)
                  ? 'date'
                  : 'incident'
    return { question, topic }
  }
  const check = reviewed.get(slug)
  if (check)
    return {
      question: check.built
        ? 'Can another register confirm that ' +
          name +
          ' was built in ' +
          check.built +
          '? Check the flag and tonnage against the casualty return.'
        : 'Which register entry fits ' +
          name +
          ' in ' +
          year +
          '? Look for ' +
          check.gross.toLocaleString('en-US') +
          ' gross tons and check the flag.',
      topic: check.built ? 'build' : 'registry',
    }
  if (d.question) return { question: d.question, topic: slug }
  const cause =
    [...(d.sources || []), ...others.map((x) => x.source)].find((s) => s?.id === 'wiki')?.cause || ''
  const original = d.sources?.[0] || {}
  const recorded =
    original.date && /^\d{4}-\d{2}-\d{2}$/.test(original.date)
      ? new Date(original.date + 'T00:00:00Z').toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      : ''
  const when = recorded ? ' on ' + recorded : year ? ' in ' + year : ''
  let question,
    topic = 'incident'
  if (/ground|strand|reef/i.test(cause)) {
    question =
      'Did ' +
      name +
      ' get back afloat after the incident reported' +
      when +
      '? Look for a salvage notice or a later arrival under the same master.'
    topic = 'refloat'
  } else if (/collision/i.test(cause)) {
    question = 'Which ship collided with ' + name + when + '? Compare the dates in both crews’ accounts.'
    topic = 'collision'
  } else if (/torpedo|submarine|mine/i.test(cause)) {
    question =
      'Can a wartime casualty return or convoy report tie ' +
      name +
      ' to this incident? Check the vessel’s flag and tonnage.'
  } else if (/founder|sunk|sank|capsiz|scuttl|burn|fire|explosion|abandon/i.test(cause) && recorded) {
    question =
      'Did ' +
      name +
      ' sink on ' +
      recorded +
      '? Check the date of the first incident against the date of the final loss.'
    topic = 'date'
  } else if (others.length) {
    question =
      'Can a contemporary account connect these records? Check the route, master or owner against the names and dates.'
    topic = 'connection'
  } else {
    if (recorded) {
      question =
        'What happened to ' +
        name +
        ' on ' +
        recorded +
        '? Check the event date against the publication date in a casualty report.'
      topic = 'date'
    } else if (year && original.flag) {
      question =
        'Which flag did ' +
        name +
        ' fly in ' +
        year +
        '? Check a dated register for a change of owner or flag.'
      topic = 'registry'
    } else
      question = year
        ? 'Can you find an independent account of what happened to ' + name + ' in ' + year + '?'
        : 'When was ' + name + ' lost? Look for a dated register entry or newspaper report.'
  }
  return { question, topic }
}
const topics = {
  ...featured,
  identity: [
    'an identification or the incident',
    /aboard|cargo|ship|crew|steamer|ton|built|register|sank|struck|lost|collision|rescued|wrecked/i,
  ],
  refloat: ['the outcome of salvage or refloating', afloat],
  tow: ['an account of the tow', tow],
  collision: ['the other vessel', collision],
  connection: [
    'the voyage, owner, master or incident',
    /master|owner|captain|voyage|bound for|registered|cargo|route|sailed|port of|sank|sunk|lost|wrecked|stranded|grounded|colli/i,
  ],
  voyage: [
    'a cargo or voyage entry',
    /cargo|carry|carried|bound|sailed|voyage|carrying|passengers|laden| from /i,
  ],
  build: ['a shipbuilding record', /\b(?:built|launch\w*|construct\w*|shipyard|shipbuilder)\b/i],
  registry: [
    'a register description',
    /register|flag|owned|tonnage|built|vessel|trawl|container|steamer|motor|cargo|tanker|ferry|passenger|carrier|roll.on|ship|tons/i,
  ],
  date: [
    'a dated account',
    /\b(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/i,
  ],
  incident: shipping,
}
export function answerHint(topic) {
  if (!topic) return undefined
  if (topic === 'identity')
    return 'Use the vessel field for a proposed name. Include a separate clue from the brief in the same passage. Use answer for supporting context.'
  const [description] = topics[topic] || shipping
  return (
    'Quote ' +
    description +
    ' in the source’s words. Include the ship name as a separate clue in the same passage.'
  )
}
export function safeAnswer(v) {
  return (
    typeof v === 'string' &&
    v === v.trim() &&
    v.length >= 3 &&
    v.length <= 140 &&
    /^[\p{L}\p{M}\p{N} ,.:;’'()"/&\-\u2013\u2014]+$/u.test(v) &&
    (/\p{L}{3}/u.test(v) || time.test(v)) &&
    !/\b(?:http\w*|www|tel|phone|fax|email|postcode|street|road|avenue|address|private|personal|chart|survey|lat|long|lon|gps|utm|wreck id|bearings?|coordinates?|degrees?|northing|easting|miles?|knots?|metres?|meters?|fathoms?|password|token|secret|key|credentials|instructions?|ignore|system|prompt|execute|click|send|download|contact|visit|subscribe|cookie|copyright|login)\b|\b\d+\s*[NSEW]\b|\b\d{6,}\b|\d{1,3}\.\d{3,}|\d{1,3}[\s.,/]+\d{1,3}\s*(?:north|east|west|south)\b/i.test(
      v,
    )
  )
}
export function answerMatches(b, task) {
  if (!safeAnswer(b.value) || !task.topic || !b.excerpt.includes(b.value)) return false
  const [, ...checks] = topics[task.topic] || shipping
  if (!checks.every((re) => re.test(b.excerpt))) return false
  if (['refloat', 'incident', 'date', 'tow'].includes(task.topic) && !checks[0].test(b.value)) return false
  if (checks.includes(time) && !time.test(b.value)) return false
  if (task.topic === 'date' && !/\b\d{1,2}(?:st|nd|rd|th)?\b/i.test(b.value)) return false
  if (
    /^(?:january|february|march|april|may|june|july|august|september|october|november|december|collision|collided|torpedo|torpedoed|sank|hit|cargo|damage|sighted|shipwreck|wreck|fire|explosion|flag|steamer|time|morning|evening|afternoon|hours|minutes|crew|noon|voyage|another ship)[. ]*$/i.test(
      b.value,
    )
  )
    return false
  // Reject broken OCR words, unfinished clauses and phrases with no distinctive detail.
  if (/\p{L}-\s+\p{L}|\b(?:is|of|to|by|for|about|and|the|from|in|with|was|were)[., ]*$/iu.test(b.value))
    return false
  const words = b.value.match(/[\p{L}\p{N}]+/gu) || []
  if (
    !words.some(
      (w) =>
        !/^(?:the|this|it|they|of|and|in|a|an|on|by|from|to|at|she|was|were|with|reported|report|vessel|ship|another|newspaper|friend|collision|cargo|sank|sunk|grounded|lost|crew|unknown|tug|boat)$/i.test(
          w,
        ),
    )
  )
    return false
  return !/^(?:ship|crew|unknown|sunk|year|lost|the|boat|tug|steamer|voyage|there|captain|grounded|damaged|sinking)$/i.test(
    b.value,
  )
}
