// Turn numbered replies into source notes. Does not upload, play or transcribe media.
import {readFile,stat,mkdir,writeFile} from 'node:fs/promises'
import {extname,join} from 'node:path'
import {feedback,readPlan,parseIndex,numberedReplies} from './core.mjs'

const help='node listen/replies.mjs <listen.mp4 | listen.webm | listen-times.json> <answers.txt> -o <new-dir> [--strict]'
async function input(path,max){
 const info=await stat(path)
 if(!info.isFile()||info.size>max||!info.size)throw Error('Expected a regular file within size limits.')
 return readFile(path)
}
const plain=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes)
async function load(path){
 const ext=extname(path).toLowerCase()
 if(ext==='.json')return readPlan(JSON.parse(plain(await input(path,100000))))
 if(!['.mp4','.webm'].includes(ext))throw Error('Use the saved video or a JSON time map.')
 const b=await import('../vendor/mediabunny.min.mjs')
 const bytes=await input(path,128*1024*1024)
 const src=new b.Input({formats:b.ALL_FORMATS,source:new b.BufferSource(bytes)})
 try{
   const tags=await src.getMetadataTags(),[track]=await src.getVideoTracks()
   if(!track)throw Error('Video track missing.')
   return parseIndex(tags.comment,'en',await track.computeDuration()*1000)
 }finally{src.dispose()}
}
async function main(args){
 if(args.length===1&&['--help','-h'].includes(args[0])){console.log(help);return}
 if(args[4]&&args[4]!=='--strict'||args.length<4||args.length>5||args[2]!=='-o'||!args[3]||
   [args[0],args[1],args[3]].some(s=>!s||s.startsWith('-')))throw Error(help)
 const layout=await load(args[0])
 const data=plain(await input(args[1],120000))
 const result=feedback(layout,numberedReplies(data,layout.cards.length))
 // Only create a new directory after all input has been validated.
 await mkdir(args[3],{mode:0o700})
 const file=async(name,s)=>writeFile(join(args[3],name),s,{flag:'wx',mode:0o600})
 await file('replies.txt',result.txt)
 await file('replies-labels.txt',result.labels)
 const record={
   format:'cuecarry-replies/1',
   notes:result.rows.map(({start,end,number})=>({number,start,end})),
   pending:result.pending
 }
 await file('summary.json',JSON.stringify(record,null,2)+'\n')
 console.log(JSON.stringify(record))
 if(args[4]==='--strict'&&result.pending.length)process.exitCode=2
}
main(process.argv.slice(2)).catch(e=>{
 const reason={
   'EEXIST':'Select a new output directory.',
   'badVideo':'The time index is missing or does not match. Use the original listening copy or JSON.',
   'badMap':'Invalid JSON map.',
   'duplicateReply':'Combine multiple replies for the same number.',
   'badReply':'Use one reply per line, starting with the clip number and a space.',
   'badLabel':'Control characters in a reply.'
 }[e.code]||(e.message===help?help:'Check the time map, answers and new output directory.')
 console.error(reason+(Number.isInteger(e.n)?' Line '+e.n+'.':''))
 process.exitCode=1
})
