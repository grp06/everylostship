// Local transcript review for els.folio/1. All strings, including passages and
// rejected proposals, are untrusted. Render as text and keep page images local.
const fields = new Set([
  'sinking.date', 'grounding.date', 'collision.date', 'fire.date', 'abandonment.date', 'loss.date',
  'incident.area', 'voyage.origin', 'voyage.destination', 'vessel.kind', 'tonnage.gross',
  'tonnage.net', 'vessel.name', 'vessel.flag',
])
const integer = Number.isSafeInteger
const positive = n => integer(n) && n > 0
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const printable = (value, max) => typeof value === 'string' && value.length <= 2 * max &&
  [...value].length <= max && /\S/u.test(value) && !/[\p{Cc}\p{Cs}]/u.test(value)

function sourceUrl(url) {
  if (url === '') return true
  if (typeof url !== 'string' || !/^https:\/\/[^/]/i.test(url) || /[\s\\\p{Cc}]/u.test(url)) return false
  try {
    const parsed = new URL(url)
    return !parsed.username && !parsed.password
  } catch {
    return false
  }
}

// Check the data URL envelope, decoded byte count and JPEG markers without
// decoding a full untrusted image or allocating a canvas.
function jpeg(image) {
  const prefix = 'data:image/jpeg;base64,'
  if (typeof image !== 'string' || !image.startsWith(prefix + '/9j/')) return false
  const size = image.length - prefix.length
  if (size < 8 || size % 4 || size > 16 * 1024 * 1024) return false
  const padding = image.endsWith('==') ? 2 : image.endsWith('=') ? 1 : 0
  if (/[^a-zA-Z0-9+/]/.test(image.slice(prefix.length, image.length - padding))) return false
  return atob(image.slice(-8)).endsWith('\xff\xd9')
}

function validBox(box) {
  if (box === null) return true
  if (!Array.isArray(box) || box.length !== 4) return false
  const [l, t, r, b] = box
  return [l, t, r, b].every(integer) && 0 <= l && l < r && r <= 10000 && 0 <= t && t < b && b <= 10000
}

/** Return the original els.folio/1 JSON packet or throw on invalid input.
 * Page numbers are positive source numbers and may skip pages. Word boxes
 * use top-left coordinates in [0, 10000], or null for unpositioned words.
 * The producer supplies the digest. The original bytes are unavailable here.
 */
export function validatePacket(packet) {
  if (!record(packet) || packet.schema !== 'els.folio/1') throw new Error('Expected an els.folio/1 packet.')
  const { document: doc, pages } = packet
  if (!record(doc) || !printable(doc.title, 4096)) throw new Error('A document title is required.')
  if (!sourceUrl(doc.url)) throw new Error('Use an HTTPS document URL without credentials or an empty string.')
  if (typeof doc.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(doc.sha256))
    throw new Error('Expected a lowercase SHA-256 digest of the source document.')
  if (!['pdf', 'image', 'text', 'html'].includes(doc.kind)) throw new Error('Unknown document kind.')
  if ('year' in doc && !integer(doc.year)) throw new Error('Document year must be an integer.')
  if (!Array.isArray(pages) || !pages.length || pages.length > 100) throw new Error('Expected 1 to 100 pages.')
  const seen = new Set()
  let count = 0
  for (const page of pages) {
    if (!record(page) || !positive(page.number) || seen.has(page.number))
      throw new Error('Page numbers must be unique positive integers.')
    seen.add(page.number)
    const label = 'Page ' + page.number
    if (!positive(page.width) || !positive(page.height)) throw new Error(label + ' needs positive integer dimensions.')
    if (!['vision', 'tesseract', 'embedded', 'text'].includes(page.method)) throw new Error(label + ' has an unknown method.')
    if ('image' in page && !jpeg(page.image)) throw new Error(label + ' needs a local JPEG data URL of at most 12 MiB.')
    if (!Array.isArray(page.words)) throw new Error(label + ' needs a words array.')
    count += page.words.length
    if (count > 200000) throw new Error('A packet can contain at most 200,000 words.')
    for (const [index, word] of page.words.entries()) {
      if (!record(word) || !printable(word.text, 256)) throw new Error(label + ', word ' + index + ' needs 1 to 256 characters.')
      if (!validBox(word.box)) throw new Error(label + ', word ' + index + ' needs a normalized box or null.')
      if ('confidence' in word && !(Number.isFinite(word.confidence) && word.confidence >= 0 && word.confidence <= 1))
        throw new Error(label + ', word ' + index + ' needs confidence between 0 and 1.')
    }
  }
  return packet
}

