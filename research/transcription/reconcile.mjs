import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {hash} from './reader.mjs'
import {brief} from './brief.mjs'
import {compare,cell,validRow} from '../../public/transcription/match.js'

// Never silently coerce malformed model output into a fact. Treat both
// occurrences of a duplicate name/unit as unavailable in this pass.
export function reconcile(dir,id,dense=false) {
  const [year,page]=id.split('-').map(Number)
  const digest=hash(readFileSync(join(dir,'scans',id+'.jpg')))
  const limit=dense?240:100
  const readings=[]
  for(const pass of [1,2,3]){
    const file=join(dir,dense?'dense':'','raw',id+'-'+pass+'.json')
    if(!existsSync(file)) break
    const r=JSON.parse(readFileSync(file))
    if(r.pass!==pass || r.year!==year || r.page!==page || r.scan!==digest ||
      r.prompt!==hash(brief(year,page,pass,limit)) || !Array.isArray(r.rows) || r.rows.length>limit) throw Error('Invalid reading '+file)
    const valid=r.rows.filter(validRow)
    const rows=valid.filter(v=>valid.filter(w=>cell(...w)===cell(...v)).length===1)
    readings.push({...r,rows,discarded:r.rows.length-rows.length})
  }
  const passes=readings.map(r=>r.rows)
  const pair=compare(passes.slice(0,2),limit)
  const review=pair.state==='review' || readings.slice(0,2).some(r=>r.discarded)
  const capped=readings.some(r=>r.rows.length+r.discarded===limit)
  return {readings,pair,review,capped,result:compare(passes,limit)}
}
