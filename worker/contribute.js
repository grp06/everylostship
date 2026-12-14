import { recognition, claimJoin, replay, methods } from './history.js'
import { brief, investigations, leads, reviewed } from './questions.js'
import redirects from '../catalog/redirects.json' with { type: 'json' }
import { cases, missions, paths, studies } from '../public/cases.js'
import { normalize, safeValue } from './evidence.js'
import { features, fold, record, search } from './library.js'
import { regions } from '../public/contribution-data.js'

const query = (env, sql, ...values) => env.DB.prepare(sql).bind(...values)
export async function getProposal(env, id) {
  return (await query(env, 'SELECT * FROM proposals WHERE id=?', id.replace(/^p:/, '')).first()) || null
}
export async function listProposals(env, page = 1) {
  const { results } = await query(
    env,
    'SELECT * FROM proposals ORDER BY finished DESC, id LIMIT 25 OFFSET ?',
    (page - 1) * 24,
  ).all()
  return { items: results.slice(0, 24), more: results.length > 24, page }
}
export const hrefFor = (ship) =>
  ship.startsWith('w:')
    ? '/wrecks/' + ship.slice(2)
    : ship.startsWith('p:')
      ? '/proposals/' + ship.slice(2)
      : '/case/' + ship
export const catalogShip = (ship) =>
  typeof ship === 'string' && /^(?:w:[a-z0-9-]{1,180}|p:[a-f0-9]{32})$/.test(ship)
const bareName = (name) =>
  fold(name)
    .replace(/ (?:ss|rms|hms|hmt|sv|mv|uss)$/, '')
    .trim()
const identity = (name) => bareName(name).replaceAll(' ', '')
function proposalID(name, year, digest) {
  return digest(identity(name) + '/' + year).then((hash) => 'p:' + hash.slice(0, 32))
}
export async function proposalsFor(env, name, year, digest) {
  const id = await proposalID(name, year, digest)
  const [found, proposed] = await Promise.all([
    search(env, { q: bareName(name), year, limit: 10 }),
    getProposal(env, id),
  ])
  const rows = found.items.map(({ slug, name, year }) => ({ ship: 'w:' + slug, name, year }))
  if (proposed) rows.unshift({ ship: proposed.ship, name: proposed.name, year: proposed.year })
  return rows.map((x) => ({
    ...x,
    href: hrefFor(x.ship),
    exact: x.ship === id || (x.year === year && identity(x.name) === identity(name)),
  }))
}
export async function subject(env, ship) {
  if (!catalogShip(ship)) {
    const c = cases.find((c) => c.id === ship)
    if (!c) return null
    return {
      ...c,
      topic: c.date ? 'identity' : 'connection',
      anchors: [
        ...missions.find((m) => m.ship === ship).anchors,
        ...(studies[ship] ? [studies[ship].candidate] : []),
      ],
    }
  }
  const proposal = ship.startsWith('p:')
  if (Object.hasOwn(redirects, ship.slice(2))) return null
  const row = proposal ? await getProposal(env, ship) : await record(env, ship.slice(2))
  if (!row) return null
  const d = proposal ? {} : JSON.parse(row.detail)
  const others = await Promise.all(
    (d.possible || []).map(async (id) => {
      const match = await record(env, id)
      return { source: match ? JSON.parse(match.detail).sources[0] : null }
    }),
  )
  return asSubject(ship, row, d, others)
}
function asSubject(ship, row, extra, others = []) {
  const proposal = ship.startsWith('p:')
  const { name, year } = row
  const region = row.region === 'French waters' ? 'France' : row.region
  const { question: title, topic } = proposal
    ? { question: 'Can an independent account confirm what happened?' }
    : brief(row, extra, others)
  const lead = leads.get(row.slug)
  const trial = investigations.get(row.slug)
  const check = reviewed.get(row.slug)
  const anchors = []
  for (const s of [
    name,
    ...(extra.aliases || []),
    bareName(name),
    ...(row.slug === 'atlantic-conveyor-1982-a502d70b3841' ? ['ACO'] : []),
  ]) {
    if (
      typeof s === 'string' &&
      s.length >= 3 &&
      s.length <= 70 &&
      !/^(?:unknown|unidentified|unnamed|wreck|ship|vessel)\b/i.test(s) &&
      /\p{L}/u.test(s) &&
      !anchors.some((a) => normalize(a) === normalize(s))
    )
      anchors.push(s)
  }
  return {
    id: ship,
    name,
    year,
    region,
    type: row.kind || 'Proposed loss',
    anchors,
    title,
    topic,
    story:
      [lead?.reason, lead?.summary].filter(Boolean).join(' ') ||
      check?.summary ||
      extra.summary ||
      [name, year, region, row.kind].filter(Boolean).join(' · '),
    sources: [
      ...(extra.links || []),
      ...(lead?.links || []),
      ...(trial?.links || []),
      ...(check?.url ? [['Casualty return', check.url]] : []),
    ],
    claims: [],
  }
}
// The curated questions are part of the worker bundle. Looking up a whole
// region should not require a query for every ship in the collection.
const curated = Array.from(features.values(), (f) => asSubject('w:' + f.slug, f, f))
export const regionalSubjects = (area) => curated.filter((c) => !area || c.region === area)

export function tasks(c) {
  return paths.map(([key, lane, brief]) => ({
    id: c.id + ':' + key,
    ship: c.id,
    name: c.name,
    year: c.year,
    region: c.region,
    type: c.type,
    question: c.title,
    topic: c.topic,
    lane,
    brief,
    story: c.story,
    sources: c.sources,
    anchors: c.anchors,
  }))
}

