// Deliberately outside the clean edit study. These are diagnostics, not holdouts.
import fs from 'node:fs'
import {join} from 'node:path'
import {align,RATE} from '../src/match.mjs'
import {translator} from '../src/carry.mjs'
function read(name){
  const raw=fs.readFileSync(join(process.argv[2],name+'.pcm'))
  return new Int16Array(raw.buffer,raw.byteOffset,raw.length/2)
}
const a = read('clean').slice(0,60*RATE), guest = read('other').slice(0,a.length)
const bed=read('clean').slice(60*RATE,120*RATE)
if(a.length!==guest.length||a.length!==bed.length)throw Error('Need two complete recordings')
const power=arr=>Math.sqrt(arr.reduce((s,x)=>s+x*x,0)/arr.length)
function mix(x,y,relative){
  const k=relative*power(x)/power(y)
  return x.map((v,i)=>Math.round((v+k*y[i])/(1+k)))
}
const perm=[3,0,7,6,1,8,4,2,9,5]
const block=RATE*6
function reorder(source){
  const out=new Int16Array(source.length)
  for(const [k,i] of perm.entries())out.set(source.subarray(i*block,(i+1)*block),k*block)
  return out
}
const tx=a.map((_,i)=>0)
for(let i=0;i<tx.length;i++){
  const pos=i*1.01
  const j=Math.floor(pos)
  if (j+1<a.length) tx[i]=Math.round(a[j]*(1-pos+j)+a[j+1]*(pos-j))
}
function stats(before,after,ground=null) {
  const map=align(before,after)
  const tr=translator(map)
  let placed=0,off=0,review=0
  for(let t=600;t<60000;t+=1000){
    const r=tr({start:t,end:t+300})
    if(r.start===null){review++;continue}
    placed++
    if(ground && Math.abs(r.start-ground(t))>40)off++
  }
  return {samples:60,placed,review,...(ground?{offByOver40ms:off}:{})}
}
const expected=t=>perm.indexOf(Math.floor(t/6000))*6000+t%6000
const report={
  shuffle:stats(a,reorder(a),expected),
  onePercentFaster:stats(a,tx,t=>t/1.01),
  addedVoice:{},sameBedDifferentVoice:{},
  differentPictureSameAudio:stats(a,a)
}
for(const gain of [.05,.18,.5,1]){
  report.addedVoice[gain]=stats(a,mix(reorder(a),guest,gain),expected)
  report.sameBedDifferentVoice[gain]=stats(mix(bed,a,gain),mix(bed,guest,gain))
}
console.log(JSON.stringify(report,null,2))
