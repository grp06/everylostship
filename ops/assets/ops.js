const el = (id) => document.getElementById(id)
const make = (tag, text, style) => {
  const n = document.createElement(tag)
  if (text !== undefined) n.textContent = text
  if (style) n.className = style
  return n
}
const fmt = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 3 })
const time = (n) => new Date(n).toLocaleString()
function numbers(id, values) {
  el(id).replaceChildren(
    ...Object.entries(values).map(([label, value]) => {
      const box = make('div', label)
      box.prepend(make('strong', fmt(value)))
      return box
    }),
  )
}
function row(title, description, ...buttons) {
  const r = make('div', undefined, 'row'),
    info = make('div')
  info.append(make('strong', title), make('div', description, 'muted'))
  r.append(info, ...buttons)
  return r
}
function list(id, items, render) {
  el(id).replaceChildren(...(items.length ? items.map(render) : [make('p', 'No records yet.', 'muted')]))
}
function button(label, action, kind, target, message) {
  const btn = make('button', label)
  btn.onclick = () => {
    const value = typeof target === 'function' ? target() : target
    el('title').textContent = label + '?'
    el('explain').textContent = message + ' (' + value + ')'
    el('reason').value = ''
    el('error').textContent = ''
    el('confirm').showModal()
    el('confirm').querySelector('form').onsubmit = async (event) => {
      event.preventDefault()
      el('submit').disabled = true
      try {
        const r = await fetch('/api/ops', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, kind, target: value, reason: el('reason').value }),
          redirect: 'error',
        })
        if (!r.ok) throw Error()
        el('confirm').close()
        await refresh()
      } catch {
        el('error').textContent = 'Could not confirm this change. Refresh before trying again.'
      } finally {
        el('submit').disabled = false
      }
    }
  }
  return btn
}
function health(traffic) {
  const sum = (key, data = traffic) => data.reduce((s, r) => s + r[key], 0)
  const count = sum('hits'),
    reads = sum('reads'),
    writes = sum('writes')
  const failures = (data, n) =>
    sum(
      'hits',
      data.filter((r) => Math.floor(r.status / 100) === n),
    )
  const p95 = (data) => {
    let left = 0.95 * sum('hits', data)
    for (const r of [...data].sort((a, b) => a.bucket - b.bucket)) {
      left -= r.hits
      if (left <= 0) return r.bucket === 99999 ? '>5 s' : '≤' + r.bucket + ' ms'
    }
    return '–'
  }
  const estimate = (count * 0.3 + reads * 0.001 + writes) / 1e6
  numbers('health', {
    Requests: count,
    'Server errors': failures(traffic, 5),
    'p95 latency': p95(traffic),
    'Est. usage': estimate > 0 && estimate < 0.01 ? '<$0.01' : '$' + estimate.toFixed(2),
  })
  el('routes').replaceChildren(
    ...[...new Set(traffic.map((r) => r.route))].map((name) => {
      const data = traffic.filter((r) => r.route === name),
        tr = make('tr')
      for (const v of [
        name,
        sum('hits', data),
        failures(data, 4),
        failures(data, 5),
        Math.round(sum('elapsed', data) / sum('hits', data)) + ' ms',
        p95(data),
        sum('cached', data),
      ])
        tr.append(make('td', v))
      return tr
    }),
  )
  el('usage').textContent =
    fmt(reads) +
    ' rows read · ' +
    fmt(writes) +
    ' rows written · ' +
    fmt(sum('cached')) +
    ' catalog cache hits'
}
function render(d) {
  const { events: e, results: m, limits: l } = d
  el('version').textContent = 'OPERATIONS / ' + d.release
  el('status').textContent = 'Updated ' + time(d.now)
  numbers('numbers', {
    Visits: e.landing || 0,
    'Returning browsers': e.return_day || 0,
    'Runs started': m.starts,
    'Runs completed': m.finished,
  })
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(d.now - (6 - i) * 86400000).toISOString().slice(0, 10),
  )
  const maximum = Math.max(1, ...d.trend.map((r) => r.total))
  el('trend').replaceChildren(
    ...days.map((day) => {
      const value = d.trend.find((r) => r.day === day)?.total || 0
      const box = make('div', value),
        bar = make('meter')
      bar.max = maximum
      bar.value = value
      bar.setAttribute('aria-label', day)
      box.append(bar, make('span', day.slice(-2)))
      return box
    }),
  )
  el('activity').replaceChildren(
    ...Object.entries({
      Researchers: m.researchers,
      'Prompts copied': e.prompt_copied || 0,
      'Research submissions': m.saves,
      'Published findings': m.published,
      'Shared investigations · all time': m.shared,
      'Questions with multiple authors · all time': m.collaborations,
    }).map(([label, n]) => row(label, '', make('strong', fmt(n)))),
  )
  health(d.traffic)
  const num = make('input')
  num.type = 'number'
  num.value = l.daily
  num.min = 0
  num.max = d.ceiling
  num.disabled = !d.ceiling
  num.setAttribute('aria-label', 'Daily limit')
  const save = button(
    'Set cap',
    'limit',
    'daily',
    () => num.value,
    'Set the daily provider check limit in UTC',
  )
  save.disabled = !d.ceiling
  el('controls').replaceChildren(
    row(
      l.paused ? 'Research paused' : 'Research open',
      'Reading, signing out and stopping grants stay available.',
      button(
        l.paused ? 'Resume research' : 'Pause research',
        'pause',
        'research',
        l.paused ? '0' : '1',
        l.paused ? 'Allow new submissions and grants' : 'Block new submissions and grants',
      ),
    ),
    row(
      'External source checks',
      d.ceiling
        ? m.checks + ' checks today · Hard ceiling ' + d.ceiling
        : 'Off for staging. No provider key configured.',
      num,
      save,
    ),
  )
  list('content', d.content, (c) =>
    row(
      c.summary || c.kind,
      [c.alias, c.kind, c.id, c.source, time(c.created)].filter(Boolean).join(' · '),
      button(
        'Withdraw',
        'hold',
        c.kind,
        c.id,
        'Remove this contribution from public views and block republication. The private copy remains.',
      ),
    ),
  )
  list('holds', d.holds, (h) =>
    row(
      h.kind,
      h.target,
      button(
        'Lift hold',
        'release',
        h.kind,
        h.target,
        'The author can share again. This will not republish anything.',
      ),
    ),
  )
  list('runs', d.runs, (r) =>
    row(
      r.alias,
      'Grant ' + r.id + ' · Expires ' + time(r.expires),
      button('Revoke', 'revoke', 'run', r.id, 'Permanently stop this grant'),
    ),
  )
  list('people', d.people, (p) =>
    row(
      p.alias,
      p.id,
      p.id === d.actor
        ? make('span', 'You')
        : button(
            p.suspended ? 'Restore' : 'Suspend',
            p.suspended ? 'restore' : 'suspend',
            'person',
            p.id,
            p.suspended
              ? 'Allow future sign-ins. Existing grants stay revoked.'
              : 'Sign out this account and revoke all its grants',
          ),
    ),
  )
  list('audit', d.audit, (a) =>
    row(a.action + ' · ' + a.kind + ' · ' + a.reason, time(a.at) + ' · ' + a.actor + ' → ' + a.target),
  )
  el('board').hidden = false
}
async function refresh() {
  el('refresh').disabled = true
  try {
    const res = await fetch('/api/ops?find=' + encodeURIComponent(el('find').value), {
      cache: 'no-store',
      redirect: 'error',
    })
    if (!res.ok) throw Error()
    render(await res.json())
  } catch {
    el('board').hidden = true
    el('status').textContent = 'Unable to load the dashboard. Reload to check your access.'
  } finally {
    el('refresh').disabled = false
  }
}
el('cancel').onclick = () => el('confirm').close()
el('filter').onsubmit = (e) => {
  e.preventDefault()
  refresh()
}
el('filter').onreset = () => setTimeout(refresh, 0)
el('refresh').onclick = refresh
el('logout').onclick = async () => {
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  if (res.ok) location.replace('/')
}
refresh()

