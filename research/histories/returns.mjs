// Reuse the two independent readings of ONE scan from research/campaign.
// Read the PDF layer first so Vision can skip pages without an exact day.
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getDocumentProxy } from 'unpdf'
import { checkVolume } from '../archive/index.js'
import { readTable, agree } from '../campaign/returns.mjs'

const [volumes, reader] = process.argv.slice(2)
const subjects = JSON.parse(readFileSync(0, 'utf8'))
const byYear = Object.groupBy(Object.entries(subjects), ([, [, year]]) => year)

async function frame(page) {
  const [x1, y1, x2, y2] = page.view
  const scale = 1000 / (x2 - x1)
  const items = (await page.getTextContent()).items
    .filter((item) => item.str?.trim())
    .map(({ str, transform: [, , , , x, y], width, height }) => ({
      word: str,
      x: Math.round((x - x1) * scale),
      y: Math.round((y2 - y) * scale),
      end: Math.round((x + width - x1) * scale),
      h: Math.round(Math.abs(height) * scale),
    }))
  return { items, height: Math.round((y2 - y1) * scale), rotate: page.rotate }
}

async function readYear(year, rows, folder) {
  const filename = join(volumes, year + '.pdf')
  const bytes = readFileSync(filename)
  checkVolume(bytes, year)
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  const todo = []
  try {
    const pages = Object.groupBy(rows, ([, [, , page]]) => page)
    for (const [number, ships] of Object.entries(pages)) {
      const page = await pdf.getPage(Number(number))
      const data = await frame(page)
      page.cleanup()
      const matches = ships.map(([slug, [name]]) => ({ slug, name, a: readTable(data, name) }))
      const exact = matches.filter(
        (m) => m.a.day && !matches.some((n) => m !== n && Math.abs(m.a.row - n.a.row) < 13),
      )
      if (exact.length) todo.push({ number, exact })
    }
  } finally {
    await pdf.loadingTask.destroy()
  }
  if (!todo.length) return {}
  execFileSync(reader, [filename, folder, '2200', ...todo.map((p) => p.number)], { timeout: 240000 })
  const days = {}
  for (const { number, exact } of todo) {
    const scan = JSON.parse(readFileSync(join(folder, year + '-' + number + '.json'), 'utf8'))
    for (const { slug, name, a } of exact) {
      const match = agree(a, readTable(scan, name))
      if (match.day && !match.damaged) days[slug] = match.day
    }
  }
  return days
}

const folder = mkdtempSync(join(tmpdir(), 'history-dates-'))
try {
  const days = {}
  for (const [year, rows] of Object.entries(byYear)) {
    Object.assign(days, await readYear(year, rows, folder))
    if (+year % 10 === 0) console.error(year, Object.keys(days).length, 'paired readings so far')
  }
  console.log(JSON.stringify(days))
} finally {
  rmSync(folder, { recursive: true })
}
