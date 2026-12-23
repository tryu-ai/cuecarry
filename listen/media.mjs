import {fail, sampleHz, limits, frameMs, timeIndex, parseIndex} from './core.mjs'
import {copyWindow, stitch} from './samples.mjs'
import {paintCard} from './picture.mjs'

export function unpack(s) {
  return Uint8Array.from(atob(s.trim()),x=>x.charCodeAt(0))
}
let codecPromise
export function codecs() {
  if(!codecPromise)codecPromise=(async()=>{
    const bytes=unpack(document.getElementById('codec').textContent)
    const body=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).blob()
    const url=URL.createObjectURL(new Blob([body],{type:'text/javascript'}))
    try{return await import(url)}finally{URL.revokeObjectURL(url)}
  })()
  return codecPromise
}
export async function outputKind(){
  try{
    const lib=await codecs()
    for(const [vid,aud,ext] of [['avc','aac','mp4'],['vp9','opus','webm']]){
      if(await lib.canEncodeVideo(vid,{width:900,height:900,bitrate:1850000})
        &&await lib.canEncodeAudio(aud,{sampleRate:48000,numberOfChannels:1,bitrate:128000}))return ext
    }
  }catch{}
  return 'wav'
}
function waveBands(buffer) {
  return Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i))
}
async function browserSound(file){
  if(file.size>64*1024*1024)fail('sourceError')
  const raw=await file.arrayBuffer()
  const ctx=new OfflineAudioContext(1,1,sampleHz)
  const sound=await ctx.decodeAudioData(raw)
  const length=Math.floor(sound.duration*1000)
  if(length<limits.min||length>limits.source)fail('duration')
  return {
    length, method:'native',
    async clip(start,end){
      const mixed=new Float32Array((end-start)*48)
      copyWindow(mixed,start,end,0,waveBands(sound),sound.sampleRate)
      return mixed
    },
    close(){}
  }
}
async function chunkedSound(file){
  const lib=await codecs()
  const input=new lib.Input({formats:lib.ALL_FORMATS,source:new lib.BlobSource(file)})
  try {
    const tracks=await input.getAudioTracks()
    if(!tracks.length)fail('noTrack')
    if(tracks.length>1)fail('multipleTracks')
    const track=tracks[0]
    if(!await track.canDecode())fail('sourceError')
    const seconds=await track.computeDuration()
    const length=Math.floor(seconds*1000)
    if(!Number.isSafeInteger(length)||length<limits.min||length>limits.source)fail('duration')
    return {
      length,method:'packet',
      async clip(start,end,signal){
        const sink=new lib.AudioBufferSink(track)
        let found=0
        const mixed=new Float32Array((end-start)*48)
        // Seek to before the first needed packet for codecs with pre-roll.
        const from=Math.max(0,start/1000-.65),to=end/1000
        for await(const {buffer,timestamp} of sink.buffers(from,to)){
          signal?.throwIfAborted()
          found+=copyWindow(mixed,start,end,timestamp,waveBands(buffer),buffer.sampleRate)
        }
        if(!found)fail('emptyRange')
        return mixed
      },
      close(){input.dispose()}
    }
  }catch(e){input.dispose();throw e}
}
export async function recording(file){
  if(!file?.size)fail('sourceError')
  const simple=/\.(wav|mp3|flac|ogg|opus)$/i.test(file.name)&&!file.type?.startsWith('video/')
  // Decode a short sound file directly for gapless MP3 playback. Stream long
  // recordings and video, respecting audio track timestamps and empty edits.
  if(simple&&file.size<=12*1024*1024){
    try{return await browserSound(file)}catch(e){if(e?.code==='duration')throw e}
  }
  try{return await chunkedSound(file)}catch(e){
    if(['duration','noTrack','multipleTracks'].includes(e?.code))throw e
    if(simple&&file.size<=32*1024*1024){
      try{return await browserSound(file)}catch(err){if(err?.code==='duration')throw err}
    }
    fail('sourceError')
  }
}
export async function listen(source,plan,signal,onProgress=()=>{}){
  const chunks=[]
  for(const c of plan.cards){
    signal?.throwIfAborted()
    if(c.start<0||c.end>source.length||c.end<=c.start)fail('bounds',c.number)
    let sound
    try{sound=await source.clip(c.start,c.end,signal)}
    catch(e){signal?.throwIfAborted();fail(e?.code==='emptyRange'?'emptyRange':'decode',c.number)}
    chunks.push(sound)
    onProgress(chunks.length/plan.cards.length)
  }
  signal?.throwIfAborted()
  return stitch(plan,chunks)
}
export async function recordVideo(plan,audio,kind,signal,progress=()=>{}){
  if(kind!=='mp4'&&kind!=='webm')fail('movie')
  const b=await codecs()
  const container=kind==='mp4'?new b.Mp4OutputFormat({fastStart:'in-memory'}):new b.WebMOutputFormat()
  const output=new b.Output({format:container,target:new b.BufferTarget()})
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=900
  const video=new b.CanvasSource(canvas,{codec:kind==='mp4'?'avc':'vp9',bitrate:1850000,keyFrameInterval:2})
  const sound=new b.AudioBufferSource({codec:kind==='mp4'?'aac':'opus',bitrate:128000})
  output.addVideoTrack(video,{frameRate:1000/frameMs})
  output.addAudioTrack(sound)
  output.setMetadataTags({creationTime:null,comment:timeIndex(plan)})
  await document.fonts.ready
  await output.start()
  try{
    for(let at=0;at<plan.duration;at+=frameMs){
      signal.throwIfAborted()
      if(at%500===0){
        const samples=audio.out.subarray(at*48,(at+500)*48)
        const buf=new AudioBuffer({numberOfChannels:1,length:samples.length,sampleRate:sampleHz})
        buf.copyToChannel(samples,0)
        await sound.add(buf)
      }
      paintCard(canvas,plan,audio.peaks,at)
      await video.add(at/1000,frameMs/1000,{keyFrame:plan.cards.some(c=>at===c.at)})
      if(at%250===0){
        progress((at+frameMs)/plan.duration)
        await new Promise(fn=>setTimeout(fn,0))
      }
    }
    signal.throwIfAborted()
    await output.finalize()
    if(!output.target.buffer||output.target.buffer.byteLength<1000)fail('movie')
    return new Blob([output.target.buffer],{type:'video/'+kind})
  }catch(e){try{await output.cancel()}catch{}throw e}
}

export async function getVideoMap(file,lang){
  if(!file?.size||file.size>128*1024*1024)fail('badVideo')
  const lib=await codecs()
  const input=new lib.Input({formats:lib.ALL_FORMATS,source:new lib.BlobSource(file)})
  try{
    const tags=await input.getMetadataTags()
    if(!tags.comment)fail('badVideo')
    const [track]=await input.getVideoTracks()
    if(!track)fail('badVideo')
    return parseIndex(tags.comment,lang,(await track.computeDuration())*1000)
  }finally{input.dispose()}
}