const reviewURL = '/api/ops/review'
let historyMode = false,
  pageBefore = ''
function reviewLink(url, label) {
  const a = make('a', label)
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
function reviewRow(item, reasons) {
  const title = [item.vessel || item.area, item.predicate, item.value]
    .filter(Boolean)
    .join(' · ')
    .replaceAll('_', ' ')
  const actions = make('select')
  actions.setAttribute('aria-label', 'Decision for ' + title)
  actions.append(new Option('Choose a decision', ''))
  const candidates = make('select')
  candidates.setAttribute('aria-label', 'Replacement claim')
  candidates.append(new Option('Choose a replacement', ''))
  const links = make('div')
  for (const alternative of item.alternatives) {
    const label = alternative.value + ' · ' + alternative.byline
    candidates.append(new Option(label, alternative.id))
    links.append(reviewLink(alternative.citation, label), make('br'))
  }
  for (const [verdict, choices] of Object.entries(reasons)) {
    if ((verdict === 'reopen' && !historyMode) || (verdict === 'supersede' && !item.alternatives.length))
      continue
    for (const reason of choices) {
      if (
        verdict === 'support' &&
        !{
          document_checked: !!item.citation && item.basis !== 'reference_only',
          independent_record: item.canCheck,
          incident_area: item.canPlace,
          identity_checked: item.canIdentify,
        }[reason]
      )
        continue
      if (item.verdict === verdict && item.reason === reason) continue
      actions.append(new Option((verdict + ' · ' + reason).replaceAll('_', ' '), verdict + '/' + reason))
    }
  }
  const save = make('button', 'Apply review')
  const update = () => {
    candidates.hidden = !actions.value.startsWith('supersede/')
    links.hidden = candidates.hidden
    save.disabled = !actions.value || (!candidates.hidden && !candidates.value)
  }
  actions.onchange = candidates.onchange = update
  update()
  save.onclick = async () => {
    const [verdict, reason] = actions.value.split('/')
    const replacement = candidates.hidden ? null : candidates.value
    const choice =
      actions.selectedOptions[0].text + (replacement ? ' → ' + candidates.selectedOptions[0].text : '')
    if (
      !confirm(title + '\n' + choice + '\nThis updates the public research history and recalculates credit.')
    )
      return
    save.disabled = true
    try {
      const result = await fetch(reviewURL, {
        method: 'POST',
        redirect: 'error',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ item: item.id, verdict, reason, revision: item.revision, replacement }),
      })
      if (!result.ok) throw Error()
      await queue(historyMode, pageBefore, 'Review recorded.')
    } catch {
      el('review-status').textContent =
        'Review could not be confirmed. Reload this list to check the latest evidence.'
    }
  }
  const itemRow = row(
    title,
    [item.byline, item.status, item.reason, item.points + ' points']
      .filter(Boolean)
      .join(' · ')
      .replaceAll('_', ' '),
    reviewLink(
      item.question.startsWith('library-') ? '/campaign/'+item.question.slice(8)+'#item-'+item.id:
       '/discover/record/' + item.question + '?subject=' + item.subject + '#item-' + item.id,
      'Research record',
    ),
    ...(item.citation ? [reviewLink(item.citation, 'Source')] : []),
  )
  const section = make('div')
  const controls = make('div', undefined, 'row')
  controls.append(actions, candidates, links, save)
  section.append(itemRow, controls)
  return section
}
async function queue(history, before = '', message = '') {
  const nav = [el('pending'), el('decided'), el('older')]
  nav.forEach((b) => (b.disabled = true))
  el('queue').replaceChildren()
  el('older').hidden = true
  el('review-status').textContent = 'Checking published contributions…'
  try {
    const result = await fetch(reviewURL + '?history=' + Number(history) + '&before=' + before, {
      cache: 'no-store',
      redirect: 'error',
    })
    if (!result.ok) throw Error()
    const { items, next, reasons } = await result.json()
    historyMode = history
    pageBefore = before
    list('queue', items, (x) => reviewRow(x, reasons))
    el('older').hidden = !next
    el('older').onclick = () => queue(history, next)
    el('review-status').textContent = [
      message,
      history
        ? 'Past decisions. Reopen a decision to reconsider it.'
        : 'Disputed evidence stays visible. Another researcher can check these dates at any time.',
    ].join(' ')
  } catch {
    el('review-status').textContent = 'Unable to read the review queue. Check operator access and retry.'
  } finally {
    nav.forEach((b) => (b.disabled = false))
  }
}
el('pending').onclick = () => queue(false)
el('decided').onclick = () => queue(true)

