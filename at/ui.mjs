import {clock,link,parseNotes,parseSheet,parseTime,timedText,VERSION} from './sheet.mjs'
import {inspect} from './mark.mjs'
const $=sel=>document.querySelector(sel)
const all=sel=>[...document.querySelectorAll(sel)]
const view=$('#view')
// Capture the empty document before reading a link or opening any files.
const emptyPage='<!doctype html>\n'+document.documentElement.outerHTML
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fragment=()=>location.hash.substring(1)
let zh=fragment()==='zh'||fragment().startsWith('zh/')||(!fragment()&&navigator.language.startsWith('zh'))
const tr=(en,cn)=>zh?cn:en
const showTime=ms=>clock(ms,true)
const drawings={
  play:'<path d="M6 3.8 20 12 6 20.2Z" stroke-width="1.3" fill="currentColor"/>',
  stop:'<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  pause:'<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  plus:'<path d="M4 12h16M12 4v16"/>',
  bookmark:'<path d="M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z"/>',
  file:'<path d="M4 20h16M12 16V3M6 9l6-6 6 6"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H4a1 1 0 0 1-1-1V5q0-2 2-2h10q2 0 2 2"/>',
  download:'<path d="M4 20h16M12 3v13M6 10l6 6 6-6"/>',
  right:'<path d="M3 12h17m-7-7 7 7-7 7"/>',
  swap:'<path d="M3 7h17l-4-4m5 14H4l4 4"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  done:'<path d="m4 12 5 5L20 6"/>',
  open:'<path d="M5 19 19 5M8 5h11v11"/>',
  ear:'<path d="M3 14v-3a9 9 0 0 1 18 0v4M6 12H4q-1 0-1 1v5q0 1 1 1h2q1 0 1-1v-5q0-1-1-1Zm12 0h2q1 0 1 1v5q0 1-1 1h-2q-1 0-1-1v-5q0-1 1-1Z"/>'
}
const icon=k=>`<svg class="i" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${drawings[k]||''}</svg>`
const markIcon=`<svg class="logo" aria-hidden="true" viewBox="0 0 38 38"><rect width="38" height="38" rx="11" fill="#123e34"/><g stroke="#fff9ee" fill="none" stroke-width="2.5" stroke-linecap="round"><path d="M8.5 16v6m5-11v16m5-12v8"/></g><path d="M23 9h7v21l-3.5-3-3.5 3Z" fill="#fcaf70"/></svg>`
const btn=(action,label,cls='',ico='',attr='')=>`<button type="button" data-act="${action}" class="${cls}" ${attr}>${ico?icon(ico):''}${esc(label)}</button>`
const title=(en,cn)=>`<h1 id="title">${tr(en,cn)}</h1>`
const sampleTitle=()=>tr('The last five seconds','最后五秒')
const sampleWords=()=>[
  {ms:18000,note:tr('Could we open with this line?','这句放开头怎么样？'),line:tr('I almost cut the last five seconds.','最后五秒，我差点就剪掉了。')},
  {ms:7500,note:tr('Do we need the date?','日期要留吗？'),line:tr('Last Friday, I found the tapes.','上周五，我翻出了那些录像带。')},
  {ms:24830,note:tr('Keep the pause before the laugh.','说到爸爸笑之前，停顿留着。'),line:tr('You can hear him laughing.','能听见他在笑。')}
]
const blank=()=>({track:null,time:0,job:0,progress:'',loading:null,pending:null})
const demo={...blank(),pair:null,which:0}
const sendState=()=>({...blank(),mode:'one',selection:new Set(),from:'00:00',note:'',draft:'',sheet:null})
const receiveState=()=>({...blank(),input:'',sheet:null,hits:null,choices:new Map(),filter:false})
let send=sendState(),receive=receiveState()
let mode='demo'
const here=()=>mode==='send'?send:mode==='receive'?receive:demo
function errorText(e){
  const options={
    length:tr('Paste one link or a notes file.','请粘贴一条链接或一份书签文件。'),
    syntax:tr('Start with a time, then a space and your note.','先写时间，空一格，再写留言。'),
    time:tr('Try a time like 01:23 or 1:02:03.500.','时间可以写成 01:23 或 1:02:03.500。'),
    note:tr('Keep each note on one line, up to 500 characters.','每条留言只占一行，最多 500 个字符。'),
    limit:tr('Use up to 80 notes at a time.','一次最多 80 条。'),
    outside:tr('This time is outside the recording.','这个时间超出了录音范围。'),
    sheet:tr('Open the .json file from the sender.','请选择对方发来的 .json 书签文件。'),
    bookmark:tr('That sound bookmark looks incomplete. Copy the whole link.','书签不完整，请复制整条链接。'),
    size:tr('Open a nonempty audio file up to 150 MB.','请选择有内容的音频，最大 150 MB。'),
    long:tr('For over 75 minutes, use the command line below.','超过 75 分钟，请用页尾的命令行版。'),
    short:tr('Use at least seven seconds of sound.','录音至少要有 7 秒。'),
    decode:tr('This browser could not play the file. Try MP3 or WAV.','浏览器读不出这份录音，试一下 MP3 或 WAV。'),
    analysis:tr('Could not index this recording. Reopen the page or try a shorter file.','浏览器没读完这段录音。可重开页面或换一段短一些的录音。'),
    silent:tr('Try a nearby word with a more distinct sound.','附近声音变化太少，试试旁边另一个字。'),
    textFile:tr('Use a UTF-8 text file up to 720 KB.','请用 720 KB 以内的 UTF-8 文本。'),
    audio:tr('Press play again to enable audio.','再点一次播放来开启声音。')
  }
  return (e.line?tr('Line '+e.line+' · ','第 '+e.line+' 行 · '):'')+(options[e.code]||tr('Could not finish. Check the file and try again.','没有处理完，请检查文件后重试。'))
}
function notice(text,error=false,manual=''){
  const el=$('#news')
  el.hidden=!text
  el.classList.toggle('bad',!!error)
  const area=$('#manual')
  if(area.parentNode===el)document.body.append(area)
  el.textContent=text||''
  area.hidden=!manual
  area.value=manual||''
  if(manual){
    el.append(area)
    area.setAttribute('aria-label',tr('Copy by hand','手动复制'))
    area.select()
  }
  if(text){
    el.append(document.createTextNode(' '))
    const close=document.createElement('button')
    close.setAttribute('aria-label',tr('Close','关掉'))
    close.innerHTML=icon('close')
    close.dataset.act='dismiss'
    el.append(close)
  }
}
function showFault(e){
  if(e.name==='AbortError'||e.code==='cancelled')return
  notice(errorText(e),true)
}
function renderMast(){
  document.documentElement.lang=zh?'zh-CN':'en'
  const product=tr('Sound bookmarks','声音书签')
  document.title=product+' · CueCarry'
  $('#mast').innerHTML=`<div class="brand"><a href="https://tryu-ai.github.io/cuecarry/#${zh?'zh':'en'}" target="_blank" rel="noreferrer" aria-label="${tr('CueCarry editor','跟片双文件编辑器')}">${markIcon}<b>CueCarry</b></a><span>${product}</span></div>
    <div class="tools">${btn('language',tr('中文','English'),'lang')}<a class="source" href="https://github.com/tryu-ai/cuecarry/tree/main/at" target="_blank" rel="noreferrer">${tr('Source','源码')} ${icon('open')}</a></div>`
  $('#navigation').innerHTML=`<nav aria-label="${tr('Choose a task','选择操作')}">${[
    ['demo',tr('Try the example','试听样例')],['send',tr('Make a bookmark','发书签')],['receive',tr('Open a bookmark','收书签')]
  ].map(([key,name])=>btn(key,name,'tab','','aria-pressed="'+(mode===key)+'"')).join('')}</nav>`
  $('#foot').innerHTML=`<div><span>${tr('Audio stays in this tab.','录音只在当前页面处理。')}</span>
    ${btn('offline',tr('Save offline app','保存离线版'),'plain','download')}
    <a href="https://github.com/tryu-ai/cuecarry/tree/main/at#command-line" target="_blank" rel="noreferrer">${tr('CLI & player API','命令行和播放器接口')} ${icon('open')}</a></div>
    <details><summary>${tr('What travels with a note?','对方能收到什么？')}</summary>
    <p>${tr('A link holds the original time and a pattern computed from about six seconds of sound. Someone with similar audio can recognize the passage. A notes file also includes the text you wrote.','链接带有原时间和约六秒声音的特征。别人用相似录音可以认出这段话。书签文件还包含你写的留言。')}</p>
    <p>${tr('Keep a copy of your notes before closing the page. Both people need a local recording. Repeated music, a new voice or changed speed can move or hide a match. Listen before quoting.','关闭页面前先保存笔记。双方各自需要一份本地录音。重复的配乐、重新配音或变速可能使位置有误。引用前先听上下文。')}</p>
    <p>${tr('The example is a short fictional story with synthesized narration.','示例是一段虚构小故事，旁白由语音合成。')}</p></details>`
}
function wave(track,at,start=0,end=track.duration,variant='a'){
  const n=149
  const bars=[],weights=[]
  const {sound,rate}=track
  for(let i=0;i<n;i++){
    const a=Math.floor((start+(end-start)*i/n)*rate/1000)
    const b=Math.min(sound.length,Math.floor((start+(end-start)*(i+1)/n)*rate/1000))
    const skip=Math.max(1,Math.floor((b-a)/90))
    let sum=0,k=0
    for(let j=a;j<b;j+=skip){sum+=sound[j]*sound[j];k++}
    weights.push(Math.pow(sum/Math.max(1,k),.32))
  }
  const max=Math.max(1,...weights)
  for(let i=0;i<n;i++){
    const h=2+44*weights[i]/max
    const x=i*4+1.5
    bars.push('M'+x+','+(29-h/2).toFixed(1)+'v'+h.toFixed(1))
  }
  const pos=at==null?-1:(at-start)/(end-start)*100
  return `<span class="wave ${variant}" aria-hidden="true"><svg viewBox="0 0 596 58" preserveAspectRatio="none"><path d="${bars.join('')}" fill="none" stroke="currentColor" stroke-width="2.35" stroke-linecap="round"/></svg>${pos<0?'':'<em style="left:'+pos.toFixed(3)+'%"></em>'}<i></i></span>`
}

