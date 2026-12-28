'use strict'
const $ = (s) => document.querySelector(s),
  by = (id) => document.getElementById(id)
const mapWidth=()=>by('map').clientWidth,mapHeight=()=>by('map').clientHeight
const DEG = Math.PI / 180,
  S = 8388608,
  mod = (x, n) => ((x % n) + n) % n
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
  sel = 0,
  spot = sites[0],
  vessel = spot.slice(2, 4),
  towns,
  terrain,
  sheet,
  chart,
  choosing = false,
  swatch,
  dot,
  sea,
  ink,
  ringIndex
const canvas = by('paint'),
  ctx = canvas.getContext('2d', { willReadFrequently: true }),
  boat = by('boat')
const camera = () => map.getCenter(),
  dim = () => 512 * 2 ** map.getZoom()
let seed = 1003
function random() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
function hash(a, b) {
  let n = Math.imul(a, 1597334677) ^ Math.imul(b, 3812015801)
  n = Math.imul(n ^ (n >>> 16), 2246822519)
  n = Math.imul(n ^ (n >>> 13), 3266489917)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
function surface(n, m = n) {
  let c = document.createElement('canvas')
  c.width = n
  c.height = m
  return c.getContext('2d')
}
async function unpack(name) {
  const file=await fetch('/atlas/'+(name==='shore'?'coast.bin.gz':'places.gz'))
  if(!file.ok) throw Error('Map data unavailable')
  const raw=await file.arrayBuffer()
  if(new Uint8Array(raw)[0]!==31)return new Uint8Array(raw)
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
}
function indexCoast(bytes) {
  const xs = new Int32Array(Math.floor(bytes.length / 2)),
    ys = new Int32Array(xs.length),
    groups = [],
    rings = []
  let n = 0,
    i = 0
  function get() {
    let v = 0,
      k = 0,
      c
    do {
      c = bytes[i++]
      v |= (c & 127) << k
      k += 7
    } while (c > 127)
    return (v >>> 1) ^ -(v & 1)
  }
  while (i < bytes.length) {
    let count = get(),
      end = n + count,
      x = 0,
      y = 0,
      L = Infinity,
      T = Infinity,
      R = -Infinity,
      B = -Infinity,
      first = groups.length
    while (n < end) {
      let stop = Math.min(end, n + 64),
        l = Infinity,
        t = Infinity,
        r = -Infinity,
        b = -Infinity
      for (; n < stop; n++) {
        x += get()
        y += get()
        xs[n] = x
        ys[n] = y
        l = Math.min(l, x)
        r = Math.max(r, x)
        b = Math.max(b, y)
        t = Math.min(t, y)
      }
      groups.push(l, t, r, b, n)
      L = Math.min(L, l)
      R = Math.max(R, r)
      T = Math.min(T, t)
      B = Math.max(B, b)
    }
    rings.push(L, T, R, B, first, groups.length)
  }
  return { xs, ys, groups: new Int32Array(groups), rings: new Int32Array(rings) }
}
// Reject whole rings and skip offscreen runs, retaining winding around the viewport.

function trim(points, axis, sign, limit) {
  const cut = []
  let a = points.length - 2
  if (a < 0) return cut
  let prev = (points[a + axis] - limit) * sign
  for (let i = 0; i < points.length; i += 2) {
    const diff = (points[i + axis] - limit) * sign
    if (diff < 0 !== prev < 0) {
      const t = prev / (prev - diff)
      cut.push(points[a] + t * (points[i] - points[a]), points[a + 1] + t * (points[i + 1] - points[a + 1]))
    }
    if (diff >= 0) cut.push(points[i], points[i + 1])
    prev = diff
    a = i
  }
  return cut
}
function coastline(x0, y0, w, h, world, z) {
  const { xs, ys, groups: g, rings: a } = ringIndex,
    p = new Path2D(),
    u = world / S
  const min = (z < 4 ? 5 : z < 7 ? 3 : 1.5) / u,
    step = (z < 5 ? 1.75 : z < 8 ? 1.5 : 1.45) / u
  for (let k = Math.floor((x0 - 80) / world); k <= Math.floor((x0 + w + 80) / world); k++) {
    let ox = x0 - world * k,
      L = (ox - 80) / u,
      T = (y0 - 80) / u,
      R = (ox + w + 80) / u,
      B = (y0 + h + 80) / u
    for (let j = 0; j < a.length; j += 6) {
      if (
        a[j] > R ||
        a[j + 1] > B ||
        a[j + 2] < L ||
        a[j + 3] < T ||
        (a[j + 2] - a[j] < min && a[j + 3] - a[j + 1] < min)
      )
        continue
      let s = a[j + 4],
        end = a[j + 5],
        i = s ? g[s - 1] : 0,
        px = xs[i],
        py = ys[i],
        points = [px, py]
      for (; s < end; s += 5) {
        let last = g[s + 4]
        if (g[s] > R || g[s + 1] > B || g[s + 2] < L || g[s + 3] < T) {
          const side = g[s] > R ? 0 : g[s + 1] > B ? 1 : g[s + 2] < L ? 2 : 3
          while (s + 5 < end && [g[s + 5] > R, g[s + 6] > B, g[s + 7] < L, g[s + 8] < T][side]) s += 5
          points.push(xs[i], ys[i])
          i = g[s + 4] - 1
          px = xs[i]
          py = ys[i]
          points.push(px, py)
          i++
          continue
        }
        for (; i < last; i++) {
          if (Math.abs(px - xs[i]) + Math.abs(py - ys[i]) < step) continue
          px = xs[i]
          py = ys[i]
          points.push(px, py)
        }
      }
      if (a[j] < L) points = trim(points, 0, 1, L)
      if (a[j + 1] < T) points = trim(points, 1, 1, T)
      if (a[j + 2] > R) points = trim(points, 0, -1, R)
      if (a[j + 3] > B) points = trim(points, 1, -1, B)
      if (points.length < 6) continue
      p.moveTo(points[0] * u - ox, points[1] * u - y0)
      for (let m = 2; m < points.length; m += 2) p.lineTo(points[m] * u - ox, points[m + 1] * u - y0)
      p.closePath()
    }
  }
  return p
}
function assets() {
  const N = 512,
    t = surface(N),
    d = t.createImageData(N, N),
    inked = surface(N),
    dots = surface(N),
    o = surface(N),
    land = surface(1024)
  for (let i = 0; i < d.data.length; i += 4) {
    let v = random(),
      r = v < 0.012 ? 0 : Math.round(255 - random() ** 2 * 128)
    d.data[i] = r
    d.data[i + 1] = r
    d.data[i + 2] = r
    d.data[i + 3] = v < 0.012 ? 148 : 105
  }
  t.putImageData(d, 0, 0)
  by('paper').style.backgroundImage = 'url(' + t.canvas.toDataURL() + ')'
  o.fillStyle = '#7ac9d4'
  o.fillRect(0, 0, N, N)
  for (let i = 0; i < 32000; i++) {
    let x = random() * N,
      y = random() * N
    o.fillStyle = random() > 0.44 ? '#eff6de38' : '#1a668229'
    o.fillRect(x, y, random() ** 5 * 6 + 0.7, random() + 0.35)
  }
  for (let i = 0; i < 1800; i++) {
    let x = random() * N,
      y = random() * N
    o.strokeStyle = random() > 0.8 ? '#2253605a' : '#fff4d147'
    o.lineWidth = 0.65
    o.beginPath()
    o.moveTo(x, y)
    o.lineTo(x + random() * 5, y - random() * 2)
    o.stroke()
  }
  for (let i = 0; i < 16000; i++) {
    let x = random() * N,
      y = random() * N
    dots.fillStyle = random() < 0.5 ? '#0c485980' : '#fff5cfee'
    dots.beginPath()
    dots.arc(x, y, 0.28 + random() * 0.89, 0, Math.PI * 2)
    dots.fill()
  }
  for (let i = 0; i < 8600; i++) {
    let x = random() * N,
      y = random() * N
    inked.fillStyle = random() < 0.52 ? '#142f25cc' : '#fffbcebb'
    inked.fillRect(x, y, 0.5 + random(), 1 + random() * 2)
  }
  for (let i = 0; i < 4; i++) {
    land.save()
    land.translate((i % 2) * 1024, i > 1 ? 1024 : 0)
    land.scale(i % 2 ? -1 : 1, i > 1 ? -1 : 1)
    land.drawImage(terrain, 0, 0, 512, 512)
    land.restore()
  }
  land.fillStyle = '#779c3b29'
  land.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 175; i++) {
    const x = random() * 1024,
      y = random() * 1024,
      r = 30 + random() * 120
    for (let dx of [-1024, 0, 1024])
      for (let dy of [-1024, 0, 1024]) {
        if (x + dx < -r || x + dx > 1024 + r || y + dy < -r || y + dy > 1024 + r) continue
        const grad = land.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r)
        grad.addColorStop(0, '#547c2b50')
        grad.addColorStop(1, '#63873300')
        land.fillStyle = grad
        land.fillRect(x + dx - r, y + dy - r, r * 2, r * 2)
      }
  }
  swatch = ctx.createPattern(land.canvas, 'repeat')
  sea = ctx.createPattern(o.canvas, 'repeat')
  dot = ctx.createPattern(dots.canvas, 'repeat')
  ink = ctx.createPattern(inked.canvas, 'repeat')
}
function pathLine(p, color, width, alpha = 1) {
  ctx.globalAlpha = alpha
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.stroke(p)
  ctx.globalAlpha = 1
}