// Normalize only for matching. Keep the original words for display and hashing.
function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[’‘']/g, '').replace(/\u00ad/g, '')
    .replace(/(?<=\p{L})0(?=\p{L})/gu, 'o')
}

function phrase(text) {
  return text.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
}

// Limit OCR substitutions to numeric tokens with at least one real digit.
function digits(token) {
  return /\d/.test(token) ? token.replace(/o/g, '0').replace(/[il]/g, '1') : token
}

const months = [
  'jan january jany janry', 'feb february feby febry', 'mar march mch', 'apr april apl', 'may', 'jun june jne',
  'jul july jly', 'aug august augt augst', 'sep sept september septr', 'oct october octr',
  'nov november novr', 'dec december decr',
]

function dateMatches(text, value, year) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false
  const [y, m, d] = value.split('-').map(Number)
  if (!y) return false
  text = text.replace(/\b[0-9ilo]+(?=(?:st|nd|rd|th|d)?\b)/g, digits)
  // Only borrow the document year for a missing year. Never guess numeric order.
  const numeric = /\b(\d{1,4})\s*([./-])\s*(\d{1,2})(?:\s*\2\s*(\d{1,4}))?\b(?!\s*[./-]\s*\d)/g
  for (const [, a, separator, b, c] of text.matchAll(numeric)) {
    if (a.length === 4 && +a === y && +b === m && c?.length <= 2 && +c === d) return true
    const sameYear = c ? c === value.slice(0, 4) : separator === '/' && year === y
    if (sameYear && a.length <= 2 && (d > 12 || d === m) &&
      ((+a === d && +b === m) || (+a === m && +b === d))) return true
  }
  const tokens = phrase(text)
    .replace(/\b(\d{1,2}) (st|nd|rd|th|d)\b/g, '$1$2')
    .replace(/\b(?:in (?:the year )?|a d )(?=\d{4}\b)/g, '')
    .split(' ')
  const names = months[m - 1].split(' ')
  const suffix = (d >= 11 && d <= 13) ? 'th' : (['th', 'st', 'nd', 'rd'][d % 10] || 'th')
  const day = token => token === String(d) || token === value.slice(-2) ||
    token === d + suffix || token === value.slice(-2) + suffix ||
    (['nd', 'rd'].includes(suffix) && token === d + 'd')
  for (let i = 0; i < tokens.length; i++) {
    if (!names.includes(tokens[i])) continue
    let before = i - 1
    if (tokens[before] === 'of') before--
    if (tokens[before] === 'day') before--
    const after = i + (tokens[i + 1] === 'the' ? 2 : 1)
    const end = day(tokens[before]) ? i : day(tokens[after]) ? after : -1
    if (end < 0) continue
    const next = tokens[end + 1]
    if (/^\d/.test(next)) {
      if (next === value.slice(0, 4)) return true
    } else {
      const prior = tokens[(end === i ? before : i) - 1]
      if (/^\d{4}$/.test(prior) ? +prior === y : year === y) return true
    }
  }
  return false
}

