// Render the actual chart once at publication time. No WebGL or geographic index on the reader's device.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const { DatabaseSync } = require('node:sqlite')
const db = new DatabaseSync('Atlas.sqlite', { readOnly: true })
const { notes } = require('../worker/story-notes.js')
const rows = require('../research/trial.json')
const regions = require('../worker/story-areas.json')
const index = Object.fromEntries(
  rows.map(({ slug }) => {
    const cell = db.prepare('SELECT y,x FROM atlas WHERE slug=? ORDER BY y,x LIMIT 1').get(slug)
    return [slug, { lat: cell.y / 4 + 0.125, lon: cell.x / 4 + 0.125, region: regions[slug].region }]
  }),
)
const save = (file, data) =>
  fs.writeFileSync('public/stories/' + file, Buffer.from(data.split(',')[1], 'base64'))
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.TEST_BROWSER })
  try {
    const page = await browser.newPage()
    await page.route('**/plates', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Press</title>' }),
    )
    await page.goto((process.env.BASE || 'http://127.0.0.1:4173') + '/plates')
    await page.evaluate(async () => {
      const src = await (await fetch('/atlas/renderer.js')).text()
      const w = new Worker(
        URL.createObjectURL(
          new Blob(
            [
              src
                .replaceAll('/atlas/', location.origin + '/atlas/')
                .replace('  drawLabels(z, pad, ox, oy, W)', ''),
            ],
            { type: 'text/javascript' },
          ),
        ),
        { type: 'module' },
      )
      window.result = () =>
        new Promise((resolve, reject) => {
          w.onmessage = ({ data }) => (data.error ? reject(Error(data.error)) : resolve(data))
          w.onerror = (e) => reject(Error(e.message))
        })
      window.worker = w
      await result()
      const f = new FontFace('Atlas', 'url(/atlas/f4.ttf)')
      document.fonts.add(f)
      await f.load()
      window.boat = new Image()
      boat.src = '/atlas/boat.webp'
      await boat.decode()
    })
    for (const i of process.argv.length > 2
      ? process.argv.slice(2).map(Number)
      : [-1, ...rows.map((_, i) => i)]) {
      const r = i === -1 ? { slug: 'atlas', question: 'Explore the stories behind the shipwrecks' } : rows[i],
        place = index[i === -1 ? rows[2].slug : r.slug]
      const out = await page.evaluate(
        async ({ lat, lon, region, question, year, i }) => {
          const c = document.createElement('canvas')
          c.width = 1200
          c.height = 630
          const g = c.getContext('2d', { willReadFrequently: true })
          const center = {
            x: lon / 360 + 0.5,
            y: 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI),
          }
          let chosen
          for (const z of [9.1, 7.3, 5.7, 4.1]) {
            worker.postMessage({
              z,
              center,
              location: { lng: lon, lat },
              width: 1200,
              height: 630,
              w: 1200,
              h: 630,
              fast: false,
              boatSize: 125,
              dpr: 1,
              vessel: [lon, lat],
              spot: ['', '', lon, lat, z, []],
            })
            const { bitmap } = await result()
            g.drawImage(bitmap, 0, 0)
            bitmap.close()
            const pix = g.getImageData(0, 0, 1200, 630)
            const water = (x, y) => pix.data[(y * 1200 + x) * 4 + 2] > pix.data[(y * 1200 + x) * 4]
            let n = 0
            for (let y = 0; y < 630; y += 15) for (let x = 0; x < 1200; x += 15) n += water(x, y)
            const ratio = n / (80 * 42)
            if (!chosen || Math.abs(0.62 - ratio) < Math.abs(0.62 - chosen.ratio))
              chosen = { pix, ratio, z, water }
            if (ratio > 0.31 && ratio < 0.92) break
          }
          g.putImageData(chosen.pix, 0, 0)
          const hero = c.toDataURL('image/webp', 0.89)
          const small = document.createElement('canvas')
          small.width = 640
          small.height = 336
          const sc = small.getContext('2d')
          sc.imageSmoothingQuality = 'high'
          sc.drawImage(c, 0, 0, 640, 336)
          const thumb = small.toDataURL('image/webp', 0.82)
          let best = -Infinity,
            bx,
            by
          for (let x = 745; x < 1090; x += 18)
            for (let y = 200; y < 590; y += 15) {
              let score = -Math.hypot(x - 915, y - 400) / 35
              for (let dx = -95; dx <= 95; dx += 15)
                for (let dy = -140; dy <= 40; dy += 15) score += chosen.water(x + dx, y + dy)
              if (score > best) {
                best = score
                bx = x
                by = y
              }
            }
          g.drawImage(boat, bx - 105, by - 174, 210, 210)
          const fade = g.createLinearGradient(0, 0, 790, 0)
          fade.addColorStop(0, '#fff6df')
          fade.addColorStop(0.66, '#fff6dffa')
          fade.addColorStop(1, '#fff6df00')
          g.fillStyle = fade
          g.fillRect(0, 0, 790, 630)
          g.fillStyle = '#18384a'
          g.font = '35px Atlas'
          g.fillText('Every Lost Ship', 58, 80)
          g.fillStyle = '#ad391c'
          g.font = 'bold 22px sans-serif'
          g.fillText(i === -1 ? 'THE ILLUSTRATED ATLAS' : region.toUpperCase() + '    /    ' + year, 60, 165)
          let lines, size
          for (size = 64; size >= 30; size -= 2) {
            g.font = size + 'px Atlas'
            lines = ['']
            for (const word of question.split(' ')) {
              const line = (lines.at(-1) + ' ' + word).trim()
              if (g.measureText(line).width > 585) lines.push(word)
              else lines[lines.length - 1] = line
            }
            if (lines.length * size * 1.11 <= 320) break
          }
          g.fillStyle = '#17384a'
          lines.forEach((line, j) => g.fillText(line, 55, 203 + size + j * size * 1.11))
          g.font = '23px Atlas'
          g.fillText('everylostship.com  /  Discover', 59, 577)
          return { thumb, hero, share: c.toDataURL('image/jpeg', 0.89), z: chosen.z }
        },
        { ...r, ...place, question: notes[r.slug]?.[0] || r.question, i },
      )
      if (i !== -1) save(r.slug + '.webp', out.thumb)
      save(r.slug + '.jpg', out.share)
      if (
        ['christmas-seal-1976-39832633cb2e', 'malmi-1979-10ff53a41266', 'diana-d-1983-eeb3a4198f99'].includes(
          r.slug,
        )
      )
        save(r.slug + '-large.webp', out.hero)
      console.log(i, place.region, out.z)
    }
    if (!process.argv[2]) fs.writeFileSync('worker/story-areas.json', JSON.stringify(index, null, 2) + '\n')
  } finally {
    await browser.close()
  }
}
main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
