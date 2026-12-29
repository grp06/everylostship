import { normalize, readBytes } from '../evidence.js'

// Review the page image, not just OCR. These are discrete event readings,
// never a rule to convert an issue date or a catalog date to a loss date.
// Store the public citation, not the scan or its text.
const court = 'https://plimsoll.southampton.gov.uk/SOTON_Documents/Plimsoll/'
export const scans = [
  {
    slug: 'thistlemor-1909-9d812442a747', name: 'THISTLEMOR', predicate: 'sinking', day: '1909-12-03',
    url: court + '19722.pdf', page: 1, family: 'plimsoll.southampton.gov.uk',
    hash: 'f3bdcf4eab0b630b5b0c6643a24e8939adda80bd125e55328ab62f694a2b16d0',
    locator: 'Inquiry 7357, opening finding on page 1 and annex on page 3',
  },
  {
    slug: 'heathfield-1910-e840d1e83880', name: 'HEATHFIELD', predicate: 'grounding', day: '1910-10-13',
    url: court + '19915.pdf', page: 2, family: 'plimsoll.southampton.gov.uk',
    hash: '9aa6d6968f10cb1b55bd47b56d3c882d782fbb71616eea4c96957a8aaaf8b150',
    locator: 'Inquiry 7403, answer to question 2 on page 2',
  },
  {
    slug: 'flora-ross-1890-af74da533bea', name: 'Flora Ross', predicate: 'grounding', day: '1890-11-06',
    url: 'https://archive.org/download/HECCR1890/1890.pdf', page: 21, family: 'archive.org',
    hash: '2e9bc7c51b1112035728c48236a172807b6e4e933041706957fba987445e8dd7',
    locator: 'Lloyd’s casualty return, PDF page 21, printed page 11, Wrecked, item 483',
  },
]

export const scanLink = scan => scan.url + '#page=' + scan.page
export const scanSource = (slug, url) => scans.find(s => s.slug === slug && (url === s.url || url === scanLink(s)))

export function scanHint(scan) {
  return { source: scanLink(scan), method: 'Read the page image. ' + scan.locator +
    '. Distinguish departure, rescue, grounding and sinking. Give the name, event and exact day as YYYY-MM-DD. ' +
    'Include the PDF page in your locator and any listed net tonnage in your summary. File unresolved if unclear.' }
}

export function matchesScan(scan, task, summary, locator) {
  if (task.name !== scan.name || task.year !== Number(scan.day.slice(0, 4)) ||
      typeof summary !== 'string' || typeof locator !== 'string') return false
  const text = ' ' + normalize(summary) + ' '
  const dates = summary.match(/\b\d{4}-\d\d-\d\d\b/g)
  const printed = scan.family === 'archive.org' && /\bpage 11\b/i.test(locator) && /\b483\b/.test(locator)
  if (!text.includes(' ' + normalize(scan.name) + ' ') || dates?.length !== 1 || dates[0] !== scan.day ||
      (!printed && !new RegExp('\\b(?:p|pp|page|pages)\\.?\\s*' + scan.page + '\\b', 'i').test(locator)) ||
      /\b(?:not|never|no|probably|possibly|uncertain|unclear|later|following|unknown|instead|disputed|didn t)\b/.test(text))
    return false
  if (scan.family === 'archive.org' && !/\b134 net tons?\b/.test(text)) return false
  const sinking = /\b(?:sank|foundered|went down|sunk)\b/.test(text)
  const grounding = /\b(?:stranded|grounded|ran aground)\b/.test(text)
  return sinking !== grounding && (scan.predicate === 'sinking' ? sinking : grounding)
}

// Only fixed URLs. Internet Archive uses a storage redirect for this one
// public volume. Require the exact item, file and digest on the last hop.
export async function checkedPDF(scan) {
  const signal = AbortSignal.timeout(9000)
  let url = scan.url
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { signal, redirect: 'manual' })
    if (scan.family === 'archive.org' && [301, 302, 303, 307, 308].includes(r.status)) {
      await r.body?.cancel()
      const next = r.headers.get('location')
      if (!/^https:\/\/(?:(?:ia|dn)\d+(?:\.(?:eu|us|ca))?)\.archive\.org\/(?:\d+\/)?items\/HECCR1890\/1890\.pdf$/.test(next)) return false
      url = next
      continue
    }
    if (r.status !== 200 || r.redirected || (r.url && r.url !== url) ||
        !/^application\/pdf\b/i.test(r.headers.get('content-type') || '')) {
      await r.body?.cancel()
      return false
    }
    const bytes = await readBytes(r.body, 3000000)
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    return Array.from(hash, n => n.toString(16).padStart(2, '0')).join('') === scan.hash
  }
  return false
}
