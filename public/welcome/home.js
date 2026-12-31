import { mountActions, showChart } from '../donate/card.js'
import { connectPrompt } from '../donate/prompt.js'
import { searches } from './searches.js'

const $ = (id) => document.getElementById(id)
// Keep the same question across a reload while this tab tracks the agent.
mountActions()
const another = $('another')
let disconnect
async function showSearch(index) {
  disconnect?.()
  const search = searches[index]
  showChart(search.id)
  $('select-prompt').hidden = true
  another.setAttribute('aria-disabled', 'true')
  $('actions').hidden = true
  $('message').close()
  $('manual-link').hidden = true
  $('status').textContent = ''
  $('region').textContent = search.region
  $('question').textContent = search.question
  $('context').textContent = search.context
  $('fallback').href = '/donate?target=' + search.id
  try {
    sessionStorage.setItem('els-coast', search.id)
  } catch {
    // Browsers without tab storage can still use the prompt and manual receipt code.
  }
  try {
    disconnect = await connectPrompt(search.id, search)
    $('actions').hidden = false
    $('fallback').hidden = true
  } catch {
    $('fallback').hidden = false
  }
  another.hidden = false
  another.removeAttribute('aria-disabled')
  another.onclick = () => {
    if (!another.hasAttribute('aria-disabled')) showSearch((index + 1) % searches.length)
  }
}
let selected
try {
  selected = sessionStorage.getItem('els-coast')
} catch {}
showSearch(Math.max(0, searches.findIndex(s => s.id === selected)))

const finder = $('finder')
$('lookup').onclick = (event) => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  $('menu').classList.remove('open')
  $('toggle').setAttribute('aria-expanded', 'false')
  finder.showModal()
  $('term').focus()
}
$('dismiss-search').onclick = () => finder.close()
finder.onclose = () => {
  clearSearch()
  if ($('toggle').offsetWidth) $('toggle').focus()
}

function openDetails() {
  if (!['#help', '#counts', '#privacy'].includes(location.hash)) return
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
// Refresh just the featured question so the guest keeps their search and scroll.
window.addEventListener('pageshow', async (event) => {
  if (!event.persisted) return
  try {
    const response = await fetch(location.pathname, { cache: 'no-store', credentials: 'omit' })
    if (!response.ok) return
    const fresh = new DOMParser().parseFromString(await response.text(), 'text/html')
    const card = fresh.querySelector('.ask')
    if (card) document.querySelector('.ask').replaceWith(card)
  } catch {
    // Keep the cached question during a temporary outage.
  }
})
