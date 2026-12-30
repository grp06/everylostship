// Rebuild from the repository root with Node 24, Python 3 and the frozen
// editions. Use the list cache pinned in research/geography/manifests/lists.json.
//   node research/coastal/water-links.mjs "$GEO_LISTS" [--write]
// Wikipedia contributors via Tristan Hotham’s World Shipwrecks, CC BY-SA 4.0.
// https://creativecommons.org/licenses/by-sa/4.0/  Source revisions linked.
// Adapted metadata, see public/data/README.txt. Natural Earth marine labels
// and credits in public/data/world/index.json. No descriptions in the worker.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import regions from '../../worker/coastal-regions.json' with { type: 'json' }

// Editorial selections, never a location index. The date is the date in the
// list. A mention of an entire water is context, even for a river whose atlas
// polygon shows just the mouth. Towns, bordering countries, bounding boxes and
// presumed routes are never used to establish a match.
//
// Natural Earth label | catalog slug | reviewed clause ending immediately
// before the water link | alternate article title | alternate printed label.
// Check homonyms manually (e.g. Alaska’s Cordova Bay). Use both the article title and printed
// label. Match aliases only for these individually reviewed subjects.
// A ship can have a separate voyage in its account. Check only the opening
// incident clause. Never turn a destination, rescue or later tow into a site.
const selections = `
Aegean Sea|santiago-1928-3b778f2f7b77|foundered in the
Albemarle Sound|j-daggit-1907-f0db8d228b45|was destroyed by an explosion in
Amazon River|maria-1818-407ed417dd14|sank in the
Andaman Sea|m-star-1-2016-048dd97a25c4|foundered in the
Bahía de Campeche|calstock-1906-bf727d64742c|was wrecked 14 miles (23 km) east of Coatzacoalcos in the|Bay of Campeche
Banda Sea|sinaburg-2016-ab083889468e|ran aground in the
Barents Sea|leone-1996-02753235db2c|caught fire in the
Bass Strait|unique-1895-be3c00ec69c5|ran aground in the
Bay of Bengal|clan-macmillan-1924-e9a1648278c7|foundered in the
Bosporus|sycamore-hill-1964-ef3f6fb1e0ed|ran aground in the
Bras d'Or Lake|belfri-1929-d9d2f858d464|ran aground in
Bristol Bay|volant-1905-a359a763930e|was stranded in
Caspian Sea|araks-2016-b51c3dc2f23b|ran aground in the
Ceram Sea|alcmena-1843-b18eae9a490b|was lost in the
Chukchi Sea|helen-johnson-1910-f856ef393713|sank in the
Columbia River|sparna-2016-0e14baebbcb1|ran aground in the
Cook Inlet|virginia-1964-cebbe36498ab|foundered in
Cook Strait|penguin-1909-66f01e15633b|struck Toms Rock in the
Cordova Bay|rachel-colleen-1998-27c5584629db|was destroyed by fire in
Dardanelles|manhattan-1847-a4b6f71e3498|was driven ashore in the
Davao Gulf|avarca-1926-dffede881bab|was destroyed by fire in
Davis Strait|equestris-1819-cba1ccb6be4f|was crushed by ice and sunk in the
Delaware Bay|mary-a-hand-1905-001d49931e91|was stranded in
Dixon Entrance|libby-mcneill-libby-no-1-1929-4cd9e5357731|sank in bad weather in
Estrecho de Magellanes|san-fraterno-1927-d4e1a9564dc5|struck rocks at Bonet Island,|Strait of Magellan
Flores Sea|dharma-kencarna-viii-2016-86487669cf13|capsized in the
Golfo de California|ariadne-1906-19e312942c9a|was wrecked off Crestan, Mazatlán, Mexico, in the|Gulf of California
Gulf of Aden|rigel-a-2016-b09c3f1edeca|sank in the
Gulf of Alaska|tiderip-1953-d48e1553801f|sank in the
Gulf of Aqaba|sir-michael-1998-7c517aef899f|ran aground on a reef in the
Gulf of Bothnia|war-fundy-1920-951af454006f|ran aground in the
Gulf of Finland|denton-1814-c9729fc437a0|was lost in the
Gulf of Gabès|jules-1917-dfc7bfde5b93|sank in the
Gulf of Maine|susan-stetson-1907-ef66687256e5|sank in the
Gulf of Riga|johanna-emilie-1861-c94d19ce6479|sank in the
Gulf of Saint Lawrence|ann-1819-d9e348375386|was abandoned in the
Gulf of Suez|chibine-1900-190cead722ff|was wrecked on the Sherateeb Shoal in the
Hudson Bay|stork-1908-f4e1fc4e2cdd|was wrecked on Lisbon Shoals in
Inner Sea|kyoei-maru-no-8-1996-060c114ac30e|capsized in the|Inland Sea of Japan
Ionian Sea|adramantis-1920-74afe1c83091|sank in the
Java Sea|siaoe-1942-2744ede72b42|was sunk by Japanese warships in the
Kattegat|bee-1872-0a3cf310a535|was driven ashore and wrecked in the
Kotzebue Sound|ksl-co-barge-no-7-1910-92bda97846b7|sank in
Laccadive Sea|selvamatha-2016-09390cf4e1aa|foundered in the
Lake Pontchartrain|southland-1925-347dbe660096|was destroyed by fire in
Ligurian Sea|alkelda-1917-fcd555d8ba2b|was sunk in the
Long Island Sound|c-t-no-5-1904-19f0f18f963e|sank in
Makassar Strait|sumbar-bahagia-jaya-2016-40827508ede9|sank in the
Massachusetts Bay|delawanna-1905-ed20b7d03a28|foundered 8 nautical miles (15 km; 9.2 mi) southeast of Minots Ledge Light in
Monterey Bay|gipsy-1905-86142bb51d99|was wrecked in
Mozambique Channel|baretto-junion-1859-1076d4384c1a|was wrecked in the
Norwegian Sea|defender-1929-9a3e9e1280ac|sank in the
Øresund|torpedo-boat-no-5-1898-fa964d532eb3|was rammed and sunk in the
Pamlico Sound|missouri-1904-b5d1a956261b|sank in
Persian Gulf|masrour-2016-ff6f712cc46a|foundered in the
Prince William Sound|minnie-s-1964-9db5004bcff2|sank in
Qiongzhou Strait|yahiko-maru-1924-3b04b8ac1062|foundered in the|Hainan Strait
Red Sea|rangoon-1863-941b7fff6b34|ran aground in the
Río de la Plata|cap-arcona-1937-eeb770f61f03|ran aground in the|Río de la Plata|River Plate
Ross Sea|southern-sea-1929-a6379e9fb31e|struck an icefloe in the
Saint Lawrence River|dorchester-1810-f03b47879605|was driven ashore in the
San Francisco Bay|alton-1904-e8b406620acf|foundered in rough weather in
Savu Sea|sabuk-nusantara-49-2016-2b43d5127383|caught fire in the
Sea of Azov|alma-1920-317842071d89|was sunk in the
Sea of Japan|arita-maru-no-2-1927-d06664f5e0b1|sank in the
Sea of Marmara|petrolea-1890-09bbd8fd78f6|ran aground in the
Sea of Okhotsk|mineola-1904-9fd4a67a64b1|struck an uncharted rock in the
Skagerrak|ekstrand-1920-83962f94bbe1|foundered in the
Strait of Belle Isle|maria-1812-2b35d021e297|was wrecked in the
Strait of Gibraltar|san-joseph-1812-71f3e60bc3f6|was wrecked in the
Strait of Malacca|kazan-maru-1946-092283d36276|was scuttled in the
Strait of Singapore|benvannoch-1925-ab10fdbc9020|ran aground in the|Singapore Strait
Taiwan Strait|shen-zhou-33-2016-b87095eb6579|sank in the
Tasman Sea|winston-churchill-1998-9986cff1f2a1|sank in a storm in the
Torres Strait|perseverance-1810-ffa215c26a4c|capsized at Campbell's Island in the
Tsugaru Strait|sumino-o-maru-1927-c987fecfbbb1|collided with Taizan Maru ( Japan) in the
Tyrrhenian Sea|scampolo-1925-2f5e104a0049|was abandoned in the
Vestfjorden|haakon-jarl-1924-2944510aaee7|collided with Kong Harald ( Norway) in
White Sea|narvik-1900-97c12756c805|sank in the
Yellow Sea|osceola-1996-62cc477a9a58|sank in the
`