function busyBlock(s){
  const caption=({
    decodeBusy:tr('Reading the recording…','在读录音…'),
    indexBusy:tr('Checking the sound…','在找声音特征…'),
    sendBusy:tr('Checking your notes…','在检查留言位置…'),
    receiveBusy:tr('Looking for each line…','在逐条找位置…')
  })[s.progress]
  return `<div class="busy" role="status"><div class="bars" aria-hidden="true"><i></i><i></i><i></i><i></i></div><p>${caption||tr('Opening the two recordings…','正在打开两份录音…')} <span id="count"></span></p>${s===demo?'':btn('reset',tr('Cancel','取消'),'quiet')}</div>`
}
function demoMove(){
  const question=sampleWords()[demo.which],result=demo.hits[demo.which]
  const a=demo.pair[0],b=demo.pair[1]
  const original=question.ms,now=result.positions[0]
  const ready=now!=null
  const deck=(track,at,old)=>`<div class="deck ${old?'first':'second'}" data-deck="${old?'a':'b'}">
    <div class="decktop"><span>${old?tr('Your copy','你的录音'):tr('My edit','我剪过的版本')}</span>
    <strong>${at==null?tr('No match','未找到'):showTime(at)}</strong></div>
    <div class="row">
      ${btn(old?'demoBefore':'demoAfter','', 'round','play','aria-label="'+(old?tr('Play your copy','播放原版'):tr('Play the edit','播放新版'))+'" '+(at==null?'disabled':''))}
      ${wave(track,at,0,track.duration,old?'a':'b')}
    </div></div>`
  return `<div class="demo">
   <div class="copy">
     <div class="over"><span></span>${sampleTitle()} · ${tr('An interview','访谈片段')}</div>
     ${title(...[
       ['You said 0:18.<br>My copy starts<br>with that line.','你说的第 18 秒，<br>在我这儿是开头。'],
       ['What if the line<br>was cut?','这句话，<br>新版里还有吗？'],
       ['A laugh worth<br>keeping.','爸爸的笑声，<br>我想留下来。']
     ][demo.which])}
     <p class="intro">${[
       tr('Mark a sentence in your recording. Send me the bookmark and I can find it in my edit.','你在旧录音里标一句，发个书签给我。我打开自己剪过的版本，就能听到那句话。'),
       tr('The bit about Friday is gone. I can still read your note, but there’s no time to jump to.','提到上周五的那句剪掉了。留言还在，新版的时间留空。'),
       tr('The ending moved too. Your note still lands just before we hear Dad.','结尾也往前挪了。你的留言还在原来那句话旁边。')
     ][demo.which]}</p>
     <div class="actions">
       ${btn('compare',ready?tr('Hear both versions','听听两版'):tr('Hear the missing line','听听被剪掉的这句'),'primary','play')}
       ${btn('step',tr('Next note','下一条'),'textbtn','right')}
     </div>
   </div>
   <div class="paper">
     <div class="paperhead"><span class="mini">${icon('bookmark')} ${tr('Note','留言')} 0${demo.which+1} / 03</span><span class="dots">${sampleWords().map((s,i)=>btn('gotoDemo',String(i+1),'dot','',`data-id="${i}" aria-pressed="${demo.which===i}" aria-label="${tr('Note ','留言 ')}${i+1}"`)).join('')}</span></div>
     <p class="quote">${esc(question.note)}</p>
     <p class="line">${esc(question.line)}</p>
     ${deck(a,original,true)}${deck(b,now,false)}
     <div class="caption">${ready?(result.status==='listen'?tr('Play both clips. The second starts at the cut.','两版连着听，后一句换到了片头。'):tr('The same line, with the pause intact.','还是这句话，前面的停顿也在。')):tr('Nothing in my edit sounds like this passage.','新版里没有找到相同的声音。')}</div>
   </div>
  </div>
  <div class="next">
   <div><h2>${tr('Try it with your recording','换成你自己的录音')}</h2>
   <p>${tr('You each open one file. Send a link or a sheet of notes.','双方各开一份录音。发一条链接，或把几条留言存在同一个文件里。')}</p></div>
   <div class="actions">${btn('send',tr('Make a bookmark','发书签'),'solid','bookmark')+btn('receive',tr('Open one','收书签'),'outline','ear')}</div>
  </div>`
}
function drawDemo(){
  if(demo.error)return `<div class="busy"><p>${esc(errorText(demo.error))}</p>${btn('retry',tr('Retry','重试'),'outline')}</div>`
  return demo.pair?demoMove():busyBlock(demo)
}

