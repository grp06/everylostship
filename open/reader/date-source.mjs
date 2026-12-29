// Standalone readers carry this same small policy. A contributor can dedicate
// an isolated fact, never the text, photos or database they consulted. Keep
// the approved permanent citation set narrower than the online reading set.
const roots = new Map([
  ['www.nps.gov', 'www.nps.gov'],
  ['www.archives.gov', 'archives.gov'],
  ['www.canada.ca', 'www.canada.ca'],
  ['history.state.gov', 'history.state.gov'],
  ...['www.history.navy.mil', 'history.navy.mil', 'www.dco.uscg.mil', 'www.history.uscg.mil']
    .map(host => [host, 'history.navy.mil']),
  ...['www.noaa.gov', 'noaa.gov', 'monitor.noaa.gov', 'sanctuaries.noaa.gov', 'oceanservice.noaa.gov',
    'incidentnews.noaa.gov'].map(host => [host, 'noaa.gov']),
])
const articles = new Map([
  ['monitor.noaa.gov', /^\/obxtrail\/$/],
  ['www.nps.gov', /^\/(?:articles\/(?:\d{3}\/)?|[a-z]{4}\/learn\/historyculture\/)[a-z0-9-]{3,120}\.htm$/],
  ['www.archives.gov', /^\/(?:chicago\/(?:holdings|highlights)\/eastland|publications\/prologue\/\d{4}\/[a-z]+\/[a-z0-9-]{3,100}\.html)\/?$/],
  ['www.canada.ca', /^\/en\/parks-canada\/news\/\d{4}\/\d\d\/[a-z0-9-]{3,120}\.html$/],
  ['history.state.gov', /^\/historicaldocuments\/frus[a-zA-Z0-9-]{4,40}\/d\d{1,6}$/],
])
const unsafe = /\b(?:private|secret|sessions?|profiles?|accounts?|users?|invites?|messages?|tokens?|login|logout|admin|auth|password|reset|share|download|search|comments?|forum|redirect|api|gps|lat|lon|lng|latitude|longitude|coordinates?|signature|keys?|bearer|preview|draft|receipts?|callback|access|signed|email|feedback|submit|community|guest|discussion)\b|[a-z0-9]{24}|[a-f0-9]{20}|\d{9}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|\b(?:wrecks?|shipwrecks?|sites?|charts?|surveys?|ukho)-*(?:(?:id|no|number)-*)?\d{3,}/i
export function dateFamily(url) {
  if (typeof url !== 'string' || url.length > 240 || !URL.canParse(url)) return
  const { hostname, pathname } = new URL(url)
  if (url !== 'https://' + hostname + pathname || unsafe.test(pathname)) return
  if (pathname === '/' || articles.get(hostname)?.test(pathname)) return roots.get(hostname)
}