// A decorative settlement symbol. A town's population sets a rough radius.
function village(a) {
  const size = 0.62 + 0.43 * a
  ctx.scale(size, size)
  ctx.lineWidth = 1.1
  ctx.strokeStyle = '#303d32'
  function shape(points, paint) {
    let p = new Path2D(points)
    ctx.fillStyle = paint
    ctx.fill(p)
    ctx.stroke(p)
  }
  for (let j = a < 0.57 ? 4 : 0; j < 7; j++) {
    ctx.save()
    let i = [1, 3, 0, 4, 1, 3, 2][j]
    ctx.translate((i - 2) * 14 + (j % 3) * 3 - 3, [-13, -12, -6, -6, -1, 1, 4][j])
    let tall = hash(j, (a * 9000) | 0),
      h = 8 + tall * 13
    ctx.scale(0.85 + tall * 0.28, 1)
    ctx.translate(0, -h)
    shape(`M-9 0 H10 V${h} L-9 ${h}Z`, '#f4dc9a')
    shape(`M-9 0 H-1 V${h} H-9Z`, '#b3a56b')
    shape('M-11 0L-5 -7 1 0Z', '#ffe2a0')
    shape('M-5 -7 H6 L12 0 H1Z', tall > 0.5 ? '#c35428' : '#956039')
    ctx.fillStyle = '#45514b'
    for (let f = 2; f < h - 3; f += 5) for (let k = 1; k < 9; k += 4) ctx.fillRect(k, f, 1.8, 2.7)
    ctx.fillRect(-6, h - 6, 2.7, 6)
    ctx.restore()
  }
}
function decorate(p, ox, oy, w, h, z, W) {
  const metros = []
  if (z > 7)
    for (const [, , , lng, lat, pop] of towns) {
      if (pop < 280000) break
      const m = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]),
        r = (Math.min(15, Math.sqrt(pop / 32000)) * W) / (40075 * Math.cos(lat * DEG))
      const x = m.x * W - ox,
        y = m.y * W - oy
      if (x > -r && y > -r && x < w + r && y < h + r) metros.push([x, y, r])
    }
  const spacing = z < 5 ? 174 : 132
  let step = W / 2 ** Math.round(Math.log2(W / spacing))
  let shapex = sheet.width / 2,
    shapey = sheet.height / 2
  const gx = Math.floor(ox / step),
    gy = Math.floor(oy / step)
  for (let j = gy; j * step < oy + h + step; j++)
    for (let i = gx; i * step < ox + w + step; i++) {
      const a = hash(i, j),
        b = hash(j + 4, i + 20),
        c = hash(i - 10, j + 40)
      let x = (i + 0.2 + a * 0.72) * step - ox,
        y = (j + 0.1 + b * 0.78) * step - oy
      if (!ctx.isPointInPath(p, x * chart.dpr, y * chart.dpr, 'evenodd') || c < 0.14) continue
      let lat = Math.abs(Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + oy)) / W))) / DEG)
      if (lat > 70 || z < 4) continue
      let urban = metros.some(([u, v, r]) => (x - u) ** 2 + (y - v) ** 2 < r * r)
      let tile = c < 0.44 ? 3 : lat > 48 ? 1 : lat > 31 ? 2 : 0
      if (urban && a < 0.29) tile = 3
      let size = (tile === 3 ? 82 : 110) * (0.68 + 0.65 * hash(i + 6, j)) * Math.min(1, (z - 3) / 5)
      if (
        !ctx.isPointInPath(p, (x - size * 0.22) * chart.dpr, (y - 7) * chart.dpr, 'evenodd') ||
        !ctx.isPointInPath(p, (x + size * 0.22) * chart.dpr, (y - 7) * chart.dpr, 'evenodd')
      )
        continue
      ctx.save()
      ctx.translate(x, y + size * 0.09)
      if (a > 0.47) ctx.scale(-1, 1)
      if (urban && a >= 0.4) village(a)
      else
        ctx.drawImage(
          sheet,
          (tile % 2) * shapex,
          (tile >> 1) * shapey,
          shapex,
          shapey,
          -size / 2,
          -size,
          size,
          size,
        )
      ctx.restore()
    }
}
function waves(p, ox, oy, w, h, z, W) {
  const step = W / 2 ** Math.round(Math.log2(W / 207))
  for (let j = Math.floor(oy / step) - 1; j * step < oy + h + step; j++)
    for (let i = Math.floor(ox / step) - 1; i * step < ox + w + step; i++) {
      let a = hash(i + 17, j - 19),
        b = hash(j + 15, i + 21),
        c = hash(i - 200, j + 5)
      let x = (i + 0.04 + a * 0.9) * step - ox,
        y = (j + 0.15 + b * 0.82) * step - oy
      if (
        c < 0.23 ||
        [-30, 0, 32, 62].some((offset) =>
          ctx.isPointInPath(p, (x + offset) * chart.dpr, y * chart.dpr, 'evenodd'),
        )
      )
        continue
      ctx.save()
      ctx.translate(x, y)
      ctx.scale(0.53 + b * 0.56, 0.6 + b * 0.54)
      ctx.fillStyle = '#fff1cd'
      ctx.globalAlpha = 0.96
      function wave(x, y) {
        ctx.beginPath()
        ctx.moveTo(x - 34, y + 3)
        ctx.quadraticCurveTo(x - 9, y + 4, x, y - 5)
        ctx.quadraticCurveTo(x + 11, y + 4, x + 39, y + 3)
        ctx.quadraticCurveTo(x + 9, y + 7, x, y - 1)
        ctx.quadraticCurveTo(x - 14, y + 7, x - 34, y + 3)
        ctx.fill()
      }
      wave(0, 0)
      if (c > 0.8) wave(50, 14)
      ctx.restore()
    }
}

