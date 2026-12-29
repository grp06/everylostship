import { api, owner, copyText, date, html, agentPrompt, impact } from './account.js?v=4'
import { cases, missions, fields } from './cases.js?v=7'
import { regions } from './contribution-data.js?v=2'

const $ = (id) => document.getElementById(id)
const ship = (id) => cases.find((c) => c.id === id)
const mission = (id) => missions.find((m) => m.id === id)
let opening = 0,
  running = false
const active = (r) => !r.stopped && r.expires > Date.now()
function show(label, body) {
  $('kind').textContent = label
  $('body').innerHTML = body
  $('warning').textContent = ''
  if (!$('panel').open) $('panel').showModal()
  $('panel').scrollTop = 0
}
function dismiss() {
  $('panel').close()
  if (location.hash && location.hash !== '#search') {
    if (chosen || params.has('area')) history.replaceState(null, '', location.pathname + location.search + '#search')
    else location.replace(location.hash === '#log' ? '/atlas.html#logbook' : '/')
  }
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
    `<span class="label">${{ discover: 'Investigate', extend: 'Build on a lead', challenge: 'Test another explanation', blind: 'Blind search' }[mode]}</span><strong>${html(chosen.name)}</strong><a class="mini" href="/wrecks">Change</a>`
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
const tally = (rows) => {
  const posted = rows.filter((r) => r.points != null)
  const corroborated = new Set(
    posted
      .filter((r) => r.status === 'corroborated' && r.milestone)
      .map((r) => [r.ship, r.claim_type, r.claim_value].join('/')),
  )
  return posted.length + ' shared · ' + corroborated.size + ' corroborated'
}
async function loadRegions() {
  const requested = params.get('area')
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
  else if (requested) {
    $('error').textContent = 'We couldn’t load that region. Choose a search area.'
    $('area').selectedIndex = -1
    $('area').onchange = () => {
      $('start').disabled = false
      $('error').textContent = ''
    }
    return
  }
  $('start').disabled = false
}
if (chosen) $('start').disabled = false
else if (params.has('ship')) $('error').textContent = 'This ship is unavailable. Choose another ship in the catalog.'
else loadRegions()
async function launch() {
  if (running || $('start').disabled) return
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
    show(
      'Search · ' + (ship(id)?.name || area || 'Anywhere'),
      `<h2 id="heading">${copied ? 'Prompt copied.' : 'Your prompt is ready.'}</h2>
      <p>${copied ? 'Paste it into a new chat with your AI agent.' : 'Copy the prompt below and paste it into a new chat with your AI agent.'} Set your spending limit there.</p>
      <p>${share ? 'Shared clues show your byline. If a search comes up empty, we can show what was checked anonymously.' : 'Your clues stay private. We still count the search.'}</p>
      <details${copied ? '' : ' open'}><summary>View prompt</summary>
        <textarea aria-label="Agent prompt" id="prompt" readonly>${html(prompt)}</textarea>
        <a class="mini" href="/join.txt" target="_blank">Agent instructions ↗</a>
      </details>
      <div class="flex"><button class="cta" data-action="copy">${copied ? 'Copy again' : 'Copy prompt'}</button><a class="textlink" href="#log">Archive searches →</a></div>
      <p class="quiet">Keep the code private. It expires ${date(r.expires)}. Revoke it in Archive searches. To stop the search, stop your agent too.</p>`,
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
  if (w.points != null) return 'Public'
  if (w.share && w.state === 'text matched') return 'Private · repeat source'
  return 'Private'
}
async function log() {
  const marker = ++opening
  show('Every Lost Ship', '<h2 id="heading">Archive searches</h2><p>Loading…</p>')
  let p
  try {
    p = await owner('me')
  } catch (error) {
    if (marker === opening && location.hash === '#log')
      show('Archive searches', `<h2 id="heading">Archive searches</h2><p>${html(error.message)}</p><button class="cta" data-action="refresh">Try again</button>`)
    return
  }
  if (marker !== opening || location.hash !== '#log') return
  show(
    'Archive searches',
    `<h2 id="heading">${html(p.github ? '@' + p.github : p.alias)}</h2>
    ${p.work.some((r) => r.points != null) ? `<p>${html(tally(p.work))}</p>` : ''}
    <p class="quiet"><a href="/atlas.html#logbook">My logbook</a> · <button class="mini" data-action="refresh">Refresh</button></p>
    <p><a href="/community.html?view=me">My research and responses →</a></p>
    <h3>Searches</h3>${p.runs.map((r) => `<div class="pair"><div>${html(r.name || recordName(r.ship) || r.area || 'Anywhere')}<span class="sub">${r.stopped ? 'Revoked' : active(r) ? 'Valid until ' + date(r.expires) : 'Expired ' + date(r.expires)}</span></div>${active(r) ? `<button class="mini" data-action="revoke" data-id="${r.id}">Revoke code</button>` : ''}</div>`).join('') || '<p>No searches yet. <a href="/atlas.html">Explore the map</a>.</p>'}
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
function privacy() {
  show(
    'Every Lost Ship',
    `<h2 id="heading">Privacy &amp; sources</h2>
    <p>Leave wrecks undisturbed. Keep locations, site IDs, directions, private messages, contact details and keys out of your reports. Don’t contact people on our behalf.</p>
    <p>Atlas research stays private until you share it. Sign in with Google to access your atlas logbook on another device. We count research activity and offer an <a href="/#counts">opt-out for visit counting</a>.</p>
    <details><summary>What’s public?</summary>
      <p>A shared clue shows your byline, short answer or fact, matching detail, source, date, stance, open question and public research credit. The rest of the passage and your notes stay private.</p>
      <p>If a search turns up nothing, you can share the type of source and remaining question anonymously. Hide a clue or search method, or revoke a code in <a href="#log">Archive searches</a>.</p>
    </details>
    <details><summary>What do you save?</summary>
      <p>We save your pen name, a Google account identifier digest, searches, reports and short quotes in Cloudflare D1. Cloudflare serves the site. We don’t use ad trackers.</p>
      <p>Your Google session uses a secure cookie on this hostname. A copied prompt includes a temporary code. Your AI provider’s privacy rules apply to your chats.</p>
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
  else if (key === 'skill') location.replace('#search')
  else if (key === 'privacy') privacy()
  else if (key === 'log') await log()
  else if (key === 'researcher' && /^[a-z0-9-]{1,39}$/i.test(id || '')) {
    const rows = await api('researcher/' + id)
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
      <p class="quiet"><a href="/community.html">Community research</a></p>`,
    )
  } else {
    if ($('panel').open) dismiss()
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
    if (a === 'share') {
      if (!(await copyText(location.href))) throw Error('Copy the link from the address bar.')
      btn.textContent = 'Copied ✓'
    }
    if (a === 'visibility') {
      await owner('share', { id: btn.dataset.id, share: btn.dataset.share === 'true' })
      await log()
    }
    if (a === 'copy') {
      const field = $('prompt')
      if (await copyText(field.value || field.textContent)) btn.textContent = 'Copied ✓'
      else {
        if (field.select) {
          field.closest('details').open = true
          field.select()
        }
        throw Error('Select the text to copy it manually.')
      }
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
