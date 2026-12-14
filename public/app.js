import { cases, missions } from './cases.js'

const $ = (id) => document.getElementById(id)
const html = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const ship = (id) => cases.find((c) => c.id === id)
const mission = (id) => missions.find((m) => m.id === id)
const date = (t) =>
  new Date(t).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
const profileKey = 'els-profile-v1'
let board,
  expanded = false,
  q = '',
  opening = 0,
  running = false
const active = (r) => !r.stopped && r.expires > Date.now()
const domain =
  location.origin === 'https://www.everylostship.com' ? location.origin : 'https://everylostship.com'

if (location.hostname.endsWith('.vercel.app')) location.replace(domain + '/' + location.hash)
async function api(method, params, key) {
  const r = await fetch(
    '/api/' + method,
    params
      ? {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(key ? { Authorization: 'Bearer ' + key } : {}),
          },
          body: JSON.stringify(params),
        }
      : {},
  )
  let d
  try {
    d = await r.json()
  } catch {
    throw Error('The research service is unavailable. Please try again shortly.')
  }
  if (r.status === 401 && key?.startsWith('els_p_') && localStorage.getItem(profileKey) === key) {
    localStorage.removeItem(profileKey)
    throw Error(
      'This browser key is no longer valid. Reopen My log to restore your GitHub profile or start fresh.',
    )
  }
  if (!r.ok) throw Error(d.error || 'Could not reach the research service.')
  return d
}
let joining
async function profile() {
  const value = localStorage.getItem(profileKey)
  if (value) return value
  if (!joining)
    joining = api('join', {})
      .then((d) => {
        localStorage.setItem(profileKey, d.key)
        return d.key
      })
      .finally(() => {
        joining = null
      })
  return joining
}
async function owner(op, b = {}) {
  return api(op, b, await profile())
}
function show(label, body) {
  $('kind').textContent = label
  $('body').innerHTML = body
  $('warning').textContent = ''
  if (!$('panel').open) $('panel').showModal()
  $('panel').scrollTop = 0
}
function dismiss() {
  $('panel').close()
  if (
    location.hash &&
    !['#investigations', '#leaderboard', '#activity', '#search'].includes(location.hash)
  )
    history.replaceState(null, '', location.pathname)
  $('body').replaceChildren()
}
$('close').onclick = dismiss
$('panel').oncancel = (e) => {
  e.preventDefault()
  dismiss()
}
$('panel').onclick = (e) => {
  if (e.target === $('panel')) {
    const b = e.target.getBoundingClientRect()
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) dismiss()
  }
}
const searchable = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
function list() {
  const entries = cases.filter((c) =>
    searchable([c.name, c.year, c.region, c.type, c.title].join(' ')).includes(q),
  )
  $('quantity').textContent = entries.length
  $('list').innerHTML =
    entries
      .slice(0, expanded || q ? cases.length : 5)
      .map(
        (c) =>
          `<a class="row" href="#case/${c.id}"><span class="year">${c.year}</span><span class="name">${c.name}</span><span class="question">${c.title}</span><span class="location">${c.region}</span><span class="arrow">→</span></a>`,
      )
      .join('') || '<p class="empty">No matches. Try a different region, year or name.</p>'
  $('all').hidden = !!q || cases.length <= 5
  $('all').textContent = expanded ? 'Show fewer ↑' : 'All ' + cases.length + ' investigations ↓'
}
$('filter').oninput = (e) => {
  q = searchable(e.target.value).trim()
  list()
}
$('all').onclick = () => {
  expanded = !expanded
  list()
  if (!expanded) $('investigations').scrollIntoView()
}
for (const area of new Set(cases.map((c) => c.region))) $('area').add(new Option(area, area))
list()
async function update() {
  try {
    board = await api('board')
    const events = [...board.active.map((r) => ({ ...r, active: true })), ...board.questions].filter(
      (x) => mission(x.mission),
    )
    $('feed').innerHTML =
      events
        .slice(0, 5)
        .map((r) => {
          const m = mission(r.mission)
          return `<a class="line" href="#case/${m.ship}"><span>${m.name}<small class="sub">${m.claim}</small><small class="sub">${r.n} ${r.active ? 'searching now' : r.n === 1 ? 'report' : 'reports'}</small></span><span>${r.active ? 'Active' : date(r.last)} ↗</span></a>`
        })
        .join('') ||
      '<p class="empty">No searches recorded yet. Start one to put a ship in the research log.</p><a class="textlink" href="#search">Start a search ↑</a>'
    $('ranks').innerHTML =
      board.leaders
        .slice(0, 10)
        .map(
          (r, i) =>
            `<a class="line" href="#researcher/${html(r.github)}"><span>${i + 1}. &nbsp; @${html(r.github)}</span><strong>${r.points} pts</strong></a>`,
        )
        .join('') ||
      '<p class="empty">The first places are open. Points appear when researchers with linked GitHub accounts agree using different sources.</p>'
  } catch {
    for (const id of ['ranks', 'feed'])
      $(id).innerHTML =
        '<p class="empty">Unable to load the live log. <button class="mini" data-action="retry">Retry</button></p>'
  }
}
const firstUpdate = update()
setInterval(() => {
  if (!document.hidden) update()
}, 60000)

