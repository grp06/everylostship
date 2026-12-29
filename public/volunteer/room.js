import { events, isAnswer, kinds, months, reading } from './fields.js'
import { mountViewer } from './viewer.js'

const desk = document.querySelector('#workspace')
const counts = document.querySelector('#counts')
const fmt = (n) => n.toLocaleString('en-US')
const queues = {
  read: 'All records',
  scan: 'Scanned pages',
  check: 'Check a difficult date',
  record: 'Written accounts',
  local: 'No external scans',
  review: 'Needs another reader',
  daily: 'Daily mystery',
}
const states = {
  pending: 'Waiting for another reading',
  disputed: 'Readings differ',
  agreed: 'Readers agree',
  flagged: 'Held for inspection',
  open: 'Open',
  archived: 'Earlier round',
}
let generation = 0,
  dispose,
  reader,
  skips = [],
  progressRequest = 0

function el(parent, tag, cls, text) {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text != null) node.textContent = text
  parent.append(node)
  return node
}
function link(parent, text, href, cls = '') {
  const a = el(parent, 'a', cls, text)
  a.href = href
  if (href.startsWith('https://')) {
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
  }
  return a
}
function button(parent, text, action, cls = 'plain') {
  const b = el(parent, 'button', cls, text)
  b.type = 'button'
  b.onclick = action
  return b
}
function lead(parent, text) {
  return el(parent, 'p', 'hint', text)
}
function setKey() {
  const key = 'els.volunteer.reader.v1'
  try {
    let value = localStorage.getItem(key)
    if (!/^[a-f0-9]{64}$/.test(value)) {
      value = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('')
      localStorage.setItem(key, value)
    }
    return value
  } catch {
    throw Error(
      'Allow site storage to save and withdraw readings in this browser. You can still browse results.',
    )
  }
}
async function api(path, body) {
  const options = {
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'same-origin',
    signal: AbortSignal.timeout(18000),
  }
  if (body) {
    reader ??= setKey()
    options.method = 'POST'
    options.headers = { Authorization: 'Bearer ' + reader, 'Content-Type': 'application/json' }
    options.body = JSON.stringify(body)
  }
  const response = await fetch('/api/volunteer/' + path, options).catch(() => null)
  const data = await response?.json().catch(() => null)
  if (!data || !response.ok) {
    const err = Error(data?.error || 'Couldn’t reach the reading room. Check your connection and try again.')
    err.status = response?.status
    throw err
  }
  return data
}
async function updateProgress() {
  const request = ++progressRequest
  try {
    const p = await api('progress')
    if (request !== progressRequest) return
    counts.replaceChildren()
    for (const [value, title] of [
      [p.total, 'Records'],
      [p.readings, 'Readings'],
      [p.pending + p.disputed, 'In review'],
      [p.agreed, 'Agreed'],
    ]) {
      const block = el(counts, 'div')
      el(block, 'strong', '', fmt(value))
      el(block, 'span', '', title)
    }
    counts.parentNode.hidden = false
  } catch {
    if (request === progressRequest) counts.parentNode.hidden = true
  }
}

