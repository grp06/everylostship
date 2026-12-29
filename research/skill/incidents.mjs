// A private trial against a different loss list from the WWI reference edition.
// The WWII compilation can suggest a lead. It is not a primary account.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { DomUtils, parseDocument } from 'htmlparser2'

const source = 'https://www.battleships-cruisers.co.uk/merchant_navy_losses.htm'
const key = (name, year) => name.toUpperCase().replace(/[.\s’']/g, '') + '/' + year
const months = 'January February March April May June July August September October November December'.split(
  ' ',
)
function unique(map, id, row) {
  map.set(id, map.has(id) ? null : row)
}

function readTable() {
  const bytes = readFileSync('.staging/skill/uk-losses.htm')
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    'e1b69ec302fc7b14a7bef74bf8153e2a0bb55ce6f99bd53c3776d2c9ddef7878',
  )
  const table = new Map()
  const doc = parseDocument(new TextDecoder('windows-1252').decode(bytes))
  let merchant = false,
    heading
  for (const row of DomUtils.getElementsByTagName('tr', doc)) {
    const cols = row.children
      .filter((c) => c.name === 'td')
      .map((c) => DomUtils.textContent(c).replace(/\s+/g, ' ').trim())
    if (cols.length === 1) {
      if (cols[0] === 'British Fishing Vessels Lost By Enemy Action') break
      if (cols[0] === 'British Merchant Vessels Lost By Enemy Action') merchant = true
      heading = cols[0].match(/^(\w+) (19\d\d)$/)
      continue
    }
    if (!merchant || !heading || cols.length !== 7) continue
    const [day, name, type, tons, cause, how, note] = cols
    const [monthYear, month, year] = heading
    const date = [
      year,
      String(months.indexOf(month) + 1).padStart(2, '0'),
      day.slice(0, -2).padStart(2, '0'),
    ].join('-')
    const valid =
      /^\d{1,2}(st|nd|rd|th)$/.test(day) &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date) &&
      /^\d{1,3}([.,]\d{3})?$/.test(tons)
    unique(
      table,
      key(name, year),
      valid
        ? { name, type, tons: Number(tons.replace(/[.,]/, '')), date, monthYear, cause, how, note }
        : null,
    )
  }
  return table
}

export function incidents() {
  const ships = new Map(),
    records = readTable(),
    candidates = new Map()
  for (const file of readdirSync('public/histories/data').sort()) {
    const shard = JSON.parse(readFileSync('public/histories/data/' + file))
    for (const [slug, ship] of Object.entries(shard)) {
      if (ship.date) unique(ships, key(ship.name, ship.date.slice(0, 4)), { slug, ship })
    }
  }
  for (const [id, row] of records) {
    const match = ships.get(id)
    if (!match || !row) continue
    const { ship, slug } = match
    if (ship.scan || ship.lead || ship.date.length !== 10 || ship.facts.tonnage !== row.tons + ' gross')
      continue
    candidates.set(slug, { ship, row })
  }
  return {
    slugs: [...candidates.keys()],
    report(task) {
      const { ship, row } = candidates.get(task.slug)
      assert.equal(task.name, ship.name)
      assert(task.context.includes('Catalog date: ' + ship.date))
      const locator = row.monthYear + ', ' + row.name + ', ' + row.tons + ' gross tons'
      const gap =
        row.date !== ship.date
          ? 'The dates disagree. Compare the first attack with the final loss.'
          : row.note
            ? 'The remarks qualify this entry. Verify the full sequence of events.'
            : !['Submarine', 'Aircraft', 'Mine', 'Raider', 'E-Boat', 'Warship'].includes(row.cause)
              ? 'The entry needs a clearer account of the cause.'
              : null
      if (gap)
        return {
          outcome: 'unresolved',
          summary:
            'The British merchant loss table has a possible name and tonnage match on ' +
            row.date +
            '. ' +
            gap +
            ' Check the original casualty report.',
        }
      return {
        outcome: 'lead',
        url: source,
        locator,
        summary:
          'The wartime table lists this ' +
          row.tons +
          ' gross ton ' +
          row.type.toLowerCase() +
          ' on ' +
          row.date +
          ' under ' +
          row.cause.toLowerCase() +
          (row.how && row.how !== '-' ? ' (' + row.how.toLowerCase() + ')' : '') +
          '. The name, date and tonnage match. This is a later compilation. Check the original casualty report.',
      }
    },
  }
}