const wings = new Path2D(
  'M-17 2 Q-8 -9 1 1 Q10 -10 20 0 Q11 -3 5 4 L10 7 L3 7 L0 5 Q-4 6 -8 3 L-12 4 L-7 1 L-3 1 Q-8 -3 -17 2 Z',
)
function gulls(p, ox, oy, w, h, z, W) {
  const scale = W / 2 ** Math.round(Math.log2(W / 760))
  function flock(x, y, side) {
    if (x < 0 || y < 0 || x > w || y > h || ctx.isPointInPath(p, x * chart.dpr, y * chart.dpr, 'evenodd'))
      return
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(side, 1)
    for (const [dx, dy, size] of [
      [0, 0, 0.94],
      [-41, 27, 0.75],
      [-59, -5, 0.44],
    ]) {
      ctx.save()
      ctx.translate(dx, dy)
      ctx.scale(size, size)
      ctx.rotate(-0.14 + dy / 70)
      ctx.fillStyle = '#fff8dd'
      ctx.strokeStyle = '#25404b'
      ctx.lineWidth = 1.1
      ctx.fill(wings)
      ctx.stroke(wings)
      ctx.restore()
    }
    ctx.restore()
  }
  const v = maplibregl.MercatorCoordinate.fromLngLat(vessel)
  const vx = v.x * W - ox,
    vy = v.y * W - oy
  if (mapWidth() > 650) flock(vx + 154, vy - 213, 1)
  for (let i = Math.floor(ox / scale); i <= (ox + w) / scale; i++)
    for (let j = Math.floor(oy / scale); j <= (oy + h) / scale; j++) {
      const x = (i + 0.2 + hash(i, j) * 0.68) * scale - ox,
        y = (j + 0.16 + hash(i + 5, j) * 0.7) * scale - oy
      if (Math.hypot(x - vx - 90, y - vy + 110) > 455 && hash(j, i) > 0.54) flock(x, y, -1)
    }
}
function render(fast = false) {
  let z = map.getZoom(),
    W = dim(),
    dpr = fast ? 1 : Math.min(1.65, window.devicePixelRatio || 1),
    pad = fast ? 116 : 172
  let center = maplibregl.MercatorCoordinate.fromLngLat(camera()),
    w = mapWidth() + 2 * pad,
    h = mapHeight() + 2 * pad,
    ox = center.x * W - w / 2,
    oy = center.y * W - h / 2
  chart = { z, center, w, h, dpr, fast }
  canvas.style.width = w + 'px'
  canvas.style.height = h + 'px'
  canvas.width = Math.ceil(w * dpr)
  canvas.height = Math.ceil(h * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  let p = coastline(ox, oy, w, h, W, z)
  chart.p = p
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.imageSmoothingQuality = 'high'
  // Keep texture coordinates aligned through continuous zoom until the next detail band.
  const stretch = 2 ** (z - Math.round(z))
  for (let a of [swatch, sea, dot, ink])
    a.setTransform(
      new DOMMatrix().translate(-mod(ox, 1024 * stretch), -mod(oy, 1024 * stretch)).scale(stretch),
    )
  ctx.fillStyle = sea
  ctx.fillRect(0, 0, w, h)
  const f = Math.min(1.06, Math.max(0.06, (z - 3) / 7))
  if (z > 4) {
    pathLine(p, '#b4e7e8', 76 * f, 0.31)
    pathLine(p, '#b0e7e3', 44 * f, 0.42)
    pathLine(p, dot, 109 * f, 0.22)
    pathLine(p, dot, 76 * f, 0.38)
    pathLine(p, dot, 45 * f, 0.84)
    pathLine(p, '#e3f0d7', 17 * f, 0.48)
  }
  waves(p, ox, oy, w, h, z, W)
  ctx.fillStyle = swatch
  ctx.fill(p, 'evenodd')
  ctx.save()
  ctx.clip(p, 'evenodd')
  if (z > 3) {
    pathLine(p, '#96934e', 24 * f, 0.72)
    pathLine(p, ink, 41 * f, 0.82)
    pathLine(p, '#bd803c', 16 * f)
    pathLine(p, '#ffdd94', 14 * f)
    pathLine(p, '#fff1ca', 10 * f)
    pathLine(p, ink, 14 * f, 0.36)
  }
  ctx.restore()
  pathLine(p, '#344842', 0.64 + 0.6 * f, 0.96)
  if (z > 4) decorate(p, ox, oy, w, h, z, W)
  if (z > 5.5) gulls(p, ox, oy, w, h, z, W)
  drawLabels(z, pad, ox, oy, W)
  align()
}
function align() {
  if (!chart || choosing) return
  const c = maplibregl.MercatorCoordinate.fromLngLat(camera()),
    s = 2 ** (map.getZoom() - chart.z),
    W = dim()
  const dx = chart.center.x - c.x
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
  const x = (dx - Math.round(dx)) * W + mapWidth() / 2 - (chart.w * s) / 2,
    y = (chart.center.y - c.y) * W + mapHeight() / 2 - (chart.h * s) / 2
  chart.offset = [x, y, s]
  canvas.style.transform = `translate3d(${x}px,${y}px,0) scale(${s})`
  const v = map.project([vessel[0] + 360 * Math.round((camera().lng - vessel[0]) / 360), vessel[1]])
  const size = boat.offsetWidth
  if (
    chart.ship === undefined &&
    s === 1 &&
    v.x > -50 &&
    v.y > -50 &&
    v.x < mapWidth() + 50 &&
    v.y < mapHeight() + 50
  ) {
    const spread =
      [1, 0.8, 0.6, 0.48].find((f) =>
        [-0.43, 0, 0.43].every((delta) => water(v.x + delta * size * f, v.y)),
      ) || 0.42
    chart.ship = spread
    by('wake').style.opacity = [-0.5, -0.7, -0.9, -1.14].every((delta) =>
      water(v.x + delta * size * spread, v.y),
    )
      ? 1
      : 0
  }
  const shipScale = Math.min(chart.ship || 1, Math.max(0.39, map.getZoom() / 8))

  boat.style.transform = `translate3d(${v.x - size / 2}px,${v.y - size * (0.5 + 0.34 * shipScale)}px,0) scale(${shipScale})`
  survey.align();
  const span = (40075 * Math.cos(camera().lat * DEG)) / W,
    bar = span * 92,
    unit = 10 ** Math.floor(Math.log10(bar)),
    km = [5, 2, 1].find((n) => n * unit <= bar) * unit
  by('coord').textContent = km < 1 ? Math.round(km * 1000) + ' m' : km + ' km'
  by('scale').style.width = km / span + 'px'
  by('plus').disabled = map.getZoom() >= map.getMaxZoom() - 0.01
  by('minus').disabled = map.getZoom() <= map.getMinZoom() + 0.01
}
function drawLabels(z, pad, ox, oy, W) {
  if (z < 7) return
  let boxes = []
  const current = spot[5].filter(
      ([a, b]) =>
        Math.abs(camera().lng - a) < (mapWidth() * 240) / W &&
        Math.abs(camera().lat - b) < (mapHeight() * 240) / W,
    ),
    v = maplibregl.MercatorCoordinate.fromLngLat(vessel)
  const vx = v.x * W - ox,
    vy = v.y * W - oy
  let list = [...current]
  if (!list.length || z > 11.8) {
    const center = camera()
    for (let i = 0; i < towns.length && list.length < 18; i++) {
      let [name, , , x, y] = towns[i]
      if (
        Math.abs(center.lat - y) > (mapHeight() * 240) / W ||
        Math.abs(center.lng - x) > (mapWidth() * 220) / W ||
        list.some((a) => a[2] === name)
      )
        continue
      list.push([x, y, name])
    }
  }
  for (let [a, b, name] of list) {
    const m = maplibregl.MercatorCoordinate.fromLngLat([a, b]),
      x = m.x * W - ox,
      y = m.y * W - oy
    if (x < 0 || x > chart.w || y < 0 || y > chart.h) continue
    ctx.font = `italic 600 ${name === spot[0] ? 20 : 17}px Atlas,Georgia`
    let t = ctx.measureText(name).width,
      side = x < chart.w / 2 ? -1 : 1
    if (x - t - 12 < pad + 9) side = 1
    if (x + t + 12 > chart.w - pad - 9) side = -1
    let l = x + (side === -1 ? -12 - t : 12),
      r = l + t
    if (x < pad || x > chart.w - pad || l < pad + 4 || r > chart.w - pad - 4) continue
    if (
      boxes.some(([u, v, b]) => l < v + 25 && r > u - 25 && Math.abs(y - b) < 36) ||
      (l < vx + boat.offsetWidth * 0.5 &&
        r > vx - boat.offsetWidth * 0.5 &&
        y > vy - boat.offsetWidth &&
        y < vy + 25)
    )
      continue
    boxes.push([l, r, y])
    ctx.lineWidth = 4
    ctx.strokeStyle = '#fff5d5e6'
    ctx.fillStyle = '#173546'
    ctx.strokeText(name, l, y + 5)
    ctx.fillText(name, l, y + 5)
    ctx.beginPath()
    ctx.arc(x, y, 3.6, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fill()
  }
}

let refresh = 0
function sync() {
  if (!chart || choosing) return
  align()
  const [x, y, s] = chart.offset
  if (
    !refresh &&
    (s > 1.42 ||
      s < 0.73 ||
      x > -35 ||
      y > -35 ||
      x + chart.w * s < mapWidth() + 35 ||
      y + chart.h * s < mapHeight() + 35)
  )
    refresh = requestAnimationFrame(() => {
      refresh = 0
      render(map.isMoving())
    })
}
function water(x, y) {
  const [l, t, s] = chart.offset
  return !ctx.isPointInPath(chart.p, ((x - l) * chart.dpr) / s, ((y - t) * chart.dpr) / s, 'evenodd')
}
function choose(i, place = sites[i]) {
  sel = i
  spot = place
  vessel = place.slice(2, 4)
  closePicker()
  by('town').textContent = spot[0]
  by('region').textContent = spot[1]
  document.querySelectorAll('nav button').forEach((b, j) => b.setAttribute('aria-current', j === i))
  survey.select(vessel,spot[0],true)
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
let terms
function suggest() {
  let key = norm(by('q').value),
    list = by('matches')
  list.replaceChildren()
  let results = []
  if (!key) {
    sites.forEach(([n, c], i) => results.push([n, c, () => choose(i)]))
  } else {
    if (!terms) terms = towns.map(([n, c, a]) => [norm(n), norm(n + ' ' + c), norm(n + ' ' + a)])
    for (let i = 0; i < terms.length; i++) {
      const [n, c, a] = terms[i]
      if (n.startsWith(key) || c.startsWith(key) || a.startsWith(key)) {
        let [name, country, admin, x, y] = towns[i],
          area = country === 'US' ? admin + ', US' : country || 'Ocean'
        results.push([
          name,
          area,
          () => choose(-1, [name, area, x, y, country ? 10.1 : 5, [[x, y, name]]]),
          n === key ? 0 : 1,
        ])
      }
    }
    results.sort((a, b) => a[3] - b[3])
  }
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
  terrain = new Image()
  sheet = new Image()
  terrain.src = '/atlas/grass.png'
  sheet.src = '/atlas/plants.png'
  await Promise.all([
    unpack('shore').then((b) => (ringIndex = indexCoast(b))),
    unpack('places').then((b) => (towns = JSON.parse(new TextDecoder().decode(b)))),
    terrain.decode(),
    sheet.decode(),
    document.fonts.load('600 18px Atlas'),
  ])
  assets()
  map = new maplibregl.Map({
    container: 'map',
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
  map.on('move', sync)
  map.on('moveend', () => {
    if (!choosing) {
      cancelAnimationFrame(refresh)
      refresh = 0
      render()
    }
  })
  map.on('resize', () => render())
  map.on('click', (e) => {
    if (!by('picker').hidden) {
      closePicker()
      return
    }
    survey.select(e.lngLat.wrap().toArray(),'Selected area',false)
  })
  by('plus').onclick = () => map.zoomIn({ duration: 330 })
  by('minus').onclick = () => map.zoomOut({ duration: 330 })
  by('home').onclick=survey.fit
  by('info').onclick = () => $('dialog').showModal()
  by('close').onclick = () => $('dialog').close()
  by('where').onclick = () => (by('picker').hidden ? openPicker() : closePicker())
  by('q').oninput = suggest
  by('q').onkeydown = (e) => {
    if (e.key === 'Enter') $('#matches button')?.click()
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
  survey.init(); choose(0)
  by('splash').remove()
}
init().catch((err) => {
  console.error(err)
  by('splash').textContent = 'Unable to load the atlas. Open in a recent browser with WebGL 2 enabled.'
})
