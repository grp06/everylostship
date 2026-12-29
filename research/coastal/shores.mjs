// Optional regional context for town-centered searches. A town center is often
// on land. Require an actual named water polygon vertex in the user's circle.
// No centroids, approximate box hits or inferences about where a ship lay.
// Natural Earth via the World edition, credits in public/data/world/index.json.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import regions from '../../worker/coastal-regions.json' with { type: 'json' }
import waters from '../../worker/coastal-water-links.json' with { type: 'json' }

const db = new DatabaseSync(process.env.WORLD_FILE || 'World.sqlite', { readOnly: true })
const labels = Object.keys({ ...waters, ...regions.seas }).sort()
const rows = []
for (const { name, rings } of db.prepare(
  "SELECT g.name,w.rings FROM waters w JOIN gazetteer g ON g.id=w.place WHERE g.kind<>'ocean' ORDER BY g.id",
).all()) {
  const id = labels.indexOf(name)
  if (id < 0) continue
  for (const ring of JSON.parse(rings)) {
    for (const [lon, lat] of ring.slice(0, -1)) {
      assert.ok(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
      rows.push([lat, lon, id])
    }
  }
}
db.close()
rows.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
const file = 'worker/coastal-shores.json'
const text = JSON.stringify({ labels, rows }) + '\n'
if (process.argv.includes('--write')) writeFileSync(file, text)
else assert.equal(readFileSync(file, 'utf8'), text)
console.log(rows.length, 'regional boundary vertices for', new Set(rows.map((r) => r[2])).size, 'named waters')