function message(title, detail, label, action) {
  desk.replaceChildren()
  const box = el(desk, 'div', 'message')
  el(box, 'h2', '', title)
  lead(box, detail)
  if (action) button(box, label, action, 'primary')
}
function go(mode) {
  if (location.hash === '#' + mode) load()
  else location.hash = mode
}
function focusOn(node) {
  node.tabIndex = -1
  node.focus({ preventScroll: true })
  const rect = node.getBoundingClientRect()
  if (rect.top < 0 || rect.top > innerHeight * 0.65) node.scrollIntoView({ block: 'start' })
}
function filters(mode, task) {
  const rack = el(desk, 'div', 'rack')
  const label = el(rack, 'label', 'group')
  el(label, 'span', 'label', 'Queue')
  const select = el(label, 'select')
  select.setAttribute('aria-label', 'Reading queue')
  if (mode === 'task') select.add(new Option('Linked record', 'task'))
  for (const [key, v] of Object.entries(queues)) select.add(new Option(v, key))
  select.value = mode
  select.onchange = () => go(select.value)
  if (task) {
    const copy = button(rack, 'Copy record link', async () => {
      const u = new URL('/volunteer/#task=' + task.id, location.origin)
      try {
        await navigator.clipboard.writeText(u.href)
        copy.textContent = 'Link copied'
      } catch {
        copy.replaceWith(link(rack, 'Open record link', u.href, 'text'))
      }
    })
  }
}
const provider = 'Lloyd’s Register Foundation, Heritage & Education Centre via Internet Archive'
function sourcePanel(panel, t, ready) {
  const { year, page, vessel, row, kind } = t
  const ireland = t.source === 'ireland',
    archive = t.source === 'returns'
  const title = ireland
    ? 'Wreck Inventory of Ireland'
    : archive
      ? 'Lloyd’s casualty returns'
      : 'Lloyd’s Register of Shipping'
  const ref = ireland
    ? 'Catalog row ' + fmt(row) + '  ·  ' + year
    : archive
      ? year + '  ·  PDF page ' + page
      : 'Sailing vessels  ·  1905–06  ·  Leaf ' + page
  el(panel, 'div', 'label', ref)
  el(panel, 'h2', '', title)
  const content = el(panel, 'div')
  const details = el(panel, 'details', 'source-info')
  el(details, 'summary', '', 'Source and reuse')
  const credit = el(details, 'p', 'credit')
  if (ireland) {
    el(content, 'blockquote', '', t.excerpt)
    link(
      credit,
      'Wreck Inventory of Ireland',
      'https://data.gov.ie/dataset/national-monuments-service-wreck-inventory-of-ireland',
    )
    credit.append(
      ' © Government of Ireland, National Monuments Service, Department of Housing, Local Government and Heritage. Selected excerpt, spacing normalized. ',
    )
    link(credit, 'CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/')
    ready(true)
    return
  }
  const base = 'https://archive.org/download/HECCR1890/' + year
  const href = archive
    ? base + '.pdf#page=' + page
    : 'https://archive.org/details/' + t.volume + '/page/n' + page
  const src = archive ? base + '/page/n' + (page - 1) + '.jpg' : t.image
  const alt = archive
    ? 'Find ' + vessel + ' on page ' + page + ' of the ' + year + ' return.'
    : 'Column headings and the entry for ' + vessel + ' in the 1905–06 register.'
  dispose = mountViewer(content, { src, href, alt, row, kind, remote: archive, onReady: ready })
  credit.append(provider + '. ')
  if (archive) {
    credit.append('The guide marks an approximate row. ')
    link(credit, 'Terms of use', 'https://heritage.lrfoundation.org.uk/licensing')
  } else {
    credit.append('Cropped heading and row, gaps mark omissions. ')
    link(credit, 'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/')
  }
}

