import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import library from '../../public/data/library.json' with { type: 'json' }

const volumes = new Map(library.returns.map((r) => [r.year, r]))
const ukho = library.catalog.find((r) => r.id === 'ukho')

// Follow the document index's folding rules, but retain explicit prefixes
// for the final comparison. "SS Aster" and "HMS Aster" disagree.
const prefix = /^(ss|rms|mv|hms|uss|sv|fv|s s|m v) /
function fold(name) {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('ß', 'ss')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

// World.sqlite is a gazetteer. Typed measurements come from the existing
// position-free UKHO history supplement, joined by catalog slug only.
function history(shards, slug) {
  if (!/^[a-z0-9-]+-[a-f0-9]{12}$/.test(slug)) return
  const key = slug.slice(-2)
  if (!shards.has(key)) {
    const file = new URL(`../../public/histories/data/${key}.json`, import.meta.url)
    shards.set(key, JSON.parse(readFileSync(file, 'utf8')))
  }
  return shards.get(key)[slug]
}

// A link is a private catalog cross-reference. OCR page leads and UKHO
// histories can derive from the same return and never prove independence.
export function linker(indexPath) {
  const index = new DatabaseSync(indexPath, { readOnly: true })
  const names = new Map()
  const shards = new Map()
  function close() {
    names.clear()
    shards.clear()
    if (index.isOpen) index.close()
  }
  try {
    const edition = index.prepare(`SELECT e.id FROM document d JOIN edition e ON e.document=d.id
      JOIN leaf l ON l.edition=e.id WHERE d.id=? AND d.original=? AND e.digest=?
      AND d.collection='returns' AND d.kind='annual_return' AND l.system='pdf' AND l.number=?`)
    const citations = index.prepare(`SELECT DISTINCT number FROM citation
      WHERE subject=? AND edition=? AND number IS NOT NULL
      AND basis IN ('ocr_candidate','study_citation','review_source')`)
    const cited = index.prepare(`SELECT 1 FROM citation c JOIN edition e ON e.id=c.edition
      WHERE c.subject=? AND c.basis='catalog' AND e.document='catalog-ukho' AND e.digest=?`)

    // Subject has no year or name index. Scan once and cache only catalog
    // data, never input rows. Each subject has a unique slug.
    const subjects = index.prepare(`SELECT id,slug,name,year,status FROM subject
      WHERE kind='catalog' AND year BETWEEN ? AND ?`)
    for (const ship of subjects.iterate(Math.min(...volumes.keys()), Math.max(...volumes.keys()))) {
      const key = ship.year + ':' + fold(ship.name).replace(prefix, '')
      if (!names.has(key)) names.set(key, [])
      names.get(key).push(ship)
    }

    function lookup(year, page, vessel, unit, value) {
      const volume = volumes.get(year)
      if (!volume || !Number.isInteger(page) || page < 1 || page > volume.pages ||
          typeof vessel !== 'string' || !['net', 'gross'].includes(unit) ||
          typeof value !== 'string' || !/^[1-9]\d{0,6}$/.test(value)) return { state: 'unlinked' }
      const full = fold(vessel)
      const name = full.replace(prefix, '')
      if (vessel.includes('?') || !/\p{L}/u.test(name) || /^(unknown|unnamed|unidentified|name unknown)\b/.test(name))
        return { state: 'unlinked' }
      const matches = names.get(year + ':' + name)
      if (!matches) return { state: 'unlinked' }
      const ed = edition.get('return-' + year, volume.pdf, volume.sha256, page)
      if (!ed) return { state: 'unlinked' }
      for (const ship of matches) {
        if (ship.edition === ed.id) continue
        ship.pages = citations.all(ship.id, ed.id).map((row) => row.number)
        ship.edition = ed.id
      }
      const here = matches.filter((s) => s.pages.includes(page))
      if (here.length > 1 || (!here.length && matches.length > 1)) return { state: 'ambiguous' }
      const ship = here[0] ?? matches[0]
      if (ship.name.includes('?') || /uncertain name|existence doubtful/i.test(ship.status)) return { state: 'unlinked' }
      const given = prefix.exec(full)?.[1].replace(' ', '')
      const known = prefix.exec(fold(ship.name))?.[1].replace(' ', '')
      if (given && known && given !== known) return { state: 'conflict' }
      const profile = history(shards, ship.slug)
      if (profile && (profile.name !== ship.name || Number(profile.date.slice(0, 4)) !== year))
        return { state: 'conflict' }
      if (here.length && profile?.scan && (profile.scan.year !== year || profile.scan.page !== page))
        return { state: 'conflict' }
      const tons = profile?.facts.tonnage
      const comparable = tons?.endsWith(' ' + unit)
      if (!here.length) {
        // No page lead: require the exact name, a pinned source row and
        // comparable tons. Never move a lead from another page.
        if (ship.pages.length || profile?.scan || !comparable ||
            ship.name.toLowerCase() !== vessel.trim().toLowerCase() ||
            !cited.get(ship.id, ukho.sha256)) return { state: 'unlinked' }
      }
      if (comparable && tons !== value + ' ' + unit) return { state: 'conflict' }
      return { state: 'linked', slug: ship.slug }
    }
    return { lookup, close }
  } catch (error) {
    close()
    throw error
  }
}
