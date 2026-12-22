// Export only catalog releases and the public bibliography. Never traverse private research folders.
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { directoryBody } from '../../worker/directory.js'

const dest = process.argv[2]
if (!dest) throw Error('Supply a new output folder')
mkdirSync(dest)
const data = (path) => JSON.parse(readFileSync('public/data/' + path))
const paths = [
  '/data/index.json',
  '/data/library.json',
  '/data/README.txt',
  '/data/atlas/index.json',
  '/data/world/index.json',
  ...data('index.json').files.map((f) => f.url),
  ...data('atlas/index.json')
    .sources.map((f) => f.mapFile)
    .filter(Boolean),
  ...data('world/index.json').charts.bands.map((f) => f.file),
]
for (const sub of ['data', 'data/atlas', 'data/world']) mkdirSync(join(dest, sub))
for (const path of paths) {
  if (!/^\/data\/(?:atlas\/|world\/)?[a-z0-9-]+\.(?:json|csv\.gz|txt)$/i.test(path))
    throw Error('Unexpected public path')
  copyFileSync('public' + path, join(dest, path))
}
writeFileSync(
  join(dest, 'index.html'),
  `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Every Lost Ship · Research library</title>
<style>
body{background:#faf7ed;color:#163b43;max-width:52rem;margin:5vw auto;padding:0 6%;font:17px/1.6 system-ui;overflow-wrap:anywhere}
h1,h2{font:normal clamp(36px,6vw,68px)/1.1 Georgia,serif;margin:.4em 0}
h2{font-size:32px} a{color:#93502f;text-underline-offset:3px}.eyebrow{letter-spacing:.12em;text-transform:uppercase;font-size:13px}
details{border-top:1px solid #b6c3b7;padding:14px 0}details details{margin-left:20px;padding:6px 0;border:0}
summary{font-weight:650;cursor:pointer} .routes{display:flex;flex-wrap:wrap;gap:18px}
</style><main>${directoryBody({ portable: true })}</main></html>`,
)
