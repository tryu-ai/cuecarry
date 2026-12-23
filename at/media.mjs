// The recording stays in this tab. A worker keeps the page responsive while
// the notes are checked. Keep a mono playback copy for sample-based seeking.
import {mp3Range,trimPadding,downsample24} from './decode.mjs'
const audioLimit=150*1024*1024,secondsLimit=75*60
function unpackAudio(data){
  const str=atob(data)
  return Uint8Array.from(str,x=>x.charCodeAt(0)).buffer
}
function fault(code,line){
  const err=new Error(code)
  err.code=code
  err.line=line
  return err
}
function workerIndex(){
  const url=URL.createObjectURL(new Blob([workerSource],{type:'text/javascript'}))
  const worker=new Worker(url)
  const queue=new Map()
  let request=0,closed=false
  function close(code='cancelled'){
    if(closed)return
    worker.terminate()
    URL.revokeObjectURL(url)
    closed=true
    for(const {reject} of queue.values())reject(fault(code))
    queue.clear()
  }
  worker.onmessage=({data:d})=>{
    const p=queue.get(d.id)
    if(!p)return
    if(d.progress){p.progress?.(d.progress);return}
    queue.delete(d.id)
    if(d.error)p.reject(fault(d.error,d.line))
    else p.resolve(d.value)
  }
  worker.onerror=()=>close('analysis')
  const call=(task,progress)=>new Promise((resolve,reject)=>{
    if(closed)return reject(fault('cancelled'))
    const id=++request
    queue.set(id,{resolve,reject,progress})
    worker.postMessage({...task,id},task.pcm?[task.pcm.buffer]:[])
  })
  return {close,call}
}
async function metadata(file){
  const element=document.createElement('audio')
  const url=URL.createObjectURL(file)
  try{
    element.preload='metadata'
    return await new Promise(resolve=>{
      const stop=setTimeout(()=>resolve(0),3800)
      element.onloadedmetadata=()=>{
        clearTimeout(stop)
        resolve(Number.isFinite(element.duration)?element.duration:0)
      }
      element.onerror=()=>{clearTimeout(stop);resolve(0)}
      element.src=url
    })
  }finally{
    element.onloadedmetadata=element.onerror=null
    element.removeAttribute('src')
    element.load()
    URL.revokeObjectURL(url)
  }
}
function monoSamples(buffer){
  const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i))
  const pcm=new Int16Array(buffer.length)
  for(let i=0;i<pcm.length;i++){
    let sum=0
    for(let j=0;j<channels.length;j++)sum+=channels[j][i]
    const v=Math.round(sum*32768/channels.length)
    pcm[i]=Math.max(-32768,Math.min(32767,v))
  }
  return pcm
}
async function decodeLocal(file,signal){
  if(file instanceof File && (!file.size||file.size>audioLimit))throw fault('size')
  const length=file instanceof File?await metadata(file):30
  if(length>secondsLimit+10)throw fault('long')
  signal.throwIfAborted()
  try{
    const data=file instanceof File?await file.arrayBuffer():unpackAudio(file)
    const header=mp3Range(data)
    const rate=length>0&&length<=12*60?24000:8000
    const ctx=new OfflineAudioContext(1,1,rate)
    const buffer=await ctx.decodeAudioData(data)
    if(buffer.duration<7)throw fault('short')
    if(buffer.duration>secondsLimit+.1)throw fault('long')
    signal.throwIfAborted()
    const sound=trimPadding(monoSamples(buffer),rate,header)
    if(sound.length<7*rate)throw fault('short')
    return {rate,sound,pcm:rate===8000?sound.slice():downsample24(sound)}
  }catch(e){
    if(e.name==='AbortError'||['short','long'].includes(e.code))throw e
    throw fault('decode')
  }
}

async function openTrack(file,signal,progress=()=>{}){
  progress('decodeBusy')
  const {rate,sound,pcm}=await decodeLocal(file,signal)
  signal.throwIfAborted()
  progress('indexBusy')
  const worker=workerIndex()
  signal.addEventListener('abort',()=>worker.close(),{once:true})
  try{
    const duration=await worker.call({op:'open',pcm})
    return {rate,sound,duration,...worker,name:file instanceof File?file.name:''}
  }catch(e){worker.close();throw e}
}

// Schedule at most 12 s per buffer without a second full-size AudioBuffer.
function player(progress){
  let context,epoch=0,frame,playing=null
  const sources=new Set()
  function stop(){
    cancelAnimationFrame(frame)
    ++epoch
    for(const src of sources){
      src.onended=null
      try{src.stop()}catch{}
      src.disconnect()
    }
    sources.clear()
    const prev=playing
    playing=null
    if(prev)progress(prev,false)
  }
  async function unlock(){
    if(!context)context=new AudioContext()
    if(context.state!=='running')await context.resume()
    return context
  }
  async function play(pieces){
    stop()
    const id=epoch,ctx=await unlock()
    if(id!==epoch)return
    const steps=pieces.map(({track,start,end,key})=>{
      const lo=Math.max(0,Math.round(start*track.rate/1000))
      const hi=Math.min(track.sound.length,Math.round(end*track.rate/1000))
      return {track,lo,hi,key}
    }).filter(p=>p.hi>p.lo)
    let at=ctx.currentTime+.03
    for(const step of steps){
      step.start=at
      step.next=step.lo
      step.end=at+(step.hi-step.lo)/step.track.rate
      at=step.end+.32
    }
    const pump=()=>{
      if(id!==epoch)return
      const t=ctx.currentTime
      let current=null
      for(const s of steps){
        const {track:{rate,sound}}=s
        if(t>=s.start&&t<s.end){
          current={key:s.key,ms:Math.min(Math.round(s.hi*1000/rate),Math.round(1000*((t-s.start)+s.lo/rate)))}
        }
        while(s.next<s.hi && s.start+(s.next-s.lo)/rate<t+1.2){
          const n=Math.min(s.hi-s.next,rate*12)
          const b=ctx.createBuffer(1,n,rate)
          const channel=b.getChannelData(0)
          for(let j=0;j<n;j++)channel[j]=sound[s.next+j]/32768
          const src=ctx.createBufferSource()
          src.buffer=b
          src.connect(ctx.destination)
          const out=s.start+(s.next-s.lo)/rate
          if(out+n/rate>t){
            src.start(Math.max(out,t),Math.max(t-out,0))
            src.onended=()=>{sources.delete(src);src.disconnect()}
            sources.add(src)
          }
          s.next+=n
        }
      }
      const active=steps.find(s=>s.end>t)
      if(!active){
        const last=steps.at(-1)
        playing=null
        if(last)progress({key:last.key,ms:Math.round(last.hi*1000/last.track.rate)},false,true)
        return
      }
      playing=current||{key:active.key,ms:Math.round(active.lo*1000/active.track.rate)}
      progress(playing,true)
      frame=requestAnimationFrame(pump)
    }
    pump()
  }
  return {play,stop,get active(){return playing}}
}
