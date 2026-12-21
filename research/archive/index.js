import { createHash } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync, gunzipSync } from 'node:zlib'
import { getDocumentProxy } from 'unpdf'
import volumes from './volumes.json' with { type: 'json' }

const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
const version = 2
const years = Object.keys(volumes)

export function normalize(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ').trim()
}

// Across these editions the name, gross tons and flag are in the left half.
// Group by baseline before sorting horizontally. OCR reading order sometimes
// alternates columns. Never join two lines to recover a wrapped name.
export function lines(items, [left, , right], fullWidth = false) {
  const words = []
  for (const item of items) {
    if (!item.str) continue
    const [, , , , x, y] = item.transform
    if (x < left || x >= left + (right - left) * (fullWidth ? 1 : 0.53)) continue
    const text = normalize(item.str)
    if (text) words.push({ x, y, end: x + item.width, text })
  }
  words.sort((a, b) => b.y - a.y)
  const rows = []
  for (const word of words) {
    if (!rows.length || rows.at(-1)[0].y - word.y > 3) rows.push([])
    rows.at(-1).push(word)
  }
  return rows.map(row => {
    row.sort((a, b) => a.x - b.x)
    const groups = []
    for (const [i, word] of row.entries()) {
      if (!i || word.x - row[i - 1].end > 8) groups.push(word.text)
      else groups[groups.length - 1] += ' ' + word.text
    }
    return groups
  })
}

export function checkVolume(bytes, year) {
  if (!years.includes(year) || createHash('sha256').update(bytes).digest('hex') !== volumes[year].sha256) {
    throw new Error(`Unexpected PDF edition for ${year}`)
  }
}

// Physical pages in the pinned scans. The last two volumes use category
// codes in the alphabetical index instead of printed page references.
const directories = {
  1976: [87, 91], 1977: [97, 102], 1978: [111, 116], 1979: [103, 108],
  1980: [105, 110], 1981: [128, 133], 1982: [141, 147], 1983: [132, 138],
  1984: [82, 88], 1985: [98, 105]
}

function printedPage(items, year) {
  const numbers = items.filter(item => {
    if (!/^[1-9]\d{0,2}$/.test(item.str?.trim())) return false
    const [, , , , x, y] = item.transform
    return x > 210 && x < 390 && (Number(year) <= 1980 ? y > 785 : y < 60)
  })
  return numbers.length === 1 ? Number(numbers[0].str) : null
}

// The second OCR pass was made from the same pages. Its offsets count
// Unicode characters, not bytes. Keep it separate from the positioned rows.
function alternate(folder, year) {
  const files = ['searchtext.txt', 'pageindex.json'].map(part => join(folder, year + '_hocr_' + part + '.gz'))
  if (!files.some(file => existsSync(file))) return null
  const [text, index] = files.map((file, i) => {
    const bytes = readFileSync(file)
    if (createHash('sha256').update(bytes).digest('hex') !== volumes[year].ocr[i]) {
      throw new Error(`Unexpected OCR edition for ${year}`)
    }
    return gunzipSync(bytes).toString()
  })
  const chars = Array.from(text)
  const offsets = JSON.parse(index)
  if (offsets.length !== volumes[year].pages || offsets.at(-1)[1] !== chars.length) {
    throw new Error(`Incomplete OCR for ${year}`)
  }
  return offsets.map(([a, b], i) => {
    if (a !== (i ? offsets[i - 1][1] : 0) || a > b) throw new Error('Invalid OCR page boundaries')
    return chars.slice(a, b).join('').split('\n').map(normalize).filter(Boolean)
  })
}

async function extract(folder, year) {
  const bytes = readFileSync(join(folder, year + '.pdf'))
  checkVolume(bytes, year)
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  try {
    if (pdf.numPages !== volumes[year].pages) throw new Error(`Unexpected page count for ${year}`)
    const ocr = alternate(folder, year)
    const pages = []
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number)
      const { items } = await page.getTextContent()
      const [start, end] = directories[year] ?? [Infinity, Infinity]
      const directory = number >= start && number <= end
      pages.push({ directory, alternate: ocr?.[number - 1], printed: printedPage(items, year), rows: lines(items, page.view, directory) })
      page.cleanup()
    }
    return { year, sha256: volumes[year].sha256, pages }
  } finally {
    await pdf.loadingTask.destroy()
  }
}

export async function build(folder, destination, year) {
  const dir = realpathSync(destination)
  const path = relative(root, dir)
  if (path !== '..' && !path.startsWith('..' + sep)) throw new Error('Keep the index outside the checkout')
  if (year !== undefined && !years.includes(year)) throw new Error('Unknown volume')
  const data = []
  for (const key of year ? [year] : years) data.push(await extract(folder, key))
  const file = join(dir, 'lloyds-index.json.gz')
  const temp = file + '.' + process.pid
  writeFileSync(temp, gzipSync(JSON.stringify({ version, data })), { mode: 0o600, flag: 'wx' })
  renameSync(temp, file)
  return coverage(data)
}

export function load(folder) {
  const index = JSON.parse(gunzipSync(readFileSync(join(folder, 'lloyds-index.json.gz'))))
  if (index.version !== version || !index.data?.length || index.data.some(({ year, sha256, pages }) =>
    !years.includes(year) || volumes[year].sha256 !== sha256 || volumes[year].pages !== pages.length)) {
    throw new Error('Index does not match the volume manifest. Rebuild it.')
  }
  return index.data
}

export function coverage(data) {
  return data.map(({ year, pages }) => ({
    year, pages: pages.length, searchable: pages.filter(page => page.rows.length || page.alternate?.length).length,
    ...(pages[0]?.alternate ? { alternate: pages.filter(page => page.alternate.length).length } : {})
  }))
}
