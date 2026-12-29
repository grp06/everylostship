import { normalize } from '../evidence.js'
import { articleURL } from '../open-sources.js'
import { ships } from './questions.js'
import { methods } from './methods.js'

// A private submission may be compared, but cannot be switched to public by
// replaying the request. Only an explicitly scoped impact grant permits this.
export async function observation(task, body, helpers) {
  const { check, digest } = helpers
  check(task?.reading && body.outcome === 'lead', 'This assignment does not accept a reading.')
  const r = body.reading
  const list = task.reading.fields.includes('day')
  check(
    r &&
      typeof r === 'object' &&
      Object.keys(r).length === task.reading.fields.length &&
      typeof r.method === 'string' &&
      Object.hasOwn(methods, r.method),
    'Check the reading fields.',
  )
  if (list) {
    check(
      typeof r.day === 'string' &&
        /^191[4-8]-\d\d-\d\d$/.test(r.day) &&
        r.day.startsWith(String(task.year)) &&
        Number.isFinite(Date.parse(r.day)) &&
        new Date(r.day).toISOString().slice(0, 10) === r.day,
      'Use the listed day as YYYY-MM-DD.',
    )
  }
  check(
    body.share === undefined || body.share === false || (body.share === true && task.reading.canShare),
    'Sharing requires a separate impact grant.',
  )
  check(
    body.tokens === undefined || (Number.isSafeInteger(body.tokens) && body.tokens > 0 && body.tokens <= 1e7),
    'Supply actual metered tokens or omit tokens.',
  )
  // A new document is a private candidate. Never dereference a guest URL
  // or grant it a vote because the donor said the sources were independent.
  if (task.search) {
    const url = articleURL(helpers, body.url)
    check(
      !url.search && !/(^|[.])(naval-history[.]net|histomar[.]net)$/.test(url.hostname),
      'Look for an original account or file unresolved.',
    )
    return {
      slug: task.slug,
      source: 'search',
      method: r.method,
      day: null,
      version: 'candidate',
      matched: 0,
      shared: 0,
      tokens: body.tokens ?? null,
    }
  }
  const source = list ? 'list' : 'check'
  const doc = ships.get(task.slug).sources[source]
  const match =
    body.url === doc.url &&
    (list
      ? (await digest([task.slug, doc.url, r.day, r.method].join('|'))).slice(0, 32) === doc.version
      : r.method === doc.method && (' ' + normalize(body.summary) + ' ').includes(' ' + doc.anchor + ' '))
  return {
    slug: task.slug,
    source,
    method: r.method,
    day: r.day ?? null,
    version: doc.version,
    matched: Number(match),
    shared: Number(body.share === true),
    tokens: body.tokens ?? null,
  }
}

export function saveReading(q, proof, t, value) {
  return q(
    `INSERT INTO impact_readings(receipt,slug,source,method,day,version,matched,shared,tokens,filed)
    SELECT id,?,?,?,?,?,?,?,?,? FROM donation_runs WHERE proof=? AND submitted IS NULL AND expires>?`,
    value.slug,
    value.source,
    value.method,
    value.day,
    value.version,
    value.matched,
    value.shared,
    value.tokens,
    t,
    proof,
    t,
  )
}

export async function withdraw(body, { one, check, digest, data }) {
  const { id, claimCode } = body
  check(
    Object.keys(body).length === 2 &&
      [id, claimCode].every((v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v)),
    'Enter your receipt and private code.',
  )
  const result = await one(
    `UPDATE impact_readings SET hidden=coalesce(hidden,?),reason=coalesce(reason,'withdrawn')
    WHERE receipt=? AND shared=1 AND matched=1
    AND EXISTS (SELECT 1 FROM donation_runs WHERE id=? AND claim_hash=?) RETURNING receipt`,
    Date.now(),
    id,
    id,
    await digest(claimCode),
  )
  check(result, 'Check the receipt and private code.', 403)
  return data({ withdrawn: true })
}