function question(panel, t) {
  const french = t.page % 2 === 1
  const [start, end, tip] = {
    year: [
      'When was ',
      ' built?',
      french
        ? 'Read the four digits under “Quand” in the “Construit” column.'
        : 'Find the four digits under “When” in the “Built” column.',
    ],
    number: [
      'What was ',
      '’s official number?',
      french
        ? 'Look just left of the name under “Numéro Officiel”. Leave out the signal letters.'
        : 'Read “Official No.” just left of the name. Leave out the signal letters.',
    ],
    tons: [
      'What gross tonnage is listed for ',
      '?',
      french
        ? 'Read the top figure under “Total”, to the right of the name.'
        : 'Read the top figure under “Gross”, to the right of the name.',
    ],
    event: [
      'What happened to ',
      ' first?',
      'Choose the earliest event the excerpt describes for this vessel. If it says “sank after a collision”, choose collision.',
    ],
    day: [
      'What date is printed for ',
      '?',
      'Check the full Date cell on the right, including any second line. Ignore dates in the voyage or notes.',
    ],
  }[t.kind]
  el(panel, 'div', 'eyebrow', 'Your reading')
  const title = el(panel, 'h2', '', start)
  title.id = 'question'
  el(title, 'em', 'name', t.vessel)
  title.append(end)
  lead(panel, tip)
}
function answerForm(panel, t, advance) {
  const form = el(panel, 'form')
  const group = el(form, 'fieldset', t.kind === 'event' ? 'choices' : '')
  group.setAttribute('aria-labelledby', 'question')
  const fields = []
  function choice(key, text) {
    const label = el(group, 'label', 'choice')
    const option = el(label, 'input')
    option.type = 'radio'
    option.name = 'choice'
    option.value = key
    option.id = key
    option.onchange = () => {
      for (const input of fields) input.value = ''
    }
    label.append(text)
  }
  function field(node) {
    fields.push(node)
    node.oninput = () => {
      for (const r of group.querySelectorAll('input[type=radio]')) r.checked = false
    }
  }
  if (t.kind === 'day') {
    const dates = el(group, 'div', 'day')
    for (const [label, options] of [
      ['Day', Array.from({ length: 31 }, (_, i) => i + 1)],
      ['Month', months],
    ]) {
      const select = el(dates, 'select')
      select.setAttribute('aria-label', label)
      select.id = label.toLowerCase()
      select.add(new Option(label, ''))
      options.forEach((s, i) => select.add(new Option(s, String(i + 1).padStart(2, '0'))))
      field(select)
    }
    choice('qualified', 'Approximate, before, after or a range')
    choice('blank', 'Blank or a dash')
  } else if (t.kind === 'event') {
    for (const [key, title] of Object.entries(events)) choice(key, title)
  } else {
    el(group, 'label', 'formLabel', kinds[t.kind]).htmlFor = 'value'
    const input = el(group, 'input')
    input.id = 'value'
    input.type = 'text'
    input.autocomplete = 'off'
    input.inputMode = 'numeric'
    input.maxLength = t.kind === 'year' ? 4 : 7
    input.placeholder = t.kind === 'year' ? 'Enter four digits' : 'Enter digits only'
    field(input)
  }
  choice('unclear', 'I can’t tell')
  const note = el(form, 'p', 'error')
  note.setAttribute('role', 'alert')
  const actions = el(form, 'div', 'actions')
  const save = el(actions, 'button', 'primary', 'Save reading')
  save.type = 'submit'
  save.id = 'save'
  const skip = button(actions, 'Skip', () => advance(true))
  skip.id = 'skip'
  el(form, 'p', 'small', 'No account needed. Agreed readings appear publicly without your name.')
  let loaded = false,
    sending = false
  form.onsubmit = async (e) => {
    e.preventDefault()
    if (!loaded || sending) return
    const selected = group.querySelector('input:checked')?.value
    const answer =
      selected || (t.kind === 'day' ? fields[1].value + '-' + fields[0].value : fields[0]?.value.trim())
    if (!isAnswer(t, answer)) {
      note.textContent = {
        event: 'Select an event or “I can’t tell”.',
        day: 'Choose a valid day and month or one of the options below.',
        year: 'Enter a four-digit year no later than ' + t.year + '.',
        tons: 'Enter the gross tonnage in whole digits.',
        number: 'Enter the official number in digits.',
      }[t.kind]
      return
    }
    note.textContent = ''
    sending = group.disabled = save.disabled = skip.disabled = true
    save.textContent = 'Saving…'
    try {
      const receipt = await api('read', { task: t.id, answer })
      if (!panel.isConnected) return
      showSaved(panel, t, receipt, advance)
      updateProgress()
    } catch (err) {
      note.textContent = err.status
        ? err.message
        : 'Couldn’t confirm the save. Retry with the same answer or check My readings.'
      sending = group.disabled = skip.disabled = false
      save.disabled = err.status === 409
      save.textContent = 'Save reading'
    }
  }
  return (ok) => {
    loaded = ok
    save.disabled = group.disabled = !ok || sending
  }
}
function compareDate(date, answer) {
  const [year, month, day] = date.split('-')
  if (!day) {
    const known = month ? months[Number(month) - 1] + ' ' + year : year
    return 'The catalog only gives ' + known + '. A day on the page could narrow a newspaper search.'
  }
  const label = reading('day', date.slice(5)) + ' ' + year
  if (!/^\d{2}-\d{2}$/.test(answer))
    return 'The catalog lists ' + label + '. Keep any uncertainty in the printed record.'
  return date.slice(5) === answer
    ? 'The catalog lists ' + label + '. The month and day match the reading.'
    : 'The catalog lists ' +
        label +
        ', a different date. A grounding, abandonment and final loss can happen on different days.'
}
function explain(panel, t, r, answer) {
  const why = {
    year: 'The year a ship was built can help separate vessels that sailed under the same name.',
    number: 'A ship can change names. Its official number can help trace it through later registers.',
    tons: 'A tonnage figure helps match other reports. Gross and net tonnage are different measures.',
    day: 'A date gives researchers a window to check in shipping news. Stranding and final loss can happen days apart.',
    event:
      'The catalog has no cause label for this record. Separating the first event from what followed helps readers compare accounts.',
  }
  if (r.catalogDate) lead(panel, compareDate(r.catalogDate, answer))
  if (r.followUp) lead(panel, r.followUp.note)
  else if (!r.catalogDate)
    lead(
      panel,
      answer === 'unclear'
        ? 'This tells us the record may need closer inspection. It won’t count toward agreement.'
        : why[t.kind],
    )
  if (r.followUp) link(el(panel, 'p'), r.followUp.label, r.followUp.url, 'text')
  if (r.research) link(el(panel, 'p'), 'Explore the research file →', r.research, 'text')
  if (r.related)
    link(el(panel, 'p'), 'Check the casualty return for ' + t.vessel + ' →', '#task=' + r.related, 'text')
}

