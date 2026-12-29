'use strict'
const $ = (s) => document.querySelector(s),
  by = (id) => document.getElementById(id)
let viewportWidth, viewportHeight
function measure() {
  viewportWidth = by('map').clientWidth
  viewportHeight = by('map').clientHeight
}
const mapWidth = () => viewportWidth,
  mapHeight = () => viewportHeight
const DEG = Math.PI / 180
const sites = [
  [
    'Cocoa Beach',
    'Florida, USA',
    -80.56,
    28.32,
    10.55,
    [
      [-80.61, 28.395, 'Cape Canaveral'],
      [-80.609, 28.318, 'Cocoa Beach'],
      [-80.69, 28.358, 'Merritt Island'],
    ],
  ],
  [
    'Bahamas',
    'Exuma Sound',
    -76.355,
    24.17,
    10.87,
    [
      [-76.47, 24.17, 'Staniel Cay'],
      [-76.397, 24.012, 'Black Point'],
    ],
  ],
  [
    'Norway',
    'Geirangerfjord',
    6.963,
    62.135,
    11.82,
    [
      [7.205, 62.1, 'Geiranger'],
      [6.97, 62.12, 'Hellesylt'],
      [7.16, 62.26, 'Eidsdal'],
    ],
  ],
  [
    'Greek Isles',
    'Cyclades',
    25.325,
    37.016,
    10.04,
    [
      [25.15, 37.085, 'Paros'],
      [25.48, 37.059, 'Naxos'],
      [25.22, 36.992, 'Antiparos'],
    ],
  ],
  [
    'New York',
    'Upper Bay, USA',
    -74.044,
    40.657,
    11.62,
    [
      [-74.004, 40.722, 'Manhattan'],
      [-73.998, 40.667, 'Brooklyn'],
      [-74.075, 40.717, 'Jersey City'],
      [-74.115, 40.61, 'Staten Island'],
    ],
  ],
  ['Pacific', 'South Pacific Ocean', -134.26, -19.34, 6.1, []],
]
let map,
  spot = sites[0],
  vessel = spot.slice(2, 4),
  chart,
  choosing = false
const canvas = by('paint'),
  boat = by('boat')
const surface = canvas.getContext('bitmaprenderer')
const painter = new Worker('/atlas/renderer.js', { type: 'module' })
let ready = false,
  busy,
  queued,
  generation = 0,
  failed = false
function fail(err) {
  failed = true
  console.error(err)
  const msg = by('splash')
  if (msg) {
    msg.textContent = 'The map couldn’t load.'
    const info = document.createElement('small')
    info.textContent = 'Try a browser with WebGL 2, or explore without the map.'
    const link = document.createElement('a')
    link.href = '/investigations/'
    link.textContent = 'Browse investigations →'
    msg.append(info, link)
  } else by('hint').textContent = 'Unable to update the chart. Refresh to try again.'
}
painter.onerror = fail
function pump() {
  if (!ready || busy || !queued || failed) return
  busy = queued
  queued = null
  painter.postMessage(busy)
}
painter.onmessage = ({ data }) => {
  if (data.error) return fail(data.error)
  if (data.ready) {
    ready = true
    pump()
    return
  }
  const job = busy
  busy = null
  if (data.cancelled) return pump()
  if (job.generation === generation && (!queued || job.fast || !chart)) {
    chart = { ...job, ship: data.spread }
    boat.hidden = !data.spread
    by('wake').style.opacity = data.wake ? 1 : 0
    canvas.style.width = job.w + 'px'
    canvas.style.height = job.h + 'px'
    surface.transferFromImageBitmap(data.bitmap)
    canvas.hidden = false
    alignCamera()
    by('splash')?.remove()
  } else data.bitmap.close()
  if (!queued) canvas.dataset.pending = 'false'
  pump()
}
// Keep at most one draw in flight and one replaceable camera snapshot.
function render(fast = false) {
  const c = camera(),
    center = maplibregl.MercatorCoordinate.fromLngLat(c)
  const pad = fast ? 210 : 160
  const width = mapWidth(),
    height = mapHeight(),
    z = map.getZoom()
  const prev = queued || busy || chart
  if (
    prev &&
    prev.generation === generation &&
    prev.fast === fast &&
    prev.z === z &&
    prev.width === width &&
    prev.height === height &&
    prev.center.x === center.x &&
    prev.center.y === center.y
  )
    return
  queued = {
    generation,
    center: { x: center.x, y: center.y },
    location: { lng: c.lng, lat: c.lat },
    z,
    width,
    height,
    w: width + pad * 2,
    h: height + pad * 2,
    vessel,
    spot,
    boatSize: matchMedia('(max-width:820px)').matches ? 79 : 122,
    dpr: devicePixelRatio || 1,
    fast,
  }
  if (busy && !fast) painter.postMessage({ cancel: true })
  canvas.dataset.pending = 'true'
  pump()
}
function changeChart() {
  generation++
  boat.hidden = true
}
const camera = () => map.getCenter(),
  dim = () => 512 * 2 ** map.getZoom()
