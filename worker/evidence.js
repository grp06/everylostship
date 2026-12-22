import volumes from '../research/trial-volumes.json' with { type: 'json' }
import { fields } from '../public/cases.js'
import { safeAnswer, answerMatches } from './questions.js'

// Only retrieve fixed public archive routes. Never open arbitrary submission URLs.
const protocols = [
  [
    'www.canada.ca',
    /^\/en\/navy\/services\/history\/ships-histories\/[a-z0-9-]{3,90}\.html$/,
    'Royal Canadian Navy',
  ],
  [
    'www.royalnavy.mod.uk',
    /^\/(?:news-and-latest-activity\/)?news\/\d{4}\/[a-z]{3,9}\/\d{1,2}\/[a-z0-9-]{3,120}\/?$/,
    'Royal Navy',
  ],
  [
    'www.oireachtas.ie',
    /^\/en\/debates\/debate\/dail\/\d{4}-\d\d-\d\d\/\d{1,4}\/?$/,
    'Houses of the Oireachtas',
  ],
  ['www.courtlistener.com', /^\/opinion\/\d{3,10}\/[a-z0-9-]{3,170}\/?$/, 'CourtListener'],
  [
    'hansard.parliament.uk',
    /^\/(?:Commons|Lords)\/\d{4}-\d\d-\d\d\/debates\/[0-9a-f-]{36}\/\w{2,120}\/?$/i,
    'UK Parliament',
  ],
  [
    'www.havochvatten.se',
    /^\/en\/facts-and-leisure\/environmental-impact\/shipwrecks\/swams-work-with-shipwrecks\/[a-z0-9-]{3,100}\.html$/,
    'Swedish Agency for Marine and Water Management',
  ],
  ['midsis.rempec.org', /^\/en\/incidents\/[a-z0-9-]{3,100}\/?$/, 'REMPEC'],
  ['www.rmg.co.uk', /^\/collections\/objects\/rmgc-object-\d{1,10}\/?$/, 'Royal Museums Greenwich'],
  ['www.iwm.org.uk', /^\/history\/[a-z0-9-]{3,130}\/?$/, 'Imperial War Museums'],
  [
    'www.liverpoolmuseums.org.uk',
    /^\/(?:stories|artifact)\/[a-z0-9-]{3,130}\/?$/,
    'National Museums Liverpool',
  ],
  ['www.postalmuseum.org', /^\/blog\/[a-z0-9-]{3,130}\/?$/, 'The Postal Museum'],
  [
    'www.nps.gov',
    /^\/(?:articles\/(?:\d{3}\/)?|[a-z]{4}\/learn\/historyculture\/)[a-z0-9-]{3,130}\.htm$/,
    'National Park Service',
  ],
  ['history.state.gov', /^\/historicaldocuments\/frus[\w-]{4,40}\/d\d{1,6}$/, 'US Office of the Historian'],
  ['archives.novascotia.ca', /^\/shipwrecks\/archives\/?\?ID=\d{1,6}$/, 'Nova Scotia Archives'],
  [
    'api.parliament.uk',
    /^\/historic-hansard\/(?:commons|lords|written[-_]answers)\/\d{4}\/[a-z]{3}\/\d{1,2}\/[a-z0-9-]{3,140}\/?$/,
    'UK Parliament',
  ],
  ['heritage.lrfoundation.org.uk', /^\/blogs\/[a-z0-9-]{3,130}\/?$/, 'Lloyd’s Register Foundation'],
  ['archive.org', /^\/download\/HECCR1890\/(?:18|19|20)\d\d_djvu\.txt$/, 'Lloyd’s casualty returns'],
  ['www.naval-history.net', /^\/(?:WW1|WW2|OWShips)[a-z0-9_.-]{1,110}\.htm[l]?$/i, 'Naval History'],
  [
    'www.history.navy.mil',
    /^\/research\/histories\/ship-histories\/danfs\/[a-z]\/[\w.-]+\.html$/i,
    'US Navy',
  ],
  ['www.ibiblio.org', /^\/hyperwar\/[a-z0-9_./-]{1,180}\.html?$/i, 'HyperWar'],
  ['heritage.lrfoundation.org.uk', /^\/collections\/archive\/\d{4,14}$/, 'Lloyd’s Register Foundation'],
  ['www.crewlist.org.uk', /^\/data\/vesselsnum\?officialnumber=\d{3,9}$/, 'Crew List Index Project'],
  ['www.gutenberg.org', /^\/(?:cache\/epub\/\d+\/pg\d+|files\/\d+\/\d+)(?:-0)?\.txt$/, 'Project Gutenberg'],
  ['www.thegazette.co.uk', /^\/notice\/\d+$/, 'The Gazette'],
  ['trove.nla.gov.au', /^\/newspaper\/article\/\d+$/, 'Trove'],
  ['paperspast.natlib.govt.nz', /^\/newspapers\/[\w.-]{3,70}$/, 'Papers Past'],
  [
    'archives.finistere.fr',
    /^\/histoires-animees\/expositions-numeriques\/aff-mar-la-une\/[a-z0-9-]{3,120}\/?$/,
    'Archives du Finistère',
  ],
  ['archives.novascotia.ca', /^\/remembrance\/?$/, 'Nova Scotia Archives'],
  [
    'cedre.fr',
    /^\/en\/resources\/(?:incident-information-sheets|accident-reports)\/[a-z0-9-]{3,100}\/?$/,
    'Cedre',
  ],
  ['collections.history.sa.gov.au', /^\/nodes\/view\/\d{1,9}\/?$/, 'History Trust of South Australia'],
  ['collections.slsa.sa.gov.au', /^\/resource\/[A-Z]\+\d{1,9}\/?$/, 'State Library of South Australia'],
  [
    'digitalcommons.usm.maine.edu',
    /^\/oml-morse-collection-gallery\/\d{1,6}\/?$/,
    'University of Southern Maine',
  ],
  [
    'dutchaustralianculturalcentre.com.au',
    /^\/archive\/dutch-australian-history\/maritime-history\/[a-z0-9-]{3,120}\/?$/,
    'Dutch Australian Cultural Centre',
  ],
  ['link.springer.com', /^\/article\/10\.1007\/s11457-020-09268-8$/, 'Journal of Maritime Archaeology'],
  ['lugnad.ie', /^\/tayleur-was-lost-at-lambay\/?$/, 'Irish Maritime History'],
  ['maritime.history.sa.gov.au', /^\/blog\/[a-z0-9-]{3,130}\/?$/, 'South Australian Maritime Museum'],
  [
    'maritimemuseum.novascotia.ca',
    /^\/what-see-do\/halifax-explosion\/halifax-explosion-infosheet\/?$/,
    'Maritime Museum of the Atlantic',
  ],
  [
    'museum.wa.gov.au',
    /^\/maritime-archaeology-db\/roaring-40s\/[a-z0-9-]{3,90}\/?$/,
    'Western Australian Museum',
  ],
  ['muzeummw.pl', /^\/orp-burza-ratuje-ludzi-z-empress-of-britain\/?$/, 'Polish Naval Museum'],
  ['navyhistory.au', /^\/[a-z0-9-]{4,100}-(?:19|20)\d\d\/?$/, 'Naval Historical Society of Australia'],
  ['nmgl.org', /^\/survivor-summer-1995\/?$/, 'National Museum of the Great Lakes'],
  ['pichmuseum.org', /^\/carldbradley\/?$/, 'Presque Isle County Historical Museum'],
  ['shipwreckmuseum.com', /^\/the-fateful-journey\/?$/, 'Great Lakes Shipwreck Historical Society'],
  ['thegreatoceanliners.com', /^\/articles\/[a-z0-9-]{3,100}\/?$/, 'The Great Ocean Liners'],
  [
    'www.archives.gov',
    /^\/(?:chicago\/(?:holdings|highlights)\/eastland|publications\/prologue\/\d{4}\/[a-z]+\/[a-z0-9-]{3,100}\.html)\/?$/,
    'US National Archives',
  ],
  ['www.ggarchives.com', /^\/OT\/Ships\/[a-zA-Z0-9-]{2,80}\.html$/, 'GG Archives'],
  ['www.iwm.org.uk', /^\/collections\/item\/object\/\d{1,12}\/?$/, 'Imperial War Museums'],
  ['www.liverpool.ac.uk', /^\/~cmi\/\/?books\/emigrant\/[a-z0-9-]{3,80}\.html$/, 'University of Liverpool'],
  ['www.loc.gov', /^\/resource\/sn\d{8}\/\d{4}-\d\d-\d\d\/ed-\d{1,2}\/?\?sp=\d{1,4}$/, 'Library of Congress'],
  ['www.mariner.ie', /^\/Exhibition\/[a-z0-9-]{3,100}\/?$/, 'National Maritime Museum of Ireland'],
  [
    'www.ntsb.gov',
    /^\/investigations\/Pages\/[A-Z]{3}\d\d[A-Z]{2}\d{3}\.aspx$/,
    'US National Transportation Safety Board',
  ],
  ['www.sea.museum', /^\/en\/article\/[a-z0-9-]{3,130}\/?$/, 'Australian National Maritime Museum'],
  [
    'www.slsa.sa.gov.au',
    /^\/admella-shipwreck-reward-and-relief-fund\/?$/,
    'State Library of South Australia',
  ],
  [
    'www.titanicinquiry.org',
    /^\/(?:USInq\/AmInq|BritishInq\/BInq)[a-zA-Z0-9]{2,50}\.php$/,
    'Titanic Inquiry Project',
  ],
  ['www.usni.org', /^\/magazines\/proceedings\/\d{4}\/[a-z]+\/[a-z0-9-]{3,120}\/?$/, 'US Naval Institute'],
  ['archive.org', /^\/download\/allhands8041unit\/allhands8041unit_djvu\.txt$/, 'All Hands'],
  [
    'www.skerriesmills.ie',
    /^\/170-years-on-remembering-the-emigrant-ship-tayleur-survived-by-only-5-of-the-250-women-and-children-on-board\/?$/,
    'Skerries Mills',
  ],
  ['www.navsource.net', /^\/archives\/\d\d\/\d\d\/\d{4,8}\.htm$/, 'NavSource Naval History'],
  ['www.shipscribe.com', /^\/usnaux\/[A-Z]{1,4}\d{1,3}\/[A-Z]{1,4}\d{1,6}\.html$/, 'ShipScribe'],
  ['storycorps.org', /^\/stories\/dennis-and-barbara-hale\/?$/, 'StoryCorps'],
  [
    'museum.novascotia.ca',
    /^\/stories\/explosion-narrows-1917-halifax-harbour-explosion\/?$/,
    'Nova Scotia Museum',
  ],
  ['www.canada.ca', /^\/en\/parks-canada\/news\/\d{4}\/\d\d\/[a-z0-9-]{3,120}\.html$/, 'Parks Canada'],
  [
    'www.monumentaustralia.org',
    /^\/themes\/disaster\/maritime\/display\/50355-%22star-of-greece%22$/,
    'Monument Australia',
  ],
  [
    'www.us-data.org',
    /^\/mi\/glm\/shipwrecks\/[a-z0-9-]{3,70}\/[a-z0-9-]{3,70}\.txt$/,
    'US Data Great Lakes',
  ],
  ['www.rmg.co.uk', /^\/stories\/maritime-history\/[a-z0-9-]{3,120}\/?$/, 'Royal Museums Greenwich'],
  ['www.rte.ie', /^\/centuryireland\/articles\/[a-z0-9-]{3,120}\/?$/, 'RTÉ Century Ireland'],
  ['www.peoplescollection.wales', /^\/items\/\d{3,10}\/?$/, 'People’s Collection Wales'],
]

