import {labels} from './words.mjs'
import {makePlan,readPlan,feedback,stamp,ordinal,inputTime,shapeList,checkClip,limits,fail,pickRange,questionAt,promptText,numberedReplies} from './core.mjs'
import {pcmWave} from './samples.mjs'
import {recording,listen,recordVideo,unpack,outputKind,getVideoMap} from './media.mjs'
import {paintCard} from './picture.mjs'
import {shortTime} from '../src/tracks.mjs'

const doc=document,by=id=>doc.getElementById(id)
const el=(tag,cls='',text='')=>{
 const d=doc.createElement(tag)
 if(cls)d.className=cls
 if(text!==''||typeof text==='number')d.textContent=text
 return d
}
const htmlCopy='<!doctype html>\n'+doc.documentElement.outerHTML
const embedded=location.protocol==='about:'&&window.frameElement?.id==='listenDesk'
let addToDesk=null,deskDownload=null
const initial=location.hash.slice(1)
let lang=['zh','en'].includes(initial)?initial:navigator.language.toLowerCase().startsWith('zh')?'zh':'en'
const tr=(k)=>labels[k][lang==='zh'?1:0]
const cn=()=>lang==='zh'
const dlg=by('panel'),panel=by('body'),actions=by('actions')
const mix=by('audioMix'),original=by('originPlayer')
let source=null,cards=[],plan=null,assembled=null,demo=false,touched=false,format='wav',current=-1
let waveUrl='',originalUrl='',cutUrl='',notes=[],modal=null,modalURLs=[],activeRun=null
let renderId=0,busySource=false
function icon(name){
 const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg'),use=doc.createElementNS(ns,'use')
 svg.setAttribute('aria-hidden','true')
 use.setAttribute('href','#ico-'+name)
 svg.appendChild(use);return svg
}
function title(el,s){el.title=s;el.setAttribute('aria-label',s);return el}
function btn(text,css,fn,symbol){
 const e=el('button',css,text)
 if(symbol)e.prepend(icon(symbol))
 e.onclick=fn;return e
}
function mini(label,symbol,fn,disabled=false){
 const e=title(btn('','round',fn,symbol),label)
 e.disabled=disabled
 return e
}
const explanation=(text,cls='subtle')=>el('p',cls,text)
function tempLink(blob,name,caption,css='outline'){
 const a=el('a','action '+css,caption)
 const url=URL.createObjectURL(blob)
 modalURLs.push(url)
 a.download=name;a.href=url;a.prepend(icon('save'))
 // Let the top-level page own downloads from a local embedded editor.
 if(embedded)a.onclick=e=>{e.preventDefault();deskDownload(blob,name)}
 return a
}
function download(blob,name){
 if(embedded)return deskDownload(blob,name)
 const url=URL.createObjectURL(blob)
 const a=el('a');a.download=name;a.href=url
 doc.body.appendChild(a);a.click();a.remove()
 setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function textFile(text,mime='text/plain;charset=utf-8'){return new Blob([text],{type:mime})}
function saveMap(m){download(textFile(JSON.stringify(m,null,2)+'\n','application/json'),'listen-times.json')}
// Let media elements finish detaching before dropping their object URLs.
function release(url){
 if(url)setTimeout(()=>URL.revokeObjectURL(url),1200)
}
function stopTag(media){
  if(media){media.pause();media.removeAttribute('src');media.load()}
}
function tell(msg='',good=false){
  const box=by(dlg.open?'panelAlert':'mainAlert')
  box.replaceChildren()
  box.hidden=!msg
  box.classList.toggle('good',good)
  if(msg){
    box.textContent=msg
    if(dlg.open)box.scrollIntoView({block:'nearest'})
  }
  return box
}
function showError(error){
 if(error?.name==='AbortError')return
 const key=error?.code==='question'?'questionLong':error?.code
 const k=typeof key==='string'&&Object.hasOwn(labels,key)?key:'unknown'
 tell((error?.n?'#'+error.n+' · ':'')+tr(k))
}
function cancelRun(){
 activeRun?.abort()
 activeRun=null
}
function cleanPanel(){
 cancelRun()
 stopTag(by('reviewAudio'))
 stopTag(by('finalMedia'))
 release(cutUrl)
 cutUrl=''
 modalURLs.forEach(release)
 modalURLs=[]
 panel.replaceChildren()
 actions.replaceChildren()
 by('panelAlert').hidden=true
}
function openPanel(key,callback){
 mix.pause();original.pause()
 cleanPanel()
 modal=key
 by('panelTitle').textContent=tr(key)
 if(!dlg.open)dlg.showModal()
 by('scroll').scrollTop=0
 callback?.()
}
function shut(){
 if(!dlg.open)return
 cleanPanel();dlg.close();modal=null
}
dlg.oncancel=e=>{e.preventDefault();shut()}
by('x').onclick=shut
function runInPanel(){
 cancelRun()
 activeRun=new AbortController()
 tell()
 return activeRun.signal
}
function trackText(scope=doc){
 for(const e of scope.querySelectorAll('[data-key]'))e.textContent=tr(e.dataset.key)
}
function applyLocale(){
 if(embedded){
   const hint=doc.querySelector('[data-key="how1"]')
   if(hint)hint.dataset.key='ownCopy'
 }
 doc.documentElement.lang=lang
 doc.title=cn()?'选听 · 跟片 CueCarry':'Just these clips · CueCarry'
 trackText()
 by('language').textContent=cn()?'English':'中文'
 title(by('offline'),tr('offline'));title(by('x'),tr('close'))
 by('back').href='https://tryu-ai.github.io/cuecarry/#'+lang
 title(original,tr('soundSrc'))
 if(demo)by('sourceName').textContent=tr('demoName')
 displaySource()
}
function displaySource(){
 by('anchorTip').hidden=original.hidden
 by('original').textContent=tr(original.hidden?'source':'hideSource')
 by('original').setAttribute('aria-expanded',String(!original.hidden))
}
function sampleCards(){
 return [{start:400,end:3350,question:tr('example1')},{start:17550,end:20700,question:tr('example2')}]
}
function updateGenerate(){
 const k=by('generate')
 k.replaceChildren(tr('ready')+format.toUpperCase())
 k.disabled=!assembled||!plan||busySource
}
function stats(){
 const n=cards.length,clip=n===1?tr('single'):tr('clips')
 const seconds=plan?Number((plan.duration/1000).toFixed(2)):0
 by('duration').textContent=n? (cn()?n+' 处 · '+seconds+tr('seconds'):n+' '+clip+' · '+seconds+'s'):tr('waiting')
 by('total').textContent=n?ordinal(Math.max(0,current)+1)+' / '+ordinal(n):'—'
 by('fullLength').textContent=source?shortTime(source.length):''
 by('sampleMark').hidden=!demo
 by('addClip').disabled=by('fromText').disabled=!source||n>=limits.cards||busySource
 by('original').disabled=!source||busySource
 by('play').disabled=by('scrub').disabled=!assembled
 by('empty').hidden=n>0||!source
 by('mainPlay').hidden=!assembled
 updateGenerate()
}
function playerState(){
 const tag=mix.paused||mix.ended?'play':'pause'
 by('play').replaceChildren(icon(tag==='play'?'play':'stop'))
 title(by('play'),tr(tag));title(by('mainPlay'),tr(tag))
}
function showFrame(){
 if(!assembled||!plan)return
 const ms=Math.min(plan.duration,Math.max(0,Math.round(mix.currentTime*1000)||0))
 const a=plan.cards.find(c=>ms<c.until)||plan.cards.at(-1)
 if(a.number-1!==current){
   current=a.number-1
   const lines=by('tray').children
   for(let i=0;i<lines.length;i++)lines[i].setAttribute('aria-current',String(i===current))
   by('total').textContent=ordinal(a.number)+' / '+ordinal(plan.cards.length)
 }
 paintCard(by('screen'),plan,assembled.peaks,ms)
 by('scrub').value=String(ms)
 by('elapsed').textContent=(ms/1000).toFixed(1)+' / '+(plan.duration/1000).toFixed(1)+tr('seconds')
 by('scrub').setAttribute('aria-valuetext',by('elapsed').textContent)
}
function pump(){
 cancelAnimationFrame(renderId)
 showFrame()
 if(!mix.paused&&!mix.ended)renderId=requestAnimationFrame(pump)
}
async function playPause(){
 if(!assembled)return
 if(!mix.paused&&!mix.ended){mix.pause();return}
 original.pause()
 if(mix.ended||mix.currentTime>=plan.duration/1000-.01)mix.currentTime=0
 try{await mix.play()}catch(e){if(e.name!=='AbortError')tell(tr('blocked'))}
}
function jump(i){
 if(!assembled)return
 mix.currentTime=plan.cards[i].at/1000
 showFrame()
 if(mix.paused)playPause()
}
mix.onplay=()=>{original.pause();playerState();pump()}
mix.onpause=mix.onended=()=>{playerState();pump()}
mix.ontimeupdate=mix.onseeked=showFrame
by('play').onclick=by('mainPlay').onclick=playPause
by('scrub').oninput=e=>{if(assembled){mix.currentTime=Number(e.target.value)/1000;showFrame()}}
original.onplay=()=>mix.pause()
by('original').onclick=()=>{
 original.hidden=!original.hidden
 if(original.hidden)original.pause()
 displaySource()
}
function disposeMix(){
 cancelAnimationFrame(renderId)
 assembled=null
 stopTag(mix)
 release(waveUrl)
 waveUrl=''
 current=-1
 by('scrub').value=0;by('elapsed').textContent='—'
 const canvas=by('screen')
 canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height)
 playerState()
}
function renderRows(){
 const tray=by('tray')
 tray.replaceChildren()
 if(!cards.length){
   const p=explanation(tr('none'),'emptyNote');tray.append(p)
 }
 for(const [i,c] of cards.entries()){
   const n=ordinal(i+1)
   const entry=el('div','entry')
   entry.setAttribute('aria-current',String(i===current))
   const seek=title(btn(n,'num',()=>jump(i)),tr('at')+' '+n)
   seek.disabled=!assembled
   const question=questionAt(plan,c)
   const edit=title(btn('','note',()=>editor(i)),tr('edit')+' '+n+' · '+question)
   edit.append(el('span','name',question),el('span','range',stamp(c.start)+' – '+stamp(c.end)+(c.anchor===undefined?'':' · ↳ '+stamp(c.anchor))))
   const choices=el('div','lineActions')
   choices.append(mini(tr('edit')+' '+n,'edit',()=>editor(i)),
     mini(tr('up')+' '+n,'up',()=>move(i,-1),i===0),
     mini(tr('down')+' '+n,'down',()=>move(i,1),i===cards.length-1))
   const remove=mini(tr('del')+' '+n,'trash',()=>drop(i))
   remove.classList.add('delete');choices.append(remove)
   entry.append(seek,edit,choices);tray.append(entry)
 }
 stats()
}
function commit(next,p,sound,userChange=true){
 disposeMix()
 cards=next.map(c=>({start:c.start,end:c.end,question:c.question||'',...(c.anchor===undefined?{}:{anchor:c.anchor})}))
 plan=p;assembled=sound;replyCache=null
 if(userChange)touched=true
 if(sound){
   waveUrl=URL.createObjectURL(new Blob([pcmWave(sound.out)],{type:'audio/wav'}))
   mix.src=waveUrl
   by('scrub').max=String(p.duration)
 }
 renderRows()
 showFrame()
}
let editingController=null
async function change(next,{user=true,signal}={}){
 if(!source||busySource||signal?.aborted)return false
 editingController?.abort()
 editingController=new AbortController()
 const thisSignal=editingController.signal
 const main=doc.querySelector('main')
 main.inert=true
 const stop=()=>editingController?.signal===thisSignal&&editingController.abort()
 signal?.addEventListener('abort',stop,{once:true})
 const src=source
 try{
   tell()
   const p=next.length?makePlan(next,src.length,lang):null
   const sound=p?await listen(src,p,thisSignal):null
   thisSignal.throwIfAborted()
   if(src!==source||signal?.aborted)return false
   if(dlg.open)shut()
   commit(next,p,sound,user)
   return true
 }catch(err){if(!thisSignal.aborted)showError(err);return false}
 finally{
   signal?.removeEventListener('abort',stop)
   if(editingController.signal===thisSignal)main.inert=false
 }
}
function move(index,by){
 const next=cards.slice()
 ;[next[index],next[index+by]]=[next[index+by],next[index]]
 change(next)
}
async function drop(i){
 const prev=cards.slice()
 if(await change(cards.filter((_,k)=>k!==i))){
   const box=tell(tr('remove')+' ',true)
   box.append(btn(tr('undo'),'link',()=>change(prev)))
 }
}
function clearOriginal(){
 stopTag(original)
 original.hidden=true
 release(originalUrl)
 originalUrl=''
 source?.close();source=null
}
async function loadRecording(file,example=false){
 if(busySource)return
 editingController?.abort()
 busySource=true;mix.pause();original.pause()
 by('choose').disabled=true
 by('language').disabled=true
 by('replies').disabled=true
 by('tray').inert=true
 stats()
 tell(tr(example?'wait':'reading'),true)
 let fresh
 try{
   const incoming=example?new File([unpack(by('sound').textContent)],'eleven.mp3',{type:'audio/mpeg'}):file
   fresh=await recording(incoming)
   const list=example?sampleCards():[]
   const p=example?makePlan(list,fresh.length,lang):null
   const sound=example?await listen(fresh,p):null
   clearOriginal()
   source=fresh;fresh=null;demo=example;touched=false;notes=[]
   originalUrl=URL.createObjectURL(incoming)
   original.src=originalUrl
   by('sourceName').textContent=example?tr('demoName'):file.name
   displaySource()
   commit(list,p,sound,false)
   tell()
   return true
 }catch(e){fresh?.close();showError(e)}
 finally{
   busySource=false;by('choose').disabled=false;by('language').disabled=false
   by('replies').disabled=false;by('tray').inert=false;stats()
 }
}
function requestSource(file,example=false){
 if(!example&&!file||busySource)return
 if(touched&&cards.length){
   openPanel('change',()=>{
     panel.append(explanation(tr('lost'),''))
     actions.append(btn(tr('saveMap'),'link',()=>saveMap(plan)),btn(tr('cancel'),'outline',shut),btn(tr('proceed'),'primary',()=>{shut();loadRecording(file,example)}))
   })
 }else loadRecording(file,example)
}
by('choose').onclick=()=>by('mediaFile').click()
by('mediaFile').onchange=e=>{requestSource(e.target.files[0]);e.target.value=''}
by('again').onclick=()=>requestSource(null,true)
by('offline').onclick=()=>download(textFile(htmlCopy,'text/html;charset=utf-8'),'CueCarry-Listen.html')
by('language').onclick=async()=>{
 const old=lang
 lang=lang==='zh'?'en':'zh'
 applyLocale()
 if(cards.length){
  const ok=await change(demo&&!touched?sampleCards():cards,{user:false})
  if(!ok){lang=old;applyLocale();return}
 }else {renderRows();playerState()}
 try{history.replaceState(null,'','#'+lang)}catch{}
}
for(const event of ['dragenter','dragover','dragleave','drop']){
 window.addEventListener(event,e=>{
   if(!Array.from(e.dataTransfer?.types||[]).includes('Files'))return
   e.preventDefault()
   if(embedded||dlg.open||busySource)return
   doc.body.classList.toggle('drag',['dragenter','dragover'].includes(event))
   if(event==='drop'){
     if(e.dataTransfer.files.length!==1){tell(tr('oneFile'));return}
     requestSource(e.dataTransfer.files[0])
   }
 })
}

