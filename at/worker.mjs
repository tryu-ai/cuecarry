import {prepare} from './mark.mjs'
import {makeSheet,locate} from './sheet.mjs'
let index
self.onmessage=({data})=>{
  const {id,op,pcm,rows,sheet}=data
  const emit=value=>self.postMessage({id,...value})
  try{
    if(op==='open'){
      index=prepare(pcm)
      emit({value:index.duration})
    }else if(op==='send'){
      emit({value:makeSheet(index,rows)})
    }else if(op==='receive'){
      const items=sheet.items.map((row,i)=>{
        const item=locate(index,row)
        if((i+1)%4===0)emit({progress:i+1})
        return item
      })
      emit({value:items})
    }
  }catch(e){emit({error:e.code||'analysis',line:e.line})}
}
