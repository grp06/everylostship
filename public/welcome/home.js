const $ = (id) => document.getElementById(id)
function menu(open) {
  $('menu').classList.toggle('open', open)
  $('toggle').setAttribute('aria-expanded', String(open))
  if (open) $('menu').querySelector('a').focus({ preventScroll: true })
}
$('toggle').onclick = () => menu(!$('menu').classList.contains('open'))
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('header') && $('menu').classList.contains('open')) menu(false)
})
document.addEventListener('click', (e) => {
  if (!e.target.closest('#toggle')) menu(false)
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('menu').classList.contains('open')) {
    menu(false)
    $('toggle').focus()
  }
})
// Use the same stories, titles and destinations as the illustrated shelf.
const stories = document.querySelectorAll('.features a')
const controls = document.querySelector('.turn')
let current = 0
function turn(step) {
  current = (current + step + stories.length) % stories.length
  const link = stories[current]
  $('story').href = link.href
  $('story').querySelector('span').textContent = link.querySelector('h3').textContent
}
controls.firstElementChild.onclick = () => turn(-1)
controls.lastElementChild.onclick = () => turn(1)
controls.hidden = false

function openDetails() {
  if (!['#help', '#counts', '#privacy'].includes(location.hash)) return
  $('help').open = true
  const section = $(location.hash.slice(1))
  section.open = true
  section.scrollIntoView()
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
  const timeout = AbortSignal.timeout?.(12000)
  const r = await fetch(path, {
    signal: signal && AbortSignal.any ? AbortSignal.any([signal, timeout]) : signal || timeout,
    cache: 'no-store',
    credentials: 'omit',
  })
  if (!r.ok) throw Error('Unavailable')
  return r.json()
}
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

// Only a back/forward cache restore skips the server’s choice of question.
// Refresh just these cards so a returning guest keeps their search and scroll.
window.addEventListener('pageshow', async (event) => {
  if (!event.persisted) return
  try {
    const response = await fetch(location.pathname, { cache: 'no-store', credentials: 'omit' })
    if (!response.ok) return
    const fresh = new DOMParser().parseFromString(await response.text(), 'text/html')
    for (const selector of ['.ask', '#latest']) {
      const card = fresh.querySelector(selector)
      if (card) document.querySelector(selector).replaceWith(card)
    }
  } catch {
    // Keep the cached cards during a temporary outage.
  }
})
