import { Parser } from 'htmlparser2'
import { allowed, normalize } from '../evidence.js'
import { articleURL } from '../open-sources.js'
import { publisherSeries } from '../peer.js'
import { seriesOf } from '../campaign-prose.js'
import { publisherBlocks } from '../campaign-context.js'

const articlePath = /^\/(?:[a-z0-9][a-z0-9_-]{0,60}\/){0,7}[a-z0-9][a-z0-9_-]{1,119}(?:\.html?)?\/?$/i
const sensitive = /\b(?:private|secret|sessions?|profiles?|accounts?|users?|invites?|messages?|tokens?|login|logout|admin|auth|password|reset|share|download|search|comments?|forum|redirect|api|gps|lat|lon|lng|latitude|longitude|coordinates?|utm|waypoints?|bearings?|northing|easting|signature|keys?|bearer|preview|draft|receipts?|callback|access|signed|email|feedback|submit|community|guest|discussion)\b|[a-z0-9]{24}|[a-f0-9]{20}|\d{9}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/i
const danfs = /^\/(?:content\/history\/nhhc\/)?research\/histories\/ship-histories\/danfs\/[a-z]\/[a-z][a-z0-9_-]{1,80}(?:\.[a-z][a-z0-9_-]{0,18}){0,3}\.html$/i
const navy = u => ['www.history.navy.mil', 'history.navy.mil'].includes(u.hostname) && danfs.test(u.pathname)

export function supported(u) {
  const path = u.pathname.replaceAll('_', '-')
  return !!publisherSeries(u.hostname) && !!seriesOf(u) && u.href.length <= 500 && !/[?#%]/.test(u.href) &&
    (articlePath.test(u.pathname) || navy(u)) && !sensitive.test(path) &&
    !/\b(?:wrecks?|shipwrecks?|sites?|charts?|surveys?|ukho)[/-]*(?:(?:id|no|number)[/-]*)?\d{3,}/i.test(path)
}

export function source(raw, helpers) {
  if (typeof raw !== 'string' || /[?#%]/.test(raw)) return
  try {
    const u = articleURL(helpers, raw)
    if (supported(u)) return u
  } catch {
    return
  }
}

// A source check never grants permission to display an arbitrary path.
// Apply the same policy when reading old publications back from storage.
export function publicLink(u) {
  if (u.protocol !== 'https:' || u.port || !publisherSeries(u.hostname)) return
  if (u.href === u.origin + '/' || u.href === 'https://monitor.noaa.gov/obxtrail/') return u.href
  if (!supported(u)) return
  const calendar = u.hostname === 'www.history.com' &&
    /^\/this-day-in-history\/(?:january|february|march|april|may|june|july|august|september|october|november|december)-(?:[1-9]|[12]\d|3[01])\/[a-z]+(?:-[a-z0-9]+)*$/.test(u.pathname)
  return calendar || allowed(u.href)?.record === u.href ? u.href : u.origin + '/'
}

// These collections also publish legacy pages without a canonical link.
// Require the catalog name independently in the filename and HTML title.
// Neither can supply any missing part of the dated sentence.
function collection(u) {
  if (navy(u)) return true
  if (['www.nps.gov', 'www.canada.ca', 'www.archives.gov'].includes(u.hostname))
    return allowed(u.href)?.record === u.href
  if (u.hostname === 'sanctuaries.noaa.gov') return /^\/whalingfleet\/[a-z_]+_shipwreck\.html$/.test(u.pathname)
  if (u.hostname === 'monitor.noaa.gov') return /^\/shipwrecks\/[a-z0-9_-]+\.html$/.test(u.pathname)
  return u.hostname === 'www.noaa.gov' && /^\/(?:history|articles|stories)\/[a-z0-9-]+\/?$/.test(u.pathname)
}

export function articleBlocks(html, u, name) {
  const named = text => (' ' + normalize(text) + ' ').includes(' ' + name + ' ')
  const file = u.pathname.replace(/\/$/, '').split('/').at(-1).replace(/\.html?$/i, '')
  if (!collection(u) || !named(file)) return publisherBlocks(html, u.href)

  let title = '', inTitle = false, inBody = false
  let canonical = false, invalid = false, count = 0, depth = 0
  const structure = []
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (++count > 65000 || ++depth > 512) throw Error('Publisher markup exceeds bounds')
      if (tag === 'link' && /\bcanonical\b/i.test(attrs.rel || '')) {
        if (canonical || attrs.href !== u.href) invalid = true
        canonical = true
      }
      if (tag === 'meta' && (/^refresh$/i.test(attrs['http-equiv']) ||
          (/^og:url$/i.test(attrs.property) && attrs.content !== u.href))) invalid = true
      if (tag === 'body') inBody = true
      if (tag === 'p' && !inBody) invalid = true
      if (['html', 'head', 'title', 'body'].includes(tag)) structure.push(tag)
      if (tag === 'title') inTitle = true
    },
    ontext(text) {
      if (inTitle) title += text
    },
    onclosetag(tag, implied) {
      depth--
      if (!implied && ['html', 'head', 'title', 'body'].includes(tag)) structure.push('/' + tag)
      if (tag === 'title') inTitle = false
      if (tag === 'body') inBody = false
    },
  })
  parser.end(html)
  if (invalid) return
  if (canonical) return publisherBlocks(html, u.href)
  if (structure.join(' ') !== 'html head title /title /head body /body /html' ||
      title.length > 300 || !named(title) || /\b(?:error|404|not found|search results|access denied)\b/i.test(title)) return
  return publisherBlocks(html)
}
