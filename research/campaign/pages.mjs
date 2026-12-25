// Private build step. Reuse the immutable physical pages from the document
// index. Never write full OCR, ship positions or rendered pages into assets.
import { strict as assert } from 'node:assert'
import { mkdirSync, readFileSync, writeFileSync, realpathSync } from 'node:fs'
import { join, relative, sep, isAbsolute } from 'node:path'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { getDocumentProxy } from 'unpdf'
import { checkVolume } from '../archive/index.js'

const [scans, out, vision, extent = 'initial'] = process.argv.slice(2)
assert(['initial', 'other', 'all'].includes(extent))
assert(
  scans && out,
  'usage: node research/campaign/pages.mjs PATH_TO_HISTORICAL_VOLUMES PRIVATE_OUTPUT [PATH_TO_LOCAL_READER] [initial|other|all]',
)
mkdirSync(out, { recursive: true, mode: 0o700 })
const folder = realpathSync(out)
const outside = relative(realpathSync('.'), folder)
assert(outside.startsWith('..' + sep) || isAbsolute(outside), 'Keep working text outside this checkout.')
mkdirSync(join(folder, 'pages'), { mode: 0o700, recursive: true })
if (vision) mkdirSync(join(folder, 'vision'), { mode: 0o700, recursive: true })
const db = new DatabaseSync('index.sqlite', { readOnly: true })
const pages = new Map()
const where = {
  initial: "o.priority='A'",
  other: `NOT EXISTS (SELECT 1 FROM citation r JOIN opportunity k ON k.subject=r.subject
                       WHERE k.priority='A' AND r.basis='ocr_candidate' AND r.edition=c.edition AND r.number=c.number)`,
  all: '1=1',
}[extent]
for (const r of db
  .prepare(
    `SELECT DISTINCT s.year,c.number
 FROM citation c JOIN subject s ON s.id=c.subject LEFT JOIN opportunity o ON s.id=o.subject
 WHERE ${where} AND c.basis='ocr_candidate' ORDER BY s.year,c.number`,
  )
  .all()) {
  if (!pages.has(r.year)) pages.set(r.year, [])
  pages.get(r.year).push(r.number)
}
assert.equal(pages.size, { initial: 67, other: 111, all: 111 }[extent])
db.close()
let n = 0
for (const [year, targets] of pages) {
  const bytes = readFileSync(join(scans, year + '.pdf'))
  checkVolume(bytes, String(year))
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  try {
    for (const number of targets) {
      const page = await pdf.getPage(number)
      const [x1, y1, x2, y2] = page.view
      const scale = 1000 / (x2 - x1)
      const items = (await page.getTextContent()).items
        .filter((o) => o.str?.trim())
        .map((m) => {
          const {
            str,
            transform: [a, b, c, d, x, y],
            width,
            height,
          } = m
          return {
            word: str,
            x: Math.round((x - x1) * scale),
            y: Math.round((y2 - y) * scale),
            end: Math.round((x + width - x1) * scale),
            h: Math.round(Math.abs(height) * scale),
          }
        })
      writeFileSync(
        join(folder, 'pages', year + '-' + number + '.json'),
        JSON.stringify({ height: Math.round((y2 - y1) * scale), rotate: page.rotate, items }),
        { mode: 0o600 },
      )
      page.cleanup()
      n++
    }
  } finally {
    await pdf.loadingTask.destroy()
  }
  if (vision)
    execFileSync(
      vision,
      [join(scans, year + '.pdf'), join(folder, 'vision'), '2200', ...targets.map(String)],
      { stdio: 'pipe', timeout: 245000 },
    )
  console.log(year, targets.length, n)
}
assert.equal(n, { initial: 473, other: 1542, all: 2015 }[extent])