function showSaved(panel, t, r, advance) {
  panel.replaceChildren()
  el(panel, 'div', 'eyebrow good', 'Reading saved').setAttribute('role', 'status')
  const heading = el(panel, 'h2', '', t.vessel)
  el(panel, 'p', '', kinds[t.kind] + ' · ' + reading(t.kind, r.answer))
  lead(panel, states[r.status] + '.')
  explain(panel, t, r, r.answer)
  const actions = el(panel, 'div', 'actions')
  button(actions, 'Next record →', () => advance(false), 'primary').id = 'next'
  link(panel, 'View catalog entry', '/wrecks/' + t.slug, 'text')
  focusOn(heading)
}

function showTask(data, mode) {
  const { task: t, closed, seen } = data
  if (!t) {
    if (mode === 'read' && !skips.length) {
      message(
        'You’re caught up',
        'There are no unread records left for you right now.',
        'View community results',
        () => go('results'),
      )
      return
    }
    message(
      mode === 'review' ? 'No records need another reader right now' : 'No more records in this queue',
      'Try another collection or come back later.',
      'Browse all records',
      () => {
        skips = []
        go('read')
      },
    )
    filters(mode)
    return
  }
  const advance = (skip) => {
    if (skip) skips = [...skips, t.id].slice(-32)
    if (mode === 'task' || mode === 'daily') go('read')
    else load()
  }
  filters(mode, t)
  const sheet = el(desk, 'article', 'sheet ' + t.source)
  const left = el(sheet, 'section', 'source')
  const right = el(sheet, 'section', 'panel')
  let ready = () => {}
  if (seen || closed) {
    el(right, 'div', 'eyebrow', seen ? 'Previously read' : 'Review closed')
    el(right, 'h2', '', t.vessel)
    if (data.personal) lead(right, 'Your reading · ' + reading(t.kind, data.personal))
    else if (seen) lead(right, 'You withdrew your reading on this record.')
    if (data.agreed) lead(right, 'Readers agree · ' + kinds[t.kind] + ' · ' + reading(t.kind, data.agreed))
    else if (closed) lead(right, 'This record is on hold for inspection.')
    if (data.agreed || data.personal) explain(right, t, data, data.agreed || data.personal)
    const actions = el(right, 'div', 'actions')
    button(actions, 'Next record →', () => advance(false), 'primary').id = 'next'
    link(right, seen ? 'My readings' : 'View results', seen ? '#history' : '#results', 'text')
    link(el(right, 'p'), 'View catalog entry', '/wrecks/' + t.slug, 'text')
  } else {
    question(right, t)
    ready = answerForm(right, t, advance)
  }
  sourcePanel(left, t, ready)
}
function withdraw(row, item) {
  const controls = el(row, 'div', 'actions')
  function reset() {
    controls.replaceChildren()
    const start = button(controls, 'Withdraw', () => {
      controls.replaceChildren()
      el(controls, 'p', 'small', 'Erase this answer? You won’t be able to submit it again.')
      const confirm = button(
        controls,
        'Confirm withdrawal',
        async () => {
          confirm.disabled = cancel.disabled = true
          try {
            await api('withdraw', { task: item.task })
            if (controls.isConnected) load()
          } catch (err) {
            confirm.disabled = cancel.disabled = false
            error.textContent = err.message
          }
        },
        'secondary',
      )
      const cancel = button(controls, 'Cancel', () => {
        reset().focus()
      })
      const error = el(controls, 'p', 'error')
      error.setAttribute('role', 'alert')
      cancel.focus()
    })
    return start
  }
  reset()
}
function ledger(data, personal, filter, offset, inspecting) {
  const { items, total, next } = data
  const rack = el(desk, 'div', 'rack')
  const base = personal ? 'history' : 'results'
  const root = inspecting ? 'inspect' : base + (filter ? '/' + filter : '')
  if (inspecting) {
    lead(
      rack,
      'Open a record to check the original. Reopen it only if new readers could resolve the disagreement.',
    )
    link(rack, 'Operator dashboard', '/ops', 'text')
  } else if (!personal) {
    const tabs = el(rack, 'div', 'links')
    for (const [key, title] of [
      ['', 'All'],
      ['agreed', 'Agreed'],
      ['differences', 'Date differences'],
      ['flagged', 'Held for inspection'],
    ]) {
      const tab = link(tabs, title, '#results' + (key ? '/' + key : ''))
      if (key === filter) tab.setAttribute('aria-current', 'page')
    }
    link(rack, 'Review a record →', '#review', 'text')
  } else {
    lead(rack, 'Clearing your browser data removes your access to these readings.')
  }
  if (filter === 'differences')
    lead(
      desk,
      'These month and day readings differ from the catalog. Check the original and compare the events each source describes.',
    )
  if (!items.length && offset) {
    message(
      'This page is empty',
      'The list may have changed since you opened it.',
      'Back to the first page',
      () => go(root),
    )
    return
  }
  if (!items.length) {
    const empty = el(desk, 'div', 'message')
    el(
      empty,
      'h2',
      '',
      personal
        ? 'You haven’t saved a reading yet.'
        : filter === 'flagged'
          ? 'No records are on hold.'
          : filter === 'differences'
            ? 'No date differences yet.'
            : 'No results here yet.',
    )
    if (filter !== 'differences')
      lead(
        empty,
        filter === 'flagged'
          ? 'Records with five split readings or three unclear answers appear here.'
          : personal
            ? 'Try reading a single field from a register.'
            : 'The first matching pair of readings will appear here. Open answers stay hidden.',
      )
    link(empty, 'Read a record', '#read', 'primary')
    return
  }
  const list = el(desk, 'div', 'ledger')
  for (const item of items) {
    const row = el(list, 'article', 'row-title')
    const description = el(row, 'div')
    const title = el(description, 'h3')
    link(title, item.vessel + (item.year ? ' · ' + item.year : ''), '#task=' + item.task)
    const answer = item.withdrawn
      ? 'Withdrawn'
      : item.answer
        ? reading(item.kind, item.answer)
        : 'No agreement'
    lead(description, (kinds[item.kind] || 'Record') + ' · ' + answer)
    if (item.catalogDate) {
      const ref = el(description, 'p', 'small')
      link(
        ref,
        'Catalog gives ' + reading('day', item.catalogDate.slice(5)) + ' ' + item.catalogDate.slice(0, 4),
        '/wrecks/' + item.task.slice(4),
        'text',
      )
    }
    const stats = el(row, 'div')
    el(stats, 'div', item.status === 'agreed' ? 'good' : '', states[item.status])
    if (!item.archived)
      el(stats, 'p', 'small', item.readings + (item.readings === 1 ? ' reading' : ' readings'))
    if (personal && !item.withdrawn) withdraw(row, item)
    if (inspecting) inspection(row, item)
  }
  const pages = el(desk, 'div', 'pages')
  if (offset) link(pages, '← Previous', '#' + root + '?offset=' + Math.max(0, offset - 20), 'text')
  lead(pages, fmt(offset + 1) + '–' + fmt(offset + items.length) + ' of ' + fmt(total))
  if (next) link(pages, 'Next →', '#' + root + '?offset=' + next, 'text')
}

