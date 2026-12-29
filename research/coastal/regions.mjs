// Rebuild from the frozen public document and world editions with Node 24.
//   node research/coastal/regions.mjs [index.sqlite] [World.sqlite]
// The incident leads are editorial selections. Check any additions against
// the pinned list (edition.version), exact name and day in a single row and
// the linked water or town in the opening incident clause. The extraction
// rules in research/geography/narrative.py exclude route-only references.
// No public text below upgrades an interpretation to a geographic fact.
// Wikipedia contributors via Tristan Hotham's World Shipwrecks and the
// Every Lost Ship catalog. Revisions linked for attribution and verification.
// Adapted and abridged metadata under CC BY-SA 4.0, see public/data/README.txt.
// GeoNames cities5000 IDs and Natural Earth names from public/data/world/index.json.
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

// Whole named waters indexed by the atlas. Ocean-wide hits are too broad.
// Never infer membership from a bounding box, sub-basin or bordering country.
const waters = {
  'Adriatic Sea': 'santa-teresina-1925-b70ee116696a',
  'Arabian Sea': 'al-zaman-2016-ee085b6babe7',
  'Baltic Sea': 'dagmar-1926-0f5b4419869a',
  'Bay of Biscay': 'wandsbek-1937-f8faa4da11f3',
  'Bay of Fundy': 'pardon-g-thompson-1907-238c5efe0837',
  'Bering Sea': 'anyo-maru-no-1-1999-3980a4ab4e91',
  'Black Sea': 'yalikoy-ii-1999-bf3be08664c6',
  'Bristol Channel': 'sphene-1946-4d6c9f78a061',
  'Caribbean Sea': 'normann-ii-1925-72d77e58d0ac',
  'Chesapeake Bay': 'samuel-l-russell-1906-6e83d1135c28',
  'East China Sea': 'chong-gen-2016-90f180d503b2',
  'English Channel': 'empire-pitt-1946-4193b5bdbc69',
  'Gulf of Mexico': 'speedwell-1920-91953e8f5d99',
  'Irish Sea': 'garthloch-1928-22bff47a1323',
  'Mediterranean Sea': 'dogruyollar-ii-1998-baf1b2480508',
  'North Sea': 'taylor-1937-daf5c4df0e5c',
  'South China Sea': 'tensho-maru-1926-a0301ed1a76d',
}

