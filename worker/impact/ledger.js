import { ships } from './questions.js'
import { methods } from './methods.js'

const date = (n) => new Date(n).toISOString().slice(0, 10)
const order = { supported: 0, disputed: 1, single: 2, open: 3 }
const states = {
  single: 'One source matches. An independent account is still needed.',
  disputed: 'The records disagree. The question remains open.',
  supported: 'Two independent accounts agree on the cause of loss.',
  open: 'No public reading is active.',
}

// Never join the report body, contributor, private URL or claim code into
// the public view. Withdrawing removes the source even from older entries.
async function records(db, slug, selection) {
  const sql = `SELECT receipt,slug,source,version,method,day,filed,hidden,reason,rowid AS seq
    FROM impact_readings WHERE shared=1 AND matched=1`
  const where = slug ? ' AND slug=?' : selection ? ' AND slug IN (SELECT value FROM json_each(?))' : ''
  const rows = await db
    .prepare(sql + where)
    .bind(...(slug ? [slug] : selection ? [JSON.stringify(selection)] : []))
    .all()
  const groups = new Map()
  for (const r of rows.results) {
    if (!groups.has(r.slug)) groups.set(r.slug, [])
    groups.get(r.slug).push(r)
  }
  return groups
}

export function classify(ship, active) {
  if (!active.size) return 'open'
  const list = active.get('list')
  const values = new Set([...active.values()].map((r) => r.method))
  if ((list && list.day !== ship.day) || values.size !== 1 || (ship.known && !values.has(ship.known)))
    return 'disputed'
  const families = new Set([...active.keys()].map((k) => ship.sources[k].family))
  return families.size >= 2 ? 'supported' : 'single'
}

// Recompute from unrevoked evidence. A new edition must never inherit
// another document's support. Refiling cannot reset the first support date.
export function project(ship, rows = [], now = Date.now()) {
  const active = new Map(),
    changes = [],
    history = []
  const { slug, name, year, tons } = ship
  for (const r of rows) {
    if (ship.sources[r.source]?.version !== r.version) continue
    changes.push({ t: r.filed, r, change: 'matched' })
    if (r.hidden !== null) changes.push({ t: r.hidden, r, change: r.reason })
  }
  let first,
    status = 'open'
  for (const { t, r, change } of changes.sort((a, b) => a.t - b.t || a.r.seq - b.r.seq)) {
    if (change === 'matched') active.set(r.source, r)
    else active.delete(r.source)
    status = classify(ship, active)
    if (status === 'supported') first ??= t
    history.push({ day: date(t), change, status })
  }
  const sources = [...active.values()].map((r) => {
    const { label, url, locator, note } = ship.sources[r.source]
    return {
      label,
      url,
      locator: locator || r.day.slice(0, 7) + ' · ' + name + ' · ' + tons + ' gross tons',
      note,
      day: r.day,
      method: methods[r.method],
    }
  })
  const added = status === 'supported' && !ship.known
  return {
    slug,
    name,
    year,
    tons,
    status,
    added,
    week: added && first >= now - 7 * 86400000,
    known: { method: methods[ship.known] || null, day: ship.day },
    day: active.get('list')?.day || null,
    method: status === 'disputed' ? null : sources[0]?.method || null,
    available: !active.has('list') || !active.has('check'),
    search: active.has('list') && !ship.sources.check,
    sources,
    history,
  }
}

export async function shipImpact(db, slug) {
  const ship = ships.get(slug)
  if (!ship) return
  return project(ship, (await records(db, slug)).get(slug))
}

// One query covers all claimed readings. Return only a plain-language status
// for the signed-in owner's receipts. Other contributors' IDs stay internal.
export async function savedImpact(db, receipts) {
  const updates = new Map()
  const owned = new Set(receipts.map((r) => r.id))
  const slugs = receipts.filter((r) => r.task.startsWith('impact/')).map((r) => r.task.split('/')[1])
  if (!slugs.length) return updates
  const groups = await records(db, null, slugs)
  for (const [slug, rows] of groups) {
    const ship = ships.get(slug)
    if (!ship) continue
    const result = project(ship, rows)
    for (const r of rows) {
      if (!owned.has(r.receipt)) continue
      if (r.hidden !== null || ship.sources[r.source]?.version !== r.version)
        updates.set(r.receipt, 'Reading removed')
      else updates.set(r.receipt, result.added ? 'Added a cause of loss' : states[result.status])
    }
  }
  return updates
}

export async function receiptImpact(db, id, task) {
  if (!task.reading?.canShare) return
  const reading = await db
    .prepare('SELECT hidden,version,source FROM impact_readings WHERE receipt=? AND matched=1 AND shared=1')
    .bind(id)
    .first()
  if (!reading) return
  if (reading.hidden !== null || ships.get(task.slug)?.sources[reading.source]?.version !== reading.version)
    return { text: 'This reading no longer contributes to the record.', active: false }
  const ship = await shipImpact(db, task.slug)
  return {
    active: true,
    text: states[ship.status] + (ship.added ? ' This adds a cause missing from the profile clues.' : ''),
  }
}

export async function view(db, query, check) {
  const filter = query.get('filter') ?? 'all',
    page = Number(query.get('page') ?? 1)
  const slug = query.get('ship')
  check(
    [...query.keys()].every((k) => ['filter', 'page', 'ship'].includes(k) && query.getAll(k).length === 1) &&
      ['all', 'week', 'added', ...Object.keys(order)].includes(filter) &&
      Number.isSafeInteger(page) &&
      page > 0,
    'Unknown research filter.',
  )
  if (slug !== null) {
    check(ships.has(slug) && query.size === 1, 'Unknown impact record.', 404)
    return { detail: true, ships: [await shipImpact(db, slug)] }
  }
  const groups = await records(db)
  const totals = { supported: 0, single: 0, disputed: 0, open: 0, added: 0, week: 0 }
  const rows = [],
    now = Date.now()
  for (const [slug, ship] of ships) {
    const row = project(ship, groups.get(slug), now)
    totals[row.status]++
    if (row.added) totals.added++
    if (row.week) totals.week++
    if (filter === 'all' || filter === row.status || row[filter] === true) rows.push(row)
  }
  rows.sort((a, b) => order[a.status] - order[b.status] || +b.added - +a.added)
  const pages = Math.max(1, Math.ceil(rows.length / 20))
  check(page <= pages, 'No such page.', 404)
  return { totals, filter, page, pages, ships: rows.slice(20 * (page - 1), 20 * page), detail: false }
}