// Test the reviewed clause itself, including the preposition. Never accept
// bare substrings, oblique references or a verb from another sentence.
export function isIncident(prefix, clause) {
  const event = /^(?:was (?:abandoned|crushed|destroyed|driven|lost|rammed|scuttled|stranded|sunk|wrecked)|ran aground|sank|caught fire|capsized|struck|foundered|collided|partially sank)\b/
  return event.test(clause)
    && / (?:in|in the|Island,)$/.test(clause)
    && (' ' + prefix).endsWith(' ' + clause)
    && !/\b(voyage|passage|route|bound|either|probably|possibly|believed|reportedly|perhaps|not|may|might|destination|sailed|rescued?|towed|refloated|repaired|salvaged|diverted)\b|[.!?](?:\s+[A-Z]|$)/i.test(prefix)
}

// Use the same exact date tables and normalization as research/geography.
// The English revision anchor is checked in the HTML before generating a URL.
const extract = String.raw`
import csv, gzip, hashlib, json, sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from urllib.parse import unquote

sys.path.insert(0, 'research/geography')
from narrative import clean, fold, parse, LINK

review = json.load(sys.stdin)
pins = json.loads(Path('research/geography/manifests/lists.json').read_text())
selected = defaultdict(dict)
counts = Counter()
with gzip.open('public/data/wiki.csv.gz', 'rt') as file:
    for row in csv.DictReader(file):
        url = row['list_url']
        if url not in pins:
            continue
        key = (fold(row['name']),row['date'])
        counts[url,key] += 1
        if row['slug'] in review:
            selected[url][row['slug']] = key

for url, ships in selected.items():
    pin = pins[url]
    raw = gzip.decompress((Path(sys.argv[1])/(url.split('_in_')[-1]+'.html.gz')).read_bytes())
    if hashlib.sha256(raw).hexdigest() != pin['sha256']:
        raise ValueError('Unexpected list version: '+url)
    table = defaultdict(list)
    html = raw.decode()
    for key, desc in parse(html):
        table[key].append(desc)
    for slug, key in ships.items():
        day = date.fromisoformat(key[1])
        anchor = str(day.day)+'_'+day.strftime('%B')
        if counts[url,key] != 1 or len(table[key]) != 1 or ('id="'+anchor+'"') not in html:
            raise ValueError('Ambiguous identity, missing date or anchor: '+slug)
        desc = table[key][0]
        target, label = review[slug]
        links = [link for link in LINK.finditer(desc)
                 if unquote(link[1]).replace('_',' ')==target and clean(link[2])==label]
        if len(links) != 1:
            raise ValueError('Missing or ambiguous water: '+slug)
        before = clean(desc[:links[0].start()])
        print(json.dumps([slug, before, url, key[1], str(pin['revision']), pin['sha256'], anchor]))
`

