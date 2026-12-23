import {sampleHz, fail} from './core.mjs'

// Render only selected samples into a new, initially silent buffer. Never
// introduce extra context or reuse compressed frames from a user's source.
export function copyWindow(dest,startMs,endMs,blockStart,channels,hz){
  if(!channels.length||!Number.isFinite(blockStart)||!Number.isInteger(hz)||hz<1||hz>768000||
    !channels.every(a=>a.length===channels[0].length))fail('sourceError')
  const left=(startMs/1000-blockStart)*hz
  const right=(endMs/1000-blockStart)*hz
  // Start inclusive, end exclusive. Clamp interpolation taps to this window.
  const low=Math.max(0,Math.ceil(left-1e-6))
  const high=Math.min(channels[0].length,Math.ceil(right-1e-6))-1
  if(high<low)return 0
  const step=hz/sampleHz
  const first=Math.max(0,Math.ceil(-left/step-1e-6))
  const stop=Math.min(dest.length,Math.ceil((channels[0].length-left)/step-1e-6))
  for(let j=first;j<stop;j++){
    const point=Math.max(low,Math.min(high,left+j*step))
    const a=Math.floor(point),b=Math.min(high,a+1)
    let mix=0
    for(const v of channels)mix+=v[a]+(v[b]-v[a])*(point-a)
    const f=mix/channels.length
    dest[j]=Number.isFinite(f)?Math.min(1,Math.max(-1,f)):0
  }
  return Math.max(0,stop-first)
}

export function stitch(plan,slices){
  if(slices.length!==plan.cards.length)fail('sourceError')
  const out=new Float32Array(plan.duration*48)
  let i=0
  const peaks=[]
  for(const c of plan.cards){
    const source=slices[i++],pos=c.on*48
    if(!source||source.length!==(c.end-c.start)*48||pos+source.length>out.length)fail('sourceError')
    const bars=new Float32Array(83)
    let peak=0
    for(let j=0;j<source.length;j++){
      const x=source[j]*Math.min(1,j/192,(source.length-j-1)/192)
      out[pos+j]=x
      const b=Math.floor(j*bars.length/source.length)
      peak=Math.max(peak,Math.abs(x))
      bars[b]=Math.max(bars[b],Math.abs(x))
    }
    if(peak<.00001)fail('silence',i)
    peaks.push(bars.map(v=>Math.pow(v/peak,.6)))
  }
  return {out,peaks}
}

export function pcmWave(samples) {
  const buf=new ArrayBuffer(44+samples.length*2),v=new DataView(buf)
  function tag(i,s){for(let k=0;k<s.length;k++)v.setUint8(i+k,s.charCodeAt(k))}
  const u32=(i,n)=>v.setUint32(i,n,true),u16=(i,n)=>v.setUint16(i,n,true)
  tag(0,'RIFF'); u32(4,36+samples.length*2); tag(8,'WAVE');tag(12,'fmt ')
  u32(16,16);u16(20,1);u16(22,1);u32(24,sampleHz);u32(28,sampleHz*2);u16(32,2);u16(34,16)
  tag(36,'data'); u32(40,samples.length*2)
  for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(samples[i]*32768))),true)
  return new Uint8Array(buf)
}