function editor(index=-1,ref=null){
 if(!source||busySource)return
 const adding=index<0
 let initial
 try{
   if(!adding)initial=cards[index]
   else if(ref)initial=pickRange(ref,source.length)
   else{
     const anchor=original.hidden?0:Math.round(original.currentTime*1000)
     const start=Math.max(0,Math.min(source.length-limits.min,anchor))
     initial={start,end:Math.min(source.length,start+5000)}
   }
 }catch(e){showError(e);return}
 openPanel(adding?'add':'edit',()=>{
  panel.append(by('cutEditor').content.cloneNode(true))
  trackText(panel)
  const from=by('fromAt'),to=by('toAt'),ask=by('ask'),audio=by('reviewAudio')
  const b=by('reviewCut')
  from.value=stamp(initial.start)
  to.value=stamp(initial.end)
  ask.value=initial.question||''
  const pin=by('anchor')
  pin.placeholder=tr('follow');pin.value=initial.anchor===undefined?'':stamp(initial.anchor)
  by('hint').textContent=tr('qTip')
  if(ref){
    const header=el('div','infoBlock',tr('sourceInfo')+'\n'+ref.text)
    if(ref.text){
      const copy=btn(tr('originalText'),'link',()=>{ask.value=ref.text;ask.focus()})
      header.append(el('br'),copy)
    }
    panel.prepend(header)
  }
  const values=()=>checkClip({start:inputTime(from.value),end:inputTime(to.value),anchor:pin.value.trim()?inputTime(pin.value):undefined,question:ask.value},source.length,adding?cards.length+1:index+1)
  b.replaceChildren(icon('play'),tr('cutSample'))
  title(audio,tr('cutSample'))
  b.onclick=async()=>{
    const signal=runInPanel()
    stopTag(audio);audio.hidden=true
    b.disabled=true
    try{
      const c=values()
      const x=makePlan([c],source.length,lang)
      const m=await listen(source,x,signal)
      signal.throwIfAborted()
      release(cutUrl)
      cutUrl=URL.createObjectURL(new Blob([pcmWave(m.out)],{type:'audio/wav'}))
      audio.src=cutUrl;audio.hidden=false
      try{await audio.play()}catch(e){if(!signal.aborted)tell(tr('blocked'))}
    }catch(e){if(!signal.aborted)showError(e)}
    finally{b.disabled=false}
  }
  from.oninput=to.oninput=pin.oninput=()=>{
    cancelRun();stopTag(audio);audio.hidden=true
  }
  for(const [field,key] of [[from,'in'],[to,'out']]){
    const row=el('div','adjust')
    for(const delta of [-500,500]){
      const text=(delta<0?'−':'+')+'0.5'+tr('seconds')
      const adjust=title(btn(text,'outline',()=>{
        try{
          const left=inputTime(from.value),right=inputTime(to.value)
          if(left>=source.length||right>source.length||left>=right)fail('bounds')
          const start=field===from?Math.max(0,Math.min(right-limits.min,left+delta)):left
          const end=field===to?Math.min(source.length,Math.max(left+limits.min,right+delta)):right
          if(start<0||end-start<limits.min||end-start>limits.clip)fail('length')
          field.value=stamp(field===from?start:end)
          field.oninput();tell()
        }catch(e){showError(e)}
      }),tr(key)+' '+text)
      adjust.id=field.id+(delta<0?'Earlier':'Later')
      row.append(adjust)
    }
    field.parentElement.parentElement.append(row)
  }
  const submit=btn(tr(adding?'add':'apply'),'primary',async()=>{
    const signal=runInPanel()
    try{
      const next=cards.slice()
      next[adding?cards.length:index]=values()
      submit.disabled=true
      submit.textContent=tr('reading')
      await change(next,{signal})
    }catch(e){if(!signal.aborted)showError(e)}
    finally{submit.disabled=false;submit.textContent=tr(adding?'add':'apply')}
  })
  submit.id='applyCut'
  actions.append(btn(tr(ref?'goBack':'cancel'),'outline',ref?()=>pickNotes():shut),submit)
 })
}
by('addFirst').onclick=by('addClip').onclick=()=>editor()
function chooser(accept,caption,load){
 const input=el('input')
 input.type='file'
 input.hidden=true
 input.accept=accept
 input.onchange=async()=>{
   const file=input.files[0]
   if(!file||!input.isConnected)return
   input.value=''
   if(file.size>4500000){tell(tr(accept==='.json'?'badMap':'badList'));return}
   let text
   try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
   catch{tell(tr(accept==='.json'?'badMap':'badList'));return}
   if(input.isConnected)load(file.name,text)
 }
 const b=btn(caption,'outline',()=>input.click(),'open')
 return [input,b]
}
function importText(){
 openPanel('importing',()=>{
   const imported=el('textarea')
   imported.id='pasteList'
   imported.rows=6;imported.placeholder=cn()?'00:00.400 --> 00:03.350  确认年份\n00:17.550 --> 00:20.700  片头':'00:00.400 --> 00:03.350  Check the year\n00:17.550 --> 00:20.700  Opening line'
   title(imported,tr('rangeHelp'))
   function load(name,s){
     try{notes=shapeList(name,s);pickNotes()}catch(err){showError(err)}
   }
   const [file,open]=chooser('.srt,.txt,.vtt,.csv,.tsv',tr('load'),load)
   file.id='noteFile'
   const read=btn(tr('readList'),'primary',()=>load('list.txt',imported.value))
   read.id='readList'
   panel.append(file,open,explanation(tr('rangeHelp')),imported)
   actions.append(btn(tr('cancel'),'outline',shut),read)
 })
}
function pickNotes(){
 openPanel('import',()=>{
   const toolbar=el('div','cueFind')
   const search=el('input')
   search.type='search';search.placeholder=tr('search')
   title(search,tr('search'))
   const match=el('span','subtle')
   const list=el('div','cardsList')
   toolbar.append(search,match)
   panel.append(toolbar,list,explanation(tr('rangeHelp')))
   let shown=50
   function fill(reset=true){
     const filter=search.value.trim().toLowerCase()
     const selected=notes.filter(c=>!filter||c.text.toLowerCase().includes(filter)||clock(c.start).includes(filter))
     match.textContent=selected.length+' '+tr('nFound')
     list.replaceChildren()
     for(const row of selected.slice(0,shown)){
       const l=el('div','timingRow')
       const at=stamp(row.start)+(row.point?' · '+tr('point'):' – '+stamp(row.end))
       const s=el('span')
       s.append(el('time','',at),doc.createTextNode(row.text))
       const b=btn(tr('pick'),'bare',()=>editor(-1,row))
       title(b,tr('pick')+' '+at)
       l.append(s,b);list.append(l)
     }
     if(selected.length>shown)list.append(btn(tr('moreRows'),'link',()=>{shown+=50;fill(false)}))
     if(!selected.length)list.append(explanation(tr('emptyList')))
     if(reset)list.scrollTop=0
   }
   search.oninput=()=>{shown=50;fill()}
   fill()
   actions.append(btn(tr('clear'),'link',importText),btn(tr('cancel'),'outline',shut))
 })
}
by('fromText').onclick=()=>notes.length?pickNotes():importText()

