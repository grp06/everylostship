// Offline, public catalog sample. Use only cells returned by the wider search.
// Never assume this is the closest vessel or pass a square to the reader.
// Do not expose suggestions if the chart edition has changed.
import edition from '../public/data/atlas/index.json' with { type: 'json' }
import examples from './coastal-expansion.json' with { type: 'json' }

const byCell = new Map(examples.rows.map((row) => [row[0], row]))
export function widerExample(cells) {
  if (edition.edition !== examples.edition) return
  let pick
  for (const cell of cells) {
    const row = byCell.get(cell.y * 1440 + cell.x)
    if (!row) continue
    // Favor a dated entry. Use the same ordering regardless of query plan.
    if (!pick || (row[2] || 9999) < (pick[2] || 9999) ||
        (row[2] === pick[2] && row[3] < pick[3])) pick = row
  }
  if (!pick) return
  const [, name, year, slug] = pick
  return { name, year, href: '/wrecks/' + slug }
}