async function loadDemo(){
  if(demo.pair||demo.loading)return
  const control=demo.loading=new AbortController()
  try{
    const [a,b]=await Promise.all(['before','after'].map(x=>openTrack($('#assets').dataset[x],control.signal)))
    const rows=sampleWords().map(x=>({from:x.ms,note:''}))
    const sheet=await a.call({op:'send',rows})
    demo.hits=await b.call({op:'receive',sheet})
    demo.pair=[a,b]
    a.close();b.close()
  }catch(e){
    control.abort()
    demo.error=e
  }finally{
    demo.loading=null
    if(mode==='demo')render()
  }
}

function inputBox(s){
  const incoming=s===receive
  return `<div id="drop" class="drop">
    <div class="upload-icon">${icon(incoming?'ear':'file')}</div>
    <h2>${incoming?tr('Open your copy of the recording','打开你自己的那份录音'):tr('Which recording are you listening to?','你在听哪份录音？')}</h2>
    <p>${incoming?tr('Use the version you have, even if the opening changed.','用手头的版本就行，片头不一样也可以。'):tr('Drop the file here, then choose a moment.','把文件拖进来，选一句话。')}</p>
    <div class="actions">${btn('file',tr('Choose audio','选择录音'),'primary','file')}
    ${btn('exampleFile',incoming?tr('Use the edited example','用示例新版'):tr('Use the original example','用示例原版'),'textbtn')}</div>
    <small>${tr('MP3, WAV or other browser audio · 7 seconds to 75 minutes · 150 MB','MP3、WAV 等浏览器能播放的音频 · 7 秒至 75 分钟 · 150 MB')}</small>
  </div>`
}
function playerRow(s){
  const track=s.track
  if(!track)return inputBox(s)
  const label=tr('Recording position','录音位置')
  return `<div class="player" data-deck="own">
   <div class="fileline">
    <span class="filename">${esc(track.name||sampleTitle()+' · '+(s===send?tr('Original','原版'):tr('Edit','新版')))}</span>
    ${btn('file',tr('Change file','换录音'),'quiet','swap')}
   </div>
   <div class="row">
    ${btn('toggle','','round','play',`aria-label="${tr('Play or pause','播放或暂停')}"`)}
    <div class="slider">${wave(track,s.time)}<input type="range" min="0" max="${track.duration-1}" step="1" value="${s.time}" id="cursor" aria-label="${label}" aria-valuetext="${clock(s.time)}"></div>
   </div>
   <div class="times"><span id="playtime">${clock(s.time)}</span><span>${clock(track.duration)}</span></div>
  </div>`
}
function editTitle(){
  const t=tr('Leave a note as you listen.','给这句留个言。')
  return `<div class="heading"><h1 id="title">${t}</h1>${send.track?btn('reset',tr('Clear','清空'),'quiet','close'):''}</div>`
}
function selectedSheet(){
  const items=send.sheet.items.filter((row,i)=>send.selection.has(i))
  if(items.length===0)throw fault('empty')
  return {format:VERSION,items}
}
function chooseNotes(){
  const n=send.selection.size
  const total=send.sheet.items.length
  for(const b of all('[data-act="copySheet"],[data-act="exportNotes"]'))b.disabled=!n
  for(const b of all('[data-act="copyMark"]'))b.disabled=!send.selection.has(Number(b.dataset.id))
  for(const b of all('.sendCheck'))b.checked=send.selection.has(Number(b.dataset.id))
  const message=$('#shareCount')
  if(message)message.textContent=tr(n+' of '+total+' selected',n+' / '+total+' 条将分享')
  const toggle=$('[data-act="selectAll"]')
  if(toggle)toggle.textContent=n===total?tr('Clear selection','全不选'):tr('Select all','全选')
}
function sendAction(){
  if(!send.sheet)return ''
  const items=send.sheet.items
  const batch=send.mode!=='one'
  const n=send.selection.size
  const disabled=n?'':'disabled'
  const rows=items.map(({from,note,token},i)=>{
    const flag=token&&inspect(token).repeated
    const label=token?(flag?tr('Repeated sound','原录音有重复'):tr('Ready','已写好')):tr('Time only','仅保留时间')
    return `<div class="markrow">
      ${batch?`<input class="sendCheck" type="checkbox" data-id="${i}" ${send.selection.has(i)?'checked':''} aria-label="${esc(tr('Share ','分享 ')+showTime(from)+' '+note)}">`:''}
      ${btn('ownPlay',showTime(from),'chip','play',`data-id="${i}"`)}
      <div class="grow"><strong>${esc(note||tr('Sound bookmark','声音书签'))}</strong><small>${label}</small></div>
      ${token?btn('copyMark',note?tr('Copy message','复制留言和链接'):tr('Copy link','复制链接'),'outline small','copy',`data-id="${i}" ${send.selection.has(i)?'':'disabled'}`):''}
    </div>`
  }).join('')
  const active=items.some(x=>x.token)
  const any=items.some(x=>!x.token)
  return `<section class="results">
    <div class="resultHead"><h2>${batch?tr('Choose what to share','选给对方看的留言'):tr('For the other listener','给对方')}</h2>${items.length>5?btn('exportNotes',tr('Save selection','保存所选'),'outline small','download',disabled):''}</div>
    ${batch?`<div class="listActions"><span id="shareCount" role="status">${tr(n+' of '+items.length+' selected',n+' / '+items.length+' 条将分享')}</span>${btn('selectAll',n===items.length?tr('Clear selection','全不选'):tr('Select all','全选'),'outline small')}</div>`:''}
    ${rows}
    ${any?`<p class="hint">${tr('There’s too little distinct sound at one or more times. Mark a nearby word to make a link.','有些位置声音变化太少，只保留了原时间。试试旁边的另一个字。')}</p>`:''}
    <div class="actions">${btn('exportNotes',tr('Save notes (.json)','保存书签 (.json)'),'solid','download',disabled)}
    ${active?btn('copySheet',tr('Copy as text','复制书签文本'),'textbtn','copy',disabled):''}</div>
    <p class="hint">${tr('The link holds a time and a short sound pattern. Anyone with matching audio can locate it. Notes travel in plain text next to the link, or inside the file.','链接里有原时间和一小段声音特征。持有相似音频的人能认出这段话。留言会写在链接旁边，也会存进书签文件。')}</p>
  </section>`
}
function drawSend(){
  const one=send.mode==='one'
  const controls=`<section class="fields">
    <div class="pills">${btn('single',tr('One moment','单条'),'pill','','aria-pressed="'+one+'"')+btn('batch',tr('Several notes','批量'),'pill','','aria-pressed="'+!one+'"')}</div>
    ${one?`<div class="linegrid">
     <label>${tr('Time','时间')}<input id="from" value="${esc(send.from)}" inputmode="text" maxlength="16" spellcheck="false" autocomplete="off"></label>
     <label>${tr('Note (optional)','留言（选填）')}<input spellcheck="false" id="note" value="${esc(send.note)}" maxlength="500" autocomplete="off" placeholder="${tr('A little more room before the laugh?','笑之前多停一下？')}"></label></div>
    <div class="actions">${btn('stamp',tr('Use playhead','标记当前时间'),'outline','bookmark')+btn('make',tr('Make bookmark','生成书签'),'primary','right')}</div>`:
    `<label>${tr('One time and note per line','每行一个时间和一条留言')}<textarea id="draft" rows="4" autocomplete="off" spellcheck="false" placeholder="${tr('00:18 Open with this line?&#10;00:07.5 Keep the date?','00:18 这句放开头？&#10;00:07.5 日期要留吗？')}">${esc(send.draft)}</textarea></label>
    <div class="actions">${btn('importNotes',tr('Load .txt','导入 .txt'),'outline','file')+btn('addTime',tr('Add time','插入时间'),'textbtn','plus')+btn('make',tr('Make bookmarks','生成书签'),'primary','right')}</div>
    <p class="hint">${tr('Up to 80 notes. Times can also look like [02:35] or 1:02:03.500.','最多 80 条。时间也可以写成 [02:35] 或 1:02:03.500。')}</p>`}
  </section>`
  return `<div class="work">${editTitle()}${send.progress?busyBlock(send):playerRow(send)+(send.track?controls+sendAction():'')}</div>`
}

