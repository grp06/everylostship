// Build only from the bounded, blind editorial sample. No connection to
// accounts, live submissions or D1. An incomplete run can't replace a release.
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {hash} from './reader.mjs'
import {cell} from '../../public/transcription/match.js'
import {reconcile} from './reconcile.mjs'
import {validatePacket} from '../../public/folio/review.js'
import {position} from './position.mjs'
import {linker} from './link.mjs'
import sample from './sample.json' with {type:'json'}
import library from '../../public/data/library.json' with {type:'json'}

const [dir,mode] = process.argv.slice(2)
if (!dir || !['preview','release'].includes(mode)) throw Error('Supply WORK and preview or release')
const release=mode==='release'
// Direction-dependent omissions identified in the post-run review.
// Multiple ships with one name cannot be distinguished by a name-unit key.
const repeated = new Map([
  ['1904-21',['monarch']], ['1934-7',['no. 3']], ['1941-13',['perseus']],
  ['1979-62',['kosho maru']], ['1982-95',['koyo maru']], ['1988-32',['aki maru','amursk']],
])
const pages=[], runs=[]
const stats={pairMatches:0,pairDifferences:0,pairMissing:0,emptyPairs:0,rescued:0,rescuedLocated:0,
  excludedNamesakes:0,repeatedPages:0,cappedPages:0,discarded:0,byMethod:{},overlap:0,misaligned:0}