export function buildWaterLinks(cache) {
  assert.ok(cache, 'Pass the local directory of pinned Wikipedia lists')
  const entries = new Map()
  for (const line of selections.trim().split('\n')) {
    const [area, slug, clause, target = area, label = target] = line.split('|')
    assert.ok(!entries.has(slug), 'Duplicate ship: ' + slug)
    entries.set(slug, { area, clause, target, label })
  }
  const checks = Object.fromEntries([...entries].map(([slug, r]) => [slug, [r.target, r.label]]))
  const verified = execFileSync('python3', ['-B', '-c', extract, cache], {
    input: JSON.stringify(checks),
    encoding: 'utf8',
    env: { ...process.env, LC_TIME: 'C' },
  })
  assert.ok(verified.trim(), 'No matching pinned catalog entries')
  const matches = new Map(verified.trim().split('\n').map((line) => {
    const [slug, prefix, original, date, revision, digest, anchor] = JSON.parse(line)
    return [slug, { prefix, original, date, revision, digest, anchor }]
  }))
  const index = new DatabaseSync('index.sqlite', { readOnly: true })
  const world = new DatabaseSync('World.sqlite', { readOnly: true })
  try {
    const water = world.prepare(`SELECT count(*) AS n FROM waters w
      JOIN gazetteer g ON w.place=g.id WHERE g.name=? AND g.kind!='ocean'`)
    const list = index.prepare(`SELECT s.name,s.year,s.cause,d.title
      FROM subject s JOIN citation c ON c.subject=s.id AND c.basis='list'
      JOIN edition e ON e.id=c.edition JOIN document d ON d.id=e.document
      WHERE s.kind='catalog' AND s.mapped=0 AND s.slug=? AND s.date=?
        AND d.kind='shipwreck_list' AND d.collection='wiki' AND d.original=?
        AND e.version=? AND e.digest=?
        AND EXISTS (SELECT 1 FROM opportunity o WHERE o.subject=s.id)
        AND NOT EXISTS (SELECT 1 FROM interpretation i WHERE i.subject=s.id AND i.role='review')`)
    const ocr = index.prepare(`SELECT c.number,d.title,d.original FROM subject s
      JOIN citation c ON c.subject=s.id AND c.basis='ocr_candidate'
      JOIN edition e ON e.id=c.edition JOIN document d ON d.id=e.document
      WHERE s.slug=? ORDER BY c.number LIMIT 1`)
    const rows = {}
    for (const [slug, { area, clause }] of entries) {
      assert.ok(!Object.hasOwn(rows, area) && !Object.hasOwn(regions.seas, area), 'Duplicate water: ' + area)
      assert.equal(water.get(area).n, 1, area)
      const match = matches.get(slug)
      assert.ok(match && isIncident(match.prefix, clause), 'Recheck the source for ' + slug)
      const { original, date, revision, digest, anchor } = match
      assert.match(revision, /^\d{8,12}$/)
      const record = list.all(slug, date, original, revision, digest)
      assert.equal(record.length, 1, 'Mapped, ambiguous, missing or under review: ' + slug)
      const { name, year, title, cause } = record[0]
      assert.equal(year, Number(date.slice(0, 4)))
      const page = ocr.get(slug)
      if (page) {
        assert.equal(page.title, 'Lloyd’s casualty returns, ' + year)
        assert.equal(page.original, 'https://archive.org/download/HECCR1890/' + year + '.pdf')
      }
      const url = 'https://en.wikipedia.org/w/index.php?oldid=' + revision + '#' + anchor
      rows[area] = {
        slug, name, year, date: anchor.replace('_', ' ') + ' ' + year,
        title, url, cause, candidate: page?.number ?? null,
      }
    }
    return rows
  } finally {
    world.close()
    index.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const output = new URL('../../worker/coastal-water-links.json', import.meta.url)
  const rows = buildWaterLinks(process.argv[2])
  if (process.argv.includes('--write')) writeFileSync(output, JSON.stringify(rows, null, 2) + '\n')
  else assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), rows)
  console.log(Object.keys(rows).length + ' water links checked against pinned editions')
}
