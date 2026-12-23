#!/usr/bin/env node
import {spawn} from 'node:child_process'
import {resolve} from 'node:path'
import fs from 'node:fs/promises'
import {endianness} from 'node:os'
import {prepare} from './mark.mjs'
import {makeSheet,parseNotes,parseTime,parseSheet,resolveSheet,link,readyPairs,timedText} from './sheet.mjs'

const help=`Sound bookmarks • CueCarry
  node cli.mjs mark    recording.mp3 00:18.000
  node cli.mjs send    recording.mp3 notes.txt > notes.json
  node cli.mjs receive my-copy.mp3 notes.json
  node cli.mjs receive my-copy.mp3 - < note-or-link.txt
  node cli.mjs receive my-copy.mp3 'at1.…'
Local audio only. FFmpeg on PATH. Default output is JSON on stdout.
receive options
  --pairs      JSON array of ready [originalMs,newMs] pairs, in input order
  --text       Ready notes, one per line, in playback order
  --labels     Ready Audacity point labels, in playback order
  --strict     Exit 2 if any note needs review. In combination with one
               of the exports above, write no partial data to stdout.
Do not overwrite inputs with shell redirection.`

async function file(path,limit){
  const name=resolve(path)
  const info=await fs.stat(name)
  if(!info.isFile()||!info.size||info.size>limit)throw Error('Expected a nonempty regular file within size limits')
  return name
}
async function read(input){
  const cap=720000
  const decode=data=>new TextDecoder('utf-8',{fatal:true}).decode(data)
  if(input!=='-')return decode(await fs.readFile(await file(input,cap)))
  const chunks=[]
  let size=0
  for await(const x of process.stdin){
    size+=x.length
    if(size>cap)throw Error('Notes over size limit')
    chunks.push(x)
  }
  return decode(Buffer.concat(chunks))
}

async function decode(path){
  const name=await file(path,2*1024*1024*1024)
  const format=endianness()==='LE'?'s16le':'s16be'
  const child=spawn('ffmpeg',['-v','error','-nostdin','-xerror','-protocol_whitelist','file,pipe',
    '-format_whitelist','mp3,wav,flac,ogg,opus,aac,aiff,caf,w64,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm',
    '-i',name,'-map','0:a:0','-vn','-ac','1','-ar','8000','-f',format,'pipe:1'],
    {stdio:['ignore','pipe','ignore'],windowsHide:true})
  const chunks=[]
  let size=0,over=false
  const done=new Promise((res,rej)=>{
    child.once('error',()=>rej(Error('FFmpeg is required')))
    child.once('close',res)
  })
  child.stdout.on('data',chunk=>{
    size+=chunk.length
    if(size>3*3600*16000){if(!over)child.kill();over=true}
    else chunks.push(chunk)
  })
  const code=await done
  if(over)throw Error('Use a recording of at most three hours')
  if(code!==0||!size||size%2)throw Error('FFmpeg could not read this audio file')
  const raw=Buffer.concat(chunks)
  return new Int16Array(raw.buffer,raw.byteOffset,size/2)
}

async function main(args){
  if(!args.length||args[0]==='--help'||args[0]==='-h'){console.log(help);return}
  const [op,audio,arg,...flags]=args
  const strict=flags.includes('--strict')
  const exports=flags.filter(x=>['--pairs','--text','--labels'].includes(x))
  if(!['mark','send','receive'].includes(op)||!arg||(op!=='receive'&&flags.length)||
      exports.length>1||flags.length!==Number(strict)+exports.length)throw Error('Usage error. Run with --help')
  if(op==='receive'){
    const body=/^(?:a[rt]1\.|https:\/\/)/.test(arg)?arg:await read(arg)
    const sheet=parseSheet(body)
    const report=resolveSheet(prepare(await decode(audio)),sheet)
    if(strict&&report.review)process.exitCode=2
    if(!exports.length){
      console.log(JSON.stringify(report))
    }else{
      if(report.review)console.error(JSON.stringify({review:report.review,ready:report.items.length-report.review}))
      if(strict&&report.review)return
      if(exports[0]==='--pairs')console.log(JSON.stringify(readyPairs(report)))
      else process.stdout.write(timedText(report.items,exports[0]==='--labels'))
    }
    return
  }
  const rows=op==='mark'?[{from:parseTime(arg)}]:parseNotes(await read(arg))
  const sheet=makeSheet(prepare(await decode(audio)),rows)
  if(op==='mark'){
    const item=sheet.items[0]
    if(item.token===null)throw Error('Too little distinctive sound. Try a nearby word')
    item.link=link(item.token)
  }
  console.log(JSON.stringify(sheet))
}
main(process.argv.slice(2)).catch(err=>{
  console.error(JSON.stringify({error:err.code||'input',message:err.message,line:err.line}))
  process.exitCode=1
})
