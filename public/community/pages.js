import { examples } from './examples.js'
import { actions, community, statuses, token, types, Unavailable } from './adapter.js'

const api = community()
const main = document.querySelector('main')
const base = '/community.html'
const params = new URLSearchParams(location.search)
const handle = token(params.get('profile'))
const view = params.has('profile')
  ? 'profile'
  : ['expeditions', 'findings', 'me', 'updates'].includes(params.get('view'))
  ? params.get('view')
  : 'activity'
const owner = view === 'me' || view === 'updates'
const profileUrl = (who) => base + '?profile=' + who.handle
const amount = (n) => n.toLocaleString('en-US')
const fmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})
const since = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
function el(tag, cls = '', ...content) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  node.append(...content.filter((c) => c !== null && c !== undefined))
  return node
}
function link(href, label, cls = '') {
  const a = el('a', cls, label)
  a.href = href
  return a
}
function button(label, click, cls = '') {
  const b = el('button', cls, label)
  b.type = 'button'
  b.onclick = click
  return b
}
const drawings = {
  source: 'M6 3h10l3 3v15H6zM15 3v5h4M9 11h7m-7 4h7',
  correction: 'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4M13 20h8',
  identification: 'M9 5a3 3 0 1 0 6 0 3 3 0 0 0-6 0M12 8v13M7 11h10M3 15q1 5 9 6 8-1 9-6l-3 2M3 15l3 2',
  discovery: 'M12 2l2 8 8 2-8 2-2 8-2-8-8-2 8-2zM6 6l2 2m8 8 2 2M6 18l2-2m8-8 2-2',
  challenge: 'M5 21V3q4-2 8 0t7 0v10q-3 2-7 0t-8 0',
  corroboration: 'M3 12l6 6L21 5',
  extension: 'M10 14l4-4m-6 0L5 13a4 4 0 1 0 6 6l3-3m2-2 3-3a4 4 0 1 0-6-6l-3 3',
  book: 'M3 5q5-2 9 1 4-3 9-1v15q-4-2-9 0-4-2-9 0zM12 6v14',
  share: 'M12 15V2m-5 5 5-5 5 5M5 11H3v10h18V11h-2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v2',
  bell: 'M4 17c3-5 0-13 8-13s5 8 8 13zM10 20q2 3 4 0M12 4V2',
}
function icon(key) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', drawings[key])
  svg.append(path)
  return svg
}
function illustration() {
  const boat = el('img')
  boat.src = '/atlas/boat.webp'
  boat.alt = ''
  const sea = el('div', 'sea', boat)
  sea.setAttribute('aria-hidden', 'true')
  return sea
}
function share(who) {
  const url = new URL(profileUrl(who), location.origin).href
  const state = el('span', 'share-state')
  state.setAttribute('role', 'status')
  const action = button(
    'Share profile',
    async () => {
      try {
        if (navigator.share) {
          await navigator.share({ title: who.name + ' · Every Lost Ship', url })
          return
        }
        await navigator.clipboard.writeText(url)
        state.textContent = 'Link copied'
      } catch (e) {
        if (e.name === 'AbortError') return
        const box = el('input')
        box.readOnly = true
        box.setAttribute('aria-label', 'Public profile link')
        box.value = url
        state.replaceChildren(box)
        box.select()
      }
    },
    'primary',
  )
  action.prepend(icon('share'))
  return el('div', 'group', action, state)
}
function banner(kicker, title, subtitle, extra) {
  const top = el('div', 'kicker', owner ? icon('lock') : null, kicker)
  document.title = (owner ? 'My research' : title) + ' · Every Lost Ship'
  return el(
    'section',
    'banner',
    illustration(),
    el('div', 'wrap', top, el('h1', '', title), el('p', 'subtitle', subtitle), extra),
  )
}
function sourceLink(item) {
  const a = link(item.url, item.label, 'evidence')
  a.prepend(icon('book'))
  if (item.url.startsWith('https:')) {
    a.target = '_blank'
    a.rel = 'noreferrer noopener'
    a.append(' ↗')
  }
  return a
}
function researchLink(item) {
  const a = link(item.url, item.label, 'research')
  a.append(icon('arrow'))
  return a
}
function byline(who) {
  return who ? link(profileUrl(who), who.name, 'byline') : el('span', 'anonymous', 'Anonymous')
}
function record(r, notification) {
  const article = el('article', 'record ' + r.type)
  const eyebrow = el('div', 'metadata', notification ? null : el('strong', '', r.label || types[r.type]))
  if (r.timestamp) {
    const time = el('time', '', fmt.format(new Date(r.timestamp)))
    time.dateTime = r.timestamp
    eyebrow.append(time)
  }
  if (r.status !== 'published') eyebrow.append(el('span', 'status ' + r.status, statuses[r.status]))
  else if (r.confidence)
    eyebrow.append(
      el(
        'span',
        'status',
        r.confidence === 'well_supported'
          ? 'Well supported'
          : r.confidence === 'corroborated'
          ? 'Corroborated'
          : 'Reported',
      ),
    )
  const body = el('div', 'record-body')
  if (notification) {
    const reply = el(
      'p',
      'response',
      byline(r.contributor),
      ' ' + actions[notification.action] + ' your research on ' + notification.original.research.label + '.',
    )
    if (notification.unread) reply.prepend(el('span', 'new', 'New'))
    body.append(reply)
  }
  body.append(eyebrow, el('h3', '', link(r.research.url, r.title)), el('p', '', r.summary))
  const links = el(
    'div',
    'links',
    notification ? researchLink({ ...r.research, label: 'Open response' }) : researchLink(r.research),
    ...r.evidence.map(sourceLink),
  )
  if (r.area) links.prepend(el('span', 'location', r.area))
  if (!notification && (r.byline || view === 'activity'))
    links.append(r.byline ? el('span', 'byline', r.byline) : byline(r.contributor))
  body.append(links)
  if (notification) {
    const o = notification.original
    body.append(
      el(
        'details',
        'compare',
        el('summary', '', 'Compare with your contribution'),
        el(
          'div',
          'original',
          el('strong', '', o.title),
          el('p', 'metadata', fmt.format(new Date(o.timestamp)) + ' · ' + statuses[o.status]),
          el('p', '', o.summary),
          el('div', 'links', researchLink(o.research), ...o.evidence.map(sourceLink)),
        ),
      ),
    )
  }
  article.append(el('div', 'stamp', icon(r.type)), body)
  return article
}
function statistics(profile) {
  const stats = el('dl', 'totals')
  for (const [name, label] of [
    ['contributions', 'Contributions'],
    ['ships', 'Ships'],
    ['sources', 'Sources'],
  ]) {
    stats.append(el('div', '', el('dt', '', label), el('dd', '', amount(profile.totals[name]))))
  }
  return stats
}
function sidebar(profile) {
  const side = el('aside', '', el('h2', '', 'Research record'), statistics(profile))
  if (profile.vessels.length)
    side.append(
      el('section', 'vessels', el('h3', '', 'Ships researched'), ...profile.vessels.map(researchLink)),
    )
  if (profile.areas.length)
    side.append(
      el(
        'section',
        'regions',
        el('h3', '', 'Research areas'),
        ...profile.areas.map((area) => link(profileUrl(profile) + '&area=' + encodeURIComponent(area), area)),
      ),
    )
  return side
}
function notice(title, message, action) {
  return el('div', 'notice', el('h2', '', title), el('p', '', message), action)
}
function noResults(filtered) {
  if (filtered)
    return notice(
      'No matching research',
      'Try a different place or contribution type.',
      link(handle ? base + '?profile=' + handle : base, 'Clear filters'),
    )
  if (view === 'updates')
    return notice(
      'No responses yet',
      'New readings, challenges and corrections to your shared work will appear here.',
      link('/atlas.html#logbook', 'Review your expeditions'),
    )
  if (view === 'me')
    return notice(
      'Begin with one question',
      'Send your agent to check a ship or coastline, then share the sources you found.',
      link('/atlas.html', 'Explore the map', 'primary'),
    )
  if (view === 'profile')
    return notice(
      'No public research yet',
      'Only work this contributor has chosen to publish appears here.',
      link(base, 'See recent activity'),
    )
  if (view === 'findings')
    return notice(
      'No archive clues yet',
      'Researchers can share passages here for others to check. In the meantime, explore four cases from the archive.',
      el(
        'div',
        'links',
        link('/case/loss-19831121', 'Dai Lung · A possible match'),
        link('/case/loss-19760712', 'Sleipner · Conflicting dates'),
        link('/wrecks/ss-justicia-1918', 'SS Justicia · Two dates'),
        link('/wrecks/hms-curacoa-1942', 'HMS Curacoa · One collision'),
      ),
    )
  if (view === 'expeditions')
    return notice(
      'No shared expeditions yet',
      'Choose a place to start researching with your agent.',
      link('/atlas.html', 'Explore the map'),
    )
  return notice(
    'No public contributions yet',
    'Start with a question that interests you.',
    link('/investigations/', 'Browse investigations', 'primary'),
  )
}
function problem(e) {
  if (owner && (e.status === 401 || e.status === 403))
    return notice(
      'Sign in to see your research',
      'Open My logbook in the atlas to sign in. Then return here to review your contributions.',
      link('/atlas.html#logbook', 'Open my logbook', 'primary'),
    )
  if (view === 'profile' && [404, 410].includes(e.status))
    return notice(
      'Profile unavailable',
      'This researcher may no longer share a public profile.',
      link(base, 'Recent activity'),
    )
  return notice(
    'Research unavailable',
    'We couldn’t load this record. Please try again.',
    button('Try again', () => load(), 'primary'),
  )
}