const volumes=new Map(library.returns.map(v=>[v.year,v]))
const sources=library.catalog.find(v=>v.id==='ukho')
const catalog=linker('index.sqlite')
try {
  for (const id of sample) {
    const initial=reconcile(dir,id)
    const {readings,pair,review,capped,result}=initial.capped?reconcile(dir,id,true):initial
    if(initial.capped) runs.push(...initial.readings)
    if(readings.length<2 || (review && readings.length!==3)){
      if(release) throw Error('Incomplete '+id)
      continue
    }
    const {year,page,scan}=readings[0]
    const {pdf,sha256}=volumes.get(year)
    const {accepted,matching,different,missing}=result
    const anchors=new Map()
    // Compare each whole table separately. Never stitch a heading, name
    // and number together across OCR layers.
    for (const [method,folder] of [['embedded','embed/ocr'],['vision','ocr'],['tesseract','cpuout/ocr']]) {
      const path=join(dir,folder,id+'.json')
      if(!existsSync(path)){
        if(release) throw Error('Missing packet '+path)
        continue
      }
      const packet=JSON.parse(readFileSync(path))
      // Some PDF text layers use control bytes for line breaks within
      // words. Mask the entire token without shifting citation offsets.
      if(method==='embedded') for(const word of packet.pages[0].words){
        if(/[\p{Cc}\p{Cs}]/u.test(word.text)) word.text='�'
      }
      validatePacket(packet)
      const doc=packet.document, leaf=packet.pages[0]
      if(doc.sha256!==sha256 || doc.year!==year || doc.url!==pdf || packet.pages.length!==1 ||
         leaf.number!==page || leaf.method!==method) throw Error('Wrong packet '+path)
      const located=position(packet,accepted)
      const count=located.filter(a=>!a.reason).length
      stats.byMethod[method]=(stats.byMethod[method]||0)+count
      located.forEach((a,i)=>{
        if(!a.reason){
          if(!anchors.has(i)) anchors.set(i,[])
          anchors.get(i).push({method,...a})
        }
      })
    }
    const rows=[]
    for (const [i,[vessel,unit,value]] of accepted.entries()){
      const hits=anchors.get(i)
      if(!hits) continue
      if(repeated.get(id)?.includes(vessel.toLowerCase())){
        stats.excludedNamesakes++
        continue
      }
      if(hits.length>1) stats.overlap++
      const box=hits[0].boxes[0]
      if(hits.some(h=>Math.abs(h.boxes[0][1]-box[1])>100)){
        stats.misaligned++
        continue
      }
      const rescued=!pair.accepted.some(r=>cell(...r)===cell(vessel,unit))
      if(rescued) stats.rescuedLocated++
      const {state:link,slug}=catalog.lookup(year,page,vessel,unit,value)
      const ref=hash(JSON.stringify([sha256,page,vessel,unit,value]))
      rows.push({id:ref,vessel,unit,value,link,slug,...hits[0],
        support:readings.filter(r=>r.rows.some(t=>cell(...t)===cell(vessel,unit)&&t[2]===value)).length,
        ...(rescued?{adjudicated:true}:{})})
    }
    // One conflicting measurement holds the identity for both fields.
    for(const row of rows){
      if(rows.some(r=>r.link==='conflict' && cell(r.vessel,'net')===cell(row.vessel,'net'))){
        delete row.slug
        row.link='conflict'
      }
    }
    runs.push(...readings)
    stats.pairMatches+=pair.matching
    stats.pairDifferences+=pair.different
    stats.pairMissing+=pair.missing
    stats.rescued+=matching-pair.matching
    stats.emptyPairs+=Number(!pair.matching&&!pair.different&&!pair.missing)
    stats.repeatedPages+=Number(initial.capped)
    stats.cappedPages+=Number(capped)
    stats.discarded+=readings.reduce((n,r)=>n+r.discarded,0)
    pages.push({id,year,page,source:pdf+'#page='+page,sha256,scan,readers:readings.length,
      state:repeated.has(id)?'held':result.state,capped,matching,different,missing,anchored:rows.length,rows})
  }
} finally { catalog.close() }
const rows=pages.flatMap(p=>p.rows)
const duration=runs.reduce((s,r)=>s+r.elapsedMs,0)
const count=field=>pages.reduce((n,p)=>n+p[field],0)
const distinct=values=>new Set(values).size
const metrics={pages:pages.length,editions:distinct(pages.map(p=>p.year)),readings:runs.length,finalReadings:count('readers'),
  agentMs:duration,reportedTokens:runs.reduce((s,r)=>s+r.tokens,0),tokenReports:runs.filter(r=>r.tokens).length,
  ...stats,matching:count('matching'),different:count('different'),missing:count('missing'),
  anchored:rows.length,locatedPages:pages.filter(p=>p.anchored).length,
  heldPages:pages.filter(p=>p.state==='held').length,
  pageNames:pages.reduce((s,p)=>s+distinct(p.rows.map(r=>cell(r.vessel,'net'))),0),
  catalogShips:distinct(rows.map(r=>r.slug).filter(Boolean)),
  links:Object.fromEntries(['linked','ambiguous','conflict','unlinked'].map(k=>[k,rows.filter(r=>r.link===k).length]))}
console.log(metrics)
const data={schema:1,edition:'returns-1',
  scope:'Editorial sample. Same-page agreement with OCR alignment. Neither historical verification nor proof of identity or loss.',
  attribution:"Lloyd’s Register Foundation, Heritage & Education Centre. Casualty returns via Internet Archive.",
  rights:'Factual references only. No license granted to the original scans or OCR. See the source and catalog terms.',
  original:'https://archive.org/details/HECCR1890',catalog:'https://everylostship.com/data/library.json',
  ukho:{attribution:sources.attribution,licenseUrl:sources.licenseUrl},
  coordinates:'Physical PDF page from 1. Boxes [left,top,right,bottom] from upper left in 1/10000 of page. Offsets [start,end) in the named local OCR packet.',
  pages}
const bytes=JSON.stringify(data)+'\n'
if(release){
  if(pages.length!==100 || !rows.length || distinct(rows.map(r=>r.id))!==rows.length) throw Error('Invalid edition')
  writeFileSync('public/transcription/results.json',bytes)
  writeFileSync('research/transcription/report.json',JSON.stringify({sha256:hash(bytes),...metrics},null,2)+'\n')
}else writeFileSync(join(dir,'preview.json'),bytes)