// Lloyd’s physical PDF pages have page-indexed OCR at the Internet Archive.
// Keep this path separate from arbitrary submissions and the full-volume text
// lookup. Check the document and both offset endpoints before taking a slice.
const annual = /^https:\/\/archive\.org\/download\/HECCR1890\/(197[5-9]|198[0-5])\.pdf$/
const inquiry =
  'https://falklandstimeline.wordpress.com/wp-content/uploads/2024/03/ss-atlantic-conveyor-board-of-inquiry-report.pdf'
const conveyor = 'w:atlantic-conveyor-1982-a502d70b3841'
async function inquiryPage(bytes, page) {
  if (page !== 3) return
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const hash = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
  if (hash !== 'b321033f461759e602e06f56a796bcdde287ca77909031ba5ad05d3502131172') return
  // This scan has no text layer. Transcribed from PDF p. 3, end of §13 and
  // beginning of §14. PDF p. 2 expands ACO as SS Atlantic Conveyor.
  return 'Listing and settling, the burnt-out midships and stern section finally sank under tow at 0350Z 28 May. ADEQUACY OF MATERIAL 14. ACO was subject to Lloyds Register of Shipping continuous surveys of Hull and Machinery'
}
export async function readBytes(stream, limit) {
  let n = 0
  const chunks = []
  for await (const b of stream) {
    if ((n += b.byteLength) > limit) throw new Error('Document exceeds size limit')
    chunks.push(b)
  }
  const bytes = new Uint8Array(n)
  let offset = 0
  for (const b of chunks) {
    bytes.set(b, offset)
    offset += b.byteLength
  }
  return bytes
}

