// Offline rebuild with Node 24 and Python 3 from the project root:
//   node research/coastal/mentions.mjs /path/to/pinned/list/cache [--write]
// See research/geography/README.md for the public snapshot recipe. Only the
// dates, attributions, catalog identifiers and coarse town links ship. Adapted
// from Wikipedia contributors via Tristan Hotham's World Shipwrecks, CC BY-SA
// 4.0, and GeoNames cities5000, CC BY 4.0. See public/data/README.txt and
// public/data/world/index.json. Keep raw descriptions out of the public index.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import regions from '../../worker/coastal-regions.json' with { type: 'json' }

// Editorial crosswalk at the end of this file. Each row requires a particular
// article title (including any disambiguation), town ID, ship and wording.
// Never use a population ranking or a fuzzy match to pick between namesakes.
// Keep this parser in sync with the dated table reader and the explicit route
// checks in research/documents/enrich.py. Verify the exact source hash before
// looking at the name/date pair. A second row on either side disqualifies it.
const extract = String.raw`
from datetime import date
import csv, gzip, hashlib, json, re, sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import unquote
sys.path.insert(0, 'research/geography')
from narrative import clean, fold, parse, incident, LINK

pins = json.loads(Path('research/geography/manifests/lists.json').read_text())
catalog = defaultdict(list)
with gzip.open('public/data/wiki.csv.gz', 'rt') as stream:
    for row in csv.DictReader(stream):
        if row['list_url'] in pins:
            key = (fold(row['name']), row['date'])
            catalog[row['list_url']].append((key, row['slug']))
reviewed = json.load(sys.stdin)
for url, pin in pins.items():
    if not pin.get('sha256'):
        continue
    data = gzip.decompress((Path(sys.argv[1]) / (url.split('_in_')[-1] + '.html.gz')).read_bytes())
    if hashlib.sha256(data).hexdigest() != pin['sha256']:
        raise ValueError('Source drift: ' + url)
    table = defaultdict(list)
    for key, desc in parse(data.decode()):
        table[key].append(desc)
    counts = Counter(key for key, _ in catalog[url])
    for key, slug in catalog[url]:
        if slug not in reviewed or len(key[1]) != 10 or counts[key] != 1 or len(table[key]) != 1:
            continue
        desc = table[key][0]
        found = []
        relation, label, target = incident(desc)
        if target and relation in ('at', 'off', 'near', 'in'):
            found.append(['account', label, target])
        for link in LINK.finditer(desc):
            prefix = clean(desc[:link.start()]).lower()
            if re.search(r'\b(?:(?:voyage|passage|departed|sailed) from)$', prefix):
                role = 'departure'
            elif re.search(r'\b(?:bound for|en route to|(?:voyage|passage) from [\w ,’\x27-]{2,50} to)$', prefix):
                if re.search(r'\b(?:towed|taken|rescued|driven|carried|returned|diverted)\b', prefix[-85:]):
                    continue
                role = 'destination'
            else:
                continue
            found.append([role, clean(link[2]), unquote(link[1]).replace('_',' ')])
        role, target = reviewed[slug]
        if any(r == role and t == target and fold(label) == fold(target.split(',')[0].split(' (')[0])
               for r, label, t in found):
            day = date.fromisoformat(key[1])
            anchor = f'{day.day}_{day:%B}'
            if ('id="'+anchor+'"').encode() in data:
                print(json.dumps([slug, pin['revision'], key[1], fold(target.split(',')[0].split(' (')[0])]))
`

export function buildMentions(cache) {
  assert.ok(cache, 'Pass the local directory of pinned Wikipedia lists.')
  const references = Object.fromEntries(
    selections.trim().split('\n').map((line) => {
      const [number, country, role, title, slug] = line.split('|')
      return [slug, { id: 'gn-' + number, country, role, title }]
    }),
  )
  assert.equal(Object.keys(references).length, selections.trim().split('\n').length)
  const checks = Object.fromEntries(Object.entries(references).map(([slug, r]) => [slug, [r.role, r.title]]))
  const verified = execFileSync('python3', ['-B', '-c', extract, cache], {
    input: JSON.stringify(checks),
    encoding: 'utf8',
    env: { ...process.env, LC_TIME: 'C' },
  })
  const matches = new Map(verified.trim().split('\n').map((line) => {
    const [slug, revision, date, linkLabel] = JSON.parse(line)
    return [slug, { revision, date, linkLabel }]
  }))
  const elsewhere = new Set([
    ...Object.values(regions.towns), ...Object.values(regions.seas), ...regions.archives,
  ].map((r) => r.slug))
  const index = new DatabaseSync('index.sqlite', { readOnly: true })
  const world = new DatabaseSync('World.sqlite', { readOnly: true })
  try {
    const record = index.prepare(`SELECT s.name FROM subject s
      JOIN citation c ON c.subject=s.id JOIN edition e ON e.id=c.edition
      JOIN document d ON d.id=e.document
      WHERE s.slug=? AND s.kind='catalog' AND s.mapped=0 AND s.date=?
      AND d.kind='shipwreck_list' AND c.basis='list' AND e.version=?
      AND NOT EXISTS (SELECT 1 FROM interpretation WHERE subject=s.id AND role='review')`)
    const town = world.prepare("SELECT name, country FROM gazetteer WHERE kind='city' AND id=?")
    const leads = {}
    for (const [slug, { id, country, role }] of Object.entries(references)) {
      const match = matches.get(slug)
      assert.ok(match, 'Check pinned town link, date and identity of ' + slug)
      const ship = record.get(slug, match.date, String(match.revision))
      assert.ok(ship && !elsewhere.has(slug), 'Missing, mapped, disputed or duplicated: ' + slug)
      const port = town.get(id)
      assert.equal(port?.country, country, id)
      // Same normalized spelling in the reviewed title, the visible link
      // (both checked by geography.fold) and the current GeoNames edition.
      const folded = port.name.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
        .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
      assert.equal(folded, match.linkLabel, slug)
      assert.ok(!leads[id], 'Duplicate port ' + id)
      leads[id] = { town: port.name, country, role, slug, name: ship.name, revision: match.revision, date: match.date }
    }
    return leads
  } finally {
    index.close()
    world.close()
  }
}

