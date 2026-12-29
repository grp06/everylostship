// Generate only from the existing public supplement. No raw UKHO data.
import { readFileSync, writeFileSync } from 'node:fs'
const read = (path) => JSON.parse(readFileSync(path))
const reserved = new Set(read('worker/volunteer/returns.json').map((r) => r[0]))
for (const file of ['registers', 'ireland'])
  for (const row of read('worker/volunteer/' + file + '.json')) reserved.add(row.slug ?? row[0])
const rows = []
for (let n = 0; n < 256; n++) {
  const data = read('public/histories/data/' + n.toString(16).padStart(2, '0') + '.json')
  for (const [slug, p] of Object.entries(data)) {
    if (!p.scan || p.lead || reserved.has(slug) || !p.facts.tonnage?.endsWith(' gross')) continue
    if (p.date.slice(0, 4) !== String(p.scan.year)) continue
    rows.push([slug, p.name, p.date, parseInt(p.facts.tonnage, 10), p.scan.page, Number(!!p.scan.checkDate)])
  }
}
const file = 'worker/donate/scans.json'
const text = '[\n' + rows.map((row) => '  ' + JSON.stringify(row)).join(',\n') + '\n]\n'
if (process.argv.includes('--write')) writeFileSync(file, text)
else if (text !== readFileSync(file, 'utf8')) throw Error('Scan list changed. Inspect before regenerating.')
console.log(rows.length, 'scan questions')