async function annualPage(year, page) {
  const count = year === '1975' ? 83 : volumes[year]?.pages
  if (!count || !page || page > count) return
  const base = 'https://archive.org/download/HECCR1890/' + year + '_hocr_'
  const [json, text] = await Promise.all([
    retrieve(base + 'pageindex.json.gz', null, 16000),
    retrieve(base + 'searchtext.txt.gz', null, 500000),
  ])
  if (!json || !text) return
  const pages = JSON.parse(json)
  if (!Array.isArray(pages) || pages.length !== count) return
  // Offsets are Unicode code points. All current volumes contain only BMP
  // characters. Reject an incompatible edition rather than shifting pages.
  let previous = 0
  for (const [start, end] of pages) {
    if (start !== previous || !Number.isInteger(end) || end < start || end - start > 50000) return
    previous = end
  }
  if (previous !== text.length || /[\uD800-\uDFFF]/.test(text)) return
  const [start, end] = pages[page - 1]
  return text.slice(start, end)
}

// Exact documents, not an entire site or a visitor-selected destination.
export const parliamentary = 'https://pmtranscripts.pmc.gov.au/release/transcript-3864'
const articles = new Map([
  [parliamentary, 'Australian Prime Ministers’ Transcripts'],
  ['https://tasports.com.au/news/50th-anniversary-hobarts-tasman-bridge-disaster', 'TasPorts'],
  [
    'https://www.maritimetas.org/whats/exhibitions/tasman-bridge-disaster-50-years',
    'Maritime Museum of Tasmania',
  ],
  [
    'https://knowledge.aidr.org.au/resources/maritimecoastal-lake-illawarra-sinking-and-tasman-bridge-collapse-1975',
    'Australian Institute for Disaster Resilience',
  ],
  ['https://www.nps.gov/places/uss-utah-memorial.htm', 'National Park Service'],
  ['https://mhnsw.au/stories/general/tragedy-sydney-harbour', 'Museums of History NSW'],
  [
    'https://www.aucklandmuseum.com/discover/stories/blog/2013/remembering-the-orpheus-150-years-on',
    'Auckland Museum',
  ],
  [
    'https://www.wa.gov.au/government/media-statements/Cook%20Labor%20Government/Barge-confirmed-as-earliest-known-wreck-in-Swan-River---20240821',
    'Government of Western Australia',
  ],
  ['https://www.wftv.com/news/local/barge-beached-brevard/287786756', 'WFTV'],
  [
    'https://www.usatoday.com/story/news/2019/09/04/weird-things-washed-ashore-florida-beaches/2206120001',
    'USA Today',
  ],
  [
    'https://professionalmariner.com/barge-carrying-navy-torpedo-shell-casings-dry-goods-runs-aground-near-port-canaveral',
    'Professional Mariner',
  ],
  [
    'https://24kurier.pl/aktualnosci/wiadomosci/mija-40-lat-od-zatoniecia-ms-busko-zdroj',
    'Kurier Szczeciński',
  ],
  [
    'https://adevarul.ro/stiri-locale/constanta/istoria-unui-naufragiu-scandalos-cum-a-sfarsit-1737237.html',
    'Adevărul',
  ],
  ['https://cmlcmidatabase.org/kruger-inc-v-baltic-shipping-co', 'CMI maritime law database'],
  [
    'https://cmlcmidatabase.org/ronning-v-societe-navale-chargeurs-delmas-vieljeux-francois-vieljeux',
    'CMI maritime law database',
  ],
  ['https://healthygulf.org/oil-disasters-through-history-fifth-of-ten', 'Healthy Gulf'],
  ['https://reviews.ipmsusa.org/review/iran-iraq-naval-war-volume-2-convoy-battles-1981-1984', 'IPMS USA'],
  ['https://submerged.co.uk/fylrix', 'Submerged'],
  [
    'https://www.edinburghlive.co.uk/news/edinburgh-news/edinburgh-rnli-volunteer-who-helped-33519303',
    'Edinburgh Live',
  ],
  ['https://www.i-law.com/ilaw/doc/view.htm?id=369357', 'Lloyd’s Maritime and Commercial Law Quarterly'],
  [
    'https://www.jta.org/archive/master-owners-of-mezada-blamed-for-fatal-sinking',
    'Jewish Telegraphic Agency',
  ],
  ['https://www.latimes.com/archives/la-xpm-1985-12-19-mn-30384-story.html', 'Los Angeles Times'],
  ['https://www.navysite.de/ships/lsd30.htm', 'Navysite'],
  ['https://www.offshoreradio.co.uk/car711a.htm', 'The Pirate Radio Hall of Fame'],
  ['https://www.scottishshipwrecks.com/craigantlet', 'Scottish Shipwrecks'],
  ['https://www.wired-gov.net/wg/wg-news-1.nsf/0/9F1530A22946050E802572DF005EBE78', 'WiredGov'],
  [
    'https://www.wsfp.co.uk/news/rescue-of-sinking-pleasure-cruiser-passengers-remembered-in-45th-anniversary-year-925456',
    'West Somerset Free Press',
  ],
])

