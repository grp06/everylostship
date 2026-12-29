import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash, randomBytes } from 'node:crypto'
import app from '../worker/index.js'
import { fixture, request, seed } from './staging-fixture.js'
import { locate } from '../research/folio/locate.mjs'
import { folioTarget } from '../worker/donate/folio.js'
import library from '../public/data/library.json' with { type:'json' }

const target = 'folio/1906/14'
function setup(t) {
  const env = fixture()
  env.localInstructions = path => readFile('public'+path, 'utf8')
  t.after(()=>{env.DB.db.close(); env.CATALOG.db.close()})
  const call = (path, data, headers = {}) => app.fetch(request(path, headers, data),env)
  return {env, call, post:(name, ...args)=>call('/api/donate/'+name,...args)}
}

test('bounded blind assignments reference actual archive editions',async t=>{
  const {call} = setup(t)
  let count = 0
  for(const {year, pages, pdf, sha256} of library.returns) {
    for(let page=1; page<=pages; page++) {
      const {task} = folioTarget(String(year), String(page))
      assert.equal(task.source, pdf+'#page='+page)
      assert.equal(task.sha256,sha256)
      count++
    }
    assert.equal(folioTarget(String(year),String(pages+1)),null)
  }
  assert.equal(count,6861)
  const preview = await call('/api/donate/preview?target='+target)
  assert.equal(preview.status,200)
  assert.doesNotMatch(await preview.text(),/Sebago|tonnage\.net|Atalanta/)
  for(const path of ['1906/0','1906/01','1906/9999','1906','xxx/3','1906/3/4'])
    assert.equal((await call('/research/folio/'+path)).status,404)
  const guide=await call('/research/'+target)
  assert.equal(guide.status,200)
  assert.match(await guide.text(),/exact edition|task.sha256/)
})

test('report rows are bound to the task, private, retryable and revocable', async t=>{
  const {env,call,post} = setup(t)
  const secret = randomBytes(32).toString('hex')
  const ticket = createHash('sha256').update(secret).digest('hex').slice(0,32)
  const start = await post('start',{target,ticket})
  assert.equal(start.status,201)
  const {key,task} = await start.json()
  const {sha256} = task
  const rows=[['Test ship','tonnage.net','123'],['Test ship','loss.date','1906-02-08']]
  const lead = {outcome:'lead',url:task.source,locator:'PDF page fourteen',summary:'Two legible cells in the first row.',folio:{sha256,rows}}
  const file = data=>post('file',data,{authorization:'Bearer '+key})
  for (const bad of [{sha256,rows:[]},{sha256,rows:[...rows,...rows]},{sha256:'1'.repeat(64),rows},
    {sha256,rows,unexpected:true}, ...[['id@example.org','tonnage.net','123'],['A','tonnage.net','4.7'],
    ['A','other','10'],['A','loss.date','1906-02-29'],['A','loss.date','1905-02-28'],
    ['A','tonnage.net',10], ['A\nB','tonnage.net','3']].map(r=>({sha256,rows:[r]}))])
    assert.equal((await file({...lead,folio:bad})).status,400)
  assert.equal((await file({...lead,url:task.source+'1'})).status,400)
  const filed = await file(lead)
  assert.equal(filed.status,201,await filed.clone().text())
  const {receipt,claimCode}=await filed.json()
  const id = receipt.split('/').pop()
  assert.equal((await file(lead)).status,200)
  assert.equal((await file({...lead,folio:{sha256,rows:[rows[0]]}})).status,409)
  const page = await call(new URL(receipt).pathname)
  assert.equal(page.status,200)
  assert.doesNotMatch(await page.text(),/Test ship|legible cells|1906-02-08/)
  assert.equal((await post('result',{id,secret:'1'.repeat(64)})).status,403)
  const result = await (await post('result',{id,secret})).json()
  assert.deepEqual(result.folio,{sha256,rows,page:14})
  assert.equal(result.summary,lead.summary)
  const user = await seed(env,1)
  const headers = {cookie:user.cookie,'X-CSRF-Token':user.csrf}
  assert.equal((await post('claim',{id,claimCode,keepReport:true},headers)).status,200)
  assert.equal((await post('result',{id,secret})).status,403)
  assert.deepEqual((await (await post('saved',{id},headers)).json()).folio,result.folio)
  assert.equal((await post('publish',{id,action:'publish'},headers)).status,422)
  assert.equal((await post('forget',{id},headers)).status,200)
  assert.equal((await post('saved',{id},headers)).status,403)
})

test('do not borrow a value from an adjacent table row or a repeated passage',()=>{
  const words=['Vessel','Tons','Net','Date','Voyage','Aster','793','Hydra','312'].map((text,i)=>({
    text,box:[i%2?100:1400,Math.floor((i+1)/2)*200, i%2?900:1900,Math.floor((i+1)/2)*200+100],
  }))
  const row=['Aster','tonnage.net','793','793']
  const found=locate({number:1,words},[row,['Hydra',...row.slice(1)],['Other',...row.slice(1)]])
  assert.equal(found.proposals.length,1)
  assert.equal(found.missed.length,2)
  assert.deepEqual(found.proposals[0],{page:1,start:5,end:7,vessel:'Aster',field:'tonnage.net',value:'793'})
  const prose='Aster late on Thursday the winds rose late on Thursday'.split(' ').map(text=>({text}))
  assert.equal(locate({number:1,words:prose},[['Aster','vessel.kind','wind','late on Thursday']]).proposals.length,0)
})

test('compare only like-for-like cells from the same pinned document',async t=>{
  const {post} = setup(t)
  const {key,task} = await (await post('start',{target})).json()
  const rows=[['Atalanta','tonnage.net','320'],['SEBAGO','tonnage.net','265'],['Aster','tonnage.gross','367']]
  const answer = await post('file',{outcome:'lead',summary:'I read the tonnage column on this page.', locator:'Page fourteen',url:task.source,
    folio:{sha256:task.sha256,rows}},{authorization:'Bearer '+key})
  assert.equal(answer.status,201)
  assert.deepEqual((await answer.json()).pageCheck,{matching:1,different:1,unchecked:1})
})

test('the published sample contains only page references and reviewed observations',async()=>{
  const {documents}=JSON.parse(await readFile('public/folio/collection.json','utf8'))
  const ids = new Set()
  for (const doc of documents) {
    assert.deepEqual(Object.keys(doc).sort(),['kind','pages','sha256','title','url','year'])
    assert.match(doc.sha256,/^[a-f0-9]{64}$/)
    assert.equal(new URL(doc.url).protocol,'https:')
    const volume=library.returns.find(r=>r.pdf===doc.url)
    if(volume) assert.equal(volume.sha256,doc.sha256)
    for(const page of doc.pages){
      assert.deepEqual(Object.keys(page).sort(),['height','href','method','number','readings','width'])
      assert.equal(page.href,doc.url+'#page='+page.number)
      for(const r of page.readings){
        assert(Object.keys(r).every(k=>['id','field','vessel','slug','value','start','end','boxes','state'].includes(k)))
        assert.equal(r.state,'agreement')
        assert.match(r.id,/^[a-f0-9]{64}$/)
        assert(!ids.has(r.id))
        ids.add(r.id)
        if(r.slug) assert.match(r.slug,/^[a-z0-9-]+$/)
        assert(r.end > r.start && r.start>=0)
        assert.equal(r.boxes.length,r.end-r.start)
        for(const [l,t,w,h] of r.boxes) assert(l>=0 && t>=0 && l<w && t<h && w<=10000 && h<=10000)
      }
    }
  }
  assert.equal(ids.size,61)
})
