// Interpret only positioned, complete cells in the older eight- and
// nine-column casualty tables. No prose classifier, lookup by event date,
// geocoder, list labels, or substitution from a second ship.
const compact = (s) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
const flatten = (list) => list.map((o) => o.word).join(' ')
const order = (a, b) => a.x - b.x
const cells = (all, anchor, n = 6) => all.filter((item) => Math.abs(item.y - anchor.y) <= n).sort(order)
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const acceptedMonths =
  /^(jan(?:y|uary)?|feb(?:y|ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i
export function printedDay(raw) {
  // No letter -> number conversions, following-line continuations, prepositions
  // such as 'prior to', bounds or ditto marks. Respect uncertainty in the cell.
  const m = raw
    .toLowerCase()
    .replace(/^[|:![\],.· ]+|[|!.,·:\] ]+$/g, '')
    .match(/^([1-9]|[12]\d|3[01])\s*(st|nd|rd|th)\s*([a-z]+)$/)
  if (!m || !acceptedMonths.test(m[3])) return null
  const d = Number(m[1])
  const suffix = d > 10 && d < 14 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[d % 10] || 'th'
  if (m[2] !== suffix) return null
  const k = months.indexOf(m[3].slice(0, 3)) + 1
  if (d > [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][k]) return null
  return String(k).padStart(2, '0') + '-' + String(d).padStart(2, '0')
}

const classes = new Map([
  ['wrecked', 'Wrecked'],
  ['foundered', 'Foundered'],
  ['collision', 'Collision'],
  ['burnt', 'Burnt'],
  ['abandoned', 'Abandoned at sea'],
])
// Read a column title immediately above the body, then the category printed
// above that title. A voyage heading on its own never establishes a casualty.
function layout(items, y) {
  const headers = items
    .filter((o) => o.x > 737 && o.x < 955 && /^date$/.test(compact(o.word)) && o.y < y - 12)
    .sort((a, b) => b.y - a.y)
  const label = headers[0]
  if (!label) return
  const row = items.filter((o) => Math.abs(o.y - label.y) <= 20)
  const where = row.filter(
    (i) => i.x > 450 && i.x < label.x - 66 && /^cir(?:c|e)[unm1l]\w{2,}/.test(compact(i.word)),
  )
  const heading = compact(
    flatten(row.filter((x) => x.x > 420 && x.x < label.x && Math.abs(x.y - label.y) < 15).sort(order)),
  )
  if (
    where.length !== 1 ||
    where[0].x < label.x - 237 ||
    where[0].x > label.x - 110 ||
    !/(?:and|andl)(?:place|plact|piace)/.test(heading)
  )
    return

  const headersAbove = items
    .filter((x) => x.x > 299 && x.x < 672 && x.y >= label.y - 152 && x.y < label.y - 15 && x.h >= 8)
    .sort((a, b) => b.y - a.y)
  const tokens =
    /^(?:wrecked|foundered|abandoned|collision|burnt|missing|otherwise|broken|lostby|condemned|sunk|sold|destroyed|captured|fire|sank|damaged|othercases|scuttled|warlo|hulks)/
  const match = headersAbove.find((x) => {
    if (!tokens.test(compact(x.word)) || x.h < 11) return false
    const band = cells(items, x, 4).filter((o) => o.x > 120 && o.x < 878)
    return band.length < 9 && band.every((o) => o.x > 270 && o.x < 724)
  })
  let title
  if (match) {
    const term = compact(match.word).split(/cont/)[0]
    title = classes.get(term)
    if (title === 'Abandoned at sea' && !/\bat\s+sea\b/i.test(flatten(cells(items, match, 5)))) title = null
  }
  return { label, where: where[0], title: title || null }
}
function matchName(items, name) {
  if (!/^[\p{L}\p{M}\d.\u0027\u2019 -]+$/u.test(name) || !/\p{L}/u.test(name)) return []
  const target = compact(name)
  if (target.length < 4 || target.length > 33) return []
  const possible = []
  for (const start of items) {
    if (start.x < 104 || start.x > 326 || start.y < 98 || start.h < 6 || start.h > 32) continue
    const first = compact(start.word).replace(/^\d{2,}(?=[a-z])/, '')
    if (!first || !target.startsWith(first)) continue
    const band = cells(items, start)
    const before = band.filter((o) => o.x < start.x && o.x > start.x - 107 && compact(o.word))
    if (before.some((o) => /^[a-z]{2,}/.test(compact(o.word)) && !/^(?:no)$/.test(compact(o.word)))) continue
    const after = band.filter((o) => o.x >= start.x && o.x < start.x + 155)
    const words = []
    for (const block of after) {
      words.push(block)
      const spelling = compact(flatten(words)).replace(/^\d{2,}(?=[a-z])/, '')
      if (!target.startsWith(spelling)) break
      if (spelling !== target) continue
      const last = block
      if (last.end > start.x + 148) break
      // Do not pick a ship named in a voyage or description. The casualty
      // table centers Name above its own column. Require it where legible.
      const layoutForRow = layout(items, start.y)
      if (!layoutForRow) break
      const roster = items.filter(
        (w) =>
          w.x >= 170 &&
          w.x <= 394 &&
          w.y < start.y - 14 &&
          Math.abs(w.y - layoutForRow.label.y) < 18 &&
          /^(?:vessels)?name$/.test(compact(w.word)),
      )
      if (roster.length === 1) {
        const title = roster[0],
          begin = title.x - 87,
          finish = title.end + 55
        if (start.x < begin || last.end > finish || start.x > title.x + 16) break
      }
      if (
        after.some((t) => t.x > last.x && t.x < start.x + 100 && !!compact(t.word) && /[a-z]/i.test(t.word))
      )
        break
      if (
        !band.some((o) => o.x > start.x + 72 && o.x < start.x + 230 && /\d/.test(o.word)) &&
        !before.some((f) => /\d{2,}/.test(f.word))
      )
        break
      possible.push({ start, last, band, ...layoutForRow })
      break
    }
  }
  return possible
}

// Keep an identity clue distinct from incident fields. Only a completely
// numeric token in a Gross column, never the register number, net tonnage,
// year, flag, adjacent row, or a metric conversion. This is a search hint.
function grossTonnage(items, r) {
  const { start, label } = r
  const a = items.filter(
    (o) =>
      Math.abs(o.y - label.y) < 25 &&
      o.x > start.x + 77 &&
      o.x < start.x + 186 &&
      /^(?:gross|grossregister)$/.test(compact(o.word)),
  )
  if (a.length !== 1) return
  const header = a[0]
  const centre = (header.x + header.end) / 2
  if (
    !items.some(
      (o) => Math.abs(o.y - label.y) < 26 && Math.abs(o.x - header.x) < 39 && /^tons$/.test(compact(o.word)),
    )
  )
    return
  const candidates = items.filter(
    (o) => Math.abs((o.x + o.end) / 2 - centre) < 15 && Math.abs(o.y - start.y) <= 7 && /\d/.test(o.word),
  )
  if (candidates.length !== 1) return
  const top = candidates[0]
  if (top.end - top.x < 6 || top.end - top.x > 39 || !/^([1-9]\d{1,4}|[1-9]\d?,\d{3})$/.test(top.word)) return
  const extra = items.some(
    (o) =>
      Math.abs((o.x + o.end) / 2 - centre) < 15 &&
      Math.abs(o.y - start.y) > 7 &&
      Math.abs(o.y - start.y) < 15 &&
      /\d/.test(o.word),
  )
  if (extra) return
  return Number(top.word.replace(',', ''))
}

function printableDay(items, r) {
  const { start, label } = r
  const full = items
    .filter((w) => w.x >= label.x - 39 && w.x <= label.x + 57 && Math.abs(w.y - start.y) <= 10)
    .sort(order)
    .filter((w) => w.end >= label.x - 14)
  if (!full.length || full.some((o) => o.end > label.x + 79 || o.h > 27)) return
  // A prior bounds line can be closer than the row's own day. Keep it
  // inside the reading. Drop a separate preceding word only if each part
  // of it is wholly left of the column and a new token starts at the rule.
  if (
    full.length > 1 &&
    full[0].end <= label.x - 13 &&
    full[1]?.x >= label.x - 14 &&
    full[1].x - full[0].end >= 4 &&
    /^(?:[Iil;!.,])$/i.test(full[0].word)
  )
    full.shift()
  const body = full
    .filter((o) => !(o.end - o.x <= 6 && o.x < label.x - 17 && /^[1Ii!|;\]:=\[.,l]$/.test(o.word)))
    .map((o) => {
      // Dotted leaders can be attached to the date in the PDF text layer.
      // Require at least 6 ruling dots, no letters or other numeric fields.
      if (o.x >= label.x - 36 || !/^[.· ]{6,}\d/.test(o.word)) return o
      return { ...o, x: label.x - 16, word: o.word.replace(/^[.· ]+/, '') }
    })
  if (body.some((o) => o.end - o.x > 92)) return
  if (!body.length || body[0].x > label.x + 13 || body[0].x < label.x - 31) return
  // Remove a vertical divider at the outermost edge of a completed month.
  if (/^[A-Za-z]{3,9}\.l$/.test(body.at(-1).word))
    body[body.length - 1] = { ...body.at(-1), word: body.at(-1).word.slice(0, -1) }
  if (Math.max(...body.map((o) => o.y)) - Math.min(...body.map((o) => o.y)) > 4) return
  if (
    items.some(
      (w) =>
        w.x > label.x - 29 &&
        w.x < label.x + 55 &&
        Math.abs(w.y - start.y) > 10 &&
        Math.abs(w.y - start.y) < 19 &&
        /(?:^to$|prior|from|before|after|about|between|or |until|just|late|early|not|circa|cir|by )/i.test(
          w.word,
        ),
    )
  )
    return
  if (
    items.some(
      (o) =>
        Math.abs(o.x - start.x) < 15 &&
        Math.abs(o.y - start.y) > 6 &&
        Math.abs(o.y - start.y) < 14 &&
        /^[a-z]{2,}/i.test(o.word),
    )
  )
    return
  // A single grid stroke erroneously attached to a month can be
  // ignored only after a full correctly suffixed day has been read.
  let raw = flatten(body)
    .trim()
    .replace(/^['|!.,:\[ ]+/, '')
    .replace(/[.][|Il!]$/, '')
  if (/^(?:[!|] |[Ii] )?\d{1,2}(st|nd|rd|th) ?[.]?[A-Za-z]+[. ]*$/.test(raw))
    raw = raw.replace(/^[Ii] /, '').replace(/(st|nd|rd|th)\s*\.?(?=[A-Za-z])/, '$1 ')
  if (/^\d{1,2}(st|nd|rd|th)\s*\.?[A-Za-z.]+[. ]*$/.test(raw)) raw = raw.replace(/\./g, '')
  // A damaged month is recoverable only when the *other* reading
  // spells that month correctly and matches the entire numeric ordinal.
  // Never interpolate a date, a digit or a month from library metadata.
  const broken = /^(\d{1,2}(?:st|nd|rd|th))\s*(?:l\\1|l\\l|1\\1|I\\I|\\l\\l|\\1\\1)ar[.]?$/.exec(raw)
  if (broken) return { hint: printedDay(broken[1] + ' Mar') }
  const when = printedDay(raw)
  return when || null
}

const strip = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
function printableArea(items, r, anchors) {
  const { start, label, where } = r
  const left = where.x - 19,
    right = label.x - 36
  const line = items.filter((m) => m.x >= left && m.x < right && Math.abs(m.y - start.y) <= 6).sort(order)
  if (!line.length || line[0].x > where.x + 10 || line.some((i) => i.end > label.x - 21 || i.end - i.x > 205))
    return
  if (
    items.some(
      (m) =>
        m.x >= where.x - 15 &&
        m.x < right &&
        Math.abs(m.y - start.y) > 6 &&
        Math.abs(m.y - start.y) < 14 &&
        /[a-z]/i.test(m.word),
    )
  )
    return
  // No gazetteer, modern conversion or implied place from a town. Permit
  // only an opening relation or an explicit incident followed by that place.
  const area = strip(flatten(line)).replace(/^i /, '')
  if (!area || /\d|[?°;:/]/.test(flatten(line))) return

  const prefix =
    /^(?:(?:stranded|sank|capsized|foundered|wrecked|abandoned|burnt|struck|grounded|went ashore) )?(?:(?:at|off|on|near|in|by|the|waters|coast|mouth|of|west|east|north|south) ){1,6}/
  const labelText = area.replace(prefix, '')
  if (labelText === area || !labelText) return
  const key = anchors.get(labelText)
  if (key) return key
}

export function readTable(frame, name, anchors = new Map()) {
  if (!frame || !Array.isArray(frame.items) || frame.rotate || frame.height < 1130 || frame.height > 1690)
    return { status: 'format' }
  const rows = matchName(frame.items, name)
  if (rows.length !== 1) return { status: rows.length ? 'repeated' : 'alignment' }
  const r = rows[0]
  const day = printableDay(frame.items, r),
    area = printableArea(frame.items, r, anchors)
  return {
    status: 'named',
    row: r.start.y,
    nameStart: r.start.x,
    column: r.label.x,
    tons: grossTonnage(frame.items, r) || null,
    heading: r.title,
    day: typeof day === 'string' ? day : null,
    damaged: day?.hint || null,
    area: area || null,
  }
}

export function agree(a, b) {
  if (a.status !== 'named' || b.status !== 'named')
    return { status: a.status !== 'named' ? a.status : b.status }
  if (
    Math.abs(a.row - b.row) > 13 ||
    Math.abs(a.column - b.column) > 25 ||
    Math.abs(a.nameStart - b.nameStart) > 25
  )
    return { status: 'offset' }
  const row = Math.round((a.row + b.row) / 2)
  const section = a.heading && a.heading === b.heading ? a.heading : null
  const plain = a.day && a.day === b.day && Math.abs(a.row - b.row) <= 11 ? a.day : null
  const damaged =
    !a.day && a.damaged && a.damaged === b.day && Math.abs(a.row - b.row) <= 8 ? a.damaged : null
  const day = plain || damaged
  const area = a.area && a.area.join('|') === b.area?.join('|') ? a.area : null
  const tons = a.tons && a.tons === b.tons ? a.tons : null
  return { status: 'locator', row, day, section, area, tons, damaged: !!damaged }
}
