const $ = (id) => document.getElementById(id)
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
function openDetails() {
  if (location.hash === '#counts' || location.hash === '#privacy') $(location.hash.slice(1)).open = true
}
window.addEventListener('hashchange', openDetails)
openDetails()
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
      link(p, 'start a private search.', '/atlas.html')
    }
  } catch {
    if (!signal.aborted) link(feed, 'Browse the community →', '/community.html')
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
}
const queryForm = $('query')
queryForm.onkeydown = (e) => {
  if (e.key === 'Escape' && results.hasChildNodes()) {
    e.preventDefault()
    clearSearch()
    term.focus()
  } else if (e.key === 'ArrowDown' && e.target === term && results.querySelector('a')) {
    e.preventDefault()
    results.querySelector('a').focus()
  }
}
queryForm.addEventListener('focusout', (e) => {
  if (e.relatedTarget && !queryForm.contains(e.relatedTarget)) clearSearch()
})
document.addEventListener('click', (e) => {
  if (!e.composedPath().includes(queryForm)) clearSearch()
})
term.oninput = () => {
  clearSearch()
  if (term.value.trim().length > 1) waiting = setTimeout(search, 240)
}
queryForm.onsubmit = (e) => {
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
    ['/api/atlas/places', '/api/wrecks'].map((path) => read(path + query, signal)),
  )
  if (signal.aborted) return
  results.replaceChildren()
  for (const p of places.value?.places.slice(0, 4) || []) {
    const url =
      '/atlas.html?' +
      new URLSearchParams({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), radiusKm: 25, place: p.id })
    add(link(results, [p.name, p.admin, p.country].filter(Boolean).join(', '), url), 'span', 'Open map →')
  }
  for (const s of wrecks.value?.items.slice(0, 5) || []) {
    add(
      link(results, [s.name || 'Unnamed vessel', s.year].filter(Boolean).join(' · '), '/wrecks/' + s.slug),
      'span',
      s.region || 'Ship record',
    )
  }
  if (!places.value || !wrecks.value) {
    add(results, 'p', 'Some results are unavailable.')
    const retry = add(results, 'button', 'Try again')
    retry.type = 'button'
    retry.onclick = () => {
      term.focus()
      search()
    }
  } else if (!results.childElementCount) {
    add(results, 'p', 'No matching places or ships. Try a nearby port or a shorter name.')
  }
  link(results, 'Search all ship records →', '/wrecks' + query)
}
