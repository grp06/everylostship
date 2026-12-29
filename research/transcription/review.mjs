import {reconcile} from './reconcile.mjs'
import sample from './sample.json' with {type:'json'}
for(const id of sample){
  const base=reconcile(process.argv[2],id)
  if(process.argv[3]==='capped'){
    if(base.capped) console.log(id)
    continue
  }
  if(process.argv[3]==='dense' && !base.capped) continue
  const {readings,review}=process.argv[3]==='dense'?reconcile(process.argv[2],id,true):base
  if(readings.length===2 && review) console.log(id)
}