function wavFile(data){return new Blob([pcmWave(data.out)],{type:'audio/wav'})}
function result(video,kind,layout,data,failed=false){
 openPanel('watch',()=>{
   const wav=wavFile(data)
   const playable=video||wav
   const save=tempLink(playable,'listen.'+kind,tr('getFile')+kind.toUpperCase(),'primary')
   save.id='saveListen'
   const view=el(video?'video':'audio','rendered')
   view.id='finalMedia';view.playsInline=true;view.controls=true;view.preload='auto'
   title(view,tr('preview'))
   view.src=save.href
   if(!video)panel.append(explanation(tr(failed?'movie':'noVideo'),'infoBlock'))
   else if(kind==='webm')panel.append(explanation(tr('cross')))
   const message=promptText(layout)
   const text=el('div','infoBlock',message)
   text.id='messageText'
   const share=btn(tr('copy'),'outline',async()=>{
     try{
       if(!navigator.clipboard?.writeText)throw Error()
       await navigator.clipboard.writeText(message)
       if(share.isConnected)share.textContent=tr('copied')
     }catch{
       if(!text.isConnected)return
       const select=window.getSelection(),range=doc.createRange()
       range.selectNodeContents(text);select.removeAllRanges();select.addRange(range)
       tell(tr('manual'),true)
     }
   },'copy')
   const local=btn(tr('saveMap'),'outline',()=>saveMap(layout),'save')
   local.id='keepMap'
   const extras=el('div','files')
   extras.append(share,local)
   panel.append(view,explanation(tr('inCopy')),text,extras,explanation(tr(video?'mapWhy':'mapWav')))
   if(video)actions.append(tempLink(wav,'listen.wav',tr('copyWav'),'bare'))
   actions.append(btn(tr('done'),'outline',shut),save)
 })
}
async function generate(){
 const layout=plan,data=assembled,kind=format
 if(!layout||!data)return
 if(kind==='wav'){result(null,kind,layout,data);return}
 openPanel('making')
 const signal=runInPanel()
 const prog=el('progress')
 prog.max=1;prog.value=0;title(prog,tr('making'))
 panel.append(prog)
 actions.append(btn(tr('cancel'),'outline',shut))
 try{
   const blob=await recordVideo(layout,data,kind,signal,val=>{prog.value=val})
   if(!signal.aborted)result(blob,kind,layout,data)
 }catch(e){
   if(signal.aborted)return
   if(e.code==='question'){tell(tr('questionLong'));return}
   result(null,'wav',layout,data,true)
 }
}
by('generate').onclick=generate

