import {reconcile} from './reconcile.mjs'
import {readScan,hash} from './reader.mjs'
import {readFileSync,writeFileSync,existsSync,renameSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import sample from './sample.json' with {type:'json'}

const {values:v,positionals}=parseArgs({allowPositionals:true,options:{
  dense:{type:'boolean'},work:{type:'string'},model:{type:'string'},jobs:{type:'string',default:'2'},
  limit:{type:'string',default:'2'},third:{type:'boolean'},confirm:{type:'boolean'},
}})
const work=v.dense && v.work ? join(v.work,"dense") : v.work, jobs=Number(v.jobs), limit=Number(v.limit)
if(!v.confirm || !work || !Number.isInteger(jobs) || jobs<1 || jobs>12 || !Number.isInteger(limit) || limit<1 || limit>300)
  throw Error('Use --work DIR --confirm [--model ID] [--limit 1..300] [--jobs 1..12] [--third] [--dense] [YEAR-PAGE ...]')
if(v.dense && !positionals.length) throw Error('List previously capped pages')
const ids=positionals.length?positionals:sample
if(ids.some(k=>!sample.includes(k)) || new Set(ids).size!==ids.length) throw Error('Unknown or repeated page')
mkdirSync(join(work,'raw'),{recursive:true,mode:0o700})
let queue=[]
for(const key of ids) for(const pass of v.third?[3]:[1,2]){
  const file=join(work,'raw',key+'-'+pass+'.json')
  if(v.dense && ![1,2,3].some(n=>{
    const prior=join(v.work,'raw',key+'-'+n+'.json')
    return existsSync(prior) && JSON.parse(readFileSync(prior)).rows.length===100
  })) throw Error('No previous cap on '+key)
  const path=join(v.work,'scans',key+'.jpg')
  const [year,page]=key.split('-').map(Number)
  if(existsSync(file)){
    const prev=JSON.parse(readFileSync(file))
    if(prev.year!==year || prev.page!==page || prev.pass!==pass || prev.scan!==hash(readFileSync(path))) throw Error('Stale result '+file)
  }else {
    if (v.third) {
      const {readings,review}=reconcile(v.work,key,v.dense)
      if (readings.length!==2 || !review) continue
    }
    queue.push({key,year,page,pass,file,path})
  }
}
queue=queue.slice(0,limit)
let failed=0,stop=false
console.log('Launching up to',queue.length,'readings with',jobs,'slots')
async function run(){
  while(queue.length && !stop){
    const {key,year,page,pass,file,path}=queue.shift()
    try {
      const data=await readScan(path,year,page,pass,v.model,v.dense?240:100)
      writeFileSync(file+'.tmp',JSON.stringify(data),{flag:'wx',mode:0o600})
      renameSync(file+'.tmp',file)
      console.log(key,pass,data.rows.length,data.elapsedMs)
    }catch(err){
      console.error(key,pass,err.message==='Service limit'?'Service limit':'Read failed')
      if(++failed>=3 || err.message==='Service limit') stop=true
    }
  }
}
await Promise.all(Array.from({length:jobs},run))
if(failed) process.exitCode=1
