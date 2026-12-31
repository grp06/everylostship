import { mountActions, showChart } from './card.js'
import { searches, nextCoast } from '../welcome/searches.js'
import { connectPrompt, count } from './prompt.js'

const byId = (id) => document.getElementById(id)
const mine = byId('mine')
const entries = byId('entries')
const receipts = byId('receipts')

const query = new URLSearchParams(location.search)
const profile = byId('profile')
const extended = byId('extended')

const reviewLabel = state => state === 'review' ? 'Under review' : 'Awaiting review'

// Never copy a progress link, an imported query or a fragment into the share URL.
// Reject stale and ambiguous links rather than silently picking another ship.
async function preview() {
  byId('unavailable').hidden = true
  byId('loading').hidden = false
  let task
  let target = query.get('target')
  const automatic = target === 'verify/next'
  const verifying = target?.startsWith('verify/')
  try {
    if (query.has('target') || query.has('mission')) {
      if (query.getAll('target').length !== 1 || target.length > 160 || !/^[a-z0-9-]+(?:\/[a-z0-9-]+)+$/.test(target)) throw Error()
      if (query.has('mission')) {
        const mission = query.get('mission')
        if (query.getAll('mission').length !== 1 || !/^ship\/[^/]+$/.test(target) || !/^[a-z]+$/.test(mission))
          throw Error()
        target += '/' + mission
      }
      const res = await fetch('/api/donate/preview?' + new URLSearchParams({ target }), {
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) throw Error()
      const data = await res.json()
      task = data.task
      if (!task?.name || !task.question || (automatic ? data.target !== target : task.id !== target)) throw Error()
      if (verifying) {
        const context = byId('context')
        context.textContent = [task.kind, task.excludePublishers?.length
          ? 'Find another publisher. Skip ' + task.excludePublishers.join(', ') + ' and their reprints.' : '']
          .filter(Boolean).join(' · ')
        context.hidden = !context.textContent
        const prior = byId('prior')
        prior.textContent = automatic
          ? 'This is a preview. Your agent gets the next available check when it starts.'
          : 'Send the prompt to check this date. Save the receipt and keep the report to request a source check later.'
        prior.hidden = false
      }
      const subject = byId('subject')
      subject.textContent = task.name
      if (task.year) {
        const year = document.createElement('em')
        year.textContent = task.year
        subject.append(' ', year)
      }
      byId('question').textContent = task.question
      const discovery = data.discovery
      if (discovery?.state === 'resolved') {
        const panel = byId('resolved')
        document.querySelector('.intro .eyebrow').textContent = 'Resolved'
        byId('answer').textContent = discovery.answer
        byId('evidence').href = task.profile
        for (const item of discovery.followups) {
          const link = document.createElement('a')
          link.href = '/donate?target=ship/' + discovery.slug + '/' + item.id
          link.textContent = item.question + (item.state === 'evidence' || item.state === 'review'
            ? ' · ' + reviewLabel(item.state) + ' · Check independently →'
            : ' →')
          panel.append(link)
        }
        panel.hidden = false
        return
      }
      if (discovery?.detail) {
        byId('context').textContent = discovery.detail
        byId('context').hidden = false
      }
      if (discovery?.state === 'evidence' || discovery?.state === 'review') {
        byId('prior').textContent = reviewLabel(discovery.state) + ' · Someone sent a lead. Look for an independent source.'
        byId('prior').hidden = false
      }
      if (task.profile) {
        profile.href = task.profile
        profile.textContent = task.profile === '/folio' ? 'Open the reader →' : task.id.startsWith('ship/') ? 'View ship record →'
          : task.id.startsWith('story/') ? 'Read the story →' : 'View on map →'
      }
      byId('method').textContent = task.method
      const sources = byId('sources')
      sources.replaceChildren()
      for (const [label, url] of data.sources || [['Open the starting source', task.source]]) {
        if (!url?.startsWith('https://')) continue
        const link = document.createElement('a')
        link.href = url
        link.target = '_blank'
        link.rel = 'noopener noreferrer'
        link.textContent = label + ' ↗'
        sources.append(link)
      }
      if (!automatic && task.id.startsWith('ship/')) {
        const add = byId('add-clue')
        add.href = '/contribute?ship=' + encodeURIComponent('w:' + task.slug)
        add.hidden = false
      }
      if (data.extended) extended.href = data.extended
    } else {
      byId('question').textContent = 'Take the next open question'
      byId('context').textContent = 'Your agent gets one assignment when it connects. Check a date, find a source or compare two accounts.'
      byId('context').hidden = false
      profile.href = '/wrecks/heathfield-1910-e840d1e83880#discoveries'
      profile.textContent = 'See the example →'
      extended.href = '/atlas.html'
      extended.textContent = 'Choose a ship or place on the map →'
    }
    profile.hidden = !profile.href
    extended.hidden = !extended.href
    mountActions()
    const coastal = searches.find(item => item.id === target)
    if (coastal) {
      showChart(target)
      byId('region').textContent = coastal.region
      byId('subject').textContent = 'Investigate ' + coastal.place
      byId('context').textContent = coastal.context
      byId('context').hidden = false
      byId('another').href = nextCoast(target)
    }
    await connectPrompt(target, task)
    byId('ready').hidden = false
  } catch {
    byId('unavailable').hidden = false
    byId('error').textContent = verifying
      ? 'This check may be taken or closed. Try again later or choose another check on the verification page.'
      : 'Your search hasn’t started. Try again or choose another question.'
    if (verifying) {
      const back = byId('unavailable').querySelector('a')
      back.href = '/verify'
      back.textContent = 'Choose another check →'
    }
  } finally {
    byId('loading').hidden = true
  }
}
byId('retry').onclick = preview
preview()

receipts.hidden = false

// Only request the notes after an explicit click. Discard them on hide,
// including any response still in flight when the donor closed the panel.
function reportControls({ id, name, day, outcome }, signal) {
  const controls = byId('saved-controls').content.firstElementChild.cloneNode(true)
  const toggle = controls.querySelector('.view-report')
  const body = toggle.nextElementSibling
  const panel = controls.querySelector('.saved-report')
  const forget = controls.querySelector('.forget')
  const remove = forget.querySelector('button')
  const message = forget.querySelector('[role=status]')
  let version = 0

  async function post(action) {
    const res = await fetch('/api/donate/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      body: JSON.stringify({ id }),
      signal,
    })
    if (!res.ok) throw Error()
    return res.json()
  }

  toggle.onclick = async () => {
    const current = ++version
    body.hidden = !body.hidden
    toggle.setAttribute('aria-expanded', String(!body.hidden))
    toggle.textContent = body.hidden ? 'View private report' : 'Hide private report'
    if (body.hidden) {
      panel.replaceChildren()
      forget.open = false
      return
    }
    panel.textContent = 'Loading report…'
    try {
      const result = await post('saved')
      if (signal.aborted || current !== version) return
      if (!result.summary || result.outcome !== outcome) throw Error()
      renderPrivateReport(panel, result, { name, question: result.question, day })
      if (result.question) {
        const question = document.createElement('p')
        question.textContent = result.question
        panel.prepend(question)
      }
    } catch {
      if (!signal.aborted && current === version) panel.textContent = 'Couldn’t load this report. Reopen My receipts to try again.'
    }
  }

  remove.onclick = async () => {
    remove.disabled = toggle.disabled = true
    message.textContent = 'Removing access…'
    try {
      const result = await post('forget')
      if (signal.aborted) return
      if (!result.forgotten) throw Error()
      ++version
      controls.textContent = 'Private report removed from your account.'
      controls.tabIndex = -1
      controls.focus()
    } catch {
      if (signal.aborted) return
      remove.disabled = toggle.disabled = false
      message.textContent = 'Couldn’t confirm removal. Reopen My receipts to check.'
    }
  }
  return controls
}

