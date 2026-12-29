// Offline CPU alternative. Use the same English engine and weights as /folio.
import {createWorker} from 'tesseract.js'
import english from '@tesseract.js-data/eng'
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import volumes from '../archive/volumes.json' with {type:'json'}
import sample from './sample.json' with {type:'json'}
import {validatePacket} from '../../public/folio/review.js'

const [work,...keys]=process.argv.slice(2)
mkdirSync(join(work,'cpuout','ocr'),{recursive:true,mode:0o700})
const worker=await createWorker('eng',1,{langPath:english.langPath,cacheMethod:'none'})
try {
  await worker.setParameters({tessedit_pageseg_mode:'6'})
  for(const key of (keys.length ? keys : sample)){
    if (!sample.includes(key)) throw Error('Unknown page')
    const [year,number]=key.split('-').map(Number)
    const path=join(work,'cpuout','ocr',key+'.json')
    if(existsSync(path)) continue
    const {data}=await worker.recognize(readFileSync(join(work,'scans',key+'.jpg')),{}, {tsv:true})
    const lines=data.tsv.trimEnd().split('\n').map(line=>line.split('\t'))
    const size=lines.find(cols=>cols[0]==='1')
    const width=Number(size[8]),height=Number(size[9])
    const words=[]
    for(const cols of lines){
      if(cols[0]!=='5'||!cols[11]?.trim()) continue
      const [x,y,w,h]=cols.slice(6,10).map(Number)
      const box=[x,y,x+w,y+h].map((v,i)=>Math.round(10000*v/(i%2?height:width)))
      if(box[0]>=box[2]||box[1]>=box[3]) continue
      words.push({text:cols[11].trim(),box})
    }
    const document={kind:'pdf',title:String(year),year,sha256:volumes[year].sha256,
      url:'https://archive.org/download/HECCR1890/'+year+'.pdf'}
    const packet=validatePacket({schema:'els.folio/1',document,pages:[{number,width,height,method:'tesseract',words}]})
    writeFileSync(path,JSON.stringify(packet),{mode:0o600,flag:'wx'})
    console.log(key,words.length)
  }
} finally {await worker.terminate()}
