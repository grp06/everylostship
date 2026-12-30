// Read only public Commons file descriptions. No chart images, reports or study circles.
// See charts.md for sampling rules, attribution and replay.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { distance } from '../../worker/geometry.js'

const radians = Math.PI / 180

function limits(field, max) {
  if (!/^-?\d+(?:\.\d+)?\/-?\d+(?:\.\d+)?$/.test(field)) return
  const [a, b] = field.split('/').map(Number)
  // Never sort inverted pairs or guess a hemisphere. Omit dateline sheets.
  if (-max <= a && a < b && b <= max) return [a, b]
}

// Require a geographic word in common with the description. Do not
// accept an unrelated title because both descriptions say “South Bay”.
function words(label) {
  const clean = label.toLowerCase().replaceAll('ø', 'o').replaceAll('æ', 'ae').normalize('NFKD')
  const tokens = clean.replace(/\p{Mark}/gu, '').match(/[a-z]{3,}/g) || []
  const common = /^(?:the|and|from|bay|sound|harbour|river|port|coast|approach(?:es)?|south|north|east|west|southern|northern|islands?|sea)$/
  return tokens.filter((token) => !common.test(token))
}

// Cross-check gross sign errors against the chart catalog's ocean regions.
// These deliberately broad ranges reject incompatible sheets. They do not
// locate a particular port or infer an extent where one is missing.
function plausibleRegion(raw, south, north, west, east) {
  const region = raw.match(/\[\[Category:Admiralty Charts Region ([A-W]):/)?.[1]
  if (!region) return false
  if ('BCDEFKLQRU'.includes(region) && south < 0) return false
  if ('MNW'.includes(region) && north > 0) return false
  if ('HIJKLMNO'.includes(region) && west < 0) return false
  if ('RSTU'.includes(region) && east > 0) return false
  if (region === 'P' && Math.min(Math.abs(west), Math.abs(east)) < 120) return false
  return true
}

export function chart({ pageid, title, revisions }) {
  if (typeof title !== 'string') return
  if (!Number.isSafeInteger(pageid) || pageid <= 0 || revisions?.length !== 1) return
  const { revid, slots } = revisions[0]
  const raw = slots?.main?.['*']
  if (!Number.isSafeInteger(revid) || revid <= 0 || typeof raw !== 'string') return
  if (!/==\{\{int:license-header\}\}==\s*\{\{PD-UKGov\}\}\s*\[\[Category:/.test(raw)) return
  const map = raw.match(/^\{\{Map\s*\n([\s\S]*?)^\}\}\s*$/m)
  if (!map || raw.match(/^\{\{Map\s*$/gm)?.length !== 1) return
  const fields = new Map()
  for (const [, key, value] of map[1].matchAll(/^\|([^=\n]+)=([^\n]*)$/gm)) {
    if (fields.has(key.trim())) return
    fields.set(key.trim(), value.trim())
  }
  const { author, description, date, warp_status, latitude, longitude, scale } = Object.fromEntries(fields)
  if (author !== '{{Creator:United Kingdom Hydrographic Office}}' || warp_status !== 'warped') return
  if (!description?.startsWith('{{en|1=Nautical chart of ')) return
  // Match one chart only. Exclude composites, extracted panels and ambiguous dates.
  const match = /^File:Admiralty Chart No (\d+[A-Za-z]?) (.{3,110}), Published (\d{4})(?:, (?:New Edition|(?:Large )?Corrections(?: to)?) (\d{4}))?\.jpg$/.exec(title)
  if (!match || !/^\d{4}(?:-\d{2}-\d{2})?$/.test(date) || !date.startsWith(match[3])) return
  if (date.length === 10 && !new Date(date).toJSON()?.startsWith(date)) return
  const [, number, name, published, revised = published] = match
  if (+published < 1800 || +published > +revised || +revised > 1975) return
  if (/[<>\[\]{}|]|\b(?:insets?|composite|cropped|plans of|anchorages in)\b/i.test(name)) return
  const key = raw.match(/\[\[Category:Admiralty Charts \d+-\d*\|(\d+[A-Za-z]?)(?:[ _]\d+)?\]\]/)?.[1]
  if (key !== number.padStart(4, '0')) return
  const place = description.split('Nautical chart of ')[1].split('. ')[0]
  const terms = new Set(words(place))
  if (!words(name).some((term) => terms.has(term))) return
  const stated = description.match(/1:([\d, ]+)/)
  if (stated && Number(stated[1].replace(/[, ]/g, '')) !== +scale) return
  if (!/^\d+$/.test(scale) || +scale < 1000 || +scale > 250000) return
  const lat = limits(latitude, 90)
  const lon = limits(longitude, 180)
  if (!lat || !lon) return
  const [south, north] = lat
  const [west, east] = lon
  if (east - west >= 10 || !plausibleRegion(raw, south, north, west, east)) return
  const diagonal = distance(south * radians, north * radians, (east - west) * radians)
  // Reject implausible printed sizes, often a factor-of-ten scale typo.
  const paperMm = (diagonal * 1e6) / +scale
  if (diagonal > 180 || paperMm < 250 || paperMm > 2000) return
  return [south, north, west, east, +scale, pageid, revid, number, name, +published]
}

const cache = '.staging/tail/charts/'
async function query(file, params) {
  const path = cache + file + '.json'
  if (existsSync(path)) return JSON.parse(readFileSync(path))
  assert(process.argv.includes('--fetch'), 'Download chart metadata first with --fetch')
  const url = new URL('https://commons.wikimedia.org/w/api.php')
  url.search = new URLSearchParams({ action: 'query', format: 'json', maxlag: 5, ...params })
  await sleep(1000)
  const response = await fetch(url, {
    headers: { 'User-Agent': 'EveryLostShip/1.0 (https://everylostship.com; historical chart metadata)' },
    signal: AbortSignal.timeout(35000),
  })
  assert.ok(response.ok, 'Commons returned ' + response.status + '. Check Retry-After before resuming.')
  const result = await response.json()
  assert.ok(result.query && !result.error, result.error?.info || file)
  writeFileSync(path, JSON.stringify(result) + '\n')
  return result
}

const output = 'worker/tail-charts.json'
async function* files() {
  // Use pinned revision IDs for a replay. Live categories can drift.
  if (process.argv.includes('--replay')) {
    const pinned = JSON.parse(readFileSync(output))
    for (let i = 0; i < pinned.length; i += 50) {
      const ids = pinned.slice(i, i + 50).map((row) => row[6])
      const result = await query('revisions-' + ids[0], {
        prop: 'revisions', revids: ids.join('|'), rvprop: 'ids|content', rvslots: 'main',
      })
      yield* Object.values(result.query.pages)
    }
    return
  }
  const categories = await query('cats', {
    list: 'categorymembers',
    cmtitle: 'Category:Admiralty Charts by number',
    cmlimit: 100,
  })
  assert.ok(!categories.continue)
  for (const { pageid, title } of categories.query.categorymembers) {
    let cursor
    let page = 0
    do {
      const result = await query(pageid + '-' + page++, {
        generator: 'categorymembers', gcmtitle: title, gcmtype: 'file', gcmlimit: 50,
        prop: 'revisions', rvprop: 'ids|content', rvslots: 'main', ...cursor,
      })
      yield* Object.values(result.query.pages)
      cursor = result.continue
    } while (cursor)
  }
}

async function build() {
  if (process.argv.includes('--fetch')) mkdirSync(cache, { recursive: true })
  const selected = new Map()
  for await (const file of files()) {
    const row = chart(file)
    if (row) selected.set(file.pageid, row)
  }
  // Most detailed first, then the latest publication and lowest stable ID.
  const rows = [...selected.values()].sort((a, b) => a[4] - b[4] || b[9] - a[9] || a[5] - b[5])
  const body = '[\n' + rows.map((row) => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n'
  if (process.argv.includes('--write') && !process.argv.includes('--replay')) writeFileSync(output, body)
  else assert.ok(readFileSync(output, 'utf8') === body, 'Chart metadata changed. Review before using --write.')
  console.log(rows.length, 'local chart sheets')
}

if (import.meta.main) await build()
