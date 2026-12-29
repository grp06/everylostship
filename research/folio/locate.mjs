// Project a visual reading back onto the OCR. Never fabricate tokens to make
// a guess fit. The review step separately checks that the passage contains
// the claimed value. Human review is still needed to bind subject and event.
const fold = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

function indexPage(words) {
  const offsets = [], parts = []
  for (const [i, word] of words.entries()) {
    const part = fold(word.text)
    parts.push(part)
    for (let n = 0; n < part.length; n++) offsets.push(i)
  }
  const text = parts.join('')
  return function locate(target) {
    const term = fold(target)
    if (!term) return []
    const hits = []
    let i = -1
    while ((i = text.indexOf(term, i + 1)) >= 0) {
      const last = i + term.length - 1
      if (offsets[i - 1] === offsets[i] || offsets[last + 1] === offsets[last]) continue
      hits.push([offsets[i], offsets[last] + 1])
      if (hits.length > 100) return []
    }
    return hits
  }
}

export function locate(page, rows) {
  const proposals = [], missed = []
  const find = indexPage(page.words)
  const header = page.words.slice(0, 100).map(w => w.text).join(' ')
  const table = /\b(?:date|tons)\b/i.test(header) && /\b(?:voyage|cargo|vessel.s name)\b/i.test(header)
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 4 || !row.every(v => typeof v === 'string' && v.length && v.length <= 300)) {
      missed.push({reason:'Malformed reading'})
      continue
    }
    const [vessel, field, value, support] = row
    const miss = reason => missed.push({ vessel, field, value, support, reason })
    const names = find(vessel)
    if (!names.length) { miss('No exact vessel in transcript'); continue }
    let hits = find(support)
    if (!hits.length && !field.endsWith('.date')) hits = find(value)
    let span
    if (table) {
      // A cell has to line up with exactly one matching name. Require the
      // corresponding header for tonnage, never use the register number.
      if (field.startsWith('tonnage.') && !(new RegExp('\\b' + field.split('.')[1] + '\\b','i')).test(header)) {
        miss('Missing tonnage header')
        continue
      }
      const pairs = []
      for (const [a,b] of names) for (const [c,d] of hits) {
        const l = page.words[a].box, r = page.words[c].box
        if (!l || !r || b > c || d - a > 48 || l[2] > r[0] ||
            Math.abs(l[1]+l[3]-r[1]-r[3]) > 1.25 * Math.max(l[3]-l[1],r[3]-r[1])) continue
        if (field.startsWith('tonnage.') && (c - b > 3 || page.words.slice(b,c).some(w=>/\d/.test(w.text)))) continue
        pairs.push([a,d])
      }
      if (pairs.length === 1) span = pairs[0]
    } else if (hits.length === 1) {
      span = hits[0]
    }
    if (!span) { miss('Missing or ambiguous passage or row'); continue }
    const [start,end] = span
    proposals.push({page:page.number,start,end,vessel,field,value})
  }
  return { proposals, missed }
}
