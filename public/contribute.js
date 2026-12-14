import { regions } from './contribution-data.js'
import { api, owner, copyText, date, html, agentPrompt } from './account.js'
import { fields, gaps } from './cases.js?v=5'

const $ = (id) => document.getElementById(id)
const params = new URLSearchParams(location.search)
const mode = params.get('mode')
const ship = mode === 'source' ? 'collection' : mode === 'site' ? 'site' : params.get('ship') || 'new'
const target = params.get('target')
const adding = ship === 'new'
const privateOnly = ['collection', 'site'].includes(ship)
const existing = !adding && !privateOnly
const agent = existing && mode === 'agent'
const form = $('contribution')
const review = $('review')
const warning = $('form-error')
const result = $('form-result')
let pending, requestID, record
const verdicts = { lead: 'A new clue', supports: 'Supporting evidence', challenges: 'A correction' }
const options = (labels, selected) =>
  Object.entries(labels)
    .map(
      ([key, label]) =>
        `<option value="${html(key)}"${key === selected ? ' selected' : ''}>${html(label)}</option>`,
    )
    .join('')
const optionsFor = (items, selected) =>
  items.map((value) => `<option${value === selected ? ' selected' : ''}>${html(value)}</option>`).join('')
const recordPath = (key) =>
  key.startsWith('w:')
    ? '/wrecks/' + key.slice(2)
    : key.startsWith('p:')
      ? '/proposals/' + key.slice(2)
      : '/case/' + key
const source = `<label>Source link<input type="url" name="url" required placeholder="https://" pattern="https://.+" minlength="12" maxlength="850"></label>`
const share = `<label><input type="checkbox" name="share">Share matching clues with my byline</label>`
const caution = `<p class="hint">Leave out exact locations, site IDs, directions, private messages and personal details.</p>`

function shipFields() {
  return `<label>Ship name<input name="name" required minlength="3" maxlength="40" autocomplete="off"></label>
    <div class="columns">
      <label>Year of loss<input type="number" name="year" required min="1500" max="${new Date().getUTCFullYear()}" inputmode="numeric"></label>
      <label>Region<select name="region">${optionsFor(regions, 'Unknown')}</select></label>
    </div>
    <div id="matches" aria-live="polite"></div>`
}

function evidenceFields(parent, anchors) {
  const verdict = params.get('verdict') || (parent ? 'supports' : 'lead')
  return `${parent ? `<p class="inset">Following up on <a href="/finding/${html(parent.id)}">${html(fields[parent.field])} · ${html(parent.val)}</a></p>` : ''}
    <label>What are you adding?<select name="verdict">${options(verdicts, verdict)}</select></label>
    <div class="columns">
      <label>Detail<select name="field">${options(fields, parent?.field || 'built')}</select></label>
      <label>What the source says<input id="fact" name="value" required maxlength="40" placeholder="e.g. 1892"></label>
    </div>
    ${
      anchors.length
        ? `<label>Which other clue appears in the passage?
      <select name="anchor" required>${optionsFor(anchors)}</select>
      <small>Choose a different detail from the one you’re adding.</small>
    </label>`
        : '<p>There’s no second detail to check against yet. You can save this in your private log.</p>'
    }
    <details${mode === 'link' ? ' open' : ''}><summary>Link another record</summary>
      <label>Other ship page on Every Lost Ship<input id="other" type="url" placeholder="https://everylostship.com/wrecks/…" maxlength="300"></label>
      <p class="hint"><a href="/wrecks" target="_blank" rel="noopener">Search the catalog ↗</a>. Include both names in the quote. The records stay separate.</p>
    </details>`
}

