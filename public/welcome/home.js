const $ = (id) => document.getElementById(id)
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

// The server chooses the next question. If it can't be reached, the static
// homepage still links to a known ship and the last published discovery.
async function featured() {
  const { current, latest } = await read('/api/donate/featured')
  const discovery = $('latest')
  const validId = (value) => typeof value === 'string' && /^[a-z0-9-]+$/.test(value)
  if (latest?.answer && latest.question && latest.name && validId(latest.slug)) {
    discovery.href = '/wrecks/' + latest.slug + '#discoveries'
    discovery.querySelector('small').textContent = latest.name + ' · Resolved'
    discovery.querySelector('h3').textContent = latest.question
    discovery.querySelector('p').textContent = latest.answer
  }

  const source = document.querySelector('.ask .source')
  const help = document.querySelector('.assist a')
  const labels = { open: 'Open question', evidence: 'Evidence found', review: 'Under review' }
  if (current === null) {
    $('stage').textContent = 'Help with research'
    $('mystery').textContent = 'What can you find in the archives?'
    $('clues').textContent = 'Choose a ship on the map or let us suggest a question for your agent.'
    source.href = '/atlas.html'
    source.textContent = 'Explore the map →'
  } else {
    if (!current?.question || !current.detail || !Object.hasOwn(labels, current.state)) return
    if (!validId(current.slug) || !validId(current.mission)) return
    const place = [current.region, current.year].filter(Boolean).join(' · ')
    $('stage').textContent = [labels[current.state], place].filter(Boolean).join('\u00a0 / \u00a0')
    $('mystery').textContent = current.question
    $('clues').textContent = current.detail
    const anchor = current.slug === 'malmi-1979-10ff53a41266' ? '#study' : current.mission === 'length' ? '#discoveries' : '#research'
    source.href = '/wrecks/' + current.slug + anchor
    source.textContent = 'Compare the records →'
    if (current.state === 'open') {
      help.href = '/donate?target=ship/' + current.slug + '/' + current.mission
      help.textContent = 'Help check this with AI →'
      return
    }
  }
  help.href = '/donate'
  help.textContent = 'Try another question →'
}
featured().catch(() => {})
window.addEventListener('pageshow', (event) => {
  if (event.persisted) featured().catch(() => {})
})
