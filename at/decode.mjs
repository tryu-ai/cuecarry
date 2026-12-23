// Some MP3 decoders return all MPEG samples, including the delay and
// padding declared in Xing/LAME. Only trim a complete untrimmed stream.
// Never infer an offset just from silence or from the browser name.
export function mp3Range(bytes){
  const u=new Uint8Array(bytes)
  const d=new DataView(bytes)
  const eq=(i,str)=>i>=0&&i+str.length<=u.length&&[...str].every((v,j)=>u[i+j]===v.charCodeAt(0))
  let pos=0
  if(eq(0,'ID3')){
    if(u.length<10||u.slice(6,10).some(x=>x>=128))return null
    pos=10+u[6]*2097152+u[7]*16384+u[8]*128+u[9]
    if(u[3]===4&&(u[5]&16))pos+=10
  }
  if(pos+42>u.length||u[pos]!==255||(u[pos+1]&0xe7)!==0xe3)return null
  const ver=(u[pos+1]>>3)&3
  const sampleIndex=(u[pos+2]>>2)&3
  if(ver===1||sampleIndex===3)return null
  const hz=[44100,48000,32000][sampleIndex]/(ver===3?1:ver===2?2:4)
  const mono=(u[pos+3]>>6)===3
  const x=pos+4+(ver===3?(mono?17:32):(mono?9:17))
  if(x+12>u.length||!(eq(x,'Xing')||eq(x,'Info')))return null
  const flags=d.getUint32(x+4)
  if(!(flags&1)||flags>15)return null
  const samples=d.getUint32(x+8)*(ver===3?1152:576)
  const info=x+12+(flags&2?4:0)+(flags&4?100:0)+(flags&8?4:0)
  if(info+24>u.length||!(eq(info,'LAME')||eq(info,'Lavc')||eq(info,'Lavf')))return null
  const start=(u[info+21]<<4)|(u[info+22]>>4)
  const end=((u[info+22]&15)<<8)|u[info+23]
  if(samples<hz||start<1||start>3000||end<1||end>3500)return null
  return {hz,samples,start,end}
}
export function trimPadding(pcm,rate,header){
  if(!header)return pcm
  const {hz,samples,start,end}=header
  const convert=n=>Math.round(n*rate/hz)
  if(Math.abs(pcm.length-convert(samples))>1)return pcm
  return pcm.subarray(convert(start),convert(start)+convert(samples-start-end))
}

// Keep one low-pass filter for short files in every browser. A second
// Web Audio render can change high-frequency consonants across engines.
const taps=Float64Array.from({length:49},(_,i)=>{
  const j=i-24
  return (j?Math.sin(.303*Math.PI*j)/(Math.PI*j):.303)*(.42-.5*Math.cos(i*Math.PI/24)+.08*Math.cos(i*Math.PI/12))
})
export function downsample24(src){
  const dst=new Int16Array(Math.round(src.length/3))
  for(let i=0;i<dst.length;i++){
    let sum=0
    const l=i*3-24
    const first=Math.max(0,-l),last=Math.min(taps.length,src.length-l)
    for(let j=first;j<last;j++)sum+=src[l+j]*taps[j]
    dst[i]=Math.max(-32768,Math.min(32767,Math.round(sum)))
  }
  return dst
}