let replyCache=null
function openReplies(layout=plan,fromMap=false,initialAnswers=null){
 openPanel('after',()=>{
   const have=Boolean(layout)
   const row=el('div','files')
   const [input,open]=chooser('.json',tr('useFile'),(name,s)=>{
     try{
       const value=readPlan(JSON.parse(s))
       if(hasChanges()&&!window.confirm(tr('replaced')))return
       openReplies(value,true)
     }catch{tell(tr('badMap'))}
   })
   input.id='loadMap'
   const video=el('input')
   video.type='file';video.accept='.mp4,.webm';video.hidden=true;video.id='oldCopy'
   video.onchange=async()=>{
     const file=video.files[0]
     if(!file)return
     video.value=''
     try{
       const p=await getVideoMap(file,lang)
       if(!video.isConnected||hasChanges()&&!window.confirm(tr('replaced')))return
       openReplies(p,true)
     }catch{if(video.isConnected)tell(tr('badVideo'))}
   }
   row.append(video,btn(tr('recoverVideo'),'outline',()=>video.click(),'open'),input,open)
   if(fromMap&&plan)row.append(btn(tr('backToPlan'),'link',()=>{
     if(!hasChanges()||window.confirm(tr('replaced'))){
       replyCache=null;openReplies()
     }
   }))
   panel.append(row,explanation(tr(!have?'repEmpty':layout.format==='cue-times/1'?'receivedVideo':fromMap?'repMap':demo&&!touched?'repSample':'repHere')))
   const fields=[]
   const hasChanges=()=>fields.some(e=>e.value.trim())||Boolean(by('replyText')?.value.trim())
   if(!have){actions.append(btn(tr('close'),'outline',shut));return}
   const form=el('textarea')
   form.id='replyText';form.rows=2
   form.placeholder=cn()?'1 没错\n2 这一句放最后':'1 Confirmed\n2 Keep this line at the end'
   title(form,tr('replyHint'))
   const split=btn(tr('split'),'outline',()=>{
     try{
       const next=numberedReplies(form.value,fields.length)
       const clash=next.some((v,i)=>v&&fields[i].value.trim()&&fields[i].value.trim()!==v)
       if(clash&&!window.confirm(tr('replaced')))return
       next.forEach((v,i)=>{if(v)fields[i].value=v})
       form.value='';tell()
       fields[0].scrollIntoView({block:'nearest'})
     }catch(e){showError(e)}
   })
   split.id='place'
   const controls=el('div','files')
   controls.append(split)
   if(!fromMap&&demo&&!touched){
     const use=btn(tr('try'),'bare',()=>{
       if(hasChanges()&&!window.confirm(tr('replaced')))return
       form.value='1 '+tr('line1')+'\n2 '+tr('line2')
       split.click()
     })
     use.id='sampleAnswers'
     controls.append(use)
   }
   panel.append(explanation(tr('replyHint'),''),form,controls,explanation(tr('helpReply')))
   for(const [i,c] of layout.cards.entries()){
     const b=el('label','replyField')
     const desc=el('span','replyItem')
     desc.append(el('b','',ordinal(c.number)+' · '+(layout.format==='cue-times/1'?tr('selection')+' '+stamp(c.end-c.start):questionAt(layout,c))),el('time','',stamp(c.anchor??c.start)))
     const a=el('input')
     a.type='text';a.autocomplete='off'
     a.maxLength=2500;a.value=initialAnswers?.[i]||''
     fields.push(a);b.append(desc,a);panel.append(b)
   }
   const next=btn(tr('reviewReply'),'primary',()=>{
     if(form.value.trim()){tell(tr('pleaseSplit'));return}
     try{
       const answers=fields.map(e=>e.value)
       const out=feedback(layout,answers)
       replyCache={layout,fromMap,answers}
       reviewReplies(out,layout,fromMap,answers)
     }catch(e){showError(e)}
   })
   next.id='reviewReplies'
   if(layout.format==='cuecarry-listen/1')actions.append(btn(tr('saveHere'),'link',()=>saveMap(layout)))
   actions.append(btn(tr('cancel'),'outline',shut),next)
 })
}
function reviewReplies(out,layout,fromMap,answers){
 openPanel('reviewReply',()=>{
    panel.append(explanation(out.pending.length?tr('skip')+' · '+out.pending.join(', '):tr('complete'),''))
    const sample=el('div','infoBlock',out.txt.trimEnd())
    sample.id='placedText'
    const copy=tempLink(textFile(out.txt),'replies.txt',tr('returnNote'),'primary')
    copy.id='saveReplies'
    const labels=tempLink(textFile(out.labels),'replies-labels.txt',tr('returnLabels'))
    labels.id='saveLabels'
    panel.append(sample)
    actions.append(btn(tr('goBack'),'link',()=>openReplies(layout,fromMap,answers)),labels,copy)
   if(addToDesk){
     const send=btn(tr('sendBack'),'primary',()=>{
       if(addToDesk(out.rows,fromMap))shut()
     })
     send.id='sendBack'
     copy.className='action outline'
     actions.append(send)
   }
 })
}
by('replies').onclick=()=>replyCache?openReplies(replyCache.layout,replyCache.fromMap,replyCache.answers):openReplies()

applyLocale()
playerState()
outputKind().then(kind=>{format=kind;updateGenerate()})
if(embedded){
  for(const key of ['choose','again','back'])by(key).hidden=true
  window.cueListen={
    busy:()=>!!(touched&&cards.length||dlg.open||replyCache),
    pause(){
      for(const tag of doc.querySelectorAll('audio,video'))tag.pause()
    },
    async open(context){
      if(busySource)return
      if(dlg.open){
        if(context.line===null)return
        if(!window.confirm(tr('previous')))return
        shut()
      }
      addToDesk=context.addReplyTrack
      deskDownload=context.save
      if(!source){
        lang=context.lang
        applyLocale()
        if(!await loadRecording(context.file,context.demo&&context.line===null))return
      }
      if(context.line!==null||!notes.length)notes=context.cues
      if(context.line!==null&&notes[context.line]){
        if(cards.length>=limits.cards){tell(tr('count'));return}
        editor(-1,notes[context.line])
      }
    }
  }
}else loadRecording(null,true)