async function load() {
  const request = ++generation
  dispose?.()
  dispose = null
  const [part, query] = location.hash.slice(1).split('?')
  const task = part.startsWith('task=') ? part.slice(5) : ''
  const [view, sectionFilter = ''] = part.split('/')
  const inspecting = view === 'inspect'
  const filter = inspecting ? 'flagged' : sectionFilter
  const mode = inspecting
    ? 'results'
    : task
      ? 'task'
      : ['results', 'history', ...Object.keys(queues)].includes(view)
        ? view
        : 'read'
  const [title, desc] = inspecting
    ? ['Held readings', 'Inspect contested records and send them to fresh readers.']
    : {
        results: ['Community results', 'See where readers agree and which records still need inspection.'],
        history: ['My readings', 'Your private list of readings saved in this browser.'],
        daily: ['Daily mystery', 'Everyone gets the same record today. A new one arrives at midnight UTC.'],
        check: [
          'Check a difficult date',
          'The scan trial left a gap or a conflict here. Read the page before comparing dates.',
        ],
        review: ['A second look', 'Read a record someone else has checked. Their answer stays hidden.'],
      }[mode] || ['The reading room', 'Help researchers trace a ship’s story, one line at a time.']
  document.querySelector('#heading').textContent = title
  document.querySelector('#dek').textContent = desc
  document.title = title + ' · Every Lost Ship'
  const section = ['history', 'results', 'daily'].includes(mode) ? mode : 'read'
  for (const a of document.querySelectorAll('nav a')) {
    if (a.dataset.nav === section) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  }
  desk.replaceChildren()
  el(desk, 'p', 'hint', 'Opening the archive…').setAttribute('role', 'status')
  updateProgress()
  try {
    const personal = mode === 'history'
    const offset = Number(new URLSearchParams(query).get('offset') || 0)
    const params = new URLSearchParams({ offset })
    if (filter) params.set('status', filter)
    const data = await (personal
      ? api('history', { offset })
      : mode === 'results'
        ? api('results?' + params)
        : api('next', task ? { task } : { mode: mode === 'read' ? 'any' : mode, skip: skips }))
    if (request !== generation) return
    desk.replaceChildren()
    if (personal || mode === 'results') ledger(data, personal, filter, offset, inspecting)
    else showTask(data, mode)
    if (request > 1) focusOn(desk)
  } catch (e) {
    if (request !== generation) return
    message('Couldn’t open this record', e.message, 'Try again', load)
    link(el(desk, 'p'), 'Back to all records', '#read', 'text')
  }
}
window.addEventListener('hashchange', load)
window.addEventListener('pageshow', (e) => {
  if (e.persisted) load()
})
document.querySelector('.bypass').onclick = (e) => {
  e.preventDefault()
  focusOn(desk)
}
load()

