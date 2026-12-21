// Bake the original deterministic pen textures once instead of issuing
// thousands of canvas commands every time a reader opens the map.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
async function build() {
  const b = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
  try {
    const page = await b.newPage()
    const sources = ['grass', 'plants', 'sail'].map(
      (name) => 'data:image/png;base64,' + fs.readFileSync('public/atlas/' + name + '.png', 'base64'),
    )
    const result = await page.evaluate(async (sources) => {
      const [terrain, plants, sail] = await Promise.all(
        sources.map(async (src) => {
          const img = new Image()
          img.src = src
          await img.decode()
          return img
        }),
      )
      let seed = 1003
      for (let i = 0; i < 66; i++) random()
      function random() {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
        return seed / 4294967296
      }
      function surface(n, m = n) {
        let c = document.createElement('canvas')
        c.width = n
        c.height = m
        return c.getContext('2d', { willReadFrequently: true })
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

        function scale(img, w) {
          const g = surface(w, Math.round((w * img.height) / img.width))
          g.imageSmoothingQuality = 'high'
          g.drawImage(img, 0, 0, w, g.canvas.height)
          return g
        }
        // Preserve the paper grain without a fullscreen CSS blend pass on every pan.
        for (const g of [land, o]) {
          g.globalCompositeOperation = 'multiply'
          g.globalAlpha = 0.28
          g.fillStyle = g.createPattern(t.canvas, 'repeat')
          g.fillRect(0, 0, g.canvas.width, g.canvas.height)
        }
        return Object.fromEntries(
          Object.entries({
            land,
            ocean: o,
            dots,
            ink: inked,
            trees: scale(plants, 640),
            boat: scale(sail, 320),
          }).map(([name, g]) => [name, g.canvas.toDataURL('image/webp', 0.95).split(',')[1]]),
        )
      }
      return assets()
    }, sources)
    for (const [key, data] of Object.entries(result))
      fs.writeFileSync('public/atlas/' + key + '.webp', Buffer.from(data, 'base64'))
  } finally {
    await b.close()
  }
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
