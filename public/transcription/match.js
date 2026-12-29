// One vote per owner and cell. Never fuzzy-join names, infer units or
// promote a number that occurs only once, even on a third reading.
export function cell(vessel, unit) {
  return vessel.normalize('NFKC').toLowerCase().replace(/ +/g, ' ').replaceAll('’', "'") + '/' + unit
}

export function validRow(row) {
  if (!Array.isArray(row) || row.length !== 3 || !row.every(v => typeof v === 'string')) return false
  const [name, unit, value] = row
  return name.length <= 70 && name.trim() === name &&
    /^[\p{L}\p{M}\d .’'&()\-]+$/u.test(name) && /\p{L}/u.test(name) &&
    !/[a-f\d]{24}|\d{4}|\p{L}\.[\p{L}]{2,}/iu.test(name) &&
    name.replace(/\D/g, '').length < 6 &&
    ['net','gross'].includes(unit) && /^[1-9]\d{0,6}$/.test(value)
}

export function compare(passes, limit = 240, incomplete = 0) {
  if (passes.length > 3) throw Error('At most three readings per page')
  const votes = new Map(), accepted = []
  let different = 0, missing = 0
  for (const rows of passes) {
    const seen = new Set()
    for (const row of rows) {
      if (!validRow(row)) throw Error('Invalid cell')
      const id = cell(...row)
      if (seen.has(id)) throw Error('Duplicate cell')
      seen.add(id)
      if (!votes.has(id)) votes.set(id, [])
      votes.get(id).push(row)
    }
  }
  for (const group of votes.values()) {
    const winner = group.find(r => group.filter(v => v[2] === r[2]).length >= 2)
    if (winner) accepted.push(winner)
    else if (group.length > 1) different++
    else missing++
  }
  const matching = accepted.length
  const state = !passes.length ? 'open' : passes.length === 1 ? 'reading'
    : matching && !different && !missing && passes.length - incomplete >= 2 && !passes.some(rows => rows.length === limit) ? 'complete'
    : passes.length === 2 ? 'review' : 'held'
  return { state, matching, different, missing, accepted }
}