// Read the whole numeric token so a decimal or thousands group cannot supply
// a smaller amount. If the claim includes a unit, require that unit too.
function tonnageMatches(text, value) {
  const amount = /^((?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?)(?:\s*(tons?|tonnes?|grt|nrt|t))?$/
  const target = amount.exec(value.toLowerCase())
  if (!target) return false
  const tokens = text.match(/[-−]?[\p{L}\p{N}]+(?:[,.][\p{L}\p{N}]+)*/gu) || []
  return tokens.some((token, i) => {
    const found = amount.exec(token.replace(/^[0-9ilo.,]+/, digits))
    return found && found[1].replaceAll(',', '') === target[1].replaceAll(',', '') &&
      (!target[2] || target[2] === (found[2] || tokens[i + 1]))
  })
}

function literal(field, value, passage, year) {
  const text = normalize(passage)
  if (field.endsWith('.date')) return dateMatches(text, value, year)
  if (field.startsWith('tonnage.')) return tonnageMatches(text, value)
  const target = phrase(normalize(value))
  if (!target) return false
  const contains = source => (' ' + phrase(source) + ' ').includes(' ' + target + ' ')
  return contains(text) || contains(text.replace(/(\p{L})[-‐]\s+(?=\p{L})/gu, '$1'))
}

async function anchorId(digest, { page, start, end, vessel, field, value }, tokens) {
  const bytes = new TextEncoder().encode(JSON.stringify([digest, page, start, end, tokens, vessel, field, value]))
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** Review up to 2,000 {page, start, end, vessel, field, value} proposals in order.
 * [start, end) uses zero-based word indexes on one page. Each result retains
 * its proposal, joined passage and positioned boxes. Invalid claims get a
 * rejection reason and null id. Anchored ids hash the source digest, location,
 * exact token array and claim using Web Crypto in a secure context.
 * An anchor checks literal support only. The vessel can come from a heading or
 * another cell. Neither attribution nor historical accuracy is established here.
 */
export async function review(packet, proposals) {
  validatePacket(packet)
  if (!Array.isArray(proposals) || proposals.length > 2000) throw new Error('Expected an array of at most 2,000 proposals.')
  const pages = new Map(packet.pages.map(page => [page.number, page.words]))
  const results = []
  for (const proposal of proposals) {
    const item = { proposal, status: 'rejected', reason: '', passage: '', boxes: [], id: null }
    results.push(item)
    const { page, start, end, vessel, field, value } = record(proposal) ? proposal : {}
    const words = pages.get(page)
    if (!words || !integer(start) || !integer(end) || start < 0 || start >= end || end > words.length) {
      item.reason = 'Choose a nonempty word range on one source page.'
      continue
    }
    // Bound repeated work and retained passages even for adversarial batches.
    if (end - start > 512) {
      item.reason = 'Choose at most 512 words of supporting context.'
      continue
    }
    const span = words.slice(start, end)
    const tokens = span.map(word => word.text)
    const passage = tokens.join(' ')
    if (passage.length > 8192) {
      item.reason = 'Choose a passage of at most 8,192 characters.'
      continue
    }
    item.passage = passage
    item.boxes = span.map(word => word.box).filter(box => box !== null)
    if (!fields.has(field) || !printable(vessel, 256) || !printable(value, 512) || !/[\p{L}\p{N}]/u.test(vessel)) {
      item.reason = 'Supply a vessel, an allowed field and a nonempty value.'
    } else if (!literal(field, value, item.passage, packet.document.year)) {
      item.reason = 'The passage does not literally support this value.'
    } else {
      item.id = await anchorId(packet.document.sha256, proposal, tokens)
      item.status = 'anchored'
    }
  }
  return results
}

/** Return one {reading, state} per distinct anchored page, vessel, field and
 * value in two reviews of the same document. Conflicts take priority over
 * agreement, which requires overlapping ranges from different reviews.
 */
export function compare(first, second) {
  const claims = new Map()
  const groups = new Map()
  for (const [side, readings] of [first, second].entries()) {
    for (const reading of readings) {
      if (reading.status !== 'anchored') continue
      const { page, vessel, field, value } = reading.proposal
      const name = vessel.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ')
      const group = JSON.stringify([page, name, field])
      const key = JSON.stringify([page, name, field, value])
      if (!claims.has(key)) {
        claims.set(key, { group, sides: [[], []] })
        groups.set(group, (groups.get(group) || 0) + 1)
      }
      claims.get(key).sides[side].push(reading)
    }
  }
  return Array.from(claims.values(), ({ group, sides: [left, right] }) => {
    const reading = left[0] || right[0]
    if (groups.get(group) > 1) return { reading, state: 'conflict' }
    const match = left.find(({ proposal: a }) => right.some(({ proposal: b }) => a.start < b.end && b.start < a.end))
    return match ? { reading: match, state: 'agreement' } : { reading, state: 'single' }
  })
}