const selections = `
2240449|AO|destination|Luanda|alexanderturm-1998-2e80360470ac
3865086|AR|account|Bahía Blanca|tiberton-1928-6293b3d8ca0c
3435910|AR|destination|Buenos Aires|elsie-1890-a81fc3eb25ff
3840092|AR|destination|Puerto Madryn|america-1937-b022484d8f39
2078025|AU|destination|Adelaide|elderslie-1890-6c754807142e
2174003|AU|departure|Brisbane|mareeba-1908-6e8eaecc772e
2075432|AU|destination|Bunbury, Western Australia|agra-1895-312b0208fb36
2071223|AU|destination|Fremantle|duchess-of-kent-1895-1d14c6bdcdaa
2165798|AU|destination|Geelong|souvenir-1847-acac7eeb6d8e
2070998|AU|destination|Geraldton|mayhill-1895-7ec466ebb5aa
2163355|AU|destination|Hobart, Tasmania|pilot-1848-e47c4d2d1c7e
2160517|AU|departure|Launceston, Tasmania|children-1839-5bbc1465c328
2158177|AU|destination|Melbourne|elizabeth-1852-8af0179e0ba6
2155472|AU|destination|Newcastle, New South Wales|minmi-1937-18931ab12d49
2152659|AU|destination|Port Macquarie|hall-caine-1937-5ba2b0d45539
2063030|AU|destination|Port Pirie|montebello-1906-a69b1ce2b069
2147714|AU|destination|Sydney|der-ost-1859-0dc0906aaa4d
3041732|AX|account|Mariehamn|birger-jarl-1927-1fa88f1507ca
2803138|BE|destination|Antwerp|eu-1852-5c3f0975552a
2801858|BE|account|Blankenberge|jane-1839-3a387a7db35d
2800866|BE|destination|Brussels|hortense-1864-0a63f671b6fc
2792266|BE|account|Lissewege|barbara-1843-8a600223983a
2791194|BE|account|Middelkerke|louvain-1880-f35a4a78101f
2789786|BE|destination|Ostend|daughter-alida-1815-a711fb67ad80
726050|BG|departure|Varna, Bulgaria|constantine-1852-beecdf24b12c
2393947|BJ|account|Grand Popo|akav-express-1996-1faedcf438df
3468615|BR|account|Cabo Frio|neko-1924-33fc68beb0e0
3461408|BR|account|Ilhéus|mirabella-1927-ed77ac55dcab
3458266|BR|destination|Macaé|hermes-1861-b9ab39a76134
3455070|BR|account|Paranaguá|anglesea-lass-1872-a83bc4585a71
3452925|BR|account|Porto Alegre|glenclune-1895-cef0c6920445
3390760|BR|departure|Recife|navemar-xii-2016-292390f00ec3
3451190|BR|destination|Rio de Janeiro|richard-and-mary-1810-cf34a5f911f3
3385899|BR|account|Tutóia|gregory-1920-010cf2f32e7e
3571824|BS|account|Nassau, Bahamas|catalina-1813-51d5436d4638
3582677|BZ|destination|Belize City|westbourne-1863-ff9cb46b0d52
5920288|CA|destination|Charlottetown|acastes-1852-63d814fd01e0
6324729|CA|departure|Halifax, Nova Scotia|montclair-1927-ef1877336dd4
6075081|CA|destination|Miramichi, New Brunswick|masonic-1895-f96d9393d966
6085772|CA|departure|Nanaimo|quatsino-1909-d6b12489ab0d
6138517|CA|account|Saint John, New Brunswick|alma-1907-7bc03a27340a
6145668|CA|departure|Shediac|apollo-1813-2aa530c88fa8
6324733|CA|destination|St. John's, Newfoundland and Labrador|sisters-1808-a47bdaf40204
6169141|CA|destination|Trois-Rivières|union-1848-0a6913349339
6173331|CA|departure|Vancouver, British Columbia|nollington-court-1937-eb9961eff043
2288115|CI|account|Grand-Bassam|themis-1852-7497a4f88d02
3893629|CL|departure|Coquimbo|nina-1848-059c52e865f9
3893532|CL|departure|Coronel, Chile|mercedes-1925-0d2149654726
3870282|CL|departure|Talcahuano|joseph-s-mcdonagh-1946-0743476ca7e9
3869716|CL|departure|Tocopilla|don-matias-1908-bc7b4d5ec9f8
3868626|CL|destination|Valparaíso|abbots-reading-1863-11ab7964f840
2232593|CM|account|Douala|rhodos-iii-1999-6de1de47a844
1806696|CN|departure|Humen|hong-yuan-02-2016-c3932366c1d3
1797929|CN|account|Qingdao|tenkai-maru-1927-0db5a931e956
1796236|CN|destination|Shanghai|j-h-ransom-1864-70d361a17107
1792947|CN|destination|Tianjin|tetartos-1905-253591a2874c
3668605|CO|destination|Santa Marta|enterprize-1815-1ebcf5ed47af
3567834|CU|destination|Baracoa|aimable-1844-841c9a5f6b8b
3567655|CU|departure|Batabanó, Cuba|lalulula-1898-c7dbe7156b0e
3564124|CU|departure|Cienfuegos|terrier-1846-37d3c63dd8de
3553478|CU|destination|Havana|convention-1810-3ab8ca9eec0b
3547398|CU|destination|Matanzas|general-pike-1816-659f078d851e
3545867|CU|destination|Nueva Gerona|josephine-1898-9ae7a056ca58
3545841|CU|departure|Nuevitas|aladdin-1937-100cf7bc2d05
3541440|CU|destination|Sagua La Grande|industria-1844-c871dac2fdea
3536729|CU|departure|Santiago de Cuba|eliza-and-charlotte-1861-760cc49c0ba2
3513090|CW|account|Willemstad|kyphissia-1927-4eb4e59e895f
146617|CY|account|Famagusta|laconia-1880-ec129279fd03
2911296|DE|departure|Altona, Hamburg|emmanuel-1836-cf20a0de1e20
2948066|DE|departure|Blankenese|julie-1848-f4116b2f65ac
2946206|DE|account|Borkum|rigi-1906-1895428a316f
2944388|DE|destination|Bremen|christine-1859-42a28e5e1808
2944368|DE|destination|Bremerhaven|luray-victory-1946-e71e571050dc
2939658|DE|departure|Cuxhaven|speculation-1816-c7cc46abc434
2933627|DE|account|Eckernförde|diana-1863-f579ec9cf75e
2930596|DE|destination|Emden|william-pitt-1804-4f3b1f6ffad5
2926271|DE|destination|Flensburg|wandvren-1852-4984ce8d8593
2919763|DE|destination|Glückstadt|aquarius-1861-abf4757cf464
2911298|DE|destination|Hamburg|emanuel-1814-6a3de0b31605
2910685|DE|destination|Harburg, Hamburg|elise-1859-83fe61b9e9ff
2897132|DE|departure|Husum|eagle-1803-938c003ae931
2891122|DE|destination|Kiel|venus-1819-9dd26d0a1dc9
2879697|DE|destination|Leer, Lower Saxony|william-1817-5bbfbaaf9971
2875601|DE|destination|Lübeck|prairie-gem-1890-d0fa32793844
2864034|DE|departure|Neustadt in Holstein|paradies-1839-7d6241bd2c9f
2862118|DE|departure|Norden, Lower Saxony|twee-gesustur-1808-15eca296a7ee
2862041|DE|account|Norderney|argo-1861-0fe1c0ee33de
2855525|DE|departure|Papenburg|helena-maria-1843-7a899fac23c6
2848245|DE|destination|Rendsburg|delphin-1843-c5e56a0de8cc
2844588|DE|destination|Rostock|h-von-witt-1890-1225f857fd8b
2826287|DE|destination|Stralsund|fate-1814-6771c90608ae
2821480|DE|account|Travemünde|ernst-brockelman-1852-4f9e9c7b8255
2821878|DE|destination|Tönning|intrepid-1807-326dc95dff17
2817873|DE|destination|Varel|jane-1809-fefe13bec9f2
2814055|DE|account|Warnemünde|paulinus-1844-90d43c8766d9
2807465|DE|destination|Wismar|cathrina-1872-ce569e57033c
2806501|DE|destination|Wolgast|emanuel-1819-76073039f15c
223817|DJ|account|Djibouti (city)|fontainbleu-1926-17df28e44072
2624886|DK|departure|Aalborg|maria-1819-abc019ed6445
2618425|DK|destination|Copenhagen|gamble-norge-1802-c5e730bc6eb1
2622937|DK|departure|Dragør|contest-1880-ec15a8af04f7
2622447|DK|account|Esbjerg|pregel-1920-26b990e5e2db
2621951|DK|destination|Fredericia|jean-1817-8e5bb8a4ff97
2621471|DK|account|Gilleleje|eckardina-maria-1819-3ef29924585d
2620473|DK|destination|Helsingør|triton-1807-bb094869e448
2620279|DK|account|Hirtshals|primus-1852-36fe2442746b
2619771|DK|destination|Horsens|jens-monbergs-minde-1849-430ff7d75f6d
2618944|DK|account|Kerteminde|herbert-1872-9c69a379513e
2618361|DK|departure|Korsør|friends-increase-1819-47242879c274
2618415|DK|departure|Køge|margaretta-1849-dabed95cf4cb
2617812|DK|account|Lemvig|carl-edward-1819-f7703954c6cb
2616599|DK|destination|Nakskov|perlan-1861-aff4e32fa433
2616015|DK|account|Nyborg|hadnot-1924-1b02897901d7
2615876|DK|departure|Odense|verwachting-1846-487b16ed9fd7
2615006|DK|destination|Randers|astrea-1852-112967696430
2614813|DK|destination|Ribe|louise-christine-1872-d670d25f33ab
2614776|DK|account|Ringkøbing|lotte-1819-88ce0c006573
2614553|DK|departure|Rønne|johannes-1861-8ef814e06efb
2613939|DK|account|Skagen|maria-1810-94296cef0dd0
2613694|DK|departure|Skælskør|ida-1861-38030cdb303b
2612045|DK|departure|Svendborg|five-soskende-1845-6d97ceaccf0c
2611755|DK|departure|Thisted|main-1848-088aa2710f57
2624784|DK|account|Ålsgårde|delphin-1846-036fffd8c1b4
3575635|DM|account|Roseau|stag-1808-be8a42922122
3493175|DO|departure|Puerto Plata (city)|maria-1814-36c3c1cc8972
3493032|DO|account|San Pedro de Macorís|gracebelle-taylor-1907-c60273826d8d
2507480|DZ|destination|Algiers|christina-1839-bcaac9d1760e
2485926|DZ|destination|Oran|zincora-1890-4299799b2e6b
3657509|EC|departure|Guayaquil|frasquita-1843-274f2053630f
590939|EE|departure|Kuressaare|gode-hope-1814-ba0de90a6dc1
590031|EE|departure|Narva|louise-1890-927b3192456f
589580|EE|departure|Pärnu|margaret-1814-ddfc0b5baa67
361058|EG|destination|Alexandria|louisa-1807-420f0a00bbe3
358619|EG|destination|Port Said|uppingham-1890-218b9d97ece9
359796|EG|destination|Suez|ocean-queen-1849-3cc0461450af
330546|ER|account|Massawa|marimar-1999-73f2baf20572
3119841|ES|destination|A Coruña|speculator-1814-a98de9794660
2522430|ES|account|Adra, Spain|malaga-1849-d40db38e4da2
2522013|ES|departure|Algeciras|juffer-stynte-1846-84362b86ffaa
2521978|ES|destination|Alicante|william-1808-29d3cb827857
2521886|ES|destination|Almería|eden-1846-226a077ad83c
2521804|ES|departure|Altea|milan-1815-0114d6a72728
2521570|ES|account|Arrecife|la-palma-1925-55ff98c44a5f
2521456|ES|account|Ayamonte|pena-rocias-1926-46dd90e298c2
2521335|ES|account|Barbate|maurita-1927-e11074ed87ab
3128760|ES|destination|Barcelona|hendrick-and-jacob-1786-a2422511619a
3128273|ES|departure|Benicarló|vijf-sostre-1817-2d8f25dacc88
3128026|ES|destination|Bilbao|mayflower-1863-16f1c3d9dade
2520709|ES|destination|Burriana|jane-tudor-1867-487f0dfcc1e7
2520058|ES|destination|Cartagena, Spain|navarra-1937-a1de41a4973e
6362987|ES|account|Ceuta|keren-1925-ca55b06a8602
2519477|ES|account|Chipiona|bonne-1867-e1888e5f274e
2520600|ES|destination|Cádiz|sally-1812-4fdb4cca0ce1
2518878|ES|departure|Dénia|dolphin-1811-d03499d8949d
2518494|ES|account|El Ejido|verita-1924-a4b2464908ef
3106180|ES|departure|El Vendrell|el-mundo-1817-33a93e77f95d
2517816|ES|account|Estepona|matilda-1806-587952071f12
3123493|ES|destination|Ferrol|nautilus-1863-0369b1b66a7f
3121424|ES|departure|Gijón|concordia-1848-394abfb1739b
2516548|ES|destination|Huelva|sidney-1864-e26dd99fd0be
2513947|ES|account|Melilla|harlsywood-1920-1a94618511aa
2514256|ES|destination|Málaga|thistle-1786-ca1457e82bdf
6693088|ES|account|Pasaia|vicen-tita-1924-fec3caaa4faf
3111348|ES|destination|Roses, Girona|solidad-1864-b2ed4fa1b22a
3110986|ES|departure|Salou|minerva-1814-b9bf37710606
2511306|ES|departure|Sanlúcar de Barrameda|tres-hermanas-1809-f240478c15f2
3109718|ES|destination|Santander, Spain|colon-1849-1ff26502dc51
3108534|ES|account|Suances|p-g-halvorsen-1929-48a6452a2d48
2510599|ES|account|Tarifa|courier-1818-cb6997f07b61
3108288|ES|departure|Tarragona|triumph-1818-bf1b69c3b1df
2510253|ES|account|Torrevieja|regulator-1811-146c9a51c4e2
3105976|ES|destination|Vigo|diana-1815-03240ff935e0
2509588|ES|account|Villajoyosa|venus-1818-8ecff7dc7eb3
659101|FI|account|Hanko, Finland|liberal-1880-4e55736ce8a7
658225|FI|destination|Helsinki|aura-1843-1cc16b8ad763
656130|FI|departure|Jakobstad|alcyon-1861-bd5c87cb46e1
650946|FI|destination|Kotka|no-22-1809-a55e6ea80eec
643492|FI|departure|Oulu|norma-1861-99f6c573efd4
640999|FI|destination|Pori|nord-1852-1562489ba4d4
660561|FI|departure|Porvoo|sophie-1880-1abdad6efcbc
634093|FI|departure|Tornio|borgund-1872-ef04cfb9b96e
633679|FI|destination|Turku|furst-menschekoff-1843-73f6e894a8df
633221|FI|destination|Uusikaupunki|guesen-1852-8d17c840a84d
632978|FI|destination|Vaasa|thetis-1817-327dc6efcb0c
2204417|FJ|departure|Levuka|mataura-1900-e58d832e42b9
3038789|FR|destination|Abbeville|martin-1843-a76f3f288413
3038493|FR|account|Aigues-Mortes|quatre-freres-1843-30f27cfb610b
3037253|FR|departure|Arcachon|marie-therese-1907-29ba3361c562
3036938|FR|account|Arles|amistad-1845-c1628f1d3ada
3034475|FR|destination|Bayonne|zyfard-1815-76018125fcd0
3033415|FR|account|Berck|vrouw-margaretta-1816-b9793ff78970
3031582|FR|destination|Bordeaux|erin-1807-3d1d2165b95d
3030300|FR|destination|Brest, France|liefde-1818-c23bb7609fbe
3029241|FR|destination|Caen|pulmantee-1817-acd8dbb4c160
3029162|FR|destination|Calais|clara-1815-e780337c73d9
3028808|FR|destination|Cannes|kylerea-1908-aa351f3da4e6
3028745|FR|account|Capbreton|vriendschap-1844-149cbe49ef01
3025466|FR|departure|Cherbourg|bonne-annette-1815-eecee13b0c9d
3022167|FR|account|Cucq|rose-1818-1cbeed4dcea0
3021411|FR|destination|Dieppe|valiant-1849-7ec010351a89
3021356|FR|departure|Dinan|st-joseph-1852-b8b0eccf1e4f
3020686|FR|destination|Dunkirk|het-success-van-brussel-1784-b726f0228f7b
3018794|FR|departure|Fécamp|frances-western-1845-4857a6e6a88d
3014816|FR|departure|Gravelines|confiance-en-dieu-1839-8d72cef31dc3
3013922|FR|destination|Harfleur|wakefield-1852-6a0bfe2f4e9c
3013521|FR|departure|Hennebont|eugenie-1867-4b55af6c6505
3013173|FR|destination|Honfleur|sir-henry-mildmay-1818-4db34aadeebb
3012937|FR|departure|Hyères|redlichkeit-1843-99a352fdb6e2
3006787|FR|destination|La Rochelle|two-brothers-1802-530d442258c6
3006414|FR|account|La Seyne-sur-Mer|aimee-maria-1924-0187f7e79b74
3006283|FR|account|La Teste-de-Buch|dublin-1818-680853915cc9
3007609|FR|account|Lannion|iddlea-1863-7c4ecc0e2805
3003796|FR|destination|Le Havre|les-deux-soeurs-unies-1802-3ff06b656642
2999093|FR|destination|Le Tréport|miss-hunt-1880-ae19ed73d096
2999683|FR|departure|Les Sables-d'Olonne|esperence-1817-260dea5dbf73
2997577|FR|departure|Lorient|jeanne-eugenie-1880-20c74e106ef4
2995469|FR|destination|Marseille|rapid-1819-89770f726148
2993830|FR|account|Mimizan|reveil-matin-1859-db3e587621ae
2991772|FR|destination|Morlaix|adelaide-1816-d0a355a08ec6
2990969|FR|destination|Nantes|franklin-1806-de32d65e48af
2988796|FR|destination|Paimpol|josephine-1859-0b10ddfb424a
2988507|FR|departure|Paris|paul-friedrich-auguste-1845-201cb4db4cf2
2988350|FR|destination|Pauillac|david-caldwell-1946-923602e46e95
2986664|FR|account|Plouguerneau|maria-1803-e38c272a3b2b
2985934|FR|account|Port-Saint-Louis-du-Rhône|vladimir-1924-1cbb5eb575a6
2985968|FR|account|Port-la-Nouvelle|simba-1999-a8969d94a703
2984741|FR|account|Quiberon|erandio-1953-26094e3fb095
2984701|FR|account|Quimper|johanna-carolina-1816-2fdd5353593e
2982652|FR|destination|Rouen|conquerant-1803-932a60d168be
2982343|FR|account|Royan|clarissa-1819-2a97222a6234
2981280|FR|destination|Saint-Brieuc|sara-1815-bfb291d6822a
2979309|FR|destination|Saint-Jean-de-Luz|lark-1814-86fcf262a60f
2978758|FR|account|Saint-Lô|prospert-1819-db986d02bde6
2978640|FR|destination|Saint-Malo|rose-mysterieuse-1890-0e97d7770ab5
2977921|FR|destination|Saint-Nazaire|trois-s-urs-1867-66158c9fee94
2976703|FR|departure|Saint-Valery-en-Caux|perseverance-1843-af6cf1d496e7
2974733|FR|account|Sète|melpomene-1928-ad2ef8347dac
2972470|FR|destination|Tonnay-Charente|evdoxia-1937-3816e218afd7
2972328|FR|destination|Toulon|pauline-1845-7235cd354626
2971555|FR|departure|Trouville-sur-Mer|speculateur-1848-f065daa59748
2970777|FR|destination|Vannes|victoria-nancy-1880-ff6d1ad6ac04
3019441|FR|account|Étaples|fame-1812-3609af09989a
2399697|GA|account|Libreville|vendome-1927-7be5529cadb1
2657832|GB|destination|Aberdeen|peggy-1816-d54248de9fe7
2657812|GB|account|Abergele|union-1813-2f46e269cb6a
2657782|GB|destination|Aberystwyth|eliza-1807-e7ea4b038815
2657471|GB|destination|Alloa|agnes-1848-c6f15e1811e1
2657362|GB|account|Amble|ina-mactavish-1907-f0e4a717f0f5
2657293|GB|departure|Annan, Dumfries and Galloway|kitty-1819-8072ab22dad0
2657215|GB|destination|Arbroath|peggy-1816-6275da3f007d
2657125|GB|destination|Ardrossan|triumph-1859-db0545d7256d
2656708|GB|destination|Ayr|grezell-1803-df60c7d674f8
2656281|GB|destination|Barnstaple|montague-1880-2af92bab94a5
2656241|GB|destination|Barrow-in-Furness|mont-blanc-1872-92c261c6fdad
2656235|GB|departure|Barry, Vale of Glamorgan|kilbrennan-1907-aa9e03d77620
2656206|GB|departure|Barton-upon-Humber|louth-packet-1812-23337fee213a
2656067|GB|departure|Beccles|reform-1847-58e4214aff88
2655984|GB|destination|Belfast|eliza-1803-e66661beacc3
2655819|GB|destination|Berwick upon Tweed|adeline-1847-0edab0596214
2655777|GB|account|Bexhill-on-Sea|rover-1815-8047f645de0b
2655707|GB|destination|Bideford|mary-1811-9b94cbf292d2
2655613|GB|departure|Birkenhead|nelson-1852-5b8cc93cbf41
2655459|GB|account|Blackpool|true-love-1810-dcc7ecdede61
2655438|GB|account|Blackwall, London|new-castle-1810-ffe124964f75
2655315|GB|account|Blyth, Northumberland|juffrouw-martz-dermens-1806-9c4788296e4d
2655215|GB|departure|Bo'ness|isabella-and-eliza-1843-11f38406f2f7
2655198|GB|account|Bootle|hunter-1809-1c992b366dcd
2654858|GB|account|Braunton|betsey-1819-8ecb5beb474d
2654730|GB|destination|Bridgwater|friends-1819-400a2a570911
2654728|GB|destination|Bridlington|captain-jackson-1815-ed8d0b840c81
2654726|GB|departure|Bridport|hope-1818-119d5353bc8d
2654710|GB|destination|Brighton|williamson-1815-d7ef9692822c
2654675|GB|destination|Bristol|mercury-1784-b8b3ac2a5816
2654668|GB|destination|Briton Ferry|sydney-1861-3b276c735d01
2654663|GB|account|Brixham|matilda-1812-686a2ea21bb6
2654635|GB|departure|Broadstairs|palermo-1817-b443b7e6156a
2654380|GB|departure|Bude|flora-1844-6c68734f132e
2654269|GB|account|Burnham-on-Sea|exeter-1859-dbf1a7698608
2654255|GB|departure|Burntisland|daphne-1880-66b53c8b6967
2654229|GB|departure|Burry Port|general-burgoyne-1813-9703c5286d2b
2654092|GB|destination|Caernarfon|hope-1812-ddc179a56b1c
2654044|GB|account|Caister-on-Sea|wasao-wall-1803-ba780eba6cc2
2653822|GB|destination|Cardiff|orient-1852-59e94af503a6
2653818|GB|destination|Cardigan, Ceredigion|rabbit-1845-421d2ba76a03
2653755|GB|destination|Carmarthen|fly-1806-41addf02d368
2653704|GB|account|Carnoustie|leith-1872-e03e344bf1d0
2653680|GB|departure|Carrickfergus|foam-1880-094e365a2e2c
8741036|GB|departure|Charlton, London|john-1852-bc3eecbdc54f
2653256|GB|destination|Chepstow|james-and-ruth-1803-c7904ae7e321
2653228|GB|departure|Chester, Cheshire|edwin-1843-af43c24105cc
2653192|GB|destination|Chichester|fanny-1809-e9d83bb0c45d
2652974|GB|account|Clacton-on-Sea|catharine-1844-a1f9b55e759b
2652885|GB|account|Cleethorpes|mohawk-1861-6df0446abe1b
2652861|GB|account|Clevedon|tredegar-1863-ef33869713ab
2652681|GB|destination|Cockenzie|anne-1843-a3f4767122a8
2652618|GB|destination|Colchester|commercial-packet-1852-b21c7df0fc09
2652586|GB|departure|Coleraine|venns-1818-83277679831e
2652513|GB|account|Colwyn Bay|ocean-queen-1890-4ca9122da6c3
2652204|GB|destination|Cowes|nossa-senhora-do-capo-verde-1807-cb59cada8dcd
2651930|GB|account|Cromer|jason-1807-2d0b892c5ea8
2651498|GB|account|Dartmouth, Devon|english-trader-1937-7822c603be08
2651133|GB|destination|Donaghadee|james-stonard-1890-974f71e96375
2651048|GB|destination|Dover|exeter-1811-6c8c45b3e664
2651023|GB|destination|Downpatrick|harry-smith-1867-6b4316c42206
2650802|GB|departure|Dumbarton|betsey-1811-597cf1cc3259
2650798|GB|destination|Dumfries|jenny-1817-732e111078e0
2650776|GB|departure|Dunbar|robert-1806-b69dad0b6620
2650752|GB|destination|Dundee|admiral-nelson-1816-350beff84f09
2650681|GB|account|Dunoon|lapwing-1925-0672d038906c
2650497|GB|departure|Eastbourne|planter-1843-1d3397c0d8f9
2650225|GB|destination|Edinburgh|iberia-1859-eddec2d1c9d7
2650004|GB|departure|Emsworth|prosperous-1810-b95354c2aca2
2649937|GB|destination|Erith|derwent-1864-349279f439d7
2649808|GB|destination|Exeter|commerce-1810-20375d4d3819
2649800|GB|departure|Exmouth|richard-jane-1818-e90cae3063dc
2649715|GB|departure|Falmouth, Cornwall|samuel-1846-bbceb2039d23
2649692|GB|departure|Fareham|stephen-and-elizabeth-1859-8e1542fae832
2649622|GB|destination|Faversham|messina-1814-27364b40beaf
2649463|GB|account|Filey|magnet-1811-8ada28112d7d
2649312|GB|destination|Fleetwood|village-maid-1861-b8f5f65a7301
2649258|GB|destination|Folkestone|john-alexander-1848-e8017242d585
2649198|GB|account|Formby|union-1814-af6270369aff
2649089|GB|departure|Fraserburgh|fortune-1819-58ae845d4731
2648626|GB|destination|Girvan|gipsy-1848-758a28e23b74
2648579|GB|destination|Glasgow|minerva-1810-c517f200c64f
2648404|GB|destination|Gloucester|cadmus-1846-161071501487
2648319|GB|destination|Goole|friends-1880-24169eb1e620
2648272|GB|account|Gosport|hopkins-1781-e48c6f3cd343
2648259|GB|account|Gourock|mary-campbell-1849-7abeab4ef506
2648215|GB|destination|Grangemouth|mary-1807-42fccadea0e6
2647984|GB|destination|Great Yarmouth|friendship-1839-233387ba5495
2647957|GB|departure|Greenisland|john-esdaile-1845-691e0bf2b138
2647948|GB|destination|Greenock|george-1803-3af0f2bfd1e9
2647937|GB|departure|Greenwich|orion-1890-af89eda0a856
2647878|GB|destination|Grimsby|meggie-1872-fe2da40f7fe8
2647400|GB|destination|Hartlepool|eentracht-1864-6dae78b713d4
2647383|GB|destination|Harwich|john-watts-1863-c20240b21063
2647356|GB|destination|Hastings|adventure-1804-994700aa27d9
2647311|GB|destination|Haverfordwest|active-1817-0638db54de21
2647258|GB|destination|Hayle|trial-1861-152f4653c34e
2647191|GB|departure|Hedon|hansworth-1839-51fee9da23c4
2647143|GB|account|Helston|mars-1809-2105bbfc5c47
2647123|GB|account|Hemsby|celia-1843-9e6991d53106
2647057|GB|account|Herne Bay|pitt-1810-ad9782fddb94
2647001|GB|account|Heysham|ann-1802-91b3e327f422
2646686|GB|departure|Holyhead|eliza-1810-ac4548e5aaa1
2646583|GB|account|Hornsea|thomas-and-sally-1812-b94e4c38ac72
2646504|GB|account|Hove|prince-regent-1843-b07ad37057f7
2646472|GB|account|Hoylake|maria-1808-fd94e21e8574
2646435|GB|account|Humberston|cuiraisser-1880-445a050a9322
2646403|GB|departure|Hunstanton|lapwing-1861-37a06b7abba0
2646276|GB|destination|Ilfracombe|john-sally-1813-bcfb3b1c1641
2646256|GB|account|Immingham|friesland-1924-5e9a6895c82b
2646104|GB|departure|Inverkeithing|industry-1872-5488326cb58e
2646088|GB|destination|Inverness|blossom-1872-9505eec4293b
2646057|GB|destination|Ipswich|william-1815-9d2e8c442f58
2646032|GB|account|Irvine, North Ayrshire|orlock-head-1928-bfa22f3f5a3d
2645456|GB|destination|King's Lynn|adventure-1818-e76fbf30bb89
2645425|GB|destination|Kingston upon Hull|anne-aurora-1814-808cc36720e5
2645298|GB|destination|Kirkcaldy|jenny-1852-460cef6c7019
2645198|GB|destination|Kirkwall|sentolo-1817-456d1cba5b86
2641319|GB|account|Lancing, West Sussex|pere-de-famille-1818-bac3b4ded51f
2644860|GB|account|Largs|industrious-helen-1839-e6c66ad48a03
2644849|GB|destination|Larne|union-1815-b802a3799ccf
2644605|GB|destination|Lerwick|doris-1813-01871dd4a117
2644577|GB|destination|Leven, Fife|industry-1848-84cf414f4d38
2644319|GB|destination|Littlehampton|minerva-1852-a8aa60cfdf79
2644210|GB|destination|Liverpool|three-brothers-1809-73d45cf62da1
2644120|GB|account|Llandudno|lady-maxwell-1864-1320dce40db3
2644100|GB|destination|Llanelli|petersburgh-1836-a8eadc238ca7
2643743|GB|destination|London|countess-of-sutherland-1802-382dc1d4ecdd
3345093|GB|destination|Looe|success-1807-2ee5e51b5624
2643587|GB|departure|Lossiemouth|pioneer-1859-68f1941406c0
2643490|GB|destination|Lowestoft|tyne-1844-c457b016fe23
2643318|GB|destination|Lydney|argo-1890-b81322a89468
2643312|GB|destination|Lymington|elizabeth-lass-1859-0584cfcf8ccd
2643269|GB|account|Mablethorpe|friends-1813-2af69e893f5b
2643044|GB|departure|Margate|union-1852-7be3c7877119
2642974|GB|departure|Marske-by-the-Sea|eleanor-1819-2411475d9289
2642927|GB|destination|Maryport|lowther-1811-6fce9c14e55f
2642694|GB|departure|Methil|ocean-bride-1872-f20140738f21
2642607|GB|destination|Middlesbrough|friends-1839-d79099d0fd7d
2642534|GB|destination|Milford Haven|shannon-1819-311c2badc14d
2642450|GB|departure|Minehead|providence-1814-37ce1d6dec06
2642214|GB|destination|Morecambe|hope-1864-d56d1fc4520b
2641910|GB|account|Nairn|star-1864-7e2ef45e4ea6
2641843|GB|destination|Neath|unity-1804-911ee81ed1f6
2641649|GB|account|New Ferry|francis-1867-c9a2d4476cb1
2641582|GB|account|New Romney|speedwell-1812-b9e97773caed
2641718|GB|account|Newbiggin-by-the-Sea|cumberland-1812-4fad4aa18199
2641673|GB|destination|Newcastle upon Tyne|louisa-1811-0133148fb6bd
2641637|GB|destination|Newhaven|gothic-1937-80cc4621846a
2641589|GB|account|Newquay|anais-1859-e9abe8599d94
2641581|GB|destination|Newry|james-1784-0117043b801a
2641519|GB|account|Newtownards|wilkinson-1848-f393272ad791
2641419|GB|account|North Berwick|eliza-1811-0bb61cf99875
2641267|GB|destination|North Shields|peace-1818-0e6208298da3
2641181|GB|destination|Norwich|g-g-1861-6f16f74e4a7e
2641108|GB|account|Oban|janet-and-ann-1807-02dc43862759
2640681|GB|destination|Paignton|maria-luigia-1890-58294efe7df2
2640496|GB|destination|Penarth|skjalmhvide-1872-cea1b730f1e3
2640413|GB|departure|Penryn, Cornwall|jane-1817-a563ea8ea7f1
2640377|GB|destination|Penzance|mary-1808-1e3ade698e74
2640358|GB|destination|Perth, Scotland|janet-catharine-1809-401b83a731f2
2640351|GB|destination|Peterhead|ceres-1807-c15fc24edb1d
2640194|GB|destination|Plymouth|margaret-reed-1859-b78781a30f19
2640101|GB|destination|Poole|ann-1806-7573ae80ccb5
2640060|GB|departure|Port Glasgow|ruby-1808-dc686df8e747
2640054|GB|account|Porthcawl|olive-branch-1845-2c9f641fad23
2640037|GB|account|Portishead, Somerset|rockingham-1859-02b11f64dba1
2640030|GB|account|Portlethen|catharina-1811-d9ac70fed13e
2640004|GB|destination|Portrush|elizabeth-1815-f3f904a3d791
2639996|GB|destination|Portsmouth|isabella-1819-8eb55bf533d9
2639991|GB|account|Portstewart|john-cleland-1844-54206ab61553
2639926|GB|account|Prestatyn|beatrice-1839-be52b0790193
2639912|GB|destination|Preston, Lancashire|rein-1937-aeafd14d874e
2639660|GB|destination|Ramsgate|newcastle-1811-7aafe7aa9160
2639563|GB|account|Redcar|providence-1804-548fb5fe5721
2639495|GB|departure|Renfrew|john-milne-1890-5b2c8619615b
2639409|GB|account|Rhyl|sir-peregrine-1843-b10ee682e058
2639069|GB|account|Rottingdean|verow-tenderlena-1789-deb48a98b66e
2638960|GB|destination|Runcorn|isabella-1843-83e515a47e0b
2638899|GB|account|Ryhope|salus-1812-34818ba408ef
2638648|GB|destination|Saltcoats|lord-nelson-1812-c0c5a03189ad
2638568|GB|account|Sandown|sappho-1814-ce0051d650df
2638419|GB|destination|Scarborough, North Yorkshire|brothers-1784-9c986900dab7
2638311|GB|account|Seaford, East Sussex|arromanches-1964-24d563bf9711
2638302|GB|destination|Seaham|ormsby-hall-1852-371ed4b2625b
2638235|GB|destination|Selby|lion-1807-cedc2b089f67
2638219|GB|account|Selsey|new-draper-1803-d2d7ae7b9853
2638081|GB|destination|Sheerness|robert-mary-1816-1a064fff1f77
2638019|GB|account|Sheringham|hannah-1816-afc03144f07a
2637916|GB|destination|Shoreham-by-Sea|elizabeth-1808-092ad55b6f2a
2637853|GB|destination|Sidmouth|samuel-1812-f84209b749a0
2637762|GB|account|Skegness|clio-1844-f863171e459e
2637329|GB|destination|South Shields|irton-1815-07c307b984e3
2637487|GB|destination|Southampton|duchess-of-athol-1811-b8171f5896d9
2637433|GB|departure|Southend-on-Sea|royal-albert-1880-5bce5a6f88a5
2637343|GB|account|Southport|shannon-1816-abb4f07ccfc1
2637330|GB|account|Southsea|affinity-1803-cbde2c7a4cc5
2638853|GB|account|St Austell|elizabeth-1803-04c19ad3ea64
2638778|GB|departure|St Ives, Cornwall|sarah-1845-491528a19ae1
2636938|GB|account|Stevenston|swift-1836-cc36d6626c85
2636876|GB|destination|Stockton-on-Tees|lady-charlotte-hope-1807-c797d05ed484
2636814|GB|account|Stonehaven|providence-1809-fdb396d6d1e9
2636790|GB|departure|Stornoway|fortune-1816-8072b18ec912
2636719|GB|destination|Stranraer|blue-bonnet-1817-de025519a3e8
2636531|GB|destination|Sunderland|supply-1817-a087390adb04
2636445|GB|departure|Swanage|gold-hunter-1809-10581d80aa1e
2636432|GB|destination|Swansea|thomas-and-elizabeth-1809-06de2413fb2d
2636132|GB|destination|Teignmouth|goodintent-1814-c4fba2d2656c
2635881|GB|departure|Thurso|amethyst-1819-e8ed3bc733cd
2635650|GB|destination|Torquay|philemon-1867-0214ce198c24
2635442|GB|destination|Troon|emerald-1836-c6d7b23a328b
2635412|GB|destination|Truro|janus-1802-c21bb0f9f5b2
2635269|GB|destination|Tynemouth|sarah-1843-9ba72034e8b8
2635183|GB|destination|Ulverston|thomas-and-ann-1819-53d17bffa005
2634864|GB|account|Wallsend|meduana-1920-31c8376e438f
2634826|GB|account|Walton-on-the-Naze|dodo-1843-57cecce4a44f
2634743|GB|account|Warrenpoint|duke-of-athol-1807-46ebce77fc05
2634413|GB|account|Westgate-on-Sea|maida-1808-c538888585fd
2634308|GB|destination|Weston-super-Mare|victoria-1859-5833a0a9dc59
2634202|GB|departure|Weymouth, Dorset|emma-1864-149d4c74bb21
2634096|GB|destination|Whitehaven|cumberland-1815-cbb1e2dfd42b
2634021|GB|departure|Whitstable|william-1803-c4fcb135403a
2633771|GB|destination|Wisbech|william-ellen-1817-96b605333ad1
2633744|GB|account|Withernsea|enterprize-1815-f3152a9b0aca
2633717|GB|departure|Wivenhoe|linnet-1839-1b643582c623
2633553|GB|destination|Workington|industry-1806-b7fb7698356f
2633521|GB|departure|Worthing|william-and-sarah-1818-51bc66a45329
2633352|GB|departure|York|dairy-maid-1818-ebbd7f7faa81
612366|GE|departure|Poti|wexford-1890-94c4423244ba
3382160|GF|destination|Cayenne|charlotte-1815-2b25d2fe928c
2306104|GH|departure|Accra|mary-1849-ead3dbe92c36
2294700|GH|account|Tema|zalcosea-ii-1999-afc9e913ab46
2411585|GI|destination|Gibraltar|william-and-thomas-1789-dc8221ce1532
2422465|GN|account|Conakry|sultan-1928-1410d3a64701
264371|GR|departure|Athens|courier-1867-bf1d2836bc42
260114|GR|account|Chania|calliope-1843-1345114ad3fc
255274|GR|departure|Piraeus|beby-1908-da878b0e5a07
734077|GR|destination|Thessaloniki|robina-1872-f379999c1b9b
3378644|GY|departure|Georgetown, Guyana|ann-1818-440aa2ac408b
1819729|HK|destination|Hong Kong|oldhamia-1905-4f1c8f0015e9
3604229|HN|departure|Omoa|anna-1872-34518efe3927
3190261|HR|account|Split (city)|duba-1999-62185e3ea115
3186952|HR|destination|Zadar|palatino-1925-cbbc0e8d6530
3731095|HT|account|Aquin|elambeau-1810-f8c34a5cfadf
3728474|HT|departure|Cap-Haïtien|portland-1852-2da6871a377a
3724696|HT|departure|Gonaïves|mary-1816-95937e69d90c
3723779|HT|destination|Jacmel|catharina-1808-1ba3eafd0b3b
3723593|HT|account|Jérémie|indian-queen-1810-4f523e38c8ea
3720824|HT|departure|Miragoâne|zetland-1880-d9b96e052cca
3718426|HT|destination|Port-au-Prince|cicero-1815-38d7b507bb9d
1215412|ID|account|Belawan|altai-maru-1925-d54ff118e72b
1645133|ID|destination|Dumai|dumai-line-3-2016-84e698a5393c
1643776|ID|departure|Gresik|nusantara-dolphin-1-2016-28790dbd2db0
1642911|ID|departure|Jakarta|km-linasbelawan-2016-69394c70e52b
2966883|IE|departure|Arklow|james-and-william-1810-6d1a873fc2ee
2966794|IE|destination|Balbriggan|emily-1839-9e3a35509acc
2966022|IE|account|Bray, County Wicklow|invincible-1810-66da17dcc0fe
2654332|IE|account|Buncrana|william-iv-1839-16c6df0ebb30
2965260|IE|departure|Cobh|industry-1807-f84118edfa35
2965140|IE|destination|Cork (city)|jane-1812-30ca92e94d12
2964892|IE|account|Dalkey|mary-elizabeth-1880-9463cc4fbac4
2964661|IE|destination|Drogheda|nancy-1786-5959ce444d4c
2964574|IE|destination|Dublin|albion-1816-25341fcb03a0
2964540|IE|destination|Dundalk|popplewell-1852-a833f6bc8c65
2964528|IE|destination|Dungarvan|industry-1817-f47dbd3d7b7c
2964506|IE|account|Dún Laoghaire|hope-1803-a5d5192f1240
2964180|IE|destination|Galway|john-1808-10875420475b
2963722|IE|account|Howth|catherine-1804-0cedea13e1ff
2963155|IE|destination|Kinsale|betsey-1803-959f1ca232c5
2963007|IE|account|Laytown|swift-1846-3a6632045f79
2962961|IE|destination|Letterkenny|bee-1818-6ae6754c6608
2962943|IE|destination|Limerick|heroine-1808-8404b8d89bbb
2962725|IE|account|Malahide|two-friends-1812-c2afe3b2adc8
2962252|IE|departure|New Ross|madeleine-esther-1880-39ce0ea40939
2962066|IE|destination|Passage West|count-platoff-1814-95603a70a9d1
2961423|IE|destination|Sligo|george-1816-afce38f95c09
2961123|IE|destination|Tralee|grezzie-1804-5ac2abd3ee5c
2960992|IE|destination|Waterford|eliza-1809-bbb038a3d835
2960964|IE|destination|Wexford|perseverance-1836-c9eb9f3aeb7d
2960936|IE|departure|Wicklow|wexford-packet-1847-9ee6e2335228
2960869|IE|destination|Youghal|prince-albert-1843-1d2fc59d990b
293253|IL|account|Jaffa|abeona-1861-a5471f8dcd02
3042255|IM|account|Castletown, Isle of Man|nimrod-1861-b60d037302cb
3042237|IM|destination|Douglas, Isle of Man|marquis-of-douglad-1845-7b9854807f13
3042217|IM|account|Laxey|ocean-queen-1859-b5ef8016fbef
1268124|IN|account|Kandla|hualien-express-1998-a8ed07a5b623
1263494|IN|departure|Mormugao|union-pacific-1964-d6d9fd5b39ea
1275339|IN|account|Mumbai|mariner-ii-1996-edcd022566bc
1262497|IN|account|Mundra|datec-1998-8f607a148868
121959|IR|destination|Nowshahr|magtymguly-2016-88b0355559a6
3413829|IS|account|Reykjavík|henriette-1906-3375f9773be8
2525764|IT|destination|Agrigento|ancient-promise-1880-d6413423945f
3183089|IT|departure|Ancona|lady-keith-1839-2a63d0cb72ce
3182351|IT|departure|Bari|harriet-1867-068f3beebfc6
3182340|IT|destination|Barletta|madonna-del-carmine-1845-a5753bbc0803
3181528|IT|destination|Brindisi|kate-thomas-1895-b985f87372ac
2525473|IT|departure|Cagliari|redligheten-1818-8fd05bffe8f0
2525095|IT|account|Castellammare del Golfo|daniel-draper-1880-6706579c628b
2525068|IT|destination|Catania|umbertas-1937-a824b64ab753
3178587|IT|destination|Civitavecchia|san-pandalermo-1861-d98507fd95d1
3176219|IT|destination|Genoa|moscow-1845-a3baf1a3c839
3175081|IT|departure|La Spezia|evangelisha-1848-9395af50c633
2524393|IT|departure|Licata|carl-peter-1848-08706b82f11d
3174659|IT|destination|Livorno|nicola-1848-675e591b0bfe
2524170|IT|destination|Messina|emily-1848-9cbe43260820
3172394|IT|destination|Naples|thistle-1817-0e12c4268b34
2523938|IT|account|Pachino|rival-1852-3c8f2fe333aa
2523920|IT|destination|Palermo|salvadore-1815-5237820e486a
3170116|IT|account|Portici|patria-1872-d5e99f76f270
3165185|IT|destination|Trieste|venus-1817-47bb31c81be0
3164603|IT|destination|Venice|nile-1803-6e04d019565e
2522730|IT|account|Villa San Giovanni|inga-1920-b55a8c383acc
3489854|JM|destination|Kingston, Jamaica|black-eyed-susan-1843-777b03a59b6f
3489460|JM|destination|Montego Bay|alva-1839-488369177fd8
3489440|JM|account|Morant Bay|hercules-1812-59069370729e
3489005|JM|destination|Port Antonio|esperanza-1816-76de57e0047a
3488985|JM|account|Port Maria|mary-1809-5a1b6aaa64ca
3488613|JM|destination|Savanna-la-Mar|anthony-1815-bcc1984dcb36
2112996|JP|account|Choshi|wakamiya-maru-1927-b874808b4168
2130188|JP|account|Hakodate|masaki-maru-1925-7333abcb4570
2112444|JP|account|Kamaishi|yomei-maru-1929-b19a421ce3b5
2129163|JP|account|Mombetsu|kenkon-maru-no-5-1927-73af178ca2a6
1855431|JP|account|Niigata (city)|raicho-maru-1999-f87988e6f158
1853909|JP|destination|Osaka|choho-maru-1937-a4835ad660d9
1852899|JP|departure|Sasebo|elemir-1964-e04033ddd63f
1852225|JP|account|Shimonoseki|suki-maru-1924-494a978811bd
2111049|JP|account|Shiogama|tencho-maru-1937-ed713c4c408f
1848354|JP|destination|Yokohama|nickajack-trail-1946-95d104246410
186301|KE|account|Mombasa|calicut-1928-4e6da8d00fd4
1838524|KR|account|Busan|ocean-tango-2016-dca5f4b63b96
1841066|KR|account|Mokpo|kinonne-maru-1927-10e4d96710f1
276781|LB|destination|Beirut|elliniki-dimokratia-1937-aa9ba3a97b84
1248991|LK|destination|Colombo|kunchau-mallah-1843-db61b7f9295b
1246294|LK|destination|Galle|alphee-1864-9b9eff617b91
1226260|LK|destination|Trincomalee|eliza-1817-247afa0a5b34
457954|LV|departure|Liepāja|cecelia-margaretha-1804-68b3bfc14bff
456172|LV|destination|Riga|emanuel-1816-2cad23587ffc
454310|LV|departure|Ventspils|union-1863-8d996d74b971
2210247|LY|departure|Tripoli, Libya|quartus-1872-796436b359c1
2553604|MA|departure|Casablanca|lutha-1872-f2252be0198c
2543549|MA|destination|Larache|mary-orr-1872-be0b8fc585e4
2538475|MA|account|Rabat|georgina-1928-36dee64a9bec
2562250|MT|account|Żurrieq|sollecito-bocchese-1848-cce3954a0cc3
934154|MU|account|Port Louis|fancy-1811-b229678df60a
3531732|MX|departure|Campeche (city)|marys-1817-5fb2d79a22df
3530517|MX|account|Coatzacoalcos|brilliant-1859-1bc13ce61013
3996322|MX|account|Mazatlán|oaxaca-1924-01b6e1a90ea0
3516355|MX|destination|Tampico|northern-eagle-1908-04e770d02f7c
3514783|MX|destination|Veracruz (city)|hirondelle-1843-3758f43b4173
1733697|MY|account|Semporna|zuhairi-2016-b610e6d90d7e
2346229|NG|account|Calabar|west-irmo-1927-b193518de5bd
2332459|NG|departure|Lagos|mathilde-1880-36711ed9c43e
2747364|NL|account|'s-Gravenzande|twee-gebroeders-1814-0ecaeba46fa5
2759794|NL|destination|Amsterdam|beneidung-1802-b9f63b2fea6e
2758998|NL|account|Beverwijk|sampson-1816-b17641164c30
2757347|NL|destination|Delfshaven|jong-hermanus-1818-9d4411cec7d0
2757340|NL|destination|Delfzijl|elsie-1890-32a9aff5d884
2757220|NL|account|Den Helder|sir-john-moore-1815-8aed0af966f3
2756669|NL|destination|Dordrecht|lily-1818-159c37407aa2
2756232|NL|departure|Elburg|gretha-1863-af0eac4c51ef
2755251|NL|departure|Groningen (city)|vrouw-jetze-1814-358e8580717d
2754454|NL|departure|Hellevoetsluis|reizende-wandringsman-1803-ca54d524834f
2753376|NL|account|IJmuiden|shonga-1928-66a15c68e1ef
2753010|NL|account|Katwijk aan Zee|grace-1839-25a53b3c23f6
2751285|NL|departure|Maassluis|mercurius-1817-212074b161ae
2751073|NL|account|Medemblik|rigersdaal-1816-fa1703977c9c
2747891|NL|destination|Rotterdam|speculator-1817-e63ce6ec6c9f
2747599|NL|account|Scheveningen|general-barker-1781-5004b8e45f3f
2747596|NL|destination|Schiedam|two-vrienden-1819-615c11cf95c8
2746420|NL|account|Terneuzen|thomas-hayden-1867-551d1877c8e7
2745392|NL|destination|Vlissingen|carolus-1843-f1024657b629
2744042|NL|account|Zandvoort|vriendschap-1814-a39a4172e21e
2743913|NL|destination|Zierikzee|margaret-west-1880-7f060d9489b3
3162955|NO|destination|Arendal (town)|elizabeth-1872-f512e6be80b2
3161732|NO|destination|Bergen (city)|lind-y-1946-4d4e57f7ef61
3160881|NO|destination|Bodø (town)|hirma-1946-f974480c92ae
3159016|NO|destination|Drammen (town)|formica-1819-79bb08b47d0d
3158960|NO|departure|Drøbak|ilo-1890-f477b75c1394
3158792|NO|departure|Egersund|iris-1880-b9e4fd7a42cd
3157090|NO|departure|Flekkefjord (town)|diligentia-1845-6a5a7fe43bfb
3156980|NO|account|Florø|consul-olsson-1929-81b2fa277a40
3156529|NO|departure|Fredrikstad (town)|union-1861-6063ef5abca5
3155041|NO|destination|Grimstad (town)|hebe-1861-efb0d6af4918
779683|NO|account|Hammerfest|john-and-thomas-1846-426c58f5579b
3153623|NO|destination|Haugesund (town)|valle-1946-36622f6bfe80
3149412|NO|departure|Kragerø (town)|triton-1815-edf4f43550d8
3149318|NO|departure|Kristiansand (town)|good-news-1806-cfe0a3041d06
3148129|NO|departure|Larvik|hansens-haab-1815-a5f94c7c9eff
3145023|NO|destination|Namsos (town)|laksnes-1946-6772e00c845d
3144987|NO|departure|Narvik|nordsee-1908-a8464a1b26b9
3143244|NO|destination|Oslo|bakk-y-1946-640fa0633232
3140084|NO|destination|Sarpsborg (town)|her-y-1946-c86f1417edc6
3139075|NO|destination|Skien (town)|anna-margaretha-1839-37ff1d192fad
3137115|NO|destination|Stavanger (city)|magneten-1852-75826ef47af2
3133895|NO|destination|Tromsø (city)|rio-grande-1880-3bda4596fb42
3133880|NO|destination|Trondheim (city)|neptune-1819-b164518a7b60
3163392|NO|destination|Ålesund (town)|helen-may-1946-ad007470a07c
2193733|NZ|departure|Auckland|lochnagar-1880-f368627c9cc7
2179537|NZ|departure|Wellington|leonora-1872-62229e34ca19
2179670|NZ|account|Whanganui|cyrenia-1925-be9b9aa9aacd
3946083|PE|destination|Callao|zitella-1867-ec63ad48cdb9
3938415|PE|account|Ilo, Peru|huallaga-1927-52d606719e45
2092740|PG|destination|Lae|fijian-1937-85a40a737499
2087894|PG|destination|Rabaul|haiping-1937-0f772fce1e94
1724088|PH|destination|Bongao|lady-mary-joy-1-2016-1011aa2a91ab
1701668|PH|destination|Manila|hjalmar-1863-d4136c087938
3099434|PL|departure|Gdańsk|bogota-1964-88a68621601f
3099424|PL|destination|Gdynia|blue-island-victory-1946-4755c84ddada
4562635|PR|account|Arecibo, Puerto Rico|julia-1907-88f18b4c6412
4566880|PR|departure|Ponce, Puerto Rico|colombia-1818-7e1d41164e52
2272144|PT|account|Alcochete|mary-ann-1818-8ba6a153e119
2739848|PT|account|Esposende|scotia-1844-0b79b2492531
2268339|PT|account|Faro, Portugal|hector-1927-a7b319f1a2ec
2739590|PT|destination|Figueira da Foz|pelham-1813-119d3dbd1afb
2267057|PT|destination|Lisbon|betsey-1810-a8271ad2d33d
6941014|PT|account|Ponta Delgada|ansa-9-1996-bfa1c5b361d8
2735943|PT|destination|Porto|aurora-1812-c4ce40e5b987
2262963|PT|destination|Setúbal|terneuzen-1937-ce1aded137d5
2262917|PT|account|Sines|maria-therese-1852-a773952906a2
2262744|PT|account|Tavira|iceni-1849-aadadfc6c0e7
2732773|PT|departure|Viana do Castelo|mary-1817-756cb5825669
2732649|PT|account|Vila do Conde|wakefield-1806-b77a8656addd
683902|RO|departure|Brăila|gulnare-1852-08f6a02070bb
680963|RO|account|Constanţa|durostor-1927-772bb90189b7
677697|RO|destination|Galaţi|giovanni-1872-1b98c85547f4
673921|RO|departure|Mangalia|azoff-1872-81bfe54d5bed
2127202|RU|departure|Anadyr (town)|martha-wilkes-1910-156e81537dfe
540771|RU|destination|Kronstadt|falcon-1859-b108f5978702
524305|RU|destination|Murmansk|william-h-webb-1946-4799101b9767
2019528|RU|account|Nakhodka|alga-1998-5cdee38d2509
518255|RU|account|Novorossiysk|tottenham-1927-13bd508e95db
498817|RU|destination|Saint Petersburg|williamson-1804-dc9d11823b63
484907|RU|departure|Taganrog|neatine-1859-833a3371f223
2013348|RU|destination|Vladivostok|osaka-1904-8e423b032941
470546|RU|destination|Vyborg|hilda-1843-452429d3b49a
105343|SA|destination|Jeddah|mula-1880-07738cca4a75
377039|SD|departure|Port Sudan|artemesion-1964-73441e766a21
2711537|SE|destination|Gothenburg|sumatra-1863-6d77f1be956f
2712414|SE|departure|Gävle|rodligheden-1816-f8fa6be7bd08
2708365|SE|departure|Halmstad|tetje-1863-2eb32c0d11eb
2706767|SE|departure|Helsingborg|ellerslie-1867-ee45aca25193
2704613|SE|departure|Hudiksvall|sergey-1872-97891db9171d
2707684|SE|departure|Härnösand|vesta-1861-d1264b2b4d42
2706003|SE|account|Höganäs|diomedes-1845-482df887197b
605393|SE|departure|Kalix|new-york-1872-c0859ec8abbf
2702261|SE|departure|Kalmar|goodwill-1813-e278ac4d1bb9
2701727|SE|departure|Karlshamn|elizabeth-1812-e3aa962f4398
2701713|SE|departure|Karlskrona|annette-dorothea-1843-83fcc3a081c8
2699394|SE|departure|Kramfors|baltasara-1872-edeab3d71101
2699310|SE|departure|Kristianstad|caroline-1852-6b0b76a5f782
2697720|SE|destination|Landskrona|elise-1816-810fbf8f51a3
604490|SE|departure|Luleå|sangstad-1909-f959b8abcac4
2693301|SE|departure|Lysekil|caroline-1864-794e3cf4fcca
2692969|SE|destination|Malmö|josephine-1844-ee8e14bb39b3
2688368|SE|destination|Norrköping|venus-1807-bd1e26f9f271
2687700|SE|destination|Nyköping|anna-otilie-1880-721d0c050c9a
2686162|SE|destination|Oskarshamn|abeille-1907-d04ae0bc6dea
2679107|SE|account|Simrishamn|wagrien-1925-4d75516d7f45
602913|SE|departure|Skellefteå|svante-1880-5fad07761e3b
2677019|SE|departure|Skutskär|archipelago-1872-0450b2d1af3d
2673730|SE|destination|Stockholm|maria-1781-677951ea3022
2671224|SE|destination|Strömstad|leo-1814-b26ed78617b6
2670781|SE|destination|Sundsvall|sofia-1880-6150f2c65c2d
2676224|SE|departure|Söderhamn|sovereign-1872-ba19364b3be1
2667402|SE|destination|Trelleborg|maja-1880-5824263578da
2666670|SE|destination|Uddevalla|christina-elizabeth-1817-a3e2447bf421
602150|SE|departure|Umeå|emmanuel-1852-dc05ed34e32d
2664996|SE|account|Varberg|providentia-1810-ecf2103087a5
2662689|SE|account|Visby|concordia-1809-6ef0b749de74
2664454|SE|departure|Västerås|barbara-erika-1849-08072b8b5b93
2662149|SE|departure|Ystad|thorn-1852-8bfaf9d9c07f
2727363|SE|departure|Åhus|gesine-1847-20e88a70ba1f
2686469|SE|departure|Örnsköldsvik|glenmore-1880-52c7493f7c97
1880252|SG|destination|Singapore|jacama-1859-bfbe1bad40a0
2253354|SN|departure|Dakar|mustafa-kan-2016-e1e2711258fd
2251791|SN|account|Foundiougne|aster-1927-5eff3afc1e26
1151254|TH|account|Phuket|seatrain-princess-1996-970f3ca84f02
2467454|TN|departure|Sfax|berwick-1880-253c4273b453
2464470|TN|destination|Tunis|ste-marcelle-1942-d6b2f310349a
324106|TR|destination|Aliağa|nova-cura-2016-f539cd04f824
745044|TR|departure|Istanbul|spyros-1937-d1496b0634fe
740483|TR|account|Rize|alican-deval-1999-e0e056e23c23
740264|TR|account|Samsun|tokay-akar-2016-47f5cde78c48
749780|TR|account|Çanakkale|michalios-1937-946e46743795
318755|TR|departure|Çeşme|sarah-1849-a631991f4513
311046|TR|destination|İzmir|ordu-1937-6cf1f1990e0c
739636|TR|account|Şile|thetis-1937-710305b7fe19
3573890|TT|account|Port of Spain|baltic-rescuer-1996-ff6d2d33a389
1673820|TW|departure|Kaohsiung|wan-hai-307-2016-a0c5df072cde
1678228|TW|destination|Keelung|hop-sang-1937-8776f0fce581
149606|TZ|account|Tanga, Tanzania|stanley-hall-1927-ee2960d322af
712451|UA|departure|Berdyansk|roberto-peel-1863-f5ac2d81b681
705883|UA|account|Kiliya|wallachia-1859-4e8a8d862ecf
698740|UA|destination|Odesa|adolphe-1843-920b910d9c2a
4347778|US|destination|Baltimore|annie-c-grace-1910-5d75019c761d
4930956|US|destination|Boston|hannah-mary-1802-3c92f57542ec
5282804|US|account|Bridgeport, Connecticut|racer-1907-ef93dfb185db
4184845|US|destination|Brunswick, Georgia|pepe-ramirez-1905-9cf566a62433
4574324|US|destination|Charleston, South Carolina|delaware-1898-c39953c83e6f
5150529|US|destination|Cleveland|john-b-cowle-1909-9b2d1c211b74
5720495|US|account|Coos Bay|colombia-1924-6ec48208e97d
4936159|US|destination|Fall River, Massachusetts|olinda-1895-eec93d67f5bd
5118626|US|account|Glen Cove, New York|c-h-malleson-1907-3763774adf95
5358705|US|account|Huntington Beach, California|victoria-1907-b0a4a05e3010
5554072|US|destination|Juneau, Alaska|george-jr-1925-b73ade9a80e2
5258393|US|account|Kenosha, Wisconsin|h-a-root-1907-86e931f89d36
5554428|US|destination|Ketchikan, Alaska|ella-rohlffs-1906-40d26df64a82
4160812|US|destination|Key West|william-c-tanner-1909-8fd3c76c9e2a
5866583|US|account|Kodiak, Alaska|marathon-1925-b6cb1e5d7ee8
5100809|US|account|Manasquan, New Jersey|addie-jordan-1907-0b9208c111b5
4076598|US|destination|Mobile, Alabama|hazard-1819-1fe8ac893a58
4480153|US|departure|Morehead City|tzenny-chandris-1937-38dd2328d257
4944903|US|account|Nantucket, Massachusetts|shepherd-king-1907-269bddf21fc0
4335045|US|destination|New Orleans|thomas-1804-568ab7fd4c00
5128581|US|destination|New York City|dora-1905-7aef3f6240e0
4776024|US|departure|Newport News, Virginia|yonkers-1898-c23ee1f53859
5101879|US|departure|North Bergen|eastatingen-1817-e18a42f46e89
4364312|US|account|Ocean City, Maryland|tena-a-cotton-1907-ee1b7c2fcc32
4168228|US|account|Pensacola, Florida|mont-royal-1811-e39af83c9558
4560349|US|destination|Philadelphia|herald-1810-ade126814bdd
4975802|US|destination|Portland, Maine|snug-harbor-1920-fb5994c4e1b1
5746545|US|destination|Portland, Oregon|queen-cristina-1907-f993320108fb
5391959|US|destination|San Francisco|johann-george-1849-2eeeea491baf
5392952|US|account|Santa Barbara, California|point-firmin-1907-b96f62e6c528
4221552|US|destination|Savannah, Georgia|lord-londonderry-1909-0cda468ae758
5809844|US|destination|Seattle|nellie-coleman-1905-a09da6e82f81
4843564|US|account|Stamford, Connecticut|col-l-f-peck-1907-b0434c70026b
5274867|US|account|Sturgeon Bay|s-b-paige-1907-f360660893df
5275191|US|account|Superior, Wisconsin|oden-1907-47defaf9e70f
5812944|US|destination|Tacoma, Washington|alton-1898-d1895706d2b4
5405878|US|departure|Ventura, California|frank-h-buck-1937-3d16833c0832
3441575|UY|destination|Montevideo|solicito-1845-f2abfea937fb
3644768|VE|destination|Cumaná|rachel-1813-f60c07893599
3637721|VE|destination|La Guaira|rosanna-1807-3ff2ea307aab
3633009|VE|departure|Maracaibo|marnic-1964-8e85813764a9
3629706|VE|account|Puerto Cabello|samaret-jama-1999-8f880a8dce0d
3629672|VE|account|Puerto la Cruz|carmen-ernestina-2016-7317c8b98272
1581298|VN|destination|Haiphong|kaitangata-1937-6d0af54f1af9
415189|YE|destination|Aden|borderer-1845-326dcb428c80
78754|YE|account|Mukalla|golden-virgo-1999-a4a5e0e0040a
3369157|ZA|destination|Cape Town|kingston-1852-bc1ad3eb3b90
1007311|ZA|destination|Durban|antaios-2016-27da8157bd69
1006984|ZA|destination|East London, Eastern Cape|antoine-1864-946294b8e7f5
973709|ZA|account|Mossel Bay|galatea-1846-de2c8d2b8386
`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const rows = buildMentions(process.argv[2])
  const file = 'worker/coastal-mentions.json'
  const body = '{\n' + Object.entries(rows).map(([id, row]) => '  "' + id + '": ' + JSON.stringify(row)).join(',\n') + '\n}\n'
  if (process.argv.includes('--write')) writeFileSync(file, body)
  else assert.equal(readFileSync(file, 'utf8'), body, 'Rebuild reviewed mentions with --write')
  console.log(Object.keys(rows).length, 'ports with distinct catalog leads')
}