function evidenceForm() {
  const parent = record?.entries.find((e) => e.id === target)
  if (target && existing && !parent)
    throw Error('This clue is no longer visible. Start again from the ship page.')
  const anchors = [...new Set(record?.anchors)]
  if (parent && ['vessel', 'alias', 'number'].includes(parent.field) && !anchors.includes(parent.val))
    anchors.unshift(parent.val)
  return `${adding ? shipFields() : evidenceFields(parent, anchors)}
    ${source}
    <label>Page, issue or item<input name="page" required minlength="2" maxlength="120" placeholder="e.g. Page 38"></label>
    <label>Short quote<textarea name="excerpt" required minlength="15" maxlength="300" rows="4"></textarea>
      <small>Copy 32 to 300 characters in one passage. Include ${adding ? 'the name, year and how the ship was lost' : 'both details'}.</small>
    </label>
    <details><summary>What can we check?</summary>
      <p>We match text in <a href="/join.txt" target="_blank">selected archives</a>. Scans without readable text, other websites and unmatched quotes stay in your log. We can’t confirm a wreck’s identity from one match.</p>
    </details>
    <details><summary>Add private notes</summary>
      <label>How does it fit?<textarea name="reasoning" minlength="50" maxlength="1200" rows="3"></textarea><small>At least 50 characters if included.</small></label>
      <label>What’s uncertain?<textarea name="caveat" minlength="15" maxlength="500" rows="2"></textarea><small>At least 15 characters if included.</small></label>
    </details>
    ${adding ? '' : `<label>What should we check next?<select name="gap">${options(gaps, 'primary')}</select></label>`}
    ${caution}${adding || anchors.length ? share : ''}
    <button>Review contribution →</button>`
}

function agentForm() {
  const roles = target
    ? { extend: 'Follow this clue', challenge: 'Test another explanation' }
    : {
        discover: 'Follow the evidence',
        blind: 'Start fresh without earlier clues',
        challenge: 'Test another explanation',
      }
  if (target && !record.entries.some((e) => e.id === target)) throw Error('This clue is no longer visible.')
  return `${record.question ? `<p class="inset">${html(record.question)}</p>` : ''}
    <label>Research approach<select name="mode">${options(roles, params.get('verdict') === 'challenges' ? 'challenge' : params.get('role'))}</select></label>
    <label>Time limit<select name="minutes">${options({ 15: '15 minutes', 30: '30 minutes', 60: '1 hour', 120: '2 hours', 480: '8 hours' }, '30')}</select></label>
    ${share}
    <p class="hint">You’ll use your own AI account. Set a spending limit there. We only limit how long the code works.</p>
    <button>Copy prompt</button>
    <p class="hint"><a href="/join.txt" target="_blank">Read the agent instructions ↗</a></p>`
}

function privateForm() {
  return `${ship === 'collection' ? source : ''}
    <label>${ship === 'collection' ? 'What does the collection cover? Include any reuse terms.' : 'What evidence do you have? Leave out all site details.'}
      <textarea name="reasoning" minlength="15" maxlength="1200" required rows="5"></textarea>
    </label>
    ${caution}<button>Review ${ship === 'collection' ? 'suggestion' : 'private note'} →</button>`
}

async function setup() {
  if (existing) {
    $('form-intro').textContent = 'Loading record…'
    if (!/^(?:w:[a-z0-9-]+|p:[a-f0-9]{32}|[a-z0-9-]+)$/.test(ship))
      throw Error('Choose a ship from the catalog.')
    record = await api('case/' + ship)
    const back = $('return-link')
    back.href = recordPath(ship)
    back.textContent = '← ' + record.name + (record.year ? ' · ' + record.year : '')
  }
  const [heading, intro] = agent
    ? ['Research this ship', 'Copy the prompt and paste it into a new chat with your AI agent.']
    : existing
      ? ['Add evidence', 'Share one detail from a public record. Your quote and notes stay private.']
      : ship === 'collection'
        ? [
            'Suggest a collection',
            'Send a public catalog link and a short description. Your suggestion stays private.',
          ]
        : ship === 'site'
          ? [
              'Record a private lead',
              'For a possible wreck site, contact the local heritage authority directly. This note only goes in your log. We won’t notify anyone.',
            ]
          : [
              'Add a missing ship',
              'Start with a public record of the loss. A matching source can open a provisional page.',
            ]
  $('form-title').textContent = heading
  $('form-intro').innerHTML =
    `<p>${intro}</p>` +
    (adding
      ? `<p class="hint">Found a site? <a href="/contribute?mode=site">Keep it private</a>. Have a list? <a href="/contribute?mode=source">Suggest a collection</a>.</p>`
      : '')
  $('sheet').innerHTML = agent ? agentForm() : privateOnly ? privateForm() : evidenceForm()
  form.hidden = false
  if (adding) {
    form.elements.namedItem('name').addEventListener('input', findMatches)
    form.elements.year.addEventListener('input', findMatches)
  } else if (existing && !agent) {
    const field = form.elements.field
    field.onchange = () => {
      const examples = {
        built: '1892',
        attack: '19 July 1918',
        sinking: '20 July 1918',
        lost: '1916',
        length: '74.5',
        tons: '4016',
        number: '101958',
        vessel: 'Sleipner',
        alias: 'Port Hunter',
      }
      $('fact').placeholder = 'e.g. ' + examples[field.value]
      $('fact').value = ''
      $('fact').inputMode = ['built', 'lost', 'tons', 'number'].includes(field.value)
        ? 'numeric'
        : field.value === 'length'
          ? 'decimal'
          : 'text'
    }
    field.onchange()
  }
}