function choose(name, label, options, value) {
  const select = el('select')
  select.setAttribute('aria-label', label)
  select.name = name
  select.append(new Option(label, ''))
  for (const [key, title] of Object.entries(options)) select.append(new Option(title, key))
  select.value = value || ''
  select.onchange = () => {
    const url = new URL(location.href)
    if (select.value) url.searchParams.set(name, select.value)
    else url.searchParams.delete(name)
    location.assign(url)
  }
  return select
}
function filters(data, q) {
  const row = el(
    'div',
    'filters',
    choose('type', 'All contributions', types, q.type),
    choose('area', 'All areas', Object.fromEntries(data.areas.map((a) => [a, a])), q.area),
  )
  if (!handle)
    row.append(
      choose(
        'researcher',
        'All researchers',
        Object.fromEntries(data.researchers.map((p) => [p.handle, p.name])),
        q.researcher,
      ),
    )
  if (q.area || q.type || q.researcher)
    row.append(link(handle ? base + '?profile=' + handle : base, 'Clear', 'clear'))
  const panel = el('details', 'filter-panel', el('summary', '', 'Filter contributions'), row)
  panel.open = !!(q.area || q.type || q.researcher)
  return panel
}
function communityViews() {
  const nav = el('nav', 'personal')
  nav.setAttribute('aria-label', 'Public contributions')
  for (const [key, title] of [
    ['activity', 'Recent'],
    ['expeditions', 'Expeditions'],
    ['findings', 'Archive clues'],
  ]) {
    const tab = link(key === 'activity' ? base : base + '?view=' + key, title)
    if (view === key) tab.setAttribute('aria-current', 'page')
    nav.append(tab)
  }
  return nav
}
function highlights() {
  return el(
    'section',
    'wrap highlights',
    el('h2', 'sr', 'Examples from the archive study'),
    ...examples.map((item) => {
      const source = sourceLink({ url: item.source, label: item.publisher })
      return el(
        'div',
        'story',
        el('div', 'kicker', item.name + ' · ' + item.status),
        el('h3', '', link(item.href, item.title)),
        el('p', '', item.evidence),
        el('p', '', item.uncertainty),
        el('div', 'links', link(item.href, 'Ship record →'), source),
      )
    }),
  )
}
function archiveLinks() {
  return el(
    'div',
    'links archive-links',
    link('/proposals', 'Proposed losses'),
    link('/comparisons', 'Compare archives'),
    link('/research', 'Archive investigations'),
    link('/experiment', 'Blind study'),
    link('/findings.atom', 'Subscribe to findings'),
  )
}
// Returning from an archive tab must re-check visibility. Keep a reading position
// in memory, never the old text or links. Reopen just that page even in a long history.
const positions = new WeakMap()
let bookmark
function remember() {
  const focused = document.activeElement?.closest('.record')
  const current =
    focused ||
    Array.from(main.querySelectorAll('.record')).find((node) => {
      const rect = node.getBoundingClientRect()
      return rect.bottom > 0 && rect.top < innerHeight
    })
  if (!current) return
  const top = current.getBoundingClientRect().top
  if (top >= innerHeight || current.getBoundingClientRect().bottom < 0) return
  bookmark = { ...positions.get(current), top, expanded: !!current.querySelector('details[open]') }
}
function timeline(data, read, q, signal, resume) {
  const list = el('div', 'timeline')
  const controls = el('div', 'more')
  const announcement = el('div', 'sr')
  announcement.setAttribute('role', 'status')
  const seen = new Set(),
    cursors = new Set()
  function append(page, focus = false, from) {
    let first
    for (const item of page.items) {
      const id = item.id
      if (seen.has(id)) continue
      seen.add(id)
      const node = view === 'updates' ? record(item.response, item) : record(item)
      positions.set(node, { id, cursor: from })
      if (resume?.id === id && !focus) {
        const detail = node.querySelector('details')
        if (detail) detail.open = resume.expanded
      }
      list.append(node)
      first ??= node
    }
    controls.replaceChildren()
    const cursor = page.nextCursor
    if (cursor && !cursors.has(cursor)) {
      const more = button(
        'Load more',
        async () => {
          more.disabled = true
          more.textContent = 'Loading…'
          try {
            const page = await read({ ...q, signal, cursor })
            if (signal.aborted) return
            cursors.add(cursor)
            append(page, true, cursor)
          } catch (e) {
            if (signal.aborted) return
            if ([401, 403, 404, 410].includes(e.status)) {
              document.title = 'Findings · Every Lost Ship'
              main.replaceChildren(el('div', 'wrap message', problem(e)))
              return
            }
            more.disabled = false
            more.textContent = 'Couldn’t load more. Retry'
          }
        },
        'outline',
      )
      controls.append(more)
    } else if (!seen.size) controls.append(noResults(q.area || q.type || q.researcher))
    if (focus) {
      announcement.textContent = amount(seen.size) + ' entries shown'
      const target = first || controls.firstElementChild || announcement
      if (!target.matches('button')) target.tabIndex = -1
      target.focus({ preventScroll: true })
    }
  }
  if (resume?.cursor) cursors.add(resume.cursor)
  append(data, false, resume?.cursor)
  const newest = resume?.cursor
    ? link(location.pathname + location.search, 'Show from the beginning ↑', 'text-link')
    : null
  return el('div', '', newest, list, controls, announcement)
}
function personal(me) {
  const nav = el('nav', 'personal')
  nav.setAttribute('aria-label', 'My research')
  const history = link(base + '?view=me', 'Contributions')
  const replies = link(base + '?view=updates', 'Responses')
  replies.prepend(icon('bell'))
  if (me.unread) replies.append(el('span', 'badge', amount(me.unread) + ' new'))
  ;(view === 'me' ? history : replies).setAttribute('aria-current', 'page')
  nav.append(history, replies)
  const side = el('aside', '')
  if (me.profile) side.append(el('h2', '', 'Research record'), statistics(me.profile))
  if (me.outcomes.length)
    side.append(
      el(
        'section',
        '',
        el('h3', '', 'Submissions'),
        ...me.outcomes.map((r) =>
          el('div', 'outcome', el('strong', '', amount(r.count) + ' ' + r.label), el('p', '', r.detail)),
        ),
        link('/atlas.html#logbook', 'Review in my logbook →'),
      ),
    )
  if (me.next.length)
    side.append(el('section', 'vessels', el('h3', '', 'Investigate next'), ...me.next.map(researchLink)))
  return { nav, side: side.childElementCount ? side : null }
}
let active
async function load(resume) {
  active?.abort()
  active = new AbortController()
  const { signal } = active
  document.title = 'Findings · Every Lost Ship'
  main.replaceChildren(el('p', 'wrap message', 'Opening the research record…'))
  main.setAttribute('aria-busy', 'true')
  let featured
  try {
    const q = {}
    const cursor = resume?.cursor
    let read, head, side, data, heading, totals, jumpLabel
    if (owner) {
      const me = await api.me({ signal, cursor: view === 'me' ? cursor : null })
      if (signal.aborted) return
      const personalPage = personal(me)
      side = personalPage.side
      jumpLabel = me.outcomes.length
        ? 'Review submissions ↓'
        : me.next.length
        ? 'Investigate next ↓'
        : 'Research record ↓'
      heading = el(
        'div',
        '',
        personalPage.nav,
        el('h2', 'sr', view === 'me' ? 'My contributions' : 'Research responses'),
      )
      const fetchPage = view === 'updates' ? api.notifications : api.me
      read = (opts) => fetchPage({ ...opts, handle: me.profile?.handle })
      data = view === 'updates' ? await read({ signal, cursor }) : me
      head = banner(
        'Private logbook',
        'My research',
        me.profile
          ? 'Your published work and the research it inspired.'
          : 'Your expeditions start in the atlas.',
        me.profile ? link(profileUrl(me.profile), 'View public profile →', 'text-link') : null,
      )
    } else if (view === 'expeditions' || view === 'findings') {
      read = view === 'expeditions' ? api.expeditions : api.findings
      data = await read({ signal, cursor: cursor || params.get('after') })
    } else {
      if (view === 'profile' && !handle) throw new Unavailable(404)
      q.type = Object.hasOwn(types, params.get('type')) ? params.get('type') : ''
      q.area = params.get('area')?.slice(0, 120) || ''
      if (!handle) q.researcher = token(params.get('researcher'))
      if (view === 'activity' && !q.area && !q.type && !q.researcher) {
        // The archive examples can be read while the live feed loads, or if it is offline.
        featured = el(
          'div',
          '',
          banner(
            'From our archive study',
            'Findings',
            'A rescue, a collision and a disputed route. See which questions the original accounts can answer.',
            link('#shared', 'Jump to recent contributions ↓', 'text-link'),
          ),
          highlights(),
        )
        main.prepend(featured)
      }
      read = handle ? (opts) => api.history(handle, opts) : api.activity
      const [info, feed] = await Promise.all([
        handle ? api.profile(handle, { signal }) : null,
        read({ ...q, signal, cursor }),
      ])
      data = feed
      if (info) {
        head = banner(
          'Researcher profile',
          info.name,
          'Contributing since ' + since.format(new Date(info.joined)),
          share(info),
        )
        side = sidebar(info)
        totals = info.totals
        heading = el('div', '', el('h2', '', 'Research history'), filters(data, q))
      }
    }
    if (!owner && !handle) {
      head = featured || banner(
        'Community research',
        'Findings',
        'Explore the sources and questions that researchers have shared.',
      )
      const label = {
        activity: 'Recent contributions',
        expeditions: 'Shared expeditions',
        findings: 'Archive clues',
      }
      heading = el(
        'div',
        '',
        el('h2', '', label[view]),
        el('p', 'feed-note', 'Researchers share leads here. Check the sources before drawing a conclusion.'),
        communityViews(),
        view === 'activity' ? filters(data, q) : null,
      )
      heading.id = 'shared'
    }
    if (signal.aborted) return
    if (side?.childElementCount && (handle || owner)) {
      side.id = 'record'
      side.tabIndex = -1
      const label = totals
        ? amount(totals.contributions) +
          (totals.contributions === 1 ? ' contribution' : ' contributions') +
          ' · ' +
          amount(totals.sources) +
          (totals.sources === 1 ? ' source ↓' : ' sources ↓')
        : jumpLabel
      const jump = link('#record', label, 'jump')
      head.querySelector('.wrap').append(jump)
      side.append(link('#main', 'Back to top ↑', 'jump'))
    }
    main.replaceChildren(
      head,
      el(
        'div',
        'wrap layout' + (side ? '' : ' single'),
        el(
          'section',
          'entries',
          heading,
          timeline(data, read, q, signal, resume),
          view === 'findings' ? archiveLinks() : null,
        ),
        side,
      ),
    )
    if (featured && !resume && location.hash === '#shared') heading.scrollIntoView()
    if (resume) {
      const row = Array.from(main.querySelectorAll('.record')).find(
        (node) => positions.get(node)?.id === resume.id,
      )
      if (row) window.scrollBy(0, row.getBoundingClientRect().top - resume.top)
    }
  } catch (e) {
    if (signal.aborted) return
    const message = el('div', 'wrap message', problem(e))
    if (featured) message.id = 'shared'
    main.replaceChildren(...(featured ? [featured] : []), message)
  } finally {
    if (!signal.aborted) main.removeAttribute('aria-busy')
  }
}
function clear() {
  remember()
  active?.abort()
  document.title = 'Findings · Every Lost Ship'
  main.replaceChildren()
}
function refresh() {
  if (!active?.signal.aborted || document.hidden) return
  const resume = bookmark
  bookmark = null
  load(resume)
}
window.addEventListener('pagehide', clear)
window.addEventListener('pageshow', (e) => {
  if (e.persisted) refresh()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clear()
  else refresh()
})
load()
