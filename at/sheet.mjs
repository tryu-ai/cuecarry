// The link carries one sound bookmark. A sheet adds the notes people wrote.
// Files and track names never enter either format.
import {inspect} from './mark.mjs'

export const VERSION='cuecarry-notes/1'
export const SITE='https://tryu-ai.github.io/cuecarry/at/'
export const LIMIT=80
export const MAX_CHARS=180000
const bad=(code,n)=>{
  const err=new Error(code+(n?' (line '+n+')':''))
  err.code=code
  err.line=n
  throw err
}
const pad=x=>String(x).padStart(2,'0')
export function clock(ms,compact=false){
  if(!Number.isInteger(ms)||ms<0||ms>86400000)bad('time')
  const s=Math.floor(ms/1000),h=Math.floor(s/3600)
  const frac=ms%1000
  return (h?pad(h)+':':'')+pad(Math.floor(s/60)%60)+':'+pad(s%60)+
    (compact?(frac?'.'+String(frac).padStart(3,'0').replace(/0+$/,''):''):'.'+String(frac).padStart(3,'0'))
}
export function parseTime(value,n){
  if(typeof value!=='string')bad('time',n)
  const match=/^(?:(\d{1,2}):)?(\d{1,4}):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(value.trim())
  if(!match)bad('time',n)
  const [,h,m,s,f='']=match
  const ms=3600000*Number(h||0)+60000*Number(m)+1000*Number(s)+Number(f.padEnd(3,'0'))
  if((h&&Number(m)>59)||ms>86400000)bad('time',n)
  return ms
}
function body(value){
  if(typeof value!=='string'||value.length>MAX_CHARS||!value.trim())bad('length')
  return value.trim()
}
function note(value,n){
  if(typeof value!=='string'||value.length>500||/[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value))bad('note',n)
  return value.trim()
}
export function parseNotes(value){
  const rows=[]
  body(value)
  for(const [i,line] of value.split(/\r\n?|\n/).entries()){
    const text=line.trim()
    if(!text)continue
    const match=/^(?:[-*•]\s+)?(?:\[([0-9:.,]+)\]|([0-9:.,]+))(?:\s+(.*))?$/.exec(text)
    if(!match)bad('syntax',i+1)
    const from=parseTime(match[1]||match[2],i+1)
    rows.push({from,note:note(match[3]||'',i+1)})
    if(rows.length>LIMIT)bad('limit',i+1)
  }
  return rows
}

export function makeSheet(index,rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>LIMIT)bad('limit')
  const items=rows.map(({from,note:text=''},i)=>{
    if(!Number.isSafeInteger(from)||from<0||from>=index.duration)bad('outside',i+1)
    return {from,note:note(text,i+1),token:index.mark(from)}
  })
  return {format:VERSION,items}
}
export function link(token,lang='en'){
  inspect(token)
  return SITE+'#'+(lang==='zh'?'zh/':'')+token
}
export function parseSheet(input){
  const text=body(input)
  if(!text.startsWith('{')){
    let token=text
    if(text.startsWith(SITE+'#'))token=text.slice(SITE.length+1).replace(/^zh\//,'')
    let from
    try{from=inspect(token).from}catch{bad('bookmark')}
    return {format:VERSION,items:[{from,note:'',token}]}
  }
  let obj
  try{obj=JSON.parse(text)}catch{bad('sheet')}
  if(obj?.format!==VERSION||!Array.isArray(obj.items)||!obj.items.length||obj.items.length>LIMIT)bad('sheet')
  const items=obj.items.map((row,i)=>{
    if(!row||typeof row!=='object')bad('sheet',i+1)
    const {from,note:text='',token}=row
    if(!Number.isInteger(from)||from<0||from>86400000)bad('sheet',i+1)
    if(token!==null){
      try{if(inspect(token).from!==from)bad('bookmark',i+1)}catch{bad('bookmark',i+1)}
    }
    return {from,note:note(text,i+1),token}
  })
  return {format:VERSION,items}
}
export function locate(index,{token,from,note}){
  const hit=token===null?{from,repeated:false,status:'weak',positions:[],more:false}:index.find(token)
  if(hit.from!==from)bad('bookmark')
  return {...hit,note,at:hit.status==='found'?hit.positions[0]:null}
}
export function resolveSheet(index,sheet){
  const items=sheet.items.map(row=>locate(index,row))
  return {format:'cuecarry-positions/1',duration:index.duration,items,review:items.filter(x=>x.at===null).length}
}

// Audacity point labels use decimal seconds twice, separated by tabs.
// Filter and sort a copy so the sender's original ordering is preserved.
export function timedText(items,labels=false){
  const lines=items.filter(r=>r.at!=null).sort((a,b)=>a.at-b.at).map(({at,note:text})=>{
    const time=clock(at)
    const clean=note(text)
    if(!labels)return time+(clean?' '+clean:'')
    const sec=(at/1000).toFixed(6)
    return sec+'\t'+sec+(clean?'\t'+clean:'')
  })
  return lines.length?lines.join('\n')+'\n':''
}

// Keep input order. An editor may jump around while leaving notes.
// Preview positions never enter this machine-to-machine return value.
export function readyPairs(report){
  return report.items.flatMap(item=>{
    const {from,at,repeated,status,positions,more}=item
    if(status!=='found'||repeated||more||!Number.isSafeInteger(at)||at<0||
       at>=report.duration||!Number.isSafeInteger(from)||from<0||
       !Array.isArray(positions)||positions.length!==1||positions[0]!==at)return []
    return [[from,at]]
  })
}