// Exact GeoNames IDs avoid historical homonyms. Entries selected for a
// water or port match are always research leads without a map cell.
// Each port link was checked against the dated ship list. The clipped
// interpretation in the index alone gives only the coarser area in column 3.
const ports = [
  [2657832, 'Aberdeen', 'Scotland', 'idaho-1929-1abdb2957b56'],
  [2521978, 'Alicante', 'Spain', 'aviateur-genthon-1924-c408c159e6bd'],
  [2656708, 'Ayr', 'Scotland', 'petrel-1867-efb915bb3358'],
  [2655984, 'Belfast', 'Northern Ireland', 'bellewood-1880-5c5ad47311d0'],
  [2655707, 'Bideford', 'England', 'mayals-1920-b8ae993976ef'],
  [3030300, 'Brest', 'France', 'clevennes-1926-12dff8c74a42'],
  [2654728, 'Bridlington', 'England', 'george-peabody-1880-da7fc654dacc'],
  [3029162, 'Calais', 'France', 'capitaine-winckler-1924-15cf019c44b9'],
  [3025466, 'Cherbourg', 'France', 'lizzie-1920-0397b4d6881b'],
  [2965140, 'Cork', 'Ireland', 'st-francis-1867-98487ed4f307'],
  [2651930, 'Cromer', 'England', 'allen-1863-833e358d1365'],
  [2939658, 'Cuxhaven', 'Germany', 'hafsten-1927-b9c182000a8b'],
  [2651048, 'Dover', 'England', 'j-p-poe-1946-aadbe77dfb1a'],
  [2964574, 'Dublin', 'Ireland', 'glory-of-the-seas-1880-aec32d3407c2'],
  [3020686, 'Dunkirk', 'France', 'baron-pahlen-1880-6a1c3bfab013'],
  [2649089, 'Fraserburgh', 'Scotland', 'shamrock-1890-35b4b456f973'],
  [2711537, 'Gothenburg', 'Sweden', 'suecia-1937-bce71b254dfa'],
  [2647984, 'Great Yarmouth', 'England', 'lord-roseberry-1937-cfeb1299026d'],
  [2647878, 'Grimsby', 'England', 'bravo-1872-9013e5f48eea'],
  [2911298, 'Hamburg', 'Germany', 'hoffnung-1927-3a148f909099'],
  [2647400, 'Hartlepool', 'England', 'john-cook-1880-0206d141410a'],
  [2647383, 'Harwich', 'England', 'express-1880-e48489af3a57'],
  [3553478, 'Havana', 'Cuba', 'louise-hastings-1906-fcf82b405328'],
  [2620473, 'Helsingør', 'Denmark', 'river-tyne-1924-dda9d3560db8'],
  [2646686, 'Holyhead', 'Wales', 'rose-1927-e552c68b77e0'],
  [3003796, 'Le Havre', 'France', 'liberte-1953-301ba70c8d45'],
  [2267057, 'Lisbon', 'Portugal', 'vidar-1890-dbf06d762266'],
  [2644210, 'Liverpool', 'England', 'magnetic-1925-23d503b043bf'],
  [2643490, 'Lowestoft', 'England', 'caroline-1880-2d4755692111'],
  [2643044, 'Margate', 'England', 'hermine-1929-f68a6ce0e7aa'],
  [2642534, 'Milford Haven', 'Wales', 'brighton-1867-37f1bb8b8ccd'],
  [5128581, 'New York City', 'US Atlantic coast', 'emma-r-1906-3307cc34cdff'],
  [2789786, 'Ostend', 'Belgium', 'essa-1861-c9e8a0af8d57'],
  [2640377, 'Penzance', 'England', 'emerald-isle-1867-a228d7c49375'],
  [2640351, 'Peterhead', 'Scotland', 'northern-maid-1859-e41ea5ee24a5'],
  [2640194, 'Plymouth', 'England', 'aunt-mary-1895-9b3790ea8213'],
  [2735943, 'Porto', 'Portugal', 'moneyspinner-1926-3547e8ac6588'],
  [2639996, 'Portsmouth', 'England', 'queen-1872-eef59ff66abd'],
  [2639660, 'Ramsgate', 'England', 'helena-1861-9f7f432b76cd'],
  [456172, 'Riga', 'Latvia', 'olga-1937-4e686a9ebc03'],
  [2747891, 'Rotterdam', 'Netherlands', 'ymuiden-1895-56bd159e21ed'],
  [2638419, 'Scarborough', 'England', 'glamorganbrook-1946-b814082b410c'],
  [2613939, 'Skagen', 'Denmark', 'lidums-1929-70d1c00177f6'],
  [2636432, 'Swansea', 'Wales', 'sneyd-1927-8d18276de5dd'],
  [2745392, 'Vlissingen', 'Netherlands', 'gladys-1925-70d7f39bbc47'],
  [2960992, 'Waterford', 'Ireland', 'kinsale-1872-2c95319dd713'],
  [2960964, 'Wexford', 'Ireland', 'undine-1867-fa40a57e9bfb'],
  [2634135, 'Whitby', 'England', 'garlston-1890-b7979b5c67de'],
  [2960869, 'Youghal', 'Ireland', 'joseph-healy-1861-c0e263946de7'],
]

// Catalog context identifies a register. It does not imply a site. These
// registers also include records of refloating, stranding and other incidents.
const registers = [
  ['CA', '07', 'Nova Scotia', 'ns', 'flora-alberta-1943-69390757b13e'],
  ['AU', '08', 'Western Australia', 'wa', 'solglyt-1901-9b1641044aae'],
  ['AU', '05', 'South Australia', 'sa', 'prince-of-wales-1873-646fe412a896'],
]

