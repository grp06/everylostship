// Work in capture.py's normalized page coordinates. Reading order can run down
// one column before the next, so only use packet order for citation offsets.
const label = text => text.toLowerCase().replace(/[.:'’(),|\[\]]/g, '')
const nameKey = text => text.normalize('NFC').toLowerCase()
  .replace(/[’‘]/g, "'").replace(/[‐‑]/g, '-').replace(/[.…|]/g, '').trim().replace(/\s+/g, ' ')
const units = new Map([['net', 'net'], ['nrt', 'net'], ['nt', 'net'], ['gross', 'gross'], ['grt', 'gross'], ['gt', 'gross']])
const aligned = (a, b) => Math.abs(a.y - b.y) <= 0.55 * Math.min(a.h, b.h)

function amount(text) {
  const token = text.replace(/^\||\|$/g, '')
  return /^(?:[1-9]\d{0,6}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(token) ? token.replaceAll(',', '') : null
}

// A new name heading closes the previous table even if the new unit is
// unreadable. Adjacent name headings on the same band start separate tables.
function* tables(words) {
  const names = words.filter(w => /^(?:name|shipsname|vesselsname)$/.test(w.key))
  for (const w of words) {
    if (/^(ship|vessel)$/.test(w.key) && !names.some(n => Math.abs(n.y - w.y) < 2 * w.h)) names.push(w)
  }
  names.sort((a, b) => a.y - b.y)
  while (names.length) {
    const first = names.shift()
    const band = [first]
    while (names.length && names[0].y - first.y < 2 * first.h) band.push(names.shift())
    band.sort((a, b) => a.x - b.x)
    const header = words.filter(w => Math.abs(w.y - first.y) < 2 * first.h && !w.value)
    for (const [i, name] of band.entries()) {
      const right = band[i + 1]?.l ?? Infinity
      const nearby = header.filter(w => w.x > name.x && w.x < right).sort((a, b) => a.x - b.x)
      const columns = nearby.filter(w => units.has(w.key))
      if (!columns.length || new Set(columns.map(w => units.get(w.key))).size !== columns.length) continue
      const tons = columns[0]
      const between = nearby.filter(w => w.x < tons.l)
      if (header.some(w => /^(?:owner|master|captain)s?$/.test(w.key) &&
        w.x < tons.l && w.r > name.l - 4 * name.h)) continue
      if (between.some(w => /^(?:cargo|voyage|date|country|flag)$/.test(w.key))) continue
      const build = between.some(w => /^(?:year|built|build)$/.test(w.key))
      const neighbours = nearby.filter(w => /^(?:year|built|build|cargo|date|flag|country|number|no)$/.test(w.key))
      const prefix = header.find(w => /^(?:ships|vessels)$/.test(w.key) &&
        w.x < name.x && name.l - w.r < 2 * name.h && aligned(name, w))
      const start = prefix?.l ?? name.l
      const register = header.filter(w => /^(?:no|number|book|reg)$/.test(w.key) && w.x < start)
        .sort((a, b) => b.x - a.x)[0]
      const left = register ? (register.x + start) / 2 : start - (tons.x - start) / 2
      const top = Math.max(name.y, ...columns.map(w => w.y))
      // A later unit or tonnage heading can survive OCR even when its
      // accompanying name heading has gone missing.
      const grouped = columns.length === 1 && tons.key === 'gross' &&
        nearby.some(w => w.key === 'tonnage' && w.l < tons.r && w.r > tons.l)
      // In a modern single-panel return the Type and remarks columns
      // also contain the words SHIP and NAME. Only a new header to the
      // left of Gross Tonnage closes the name column.
      let bottom = names.find(w => !grouped || w.x < tons.l)?.y ?? Infinity
      for (const w of words) {
        if (w.y >= first.y + 2 * first.h && w.y < bottom && (units.has(w.key) || /^(tons?|tonnage)$/.test(w.key)) &&
            w.x >= tons.l && w.x <= columns.at(-1).r) bottom = w.y
      }
      yield { left, top, bottom, build, name, columns, neighbours, grouped }
    }
  }
}

function* readings(words, { left, top, bottom, build, name, columns, neighbours, grouped }) {
  // Keep a dead zone between close columns. A missing cell is never a
  // reason to slide its neighbour into the empty space.
  const gap = columns.length === 2 ? columns[1].x - columns[0].x : Infinity
  if (gap < Math.min(...columns.map(w => w.h))) return
  const limits = columns.map(w => Math.min(gap * 0.42, Math.max(w.h * 1.5, (w.r - w.l) * (grouped ? 0.95 : 0.58)),
    ...neighbours.map(n => Math.abs(w.x - n.x) * (grouped ? 0.69 : 0.45))))
  const edge = columns[0].x - limits[0]
  const body = words.filter(w => w.y > top && w.y < bottom && w.x > left &&
    w.x <= columns.at(-1).x + limits.at(-1)).sort((a, b) => a.y - b.y)
  for (const [i, column] of columns.entries()) {
    const inColumn = w => Math.abs(w.x - column.x) <= limits[i]
    for (const [j, number] of body.entries()) {
      if (!inColumn(number) || (!number.value && !(grouped && /^\d{3}$/.test(number.text)))) continue
      if (columns.some(c => c !== column && number.l <= c.x && number.r >= c.x)) continue
      // Look slightly beyond the alignment tolerance for a competing
      // number or a partly aligned name. Never accept just the aligned half.
      let a = j, b = j + 1
      while (a && number.y - body[a - 1].y < number.h * 0.8) a--
      while (b < body.length && body[b].y - number.y < number.h * 0.8) b++
      const line = body.slice(a, b).sort((a, b) => a.x - b.x)
      // Recent returns print thousands as two tokens under one Gross
      // Tonnage heading. Require two adjacent groups on the same baseline
      // and keep BOTH boxes. Never join neighboring net and gross columns.
      const other = line.filter(w => w !== number && inColumn(w) && w.key)
      let digits = [number]
      if (other.length) {
        const [first] = other
        if (!grouped || other.length !== 1 || !aligned(number, first) ||
          !/^[1-9]\d{0,2}$/.test(first.text) || !/^\d{3}$/.test(number.text) ||
          first.r > number.l || number.l - first.r > number.h * .8) continue
        digits = [first, number]
      } else if (!number.value) continue
      const vessel = line.filter(w => w.x < edge && nameKey(w.text))
      // Earlier layouts append a two-digit build year after dot leaders.
      const last = vessel.at(-1)
      if (last && (/^[.…]*['’]\d{2}$/.test(last.text) || (build && /^\d{4}$/.test(last.text)))) vessel.pop()
      if (!vessel.length || vessel[0].l > name.r || vessel.at(-1).r > digits[0].l + number.h * 0.2) continue
      if (!vessel.every(w => aligned(w, number) && aligned(w, vessel[0]))) continue
      const key = nameKey(vessel.map(w => w.text).join(' '))
      if (/^(?:total|totals|subtotal|name|vessel|ship)$/.test(key)) continue
      yield { key, unit: units.get(column.key), value: digits.length === 1 ? number.value : digits.map(d => d.text).join(''),
        heading: column.box, evidence: [...vessel, ...digits] }
    }
  }
}

/** Corroborate agreed triples on one validated OCR page. A unique match
 * returns the original half-open word span and only the relevant word boxes.
 * This checks the transcription of this scan, not an independent source. */
export function position(packet, rows) {
  const page = packet.pages[0]
  if (packet.pages.length !== 1 || !['vision','tesseract','embedded'].includes(page?.method))
    return rows.map(() => ({ reason: 'Expected one OCR page' }))
  const words = []
  for (const [index, { text, box }] of page.words.entries()) {
    if (!box) continue
    const [l, t, r, b] = box
    words.push({ index, text, box, l, r, x: (l + r) / 2, y: (t + b) / 2, h: b - t,
      key: label(text), value: amount(text) })
  }
  const matches = []
  for (const table of tables(words)) matches.push(...readings(words, table))
  return rows.map(row => {
    if (!Array.isArray(row) || row.length !== 3 || !row.every(s => typeof s === 'string') ||
        !/\p{L}/u.test(row[0]) || !['net', 'gross'].includes(row[1]) || !/^[1-9]\d{0,6}$/.test(row[2]))
      return { reason: 'Invalid reading' }
    const key = nameKey(row[0])
    const hits = matches.filter(m => m.key === key && m.unit === row[1] && m.value === row[2])
    if (!hits.length) return { reason: 'No aligned name and tonnage under a matching heading' }
    if (hits.length > 1) return { reason: 'Ambiguous reading' }
    const evidence = hits[0].evidence.toSorted((a, b) => a.index - b.index)
    const start = evidence[0].index, end = evidence.at(-1).index + 1
    const span = page.words.slice(start, end)
    if (span.length > 512 || span.some(w => !w.box) || span.map(w => w.text).join(' ').length > 8192)
      return { reason: 'Unclear citation span' }
    return { start, end, heading: hits[0].heading, boxes: evidence.map(w => w.box) }
  })
}