// Private, user-supplied text. Leave URLs inert and never load them automatically.
const donationsURL = '/api/ops/donations'
async function loadDonations() {
  const status = el('donation-status')
  status.textContent = 'Loading guest reports…'
  const list = el('donation-list')
  list.replaceChildren()
  try {
    const res = await fetch(donationsURL, { cache:'no-store', redirect:'error' })
    if (!res.ok) throw Error()
    const { items } = await res.json()
    status.textContent = items.length ? 'Showing the oldest pending reports, up to 30.' : 'No reports awaiting review.'
    for (const item of items) {
      const box = make('section')
      box.append(make('h3', (item.task?.name || 'Archived question') + ' · ' + item.day + ' · ' + item.outcome))
      if (item.task) box.append(make('p', item.task.question))
      box.append(make('p', item.summary))
      if (item.url) box.append(make('p', item.locator), make('code', item.url))
      const actions = make('div', undefined, 'row')
      const result = make('p', '', 'muted')
      for (const decision of ['retain', 'dismiss']) {
        const button = make('button', decision === 'retain' ? 'Keep for follow-up' : 'Dismiss')
        button.onclick = async () => {
          if (!confirm(button.textContent + '? This private review is final.')) return
          for (const control of actions.children) control.disabled = true
          try {
            const saved = await fetch(donationsURL, {
              method:'POST', headers:{'Content-Type':'application/json'}, redirect:'error',
              body: JSON.stringify({ id:item.id, decision }),
            })
            if (!saved.ok) throw Error()
            box.remove()
            if (!list.children.length) await loadDonations()
          } catch {
            result.textContent = 'Reload the queue to check whether the decision was saved.'
          }
        }
        actions.append(button)
      }
      box.append(actions, result)
      list.append(box)
    }
  } catch {
    status.textContent = 'Could not load guest reports. Check operator access and try again.'
  }
}
el('load-donations').onclick = loadDonations
