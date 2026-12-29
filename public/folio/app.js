import { extract } from './extract.js'
import { readFile } from './file.js'
import { validatePacket, review } from './review.js'

const $ = selector => document.querySelector(selector)
const fields = {
  'sinking.date': 'Sinking date', 'grounding.date': 'Grounding date',
  'collision.date': 'Collision date', 'fire.date': 'Fire date',
  'abandonment.date': 'Abandonment date', 'loss.date': 'Loss date',
  'incident.area': 'Incident area', 'voyage.origin': 'Voyage origin',
  'voyage.destination': 'Voyage destination', 'vessel.kind': 'Vessel type',
  'tonnage.gross': 'Gross tonnage', 'tonnage.net': 'Net tonnage',
  'vessel.name': 'Vessel name', 'vessel.flag': 'Flag',
}
const states = { agreement: 'Agreement', single: 'One reading', conflict: 'Conflict' }
const count = (n, label) => n.toLocaleString() + ' ' + label + (n === 1 ? '' : 's')
const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
function el(tag, text, className) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (className) node.className = className
  return node
}
function link(label, href) {
  const a = el('a', label)
  a.href = href
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
function external(href) {
  if (typeof href !== 'string' || !URL.canParse(href)) return null
  const url = new URL(href)
  return url.protocol === 'https:' && !url.username && !url.password ? url : null
}
function lloydPage(url, year, number) {
  if (!Number.isInteger(year) || !/^\d{4}$/.test(year) || !Number.isSafeInteger(number) || number < 1) return false
  if (url.href === 'https://archive.org/download/HECCR1890/' + year + '.pdf#page=' + number) return true
  // Internet Archive scan links count leaves from zero.
  const scan = url.href.match(/^https:\/\/archive\.org\/(?:download|details)\/HECCR1890\/(\d{4})\/page\/n(\d+)(?:\.jpg|\/mode\/1up)?$/)
  return scan && Number(scan[1]) === year && Number(scan[2]) + 1 === number
}
function identity(details, doc) {
  const url = external(doc.url)
  const label = [doc.year, doc.kind.toUpperCase(), url?.hostname, 'Source details'].filter(Boolean)
  details.replaceChildren(el('summary', label.join(' · ')), el('code', 'SHA-256 ' + doc.sha256))
  if (url) details.append(link('Original document ↗', url))
}
function mode(local) {
  $('#collection').hidden = local
  $('#local').hidden = !local
  $('#browse').setAttribute('aria-pressed', !local)
  $('#private').setAttribute('aria-pressed', local)
  $('#error').textContent = $('#message').textContent = ''
}
$('#browse').onclick = () => mode(false)
$('#private').onclick = () => mode(true)

// Keep the selected page when narrowing the index, if it still matches.
let pages = [], selected
function showSource(entry, rows) {
  selected = entry
  const { doc, page } = entry
  const source = $('#source')
  const head = el('div', null, 'line')
  const title = el('div')
  const details = el('details')
  identity(details, doc)
  title.append(el('div', 'Page ' + page.number, 'caption'), el('h2', doc.title), details)
  const actions = el('div', null, 'source-links')
  const url = external(page.href)
  if (url) {
    const original = link('Open original page ↗', url)
    original.className = 'primary'
    actions.append(original)
    const year = doc.year, number = page.number
    if (lloydPage(url, year, number)) {
      actions.append(link('Check with an agent →', '/donate?target=folio/' + year + '/' + number))
    }
  }
  head.append(title, actions)
  const where = el('div', null, 'where')
  const locate = el('button','Locate on my PDF')
  locate.onclick = () => {
    $('#original').value = ''
    $('#original').onchange = () => load($('#original').files[0], false, entry)
    $('#original').click()
  }
  where.append(el('span', 'Have the original file? '),locate)
  where.append(' · ',link('Download citations', '/folio/collection.json'))
  const table = el('table')
  const heading = table.createTHead().insertRow()
  const columns = ['Vessel', 'Field', 'Value', 'Page check']
  for (const label of columns) heading.append(el('th', label))
  const body = table.createTBody()
  for (const reading of rows) {
    const { vessel, field, value, state, slug } = reading
    const tr = body.insertRow()
    const ship = tr.insertCell()
    if (typeof slug === 'string' && /^[a-z0-9-]{1,100}$/.test(slug)) {
      ship.append(link(vessel + ' ↗', '/wrecks/' + slug))
    } else ship.textContent = vessel
    tr.insertCell().textContent = fields[field] || field
    tr.insertCell().textContent = value
    const check = el('summary', states[state] || 'Unchecked', 'state')
    if (Object.hasOwn(states, state)) check.classList.add(state)
    const reference = el('details')
    reference.append(check, el('code', reading.id))
    const box = reading.boxes?.find(Array.isArray)
    if (box) {
      const plan = el('div',null,'plan')
      plan.style.aspectRatio = page.width + ' / ' + page.height
      for (const b of reading.boxes) markBox(plan,b)
      reference.prepend(check,plan,el('small', 'Starts ' + Math.round(box[1] / 100) + '% down page ' + page.number))
    }
    tr.insertCell().append(reference)
  }
  source.replaceChildren(head,
    el('p', 'Agreement means readers found the same value on this page. They can share a mistake. Look for an independent account before treating it as fact.', 'note'),
    table, where)
  if (!rows.length) source.append(el('p', 'No readings yet for this page.'))
}
function filter() {
  const query = fold($('#vessel').value.trim()), field = $('#field').value
  const matches = []
  let total = 0
  for (const entry of pages) {
    const rows = entry.page.readings.filter(r => (!field || r.field === field) && fold(r.vessel).includes(query))
    if (rows.length || (!query && !field)) matches.push({ entry, rows })
    total += rows.length
  }
  $('#count').textContent = count(matches.length, 'page') + ' · ' + count(total, 'reading')
  $('#empty').hidden = !!matches.length
  $('#spread').hidden = !matches.length
  if (!matches.length) return
  const list = $('#pages'), jump = $('#jump')
  list.replaceChildren()
  jump.replaceChildren()
  function choose(i) {
    list.querySelector('[aria-current]')?.removeAttribute('aria-current')
    list.children[i].setAttribute('aria-current', 'page')
    jump.selectedIndex = i
    showSource(matches[i].entry, matches[i].rows)
  }
  matches.forEach(({ entry: { doc, page }, rows }, i) => {
    const name = [doc.year, 'Page ' + page.number].filter(Boolean).join(' · ')
    const item = el('button')
    item.append(el('strong', name), el('span', doc.title), el('small', count(rows.length, 'reading')))
    item.onclick = () => choose(i)
    list.append(item)
    jump.add(new Option(name + ' · ' + doc.title, i))
  })
  jump.onchange = () => choose(jump.selectedIndex)
  choose(Math.max(0, matches.findIndex(m => m.entry === selected)))
  const active = list.querySelector('[aria-current]')
  list.scrollTop = active.offsetTop - list.clientHeight / 3
}
async function collection() {
  const loading = $('#loading')
  loading.textContent = 'Opening the collection…'
  try {
    const res = await fetch('/folio/collection.json', { credentials: 'omit' })
    if (!res.ok) throw new Error()
    const { documents } = await res.json()
    pages = documents.flatMap(doc => doc.pages.map(page => ({ doc, page })))
    if (!pages.length) {
      loading.textContent = 'There are no public pages yet. You can still open a local packet.'
      return
    }
    const available = new Set(pages.flatMap(({ page }) => page.readings.map(r => r.field)))
    $('#field').length = 1
    for (const [key, label] of Object.entries(fields)) {
      if (available.has(key)) $('#field').add(new Option(label, key))
    }
    filter()
    loading.hidden = true
    $('#filters').hidden = false
  } catch {
    const retry = el('button', 'Try again')
    retry.onclick = collection
    loading.replaceChildren('The collection couldn’t load. Local packets still work. ', retry)
  }
}
$('#vessel').oninput = $('#field').onchange = filter
$('#clear').onclick = () => {
  $('#vessel').value = $('#field').value = ''
  filter()
}
collection()

const editionMenu = $('#edition')
$('#returns').ontoggle = async function () {
  if (!this.open || editionMenu.length) return
  $('#limit').textContent = 'Loading editions…'
  try {
    const res = await fetch('/data/library.json', {credentials:'omit'})
    if (!res.ok) throw Error()
    const volumes = (await res.json()).returns
    for (const {year} of volumes) editionMenu.add(new Option(String(year),year))
    editionMenu.value = '1906'
    editionMenu.onchange = () => {
      const max = volumes[editionMenu.selectedIndex].pages
      $('#leaf').max = max
      if ($('#leaf').valueAsNumber > max) $('#leaf').value = 1
      $('#limit').textContent = 'of ' + max
    }
    editionMenu.onchange()
    $('#assignment button').disabled = false
  } catch {
    $('#limit').textContent = 'Couldn’t load the archive. Close and reopen to retry.'
  }
}
$('#assignment').onsubmit = event => {
  event.preventDefault()
  location.assign('/donate?target=folio/' + editionMenu.value + '/' + $('#leaf').valueAsNumber)
}

// Packet data lives only in memory. Keep the previous session intact on a failed import.
let packet, results, page, focus, hits = [], hit = -1
const chosen = new Set()
const pageMenu = $('#page'), words = $('#words'), viewer = $('#viewer')
const scan = $('#scan'), overlay = $('#overlay')
function updateExport() {
  $('#save').disabled = !chosen.size
  $('#save').textContent = 'Export selected (' + chosen.size + ')'
}
function showReadings() {
  const list = $('#readings')
  list.replaceChildren()
  $('#total').textContent = results.length ? count(results.length, 'local reading') : 'Explore the transcript'
  if (!results.length) list.append(el('p', 'Search for a name, select a passage in text view or import agent readings.'))
  for (const { proposal: p, status, reason, passage, origin } of results) {
    const anchored = status === 'anchored'
    const card = el('article')
    const heading = el('div', null, 'line')
    const show = el('button', 'Page ' + p.page + ' · ' + origin)
    show.disabled = !anchored
    if (focus === p) show.setAttribute('aria-current', 'true')
    show.onclick = () => {
      goTo(packet.pages.findIndex(x => x.number === p.page), p)
      show.setAttribute('aria-current', 'true')
      if (matchMedia('(max-width: 800px)').matches) viewer.scrollIntoView({ block: 'center' })
    }
    heading.append(show, el('span', anchored ? 'Anchored' : 'Rejected', anchored ? 'agreement' : 'conflict'))
    card.append(heading, el('h4', p.vessel), el('div', (fields[p.field] || p.field) + ' · ' + p.value))
    if (passage) card.append(el('blockquote', passage))
    if (reason) card.append(el('p', reason, 'note'))
    if (anchored) {
      const input = el('input')
      input.type = 'checkbox'
      input.setAttribute('aria-label', 'Select for export: ' + p.vessel + ', ' + p.field + ', ' + p.value)
      input.checked = chosen.has(p)
      input.onchange = () => {
        if (input.checked) chosen.add(p)
        else chosen.delete(p)
        updateExport()
      }
      const label = el('label')
      label.append(input, ' Select for export')
      card.append(label)
      show.textContent += ' · Show words'
    }
    list.append(card)
  }
  updateExport()
}
function markBox(parent,[l,t,r,b]) {
  const mark = el('i')
  Object.assign(mark.style, { left:l/100+'%', top:t/100+'%', width:(r-l)/100+'%', height:(b-t)/100+'%' })
  parent.append(mark)
}
function paint() {
  for (const word of words.querySelectorAll('.marked')) word.classList.remove('marked')
  overlay.replaceChildren()
  $('#info').textContent = [count(page.words.length, 'word'), page.method, page.width + ' × ' + page.height].join(' · ')
  if (!focus) return
  if (focus.boxes) {
    for (const b of focus.boxes) markBox(overlay,b)
    if (scan.hidden) return
  } else for (let i = focus.start; i < focus.end; i++) {
    words.children[i].classList.add('marked')
    const box = page.words[i].box
    if (box) markBox(overlay,box)
  }
  if (!overlay.childElementCount && !scan.hidden) {
    $('#info').textContent = 'No image coordinates for these words. Switch to text to see the passage.'
    return
  }
  const target = scan.hidden ? words.children[focus.start] : overlay.firstElementChild
  viewer.scrollTop = target.offsetTop - viewer.clientHeight / 3
  viewer.scrollLeft = target.offsetLeft - viewer.clientWidth / 3
}
function toggleView(image) {
  scan.hidden = !image
  words.hidden = image
  $('#view').textContent = image ? 'Show text' : 'Show image'
  $('#zoom').hidden = !image
  $('#manual').hidden = image
  viewer.scrollTop = viewer.scrollLeft = 0
}
// Decode only embedded JPEG bytes. No packet field is used as an image URL.
async function draw(current) {
  const canvas = $('canvas')
  canvas.width = 0
  $('#view').hidden = true
  const prefix = 'data:image/jpeg;base64,'
  if (!current.image?.startsWith(prefix)) return
  try {
    const bytes = Uint8Array.from(atob(current.image.slice(prefix.length)), c => c.charCodeAt(0))
    if (bytes[0] !== 255 || bytes[1] !== 216) throw new Error()
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
    if (current === page) {
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d').drawImage(bitmap, 0, 0)
      $('#view').hidden = false
      paint()
    }
    bitmap.close()
  } catch {
    if (current === page) $('#info').textContent += ' · Image unavailable'
  }
}
function goTo(index, span = null) {
  const current = packet.pages[index]
  if (!current) return
  $('#readings').querySelector('[aria-current]')?.removeAttribute('aria-current')
  focus = span
  if (page !== current) {
    page = current
    pageMenu.selectedIndex = index
    $('#prev').disabled = index === 0
    $('#next').disabled = index === packet.pages.length - 1
    resetManual()
    words.replaceChildren()
    for (const word of page.words) words.append(el('span', word.text), ' ')
    if (!page.words.length) words.textContent = 'No text on this page.'
    toggleView(false)
    draw(page)
  }
  paint()
}
pageMenu.onchange = () => goTo(pageMenu.selectedIndex)
$('#prev').onclick = () => goTo(pageMenu.selectedIndex - 1)
$('#next').onclick = () => goTo(pageMenu.selectedIndex + 1)
$('#view').onclick = () => { toggleView(scan.hidden); paint() }
$('#zoom').onclick = () => {
  $('#zoom').textContent = scan.classList.toggle('large') ? 'Fit image' : 'Enlarge image'
  paint()
}
function moveHit(step) {
  hit = (hit + step + hits.length) % hits.length
  $('#matches').textContent = (hit + 1) + ' / ' + hits.length
  goTo(hits[hit].index, hits[hit])
}
$('#find').oninput = () => {
  const query = fold($('#find').value.trim()).slice(0,200).split(/\s+/)
  hits = []
  hit = -1
  if (query[0]) packet.pages.forEach(({ words }, index) => {
    const text = words.map(w => fold(w.text))
    text.forEach((_, start) => {
      if (query.every((part, i) => text[start + i]?.includes(part))) {
        hits.push({ index, start, end: start + query.length })
      }
    })
  })
  $('#back').disabled = $('#forward').disabled = !hits.length
  if (hits.length) moveHit(1)
  else {
    $('#matches').textContent = query[0] ? 'No matches' : ''
    goTo(pageMenu.selectedIndex)
  }
}
$('#back').onclick = () => moveHit(-1)
$('#forward').onclick = () => moveHit(1)
$('#find').onkeydown = e => {
  if (e.key === 'Enter' && hits.length) moveHit(e.shiftKey ? -1 : 1)
}

function proposalKey(p) {
  return JSON.stringify([p.page, p.start, p.end, p.vessel, p.field, p.value])
}

// Browser selections can start inside a word or in the space between spans.
let selection
const property = $('#property')
for (const [key, label] of Object.entries(fields)) property.add(new Option(label, key))
property.onchange = () => {
  $('#value').placeholder = property.value.endsWith('.date') ? 'YYYY-MM-DD' : ''
}
function resetManual() {
  selection = null
  $('#add').reset()
  property.onchange()
  $('#check').disabled = true
  $('#feedback').textContent = ''
  $('#excerpt').textContent = 'Select a passage to begin.'
}
document.onselectionchange = () => {
  const s = window.getSelection()
  if (!page || !s || s.isCollapsed || !words.contains(s.anchorNode) || !words.contains(s.focusNode)) return
  const range = s.getRangeAt(0)
  const spans = Array.from(words.children)
  const start = spans.findIndex(word => range.intersectsNode(word))
  if (start < 0) return
  const end = spans.findLastIndex(word => range.intersectsNode(word)) + 1
  selection = { page: page.number, start, end }
  $('#excerpt').textContent = page.words.slice(start, end).map(w => w.text).join(' ')
  $('#check').disabled = false
  $('#feedback').textContent = ''
}
$('#add').onsubmit = async event => {
  event.preventDefault()
  if (!selection || busy) return
  const draft = selection
  const proposal = { ...draft, vessel: $('#name').value.trim(), field: property.value, value: $('#value').value.trim() }
  $('#check').disabled = true
  try {
    const [item] = await review(packet, [proposal])
    if (draft !== selection) return
    if (item.status !== 'anchored') {
      $('#feedback').textContent = item.reason || 'These words don’t support the reading.'
      return
    }
    if (results.some(r => proposalKey(r.proposal) === proposalKey(proposal))) {
      $('#feedback').textContent = 'This reading is already on the list.'
      return
    }
    results.unshift({ ...item, origin: 'Manual' })
    showReadings()
    $('#readings').scrollTop = 0
    resetManual()
    $('#feedback').textContent = 'Reading added. Select it in the list to include it in your export.'
  } catch {
    $('#feedback').textContent = 'Check the passage, field and value and try again.'
  } finally {
    $('#check').disabled = !selection
  }
}
async function importReadings(data) {
  if (data?.sha256 !== packet.document.sha256) {
    throw new Error('The SHA-256 doesn’t match this document. Open readings for the same original file.')
  }
  if (!Array.isArray(data.proposals) || !data.proposals.every(p => p && typeof p === 'object' &&
      [p.page, p.start, p.end].every(Number.isSafeInteger) &&
      [p.vessel, p.field, p.value].every(s => typeof s === 'string'))) {
    throw new Error('Expected a JSON file with a SHA-256 and a list of proposals.')
  }
  const proposals = data.proposals.map(({ page, start, end, vessel, field, value }) =>
    ({ page, start, end, vessel, field, value }))
  if (proposals.length + results.length > 2000) throw Error('Use fewer than 2,000 readings in one session.')
  const checked = await review(packet, proposals)
  const known = new Map(results.map(r => [proposalKey(r.proposal), r]))
  for (const item of checked) {
    const key = proposalKey(item.proposal)
    const existing = known.get(key)
    if (existing) {
      if (existing.origin === 'Local') existing.origin = 'Local + agent'
    } else known.set(key, { ...item, origin: 'Agent' })
  }
  results = [...known.values()]
  showReadings()
  $('#message').textContent = 'Checked ' + count(checked.length, 'agent reading') + '. Identical readings appear once.'
}
async function openPacket(data) {
  validatePacket(data)
  if (!data.pages.length) throw new Error('This packet has no pages.')
  const checked = await review(data, extract(data))
  results = checked.map(item => ({ ...item, origin: 'Local' }))
  packet = data
  chosen.clear()
  $('#intro').hidden = true
  $('#workspace').hidden = false
  $('#title').textContent = packet.document.title
  identity($('#identity'), packet.document)
  pageMenu.replaceChildren()
  packet.pages.forEach((p, i) => pageMenu.add(new Option('Page ' + p.number, i)))
  $('#find').value = ''
  $('#find').oninput()
  showReadings()
  $('#message').textContent = ''
}
let busy = false, pdfFile
const chooser = $('#choose')
function choosePage() {
  chooser.returnValue = ''
  chooser.showModal()
  $('#number').select()
  return new Promise(resolve => chooser.addEventListener('close', () => {
    resolve(chooser.returnValue === 'read' ? $('#number').valueAsNumber : null)
  }, { once:true }))
}
$('#another').onclick = () => load(pdfFile, false)

function showReferences(edition) {
  const panel = $('#reference')
  panel.replaceChildren()
  panel.hidden = !edition
  if (!edition) return
  panel.append(el('strong','Original PDF matches the public edition'))
  for (const reading of edition.page.readings) {
    const button = el('button',reading.vessel+' · '+fields[reading.field]+' · '+reading.value)
    button.onclick = () => {
      toggleView(true)
      goTo(0,reading)
      if (matchMedia('(max-width: 800px)').matches) viewer.scrollIntoView({block:'center'})
    }
    panel.append(button)
  }
  panel.querySelector('button').click()
}
async function load(file, agent, target) {
  if (!file || busy) return
  busy = true
  mode(true)
  $('#open').disabled = $('#import').disabled = true
  $('#message').textContent = 'Checking file locally…'
  try {
    if (file.size > (agent ? 8 : 128) * 1024**2) throw Error('File too large. Try a smaller selection.')
    if (agent) return await importReadings(JSON.parse(await file.text()))
    const pdf = /\.pdf$/i.test(file.name)
    if (pdf && !target) {
      $('#number').value = pdfFile === file ? packet.pages[0].number + 1 : 1
      const number = await choosePage()
      if (!number) { $('#message').textContent = ''; return }
    }
    const raw = /\.(?:pdf|jpe?g|png|txt)$/i.test(file.name)
    const data = raw
      ? await readFile(file, target?.page.number ?? (pdf ? $('#number').valueAsNumber : 1), msg => { $('#message').textContent = msg })
      : JSON.parse(await file.text())
    const edition = raw && pdf && pages.find(e=>e.doc.sha256===data.document.sha256 && e.page.number===data.pages[0].number)
    if (target && target !== edition) throw Error('Choose the original PDF linked on that page. This file has a different SHA-256.')
    await openPacket(data)
    showReferences(edition)
    pdfFile = pdf ? file : null
    $('#another').hidden = !pdf
    if (raw && data.pages[0].image) {
      toggleView(true)
      paint()
    }
  } catch (err) {
    $('#message').textContent = ''
    $('#error').textContent = err instanceof SyntaxError ? 'Couldn’t read JSON. Choose a valid JSON file.' :
      'Couldn’t open this file. ' + String(err.message).slice(0, 240)
  } finally {
    busy = false
    $('#open').disabled = $('#import').disabled = false
  }
}
for (const [button, input] of [['#open', '#packet'], ['#import', '#agent']]) {
  $(button).onclick = () => $(input).click()
  $(input).onchange = () => {
    load($(input).files[0], input === '#agent')
    $(input).value = ''
  }
}
document.ondragover = event => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  $('#drop').hidden = false
}
document.ondragleave = event => {
  if (!event.relatedTarget) $('#drop').hidden = true
}
document.ondrop = event => {
  event.preventDefault()
  $('#drop').hidden = true
  load(event.dataTransfer.files[0], false)
}
$('#save').onclick = () => {
  download('readings-', { sha256: packet.document.sha256, proposals: [...chosen] })
}
$('#download').onclick = () => download('packet-', packet)
function download(prefix, data) {
  const json = JSON.stringify(data)
  const href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  const a = el('a')
  a.href = href
  a.download = prefix + packet.document.sha256.slice(0, 12) + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 30000)
}
