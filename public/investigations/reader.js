const one = (selector) => document.querySelector(selector)
const all = (selector) => [...document.querySelectorAll(selector)]
const fold = (text) =>
  text
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f'’ʻ.]/g, '')
    .trim()
const input = one('.search input')
const region = one('select')
const rows = all('.card, details')
const isShelf = !!one('.grid')
const index = rows.map((row) =>
  fold(isShelf ? row.textContent + ' ' + row.dataset.names : row.querySelector('strong').textContent),
)
const status = one('.results')
const themes = all('.themes button')
let selected = []
for (const button of themes) {
  button.onclick = () => {
    for (const other of themes) other.setAttribute('aria-pressed', String(button === other))
    selected = button.dataset.theme ? button.dataset.theme.split(' ') : []
    filter()
  }
}

function filter() {
  const query = fold(input.value)
  let visible = 0
  rows.forEach((row, i) => {
    row.hidden =
      !index[i].includes(query) ||
      Boolean(region?.value && row.dataset.region !== region.value) ||
      (selected.length > 0 && !selected.includes(row.dataset.story))
    if (row.hidden) return
    visible++
    for (const a of row.querySelectorAll('.matches a'))
      a.hidden = !query || !fold(a.textContent).includes(query)
  })
  status.hidden = !query && !region?.value && !selected.length
  const kind = isShelf ? 'investigation' : 'ship'
  status.textContent = visible
    ? `${visible} ${kind}${visible === 1 ? '' : 's'} found`
    : 'No matches. Try another name or spelling.'
}
input.addEventListener('input', filter)
region?.addEventListener('change', filter)
window.addEventListener('pageshow', filter)

async function copy(button, text, message) {
  try {
    await navigator.clipboard.writeText(text)
    const previous = button.textContent
    button.textContent = message
    button.ariaDisabled = 'true'
    setTimeout(() => {
      button.textContent = previous
      button.removeAttribute('aria-disabled')
    }, 2200)
  } catch {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('aria-label', 'Select and copy this text')
    button.closest('nav, .bio').after(box)
    box.select()
    box.onblur = () => box.remove()
  }
}
function research(event) {
  const button = event.currentTarget
  if (button.ariaDisabled === 'true') return
  const row = button.closest('details')
  const urls = [...row.querySelectorAll('.refs a')].map(
    (a) => document.getElementById(a.hash.slice(1)).querySelector('a').href,
  )
  copy(
    button,
    [
      row.querySelector('strong').textContent + ' · ' + one('.intro .date').textContent,
      row.querySelector('h3').textContent,
      'Check the ship’s identity and distinguish the incident, rescue and publication dates. Look for a source independent of these starting references. Cite a page and explain any conflicting accounts. Leave uncertainty explicit and omit precise sites.',
      ...urls,
      location.origin + location.pathname + '#' + row.id,
    ].join('\n\n'),
    'Brief copied',
  )
}

function sourceViewer(stop) {
  const dialog = one('dialog')
  if (!dialog.showModal) return
  for (const a of all('.refs a'))
    a.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const entry = document.getElementById(a.hash.slice(1))
      event.preventDefault()
      stop()
      one('#reference-heading').textContent = 'Source ' + a.textContent
      one('.reading').replaceChildren(
        ...[...entry.querySelectorAll(':scope > div')].map((node) => node.cloneNode(true)),
      )
      dialog.showModal()
    })
  one('.all-notes').onclick = () => dialog.close()
}

function activateReader() {
  const moments = all('.moment'),
    buttons = all('.steps button')
  const prev = one('.prev'),
    next = one('.next'),
    play = one('.play')
  const areas = all('[data-area]')
  let step = 0,
    timer

  function stop() {
    clearInterval(timer)
    timer = undefined
    play.textContent = '▶ Play'
    play.setAttribute('aria-pressed', 'false')
  }
  function show(i) {
    step = i
    const last = i === moments.length - 1
    if (last) stop()
    buttons.forEach((b, j) => {
      b.setAttribute('aria-pressed', String(i === j))
      b.classList.toggle('past', j < i)
      moments[j].hidden = i !== j
    })
    prev.disabled = i === 0
    next.firstChild.textContent = last ? 'Compare accounts ' : 'Next event '
    const linked = new Set([...moments[i].querySelectorAll('[data-place]')].map((a) => a.dataset.place))
    for (const a of areas) a.classList.toggle('selected', linked.has(a.dataset.area))
  }
  sourceViewer(stop)
  buttons.forEach(
    (b, i) =>
      (b.onclick = () => {
        stop()
        show(i)
      }),
  )
  prev.onclick = () => {
    stop()
    show(step - 1)
  }
  next.onclick = () => {
    stop()
    if (step + 1 < moments.length) show(step + 1)
    else location.hash = 'evidence'
  }
  play.onclick = () => {
    if (timer) return stop()
    if (step === moments.length - 1) show(0)
    play.textContent = 'Ⅱ Pause'
    play.setAttribute('aria-pressed', 'true')
    timer = setInterval(() => show(step + 1), 18000)
  }
  document.addEventListener('visibilitychange', stop)
  new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) stop()
  }).observe(one('.events'))

  for (const link of areas)
    link.onclick = () => {
      input.value = ''
      if (region) region.value = link.dataset.area
      filter()
      stop()
    }
  function reveal() {
    const target = document.getElementById(location.hash.slice(1))
    if (target?.matches('details')) {
      if (target.hidden || input.value || region?.value) {
        input.value = ''
        if (region) region.value = ''
        filter()
      }
      target.open = true
      target.scrollIntoView({ block: 'start' })
      target.querySelector('summary').focus({ preventScroll: true })
    }
    if (target?.matches('.moment')) {
      show(moments.indexOf(target))
      one('.events').scrollIntoView()
    }
    stop()
  }
  window.addEventListener('hashchange', reveal)
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#ship-"]')
    if (link && link.hash === location.hash) reveal()
  })
  for (const b of all('.brief')) b.onclick = research
  one('.share').onclick = () => {
    const text = one('.share span')
    const hash = one('.chapters [aria-current]')?.hash
    const anchor =
      hash === '#timeline'
        ? '#step-' + (step + 1)
        : hash === '#ships' && location.hash.startsWith('#ship-')
          ? location.hash
          : hash || ''
    if (text.ariaDisabled !== 'true') copy(text, location.origin + location.pathname + anchor, 'Copied')
  }
  const links = all('.chapters a')
  const sections = links.map((a) => document.getElementById(a.hash.slice(1)))
  function highlight() {
    const active = sections.findLastIndex((s) => s.getBoundingClientRect().top <= 120)
    links.forEach((a, i) => {
      if (i === active) a.setAttribute('aria-current', 'location')
      else a.removeAttribute('aria-current')
    })
  }
  show(0)
  window.addEventListener('scroll', highlight, { passive: true })
  highlight()
  reveal()
}
if (!isShelf) activateReader()
document.documentElement.classList.add('live')