export function buildRegions(index, world) {
  const get = index.prepare(`SELECT s.name, s.year, s.date, i.role, i.certainty, i.method, s.cause, c.number AS candidate,
    e.version, d.title, d.original, d.collection, source.title AS candidateTitle,source.original AS candidateUrl
    FROM subject s JOIN opportunity o ON s.id=o.subject
    JOIN interpretation i ON s.id=i.subject
    JOIN edition e ON i.edition=e.id JOIN document d ON d.id=e.document
    LEFT JOIN citation c ON c.subject=s.id AND c.basis='ocr_candidate'
    LEFT JOIN edition sourceEdition ON sourceEdition.id=c.edition
    LEFT JOIN document source ON source.id=sourceEdition.document
    WHERE s.slug=? AND s.kind='catalog' AND s.mapped=0 AND s.year IS NOT NULL
    AND i.area=? AND i.role IN ('incident','context')
    AND NOT EXISTS (SELECT 1 FROM interpretation h WHERE h.subject=s.id AND h.role='review')
    ORDER BY i.role,c.number LIMIT 1`)
  function eligible(slug, area) {
    const row = get.get(slug, area)
    assert.ok(row, 'No eligible record for ' + slug)
    if (row.candidate) assert.equal(row.candidateTitle, 'Lloyd’s casualty returns, ' + row.year)
    if (row.candidate) assert.equal(row.candidateUrl, 'https://archive.org/download/HECCR1890/' + row.year + '.pdf')
    return row
  }
  function list(slug, area) {
    const { name, year, date, role, certainty, collection, version, title, method, cause, candidate } =
      eligible(slug, area)
    assert.equal(role, 'incident')
    assert.equal(certainty, 'regional_hypothesis')
    assert.equal(collection, 'wiki')
    assert.match(version, /^\d{8,12}$/)
    assert.match(date, /^\d{4}-\d{2}-\d{2}$/)
    const [day, month, y] = new Date(date).toLocaleDateString('en-GB', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
    }).split(' ')
    const url = 'https://en.wikipedia.org/w/index.php?oldid=' + version + '#' + day + '_' + month
    return { slug, name, year, date: day + ' ' + month + ' ' + y, title, url, method, cause, candidate }
  }
  const seas = {}
  for (const [water, slug] of Object.entries(waters)) {
    assert.equal(world.prepare('SELECT COUNT(*) AS n FROM waters w JOIN gazetteer g ON g.id=w.place WHERE g.name=?').get(water).n, 1)
    const { method, ...row } = list(slug, water)
    assert.ok(method === 'water' || method === 'linked_in')
    seas[water] = row
  }
  const towns = {}
  for (const [key, port, area, slug] of ports) {
    const id = 'gn-' + key
    const { name, country } = world.prepare("SELECT name,country FROM gazetteer WHERE id=? AND kind='city'").get(id)
    assert.equal(name, port)
    assert.ok(!towns[id])
    const { method, ...row } = list(slug, area)
    assert.ok(method === 'landmark' || /^linked_(at|off|near)$/.test(method))
    towns[id] = { ...row, place: port, country }
  }
  const archives = []
  for (const [country, admin, area, code, slug] of registers) {
    const city = world.prepare("SELECT id FROM gazetteer WHERE kind='city' AND country=? AND admin=? ORDER BY id")
    const row = eligible(slug, area)
    assert.equal(row.collection, code)
    assert.equal(row.role, 'context')
    assert.equal(row.method, 'catalog_region')
    assert.equal(row.certainty, 'catalog_context')
    const { name, year, original, title } = row
    const members = city.all(country, admin).map(({ id }) => id)
    assert.ok(members.length)
    archives.push({ area, country, towns: members, slug, name, year, title, url: original, candidate: row.candidate })
  }
  return { seas, towns, archives }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const index = new DatabaseSync(process.argv[2] || 'index.sqlite', { readOnly: true })
  const world = new DatabaseSync(process.argv[3] || 'World.sqlite', { readOnly: true })
  try {
    const result = buildRegions(index, world)
    writeFileSync(new URL('../../worker/coastal-regions.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
  } finally {
    world.close()
    index.close()
  }
}
