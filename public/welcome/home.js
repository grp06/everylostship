const $ = (id) => document.getElementById(id)
const track = (name) => window.countVisit?.(name)
const coasts = window.featuredCoasts
let index = 0
function sail(direction) {
  index = (index + direction + coasts.length) % coasts.length
  const [name, chart, lat, lon, radiusKm] = coasts[index]
  $('chart').src = '/welcome/' + chart + '.webp'
  $('coastName').textContent = name
  $('coastName').href = $('explore').href = '/atlas.html?' + new URLSearchParams({ lat, lon, radiusKm })
}
$('next').onclick = () => sail(1)
$('prev').onclick = () => sail(-1)
function menu(open) {
  $('menu').classList.toggle('open', open)
  $('toggle').setAttribute('aria-expanded', String(open))
}
$('toggle').onclick = () => menu(!$('menu').classList.contains('open'))
document.addEventListener('click', (e) => {
  if (!e.target.closest('#toggle')) menu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('menu').classList.contains('open')) {
    menu(false)
    $('toggle').focus()
  }
})
function openCounts() {
  if (location.hash === '#counts') $('counts').open = true
}
window.addEventListener('hashchange', openCounts)
openCounts()
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
  })
}
function add(parent, tag, text) {
  const node = document.createElement(tag)
  node.textContent = text
  parent.append(node)
  return node
}
function link(parent, text, href) {
  const a = add(parent, 'a', text)
  a.href = href
  return a
}
async function read(path, signal) {
  const r = await fetch(path, {
    signal: AbortSignal.any ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : signal,
    cache: 'no-store',
    credentials: 'omit',
  })
  if (!r.ok) throw Error('Unavailable')
  return r.json()
}
let feedRequest
async function community() {
  feedRequest?.abort()
  feedRequest = new AbortController()
  const { signal } = feedRequest,
    feed = $('feed')
  feed.replaceChildren()
  try {
    const { investigations } = await read('/api/welcome/recent', signal)
    if (signal.aborted) return
    for (const item of investigations) {
      const a = link(feed, '', '/discover/shared/' + item.id)
      add(a, 'small', item.byline)
      add(a, 'strong', item.prompt)
      add(a, 'span', item.contributions + ' contribution' + (item.contributions === 1 ? '' : 's') + ' →')
    }
    if (!investigations.length) {
      const p = add(feed, 'p', 'No public findings here yet. Pick a question and ')
      link(p, 'start a private search.', '#cases')
    }
  } catch {
    if (!signal.aborted) link(feed, 'Browse the public logbook →', '/discover/shared')
  }
}
window.addEventListener('pageshow', community)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) community()
})
const term = $('term'),
  results = $('results')
let waiting, searchRequest
function clearSearch() {
  clearTimeout(waiting)
  searchRequest?.abort()
  results.replaceChildren()
  $('example').hidden = false
}
let choosingPlace = false
function lookup(places) {
  choosingPlace = places
  $('placeTip').hidden = !places
  $('searchTitle').textContent = places ? 'Where should we look?' : 'Explore the archive'
  $('query').querySelector('label').textContent = places
    ? 'Search for a town, port or sea'
    : 'Search by place, ship name or year'
  term.placeholder = places ? 'Try Cocoa Beach' : 'Try Cocoa Beach or Malmi'
  $('example').href = places
    ? '/atlas.html?lat=28.32055&lon=-80.60922&radiusKm=25&place=gn-4151441'
    : '/discover/area?lat=28.32&lon=-80.56&radiusKm=25'
  $('lookup').showModal()
  term.focus()
  term.select()
}
$('find').onclick = () => lookup(false)
$('choose').onclick = (e) => {
  e.preventDefault()
  lookup(true)
}
$('lookup').onclose = () => {
  clearSearch()
  term.value = ''
}
term.oninput = () => {
  clearSearch()
  if (term.value.trim().length > 1) waiting = setTimeout(search, 240)
}
$('query').onsubmit = (e) => {
  e.preventDefault()
  search()
}
async function search() {
  clearSearch()
  const q = term.value.trim()
  if (q.length < 2) {
    results.textContent = 'Enter at least two letters or a year.'
    return
  }
  const query = '?q=' + encodeURIComponent(q)
  searchRequest = new AbortController()
  const { signal } = searchRequest
  results.textContent = 'Searching…'
  const [places, wrecks] = await Promise.allSettled(
    (choosingPlace ? ['/api/atlas/places'] : ['/api/atlas/places', '/api/wrecks']).map((path) =>
      read(path + query, signal),
    ),
  )
  if (signal.aborted) return
  results.replaceChildren()
  if (choosingPlace) {
    $('example').hidden = true
    for (const p of places.value?.places.slice(0, 6) || []) {
      const url =
        '/atlas.html?' +
        new URLSearchParams({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), radiusKm: 25, place: p.id })
      add(link(results, [p.name, p.admin, p.country].filter(Boolean).join(', '), url), 'span', 'Open map →')
    }
    if (!places.value) {
      add(results, 'p', 'Place search is unavailable. You can still choose a point on the map.')
      add(results, 'button', 'Try again').onclick = search
    } else if (!results.childElementCount)
      add(results, 'p', 'No matching places. Try a nearby town, or choose a point on the map.')
    link(results, 'Choose on the map →', '/atlas.html')
    return
  }
  for (const p of places.value?.places.slice(0, 3) || []) {
    const url = '/discover/area?' + new URLSearchParams({ lat: p.lat, lon: p.lon, radiusKm: 25 })
    add(link(results, [p.name, p.admin, p.country].filter(Boolean).join(', '), url), 'span', 'Area · 25 km')
  }
  for (const s of wrecks.value?.items.slice(0, 5) || []) {
    const href = s.study ? '/discover/' : '/discover/ship/'
    add(
      link(results, [s.name || 'Unnamed vessel', s.year].filter(Boolean).join(' · '), href + s.slug),
      'span',
      s.study ? 'Investigation' : s.region || 'Record',
    )
  }
  if (!places.value || !wrecks.value)
    add(results, 'p', 'Some results are unavailable. Try the atlas or catalog.')
  else if (!results.childElementCount)
    add(results, 'p', 'No matching places or ships. Try a nearby port or a shorter name.')
  link(results, 'Search all ship records →', '/wrecks' + query)
}
const study = '/discover/malmi-1979-10ff53a41266'
const lesson = $('lesson'),
  move = $('move')
