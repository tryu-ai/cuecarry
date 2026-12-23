// Fixed edit plan for two twenty-utterance speech samples. No network.
import fs from 'node:fs'
import {join} from 'node:path'
import {align} from '../src/match.mjs'
import {translator, INCLUDED} from '../src/carry.mjs'

const plan = [7,0,1,6,14,18,5,10,3,2,17,12,7,15,16,13,8,4]
const root = process.argv[2]
if (!root) throw Error('Give the directory containing decoded PCM and segment files.')
function read(path) {
  const data = fs.readFileSync(join(root,path))
  return new Int16Array(data.buffer,data.byteOffset,data.length/2)
}
function expected(rows) {
  let t=0
  const lookup=Array.from({length:20},()=>[])
  for (const i of plan) {
    lookup[i].push(t-rows[i][0]*1000)
    t+=(rows[i][1]-rows[i][0])*1000
  }
  const cases=[]
  for (let i=0;i<rows.length;i++) {
    const [s,e]=rows[i].map(Number)
    for (let t=s+.25;t+.5<=e-.25;t+=1) {
      cases.push({start:Math.round(t*1000), end:Math.round(t*1000)+500,
        group:lookup[i].length===1?'unique':lookup[i].length?'repeated':'removed',
        offset:lookup[i][0]})
    }
    if (i) {
      const adjacent = lookup[i-1].some(a=>lookup[i].some(b=>Math.abs(a-b)<1))
      if (!adjacent) cases.push({start:Math.round(s*1000)-600,end:Math.round(s*1000)+600,group:'cut'})
    }
  }
  return cases
}
function summarize(trials) {
  const counts={}
  const errors=[]
  for(const t of trials) {
    const r=t.result
    const row=counts[t.group]??={n:0,right:0,wrong:0,review:0}
    row.n++
    if(!INCLUDED.has(r.status)) {row.review++;continue}
    const ms=Math.abs(r.start-t.start-t.offset)
    if(t.group==='unique' && ms<=40){row.right++;errors.push(ms)}
    else row.wrong++
  }
  return {counts,maxErrorMs:errors.length ? Math.round(Math.max(...errors)*10)/10 : null}
}
const stats={}
for(const group of ['clean','other']){
  const x=read(group+'.pcm')
  const rows=JSON.parse(fs.readFileSync(join(root,group+'.json'),'utf8'))
  if(rows.length!==20)throw Error('Expected 20 utterances')
  const trial=expected(rows)
  const unique=trial.filter(t=>t.group==='unique')
  const correctAt=shift=>unique.filter(t=>Math.abs(t.offset-shift)<=40).length
  const best=Math.max(...unique.map(t=>correctAt(t.offset+40)))
  stats[group]={compared:unique.length,unchanged:correctAt(0),bestSingleOffset:best}
  for (const name of ['lossless','mp3','filtered','unrelated']) {
    const y=read(name==='unrelated'?(group==='clean'?'other':'clean')+'.pcm':group+'-'+name+'.pcm')
    const map=align(x,y)
    const tr=translator(map)
    const all=trial.map(t=>({...t,group:name==='unrelated'?'unrelated':t.group,result:tr(t)}))
    stats[group][name]={...summarize(all),segments:map.segments.length}
    if(process.argv.includes('--errors')) for (const q of all)
      if(INCLUDED.has(q.result.status)&&(q.group!=='unique'||Math.abs(q.result.start-q.start-q.offset)>40))
        console.error(group,name,q)
  }
}
console.log(JSON.stringify(stats,null,2))