export const bylines = `SELECT n.id,n.ship,n.mission,n.role,n.github,n.alias,n.points,n.starter,n.finished,n.verdict,n.record,n.archive,n.field,n.val,n.anchor,n.gap,n.predecessor,s.name,s.kind,s.linked AS related,${recognition} FROM notebook n LEFT JOIN submission s ON s.id=n.id ${claimJoin}`
export async function entries(env, ship) {
  return (await query(env, bylines + ' WHERE n.ship=? ORDER BY n.finished DESC LIMIT 100', ship).all())
    .results
}

// A form submission follows the same validation, excerpt check and scoring path
// as an agent. Each receives a closed run with no usable agent credential.
export function newLoss(b, check) {
  const name = b.name
  const year =
    typeof b.year === 'number' || (typeof b.year === 'string' && /^\d{4}$/.test(b.year))
      ? Number(b.year)
      : NaN
  check(
    safeValue('vessel', name) &&
      identity(name).length >= 3 &&
      !/^(unknown|unnamed|unidentified|merchant|wreck|steamship|vessel|ship)$/i.test(identity(name)),
    'Enter the vessel name as printed, using letters and spaces.',
  )
  check(
    Number.isInteger(year) && year >= 1500 && year <= new Date().getUTCFullYear(),
    'Enter a year of loss from 1500 to today.',
  )
  return { name, year }
}
export async function manual(env, person, b, { check, clean, sourceURL, digest, data, one }) {
  check(
    typeof b.idempotency === 'string' && /^[a-zA-Z0-9_-]{12,100}$/.test(b.idempotency),
    'Send a unique idempotency key.',
  )
  const id = (await digest(person.id + '/' + b.idempotency)).slice(0, 32)
  const hash = await digest(JSON.stringify(b, Object.keys(b).sort()))
  const prior = await one(
    'SELECT s.payload_hash,e.state,e.ship FROM submission s JOIN evidence e ON e.id=s.id WHERE s.id=?',
    id,
  )
  if (prior) {
    check(
      prior.payload_hash === hash,
      'This receipt belongs to a different submission. Use a fresh key.',
      409,
    )
    return data(await replay(one, id))
  }
  check(b.share === undefined || typeof b.share === 'boolean', 'Invalid sharing preference.')
  const notes = ['collection', 'site'].includes(b.ship)
  const isNew = b.ship === 'new'
  let c
  if (notes) {
    check(!b.share, 'These notes always stay private.')
    c = {
      id: b.ship,
      name: b.ship === 'collection' ? 'Collection suggestion' : 'Private heritage note',
      region: '',
      year: null,
    }
    if (b.ship === 'collection') sourceURL(clean(b, 'url', 12, 850))
    b.verdict = 'lead'
  } else if (isNew) {
    const { name, year } = newLoss(b, check)
    const region = b.region ?? 'Unknown'
    check(regions.includes(region), 'Choose a broad region.')
    const candidates = await proposalsFor(env, name, year, digest)
    if (candidates.some((c) => c.exact))
      return data(
        { error: 'A loss with this name and year is already listed. Check its evidence first.', candidates },
        409,
      )
    c = { id: await proposalID(name, year, digest), name, year, region, sources: [], anchors: [String(year)] }
    Object.assign(b, { verdict: 'lead', field: 'vessel', value: name, anchor: String(year) })
  } else {
    c = await subject(env, b.ship)
    check(c, 'No such case.', 404)
    if (b.verdict === 'inconclusive') {
      check(
        Object.hasOwn(methods, b.attempted) && !b.related && !b.target && !b.field && !b.value,
        'Choose one search method.',
      )
      clean(b, 'reasoning', 15, 1200)
    } else {
      check(['lead', 'supports', 'challenges'].includes(b.verdict), 'Choose the kind of contribution.')
      check(b.field !== 'answer' || c.topic, 'Choose a question on a catalog page.')
      check(safeValue(b.field, b.value), 'Enter a single fact in the expected format.')
    }
  }
  if (b.related != null) {
    const linked =
      !notes &&
      !isNew &&
      catalogShip(b.related) &&
      b.related.startsWith('w:') &&
      b.related !== c.id &&
      (await subject(env, b.related))
    check(linked, 'Choose a different listed ship to link.')
    const passage = ' ' + normalize(clean(b, 'excerpt', 15, 300)) + ' '
    check(
      linked.anchors.some(
        (a) => normalize(a).length >= 3 && /\p{L}/u.test(a) && passage.includes(' ' + normalize(a) + ' '),
      ),
      'The quote must also mention the name of the other ship you want to link.',
    )
  }
  if (b.target != null) {
    check(
      !notes &&
        !isNew &&
        typeof b.target === 'string' &&
        (await one('SELECT id FROM notebook WHERE id=? AND ship=?', b.target, c.id)),
      'That clue is no longer public.',
      409,
    )
  }
  const kind =
    b.verdict === 'inconclusive'
      ? 'attempt'
      : notes || isNew
        ? b.ship
        : b.related
          ? 'link'
          : b.verdict === 'challenges'
            ? 'correction'
            : 'evidence'
  const role = 'manual'
  return {
    body: b,
    task: { ...c, id: c.id + ':manual:' + id, ship: c.id },
    current: { id, role },
    r: { id, person: person.id },
    settings: { share: !!b.share, target: b.target },
    submission: { kind, related: b.related || null, hash, notes },
  }
}