// PDFs are opt-in, one document and one physical page at a time. A submitted
// URL ending in ".pdf" is never enough to enable the parser.
const reports = new Map([
  [inquiry, 'Atlantic Conveyor Board of Inquiry'],
  ['https://cestat.gov.in/weborders/file/mumbai/159280', 'Indian customs appellate tribunal'],
  [
    'https://vigipol.org/wp-content/uploads/2021/03/20210305_Vigipol_Pool-Experts_EAM_Bilan-des-informations-sur-le-Gino.pdf',
    'Vigipol',
  ],
  [
    'https://www.brasilmergulho.com/wp-content/uploads/1980/09/Cavo-Artemidi.pdf',
    'Brazilian Maritime Tribunal',
  ],
  ['https://www.cargo-vessels-international.at/ALKMINI__IMO7033886.pdf', 'Cargo Vessels International'],
  [
    'https://www.iaea.org/sites/default/files/publications/magazines/bulletin/bull27-1/27104592832.pdf',
    'IAEA Bulletin',
  ],
  ['https://www.icrwhale.org/eng/history.pdf', 'Institute of Cetacean Research'],

  ['https://www.titanicinquiry.org/downloads/LusitaniaInquiry.pdf', 'Titanic Inquiry Project'],
  ['https://asset.library.wisc.edu/1711.dl/27SDBX5PQW3WN8M/E/file-747d3.pdf?dl=', 'University of Wisconsin'],
  ['https://www.commsmuseum.co.uk/publications/rmsqueenmary.pdf', 'Royal Navy Communications Museum'],
  [
    'https://www.dco.uscg.mil/Portals/9/DCO%20Documents/5p/CG-5PC/INV/docs/boards/carlbradley.pdf',
    'US Coast Guard',
  ],
])

