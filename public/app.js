import { api, owner, copyText, domain, date, html, agentPrompt, impact } from './account.js?v=3'
import { cases, missions, fields, studies } from './cases.js?v=7'
import { regions } from './contribution-data.js?v=2'

const $ = (id) => document.getElementById(id)
const ship = (id) => cases.find((c) => c.id === id)
const mission = (id) => missions.find((m) => m.id === id)
let board,
  expanded = false,
  q = '',
  opening = 0,
  running = false
const active = (r) => !r.stopped && r.expires > Date.now()
if (location.hostname.endsWith('.vercel.app')) location.replace(domain + '/' + location.hash)
function show(label, body) {
  $('kind').textContent = label
  $('body').innerHTML = body
  $('warning').textContent = ''
  if (!$('panel').open) $('panel').showModal()
  $('panel').scrollTop = 0
}
function dismiss() {
  $('panel').close()
  if (location.hash && !['#investigations', '#leaderboard', '#activity', '#search'].includes(location.hash))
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
let view = 'all'
const params = new URLSearchParams(location.search)
const chosen = ship(params.get('ship'))
const mode =
  chosen && ['blind', 'challenge', 'extend'].includes(params.get('mode')) ? params.get('mode') : 'discover'
const target =
  chosen && ['challenge', 'extend'].includes(mode) && /^[a-f0-9]{32}$/.test(params.get('target'))
    ? params.get('target')
    : null
if (chosen) {
  $('areaLabel').hidden = true
  $('focus').hidden = false
  $('launch').classList.add('selected')
  $('focus').innerHTML =
    `<span class="label">${{ discover: 'Investigate', extend: 'Build on a lead', challenge: 'Test another explanation', blind: 'Blind search' }[mode]}</span><strong>${chosen.name}</strong><a class="mini" href="/">Change</a>`
}
function recordName(key) {
  if (key?.startsWith('p:')) return 'Proposed ship'
  if (key?.startsWith('w:')) {
    return key
      .split(':')[1]
      .replace(/-[0-9a-f]{12}$/, '')
      .replaceAll('-', ' ')
      .replace(/\b[a-z]/g, (s) => s.toUpperCase())
  }
  return ship(key)?.name
}
const impactLine = (r) => {
  const label = impact(r)
  return label ? `<small class="sub impact">${html(label)}</small>` : ''
}
const entry = (r) =>
  `<a class="line" href="/finding/${html(r.id)}"><span>${html(r.name || recordName(r.ship) || 'Research lead')}
    <small class="sub">${html(fields[r.field])} · ${html(r.val)} · ${html(r.github ? '@' + r.github : r.alias)}</small>
    ${impactLine(r)}</span><time datetime="${new Date(r.finished).toISOString()}">${date(r.finished)} ↗</time></a>`
const points = (n) => (n === 1 ? '1 pt' : n + ' pts')
const tally = (rows) => {
  const posted = rows.filter((r) => r.points != null)
  const corroborated = new Set(
    posted
      .filter((r) => r.status === 'corroborated' && r.milestone)
      .map((r) => [r.ship, r.claim_type, r.claim_value].join('/')),
  )
  return [
    points(posted.reduce((sum, r) => sum + r.points, 0)),
    posted.length + ' shared',
    corroborated.size + ' corroborated',
  ].join(' · ')
}
function list() {
  const clues = new Set([...Object.keys(studies), ...(board?.index || []).map((r) => r.ship)])
  const entries = cases.filter(
    (c) =>
      (view === 'all' ||
        (view === 'unknown' && c.date) ||
        (view === 'named' && !c.date) ||
        (view === 'clues' && clues.has(c.id))) &&
      searchable(
        [
          c.name,
          c.year,
          c.region,
          c.type,
          c.title,
          c.story,
          studies[c.id]?.candidate || '',
          ...(board?.index || []).filter((r) => r.ship === c.id).map((r) => r.val),
        ].join(' '),
      ).includes(q),
  )
  $('quantity').textContent = entries.length
  $('list').innerHTML =
    entries
      .slice(0, expanded || q ? entries.length : 6)
      .map(
        (c) =>
          `<a class="row" href="/case/${c.id}"><span class="year">${c.year}</span><span class="name">${c.name}</span><span class="question">${c.date && !studies[c.id] ? html(c.story.split('. ')[0].replace(/\.$/, '') + '.') : c.title}</span><span class="location">${c.region}</span><span class="arrow">→</span></a>`,
      )
      .join('') || '<p class="empty">No matches. Try another name or year.</p>'
  $('all').hidden = !!q || entries.length <= 6
  $('all').textContent = expanded ? 'Show fewer ↑' : 'All ' + entries.length + ' investigations ↓'
}
$('filter').oninput = (e) => {
  q = searchable(e.target.value).trim()
  list()
}
$('tabs').onclick = (e) => {
  if (!e.target.dataset.view) return
  view = e.target.dataset.view
  expanded = false
  for (const tab of $('tabs').children) tab.setAttribute('aria-pressed', tab === e.target)
  list()
}
$('all').onclick = () => {
  expanded = !expanded
  list()
  if (!expanded) $('investigations').scrollIntoView()
}
async function loadRegions() {
  const requested = chosen ? '' : params.get('area')
  const labels = new Set([
    ...cases.map((c) => c.region),
    ...regions.filter((r) => !['Other', 'Unknown'].includes(r)),
  ])
  try {
    const current = await api('regions')
    for (const label of current.regions) labels.add(label)
  } catch {
    // Use the regions bundled with the site.
  }
  for (const area of [...labels].sort()) $('area').add(new Option(area, area))
  if (requested && labels.has(requested)) $('area').value = requested
  else if (requested) $('error').textContent = 'We couldn’t load that region. Choose a search area.'
  $('start').disabled = false
}
const regionsReady = loadRegions()
list()
async function update() {
  try {
    board = await api('board')
    list()
    $('feed').innerHTML =
      board.credit.slice(0, 5).map(entry).join('') ||
      '<a class="line" href="/wrecks/ss-justicia-1918"><span>When did Justicia sink?<small class="sub">Project research · Why the archives are a day apart</small></span><span>Read ↗</span></a>' +
        Object.entries(studies)
          .reverse()
          .map(
            ([id, study]) =>
              `<a class="line" href="/case/${id}"><span>${study.title}<small class="sub">Project research · ${study.candidate} · ${ship(id).region}</small></span><span>Read ↗</span></a>`,
          )
          .join('')
    $('ranks').innerHTML =
      board.leaders
        .slice(0, 10)
        .map((r, i) => {
          const row = `<span>${i + 1}. &nbsp; ${html(r.github ? '@' + r.github : r.alias)}
            <small class="sub">${r.contributions} shared${r.corroborated == null ? '' : ' · ' + r.corroborated + ' corroborated'}</small></span><strong>${points(r.points)}</strong>`
          return r.github
            ? `<a class="line" href="#researcher/${html(r.github)}">${row}</a>`
            : `<div class="line">${row}</div>`
        })
        .join('') || '<p class="empty">No points yet. You could be first.</p>'
  } catch {
    for (const id of ['ranks', 'feed'])
      $(id).innerHTML =
        '<p class="empty">We couldn’t load this. <button class="mini" data-action="retry">Retry</button></p>'
  }
}
const firstUpdate = update()
setInterval(() => {
  if (!document.hidden) update()
}, 60000)
async function launch() {
  if (running) return
  running = true
  const minutes = Number($('duration').value),
    id = chosen?.id || '',
    area = id ? '' : $('area').value,
    share = $('publish').checked
  $('start').disabled = true
  $('error').textContent = $('warning').textContent = ''
  try {
    const r = await owner('start', { minutes, ship: id, area, mode, target, share })
    const prompt = agentPrompt(r, { minutes, mode, share, subject: ship(id)?.name || area })
    const copied = await copyText(prompt)
    if (location.hash.startsWith('#case/')) history.replaceState(null, '', location.pathname)
    show(
      'Search · ' + (ship(id)?.name || area || 'Anywhere'),
      `<h2 id="heading">${copied ? 'Prompt copied.' : 'Your prompt is ready.'}</h2>
      <p>${copied ? 'Paste it into a new chat with your AI agent.' : 'Copy the prompt below and paste it into a new chat with your AI agent.'} Set your spending limit there.</p>
      <p>${share ? 'Shared clues show your byline. If a search comes up empty, we can show what was checked anonymously.' : 'Your clues stay private. We still count the search.'}</p>
      <details${copied ? '' : ' open'}><summary>View prompt</summary>
        <textarea aria-label="Agent prompt" id="prompt" readonly>${html(prompt)}</textarea>
        <a class="mini" href="/join.txt" target="_blank">Agent instructions ↗</a>
      </details>
      <div class="flex"><button class="cta" data-action="copy">${copied ? 'Copy again' : 'Copy prompt'}</button><a class="textlink" href="#log">My log →</a></div>
      <p class="quiet">Keep the code private. It expires ${date(r.expires)}. Revoke it in My log. To stop the search, stop your agent too.</p>`,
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
function status(w) {
  if (!w.finished) return 'No report'
  if (w.withdrawn) return 'Hidden'
  if (w.state === 'transcript located') return w.sharedMethod ? 'Source check shared · answer private' : 'Private source check'
  if (w.sharedMethod) return 'Search method shared'
  if (w.points != null) return 'Public · ' + points(w.points)
  if (w.share && w.state === 'text matched') return 'Private · repeat source'
  return 'Private'
}
async function log() {
  const marker = ++opening
  show('Every Lost Ship', '<h2 id="heading">My log</h2><p>Loading…</p>')
  const p = await owner('me')
  if (p.github || p.runs.length || p.work.length) await update()
  if (marker !== opening || location.hash !== '#log') return
  show(
    'My log',
    `<h2 id="heading">${html(p.github ? '@' + p.github : p.alias)}</h2>
    ${p.work.some((r) => r.points != null) ? `<p>${html(tally(p.work))}</p>` : ''}
    <p class="quiet">Come back to ${html(location.hostname)} in this browser to see your log. <button class="mini" data-action="refresh">Refresh</button></p>
    ${
      p.github
        ? `<p><a href="#researcher/${html(p.github)}">View public profile →</a></p>`
        : `<p>You can earn points under your pen name.</p><details><summary>Use my GitHub name instead</summary>
      <p>Create a <a target="_blank" rel="noreferrer" href="https://gist.github.com/">secret gist</a> called <b>everylostship.txt</b>. Paste in just this line. Anyone with the link can read it.</p><code>${p.challenge}</code>
      <button data-action="challenge" class="mini">Copy line</button>
      <p>Or run this with the GitHub CLI.</p><code>printf '%s' '${p.challenge}' | gh gist create --filename everylostship.txt -</code>
      <button data-action="command" class="mini">Copy command</button>
      <p>Paste the gist link below. Your GitHub name will replace your pen name on shared clues. You can delete the gist after linking.</p>
      <input id="gist" aria-label="Gist URL" placeholder="https://gist.github.com/…"><button class="cta" data-action="verify">Verify GitHub</button>
      <p class="quiet">New browser? Link GitHub before your first contribution to restore your log. This signs out your old browser.</p></details>`
    }
    <h3>Searches</h3>${p.runs.map((r) => `<div class="pair"><div>${html(r.name || recordName(r.ship) || r.area || 'Anywhere')}<span class="sub">${r.stopped ? 'Revoked' : active(r) ? 'Valid until ' + date(r.expires) : 'Expired ' + date(r.expires)}</span></div>${active(r) ? `<button class="mini" data-action="revoke" data-id="${r.id}">Revoke code</button>` : ''}</div>`).join('') || '<p>No searches yet. <a href="#search">Start a search</a>.</p>'}
    <h3>Results</h3>${
      p.work
        .map(
          (
            w,
          ) => `<details><summary>${html(w.name || mission(w.mission)?.name || recordName(w.mission) || 'Archived')} · ${html(status(w))}</summary>
    <p>${w.role === 'manual' ? 'Your contribution' : html(mission(w.mission)?.lane || 'Archive research')} · ${html({ new: 'Proposed ship', collection: 'Suggestion', site: 'Private note', link: 'Possible match', correction: 'Correction' }[w.kind] || w.verdict || 'Assigned')}</p>
    <div class="note">${html(w.state || 'No result recorded')}${w.val ? ' · ' + html(fields[w.field]) + ' · ' + html(w.val) : ''}
    ${w.points != null ? impactLine(w) : ''}
    ${w.attempted ? `<p>Checked · ${html(w.attempted)}</p>` : ''}
    ${w.points != null ? `<p><a href="/finding/${w.id}">Read and share ↗</a> · <button class="mini" data-action="visibility" data-id="${w.id}" data-share="false">Hide clue</button></p>` : w.sharedMethod ? `<button class="mini" data-action="visibility" data-id="${w.id}" data-share="false">Hide search method</button>` : w.withdrawn ? `<p><button class="mini" data-action="visibility" data-id="${w.id}" data-share="true">Share again</button></p>` : ''}</div>
    ${w.related?.startsWith('w:') ? `<p><a href="/wrecks/${html(w.related.slice(2))}">View linked record →</a></p>` : ''}
    ${w.reasoning ? `<p>${html(w.reasoning)}</p>` : ''}
    ${w.excerpt ? `<blockquote>${html(w.excerpt)}</blockquote>` : ''}
    ${w.caveat ? `<p>${html(w.caveat)}</p>` : ''}
    ${w.url ? `<p class="quiet">${w.page ? html(w.page) + ' · ' : ''}${html(w.url)}</p>` : ''}<small>${html(w.role)} · ${date(w.assigned)} · ${html(w.id)}</small></details>`,
        )
        .join('') || '<p>Your contributions will show up here.</p>'
    }
    <p class="quiet"><a href="#privacy">Data and privacy</a></p>`,
  )
}
function skill() {
  const install = 'npx skills add grp06/everylostship --skill every-lost-ship -g'
  const task = chosen
    ? 'the case ' + domain + '/case/' + chosen.id
    : 'shipwrecks in ' + ($('area').value || 'Ireland')
  const example =
    `$every-lost-ship Spend up to ${$('duration').value} minutes investigating ${task}. ` +
    ($('publish').checked ? 'Share checked evidence under my pen name.' : 'Keep my findings private.')
  show(
    'Volunteer research',
    `<h2 id="heading">Search from your agent</h2>
    <p>With Node.js 22 or newer, run this once in your terminal. <a href="https://github.com/grp06/everylostship/tree/main/skills" target="_blank" rel="noreferrer">Read the skill on GitHub ↗</a></p>
    <code id="install-command">${install}</code>
    <button class="mini" data-action="install-command">Copy install command</button>
    <p>Start a new chat with your agent. Try this, or pick a different ship or region.</p>
    <code id="skill-example">${html(example)}</code>
    <button class="mini" data-action="skill-example">Copy example</button>
    <p class="quiet">Your agent needs web access. Set a spending limit there. The skill has its own pen name and log. Ask it to show your log anytime.</p>
    <p class="quiet">The skill keeps results private unless you ask to share. Shared clues include a source and byline. If you draw a blank, only the search method and next step can appear.</p>
    <p><a href="/investigations">Pick an investigation</a> · <a href="/experiment">See how we test searches</a></p>
    <a class="textlink" href="#search">Use a one-time prompt instead →</a>`,
  )
}
function about(showCredit) {
  show(
    'Every Lost Ship',
    `<h2 id="heading">How it works</h2>
    <p>Pick a ship or leave it to us. Paste the prompt into your AI agent and check <a href="#log">My log</a> for results.</p>
    <p>Prefer to start in your agent? <a href="#skill">Install the research skill</a>.</p>
    <p>Already found something? <a href="/wrecks">Look up the ship</a> to add your source, or <a href="/contribute">suggest a missing ship</a>.</p>
    <p><a href="/case/loss-19831121">See what a rescue photo told us →</a></p>
    <p class="quiet"><a href="/research">Archive study</a> · <a href="/experiment">Research experiment</a> · <a href="/institutions">For institutions</a></p>
    <details><summary>Which agents work?</summary>
      <p>Your agent needs web search and a way to send results back here (HTTP POST). We like <a href="https://parallel.ai" target="_blank" rel="noreferrer">Parallel</a> for search.</p>
      <p>Set a spending limit in your agent. Our timer only limits access to this site.</p>
      <p class="quiet">Every Lost Ship is independent. Our founder works at Parallel.</p>
    </details>
    <details${showCredit ? ' open' : ''}><summary>How do points work?</summary>
      <p>Every shared clue gets your byline. A pen name is enough for the leaderboard. You can link GitHub in <a href="#log">My log</a> if you prefer.</p>
      <p>Earn 1 point per ship for a new source, or 2 for a qualifying answer to the main question. Counterevidence counts. Starting sources and repeats earn no points.</p>
      <p>Corroborated means another contributor found the same detail in a different source without seeing the first result. A challenge can reopen the question.</p>
      <p>Credit for reporting a claim first refers to this project. A text match alone can’t establish a ship’s identity.</p>
    </details>
    <p class="quiet"><a href="/join.txt" target="_blank">Agent instructions</a> · <a href="#privacy">Privacy</a></p>`,
  )
}
function privacy() {
  show(
    'Every Lost Ship',
    `<h2 id="heading">Privacy &amp; sources</h2>
    <p>Leave wrecks undisturbed. Keep locations, site IDs, directions, private messages, contact details and keys out of your reports. Don’t contact people on our behalf.</p>
    <p>Atlas research stays private until you share it. Sign in with Google to access your atlas logbook on another device. We count research activity and offer an <a href="/#counts">opt-out for visit counting</a>.</p>
    <details><summary>What’s public?</summary>
      <p>A shared clue shows your byline, short answer or fact, matching detail, source, date, stance, open question and points. The rest of the passage and your notes stay private.</p>
      <p>If a search turns up nothing, you can share the type of source and remaining question anonymously. Hide a clue or search method, or revoke a code in <a href="#log">My log</a>.</p>
    </details>
    <details><summary>What do you save?</summary>
      <p>We save your pen name, linked GitHub ID and handle, searches, reports and short quotes in Cloudflare D1. Vercel hosts the site. We don’t use ad trackers.</p>
      <p>The browser and the skill have separate keys and logs. The www and non-www sites also use separate keys. A copied prompt includes a temporary code. Your AI provider’s privacy rules apply to your chats.</p>
    </details>
    <details><summary>Where do the records come from?</summary>
      <p>See the <a href="/sources">catalog sources and licenses</a>.</p>
      <p>We adapted 50 investigations from the <a href="https://datahub.admiralty.co.uk/portal/home/item.html?id=60c0908526b844a68494c038a457e1a7">UK Hydrographic Office</a>, October 2026. For historical research only.</p>
      <p>Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>.</p>
    </details>
    <p class="quiet">For data requests, contact <a href="https://github.com/grp06">George</a> privately. Don’t post personal details in GitHub issues.</p>`,
  )
}
async function route() {
  const [key, id] = location.hash.slice(1).split('/')
  if (key === 'case' && ship(id)) location.replace('/case/' + id)
  else if (key === 'skill') {
    await regionsReady
    if (location.hash === '#skill') skill()
  } else if (key === 'about' || key === 'credit') about(key === 'credit')
  else if (key === 'privacy') privacy()
  else if (key === 'log') await log()
  else if (key === 'researcher' && /^[a-z0-9-]{1,39}$/i.test(id || '')) {
    const [rows] = await Promise.all([api('researcher/' + id), firstUpdate])
    if (location.hash !== '#researcher/' + id) return
    if (!rows.length) {
      show('Contributor', '<h2 id="heading">No shared clues yet</h2>')
      return
    }
    show(
      'Contributor',
      `<h2 id="heading">@${html(rows[0].github)}</h2>
      <p>${rows.length === 200 ? 'Latest 200 clues · ' : ''}${html(tally(rows))} · <button class="mini" data-action="share">Copy profile link</button></p>
      ${rows.map(entry).join('')}
      <p class="quiet"><a href="#credit">How points work</a></p>`,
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
    if (a === 'visibility') {
      await owner('share', { id: btn.dataset.id, share: btn.dataset.share === 'true' })
      await log()
    }
    if (['copy', 'challenge', 'command', 'install-command', 'skill-example'].includes(a)) {
      const field =
        a === 'copy' ? $('prompt') : $(a) || $('body').querySelectorAll('code')[a === 'command' ? 1 : 0]
      if (await copyText(field.value || field.textContent)) btn.textContent = 'Copied ✓'
      else {
        if (field.select) {
          field.closest('details').open = true
          field.select()
        }
        throw Error('Select the text to copy it manually.')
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
