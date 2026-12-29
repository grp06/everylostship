import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {cell, compare, validRow} from '../public/transcription/match.js'
import data from '../public/transcription/results.json' with {type:'json'}
import sample from '../research/transcription/sample.json' with {type:'json'}
import reserve from '../worker/transcription-deck.json' with {type:'json'}
import library from '../public/data/library.json' with {type:'json'}
import metrics from '../research/transcription/report.json' with {type:'json'}

test('one vote per name and unit, no fuzzy matches or cross-unit tie breaks',()=>{
  const a=['O’Neil','net','122'], b=["o'neil",'net','123'], c=['Oneil','net','122']
  assert.throws(()=>compare([[a,b]]))
  assert.throws(()=>compare([[a],[a],[a],[a]]))
  assert.throws(()=>compare([[['x','gross',1]]]))
  assert.equal(compare([[a],[c]]).matching,0)
  assert.equal(compare([[a],[['O’Neil','gross','122']]]).missing,2)
  assert.deepEqual(compare([[a],[b],[[a[0],a[1],'124']]]),{state:'held',matching:0,different:1,missing:0,accepted:[]})
  assert.deepEqual(compare([[a],[b],[b]]).accepted,[b])
  assert.equal(compare([[a],[a]],1).state,'review')
  assert.equal(compare([[a],[a],[a]],1).state,'held')
})

test('pilot and live work are disjoint pinned pages, with only traceable measurements released',()=>{
  const hash=s=>createHash('sha256').update(s).digest('hex')
  assert.equal(hash(readFileSync('public/transcription/results.json')),metrics.sha256)
  assert.equal(data.schema,1)
  assert.equal(sample.length,100)
  assert.equal(reserve.length,200)
  assert.equal(new Set([...sample,...reserve]).size,300)
  assert.deepEqual(data.pages.map(p=>p.id),sample)
  const ids=new Set()
  const names=new Set()
  function box(b){
    assert.equal(b.length,4)
    assert(b.every(i=>Number.isInteger(i)&&i>=0&&i<=10000))
    assert(b[0]<b[2]&&b[1]<b[3])
  }
  for(const p of data.pages){
    const v=library.returns.find(v=>v.year===p.year)
    assert.equal(p.sha256,v.sha256)
    assert.equal(p.id,p.year+'-'+p.page)
    assert(p.page>0&&p.page<=v.pages)
    assert.equal(p.source,v.pdf+'#page='+p.page)
    assert([2,3].includes(p.readers))
    assert.equal(p.anchored,p.rows.length)
    assert(p.anchored<=p.matching)
    for(const row of p.rows){
      const {vessel,unit,value,id,slug}=row
      const key=p.id+'/'+cell(vessel,unit)
      assert(validRow([vessel,unit,value]))
      assert(!ids.has(id)&&!names.has(key))
      ids.add(id)
      names.add(key)
      assert.equal(id,hash(JSON.stringify([p.sha256,p.page,vessel,unit,value])))
      assert(row.support>=2&&row.support<=p.readers)
      assert.equal(row.link==='linked',!!slug)
      if(slug)assert.match(slug,/^[a-z0-9-]{1,100}$/)
      assert(row.boxes.length>=2 && row.end>row.start)
      box(row.heading)
      row.boxes.forEach(box)
      assert(row.heading[1]<row.boxes[0][1])
      assert(!('gap' in row || 'reading' in row || 'key' in row))
    }
  }
  assert.equal(ids.size,metrics.anchored)
  assert(!names.has('1904-21/monarch/net'))
  assert(!names.has('1988-32/amursk/gross'))
})
