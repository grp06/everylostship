import { namesakes } from './campaign-names.js'
// A read-only reference to one versioned library subject. A name is never
// a relationship between records. Even a hand-picked brief goes through the
// same indexed lookup as the public deck.
import { dbReader, opportunities, bySubject } from './document-index.js'

const valid = /^(?:gap|compare|review|record)-[a-z0-9][a-z0-9-]{0,115}$/
export const library = 'grid-library'
export const questionID = (key) => 'library-' + key
export const link = (key) => '/campaign/' + key

function reader({ env, check }) {
  check(env.DOCUMENT_INDEX?.prepare, 'The document library is unavailable.', 503)
  return dbReader(env.DOCUMENT_INDEX)
}
export const keyFor = (slug) => 'record-' + slug

export async function keyBySlug(ctx, slug) {
  ctx.check(typeof slug === 'string' && valid.test(keyFor(slug)), 'Choose a catalog ID.')
  const c = await reader(ctx).one(
    `SELECT s.slug,o.key FROM subject s LEFT JOIN opportunity o ON o.subject=s.id
   WHERE s.slug=? AND s.kind='catalog'`,
    slug,
  )
  ctx.check(c, 'Catalog subject not found.', 404)
  return c.key || keyFor(slug)
}

export async function fromLibrary(ctx, key) {
  const db = reader(ctx),
    { check } = ctx
  check(typeof key === 'string' && valid.test(key), 'Choose a research question.')
  let job
  if (!key.startsWith('record-')) {
    check(await db.one('SELECT 1 FROM opportunity WHERE key=?', key), 'No such opportunity.', 404)
    job = (await opportunities(db, new URL('https://everylostship.com/api/opportunities/' + key), key))
      .opportunity
  } else {
    const subject = await db.one(
      `SELECT s.id FROM subject s WHERE s.slug=? AND s.kind='catalog'
    AND NOT EXISTS(SELECT 1 FROM opportunity o WHERE o.subject=s.id)`,
      key.slice(7),
    )
    check(subject, 'Use the existing research question for this ship.', 404)
    const known = (await bySubject(db, [subject.id])).found.get(subject.id)
    job = {
      id: key,
      known,
      type: 'original',
      priority: null,
      question: 'What original account describes this ship and the incident?',
      url: known.sources,
    }
  }
  const { known: k } = job
  check(k?.kind === 'catalog' && k.name && k.year, 'Choose a dated catalog record with a vessel name.', 400)
  const cited = k.citations.slice(0, 9).map((c) => ({
    id: c.id,
    title: c.title,
    url: c.url,
    basis: c.basis,
    edition: c.edition,
    collection: c.collection,
    page: c.page?.url,
    number: c.page?.number,
  }))
  return {
    key,
    slug: k.slug,
    vessel: k.name,
    year: k.year || null,
    catalogDate: k.date || null,
    craft: k.craft || null,
    cause: k.cause || null,
    caution: k.status || null,
    focus: job.type,
    priority: job.priority,
    question: job.question,
    readings: k.readings || [],
    existing: cited,
    citationCount: k.citations.length,
    editions: [...new Set(cited.map((c) => c.edition))],
    library: k.sources,
    opportunity: job.url,
    investigate: link(key),
    record: '/wrecks/' + k.slug,
    related: [
      ...(job.compare ? [job.compare.slug] : []),
      ...(k.possibleConnections || []).map((x) => x.slug),
    ].slice(0, 8),
  }
}

// D1 has a separate catalog binding. Read a compact, bounded priority list
// there, never scan the catalog or cache live contributor evidence.
const decks = new WeakMap()
let pinned
export async function priorityDeck(ctx, area) {
  const db = reader(ctx)
  if (area) {
    ctx.check(
      typeof area === 'string' && /^[\p{L}\p{M} .'-]{2,64}$/u.test(area),
      'Choose a broad library area.',
    )
    const rows = await db.all(
      `SELECT DISTINCT o.key,o.type,o.priority FROM interpretation i
   JOIN opportunity o ON o.subject=i.subject JOIN subject s ON s.id=i.subject
   WHERE i.area=? COLLATE NOCASE AND i.role IN ('incident','context','review') AND s.kind='catalog'
    AND s.year IS NOT NULL ORDER BY o.priority,o.id LIMIT 900`,
      area,
    )
    ctx.check(
      rows.length,
      'No dated questions for that library area yet. Use a broader catalog region or choose a specific record.',
      404,
    )
    return rows
  }
  // The release gate pins one immutable edition per Worker release. Request
  // telemetry wraps the database anew on every call. Retain only the last
  // resolved public list, never an I/O promise or any personal routing state.
  const { RELEASE, DOCUMENT_INDEX: binding } = ctx.env
  if (RELEASE && pinned?.release === RELEASE) return pinned.rows
  let deck = decks.get(binding)
  if (!deck) {
    const rows = await db.all(
      `SELECT key,type,priority FROM opportunity WHERE priority='A' AND year IS NOT NULL ORDER BY id LIMIT 1200`,
    )
    deck = Object.freeze(rows.map((row) => Object.freeze(row)))
    if (RELEASE) pinned = { release: RELEASE, rows: deck }
    else decks.set(binding, deck)
  }
  return deck
}

export async function neighbors(ctx, subject) {
  // Show possible namesakes as lookup hints, never as alias assertions or support.
  return namesakes(reader(ctx), subject)
}