function labelFor(hit){
  if(hit.repeated&&hit.positions.length)return tr('Repeated in their copy. Check the context.','原版里出现过多次，请听上下文。')
  return ({
    found:tr('Same sound','声音相符'),
    listen:tr('Part of this passage changed. Listen first.','附近剪过，请试听。'),
    multiple:tr('Several places sound alike. Choose one.','有几处声音相同，请选一句。'),
    weak:tr('Only a time was sent.','原录音只留下了时间。'),
    missing:tr('No matching passage. The line may have been cut.','没有找到相同的声音，可能被剪掉了。')
  })[hit.status]
}
function hitBlock(hit,i){
  const changed=receive.choices.has(i),selected=receive.choices.get(i)
  const skipped=changed&&selected===null
  const result=changed?selected:hit.at
  const multiple=hit.positions.length>1
  const extra=selected!=null&&!hit.positions.includes(selected)
  const options=hit.positions.map((t,j)=>`<div class="pair ${result===t?'picked':''}">
    ${btn('hearAt',showTime(t),'chip','play',`data-id="${i}" data-j="${j}" aria-label="${tr('Listen at ','试听 ')}${showTime(t)}"`)}
    ${result===t?`<span class="choice">${icon('done')}${tr('Use','采用')}</span>`:btn('choose',tr('Use this','采用'),'select','','data-id="'+i+'" data-j="'+j+'"')}
  </div>`).join('')
  return `<article class="hit ${result==null?'hold':'ok'}" data-row="${i}">
    <div class="description"><span class="origin">${tr('From ','原来 ')}${showTime(hit.from)}</span>
     <h3>${esc(hit.note||tr('Sound bookmark','声音书签'))}</h3>
     <p>${skipped?tr('Left out of the export','本条不导出'):selected!=null?tr('You chose ','你选了 ')+showTime(selected):labelFor(hit)}</p></div>
    <div class="positions ${multiple?'many':''}">${options}
      ${extra?btn('hearChosen',showTime(selected),'chip','play','data-id="'+i+'"'):''}
      ${hit.more?`<small>${tr('Showing the first 12.','仅列前 12 处。')}</small>`:''}
      <div class="rowtools">
        ${changed?btn('undo',tr('Undo','撤销'),'quiet','','data-id="'+i+'"'):''}
        ${result!=null?btn('skip',tr('Leave out','不导出'),'quiet','','data-id="'+i+'"'):''}
        ${btn('editMoment',tr('Set time','改时间'),'quiet','','data-id="'+i+'"')}
      </div>
      <div class="timeEdit" hidden>
        <label>${tr('Time in your copy','你的录音时间')}<input class="manualTime" value="${showTime(result??receive.time)}" maxlength="16" spellcheck="false" autocomplete="off"></label>
        <div class="actions">
          ${btn('fromCursor',tr('Use playhead','填入当前时间'),'quiet','bookmark','data-id="'+i+'"')}
          ${btn('checkTime',tr('Play','试听'),'quiet','play','data-id="'+i+'"')}
          ${btn('saveMoment',tr('Use','采用'),'solid small','','data-id="'+i+'"')}
        </div>
      </div>
    </div></article>`
}
function selectedRows(){
  return receive.hits.map((hit,i)=>({...hit,at:receive.choices.has(i)?receive.choices.get(i):hit.at}))
}
function review(){
  if(!receive.hits)return ''
  const picked=selectedRows().filter(h=>h.at!=null)
  const n=picked.length,total=receive.hits.length
  const matched=tr(n+' of '+total+' ready',n+' / '+total+' 条可导出')
  return `<section class="results check">
    <div class="resultHead"><h2>${tr('In your copy','你的版本')}</h2>
    <span role="status">${matched}</span></div>
    ${total>5?`<div class="listActions">${btn('showHolds',receive.filter?tr('All notes','看全部'):tr('Needs review','只看待确认'),'outline small','','aria-pressed="'+receive.filter+'"')}${btn('exportTimes',tr('Save ready notes','保存已定位的留言'),'solid small','download',!n?'disabled':'')}</div>`:''}
    ${receive.hits.map((h,i)=>receive.filter&&(receive.choices.has(i)||h.at!=null)?'':hitBlock(h,i)).join('')}
    ${receive.filter&&selectedRows().every((h,i)=>receive.choices.has(i)||h.at!=null)?`<p class="hint">${tr('Done. Select All notes to review your choices.','已看完，可以切回「看全部」核对。')}</p>`:''}
    <div class="actions">
    ${btn('exportTimes',tr('Save ready notes (.txt)','保存已定位的留言 (.txt)'),'solid','download',!n?'disabled':'')}
    ${btn('exportLabels',tr('Audacity labels','Audacity 标签'),'outline','download',!n?'disabled':'')}
    ${btn('copyTimes',tr('Copy times','复制结果'),'textbtn','copy',!n?'disabled':'')}</div>
    <p class="hint">${tr('Only ready notes are included, in playback order. Choose Set time to make your own correction.','按你的录音时间排序，只导出已定位的留言。点「改时间」可以自己填。')}</p>
  </section>`
}
function drawReceive(){
  const s=receive
  const head=`<div class="heading">${title('Find it in your copy.','在你这版听听。')}${s.sheet||s.track?btn('reset',tr('Clear','清空'),'quiet','close'):''}</div>`
  if(s.progress)return `<div class="work">${head}${busyBlock(s)}</div>`
  const one=s.sheet?.items.length===1?s.sheet.items[0]:null
  const label=!s.sheet?'':one?tr('At ','对方标了 ')+showTime(one.from):tr(s.sheet.items.length+' notes',s.sheet.items.length+' 条留言')
  const card=s.sheet?`<div class="received">
    <div>${icon('bookmark')}<strong>${label}</strong>${one?.note?' <span>'+esc(one.note)+'</span>':''}</div>
    ${btn('another',tr('Open another','换书签'),'quiet','swap')}
  </div>`:`<div class="fields firstfield">
    <label>${tr('Paste a message or a bookmark link','粘贴对方发来的留言或链接')}<textarea id="incoming" rows="2" spellcheck="false" autocomplete="off" placeholder="https://tryu-ai.github.io/cuecarry/at/#…">${esc(s.input)}</textarea></label>
    <div class="actions">${btn('read',tr('Open bookmark','打开书签'),'primary','bookmark')}
    ${btn('importNotes',tr('Open .json','打开 .json 文件'),'outline','file')}
    ${btn('testSheet',tr('Use example notes','用示例留言'),'textbtn')}</div>
    <p class="hint">${tr('Next, open the recording on your device.','接下来打开你本机的录音。')}</p>
   </div>`
  return `<div class="work">${head}${card}${s.sheet||s.track?playerRow(s):''}${review()}</div>`
}
function render(){
  renderMast()
  view.innerHTML=mode==='demo'?drawDemo():mode==='send'?drawSend():drawReceive()
  if(mode==='demo'&&!demo.pair&&!demo.error)void loadDemo()
}
function navigate(next){
  sound.stop()
  mode=next
  notice()
  render()
  window.scrollTo({top:0,behavior:'instant'})
}