function step(n) {
  $('progress').textContent = 'Malmi · ' + (n + 1) + ' of 3'
  $('stepTitle').textContent = [
    'Where was Malmi going?',
    'Which clue would you follow?',
    'Pass the question on.',
  ][n]
  lesson.replaceChildren()
  move.replaceChildren()
  if (n) add(move, 'button', '← Back').onclick = () => step(n - 1)
  const next =
    n === 2
      ? link(move, 'Read the case →', study)
      : add(move, 'button', n ? 'How to help →' : 'Compare clues →')
  next.className = 'primary'
  if (n !== 2) next.onclick = () => step(n + 1)
  if (!n) {
    add(
      lesson,
      'p',
      'Two sources agree that Malmi sank in the Baltic on 6 December 1979. They disagree about the route.',
    )
    const sources = [
      [
        'Lloyd’s casualty returns',
        'Gdańsk → Koverhar',
        'https://archive.org/download/HECCR1890/1979.pdf#page=53',
      ],
      [
        'Swedish marine agency',
        'Gdynia → Turku',
        'https://www.havochvatten.se/en/facts-and-leisure/environmental-impact/shipwrecks/swams-work-with-shipwrecks/malmi.html',
      ],
    ]
    for (const [name, ports, url] of sources) {
      const p = add(lesson, 'p', '')
      const a = link(p, name + ' ↗', url)
      a.target = '_blank'
      a.rel = 'noopener noreferrer'
      add(p, 'br', '')
      add(p, 'strong', ports)
    }
  } else if (n === 1) {
    add(lesson, 'p', 'Imagine another researcher has already checked both accounts. What could you add?')
    const choices = ['Find the original departure clearance', 'Find another article quoting Lloyd’s'].map(
      (t, i) => {
        const button = add(lesson, 'button', t)
        button.setAttribute('aria-pressed', 'false')
        button.onclick = () => {
          choices.forEach((c) => c.setAttribute('aria-pressed', String(c === button)))
          feedback.textContent = i
            ? 'That article repeats one source. A dated port record could independently confirm the voyage.'
            : 'A strong lead. A dated clearance could name the destination. Check the vessel details to rule out another Malmi.'
          next.disabled = false
        }
        return button
      },
    )
    const feedback = add(lesson, 'p', '')
    feedback.setAttribute('role', 'status')
    next.disabled = true
  } else {
    track('walkthrough_complete')
    add(
      lesson,
      'p',
      'Open the case and select Research this area. On the map, check the question and sign in to create a private prompt.',
    )
    add(
      lesson,
      'p',
      'Paste it into Codex or Claude Code using your own credits. Review the sources in My logbook. Share a useful clue so the next researcher can build on it.',
    )
    link(lesson, 'Explore the map on your own →', '/atlas.html')
  }
  $('tour').scrollTop = 0
  $('stepTitle').focus({ preventScroll: true })
}
for (const a of document.querySelectorAll('[data-tour]'))
  a.onclick = (e) => {
    e.preventDefault()
    track('walkthrough_start')
    $('tour').showModal()
    step(0)
  }
