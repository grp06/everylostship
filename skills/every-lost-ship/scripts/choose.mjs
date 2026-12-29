// The selector has read-only access. Only the caller may request a guest assignment.
import { parseArgs } from 'node:util'

export class ChoiceError extends Error {}
function requireChoice(test, message) {
  if (!test) throw new ChoiceError(message)
}
const slugOK = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,99}$/.test(s) && !/[a-f0-9]{32}/.test(s)
const normalize = (s) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
const text = { type: 'string' }
const flag = { type: 'boolean' }
function flags(args, options) {
  try {
    const { values, tokens } = parseArgs({ args, options, tokens: true })
    if (tokens.length === Object.keys(values).length && Object.values(values).every(Boolean)) return values
  } catch {
    // Parser errors may contain private arguments.
  }
  throw new ChoiceError('Use one value per option. See --help for available choices.')
}
function term(s) {
  requireChoice(
    typeof s === 'string' &&
      /^[\p{L}\p{N}][\p{L}\p{N}\p{M} &.,()’'\-]{0,89}$/u.test(s) &&
      !/[a-f0-9]{32}/i.test(s) &&
      !/\d[.\d]*\s*,\s*-?\d/.test(s),
    'Use a public name or region without links, private details or coordinates.',
  )
  return s.trim()
}
const query = (path, params) => '/api/' + path + '?' + new URLSearchParams(params)
const shipItem = ({ name, year, region, slug, kind, question, caseId }) =>
  slugOK(slug)
    ? { name, year, region, kind, slug, target: 'ship/' + slug, question }
    : { name, year, region, kind, page: '/case/' + caseId }

// The atlas indexes country and administrative codes. Resolve long names
// against the returned places, keeping ambiguous or truncated lists ambiguous.
const countries = new Intl.DisplayNames(['en'], { type: 'region' })
const states = new Map(
  `AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|
  DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|
  KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|
  MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|
  NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|
  SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|
  WV West Virginia|WI Wisconsin|WY Wyoming`
    .split('|')
    .map((entry) => {
      const state = entry.trim()
      return [state.slice(0, 2), normalize(state.slice(3))]
    }),
)
function matchesArea({ country, admin }, area) {
  if (!area || normalize(admin || '') === area) return true
  if (country === 'US' && states.get(admin) === area) return true
  return /^[A-Z]{2}$/.test(country) && normalize(countries.of(country)) === area
}

// /api/regions also advertises archived study areas that both guest
// catalog filters reject. Verify this exclusion against each catalog edition.
const studyOnly = new Set([
  'Arabian Sea',
  'Brazil',
  'Bristol Channel',
  'East Asia',
  'Florida',
  'Philippines',
  'Southeast Asia',
  'Southern Africa',
  'Taiwan Strait',
])
export async function browse([cmd, ...args], get) {
  if (cmd === 'regions' && !args.length) {
    const { regions } = await get('/api/regions')
    return { regions: regions.filter((r) => !studyOnly.has(r)) }
  }
  if (cmd === 'find' && args.length === 1) {
    const q = term(args[0]).replace(/\s*\(([12]\d{3})\)$/, ' $1')
    const { items, after } = await get(query('wrecks', { q }))
    return { items: items.map(shipItem), more: !!after }
  }
  if (cmd === 'leads') {
    const opts = flags(args, { region: text, topic: text, after: text })
    if (opts.region) opts.region = term(opts.region)
    if (opts.topic) requireChoice(['registry', 'connection', 'date'].includes(opts.topic), 'Unknown topic.')
    if (opts.after) requireChoice(/^\d{1,6}$/.test(opts.after) && opts.after % 30 === 0, 'Invalid cursor.')
    const { items, after } = await get('/api/leads' + (args.length ? '?' + new URLSearchParams(opts) : ''))
    return { items: items.map(shipItem), after }
  }
  if (cmd === 'place' && args.length === 1) {
    const q = term(args[0])
    const [town, suffix, extra] = q.split(',').map((part) => part.trim())
    requireChoice(
      /\p{L}/u.test(town) &&
        normalize(town).length >= 2 &&
        extra === undefined &&
        (suffix === undefined || normalize(suffix)),
      'Use a town or sea name with an optional state or country.',
    )
    const area = suffix?.length > 2 ? normalize(suffix) : ''
    const { places, more } = await get(query('atlas/places', { q: area ? town : q }))
    const items = places
      .filter((p) => /^(gn|ne-510)-\d{1,12}$/.test(p.id) && matchesArea(p, area))
      .map(({ id, name, admin, country, kind }) => ({ name, admin, country, kind, target: 'place/' + id }))
    return { items, more }
  }
  throw new ChoiceError('Try find NAME, regions, leads [--region REGION] or place NAME.')
}

const seen = (receipts, slug) => receipts.some((r) => r.slug === slug || r.task === 'ship/' + slug)
// Spread independent donors across equally useful candidates rather than
// handing everyone the same alphabetically first ship.
function best(items, score) {
  if (!items.length) return
  const max = Math.max(...items.map(score))
  const choices = items.filter((item) => score(item) === max)
  return choices[Math.floor(Math.random() * choices.length)]
}
async function regional(region, get, receipts) {
  // Start with disagreements. Some regions have no curated leads, so also try
  // the regular catalog, preferring entries with multiple source records.
  const { items: leads } = await get(query('leads', { region }))
  const eligible = leads.filter(
    (r) => slugOK(r.slug) && !seen(receipts, r.slug) && !(r.related && seen(receipts, r.related)),
  )
  const lead = best(eligible, (r) => r.priority ?? 0)
  if (lead) return 'ship/' + lead.slug
  const { items } = await get(query('wrecks', { region }))
  const fresh = items.filter((r) => slugOK(r.slug) && !seen(receipts, r.slug))
  requireChoice(fresh.length, 'No new regional suggestions. Use find NAME or select a specific target.')
  return 'ship/' + best(fresh, (r) => r.records ?? 0).slug
}

async function nearby(place, get, receipts) {
  const { items, more } = await browse(['place', place], get)
  const matches = items.filter((r) => normalize(r.name) === normalize(place.split(',')[0]))
  requireChoice(
    matches.length === 1 && !more,
    'Use place NAME to see matches, then --target place/ID for the intended place.',
  )
  const { target } = matches[0]
  const page = await get(query('atlas', { place: target.slice(6), radiusKm: 25 }))
  const fresh = (id) => !receipts.some((r) => r.task === id)
  const question = page.questions.find((q) => slugOK(q.id) && !q.published && fresh('question/' + q.id))
  if (question) return 'question/' + question.id
  const record = best(
    page.records.filter((r) => slugOK(r.slug) && !seen(receipts, r.slug)),
    (r) => Number(!!r.year),
  )
  if (record) return 'ship/' + record.slug
  requireChoice(fresh(target), 'You have already researched this place. Choose a different target.')
  return target
}

// Never pass evidence back to the researching agent. A withdrawn list can
// leave one active narrative, so status alone cannot identify a second read.
async function nextReading(ship, get, receipts, check) {
  const eligible = (s) =>
    slugOK(s.slug) &&
    !seen(receipts, s.slug) &&
    s.available &&
    s.search === false &&
    s.day &&
    s.sources.length === 1
  if (ship) {
    const { ships } = await get('/api/impact?ship=' + ship)
    if (ships[0]?.slug === ship && eligible(ships[0])) return ship
  } else {
    // A returning donor can get their own first reading back as a blind
    // check from the generic queue. Compare locally, never upload history.
    const filters = check ? ['single', 'disputed'] : ['single', 'disputed', 'open']
    let search
    for (const filter of filters) {
      let page = 1
      while (true) {
        const { ships, pages } = await get(query('impact', { filter, page }))
        const fresh = ships.filter((s) => slugOK(s.slug) && !seen(receipts, s.slug) && s.available)
        const candidates = filter === 'open' ? fresh : fresh.filter(eligible)
        if (!check) search ??= fresh.find((s) => s.search)?.slug
        if (candidates.length) return best(candidates, (s) => Number(!s.known?.method)).slug
        if (++page > pages || page > 41) break
      }
    }
    if (!check && search) return search
    requireChoice(check, 'No fresh study ship found. Stop here or choose a ship by name.')
  }
  throw new ChoiceError(
    'No fresh second-source check found. Stop here or ask the donor to choose another assignment.',
  )
}

export async function choose(args, get, receipts = []) {
  const { ship, target, place, region, share, check } = flags(args, {
    ship: text,
    target: text,
    place: text,
    region: text,
    share: flag,
    check: flag,
  })
  requireChoice(
    [ship, target, place, region].filter(Boolean).length <= 1,
    'Choose only one ship, target, place or region.',
  )
  if (ship) requireChoice(slugOK(ship), 'Use the catalog slug from find NAME.')
  if (check) requireChoice(share, 'A second-source check requires explicit permission to share.')
  if (share) {
    requireChoice(
      !target && !place && !region,
      'Sharing supports the impact study only. Use --share with an optional --ship SLUG.',
    )
    requireChoice(
      !ship || !seen(receipts, ship),
      'Already researched on this device. A fresh reader is needed.',
    )
    const slug =
      check || (!ship && receipts.some((r) => r.slug)) ? await nextReading(ship, get, receipts, check) : ship
    return { target: slug ? 'impact/' + slug : 'impact', share: true }
  }
  if (ship) return { target: 'ship/' + ship }
  if (target) {
    requireChoice(
      target.length <= 160 &&
        /^(?:ship\/[a-z0-9-]+(?:\/[a-z0-9-]+)?|story\/[a-z0-9-]+\/\d{1,2}|(?:place|question)\/[a-z0-9-]+)$/.test(
          target,
        ) &&
        !/[a-f0-9]{32}/.test(target),
      'Use an exact ship, story, question or place target.',
    )
    return { target }
  }
  if (region) return { target: await regional(term(region), get, receipts) }
  if (place) return { target: await nearby(place, get, receipts) }
  return {}
}
