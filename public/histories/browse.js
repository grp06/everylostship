const byId = id => document.getElementById(id)
const search = byId('search')
const task = byId('task')
const summary = byId('summary')
const results = byId('results')
const random = byId('random')
const params = new URLSearchParams(location.search)
const labels = { lead: 'Featured lead', identity: 'Identity', voyage: 'Voyage', incident: 'Loss' }
const perPage = 20
const number = n => n.toLocaleString('en-US')
const normalize = s => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\d]+/gu, ' ').trim()
const mission = (slug, id) => '/campaign/ship/' + slug + '?mission=' + encodeURIComponent(id)
let ships, matches, taskCount, page

function add(parent, tag, text, href) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (href) node.href = href
  parent.append(node)
  return node
}

function showShip({ slug, name, date, region, ids, lead }) {
  const row = add(results, 'li')
  const detail = add(row, 'div')
  const profile = '/wrecks/' + slug + '#history'
  add(add(detail, 'h2'), 'a', name, profile)
  add(detail, 'small', [date || 'Undated', region].filter(Boolean).join(' · '))
  if (lead && ids.includes('lead') && (!task.value || task.value === 'lead')) {
    add(add(detail, 'p'), 'a', lead, mission(slug, 'lead'))
  }
  const actions = add(row, 'div')
  actions.className = 'research-links'
  if (!ids.length) add(actions, 'a', 'Read history →', profile).className = 'outline'
  for (const id of ids) {
    if (task.value && task.value !== id) continue
    const link = add(actions, 'a', labels[id] || id, mission(slug, id))
    link.className = 'outline ' + id
    link.setAttribute('aria-label', 'Preview task for ' + name + ' · ' + link.textContent)
  }
}

function draw(next = 1) {
  const pages = Math.ceil(matches.length / perPage)
  page = Math.max(1, Math.min(next, pages))
  const start = (page - 1) * perPage
  const rows = matches.slice(start, start + perPage)
  results.replaceChildren()
  rows.forEach(showShip)
  const count = matches.length === 1 ? '1 ship' : `${number(matches.length)} ships`
  const range = pages > 1 ? `${number(start + 1)}–${number(start + rows.length)} of ` : ''
  summary.textContent = matches.length
    ? `${range}${count} · ${number(taskCount)} ${taskCount === 1 ? 'task' : 'tasks'}`
    : 'No ships found. Try a different name, year or task.'
  random.disabled = !taskCount
  byId('clear').hidden = !search.value && !task.value
  byId('pagination').hidden = pages < 2
  byId('prev').disabled = page === 1
  byId('next').disabled = page >= pages
  byId('position').textContent = `Page ${page} of ${pages}`
  const url = new URL(location.href)
  for (const [key, value] of Object.entries({ q: search.value, task: task.value, page: page > 1 && page })) {
    if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  if (location.href !== url.href) history.replaceState(null, '', url)
}

function filter(next = 1) {
  const terms = normalize(search.value).split(' ')
  matches = ships.filter(ship =>
    (!task.value || ship.ids.includes(task.value)) && terms.every(term => ship.key.includes(term)),
  )
  taskCount = task.value ? matches.length : matches.reduce((n, ship) => n + ship.ids.length, 0)
  draw(next)
}

async function openIndex() {
  const response = await fetch('/histories/index.json')
  if (!response.ok) throw new Error('Ship histories unavailable')
  const rows = await response.json()
  ships = rows.map(([slug, name, date, region, ids, lead]) => ({
    slug, name, date, region, ids, lead, key: normalize([name, date, region].join(' ')),
  }))
  const compare = new Intl.Collator('en', { sensitivity: 'base', numeric: true })
  ships.sort((a, b) => Number(!!b.lead) - Number(!!a.lead) || compare.compare(a.name, b.name) || compare.compare(a.date, b.date))
  const total = ships.reduce((n, ship) => n + ship.ids.length, 0)
  byId('totals').textContent = `${number(ships.length)} ships · ${number(total)} tasks`
  search.value = params.get('q') || ''
  if (Object.hasOwn(labels, params.get('task'))) task.value = params.get('task')
  filter(Number.parseInt(params.get('page'), 10) || 1)
  byId('filters').hidden = false
  search.oninput = task.onchange = () => filter()
  byId('clear').onclick = () => {
    search.value = task.value = ''
    filter()
    search.focus()
  }
  for (const [id, delta] of [['next', 1], ['prev', -1]]) {
    byId(id).onclick = () => {
      draw(page + delta)
      summary.focus()
      summary.scrollIntoView()
    }
  }
  random.onclick = () => {
    let pick = Math.floor(Math.random() * taskCount)
    for (const { slug, ids } of matches) {
      const tasks = task.value ? [task.value] : ids
      if (pick < tasks.length) return location.assign(mission(slug, tasks[pick]))
      pick -= tasks.length
    }
  }
}

openIndex().catch(() => {
  summary.textContent = 'Couldn’t load ship histories. '
  add(summary, 'a', 'Try again', location.href).className = 'text'
})
