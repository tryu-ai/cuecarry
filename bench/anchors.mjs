// Query a regular grid. A null destination is recorded, never discarded.
import fs from 'node:fs'
import {translator} from '../src/carry.mjs'
const map=JSON.parse(fs.readFileSync(process.argv[2],'utf8'))
const lookup=translator(map), grid=[]
for(let t=10000;t+500<=map.old;t+=20000) {
  const {status,start}=lookup({start:t,end:t+500})
  grid.push({at:t,prediction:start,status})
}
console.log(JSON.stringify(grid,null,2))