function matches(rows) {
  if (!rows?.length) return ''
  return `<div class="inset">Already here? Add evidence to a matching record.
    <ul class="inline-list">${rows
      .slice(0, 6)
      .map(
        (r) =>
          `<li><a href="${html(recordPath(r.ship))}" target="_blank" rel="noopener">${html(r.name)} · ${html(r.year)} ↗</a></li>`,
      )
      .join('')}</ul></div>`
}

let timer,
  sequence = 0
function findMatches() {
  const turn = ++sequence
  clearTimeout(timer)
  $('matches').replaceChildren()
  const name = form.elements.namedItem('name').value.trim()
  const year = form.elements.year.value
  if (!/^[\p{L} .’'-]{3,40}$/u.test(name) || !form.elements.year.validity.valid || !/^\d{4}$/.test(year))
    return
  timer = setTimeout(async () => {
    try {
      const response = await api('candidates?' + new URLSearchParams({ name, year }))
      if (turn === sequence) $('matches').innerHTML = matches(response.candidates)
    } catch {
      if (turn === sequence) $('matches').textContent = 'We’ll check for duplicates when you submit.'
    }
  }, 400)
}

async function launch(data) {
  const settings = { ship, minutes: Number(data.minutes), mode: data.mode, target, share: !!data.share }
  const run = await owner('start', settings)
  // The dossier may contain user-contributed text. Do not interpolate it into an owner instruction.
  const prompt = agentPrompt(run, { ...settings, subject: 'the assigned ship' })
  const copied = await copyText(prompt)
  form.hidden = true
  result.hidden = false
  result.innerHTML = `<h2>${copied ? 'Prompt copied.' : 'Your prompt is ready.'}</h2>
    <p>${copied ? 'Paste it' : 'Copy the prompt below and paste it'} into a new chat. Your code expires ${date(run.expires)}.</p>
    <details${copied ? '' : ' open'}><summary>View private prompt</summary>
      <textarea id="prompt" readonly rows="8" aria-label="Agent prompt"></textarea>
    </details>
    <button id="again">Copy again</button>
    <p class="hint">Keep the code private. Revoke it in <a href="/#log">My log</a>. To stop the research, stop your agent too.</p>`
  $('prompt').value = prompt
  $('again').onclick = async () => {
    if (await copyText(prompt)) $('again').textContent = 'Copied'
    else {
      $('prompt').closest('details').open = true
      $('prompt').select()
    }
  }
  if (copied) result.focus()
  else $('prompt').select()
}

function otherSlug(raw) {
  const u = new URL(raw)
  const slug = /^\/wrecks\/([a-z0-9-]+)\/?$/.exec(u.pathname)?.[1]
  if (
    !slug ||
    u.username ||
    u.password ||
    !['https://everylostship.com', 'https://www.everylostship.com', location.origin].includes(u.origin)
  )
    throw Error('Use the link to a ship page on Every Lost Ship.')
  if ('w:' + slug === ship) throw Error('Choose a different record to link.')
  return slug
}

async function preview(data) {
  data.ship = ship
  data.share = !privateOnly && !!data.share
  if (adding) data.year = Number(data.year)
  if (target && existing) data.target = target
  if (!requestID) requestID = crypto.randomUUID()
  data.idempotency = requestID
  let relation = ''
  if (existing && $('other').value) {
    const slug = otherSlug($('other').value)
    data.related = 'w:' + slug
    const linked = await api('case/' + data.related)
    relation = `<p>Possible connection · <a href="/wrecks/${slug}" target="_blank" rel="noopener">${html(linked.name)} · ${html(linked.year)}</a></p>`
  }
  let notice =
    ship === 'collection'
      ? 'Your suggestion goes to the project privately.'
      : 'This will stay private. We won’t publish it or contact anyone.'
  if (data.share && data.excerpt?.length < 32)
    throw Error('Include at least 32 characters in the quote or turn off sharing.')
  if (data.share) {
    const profile = await owner('me')
    const author = profile.github ? '@' + profile.github : profile.alias
    notice = `If the passage matches, the details above may appear as a lead with the archive link, date and your byline, <strong>${html(author)}</strong>. Your quote and notes stay private.`
  }
  pending = data
  review.innerHTML = `<h2>${data.share ? 'Check your public details' : 'Check your private note'}</h2>
    <div class="inset">
      ${
        privateOnly
          ? ''
          : adding
            ? `<p>${html(data.name)} · ${data.year} · ${html(data.region)}</p><p>Next step · ${html(gaps.primary)}</p>`
            : `<p>${html(record.name)} · ${html(verdicts[data.verdict])}</p>
           <p>${html(fields[data.field])} · <strong>${html(data.value)}</strong>${data.anchor ? ' with “' + html(data.anchor) + '”' : ''}</p>
           <p>Next step · ${html(gaps[data.gap])}</p>
           ${target ? '<p>Linked to the earlier clue.</p>' : ''}${relation}`
      }
      ${data.url ? `<p>${html(data.url)}</p>` : ''}
      ${data.share ? '' : `<p>${html(data.reasoning || data.excerpt)}</p>`}
    </div>
    <p>${notice}</p>
    <button id="submit-report">${data.share ? 'Check and share' : ship === 'collection' ? 'Send suggestion' : 'Save privately'}</button>
    <button id="edit-report" class="secondary">Edit</button>`
  $('submit-report').onclick = save
  $('edit-report').onclick = () => {
    warning.replaceChildren()
    review.hidden = true
    form.hidden = false
    form.querySelector('input,textarea,select').focus()
  }
  form.hidden = true
  review.hidden = false
  review.focus()
}

function error(e) {
  warning.textContent =
    e.message === 'Failed to fetch' ? 'We couldn’t reach the server. Try again.' : e.message
  if (e.candidates?.length) warning.insertAdjacentHTML('beforeend', matches(e.candidates))
  warning.focus()
}
function privateReason(response) {
  if (ship === 'collection') return 'The project has your suggestion. It won’t appear publicly.'
  if (!pending.share) return 'You can find this in your private log.'
  if (response.duplicate) return 'This source already has a credit.'
  const explanations = {
    'manual source': 'We can’t check that archive automatically yet.',
    'value missing from excerpt': 'The quote was too short or didn’t include the detail you added.',
    'connection missing': 'We couldn’t connect the detail to a second clue in the same passage.',
    'name too general': 'We need a more distinctive name to link this record.',
    'archive unavailable': 'We couldn’t read the archive page.',
    'excerpt not found': 'We couldn’t find that exact passage on the page.',
    'missing evidence of loss': 'We couldn’t tell from that passage how the ship was lost.',
  }
  return explanations[response.check] || 'Only new matching clues are shared.'
}
async function save() {
  const submit = $('submit-report')
  const edit = $('edit-report')
  submit.disabled = edit.disabled = true
  submit.textContent = 'Saving…'
  warning.replaceChildren()
  try {
    const response = await owner('contribute', pending)
    result.innerHTML = `<h2>${response.posted ? 'Your lead is public.' : 'Saved privately.'}</h2>
      <p>${response.posted ? `<a href="/finding/${html(response.receipt)}">View your contribution →</a>` : privateReason(response)}</p>
      <p class="receipt">Receipt · ${html(response.receipt)}</p>
      <p><a href="/#log">Open My log</a> to see your notes${response.posted ? ', hide your clue or link GitHub' : ''}.</p>`
    review.hidden = true
    result.hidden = false
    result.focus()
  } catch (e) {
    submit.disabled = edit.disabled = false
    submit.textContent = 'Try again'
    error(e)
  }
}
form.oninput = () => {
  requestID = null
}
form.onsubmit = async (event) => {
  event.preventDefault()
  const data = Object.fromEntries(
    Array.from(new FormData(form), ([k, v]) => [k, v.trim()]).filter(([, v]) => v),
  )
  $('sheet').disabled = true
  warning.replaceChildren()
  try {
    if (agent) await launch(data)
    else await preview(data)
  } catch (e) {
    error(e)
  } finally {
    $('sheet').disabled = false
  }
}
setup().catch((e) => {
  $('form-intro').textContent = ''
  error(e)
})
