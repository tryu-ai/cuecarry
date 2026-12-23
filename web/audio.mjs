// The normal path uses the browser decoder. For large containers read only
// the first audio track in small packets with Mediabunny and WebCodecs.
const maxDuration = 120 * 60
const nativeDuration = 75 * 60
const directSize = 160 * 1024 * 1024
const videoName = f => f.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v|avi)$/i.test(f.name)
function bytes64(str) {
  const bytes = atob(str)
  const arr = new Uint8Array(bytes.length)
  for (let i=0;i<bytes.length;i++) arr[i]=bytes.charCodeAt(i)
  return arr
}
function appError(tag, ref) {
  return Object.assign(new Error(tag),{tag,ref})
}
let bundlePromise
async function packetLibrary() {
  if (!bundlePromise) bundlePromise = (async()=>{
    const compressed=bytes64(document.getElementById('module').textContent.trim())
    const bundle=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).blob()
    const url=URL.createObjectURL(new Blob([bundle],{type:'text/javascript'}))
    try { return await import(url) } finally { URL.revokeObjectURL(url) }
  })()
  return bundlePromise
}

const int16 = sample => Math.max(-32768, Math.min(32767, Math.round(sample*32768)))
async function decodeContainer(file, tick, signal) {
  const lib = await packetLibrary()
  const src = new lib.Input({source:new lib.BlobSource(file),formats:lib.ALL_FORMATS})
  try {
    const [track] = await src.getAudioTracks()
    if (!track) throw appError('noAudio',file.name)
    if (!await track.canDecode()) throw appError('codec',file.name)
    const estimate=await track.getDurationFromMetadata()
    if(estimate>maxDuration+0.1) throw appError('tooLong',file.name)
    const sink=new lib.AudioBufferSink(track)
    let high=0, packets=0
    let output = new Int16Array(Math.ceil(Math.max(1,estimate||60)*RATE)+RATE)
    for await(const {buffer,timestamp} of sink.buffers()) {
      signal.throwIfAborted()
      const stop=Math.round((timestamp+buffer.duration)*RATE)
      if(!Number.isFinite(stop)||stop>RATE*(maxDuration+.1)) throw appError('tooLong',file.name)
      if(stop<=0) continue
      if(stop>output.length) {
        const v=new Int16Array(Math.min((maxDuration+1)*RATE,Math.max(output.length*2,stop+RATE)))
        v.set(output)
        output=v
      }
      const channels=buffer.numberOfChannels
      const bands=Array.from({length:channels},(_,i)=>buffer.getChannelData(i))
      const width=buffer.sampleRate/RATE
      for(let k=Math.max(0,Math.round(timestamp*RATE));k<stop;k++) {
        const pos=(k-timestamp*RATE)*width
        const first=Math.max(0,Math.floor(pos)), last=Math.min(buffer.length,Math.max(first+1,Math.ceil(pos+width)))
        let sum=0
        for(let i=first;i<last;i++){
          const weight=Math.max(0,Math.min(i+1,pos+width)-Math.max(i,pos))
          for(let c=0;c<channels;c++) sum+=bands[c][i]*weight
        }
        output[k]=int16(sum/(width*channels))
      }
      high=Math.max(stop,high)
      if(++packets%128===0){
        tick(estimate?Math.min(.99,high/RATE/estimate):.45)
        await new Promise(done=>setTimeout(done,0))
      }
    }
    if(high<RATE) throw appError('noAudio',file.name)
    return {samples:output.subarray(0,high),path:'packets'}
  } finally {src.dispose()}
}

async function decodeDirect(file) {
  const ctx = new OfflineAudioContext(1,1,RATE)
  const buf=await ctx.decodeAudioData(await file.arrayBuffer())
  if(buf.duration>nativeDuration+.1) throw appError('nativeLimit',file.name)
  if(buf.duration<1) throw appError('tooShort',file.name)
  const out=new Int16Array(buf.length)
  const channels=Array.from({length:buf.numberOfChannels},(_,i)=>buf.getChannelData(i))
  for(let n=0;n<out.length;n++){
    let sum=0
    for(const channel of channels) sum+=channel[n]
    out[n]=int16(sum/channels.length)
  }
  return {samples:out,path:'native'}
}
async function readRecording(file,tick,signal) {
  const large=file.size>directSize
  const streaming=typeof DecompressionStream!=='undefined' && typeof AudioDecoder!=='undefined'
  // A generic audio decoder can discard leading picture-only time in videos.
  // Avoid silently moving every cue to the first audio sample.
  const video=videoName(file)
  const prefer=streaming && (video||large||file.size>25*1024*1024)
  const ways=prefer?[decodeContainer,decodeDirect]:streaming?[decodeDirect,decodeContainer]:[decodeDirect]
  for (const fn of ways) {
    signal.throwIfAborted()
    if ((large||video) && fn===decodeDirect) continue
    try {
      const decoded=await fn(file,tick,signal)
      signal.throwIfAborted()
      tick(1)
      return decoded
    } catch(e) {
      signal.throwIfAborted()
      if(['tooLong','tooShort','noAudio'].includes(e.tag)) throw e
      if(e.tag==='nativeLimit' && fn===ways.at(-1)) throw e
    }
  }
  throw appError(large||video?'proxy':'codec',file.name)
}

function peakBars(source,width=1640) {
  const peaks=new Float32Array(width)
  for(let i=0;i<width;i++) {
    const l=Math.floor(i*source.length/width), h=Math.floor((i+1)*source.length/width)
    let amp=0, sum=0
    for(let j=l;j<h;j++) { amp=Math.max(amp,Math.abs(source[j]));sum+=source[j]*source[j] }
    peaks[i]=(amp+2*Math.sqrt(sum/Math.max(h-l,1)))/3
  }
  const scale=Math.max(32,peaks.slice().sort()[Math.floor(.99*width)])
  return peaks.map(v=>Math.min(1,Math.pow(v/scale,.62)))
}

async function compareFiles(before,after,tick,signal) {
  const tracks=[]
  try {
    for (const file of [before, after]) {
      const offset=tracks.length
      tick(offset,0)
      const decoded=await readRecording(file,p=>tick(offset,p),signal)
      const {samples}=decoded
      tracks.push({file,samples,path:decoded.path,peaks:peakBars(samples),url:URL.createObjectURL(file)})
    }
    signal.throwIfAborted()
    tick(2,0)
    const src=document.getElementById('engine').textContent
    const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}))
    let worker
    try {
      worker=new Worker(url)
      const map=await new Promise((resolve,reject)=>{
        const abort=()=>reject(signal.reason)
        signal.addEventListener('abort',abort,{once:true})
        worker.onmessage=({data})=>{
          if ('progress' in data) tick(2,data.progress)
          else {
            signal.removeEventListener('abort',abort)
            if(data.error) reject(appError('analysis'))
            else resolve(data.map)
          }
        }
        worker.onerror=()=>reject(appError('analysis'))
        const audio=tracks.map(t=>t.samples)
        worker.postMessage(audio,audio.map(a=>a.buffer))
      })
      tracks.forEach(t=>delete t.samples)
      return {tracks,map}
    } finally { worker?.terminate();URL.revokeObjectURL(url) }
  } catch(e) {
    for (const t of tracks) URL.revokeObjectURL(t.url)
    throw e
  }
}