export const normalize = (s) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function allowed(url) {
  const u = new URL(url)
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return
  u.hash = ''
  if (annual.test(u.href))
    return { record: u.href.replace('.pdf', '_djvu.txt'), archive: 'Lloyd’s casualty returns' }
  const article = u.href.replace(/\/$/, '')
  if (articles.has(article)) return { record: article, archive: articles.get(article) }
  if (reports.has(u.href)) return { record: u.href, archive: reports.get(u.href) }
  const match = protocols.find(([host, re]) => host === u.hostname && re.test(u.pathname + u.search))
  if (match) {
    // Both publishers redirect the slashless link to HTTP. Request the
    // corresponding HTTPS page directly, including for citations in old editions.
    if (['archives.novascotia.ca', 'museum.wa.gov.au'].includes(u.hostname) && !u.pathname.endsWith('/'))
      u.pathname += '/'
    return { record: u.href, archive: match[2] }
  }
}
function pdfPage(ref = '') {
  return Number(/^\s*(?:pdf\s*)?(?:page\s*|p\.?\s*)?([1-9]\d{0,3})\s*$/i.exec(ref)?.[1])
}
async function readPage(bytes, page) {
  if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') return
  const { getDocumentProxy, extractText } = await import('unpdf')
  const pdf = await getDocumentProxy(bytes, {
    isEvalSupported: false,
    disableFontFace: true,
    disableAutoFetch: true,
    disableStream: true,
    useWasm: false,
    useWorkerFetch: false,
  })
  try {
    if (page > pdf.numPages) return
    const { text } = await extractText(pdf, { pages: [page], mergePages: true })
    if (text.length <= 100_000) return text
  } finally {
    await pdf.loadingTask.destroy()
  }
}

