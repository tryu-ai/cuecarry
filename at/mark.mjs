// A bookmark carries a short trace of how energy changes across eight
// frequency bands. Anyone with matching audio may locate the same passage.
import {RATE,spectrum} from './spectrum.mjs'
const PREFIX='at1.', REPEATED='ar1.'
const N=128, STEP=5, EDGE=8
const pop=new Uint8Array(256)
for(let x=1;x<256;x++)pop[x]=pop[x>>1]+(x&1)
const valid=m=>Number.isSafeInteger(m)&&m>=0&&m<=24*3600*1000
const error=()=>{throw new Error('Invalid sound bookmark')}

function pack(ms,pivot,values,repeated=false) {
  const b=new Uint8Array(6+N)
  const d=new DataView(b.buffer)
  d.setUint32(0,ms)
  d.setUint16(4,pivot)
  b.set(values,6)
  return (repeated?REPEATED:PREFIX)+btoa(String.fromCharCode(...b)).replaceAll('/','_').replaceAll('+','-').replace(/=+$/,'')
}
function unpack(token){
  if(typeof token!=='string'||!/^a[tr]1\.[a-zA-Z0-9_-]{179}$/.test(token))error()
  const repeated=token.startsWith(REPEATED)
  const bytes=Uint8Array.from(atob(token.slice(PREFIX.length).replaceAll('_','/').replaceAll('-','+')),s=>s.charCodeAt(0))
  const d=new DataView(bytes.buffer)
  const ms=d.getUint32(0),pivot=d.getUint16(4)
  const values=bytes.subarray(6)
  if(!valid(ms)||pivot>6500||pivot>ms+10||pack(ms,pivot,values,repeated)!==token||!enough(values,pivot))error()
  return {ms,pivot,values,repeated}
}
function enough(values,pivot){
  const hist=new Uint8Array(256)
  let n=0,center=0,distinct=0,hot=0
  for(let i=0;i<N;i++){
    const v=values[i]
    if(!v)continue
    n++
    if(Math.abs(i*50-pivot)<=900)center++
    if(!hist[v]++)distinct++
    hot=Math.max(hot,hist[v])
  }
  return n>=48 && distinct>=18 && center>=10 && hot<n*.45
}

// Compare each band over a 60 to 140 ms interval. A constant change of
// level or spectral balance largely cancels. Reserve zero for unreliable frames.
function trace(samples){
  const {features:x,count,loud}=spectrum(samples)
  const codes=new Uint8Array(count)
  const lags=[6,3,5,4,7,3,5,4]
  for(let i=EDGE;i<count-EDGE;i++){
    const at=i*8
    if(!loud[i])continue
    let value=0,contrast=0
    for(let b=0;b<8;b++){
      const home=at+b
      const l=home-lags[b]*8, r=home+lags[b]*8
      const delta=(x[r-8]-x[l-8]) + 2*(x[r]-x[l]) + (x[r+8]-x[l+8])
      if(delta>0)value|=1<<b
      contrast+=Math.min(8,Math.abs(delta))
    }
    if(contrast>=11)codes[i]=value||1
  }
  return codes
}

export function prepare(samples){
  if(!(samples instanceof Int16Array))throw new TypeError('Expected 8 kHz mono signed 16-bit samples')
  if(samples.length<RATE*7||samples.length>RATE*3*3600)throw new Error('Need 7 seconds to 3 hours of audio')
  const duration=Math.round(samples.length/8)
  const codes=trace(samples)

  function mark(ms){
    if(!valid(ms)||ms>=duration)throw new RangeError('Position outside this recording')
    const start=Math.max(0,Math.min(Math.round((ms-3200)/10),codes.length-N*STEP))
    const pivot=ms-start*10
    const values=new Uint8Array(N)
    for(let k=0;k<N;k++)values[k]=codes[start+STEP*k]
    if(!enough(values,pivot))return null
    // The receiver may have just one copy of a repeated passage. Even
    // a perfect match to that copy cannot establish which one survived.
    const candidate=pack(ms,pivot,values)
    const same=find(candidate)
    if(!same.positions.length)return null
    return same.positions.length===1 && Math.abs(same.positions[0]-ms)<=100
      ? candidate : pack(ms,pivot,values,true)
  }
  function find(token){
    const {values,pivot,ms,repeated}=unpack(token)
    const all=[], probes=[]
    for(let k=0;k<N;k++)if(values[k]){
      if(Math.abs(k*50-pivot)<=780)probes.push(k)
      all.push(k)
    }
    if(probes.length<7)return {from:ms,repeated,status:'weak',positions:[],more:false}
    let window=[]
    const before=Math.floor(pivot/10)
    const last=Math.ceil((duration-pivot)/10)
    for(let i=-before;i<last;i++){
      let cost=0
      const budget=probes.length*2.30
      for(const k of probes){
        const v=codes[i+k*STEP]
        cost+=v?pop[values[k]^v]:4
        if(cost>budget)break
      }
      if(cost>budget)continue
      let diff=0,center=0,num=0,early=0,late=0,a=0,b=0,middle=0,hits=0
      for(const k of all){
        const v=codes[i+k*STEP]
        const bitDiff=v?pop[values[k]^v]:4
        diff+=bitDiff
        if(Math.abs(k*50-pivot)<=900){center+=bitDiff;num++}
        if(Math.abs(k*50-pivot)<=350){middle+=bitDiff;hits++}
        if(k*50<=pivot){early+=bitDiff;a++}else{late+=bitDiff;b++}
      }
      // The phrase itself must match, even if its neighbors are untouched.
      const core=center/(8*num)
      if(core>.255||hits<4||middle>hits*1.95)continue
      const total=diff/(8*all.length)
      const left=a?early/(8*a):1, right=b?late/(8*b):1
      const complete=total<=.245&&(a<=20||left<=.31)&&(b<=20||right<=.31)
      // An edit may have replaced the lead-in or tail. A strong match on one
      // side is worth hearing but cannot automatically move an annotation.
      const partial=Math.min(a>=40?left:1,b>=40?right:1)
      if(!complete&&(core>.225||partial>.155))continue
      const rate=complete?total:.4+partial
      const at=i*10+pivot
      if(at<0||at>=duration)continue
      const latest=window[window.length-1]
      const match={at,rate,complete}
      if(!latest||at-latest.at>200)window.push(match)
      else if(rate<latest.rate)window[window.length-1]=match
      if(window.length>12)break
    }
    return {from:ms,repeated,status:window.length===0?'missing':window.length===1?(!repeated&&window[0].complete?'found':'listen'):'multiple',positions:window.slice(0,12).map(c=>c.at),more:window.length>12}
  }
  return {duration,mark,find}
}
export function inspect(token){
  const {ms,repeated}=unpack(token)
  return {from:ms,repeated}
}