let seed = 1003
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
function alignCamera() {
  if (choosing) return
  const c = maplibregl.MercatorCoordinate.fromLngLat(camera()),
    s = chart ? 2 ** (map.getZoom() - chart.z) : 1,
    W = dim()
  const dx = chart ? chart.center.x - c.x : 0
  const far =
    map.getZoom() < spot[4] - 3.8 ||
    Math.abs(camera().lat - spot[3]) > Math.max(0.4, (mapHeight() * 275) / W) ||
    Math.abs(camera().lng - spot[2]) > Math.max(0.6, (mapWidth() * 275) / W)
  const sub = far
    ? Math.abs(camera().lat).toFixed(1) +
      '°' +
      (camera().lat < 0 ? 'S' : 'N') +
      '  ' +
      Math.abs(camera().wrap().lng).toFixed(1) +
      '°' +
      (camera().wrap().lng < 0 ? 'W' : 'E')
    : spot[1]
  if (by('region').textContent !== sub) by('region').textContent = sub
  const title = far ? 'World atlas' : spot[0]
  if (by('town').textContent !== title) by('town').textContent = title
  if (chart) {
    const x = (dx - Math.round(dx)) * W + mapWidth() / 2 - (chart.w * s) / 2,
      y = (chart.center.y - c.y) * W + mapHeight() / 2 - (chart.h * s) / 2
    chart.offset = [x, y, s]
    canvas.style.transform = `translate3d(${x}px,${y}px,0) scale(${s})`
    const away = x >= mapWidth() || y >= mapHeight() || x + chart.w * s <= 0 || y + chart.h * s <= 0
    canvas.hidden = away
  }
  const v = map.project([vessel[0] + 360 * Math.round((camera().lng - vessel[0]) / 360), vessel[1]])
  const size = chart?.boatSize || 122
  const shipScale = Math.min(chart?.ship || 1, Math.max(0.39, map.getZoom() / 8))
  boat.style.transform = `translate3d(${v.x - size / 2}px,${v.y - size * (0.5 + 0.34 * shipScale)}px,0) scale(${shipScale})`
  survey.align()
  const span = (40075 * Math.cos(camera().lat * DEG)) / W,
    bar = span * 92,
    unit = 10 ** Math.floor(Math.log10(bar)),
    km = [5, 2, 1].find((n) => n * unit <= bar) * unit
  const distanceLabel = km < 1 ? Math.round(km * 1000) + ' m' : km + ' km'
  if (by('coord').textContent !== distanceLabel) by('coord').textContent = distanceLabel
  by('scale').style.width = km / span + 'px'
  const maxed = map.getZoom() >= map.getMaxZoom() - 0.01,
    minned = map.getZoom() <= map.getMinZoom() + 0.01
  if (by('plus').disabled !== maxed) by('plus').disabled = maxed
  if (by('minus').disabled !== minned) by('minus').disabled = minned
}
let refresh = 0
function sync() {
  if (choosing) return
  alignCamera()
  if (!chart || refresh || busy || queued) return
  const [x, y, s] = chart.offset
  if (
    s > 1.45 ||
    s < 0.76 ||
    x > -82 ||
    y > -82 ||
    x + chart.w * s < mapWidth() + 82 ||
    y + chart.h * s < mapHeight() + 82
  ) {
    refresh = requestAnimationFrame(() => {
      refresh = 0
      if (map.isMoving()) render(true)
    })
  }
}
function choose(i, place = sites[i]) {
  spot = place
  vessel = place.slice(2, 4)
  closePicker()
  by('town').textContent = spot[0]
  by('region').textContent = spot[1]
  document.querySelectorAll('nav button').forEach((b, j) => b.setAttribute('aria-current', j === i))
  survey.select(vessel, spot[0], true)
}
function closePicker() {
  by('picker').hidden = true
  by('where').setAttribute('aria-expanded', 'false')
}
const norm = (t) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[,.'’ -]+/g, ' ')
    .trim()
let finder,
  queryNumber = 0,
  submitWhenReady = false
function startFinder() {
  if (finder) return
  finder = new Worker('/atlas/finder.js')
  finder.onmessage = ({ data }) => {
    if (data.id !== queryNumber) return
    if (data.error) {
      by('matches').textContent = 'Search unavailable. Try reloading.'
      return
    }
    showMatches(
      data.rows.map(([name, country, admin, x, y]) => {
        const area = country === 'US' ? admin + ', US' : country || 'Ocean'
        return [name, area, () => choose(-1, [name, area, x, y, country ? 10.1 : 5, [[x, y, name]]])]
      }),
    )
    if (submitWhenReady && !by('picker').hidden) by('matches').querySelector('button')?.click()
  }
}
function suggest() {
  const key = norm(by('q').value),
    id = ++queryNumber
  submitWhenReady = false
  by('matches').replaceChildren()
  if (!key) {
    showMatches(sites.map(([n, c], i) => [n, c, () => choose(i)]))
    return
  }
  startFinder()
  finder.postMessage({ id, key })
}
function showMatches(results) {
  const list = by('matches')
  for (let [n, c, fn] of results.slice(0, 7)) {
    let b = document.createElement('button'),
      s = document.createElement('span')
    b.textContent = n
    s.textContent = c
    b.append(s)
    b.onclick = fn
    list.append(b)
  }
  if (!results.length) list.innerHTML = '<p>No match. Try a nearby town.</p>'
}
function openPicker() {
  startFinder()
  by('picker').hidden = false
  by('where').setAttribute('aria-expanded', 'true')
  by('q').value = ''
  suggest()
  by('q').focus()
}
async function init() {
  for (let i = 0; i < 8; i++)
    by('star').insertAdjacentHTML(
      'beforeend',
      `<g transform="rotate(${i * 45}) scale(${i % 2 ? 0.64 : 1})"><path d="M0 -37 5 0H-5Z" fill="#fff7dd"/><path d="M0 -37V0H-5Z" fill="${i ? '#143648' : '#d04424'}"/></g>`,
    )
  for (let i = 0; i < 33; i++) {
    let y = 20 + random() ** 2 * 37,
      x = 193 + random() * 75 - 38,
      w = Math.max(1, random() * (55 - y) * 2)
    by('waterlines').insertAdjacentHTML(
      'beforeend',
      `<path opacity="${0.4 + random() * 0.6}" d="M${x - w / 2} ${y}q${w / 2} -1 ${w} 0"/>`,
    )
  }
  maplibregl.setWorkerCount(1)
  map = new maplibregl.Map({
    container: 'map',
    // Only the solid ocean background is in WebGL. Labels, artwork and survey
    // overlays have their own independent resolution.
    pixelRatio: 0.25,
    fadeDuration: 0,
    renderWorldCopies: true,
    center: sites[0].slice(2, 4),
    zoom: 10.65,
    minZoom: 1.4,
    maxZoom: 13,
    dragRotate: false,
    touchPitch: false,
    pitchWithRotate: false,
    maxPitch: 0,
    attributionControl: false,
    style: {
      version: 8,
      sources: {},
      layers: [{ id: 'ocean', type: 'background', paint: { 'background-color': '#7ac9d4' } }],
    },
  })
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  measure()
  map.on('resize', () => {
    measure()
    if (!choosing) {
      alignCamera()
      render()
    }
  })
  map.on('move', sync)
  map.on('moveend', () => {
    if (!choosing) {
      cancelAnimationFrame(refresh)
      refresh = 0
      if (
        !busy &&
        !queued &&
        chart &&
        !chart.fast &&
        chart.generation === generation &&
        chart.width === mapWidth() &&
        chart.height === mapHeight()
      ) {
        const [x, y, s] = chart.offset
        // A small drag inside our padded chart needs no new bitmap.
        if (s === 1 && x < -90 && y < -90 && x + chart.w > mapWidth() + 90 && y + chart.h > mapHeight() + 90)
          return
      }
      render()
    }
  })

  map.on('click', (e) => {
    if (!by('picker').hidden) {
      closePicker()
      return
    }
    survey.select(e.lngLat.wrap().toArray(), 'Selected area', false)
  })
  by('plus').onclick = () => map.zoomIn({ duration: 330 })
  by('minus').onclick = () => map.zoomOut({ duration: 330 })
  by('home').onclick = survey.fit
  by('info').onclick = () => $('dialog').showModal()
  by('close').onclick = () => $('dialog').close()
  by('where').addEventListener('pointerenter', startFinder, { once: true })
  by('where').onclick = () => (by('picker').hidden ? openPicker() : closePicker())
  by('q').oninput = suggest
  by('q').onkeydown = (e) => {
    if (e.key === 'Enter') {
      const b = $('#matches button')
      if (b) b.click()
      else submitWhenReady = true
    }
  }
  window.addEventListener('keydown', (e) => {
    if ($('dialog[open]')) return
    if (e.key === 'Escape') closePicker()
    if (e.target.tagName === 'INPUT') return
    if (e.key === '/') {
      e.preventDefault()
      openPicker()
    }
    if (/^[1-6]$/.test(e.key)) choose(+e.key - 1)
  })
  sites.forEach(([name], i) => {
    let b = document.createElement('button')
    b.textContent = name
    b.onclick = () => choose(i)
    $('nav').append(b)
  })
  survey.init()
  if (!survey.restore()) choose(0)
  // The research panel can be used while the first chart is painting.
  by('stage').append(by('splash'))
}
// Start the painter while the map library downloads. Bind the controls
// once the library and the research panel scripts have run.
document.addEventListener('DOMContentLoaded', () => init().catch(fail))
