#!/usr/bin/env node
import fs from 'node:fs/promises'
import {basename, join, resolve} from 'node:path'
import {spawn} from 'node:child_process'
import {parseArgs} from 'node:util'
import {align, uncovered, RATE} from '../src/match.mjs'
import {allRows, checkMap, translator, reverseMap} from '../src/carry.mjs'
import {parseTrack, timecode, FPS} from '../src/tracks.mjs'
import {deliver} from '../src/deliver.mjs'

const help = 'CueCarry • Move timecoded notes and subtitles between two cuts.\n\n' +
  '  node bin/cuecarry.mjs run BEFORE AFTER TRACK... -o NEW_FOLDER\n' +
  '  node bin/cuecarry.mjs map BEFORE AFTER -o NEW_MAP.json\n' +
  '  node bin/cuecarry.mjs apply MAP.json TRACK... -o NEW_FOLDER\n' +
  '  node bin/cuecarry.mjs locate MAP.json START [END]\n\n' +
  'Node 22+ and local FFmpeg (run and map only). File paths only. Results on stdout as JSON.\n' +
  '  --fps 25              Frame rate for HH:MM:SS:FF input\n' +
  '  --origin 01:00:00:00  Subtract reel start from notes only\n' +
  '  --reverse             Reverse a saved map (apply and locate only)\n' +
  '  --strict              Exit 2 for unplaced input rows or a timestamp without a unique match\n' +
  'Mapped cues are drafts. Repeated speech, cuts, shots, missing audio and new lines need an editor.'
const log = data => console.log(JSON.stringify(data,null,2))
const maxSeconds = 3 * 60 * 60
async function fileArg(path, cap = Infinity) {
  if(!path) throw Error('Missing file')
  const info = await fs.stat(path)
  if(!info.isFile() || info.size > cap) throw Error('Expected a regular file within limits: ' + basename(path))
  return resolve(path)
}
async function text(path, cap=6000000) {
  return new TextDecoder('utf-8',{fatal:true}).decode(await fs.readFile(await fileArg(path,cap)))
}

async function pcm(path) {
  const input = await fileArg(path)
  const process = spawn('ffmpeg',['-v','error','-nostdin','-protocol_whitelist','file,pipe',
    '-format_whitelist','mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav,flac,ogg,aac,aiff,avi,mpeg,mpegts,mxf,asf,opus,w64,caf',
    // The audio can start later than picture. Respect the container's time zero.
    '-copyts','-start_at_zero','-i',input,'-map','0:a:0','-vn','-ac','1','-ar',String(RATE),
    '-af','aresample=async=1:first_pts=0','-f','s16le','pipe:1'],
    {stdio:['ignore','pipe','pipe']})
  const chunks=[]
  let bytes=0, stderr='', large=false
  const result=new Promise((res,rej)=>{
    process.on('error',e=>rej(Error('Could not run FFmpeg: '+e.message)))
    process.on('close',code=>res(code))
  })
  process.stdout.on('data',v=>{
    bytes+=v.length
    if(bytes>maxSeconds*RATE*2) {large=true; process.kill(); return}
    chunks.push(v)
  })
  process.stderr.on('data',v=>{if(stderr.length<600) stderr+=v.toString().slice(0,400)})
  const code=await result
  if(large) throw Error('Recording exceeds the three-hour command line limit')
  if(code || !bytes || bytes % 2) throw Error('Cannot decode the first audio stream in '+basename(path)+' '+stderr.trim())
  const body=Buffer.concat(chunks)
  return new Int16Array(body.buffer,body.byteOffset,bytes/2)
}

async function main() {
  const {values:v,positionals:p}=parseArgs({allowPositionals:true,options:{
    out:{type:'string',short:'o'},fps:{type:'string'},origin:{type:'string'},
    help:{type:'boolean',short:'h'},strict:{type:'boolean'},reverse:{type:'boolean'}
  }})
  if(v.help || !p.length){ console.log(help);return }
  const cmd=p.shift(), fps=v.fps===undefined?undefined:Number(v.fps)
  if(fps!==undefined && !FPS.includes(fps)) throw Error('Choose --fps from '+FPS.join(', '))
  const [min,max]={run:[3,34],map:[2,2],apply:[2,33],locate:[2,3]}[cmd]||[]
  if(!min || p.length<min || p.length>max || (cmd!=='locate'&&!v.out)) throw Error(help)
  if(v.out) {
    try { await fs.lstat(v.out);throw Error('Output exists. Pick a new destination.') }
    catch(e){if(e.code!=='ENOENT')throw e}
  }
  if(v.reverse&&!['apply','locate'].includes(cmd)) throw Error('--reverse is for saved maps only')
  const source=cmd==='run'||cmd==='map' ? align(await pcm(p.shift()),await pcm(p.shift())) :
        checkMap(JSON.parse(await text(p.shift(),24000000)))
  const map=v.reverse ? reverseMap(source) : source
  if(cmd==='map'){
    await fs.writeFile(v.out,JSON.stringify(map,null,2)+'\n',{flag:'wx', mode:0o600})
    log({map:v.out,spans:map.segments.length,checkNewAudio:uncovered(map,'next')})
    return
  }
  if(cmd==='locate'){
    const origin=timecode(v.origin??'0',fps)
    const start=timecode(p[0],fps)-origin, end=p.length>1?timecode(p[1],fps)-origin:start
    const r=translator(map)({start,end})
    log({unit:'ms',input:{start,end},...r})
    if(v.strict&&r.start===null) process.exitCode=2
    return
  }
  const tracks=[]
  for(const path of p) {
    const track = parseTrack(basename(path),await text(path),{fps,origin:v.origin})
    track.rows=allRows(map,track.cues,track.kind)
    tracks.push(track)
  }
  const {outs,meta}=deliver(map,tracks)
  await fs.mkdir(v.out,{mode:0o700})
  for (const [name,content] of outs) await fs.writeFile(join(v.out,name),content,{flag:'wx',mode:0o600})
  log(meta)
  if(v.strict&&meta.tracks.some(t=>t.review)) process.exitCode=2
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