// The hash selects the inspection view only. The existing operator session
// gate protects both the revision lookup and the atomic decision.
function inspection(row, item) {
  const controls = el(row, 'div', 'actions')
  const status = el(controls, 'p', 'small')
  status.setAttribute('role', 'status')
  const open = button(
    controls,
    'Reopen for review',
    async () => {
      open.disabled = true
      try {
        const response = await fetch('/api/ops/volunteer?task=' + encodeURIComponent(item.task), {
          cache: 'no-store',
          redirect: 'error',
        })
        if (!response.ok) throw Error('An operator session is required.')
        const { task, revision, status: state } = await response.json()
        if (task !== item.task || state !== 'flagged')
          throw Error('This record is no longer on hold. Refresh the list.')
        open.hidden = true
        status.textContent = 'Archive this round and ask new readers? Current readings will no longer count.'
        const confirm = button(
          controls,
          'Confirm reopening',
          async () => {
            confirm.disabled = cancel.disabled = true
            try {
              const saved = await fetch('/api/ops/volunteer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                redirect: 'error',
                referrerPolicy: 'same-origin',
                body: JSON.stringify({ task, revision, decision: 'reopen' }),
              })
              if (!saved.ok) throw Error()
              if (controls.isConnected) load()
            } catch {
              status.textContent = 'Couldn’t confirm the change. Refresh the list before trying again.'
              button(controls, 'Refresh list', load)
              confirm.remove()
              cancel.remove()
            }
          },
          'secondary',
        )
        const cancel = button(controls, 'Cancel', () => {
          status.textContent = ''
          confirm.remove()
          cancel.remove()
          open.hidden = open.disabled = false
          open.focus()
        })
        cancel.focus()
      } catch (e) {
        status.textContent = e.message
        open.disabled = false
      }
    },
    'secondary',
  )
}
