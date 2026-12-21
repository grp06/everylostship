import { parseArgs } from 'node:util'
import { build, coverage, load, normalize } from './index.js'

function oneEdit(a, b) {
  if (a.length > b.length) return oneEdit(b, a)
  if (b.length - a.length > 1 || a === b) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return a.slice(i + Number(a.length === b.length)) === b.slice(i + 1)
}

function nameMatch(group, target, variants) {
  const tokens = group.split(' ')
  let variant = false
  for (let i = 0; i < tokens.length; i++) {
    let part = ''
    for (let j = i; j < tokens.length; j++) {
      part += tokens[j]
      if (part.length > target.length + 1) break
      if (part === target) return 'exact'
      if (variants && oneEdit(part, target)) variant = true
    }
  }
  return variant ? 'variant' : null
}

function hasNumber(group, number) {
  // Treat a split thousands group as a unit. A search for 449 should
  // not surface the 3,449 entry because the OCR inserted a space.
  return group.replace(/\b(\d{1,3}) (\d{3})\b/g, '$1$2').split(' ').includes(number)
}

function link(year, page) {
  return `https://archive.org/download/HECCR1890/${year}.pdf#page=${page}`
}

// A printed number can differ from the PDF page by a different amount in
// each quarter. Require a unique folio and supporting sequential pagination.
export function resolvePage(pages, printed) {
  const i = pages.findIndex(page => page.printed === printed)
  if (i < 0 || pages[i].directory || pages.some((p, j) => j !== i && p.printed === printed)) return null
  const supported = [-2, -1, 1, 2].some(offset => pages[i + offset]?.printed === printed + offset)
  return supported ? i + 1 : null
}

export function search(data, { year, name, number, variants = false }) {
  if (number !== undefined) number = String(number)
  if (year !== undefined) year = String(year)
  const target = name !== undefined ? normalize(name).replaceAll(' ', '') : ''
  if (name !== undefined && (!/[A-Z]/.test(target) || target.length < 2 || target.length > 100)) {
    throw new Error('Supply a ship name of 2 to 100 characters containing letters')
  }
  if (number !== undefined && !/^[1-9]\d{2,5}$/.test(number)) throw new Error('Use 3 to 6 digits for --number')
  if (!target && !number) throw new Error('Supply --name or --number')
  if (variants && target.length < 6) throw new Error('Use at least six name characters for variants')
  const selected = data.filter(volume => year === undefined || year === volume.year)
  if (!selected.length) throw new Error('Year missing from this index')
  const hits = []
  for (const volume of selected) {
    const results = new Map()
    for (const [index, { directory, rows, alternate }] of volume.pages.entries()) {
      if (directory && number) continue
      const page = index + 1
      // Unpositioned OCR can recover a name, but cannot safely associate
      // two clues in a table. Only use it for single-clue queries.
      if (alternate && !(target && number) && alternate.some(line =>
        target ? nameMatch(line, target, false) : hasNumber(line, number))) {
        results.set(page, { year: volume.year, page, match: 'alternate OCR',
          url: link(volume.year, page), ...(directory ? { directory: true } : {}) })
      }
      for (const row of rows) {
        if (number && !row.some(group => hasNumber(group, number))) continue
        for (const [i, group] of row.entries()) {
          const match = target ? nameMatch(group, target, variants) : 'number'
          if (!match) continue
          const hit = { year: volume.year, page, match, url: link(volume.year, page) }
          if (directory) hit.directory = true
          if (!results.has(page) || match !== 'variant') results.set(page, hit)
          if (directory && match === 'exact' && Number(volume.year) <= 1983 && /^[1-9]\d{0,2}$/.test(row[i + 1])) {
            const printed = Number(row[i + 1])
            const dest = resolvePage(volume.pages, printed)
            if (dest && !results.has(dest)) results.set(dest, {
              year: volume.year, page: dest, match: 'index reference', url: link(volume.year, dest),
              printed, via: hit.url
            })
          }
          if (!target) break
        }
      }
    }
    hits.push(...results.values())
  }
  // Position-aware matches and checked directory references precede
  // unpositioned text, which can mention a ship in another row's narrative.
  const rank = hit => hit.directory ? 4 : hit.match === 'variant' ? 3 :
    hit.match === 'alternate OCR' ? 2 : hit.via ? 1 : 0
  hits.sort((a, b) => rank(a) - rank(b))
  return {
    coverage: coverage(selected), hits,
    caution: 'Page leads only. Both OCR readings refer to the same scan. Read the scan to check the row, units and identity. Missing OCR can hide matches.'
  }
}

const usage = `node research/archive/search.js build PDF_DIR INDEX_DIR [--year YYYY]
node research/archive/search.js find INDEX_DIR [--year YYYY] [--name NAME] [--number N] [--variants]`

if (import.meta.main) {
  try {
    const { values, positionals } = parseArgs({ allowPositionals: true, options: {
      year: { type: 'string' }, name: { type: 'string' }, number: { type: 'string' },
      variants: { type: 'boolean' }, help: { type: 'boolean' }
    } })
    const [command, folder, destination] = positionals
    if (values.help) console.log(usage)
    else if (command === 'build' && positionals.length === 3 && Object.keys(values).every(k => k === 'year')) {
      console.log(JSON.stringify(await build(folder, destination, values.year), null, 2))
    } else if (command === 'find' && positionals.length === 2) {
      console.log(JSON.stringify(search(load(folder), values), null, 2))
    } else throw new Error(usage)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
