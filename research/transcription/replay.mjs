// One disposable Worker and in-memory database for the sample. Never
// send real keys, account identifiers or private text to the network.
import assert from 'node:assert/strict'
import sample from './sample.json' with {type:'json'}
import deck from '../../worker/transcription-deck.json' with {type:'json'}
import {reconcile} from './reconcile.mjs'

// Substitute only the work list, before this process initializes the router.
// One deck, 100 pages. Use a test clock to respect per-minute issue limits.
deck.splice(0,deck.length,...sample)
const {fixture,seed,request}=await import('../../tests/staging-fixture.js')
const {default:worker}=await import('../../worker/index.js')
const work=process.argv[2]
const env=fixture()
const now=Date.now
let time=now(), filings=0
Date.now=()=>time
const call=async (path,auth,body,code=200)=>{
  const res=await worker.fetch(request('/api/transcription'+path,auth,body),env)
  const output=await res.json()
  assert.equal(res.status,code,output.error)
  return output
}
const pages=new Set()
try {
  for(let i=0; i<sample.length; i++){
    const owners=await Promise.all([0,1,2].map(n=>seed(env,i*3+n)))
    const assignment=await call('/start',owners[0],{},201)
    const id=assignment.year+'-'+assignment.page
    assert(!pages.has(id))
    pages.add(id)
    const initial=reconcile(work,id)
    const {readings,result}=initial.capped?reconcile(work,id,true):initial
    for(const [j,r] of readings.entries()){
      const a=j?await call('/start',owners[j],{},201):assignment
      assert.equal(a.year+'-'+a.page,id)
      assert(!('rows' in a))
      const auth={authorization:'Bearer '+a.key}
      const body={sha256:a.sha256,rows:r.rows,incomplete:!!r.discarded}
      assert.deepEqual(await call('/file',auth,body),{ok:true,count:r.rows.length})
      filings++
    }
    const [receipt]=(await call('/mine',owners[0],{})).items
    for(const key of ['matching','different','missing']) assert.equal(receipt[key],result[key],id)
    assert(['complete','held'].includes(receipt.status))
    time+=10000
  }
  const counts=await call('')
  assert.equal(counts.complete+counts.held,100)
  assert.equal(pages.size,100)
  console.log('Replayed',filings,'blind filings through isolated Worker',counts)
} finally {
  Date.now=now
  env.DB.db.close()
  env.CATALOG.db.close()
}
