// A listening copy has two clocks. Keep them separate, even when the selected
// clips have overlapping times, are repeated, or run in reverse editorial order.
import {clock, shortTime, timecode, parseTrack} from '../src/tracks.mjs'

export const sampleHz=48000, frameMs=50
export const limits=Object.freeze({cards:12, min:200, clip:45000, total:180000, source:7200000, chars:84})
export const stamp=ms=>clock(ms).replace(/^00:/,'')
export const ordinal=n=>String(n).padStart(2,'0')
export function fail(code,n='') {
  throw Object.assign(new Error(code+' '+n),{code,n})
}
const integral=n=>Number.isSafeInteger(n) && n>=0
export function cleanLabel(text){
  if(typeof text!=='string' || /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202a-\u202e\u2066-\u2069]/.test(text.replace(/[\n\r\t]/g,'')))
    fail('badLabel')
  return text.replace(/\s+/gu,' ').trim()
}
export function inputTime(s){
  if(!/^(?:\d{1,3}:)?(?:\d{1,5}:)?\d{1,6}(?:[.,]\d{1,3})?$/.test(String(s).trim())) fail('badTime')
  try{return timecode(s)}catch{fail('badTime')}
}
export function shapeList(name,text){
  if(typeof text!=='string'||!text.trim()||text.length>3000000)fail('badList')
  const lines=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n').filter(s=>s.trim())
  const first=/^\s*(\d[\d:.,]*)\s*(?:-->|→|–|—|-)\s*(\d[\d:.,]*)(?:\s+(.*))?\s*$/
  let cues
  const maybe=first.exec(lines[0])
  const subtitle=maybe&&!maybe[3]&&lines.length>1&&lines[0].includes('-->')&&!first.test(lines[1])
  if(!/\.(srt|vtt|tsv|csv)$/i.test(name) && maybe && !subtitle){
    cues=lines.map((line,i)=>{
      const match=line.match(first)
      if(!match) fail('badList',i+1)
      return {start:inputTime(match[1]),end:inputTime(match[2]),text:match[3]||''}
    })
  }else{
    try {cues=parseTrack(name,text).cues}catch(e){fail('badList',typeof e.ref==='number'?e.ref:'')}
  }
  if(!cues.length||cues.length>10000)fail('badList')
  return cues.map(({start,end,text},i)=>{
    if(!integral(start)||!integral(end)||end<start||text.length>12000)fail('badList',i+1)
    return {start,end,text:text.replace(/\s+/gu,' ').trim(),point:start===end}
  })
}
export function pickRange(cue,duration){
  if(!integral(duration)||!integral(cue.start)||!integral(cue.end)||cue.start>=duration||cue.end>duration||cue.end<cue.start)
    fail('bounds')
  return cue.point?{start:Math.max(0,cue.start-2000),end:Math.min(duration,cue.end+3000),anchor:cue.start}:{start:cue.start,end:cue.end}
}
export function checkClip(c,duration,i=1){
  if(!c||!integral(c.start)||!integral(c.end)||c.end<=c.start)fail('badTime',i)
  if(c.start>=duration||c.end>duration)fail('bounds',i)
  if(c.end-c.start<limits.min||c.end-c.start>limits.clip)fail('length',i)
  const question=cleanLabel(c.question??'')
  if(Array.from(question).length>limits.chars||question.length>200)fail('question',i)
  if(c.anchor!==undefined&&(!integral(c.anchor)||c.anchor<c.start||c.anchor>=c.end))fail('anchorOutside',i)
  return {start:c.start,end:c.end,question,...(c.anchor===undefined?{}:{anchor:c.anchor})}
}
export function makePlan(list,duration,lang){
  if(!integral(duration)||duration<limits.min||duration>limits.source)fail('duration')
  if(!Array.isArray(list)||!list.length||list.length>limits.cards)fail('count')
  if(!['en','zh'].includes(lang))fail('language')
  let pos=0
  const cards=list.map((c,k)=>{
    const clip=checkClip(c,duration,k+1)
    const {start,end,question}=clip
    const at=pos, on=pos+500, off=on+end-start
    const chars=Array.from(question)
    const reading=chars.reduce((t,s)=>t+(s.codePointAt(0)>255?148:55),1250)
    pos=frameMs*Math.ceil(Math.max(at+3300,off+650,at+Math.min(8600,reading))/frameMs)
    return {number:k+1,...clip,at,on,off,until:pos}
  })
  if(pos>limits.total)fail('total')
  return {format:'cuecarry-listen/1',lang,duration:pos,cards}
}
export function readPlan(p){
  if(!p||p.format!=='cuecarry-listen/1'||!Array.isArray(p.cards))fail('badMap')
  const next=makePlan(p.cards,limits.source,p.lang)
  if(next.duration!==p.duration||next.cards.some((c,i)=>Object.keys(c).some(key=>c[key]!==p.cards[i][key])))
    fail('badMap')
  return next
}
export function timeIndex(layout){
  // Index only the clocks printed on the cards. Never include text,
  // filenames, a source identifier or a fingerprint of the recording.
  return JSON.stringify({format:'cue-times/1',times:layout.cards.map(c=>[c.start,c.end,c.at,c.until,...(c.anchor===undefined?[]:[c.anchor])])})
}
export function parseIndex(text,lang,duration){
  if(typeof text!=='string'||text.length>2400)fail('badVideo')
  let obj
  try{obj=JSON.parse(text)}catch{fail('badVideo')}
  if(!obj||obj.format!=='cue-times/1'||!Array.isArray(obj.times)||!obj.times.length||obj.times.length>limits.cards)fail('badVideo')
  const rows=[]
  let previous=0
  for(const r of obj.times){
    if(!Array.isArray(r)||![4,5].includes(r.length)||!r.every(integral))fail('badVideo')
    const [start,end,at,until,anchor]=r
    if(at!==previous||at%frameMs||until%frameMs||until>limits.total||until-at<3300||until-at<end-start+1150||
       until-at>Math.max(8600,end-start+1200))fail('badVideo')
    let clip
    try{clip=checkClip({start,end,anchor},limits.source)}catch{fail('badVideo')}
    rows.push({...clip,at,until,on:at+500,off:at+500+end-start,number:rows.length+1})
    previous=until
  }
  if(!Number.isFinite(duration)||Math.abs(previous-duration)>120)fail('badVideo')
  return {format:'cue-times/1',duration:previous,lang,cards:rows}
}
export function questionAt(plan,c){
  return c.question||(plan.lang==='zh'?'这一处听着合适吗？':'Does this part sound right?')
}
export function promptText(plan){
  const zh=plan.lang==='zh'
  const desc=zh?'按编号回我就好。这里的时间是试听文件里的位置。':'Reply by number. Times are for the listening copy.'
  return desc+'\n'+plan.cards.map(c=>ordinal(c.number)+'  '+shortTime(c.at)+'  '+questionAt(plan,c)).join('\n')
}
export function numberedReplies(text,count){
  if(typeof text!=='string'||text.length>30000||!integral(count)||count<1||count>limits.cards)fail('badReply')
  const reply=Array(count).fill('')
  let any=false
  // "1 Keep, 2 more seconds" is ambiguous. Accept an explicit # after an
  // ASCII comma and ask for separate lines when it could be a measurement.
  if(/,\s*[0-9０-９]{1,2}[ \t]+\S/u.test(text)||
      /[，、]\s*[0-9０-９]{1,2}[ \t]+(?:秒|分|拍|个|帧|句|字|行|[a-z])/iu.test(text))fail('badReply')
  const lines=text.replace(/(?:[，；;、]|,(?=\s*[＃#]))\s*(?=[＃#]?[0-9０-９]{1,2}(?:[ \t]+|[:：、）)](?!\d)|\.(?!\d)))/gu,'\n')
  for(const [i,s] of lines.split(/\r?\n|\r/).entries()){
    if(!s.trim())continue
    const normalized=s.trim().replace(/^[＃#]?\s*([０-９]{1,2})/,(_,d)=>Array.from(d,c=>String(c.charCodeAt(0)-65296)).join(''))
    const match=/^[#＃]?\s*(\d{1,2})(?:(?:[.。：:-](?!\d)|[、)）])\s*|\s+)(\S.*)$/.exec(normalized)
    if(!match||+match[1]<1||+match[1]>count)fail('badReply',i+1)
    if(/\s(?:[#＃]\d{1,2}\s+|\d{1,2}[、）)]|\d{1,2}[:：.](?!\d)\s+)\S/u.test(match[2]))fail('badReply',i+1)
    const n=+match[1]-1
    if(reply[n])fail('duplicateReply',i+1)
    reply[n]=cleanLabel(match[2])
    any=true
  }
  if(!any)fail('badReply')
  return reply
}
export function feedback(plan,reply){
  if(!Array.isArray(reply)||reply.length!==plan.cards.length)fail('badReply')
  const rows=[]
  for(const c of plan.cards){
    const s=cleanLabel(reply[c.number-1])
    if(s.length>2500)fail('badReply',c.number)
    if(s)rows.push({start:c.anchor??c.start,end:c.anchor??c.end,number:c.number,text:s})
  }
  if(!rows.length)fail('noReply')
  rows.sort((a,b)=>a.start-b.start||a.number-b.number)
  return {
    rows,
    pending:reply.map((s,i)=>s.trim()?0:i+1).filter(n=>n),
    txt:rows.map(x=>clock(x.start)+' #'+ordinal(x.number)+' '+x.text).join('\n')+'\n',
    labels:rows.map(x=>(x.start/1000).toFixed(3)+'\t'+(x.end/1000).toFixed(3)+'\t#'+ordinal(x.number)+' '+x.text).join('\n')+'\n'
  }
}