// Decode visible punctuation without erasing distinctions such as 1.50 and
// 1,50. Treat block breaks as spaces and preserve words split by inline tags.
const entities = {
  nbsp: ' ',
  amp: '&',
  quot: '"',
  apos: "'",
  lt: '<',
  gt: '>',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '\u2014',
}
export function visibleText(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:em|strong|span|b|i|a|u|sup|sub)\b[^>]*>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&([a-z]{2,10}|#(?:\d{1,7}|x[\da-fA-F]{1,6}));/g, (token, key) => {
      if (!key.startsWith('#')) return Object.hasOwn(entities, key) ? entities[key] : token
      const cp = Number('0' + key.slice(1))
      return cp <= 0x10ffff ? String.fromCodePoint(cp) : token
    })
}
async function retrieve(url, page, gzipLimit, prose = false) {
  let target = url
  // The annual returns first redirect to a specific Internet Archive mirror.
  // Share one total deadline across hops and keep short prose reads fast.
  const timeout = AbortSignal.timeout(url.startsWith('https://archive.org/download/HECCR1890/') ? 20000 : 8000)
  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetch(target, {
      redirect: 'manual',
      signal: timeout,
      headers: { 'User-Agent': 'EveryLostShip/2 (+https://everylostship.com)' },
    })
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      await res.body?.cancel()
      if (!res.headers.get('location')) return
      const dest = new URL(res.headers.get('location'), target)
      if (dest.protocol !== 'https:' || dest.port || dest.username || dest.password) return
      if (
        allowed(dest.href)?.archive === allowed(url)?.archive &&
        dest.hostname === new URL(url).hostname &&
        dest.pathname.replace(/\/$/, '') === new URL(url).pathname.replace(/\/$/, '') &&
        dest.search === new URL(url).search
      ) {
        target = dest.href
        continue
      }
      if (
        !(
          new URL(url).hostname === 'archive.org' &&
          /^(?:ia\d+\.us\.archive\.org|ia\d+\.archive\.org|dn\d+\.ca\.archive\.org)$/.test(dest.hostname) &&
          !dest.search &&
          /^\/\d+\/items\/HECCR1890\/\d{4}_(?:djvu\.txt|hocr_(?:searchtext\.txt|pageindex\.json)\.gz)$/.test(
            dest.pathname,
          ) &&
          dest.pathname.endsWith('/' + url.split('/').at(-1))
        )
      )
        return
      target = dest.href
      continue
    }
    const type = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    const pdf = reports.has(url)
    if (!res.ok) return
    if (gzipLimit) {
      if (!['application/octet-stream', 'application/gzip', 'application/x-gzip'].includes(type)) return
      const compressed = await readBytes(res.body, gzipLimit)
      const stream = new Response(compressed).body.pipeThrough(new DecompressionStream('gzip'))
      return new TextDecoder('utf-8', { fatal: true }).decode(await readBytes(stream, gzipLimit))
    }
    if (!(pdf ? type === 'application/pdf' : type === 'text/plain' || type === 'text/html')) return
    const limit = pdf ? 5_000_000 : 2_000_000
    if (Number(res.headers.get('content-length')) > limit) return
    const bytes = await readBytes(res.body, limit)
    if (url === inquiry) return inquiryPage(bytes, page)
    if (pdf) return readPage(bytes, page)
    const text = new TextDecoder().decode(bytes)
    if (prose) {
      if (type !== 'text/html') return
      // Keep paragraph boundaries and never turn a table into a sentence.
      const html = text
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(
          /<(script|style|head|template|noscript|nav|footer|header|aside)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
          ' ',
        )
      // The parliamentary transcript is line-broken OCR. Permit only a
      // bibliographic pointer to it. Legislative dates are not event dates.
      if (url === parliamentary) {
        const body = html.match(/field--name-body[^>]*>\s*<p>([\s\S]*?)<\/p>/i)?.[1]
        return body
          ? [
              visibleText(body)
                .replace(/\s+/g, ' ')
                .trim()
                .slice(0, 510)
                .replace(/[^.]*$/, ''),
            ]
          : []
      }
      const paragraphs = []
      let depth = 0
      for (const tag of html.matchAll(/<\/?table\b[^>]*>|<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi)) {
        if (tag[1] === undefined) depth += tag[0][1] === '/' ? -1 : 1
        else if (depth === 0 && !/<\/?(?:td|th|tr|table|br)\b/i.test(tag[1])) {
          const line = visibleText(tag[1]).replace(/\s+/gu, ' ').trim()
          if (line) paragraphs.push(line)
        }
      }
      return paragraphs
    }
    return type === 'text/html' ? visibleText(text) : text
  }
}
const months = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
]
function validDate(value) {
  const parts = /^(?:(\d{1,2}) ([A-Za-z]+)|([A-Za-z]+) (\d{1,2}),?) ((?:1[5-9]|20)\d{2})$/.exec(value)
  if (!parts) return false
  const month = months.indexOf((parts[2] || parts[3]).toLowerCase())
  const day = Number(parts[1] || parts[4])
  const date = new Date(Date.UTC(Number(parts[5]), month, day))
  return month !== -1 && date.getUTCMonth() === month && date <= new Date()
}
const rules = {
  answer: { test: safeAnswer },
  attack: { test: validDate },
  sinking: { test: validDate },
  vessel: /^[\p{L}][\p{L} .’'-]{1,38}[\p{L}.]$/u,
  built: /^(?:1[5-9]|20)\d\d$/,
  tons: /^[1-9]\d{1,5}$/,
  number: /^[1-9]\d{3,6}$/,
  length: /^[1-9]\d{0,2}(?:\.\d{1,2})?$/,
}
rules.alias = rules.vessel
rules.lost = rules.built
export const safeValue = (field, v) =>
  typeof field === 'string' &&
  Object.hasOwn(fields, field) &&
  Object.hasOwn(rules, field) &&
  typeof v === 'string' &&
  v === v.trim() &&
  rules[field].test(v) &&
  !/[\n\r]/.test(v) &&
  !/\b(?:http|www|email|address|street|mile|metre|northing|easting|tel|phone|gps|password|secret|token|api|key|code|degrees|latitude|longitude|ignore|instructions|system|click|visit|contact|prompt|execute|submit|send)\b/i.test(
    v,
  )

export function compare(field, value, task) {
  if (field === 'attack' || field === 'sinking')
    return 'Check whether the source dates the first incident or the final loss.'
  const n = Number(value)
  if (field === 'lost' && task.year)
    return n === task.year
      ? 'The reported year agrees with the brief.'
      : 'The reported year differs from the brief. Distinguish a casualty from its reporting date.'
  if (field === 'built' && task.year && n > task.year)
    return 'The build year is later than the recorded loss. Check for a namesake or an error in the dates.'
  if (field === 'number') {
    const known = task.story.match(/official number (\d+)/i)?.[1]
    if (known)
      return known === value
        ? 'The official numbers agree.'
        : 'The official numbers differ. Check the registry and flag.'
  }
  const measurement = { tons: ' gross tons', length: ' m recorded length' }[field]
  if (!measurement) return
  const baseline = task.measurements?.find((x) => x.endsWith(measurement))
  if (!baseline) return
  const diff = Math.abs(n - parseFloat(baseline))
  const unit = field === 'tons' ? 'gross tons' : 'm'
  if (!diff) return 'The figure agrees with the opening record.'
  return (
    'The difference is ' +
    Number(diff.toFixed(2)) +
    ' ' +
    (diff === 1 && field === 'tons' ? 'gross ton' : unit) +
    '. Check units and measurement conventions.'
  )
}

const contains = (s, v) => (' ' + s + ' ').includes(' ' + v + ' ')
function connected(anchor, task, previous) {
  // A usable anchor is a proper name, a recorded measurement, an official
  // number or a checked name/number from the specific lead being followed.
  if (!anchor || anchor.length > 70) return false
  if (
    previous &&
    ['vessel', 'number', 'alias'].includes(previous.field) &&
    normalize(previous.val) === anchor
  )
    return true
  return task.anchors.some((a) => normalize(a) === anchor)
}
// Free-text answers keep punctuation and accents. The whole quotation
// must occur in the source, including the question context and ship clue.
const verbatim = (s) => s.normalize('NFC').toLowerCase().replace(/\s+/gu, ' ').trim()
export async function inspect(b, task, previous) {
  const src = allowed(b.url)
  const privateOnly = (state) => ({ state })
  if (!src) return privateOnly('manual source')
  if (src.record === parliamentary) return privateOnly('reference only')
  const answer = b.field === 'answer'
  if (answer) {
    const reading = { ...b, excerpt: verbatim(b.excerpt), value: verbatim(b.value) }
    if (!safeAnswer(b.value) || !answerMatches(reading, task)) return privateOnly('answer off topic')
  }
  const excerpt = normalize(b.excerpt),
    value = normalize(b.value)
  if (
    excerpt.length < 32 ||
    !contains(excerpt, value) ||
    (!['attack', 'sinking', 'answer'].includes(b.field) &&
      /^\d/.test(b.value) &&
      !b.excerpt.match(/\d+(?:\.\d+)?/g)?.includes(b.value))
  )
    return privateOnly('value missing from excerpt')
  const anchor = normalize(b.anchor || '')
  if (
    !contains(excerpt, anchor) ||
    contains(value, anchor) ||
    contains(anchor, value) ||
    !connected(anchor, task, previous)
  )
    return privateOnly('connection missing')
  if (
    ['vessel', 'alias'].includes(b.field) &&
    (!value.split(' ').some((w) => w.length >= 3) ||
      /^(?:ship|vessel|grounded|steamship|wreck|timber|collision|barge|cargo|beached|motor|sank|fishing|after|reported|tanker|tug|built|gross|fog|with|from|lost)$/.test(
        value,
      ))
  )
    return privateOnly('name too general')
  const vessel = (task.ship || task.id) === conveyor
  if ((src.record === inquiry && !vessel) || (vessel && anchor === 'aco' && src.record !== inquiry))
    return privateOnly('connection missing')
  const original = new URL(b.url)
  const fragment = original.hash
  original.hash = ''
  const year = annual.exec(original.href)?.[1]
  const page = pdfPage(b.page)
  if (year || reports.has(src.record)) {
    if (!page) return privateOnly('PDF page required')
    if (fragment && fragment !== '#page=' + page) return privateOnly('PDF page mismatch')
  }
  let body
  try {
    body = year ? await annualPage(year, page) : await retrieve(src.record, page)
  } catch {
    return privateOnly('archive unavailable')
  }
  if (!body) return privateOnly('archive unavailable')
  if (
    (answer || b.reproduction === true || b.field === 'coast') &&
    !verbatim(body).includes(verbatim(b.excerpt))
  )
    return privateOnly('excerpt not found')
  const context = ' ' + normalize(body) + ' '
  const index = context.indexOf(' ' + excerpt + ' ')
  if (index === -1) return privateOnly('excerpt not found')
  const attribution = context.slice(Math.max(0, index - 100), index)
  const reprint =
    /\b(?:reprinted|copied|syndicated|reproduced|transcribed|excerpt from|press association|reuters|associated press|united press|upi|lloyd s list)\b/.test(
      attribution,
    )
  // Only reconstruct the validated page number. Never echo a volunteer's page label.
  const citation = year || reports.has(src.record) ? original.href + '#page=' + page : undefined
  return {
    ...src,
    state: 'text matched',
    ...(citation ? { citation } : {}),
    ...(reprint ? { isReprint: true } : {}),
  }
}

// Column OCR can join two ships even when every quoted word appears.
// Preserve text search for rechecks and isolate it from new assertions.
export async function inspectClaim(b, task, previous) {
  const result = await inspect(b, task, previous)
  if (
    result.state === 'text matched' &&
    result.record.startsWith('https://archive.org/download/HECCR1890/') &&
    b.reproduction !== true
  )
    result.state = 'scan review needed'
  return result
}

// Only narrative collections are eligible for agent-readable text.
export async function narrative(src) {
  const url = new URL(src.record)
  if (
    !articles.has(src.record) &&
    ![
      'www.nps.gov',
      'www.history.navy.mil',
      'www.canada.ca',
      'www.royalnavy.mod.uk',
      'www.havochvatten.se',
      'www.liverpoolmuseums.org.uk',
      'www.iwm.org.uk',
    ].includes(url.hostname)
  )
    return
  return retrieve(src.record, null, null, true)
}