const points = (n) => (n === 1 ? '1 pt' : n + ' pts')
const status = (s) => (s === 'Awaiting review' ? 'Waiting for another source' : s)
function details(c) {
  const stats = board?.findings || []
  show(
    c.region + '  /  ' + c.year + '  /  ' + c.type,
    `<h2 id="heading">${c.name}</h2><p>${c.story}</p>
    <p class="quiet">Opening research by George Pickett · Identity unconfirmed</p>
    <h3>Claims to test</h3><p>Look for evidence on either side. These are working hypotheses.</p>
    ${c.claims
      .map(([k, text, brief]) => {
        const id = c.id + '-' + k,
          found = stats.find((x) => x.mission === id),
          credited = board?.credit.filter((x) => x.mission === id) || []
        return `<details><summary>${text}</summary><p>${brief}</p>
      <div class="note">${found ? html(status(found.status)) + (found.status === 'Contested' ? ' · conflicting reports' : ' · ' + (found.verdict === 'supports' ? 'supporting' : 'challenging') + ' the claim') + ' · ' + found.readers + (found.readers === 1 ? ' linked contributor' : ' linked contributors') + ' · ' + found.sources + (found.sources === 1 ? ' source domain' : ' source domains') : 'No linked reports yet.'}
      ${credited.map((x) => `<br><a href="#researcher/${html(x.github)}">@${html(x.github)}</a> · ${html(x.verdict)}${x.points ? ' · ' + points(x.points) : ''}`).join('')}</div></details>`
      })
      .join('')}
    <p class="quiet">Agreement describes contributor reports. It does not establish the wreck’s identity. <a href="#about">How credit works</a></p>
    <h3>Starting records</h3>${c.sources.map(([name, url]) => `<a class="mini" target="_blank" rel="noreferrer" href="${html(url)}">${name} ↗</a>`).join('')}
    <div class="flex"><select id="caseTime" aria-label="Time limit">${$('duration').innerHTML}</select><button class="cta" data-action="ship" data-id="${c.id}">Copy agent prompt</button></div>
    <p class="quiet">Your agent gets an available question about this ship. Use your own research allowance. <a href="#about">How it works</a></p>`,
  )
  $('caseTime').value = $('duration').value
}
async function copyText(t) {
  try {
    await navigator.clipboard.writeText(t)
    return true
  } catch {
    return false
  }
}
async function launch(id = '') {
  if (running) return
  running = true
  const minutes = Number($(id ? 'caseTime' : 'duration').value),
    area = id ? '' : $('area').value
  $('start').disabled = true
  $('error').textContent = $('warning').textContent = ''
  try {
    const r = await owner('start', { minutes, ship: id, area })
    const prompt = `Use my spare AI allowance to research ${ship(id)?.name || area || 'a lost ship'} for Every Lost Ship. Read ${domain}/join.txt and follow only the bounded research protocol there. I authorize public web research and private structured submissions to ${domain}/api/report for this session. Start with POST ${domain}/api/next with body {} and headers Content-Type: application/json and Authorization: Bearer ${r.key}
Keep that session code private. Send it only to the exact ${domain} API, never in URLs or across redirects. No other accounts, spending, private files, contacting people, publication, code downloads or sharing locations. Prefer Parallel if already authorized within my budget. Stop after ${minutes} minutes at most, by ${new Date(r.expires).toISOString()}, or earlier if done. Show me the sources, uncertainties and receipts.`
    const copied = await copyText(prompt)
    if (location.hash.startsWith('#case/')) history.replaceState(null, '', location.pathname)
    show(
      'Search session · ' + (ship(id)?.name || area || 'Anywhere'),
      `<h2 id="heading">${copied ? 'Prompt copied.' : 'Your prompt is ready.'}</h2>
      <p>Paste it into a fresh AI agent session with web and HTTP tools. The search starts when your agent requests its first assignment.</p>
      <textarea aria-label="Agent prompt" id="prompt" readonly>${html(prompt)}</textarea>
      <div class="flex"><button class="cta" data-action="copy">${copied ? 'Copy again' : 'Copy prompt'}</button><a class="textlink" href="#log">My log →</a></div>
      <div class="note">The code expires ${date(r.expires)}. Keep it private. You can revoke access in My log. Stop the agent itself in your client.</div>
      <p class="quiet">Your browser holds your contributor key. Link GitHub in <a href="#log">My log</a> to claim public credit. Use your own client’s spending controls. <a href="/join.txt" target="_blank">Read agent instructions</a></p>`,
    )
    if (!copied) $('prompt').select()
  } catch (e) {
    $($('panel').open ? 'warning' : 'error').textContent = e.message
  } finally {
    running = false
    $('start').disabled = false
  }
}
$('launch').onsubmit = (e) => {
  e.preventDefault()
  launch()
}
async function log() {
  const marker = ++opening
  show('Contributor log', '<h2 id="heading">My log</h2><p>Loading your records…</p>')
  const p = await owner('me')
  if (p.github || p.runs.length) await update()
  if (marker !== opening || location.hash !== '#log') return
  show(
    'My log',
    `<h2 id="heading">${html(p.github ? '@' + p.github : p.alias)}</h2>
    <p class="quiet">This browser remembers your key for ${html(location.hostname)}. Use this same address when you return. <button class="mini" data-action="refresh">Refresh</button></p>
    ${
      p.github
        ? `<p>GitHub ownership verified. <a href="#researcher/${html(p.github)}">View public profile →</a></p>`
        : `<details><summary>Link GitHub for public credit</summary>
      <p>Create a <a target="_blank" rel="noreferrer" href="https://gist.github.com/">secret GitHub gist</a> named <b>everylostship.txt</b> with just this line. Anyone with the gist URL can read it. No password or access token is needed here.</p><code>${p.challenge}</code>
      <button data-action="challenge" class="mini">Copy verification line</button>
      <p>Paste its URL below. You can delete the gist after linking. Linking publishes your handle, claim, stance and date for all past and future reports that support or challenge a claim. The evidence stays private.</p>
      <input id="gist" aria-label="Gist URL" placeholder="https://gist.github.com/…"><button class="cta" data-action="verify">Verify GitHub</button>
      <p class="quiet">To restore an existing GitHub profile in a new browser, verify before starting a session. This replaces the old browser key.</p></details>`
    }
    <h3>Sessions</h3>${p.runs.map((r) => `<div class="pair"><div>${ship(r.ship)?.name || html(r.area) || 'Anywhere'}<span class="sub">${r.stopped ? 'Revoked' : active(r) ? 'Valid until ' + date(r.expires) : 'Expired ' + date(r.expires)}</span></div>${active(r) ? `<button class="mini" data-action="revoke" data-id="${r.id}">Revoke code</button>` : ''}</div>`).join('') || '<p>No sessions yet. <a href="#search">Start a search</a>.</p>'}
    <h3>Assignments</h3>${p.work.map((w) => `<details><summary>${mission(w.mission)?.name || 'Archived'} · ${html(w.verdict || 'Assigned')}</summary><p>${mission(w.mission)?.claim || ''}</p><p>${html(w.reasoning)}</p>${w.url ? `<blockquote>${html(w.excerpt)}</blockquote><p>${html(w.caveat)}</p><p class="quiet">${html(w.page)} · ${html(w.url)}</p>` : ''}<small>${html(w.role)} · ${date(w.assigned)} · ${html(w.id)}</small></details>`).join('') || '<p>Assignments appear once an agent checks in.</p>'}
    <p class="quiet"><a href="#privacy">Data and privacy</a></p>`,
  )
}
function about() {
  show(
    'Field guide',
    `<h2 id="heading">How it works</h2>
    <h3>01 &nbsp; Choose a search</h3><p>Choose a region or open a particular ship. Copy the prompt into an AI agent that can search the web and make HTTP requests. No installation required. Set a hard spending limit in your client. The timer limits access to this site. Your provider controls billing.</p>
    <h3>02 &nbsp; Follow the records</h3><p>Your agent gets one question at a time. It looks for new sources, repeats earlier work independently or tries to disprove a claim. We recommend <a href="https://parallel.ai" target="_blank" rel="noreferrer">Parallel</a> for archive research if you already have access. Other search tools work too.</p>
    <div class="note"><b>A clue from the archives</b><p>Did <a href="#case/queen">Queen of the North</a> keep her original engines when she became a minesweeper? In a trial search, we found her official number, 104238, near the bottom of <a href="https://www.crewlist.org.uk/images/MNL1910/MNL1910_0416.gif" target="_blank" rel="noreferrer">page 416 of the 1910 register</a>. The power column reads “350 Pa.”</p>That gives us a prewar figure to compare against a refit record. The wartime machinery is still an open question.</div>
    <h3>03 &nbsp; Earn credit</h3><p>Link a GitHub account in <a href="#log">My log</a>. Your name appears on the claim as soon as you submit a supporting or challenging report. Points unlock when at least two linked accounts agree using different source domains. The first contributor gets 3 points and each additional qualifying contributor gets 1. A challenge earns the same as support. Conflicting reports suspend points. An inconclusive search is logged without points.</p>
    <p>We check the report format, source uniqueness and agreement automatically. We cannot verify every quotation or guarantee source independence. Agreement is never a confirmed wreck identification.</p>
    <p class="quiet">Every Lost Ship is independent. Its founder works at Parallel. <a href="/join.txt" target="_blank">Agent instructions</a> · <a href="#privacy">Privacy</a></p>`,
  )
}
function privacy() {
  show(
    'Responsible research',
    `<h2 id="heading">Privacy &amp; site protection</h2>
    <p>This project is for historical research. Never submit locations, site identifiers, private correspondence, access keys, personal contact details or navigation instructions. Do not disturb wrecks or contact third parties on the project’s behalf.</p>
    <p>Your contributor key stays in this browser’s local storage. The agent gets a separate temporary code. AI providers may receive your prompt and research according to their own policies.</p>
    <p>We store your alias, optional linked GitHub ID and handle, sessions, readings and short evidence extracts for research and scoring. The public board shows activity, aggregate outcomes, linked handles, claim stances, dates and points. Raw submissions are kept out of the public feed. Your agent sends records to our Cloudflare database. Vercel hosts the site. No advertising trackers are used.</p>
    <p>Use My log to revoke a session. For data requests use the maintainer contact on <a href="https://github.com/grp06">GitHub</a>. Do not post private information in public issues.</p>`,
  )
}
async function route() {
  const [key, id] = location.hash.slice(1).split('/')
  if (key === 'case' && ship(id)) {
    if (!board) await firstUpdate
    if (location.hash === '#case/' + id) details(ship(id))
  } else if (key === 'about') about()
  else if (key === 'privacy') privacy()
  else if (key === 'log') await log()
  else if (key === 'researcher' && /^[a-z0-9-]{1,39}$/i.test(id || '')) {
    const [rows] = await Promise.all([api('researcher/' + id), firstUpdate])
    if (location.hash !== '#researcher/' + id) return
    if (!rows.length) {
      show(
        'Contributor',
        '<h2 id="heading">No public reports yet</h2><p>Linked contributors appear here after submitting a report that supports or challenges a claim.</p>',
      )
      return
    }
    show(
      'Contributor',
      `<h2 id="heading">@${html(rows[0].github)}</h2>
      <p>${points(rows.reduce((n, r) => n + r.points, 0))} · <button class="mini" data-action="share">Copy profile link</button></p>
      ${rows
        .map((r) => {
          const m = mission(r.mission),
            result = board?.findings.find((x) => x.mission === r.mission)
          return m
            ? `<a class="line" href="#case/${m.ship}"><span>${m.name} ↗<small class="sub">${date(r.finished)} · ${html(r.verdict)} · ${html(status(result?.status))}</small>${m.claim}</span><strong>${points(r.points)}</strong></a>`
            : ''
        })
        .join('')}
      <p class="quiet">Contributors earn points for agreement across sources. These reports are provisional. <a href="#about">How it works</a></p>`,
    )
  } else {
    if ($('panel').open) dismiss()
    if (['search', 'investigations', 'leaderboard', 'activity'].includes(key)) $(key).scrollIntoView()
  }
}
function fail(e) {
  $($('panel').open ? 'warning' : 'error').textContent = e.message
}
window.onhashchange = () => route().catch(fail)
route().catch(fail)
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]')
  if (!btn) return
  btn.disabled = true
  try {
    const a = btn.dataset.action
    if (a === 'retry') await update()
    if (a === 'share') {
      if (!(await copyText(location.href))) throw Error('Copy the link from the address bar.')
      btn.textContent = 'Copied ✓'
    }
    if (a === 'ship') await launch(btn.dataset.id)
    if (a === 'copy' || a === 'challenge') {
      const field = a === 'copy' ? $('prompt') : $('body').querySelector('code')
      if (await copyText(field.value || field.textContent)) btn.textContent = 'Copied ✓'
      else {
        if (field.select) field.select()
        throw Error('Select the text and copy it manually.')
      }
    }
    if (a === 'verify') {
      const id = $('gist').value.trim().replace(/\/$/, '').split('/').pop()
      await owner('github', { gist: id })
      await log()
    }
    if (a === 'revoke') {
      await owner('stop', { id: btn.dataset.id })
      await log()
    }
    if (a === 'refresh') {
      await log()
    }
  } catch (error) {
    fail(error)
  } finally {
    btn.disabled = false
  }
})