let request
async function showMine(page = 0) {
  if (!mine.open) mine.showModal()
  request?.abort()
  request = new AbortController()
  const { signal } = request
  entries.textContent = 'Checking your account…'
  try {
    const res = await fetch('/api/donate/mine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      body: page ? JSON.stringify({ page }) : '{}',
      signal,
    })
    if (signal.aborted) return
    if (res.status === 401) {
      entries.textContent = 'Sign in to see receipts you’ve claimed. You can still donate without an account.'
      const frame = document.createElement('iframe')
      frame.title = 'Sign in with Google'
      frame.src = '/atlas/login.html'
      window.addEventListener(
        'message',
        (e) => {
          if (e.origin === location.origin && e.source === frame.contentWindow && e.data === 'atlas-login')
            showMine()
        },
        { signal },
      )
      entries.append(frame)
      return
    }
    if (!res.ok) throw Error()
    const { receipts, more } = await res.json()
    if (signal.aborted) return
    entries.textContent = receipts.length
      ? (page ? 'Past claims' : 'Recent claims')
      : 'No claimed receipts yet. Open a receipt from your agent to claim it with your private code.'
    const list = document.createElement('ul')
    for (const item of receipts) {
      const li = document.createElement('li')
      const link = document.createElement('a')
      link.href = '/donate/receipt/' + item.id
      link.textContent = item.name
      li.append(link, ' · ', item.day, ' · ', item.impact || (item.outcome === 'lead' ? 'Lead submitted' : 'Still open'))
      if (item.keepReport) li.append(reportControls(item, signal))
      list.append(li)
    }
    entries.append(list)
    for (const [label, next] of [['Newer receipts', page - 1], ['Older receipts', more ? page + 1 : -1]]) {
      if (next < 0) continue
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'view-report'
      button.textContent = label
      button.onclick = () => showMine(next)
      entries.append(button)
    }
  } catch {
    if (!signal.aborted) entries.textContent = 'Couldn’t load receipts. Close this window and try again.'
  }
}
receipts.onclick = () => showMine()
mine.onclose = () => {
  request?.abort()
  entries.replaceChildren()
  if (location.hash === '#mine') history.replaceState(null, '', location.pathname + location.search)
}
if (location.hash === '#mine') showMine()
count('landing')

// Keep account history out of the page restored by the browser’s Back button.
window.addEventListener('pagehide', () => {
  request?.abort()
  mine.close()
  entries.replaceChildren()
})
