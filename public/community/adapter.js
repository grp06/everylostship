// Community API. Project the allowed fields before returning data to the page.
export const types = {
  source: 'Source found',
  identification: 'Identification',
  correction: 'Correction',
  discovery: 'Discovery',
  corroboration: 'Corroboration',
  challenge: 'Challenge',
  extension: 'Further research',
}
export const boards = {
  all: 'All research',
  source: 'Sources',
  correction: 'Corrections',
  identification: 'Identifications',
  discovery: 'Discoveries',
  corroboration: 'Corroborations',
  challenge: 'Challenges',
}
export const actions = {
  corroboration: 'corroborated',
  correction: 'corrected',
  challenge: 'challenged',
  extension: 'built on',
}
export const statuses = { published: 'Published', disputed: 'Disputed', corrected: 'Corrected' }

const unsafe = /(?:els_[ap]_|bearer\s|agent_key|access_token|%40|sk-[a-z0-9]{12,}|[\u0000-\u001f]|@)/i
export const token = (value) =>
  typeof value === 'string' &&
  !unsafe.test(value) &&
  !/^\d+$/.test(value) &&
  /^[A-Za-z0-9_-]{1,96}$/.test(value)
    ? value
    : ''
function requireField(value) {
  if (!value) throw Error('Malformed community response')
  return value
}
function text(value) {
  return requireField(
    typeof value === 'string' &&
      value.length <= 1200 &&
      !unsafe.test(value) &&
      !/https?:\/\//i.test(value) &&
      value.trim(),
  )
}
function integer(value, min = 0) {
  requireField(Number.isSafeInteger(value) && value >= min)
  return value
}
function date(value) {
  return requireField(
    typeof value === 'string' &&
      /^\d{4}-\d\d-\d\d(T[\d:.]+Z)?$/.test(value) &&
      Number.isFinite(Date.parse(value)) &&
      value,
  )
}
function project(items, fn) {
  requireField(Array.isArray(items))
  return items.map((x) => fn(x)).filter(Boolean)
}
function visible(raw) {
  return raw?.visibility === 'public' && !raw.withdrawn && raw.status !== 'withdrawn'
}
function person(raw) {
  if (!visible(raw) || raw.anonymous !== false) return null
  return { handle: requireField(token(raw.handle)), name: text(raw.name) }
}
function link(raw, evidence = false) {
  if (!visible(raw)) return null
  const url = raw.url
  if (typeof url !== 'string' || unsafe.test(url)) return null
  // Public reader routes only. No sign-in links, API requests, redirects or query secrets.
  const internal =
    /^\/(?:wrecks\/[a-z0-9-]+|campaign\/(?:gap|compare|review|record)-[a-z0-9][a-z0-9-]{0,115}|discover\/(?:shared|ship|record)\/[a-zA-Z0-9_-]+|discover\/[a-z0-9-]+|discover|library|atlas\.html)(?:#item-[\w-]+)?$/
  const local = internal.test(url)
  if (!local) {
    // The library also cites numeric university repository records.
    const archive = /^https:\/\/docs\.rwu\.edu\/cgi\/viewcontent\.cgi\?article=\d+&context=law_ma_jmlc$/.test(
      url,
    )
    const issue =
      /^https:\/\/(?:www\.)?loc\.gov\/resource\/sn[0-9]{8}\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/ed-[1-9][0-9]?\/?\?sp=[1-9][0-9]{0,3}$/.test(
        url,
      )
    if (
      !evidence ||
      (!issue && !archive && !/^https:\/\/[a-z0-9.-]+\/[\w.%/-]+(?:#(?:page=\d+|[\w-]+))?$/i.test(url))
    )
      return null
    if (/%(?:00|25|2f|40|3f|5c)|\.\.|(?:token|secret|bearer|sk-|els_)/i.test(url)) return null
  }
  try {
    if (unsafe.test(decodeURIComponent(url))) return null
    if (!local) {
      // Internal evidence has to pass the same public route checks even
      // when a producer supplied an absolute URL.
      const target = new URL(url)
      if (/(^|\.)everylostship\.com\.?$/.test(target.hostname)) return null
    }
  } catch {
    return null
  }
  return { label: text(raw.label), url }
}
function entry(raw, handle) {
  if (
    !visible(raw) ||
    !Object.hasOwn(statuses, raw.status) ||
    !Object.hasOwn(types, raw.type) ||
    typeof raw.anonymous !== 'boolean'
  )
    return null
  const contributor = raw.anonymous ? null : person(raw.contributor)
  if (!raw.anonymous && !contributor) return null
  if (handle && contributor?.handle !== handle) return null
  const research = link(raw.research)
  if (!research) return null
  return {
    id: requireField(token(raw.id)),
    title: text(raw.title),
    summary: text(raw.summary),
    type: raw.type,
    contributor,
    status: raw.status,
    ...(raw.evidenceStatus &&
    ['reported', 'corroborated', 'disputed', 'well_supported', 'superseded'].includes(
      raw.evidenceStatus.status,
    )
      ? { confidence: raw.evidenceStatus.status }
      : {}),
    timestamp: date(raw.timestamp),
    area: raw.area ? text(raw.area) : '',
    research,
    evidence: project(raw.evidence, (x) => link(x, true)),
    points: contributor ? integer(raw.points, Number.MIN_SAFE_INTEGER) : null,
    explanation: contributor ? text(raw.explanation) : '',
  }
}
function page(raw, fn) {
  const { nextCursor } = raw
  requireField(
    nextCursor === null || (typeof nextCursor === 'string' && nextCursor.length && nextCursor.length <= 2048),
  )
  return { items: project(raw.items, fn), nextCursor }
}
function profile(raw, handle) {
  const identity = person(raw)
  if (!identity || (handle && handle !== identity.handle)) throw new Unavailable(404)
  const { contributions, ships, sources, points } = raw.totals
  return {
    ...identity,
    joined: date(raw.joined),
    totals: {
      contributions: integer(contributions),
      ships: integer(ships),
      sources: integer(sources),
      points: integer(points, Number.MIN_SAFE_INTEGER),
    },
    areas: project(raw.areas, text),
    vessels: project(raw.vessels, (x) => link(x)),
    milestones: project(
      raw.milestones,
      (x) =>
        visible(x) &&
        Object.hasOwn(types, x.type) && {
          type: x.type,
          label: text(x.label),
          description: text(x.description),
        },
    ),
  }
}
function feed(raw, handle, researcher) {
  return {
    ...page(raw, (r) => entry(r, handle || researcher)),
    areas: project(raw.areas, text),
    researchers: handle ? [] : project(raw.researchers, person),
  }
}
export class Unavailable extends Error {
  constructor(status) {
    super('Community unavailable')
    this.status = status
  }
}
export function community(request = fetch) {
  async function get(path, { cursor, type, area, researcher, category, signal } = {}, owner = false) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries({ cursor, type, area, researcher, category }))
      if (value) {
        requireField(!unsafe.test(value))
        params.set(key, value)
      }
    const res = await request('/api/community/' + path + (params.size ? '?' + params : ''), {
      method: 'GET',
      signal,
      credentials: owner ? 'same-origin' : 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: 'application/json' },
    })
    if (!res.ok || !res.headers.get('content-type')?.includes('application/json'))
      throw new Unavailable(res.status)
    return res.json()
  }
  return {
    async profile(handle, opts) {
      return profile(await get('profile/' + requireField(token(handle)), opts), handle)
    },
    async history(handle, opts) {
      return feed(await get('profile/' + requireField(token(handle)) + '/contributions', opts), handle)
    },
    async activity(opts) {
      return feed(await get('activity', opts), null, opts?.researcher)
    },
    async board(opts) {
      return page(await get('leaderboard', opts), (r) => {
        if (!visible(r) || r.anonymous) return null
        const contributor = person(r.contributor)
        return (
          contributor && {
            contributor,
            rank: integer(r.rank, 1),
            value: integer(r.value),
            unit: text(r.unit),
            featured: entry(r.featured, contributor.handle),
          }
        )
      })
    },
    async me(opts) {
      const raw = await get('me', opts, true)
      const owner = raw.profile ? profile(raw.profile) : null
      if (opts?.handle && opts.handle !== owner?.handle) throw new Unavailable(401)
      return {
        profile: owner,
        unread: owner ? integer(raw.unread) : 0,
        outcomes: project(raw.outcomes, (r) => ({
          label: text(r.label),
          count: integer(r.count),
          detail: text(r.detail),
        })),
        next: project(raw.next, (r) => link(r)),
        ...page(raw, (r) => owner && entry(r, owner.handle)),
      }
    },
    async notifications(opts) {
      if (!token(opts?.handle)) return { items: [], nextCursor: null }
      return page(await get('me/notifications', opts, true), (n) => {
        if (!visible(n) || !Object.hasOwn(actions, n.action)) return null
        const original = entry(n.original, opts?.handle),
          response = entry(n.response)
        return (
          original?.contributor &&
          response &&
          n.action === response.type && {
            id: requireField(token(n.id)),
            action: n.action,
            original,
            response,
            unread: n.unread === true,
          }
        )
      })
    },
  }
}
