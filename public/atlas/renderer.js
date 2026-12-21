'use strict'
// Static shoreline, textures, place labels and chart decoration live here.
// Never send the geographic index or a pixel array to the UI thread.
const DEG = Math.PI / 180,
  S = 8388608
let ringIndex, towns, sheet, sea, swatch, dot, ink, chart, vessel, spot, view
const canvas = new OffscreenCanvas(1, 1)
const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
const mapWidth = () => view.width,
  mapHeight = () => view.height
const camera = () => view.location
function mercator([lon, lat]) {
  return { x: lon / 360 + 0.5, y: 0.5 - Math.asinh(Math.tan(lat * DEG)) / (2 * Math.PI) }
}
async function bitmap(name) {
  const r = await fetch('/atlas/' + name + '.webp')
  if (!r.ok) throw Error('Texture unavailable')
  return createImageBitmap(await r.blob())
}
async function init() {
  const font = new FontFace('Atlas', 'url(/atlas/f4.ttf)', { weight: '600' })
  self.fonts.add(font)
  const textures = Promise.all(['land', 'ocean', 'dots', 'ink', 'trees'].map(bitmap))
  await Promise.all([
    unpack('shore').then((raw) => (ringIndex = indexCoast(raw))),
    unpack('places').then((raw) => {
      towns = JSON.parse(new TextDecoder().decode(raw))
      for (const t of towns) {
        if (t[5] < 280000) break
        const m = mercator([t[3], t[4]])
        t.push(m.x, m.y)
      }
    }),
    font.load(),
    textures,
  ])
  const [land, ocean, dots, inked, trees] = await textures
  sheet = trees
  ;[swatch, sea, dot, ink] = [land, ocean, dots, inked].map(readTexture)
  self.postMessage({ ready: true })
}
function hash(a, b) {
  let n = Math.imul(a, 1597334677) ^ Math.imul(b, 3812015801)
  n = Math.imul(n ^ (n >>> 16), 2246822519)
  n = Math.imul(n ^ (n >>> 13), 3266489917)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
async function unpack(name) {
  const file = await fetch('/atlas/' + (name === 'shore' ? 'coast.bin.gz' : 'places.gz'))
  if (!file.ok) throw Error('Map data unavailable')
  const raw = await file.arrayBuffer()
  if (new Uint8Array(raw)[0] !== 31) return new Uint8Array(raw)
  return new Uint8Array(
    await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  )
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
function decorate(ox, oy, w, h, z, W) {
  const metros = []
  if (z > 7)
    for (const [, , , lng, lat, pop, mx, my] of towns) {
      if (pop < 280000) break
      const m = { x: mx, y: my },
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
      if (!landAt(x, y) || c < 0.14) continue
      let lat = Math.abs(Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + oy)) / W))) / DEG)
      if (lat > 70 || z < 4) continue
      let urban = metros.some(([u, v, r]) => (x - u) ** 2 + (y - v) ** 2 < r * r)
      let tile = c < 0.44 ? 3 : lat > 48 ? 1 : lat > 31 ? 2 : 0
      if (urban && a < 0.29) tile = 3
      let size = (tile === 3 ? 82 : 110) * (0.68 + 0.65 * hash(i + 6, j)) * Math.min(1, (z - 3) / 5)
      if (!landAt(x - size * 0.22, y - 7) || !landAt(x + size * 0.22, y - 7)) continue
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
function waves(ox, oy, w, h, z, W) {
  const step = W / 2 ** Math.round(Math.log2(W / 207))
  for (let j = Math.floor(oy / step) - 1; j * step < oy + h + step; j++)
    for (let i = Math.floor(ox / step) - 1; i * step < ox + w + step; i++) {
      let a = hash(i + 17, j - 19),
        b = hash(j + 15, i + 21),
        c = hash(i - 200, j + 5)
      let x = (i + 0.04 + a * 0.9) * step - ox,
        y = (j + 0.15 + b * 0.82) * step - oy
      if (c < 0.23 || [-30, 0, 32, 62].some((offset) => landAt(x + offset, y))) continue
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
function gulls(ox, oy, w, h, z, W) {
  const scale = W / 2 ** Math.round(Math.log2(W / 760))
  function flock(x, y, side) {
    if (x < 0 || y < 0 || x > w || y > h || landAt(x, y)) return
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
  const v = mercator(vessel)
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

// Rasterize the coastline once. Two short chamfer passes approximate distance
// from that mask in screen pixels. Work depends on viewport size, not the
// number of overlaps between wide pen strokes in a fjord or archipelago.
let distances = new Uint16Array(0),
  base,
  landMask
function landAt(x, y) {
  const u = Math.floor(x * chart.dpr),
    v = Math.floor(y * chart.dpr)
  return u >= 0 && v >= 0 && u < canvas.width && v < canvas.height && landMask[v * canvas.width + u]
}
function readTexture(image) {
  const tile = new OffscreenCanvas(image.width, image.height)
  const g = tile.getContext('2d', { willReadFrequently: true })
  g.drawImage(image, 0, 0)
  return new Uint32Array(g.getImageData(0, 0, image.width, image.height).data.buffer)
}
// Packed RGBA on little-endian devices. Alpha is in [0,256].
function tint(a, b, alpha) {
  const rb = 0xff00ff
  const r = ((a & rb) * (256 - alpha) + (b & rb) * alpha) >>> 8
  const g = ((a & 0xff00) * (256 - alpha) + (b & 0xff00) * alpha) >>> 8
  return (r & rb) | (g & 0xff00) | 0xff000000
}
function shore(p, ox, oy, z, f, dpr) {
  const { width: w, height: h } = canvas,
    n = w * h
  if (distances.length < n) distances = new Uint16Array(n)
  const d = distances
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, w / dpr, h / dpr)
  ctx.fillStyle = '#fff'
  ctx.fill(p, 'evenodd')
  const raster = ctx.getImageData(0, 0, w, h)
  const mask = raster.data
  landMask = new Uint8Array(n)
  const out = new Uint32Array(mask.buffer)
  const reach = Math.ceil(56 * dpr * f * 3) + 6
  // Horizontal/vertical steps cost 3, diagonal steps 4. Seed both banks.
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i++) {
      const land = (landMask[i] = mask[i * 4] >> 7)
      if ((x && land !== landMask[i - 1]) || (y && land !== landMask[i - w])) {
        d[i] = 1
        if (x && land !== landMask[i - 1]) d[i - 1] = 1
        if (y && land !== landMask[i - w]) d[i - w] = 1
      } else d[i] = reach
    }
  }
  if (z > 3) {
    for (let i = w + 1; i < n - 1; i++) {
      if (i % w === 0 || i % w === w - 1) continue
      const a = d[i - 1],
        b = d[i - w],
        c = d[i - w - 1],
        e = d[i - w + 1]
      if (a < reach || b < reach || c < reach || e < reach)
        d[i] = Math.min(d[i], Math.min(a, b) + 3, Math.min(c, e) + 4)
    }
    for (let i = n - w - 2; i > 0; i--) {
      if (i % w === 0 || i % w === w - 1) continue
      const a = d[i + 1],
        b = d[i + w],
        c = d[i + w + 1],
        e = d[i + w - 1]
      if (a < reach || b < reach || c < reach || e < reach)
        d[i] = Math.min(d[i], Math.min(a, b) + 3, Math.min(c, e) + 4)
    }
  }
  const stretch = 2 ** (z - Math.round(z))
  const step = 1 / (stretch * dpr)
  const X = new Int32Array(w)
  for (let x = 0; x < w; x++) X[x] = Math.floor(ox / stretch + x * step) & 1023
  const unit = 1 / (3 * dpr * f)
  for (let y = 0, i = 0; y < h; y++) {
    const v = Math.floor(oy / stretch + y * step)
    const l = (v & 1023) << 10,
      s = (v & 511) << 9
    for (let x = 0; x < w; x++, i++) {
      const u = X[x],
        t = s + (u & 511)
      const dist = d[i] * unit
      if (landMask[i]) {
        let color = swatch[l + u]
        if (z > 3 && dist < 20.5) {
          const pen = ink[t]
          if (dist < 8) {
            color = dist < 5 ? 0xffcaf1ff : dist < 7 ? 0xff94ddff : 0xff3c80bd
            if (dist < 7) color = tint(color, pen, ((pen >>> 24) * 0.36) | 0)
          } else {
            if (dist < 12) color = tint(color, 0xff4e9396, 184)
            color = tint(color, pen, ((pen >>> 24) * 0.82) | 0)
          }
        }
        out[i] = color
      } else {
        let color = sea[t]
        if (z > 4 && dist < 54.5) {
          if (dist < 38) color = tint(color, 0xffe8e7b4, 79)
          if (dist < 22) color = tint(color, 0xffe3e7b0, 108)
          const pen = dot[t]
          color = tint(color, pen, ((pen >>> 24) * (dist < 22.5 ? 0.92 : dist < 38 ? 0.52 : 0.22)) | 0)
          if (dist < 8.5) color = tint(color, 0xffd7f0e3, 123)
        }
        out[i] = color
      }
    }
  }
  ctx.putImageData(raster, 0, 0)
}

function render(job) {
  view = job
  const { z, center, width, height, fast, w, h } = job
  vessel = job.vessel
  spot = job.spot
  const W = 512 * 2 ** z
  const pad = (w - width) / 2
  const ox = center.x * W - w / 2,
    oy = center.y * W - h / 2
  const dpr = Math.min(fast ? 0.78 : Math.min(job.dpr, 1.45), Math.sqrt(3900000 / (w * h)))
  chart = { z, center, w, h, dpr, fast }
  if (canvas.width !== Math.ceil(w * dpr)) canvas.width = Math.ceil(w * dpr)
  if (canvas.height !== Math.ceil(h * dpr)) canvas.height = Math.ceil(h * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  // Repositioning the research circle only affects the label layout and gulls.
  const reuse =
    !fast &&
    base &&
    base.ox === ox &&
    base.oy === oy &&
    base.width === w &&
    base.height === h &&
    base.z === z &&
    base.dpr === dpr

  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.imageSmoothingQuality = 'low'
  const f = Math.min(1.06, Math.max(0.06, (z - 3) / 7))
  if (reuse) {
    landMask = base.landMask
    ctx.putImageData(base.image, 0, 0)
  } else {
    const p = coastline(ox, oy, w, h, W, z)
    shore(p, ox, oy, z, f, dpr)
    waves(ox, oy, w, h, z, W)
    pathLine(p, '#344842', 0.64 + 0.6 * f, 0.96)
    if (z > 4) decorate(ox, oy, w, h, z, W)
    if (!fast)
      base = {
        ox,
        oy,
        width: w,
        height: h,
        z,
        dpr,
        landMask,
        image: ctx.getImageData(0, 0, canvas.width, canvas.height),
      }
  }
  if (z > 5.5) gulls(ox, oy, w, h, z, W)

  const pos = mercator(vessel)
  const x = (pos.x - center.x - Math.round(pos.x - center.x)) * W + w / 2,
    y = pos.y * W - oy
  const wet = (offset) => !landAt(x + offset, y)
  const afloat = x >= 0 && x < w && y >= 0 && y < h && wet(0)
  const spread = afloat
    ? [1, 0.8, 0.6, 0.48].find((f) => [-0.43, 0.43].every((k) => wet(k * job.boatSize * f))) || 0.42
    : 0
  const wake = afloat && [-0.5, -0.7, -0.9, -1.14].every((k) => wet(k * job.boatSize * spread))
  drawLabels(z, pad, ox, oy, W)
  const bitmap = canvas.transferToImageBitmap()
  self.postMessage({ bitmap, spread, wake }, [bitmap])
}
function drawLabels(z, pad, ox, oy, W) {
  if (z < 7) return
  let boxes = []
  const current = spot[5].filter(
      ([a, b]) =>
        Math.abs(camera().lng - a) < (mapWidth() * 240) / W &&
        Math.abs(camera().lat - b) < (mapHeight() * 240) / W,
    ),
    v = mercator(vessel)
  const vx = v.x * W - ox,
    vy = v.y * W - oy
  let list = [...current]
  if ((!list.length || z > 11.8) && !chart.fast) {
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
    const m = mercator([a, b]),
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
      (l < vx + view.boatSize * 0.5 && r > vx - view.boatSize * 0.5 && y > vy - view.boatSize && y < vy + 25)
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

self.onmessage = ({ data }) => {
  try {
    render(data)
  } catch (e) {
    self.postMessage({ error: e.message })
  }
}
init().catch((e) => self.postMessage({ error: e.message }))