function seek(ms,overwrite=false){
  const s=here()
  if(!s.track)return
  const t=s.time=Math.min(s.track.duration-1,Math.max(0,ms))
  const field=$('#cursor')
  if(field){
    field.value=String(t)
    field.setAttribute('aria-valuetext',clock(t))
    $('#playtime').textContent=clock(t)
    $('.slider em').style.left=(100*t/s.track.duration)+'%'
  }
  if(overwrite&&s===send&&$('#from')){
    s.from=showTime(t)
    $('#from').value=s.from
    invalidate()
  }
}
function invalidate(){
  send.sheet=null
  if(mode==='send')$('.results')?.remove()
}
const sound=player(({key,ms},active,ended)=>{
  if(mode==='demo'){
    if(!demo.pair)return
    for(const deck of all('[data-deck]')){
      const k=deck.dataset.deck
      deck.classList.toggle('lit',active&&k===key)
      const bar=deck.querySelector('i')
      bar.style.width=(k===key&&active?Math.min(100,ms*100/demo.pair[k==='a'?0:1].duration):0)+'%'
      const play=deck.querySelector('button')
      if(play.dataset.playing!==String(active&&k===key)){
        play.dataset.playing=String(active&&k===key)
        play.innerHTML=icon(active&&k===key?'stop':'play')
      }
    }
    const tog=$('[data-act="compare"]')
    if(tog&&tog.dataset.playing!==String(active)){
      tog.dataset.playing=String(active)
      tog.innerHTML=icon(active?'stop':'play')+esc(active?tr('Stop','停一下'):demo.which===1?tr('Hear the missing line','听听被剪掉的这句'):tr('Hear both versions','听听两版'))
    }
  }else if($('[data-act="toggle"]')){
    seek(ms)
    const toggle=$('[data-act="toggle"]')
    if(toggle.dataset.playing!==String(active)){
      toggle.dataset.playing=String(active)
      toggle.innerHTML=icon(active?'pause':'play')
    }
    if(mode==='send'&&send.mode==='one'&&key==='scrub'&&!active&&$('#from')&&!send.sheet){
      send.from=showTime(ms>=send.track.duration?send.track.duration-1:ms)
      $('#from').value=send.from
    }
  }
})
const span=(track,at,key,lead=1600,after=3200)=>({
  track,start:Math.max(0,at-lead),end:Math.min(track.duration,at+after),key
})
async function playDemo(action){
  if(sound.active&&(action==='compare'||(action==='demoBefore'&&sound.active.key==='a')||(action==='demoAfter'&&sound.active.key==='b'))){
    sound.stop()
    return
  }
  const note=sampleWords()[demo.which],now=demo.hits[demo.which].positions[0]
  const lead=demo.which===2?1300:590
  const a=span(demo.pair[0],note.ms,'a',lead,2950)
  const b=now!=null?span(demo.pair[1],now,'b',lead,2950):null
  await sound.play(action==='demoBefore'?[a]:action==='demoAfter'?[b]:b?[a,b]:[a])
}
async function saveText(text){
  try{
    await navigator.clipboard.writeText(text)
    notice(tr('Copied.','已复制。'))
  }catch{notice(tr('Select and copy the text below.','请选中下方文字复制。'),false,text)}
}
function download(name,text,type){
  const url=URL.createObjectURL(new Blob([text],{type}))
  const a=document.createElement('a')
  a.download=name
  a.href=url
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function readIncoming(text){
  const clean=text.trim()
  const lines=clean.split(/\r\n?|\n/)
  if(lines.length===2&&lines[1].startsWith('https://tryu-ai.github.io/cuecarry/at/#')){
    const row=parseSheet(lines[1]).items[0]
    row.note=lines[0]
    return parseSheet(JSON.stringify({format:VERSION,items:[row]}))
  }
  return parseSheet(text)
}
function readyText(){return timedText(selectedRows())}
function focusPanel(selector){
  const target=$(selector)
  if(target&&target.getBoundingClientRect().top>window.innerHeight*.75)
    target.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
function forgetLink(){
  // Opening a second note or clearing a link must not resurrect it on reload.
  const f=fragment()
  if(!f||f==='zh'||f==='en')return
  try{history.replaceState(history.state,'',zh?'#zh':'#en')}catch{
    // An embedded offline copy may disallow history changes.
  }
}
function clear(s){
  sound.stop()
  s.job++
  s.loading?.abort()
  s.pending?.abort()
  s.track?.close()
  if(s===send)send=sendState()
  if(s===receive){receive=receiveState();forgetLink()}
  render()
}
async function processJob(s,kind,job){
  const id=++s.job
  sound.stop()
  s.progress=kind
  if(here()===s)render()
  try{
    await job(id)
    if(s.job!==id)return
    s.progress=''
    if(here()===s){render();focusPanel('.results')}
  }catch(e){
    if(s.job!==id)return
    s.progress=''
    if(here()===s){render();showFault(e)}
  }
}
async function matchSheet(s,track){
  if(!s.sheet)return null
  s.progress='receiveBusy'
  if(here()===s)render()
  return await track.call({op:'receive',sheet:s.sheet},n=>{
    if(s===here()&&$('#count'))$('#count').textContent=n+' / '+s.sheet.items.length
  })
}
async function useAudio(file){
  const s=here()
  const replacing=s===send&&s.track
  if(replacing&&(s.note||s.draft)&&!window.confirm(tr(
    'Open a different recording? This will clear the notes for the current one.',
    '换录音会清掉当前录音的留言。要换吗？'
  )))return
  const control=new AbortController()
  s.pending=control
  await processJob(s,'decodeBusy',async id=>{
    let opened
    try{
      opened=await openTrack(file,control.signal,progress=>{
        s.progress=progress
        if(here()===s&&s.job===id)render()
      })
      const hits=s===receive?await matchSheet(s,opened):null
      if(s.job!==id){opened.close();return}
      s.loading?.abort()
      s.loading=control
      s.track=opened
      s.time=0
      if(s===send){
        if(replacing){s.draft='';s.note='';s.selection.clear()}
        s.sheet=null
        s.from='00:00'
        if(!(file instanceof File)){
          s.from='00:18'
          s.time=18000
          if(!s.note)s.note=sampleWords()[0].note
          if(!s.draft)s.draft=sampleWords().map(row=>showTime(row.ms)+' '+row.note).join('\n')
        }
      }else{
        s.choices.clear();s.filter=false
        s.hits=hits
      }
    }catch(e){control.abort();throw e}
  })
  if(s.pending===control)s.pending=null
}
async function useSheet(sheet,fromLink=false){
  if(!fromLink)forgetLink()
  const s=receive
  sound.stop()
  s.sheet=sheet
  s.choices.clear();s.filter=false
  s.input=''
  s.hits=null
  if(s.track)await processJob(s,'receiveBusy',async()=>{s.hits=await matchSheet(s,s.track)})
  else render()
}
async function makeNotes(){
  const s=send
  const rows=s.mode==='one'?[{from:parseTime(s.from),note:s.note}]:parseNotes(s.draft)
  await processJob(s,'sendBusy',async()=>{
    s.sheet=await s.track.call({op:'send',rows})
    s.selection=new Set(s.mode==='one'?[0]:[])
    if(s.mode==='one')s.time=rows[0].from
  })
}
async function fileNotes(file){
  const state=here()
  if(!file||file.size>720000||!file.size)throw fault('textFile')
  let text
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
  catch{throw fault('textFile')}
  if(here()!==state)return
  if(state===receive)await useSheet(readIncoming(text))
  else{state.mode='batch';state.draft=text;invalidate();render()}
}

async function action(button){
  const key=button.dataset.act,i=Number(button.dataset.id),j=Number(button.dataset.j)
  const s=here()
  notice()
  if(['send','receive','demo'].includes(key)){navigate(key);return}
  if(key==='language'){
    sound.stop();zh=!zh;render()
    return
  }
  if(key==='dismiss')return
  if(key==='offline'){download('CueCarry-Bookmarks.html',emptyPage,'text/html;charset=utf-8');return}
  if(key==='reset'){clear(s);return}
  if(key==='retry'){demo.error=null;render();return}
  if(key==='step'||key==='gotoDemo'){
    sound.stop()
    demo.which=key==='step'?(demo.which+1)%3:i
    render()
    return
  }
  if(['compare','demoBefore','demoAfter'].includes(key)){await playDemo(key);return}
  if(key==='file'){$('#audio').click();return}
  if(key==='importNotes'){$('#notes').click();return}
  if(key==='exampleFile'){await useAudio($('#assets').dataset[s===send?'before':'after']);return}
  if(key==='toggle'){
    if(sound.active)sound.stop()
    else{
      const start=s.time>=s.track.duration-2?0:s.time
      await sound.play([{track:s.track,start,end:s.track.duration,key:'scrub'}])
    }
    return
  }
  if(key==='stamp'||key==='addTime'){
    sound.stop()
    invalidate()
    if(key==='stamp'){
      send.from=showTime(send.time)
      $('#from').value=send.from
      $('#note').focus()
    }else{
      const field=$('#draft')
      const prefix=send.draft.trimEnd()
      send.draft=(prefix?prefix+'\n':'')+showTime(send.time)+' '
      field.value=send.draft
      field.focus()
      field.setSelectionRange(field.value.length,field.value.length)
    }
    return
  }
  if(key==='single'||key==='batch'){
    sound.stop()
    send.mode=key==='single'?'one':'many'
    invalidate()
    render()
    return
  }
  if(key==='make'){await makeNotes();return}
  if(key==='selectAll'){
    s.selection=new Set(s.selection.size===s.sheet.items.length?[]:s.sheet.items.map((_,i)=>i))
    chooseNotes()
    return
  }
  if(key==='copyMark'){
    if(!send.selection.has(i))return
    const item=send.sheet.items[i]
    await saveText((item.note?item.note+'\n':'')+link(item.token,zh?'zh':'en'))
    return
  }
  if(key==='copySheet'){await saveText(JSON.stringify(selectedSheet(),null,2));return}
  if(key==='exportNotes'){
    download('sound-notes.json',JSON.stringify(selectedSheet(),null,2)+'\n','application/json')
    return
  }
  if(key==='ownPlay'||key==='hearAt'||key==='hearChosen'){
    const time=key==='ownPlay'?send.sheet.items[i].from:key==='hearAt'?s.hits[i].positions[j]:s.choices.get(i)
    await sound.play([span(s.track,time,'preview')])
    return
  }
  if(key==='another'){
    sound.stop()
    forgetLink()
    receive.input='';receive.sheet=null;receive.hits=null;receive.choices.clear()
    render()
    return
  }
  if(key==='read'){await useSheet(readIncoming(receive.input));return}
  if(key==='testSheet'){
    await processJob(s,'sendBusy',async id=>{
      const original=await openTrack($('#assets').dataset.before,new AbortController().signal)
      try{
        const rows=sampleWords().map(x=>({from:x.ms,note:x.note}))
        const sheet=await original.call({op:'send',rows})
        if(s.job!==id)return
        s.sheet=sheet
        s.choices.clear();s.filter=false
        s.hits=s.track?await matchSheet(s,s.track):null
      }finally{original.close()}
    })
    return
  }
  if(key==='showHolds'){
    sound.stop();s.filter=!s.filter;render();focusPanel('.check')
    return
  }
  if(key==='editMoment'||key==='fromCursor'||key==='checkTime'){
    const form=button.closest('.positions').querySelector('.timeEdit')
    const field=form.querySelector('input')
    if(key==='editMoment'){form.hidden=!form.hidden;if(!form.hidden)field.select()}
    if(key==='fromCursor'){sound.stop();field.value=showTime(s.time)}
    if(key==='checkTime'){
      const t=parseTime(field.value)
      if(t>=s.track.duration)throw fault('outside')
      await sound.play([span(s.track,t,'preview')])
    }
    return
  }
  if(key==='choose'||key==='skip'||key==='saveMoment'||key==='undo'){
    sound.stop()
    if(key==='undo')s.choices.delete(i)
    else if(key==='skip')s.choices.set(i,null)
    else if(key==='saveMoment'){
      const t=parseTime(button.closest('.timeEdit').querySelector('input').value)
      if(t>=s.track.duration)throw fault('outside')
      s.choices.set(i,t)
    }else s.choices.set(i,s.hits[i].positions[j])
    render()
    const dest=$('[data-row="'+i+'"]')
    dest?.setAttribute('tabindex','-1')
    dest?.focus({preventScroll:true})
    return
  }
  if(key==='exportLabels'){download('audacity-labels.txt',timedText(selectedRows(),true),'text/plain;charset=utf-8');return}
  if(key==='exportTimes'){download('timed-notes.txt',readyText(),'text/plain;charset=utf-8');return}
  if(key==='copyTimes')await saveText(readyText())
}
function listen(node,event,fn){
  node.addEventListener(event,e=>{
    try{Promise.resolve(fn(e)).catch(showFault)}catch(err){showFault(err)}
  })
}
listen(document,'click',evt=>{
  const b=evt.target.closest('[data-act]')
  if(b&&!b.disabled)return action(b)
})
listen(document,'input',evt=>{
  const node=evt.target
  if(node.classList.contains('sendCheck')){
    if(node.checked)send.selection.add(Number(node.dataset.id))
    else send.selection.delete(Number(node.dataset.id))
    chooseNotes()
  }else if(node.id==='cursor'){
    const newTime=Number(node.value)
    sound.stop()
    seek(newTime,true)
  }else if(['note','from','draft'].includes(node.id)){
    const value=node.value
    if(node.id==='from')sound.stop()
    send[node.id]=value
    node.value=value
    invalidate()
  }else if(node.id==='incoming')receive.input=node.value
})
listen(document,'keydown',evt=>{
  if(evt.key==='Escape'){sound.stop();notice()}
  if(evt.key==='Enter'&&mode==='send'&&['from','note'].includes(evt.target.id)&&!evt.isComposing){
    evt.preventDefault();return makeNotes()
  }
})
for(const name of ['audio','notes']){
  listen($('#'+name),'change',evt=>{
    const file=evt.target.files[0]
    evt.target.value=''
    if(!file)return
    notice()
    if(mode==='demo'||here().progress)return
    return name==='audio'?useAudio(file):fileNotes(file)
  })
}
listen(window,'dragover',evt=>{
  if(!evt.dataTransfer.types.includes('Files'))return
  evt.preventDefault()
  if(mode!=='demo'&&!here().progress)$('#drop')?.classList.add('overfile')
})
listen(window,'dragleave',()=>$('#drop')?.classList.remove('overfile'))
listen(window,'drop',async evt=>{
  evt.preventDefault()
  $('#drop')?.classList.remove('overfile')
  notice()
  const f=evt.dataTransfer.files[0]
  if(!f||here().progress)return
  const notes=/\.(txt|json|md)$/i.test(f.name)
  if(mode==='demo')navigate(notes&&/\.json$/i.test(f.name)?'receive':'send')
  if(notes)await fileNotes(f)
  else await useAudio(f)
})
function route(){
  const hash=fragment()
  const id=hash.replace(/^zh\//,'')
  if(!id||['en','zh'].includes(hash)){
    if(hash)zh=hash==='zh'
    navigate('demo')
    return
  }
  if(hash.startsWith('zh/'))zh=true
  navigate('receive')
  try{void useSheet(parseSheet(id),true).catch(showFault)}catch(e){showFault(e)}
}
listen(window,'hashchange',route)
listen(window,'pagehide',()=>sound.stop())
route()
