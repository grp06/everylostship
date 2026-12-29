// Reproduce the published anchors from a private packet and original bytes.
// Use the same capture engine. OCR differences are a reason to recheck, not
// permission to silently move a published citation.
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import collection from '../../public/folio/collection.json' with {type:'json'}
import { review, validatePacket } from '../../public/folio/review.js'

const [source, path] = process.argv.slice(2)
if (!path || (await stat(path)).size > 128 * 1024**2)
  throw Error('Usage: node research/folio/verify.mjs ORIGINAL PACKET')
const sha = createHash('sha256')
for await (const block of createReadStream(source)) sha.update(block)
const digest = sha.digest('hex')
const packet = validatePacket(JSON.parse(await readFile(path,'utf8')))
const edition = collection.documents.find(doc => doc.sha256 === digest)
if (packet.document.sha256 !== digest || !edition) throw Error('Original does not match this packet and a public edition.')
for (const page of edition.pages) {
  const local = packet.pages.find(p => p.number === page.number)
  if (!local || ['width','height','method'].some(key=>local[key] !== page[key]))
    throw Error('Recapture page '+page.number+' with the original settings.')
  const readings = await review(packet,page.readings.map(({vessel,field,value,start,end})=>
    ({page:page.number,vessel,field,value,start,end})))
  const checked = readings.filter(({id,boxes},i)=>id===page.readings[i].id &&
    isDeepStrictEqual(boxes,page.readings[i].boxes)).length
  console.log(edition.title, page.number, checked+'/'+readings.length, 'matching anchors')
  if (checked!==readings.length) process.exitCode = 1
}
