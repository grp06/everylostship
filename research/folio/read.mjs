import { parseArgs } from 'node:util'
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { extract } from '../../public/folio/extract.js'
import { review, validatePacket, compare } from '../../public/folio/review.js'
import { readPage } from './agent.mjs'
import { locate } from './locate.mjs'

process.umask(0o077)
const { positionals, values } = parseArgs({ allowPositionals: true, options:{
  register:{type:'boolean'}, out:{type:'string'}, source:{type:'string'}, model:{type:'string'}, agents:{type:'boolean'},
  first:{type:'string'}, second:{type:'string'}, subject:{type:'string', multiple:true},
}})
const {out, source, agents, first, second} = values
if (!out || positionals.length !== 1 || (second && !first) || (agents && first) || (agents && !source))
  throw Error('Usage: node research/folio/read.mjs PACKET --out NEW_DIR [--source ORIGINAL] [--subject NAME] [--first A.json [--second B.json] | --agents --source ORIGINAL [--model ID] [--register]]')
async function load(file, limit) {
  if ((await stat(file)).size > limit * 1024**2) throw Error('File too large')
  return JSON.parse(await readFile(file,'utf8'))
}
const packet = validatePacket(await load(positionals[0], 128))
const {sha256, year} = packet.document
if (source && createHash('sha256').update(await readFile(source)).digest('hex') !== sha256)
  throw Error('Original file digest mismatch')
if (agents && (packet.pages.length > 6 || packet.pages.some(p=>!p.image)))
  throw Error('Agent mode requires one to six pages captured with --images')
await mkdir(out,{mode:0o700})
const save = (name, data) => writeFile(join(out, name+'.json'), JSON.stringify(data)+'\n', {flag:'wx', mode:0o600})
const local = await review(packet, extract(packet, values.subject))
await save('local', local)
async function run(pass, file) {
  let proposals = []
  if (agents) {
    for (const page of packet.pages) {
      const image = Buffer.from(page.image.split(',')[1],'base64')
      const result = await readPage(image, page.number, year, pass, values.model, values.register)
      const found = locate(page, result.rows)
      await save('page-'+page.number+'-'+pass, {...result, missed:found.missed})
      proposals.push(...found.proposals)
    }
  } else if (file) {
    const data = await load(file, 8)
    if (data.sha256 !== sha256) throw Error('Different source digest')
    proposals = data.proposals
  } else if (pass === 1) return local
  else return []
  const results = await review(packet, proposals)
  await save('pass-'+pass, {sha256, proposals})
  await save('review-'+pass, results)
  return results
}
const a = await run(1,first)
const b = await run(2,second)
const readings = compare(a,b)
const counts = Object.fromEntries(['single','agreement','conflict'].map(state=>[state,readings.filter(r=>r.state === state).length]))
await save('report',{sha256, sourceChecked:!!source, counts, readings})
console.log(JSON.stringify({pages:packet.pages.length,local:local.length,rejected:[...a,...b].filter(x=>!x.id).length,...counts}))
