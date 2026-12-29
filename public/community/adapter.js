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
    summary:
      raw.assessment === 'source_changed'
        ? 'The source has changed. This citation needs checking against the original.'
        : text(raw.summary),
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
  async function read(url, signal, owner = false, mime = 'application/json') {
    const res = await request(url, {
      method: 'GET',
      signal,
      credentials: owner ? 'same-origin' : 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      headers: { Accept: mime },
    })
    if (!res.ok || !res.headers.get('content-type')?.includes(mime)) throw new Unavailable(res.status)
    return res
  }
  async function get(path, { cursor, type, area, researcher, category, signal } = {}, owner = false) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries({ cursor, type, area, researcher, category }))
      if (value) {
        requireField(!unsafe.test(value))
        params.set(key, value)
      }
    const res = await read('/api/community/' + path + (params.size ? '?' + params : ''), signal, owner)
    return res.json()
  }
  return {
    async expeditions({ signal, cursor } = {}) {
      const valid = (id) => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)
      const after = valid(cursor) ? '?after=' + cursor : ''
      const raw = await (await read('/api/investigations' + after, signal)).json()
      return {
        nextCursor: valid(raw.next) ? raw.next : null,
        items: project(raw.investigations, (r) => {
          if (!valid(r.id) || r.withdrawn || (r.visibility && !visible(r))) return null
          const count = integer(r.contributions, 1)
          return {
            id: r.id,
            title: text(r.prompt),
            byline: text(r.byline),
            type: 'extension',
            label: 'Expedition',
            status: 'published',
            summary: count + (count === 1 ? ' shared contribution' : ' shared contributions'),
            research: { label: 'View expedition', url: '/discover/shared/' + r.id },
            evidence: [],
          }
        }),
      }
    },
    async findings({ signal } = {}) {
      // The public Atom feed excludes withdrawn clues. Use only text and locally built receipt links.
      const res = await read('/findings.atom', signal, false, 'application/atom+xml')
      const xml = new DOMParser().parseFromString(await res.text(), 'application/xml')
      requireField(xml.documentElement.localName === 'feed')
      return {
        nextCursor: null,
        items: project(Array.from(xml.querySelectorAll('entry')), (row) => {
          const value = (key) => row.querySelector(key)?.textContent
          const id = /^https:\/\/everylostship\.com\/finding\/([0-9a-f]{32})$/.exec(value('id'))?.[1]
          if (!id) return null
          return {
            id,
            title: text(value('title')),
            byline: text(value('author name')?.replace(/^@/, '')),
            timestamp: date(value('updated')),
            type: 'source',
            label: 'Archive clue',
            status: 'published',
            summary: text(value('summary')),
            research: { label: 'Check the evidence', url: '/finding/' + id },
            evidence: [],
          }
        }),
      }
    },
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
        outcomes: project(
          raw.outcomes,
          (r) =>
            r.label !== 'Recognized' && {
              label: text(r.label),
              count: integer(r.count),
              detail: text(r.detail),
            },
        ),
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
