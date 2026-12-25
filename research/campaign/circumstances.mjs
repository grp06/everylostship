// Private test of the casualty column. An exact broad phrase in two layouts
// of a single published volume remains a single unconfirmed source.
import { normalize } from '../../worker/evidence.js'
import { incidentLabels } from '../../worker/campaign-prose.js'

const labels = incidentLabels()
const line = (words) => words.map((o) => o.word).join(' ')

export function qualifier(text) {
  if (typeof text !== 'string' || text.length > 86 || !text.trim() || /[^A-Za-z .•·'’,!|:]/.test(text)) return
  const simple = text.replace(/(?:^\s*(?:(?:\.{2,}|·{2,}|!|\|)\s*)+|\s*[.·•'’,!|: ]*$)/g, '').trim()
  if (/[.!'|:]/.test(simple)) return
  const opening = normalize(simple)
  // Longest prefix before a full label. Never turn a town, a colonial
  // spelling, an abbreviation, or a coastal direction into a new area.
  const m =
    /^(?:on the (?:west|east|south|north) coast of|on the coast of|off the coast of|at the mouth of|at mouth of|in the|off the|near the|on|off|at|near|in) (.+)$/.exec(
      opening,
    )
  if (!m) return
  const area = labels.get(m[1])
  if (!area || !/^(in|off|on|at|near) /.test(opening)) return
  return { role: opening.slice(0, -m[1].length - 1), area }
}

export function cell(frame, anchor) {
  const { row: y, column: x } = anchor
  if (!Number.isFinite(y) || !Number.isFinite(x) || x < 737 || x > 955) return
  const left = x - 211
  const items = frame.items
    .filter((w) => Math.abs(w.y - y) <= 6 && w.x >= left && w.x < x - 34)
    .sort((a, b) => a.x - b.x)
  if (!items.length || items[0].x > x - 171) return
  if (
    items.some(
      (w) =>
        w.end <= w.x || w.end - w.x > 200 || w.h > 23 || (w.end > x - 17 && !/^\s*[.·•!| ]+$/.test(w.word)),
    )
  )
    return
  // No hard wraps, continuation text, split baselines or words that
  // start in the voyage cell and cross through the casualty block.
  if (Math.max(...items.map((w) => w.y)) - Math.min(...items.map((w) => w.y)) > 5) return
  const other = frame.items.some(
    (w) =>
      w.x < x - 35 &&
      w.end > x - 200 &&
      ((Math.abs(w.y - y) > 6 && Math.abs(w.y - y) < 16 && /[a-z0-9]/i.test(w.word)) ||
        (Math.abs(w.y - y) <= 6 && w.x < left && /[a-z0-9]/i.test(w.word))),
  )
  if (other) return
  const reading = qualifier(line(items))
  if (!reading) return
  return {
    ...reading,
    left: items[0].x,
    right: Math.max(...items.filter((w) => /[a-z]/i.test(w.word)).map((w) => w.end)),
  }
}

export function reconcile(a, b) {
  if (
    !a ||
    !b ||
    a.role !== b.role ||
    a.area[0] !== b.area[0] ||
    a.area[1] !== b.area[1] ||
    Math.abs(a.left - b.left) > 11 ||
    Math.abs(a.right - b.right) > 17
  )
    return
  return [a.role, ...a.area]
}
