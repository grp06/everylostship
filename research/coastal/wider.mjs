// Offline suggestions drawn only from already mapped, public catalog entries.
// Persist only the existing coarse edition, using the existing public squares.
// Retain original terms in public/data/README.txt. Never export exact sites.
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = new DatabaseSync(process.env.INDEX_FILE || 'index.sqlite', { readOnly: true })
const atlas = new DatabaseSync(process.env.ATLAS_FILE || 'Atlas.sqlite', { readOnly: true })
const entry = db.prepare(`SELECT s.name,s.year,s.craft,s.cause,s.status FROM subject s
  WHERE s.kind='catalog' AND s.mapped=1 AND s.slug=?
  AND NOT EXISTS (SELECT 1 FROM interpretation i WHERE i.subject=s.id AND i.role='review')`)
const chosen = new Map()
const exclude = /\b(?:unknown|unnamed|unidentified|uncertain|hms|uss|sms|hmas|hmsas|hmhs|rfa|ussr|gun|submarine|war|naval|mine|bomb|torpedo|navy|aircraft|gunboat|monitor|u-?boat|militaire|torpedoed|military|frigate|transport|tanker|pt|protected|grave|air\s+raid|site|wreck|probably|possibly|generic|pontoon)\b/i
const commercial = new Set([
  'steam ship', 'motor vessel', 'sailing vessel', 'trawler', 'merchant vessel',
  'schooner', 'carrier', 'bulk carrier', 'ferry', 'fishing vessel', 'yacht', 'cargo ship',
])
const accidental = new Set(['foundered', 'wrecked/aground', 'collision', 'fire/explosion'])
const plausible = (row) => row.name?.trim().length > 2 && row.name.length <= 54 &&
  !exclude.test(row.name) && !/[(?)@#<>=+]|^.?\d+$|^\w{1,3}[ -]?\d{1,4}$/.test(row.name)

for (const r of atlas.prepare(`SELECT y,x,slug,name,source,year FROM atlas a
    WHERE a.source IN ('wiki','ukho') AND (a.year BETWEEN 1750 AND 2025 OR a.year IS NULL)
    AND (SELECT count(*) FROM atlas b WHERE b.slug=a.slug)=1
    ORDER BY (y>>1),(x>>1),year IS NULL,source='wiki' DESC,year,slug`).iterate()) {
  // One per half-degree tile keeps the bundle small. Retain the original
  // public square for the actual intersection test, not this sampling tile.
  const key = Math.floor(r.y / 2) * 720 + Math.floor(r.x / 2)
  if (chosen.has(key) || !plausible(r) || !/^[a-z0-9-]+$/.test(r.slug)) continue
  const detail = entry.get(r.slug)
  if (!detail || detail.year !== r.year || detail.name !== r.name) continue
  if (exclude.test([detail.craft, detail.cause, detail.status].join(' '))) continue
  if (r.source === 'wiki') {
    if (!r.year || !accidental.has(detail.cause)) continue
  } else {
    // UKHO's status describes a register entry, never the fate of a crew.
    // A retired entry without a type or date can still be a research question.
    if (detail.status && detail.status !== 'dead') continue
    if (!commercial.has(detail.craft) && !(detail.status === 'dead' && !detail.craft)) continue
    if ((r.year >= 1914 && r.year <= 1919) || (r.year >= 1937 && r.year <= 1945)) continue
  }
  chosen.set(key, [r.y * 1440 + r.x, r.name, r.year, r.slug])
}
const file = 'worker/coastal-expansion.json'
const edition = JSON.parse(atlas.prepare('SELECT metadata FROM atlas_info WHERE id=1').get().metadata).edition
const text = JSON.stringify({ edition, rows: [...chosen.values()] }) + '\n'
db.close()
atlas.close()
if (process.argv.includes('--write')) writeFileSync(file, text)
else assert.equal(readFileSync(file, 'utf8'), text)
console.log(chosen.size, 'public catalog previews')
