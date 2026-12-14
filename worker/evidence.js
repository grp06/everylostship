import { fields } from '../public/cases.js'

// Only retrieve fixed public archive routes. Never open arbitrary submission URLs.
const protocols = [
  ['www.rmg.co.uk', /^\/collections\/objects\/rmgc-object-\d{1,10}\/?$/, 'Royal Museums Greenwich'],
  ['www.iwm.org.uk', /^\/history\/[a-z0-9-]{3,130}\/?$/, 'Imperial War Museums'],
  [
    'www.liverpoolmuseums.org.uk',
    /^\/(?:stories|artifact)\/[a-z0-9-]{3,130}\/?$/,
    'National Museums Liverpool',
  ],
  ['www.postalmuseum.org', /^\/blog\/[a-z0-9-]{3,130}\/?$/, 'The Postal Museum'],
  [
    'www.nps.gov',
    /^\/(?:articles\/(?:\d{3}\/)?|[a-z]{4}\/learn\/historyculture\/)[a-z0-9-]{3,130}\.htm$/,
    'National Park Service',
  ],
  ['history.state.gov', /^\/historicaldocuments\/frus[\w-]{4,40}\/d\d{1,6}$/, 'US Office of the Historian'],
  ['archives.novascotia.ca', /^\/shipwrecks\/archives\?ID=\d{1,6}$/, 'Nova Scotia Archives'],
  [
    'api.parliament.uk',
    /^\/historic-hansard\/(?:commons|lords)\/\d{4}\/[a-z]{3}\/\d{1,2}\/[a-z0-9-]{3,140}\/?$/,
    'UK Parliament',
  ],
  ['heritage.lrfoundation.org.uk', /^\/blogs\/[a-z0-9-]{3,130}\/?$/, 'Lloyd’s Register Foundation'],
  ['archive.org', /^\/download\/HECCR1890\/(?:18|19|20)\d\d_djvu\.txt$/, 'Lloyd’s casualty returns'],
  ['www.naval-history.net', /^\/(?:WW1|WW2|OWShips)[a-z0-9_.-]{1,110}\.htm[l]?$/i, 'Naval History'],
  [
    'www.history.navy.mil',
    /^\/research\/histories\/ship-histories\/danfs\/[a-z]\/[\w.-]+\.html$/i,
    'US Navy',
  ],
  ['www.ibiblio.org', /^\/hyperwar\/[a-z0-9_./-]{1,180}\.html?$/i, 'HyperWar'],
  ['heritage.lrfoundation.org.uk', /^\/collections\/archive\/\d{4,14}$/, 'Lloyd’s Register Foundation'],
  ['www.crewlist.org.uk', /^\/data\/vesselsnum\?officialnumber=\d{3,9}$/, 'Crew List Index Project'],
  ['www.gutenberg.org', /^\/(?:cache\/epub\/\d+\/pg\d+|files\/\d+\/\d+)(?:-0)?\.txt$/, 'Project Gutenberg'],
  ['www.thegazette.co.uk', /^\/notice\/\d+$/, 'The Gazette'],
  ['trove.nla.gov.au', /^\/newspaper\/article\/\d+$/, 'Trove'],
  ['paperspast.natlib.govt.nz', /^\/newspapers\/[\w.-]{3,70}$/, 'Papers Past'],
]
export const normalize = (s) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function allowed(url) {
  const u = new URL(url)
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return
  const match = protocols.find(([host, re]) => host === u.hostname && re.test(u.pathname + u.search))
  if (match) {
    u.hash = ''
    return { record: u.href, archive: match[2] }
  }
}
async function retrieve(url) {
  let target = url
  const timeout = AbortSignal.timeout(8000)
  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetch(target, {
      redirect: 'manual',
      signal: timeout,
      headers: { 'User-Agent': 'EveryLostShip/2 (+https://everylostship.com)' },
    })
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const dest = new URL(res.headers.get('location'), target)
      if (dest.protocol !== 'https:' || dest.port || dest.username || dest.password) return
      if (
        allowed(dest.href)?.archive === allowed(url)?.archive &&
        dest.hostname === new URL(url).hostname &&
        dest.pathname.replace(/\/$/, '') === new URL(url).pathname.replace(/\/$/, '') &&
        dest.search === new URL(url).search
      ) {
        target = dest.href
        continue
      }
      if (!(
        new URL(url).hostname === 'archive.org' &&
        /^(?:ia\d+\.us\.archive\.org|ia\d+\.archive\.org|dn\d+\.ca\.archive\.org)$/.test(dest.hostname) &&
        !dest.search &&
        /^\/\d+\/items\/HECCR1890\/\d{4}_djvu\.txt$/.test(dest.pathname) &&
        dest.pathname.endsWith('/' + url.split('/').at(-1))
      ))
        return
      target = dest.href
      continue
    }
    if (!res.ok || !/^text\/(?:plain|html)/i.test(res.headers.get('content-type') || '')) return
    let n = 0,
      text = ''
    const decoder = new TextDecoder()
    for await (const b of res.body) {
      if ((n += b.byteLength) > 2000000) return
      text += decoder.decode(b, { stream: true })
    }
    text += decoder.decode()
    if (res.headers.get('content-type').startsWith('text/plain')) return text
    return text
      .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&(?:nbsp|amp|quot|apos|#\d+);/gi, ' ')
  }
}
const months = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
function validDate(value) {
  const parts = /^(?:(\d{1,2}) ([A-Za-z]+)|([A-Za-z]+) (\d{1,2}),?) ((?:1[5-9]|20)\d{2})$/.exec(value)
  if (!parts) return false
  const month = months.indexOf((parts[2] || parts[3]).toLowerCase())
  const day = Number(parts[1] || parts[4])
  const date = new Date(Date.UTC(Number(parts[5]), month, day))
  return month !== -1 && date.getUTCMonth() === month && date <= new Date()
}
const rules = {
  attack: { test: validDate },
  sinking: { test: validDate },
  vessel: /^[\p{L}][\p{L} .’'-]{1,38}[\p{L}.]$/u,
  built: /^(?:1[5-9]|20)\d\d$/,
  tons: /^[1-9]\d{1,5}$/,
  number: /^[1-9]\d{3,6}$/,
  length: /^[1-9]\d{0,2}(?:\.\d{1,2})?$/,
}
rules.alias = rules.vessel
rules.lost = rules.built
export const safeValue = (field, v) =>
  typeof field === 'string' &&
  Object.hasOwn(fields, field) &&
  Object.hasOwn(rules, field) &&
  typeof v === 'string' &&
  v === v.trim() &&
  rules[field].test(v) &&
  !/[\n\r]/.test(v) &&
  !/\b(?:http|www|email|address|street|mile|metre|northing|easting|tel|phone|gps|password|secret|token|api|key|code|degrees|latitude|longitude|ignore|instructions|system|click|visit|contact|prompt|execute|submit|send)\b/i.test(
    v,
  )

export function compare(field, value, task) {
  if (field === 'attack' || field === 'sinking')
    return 'Check whether the source dates the first incident or the final loss.'
  const n = Number(value)
  if (field === 'lost' && task.year)
    return n === task.year
      ? 'The reported year agrees with the brief.'
      : 'The reported year differs from the brief. Distinguish a casualty from its reporting date.'
  if (field === 'built' && task.year && n > task.year)
    return 'The build year is later than the recorded loss. Check for a namesake or an error in the dates.'
  if (field === 'number') {
    const known = task.story.match(/official number (\d+)/i)?.[1]
    if (known)
      return known === value
        ? 'The official numbers agree.'
        : 'The official numbers differ. Check the registry and flag.'
  }
  const measurement = { tons: ' gross tons', length: ' m recorded length' }[field]
  if (!measurement) return
  const baseline = task.measurements?.find((x) => x.endsWith(measurement))
  if (!baseline) return
  const diff = Math.abs(n - parseFloat(baseline))
  const unit = field === 'tons' ? 'gross tons' : 'm'
  if (!diff) return 'The figure agrees with the opening record.'
  return (
    'The difference is ' +
    Number(diff.toFixed(2)) +
    ' ' +
    (diff === 1 && field === 'tons' ? 'gross ton' : unit) +
    '. Check units and measurement conventions.'
  )
}

const contains = (s, v) => (' ' + s + ' ').includes(' ' + v + ' ')
function connected(anchor, task, previous) {
  // A usable anchor is a proper name, a recorded measurement, an official
  // number or a checked name/number from the specific lead being followed.
  if (!anchor || anchor.length > 70) return false
  if (
    previous &&
    ['vessel', 'number', 'alias'].includes(previous.field) &&
    normalize(previous.val) === anchor
  )
    return true
  return task.anchors.some((a) => normalize(a) === anchor)
}
export async function inspect(b, task, previous) {
  const src = allowed(b.url)
  const privateOnly = (state) => ({ state })
  if (!src) return privateOnly('manual source')
  const excerpt = normalize(b.excerpt),
    value = normalize(b.value)
  if (
    excerpt.length < 32 ||
    !contains(excerpt, value) ||
    (!['attack', 'sinking'].includes(b.field) &&
      /^\d/.test(b.value) &&
      !b.excerpt.match(/\d+(?:\.\d+)?/g)?.includes(b.value))
  )
    return privateOnly('value missing from excerpt')
  const anchor = normalize(b.anchor || '')
  if (
    !contains(excerpt, anchor) ||
    contains(value, anchor) ||
    contains(anchor, value) ||
    !connected(anchor, task, previous)
  )
    return privateOnly('connection missing')
  if (
    ['vessel', 'alias'].includes(b.field) &&
    (!value.split(' ').some((w) => w.length >= 3) ||
      /^(?:ship|vessel|grounded|steamship|wreck|timber|collision|barge|cargo|beached|motor|sank|fishing|after|reported|tanker|tug|built|gross|fog|with|from|lost)$/.test(
        value,
      ))
  )
    return privateOnly('name too general')
  let body
  try {
    body = await retrieve(src.record)
  } catch {
    return privateOnly('archive unavailable')
  }
  if (!body) return privateOnly('archive unavailable')
  const text = ' ' + normalize(body) + ' '
  if (!text.includes(' ' + excerpt + ' ')) return privateOnly('excerpt not found')
  return { ...src, state: 'text matched' }
}
