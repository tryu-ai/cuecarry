// Save the untouched shell before a user can select a file.
const offlineCopy='<!doctype html>\n'+document.documentElement.outerHTML
const popup=el('pick')
const fileBoxes=['before','after','sheets']
const imports={before:[],after:[],sheets:[]}
let activeRequest=null,appending=false
function localize(){
  document.documentElement.lang=lang
  document.title='CueCarry — '+t('title')
  for(const e of document.querySelectorAll('[data-t]'))e.textContent=t(e.dataset.t)
  el('language').value=lang
  el('bookmarkLink').href='https://tryu-ai.github.io/cuecarry/at/#'+lang
  el('pasted').placeholder=t('example')
  el('pasted').setAttribute('aria-label',t('paste'))
  el('searchBox').placeholder=t('find')
  el('searchBox').setAttribute('aria-label',t('find'))
  for(const b of document.querySelectorAll('.close'))named(b,t('close'))
  for(const key of ['offline','how'])named(el(key),t(key))
  pictureLabel()
  if(data)redraw()
}
function guidance(about) {
  stopAudio()
  el('infoTitle').textContent=t(about?'credits':'how')
  const area=el('guide');area.replaceChildren()
  const cn=lang==='zh'
  function part(head,para){
    area.append(make('h3',head),make('p',para))
  }
  if(about){
    part('CueCarry',cn?'跟片，给剪辑师、译者和播客搭档。对照声音，把已确认的工作带到下一版。示例《十一个夏天》使用原创脚本，旁白由 OpenAI Sound 生成。':'Made for editors, translators and podcast teams. Eleven summers is an original script narrated using OpenAI Sound.')
    part(cn?'哪些东西会留下':'Local session',cn?'网页不发起素材上传。关闭页面后，本次文件和调整不会留在这里。离线版只含工具和内置示例。导出包包含批注、字幕和时间信息，请按原素材的要求保管。':'The page does not send your media anywhere. Your local session ends when you close the page. The offline copy includes only the tool and the built-in demo. The ZIP includes your notes, subtitles and timestamps. Share it with care.')
    part(cn?'源码与许可':'Code & licenses',cn?'应用代码按 Apache 2.0 开源。解码时用到 Mediabunny 1.66.8 原版模块，采用 MPL 2.0。':'The application code uses Apache 2.0. Container decoding uses an unmodified copy of Mediabunny 1.66.8 under MPL 2.0.')
    area.append(make('p','Mediabunny · Copyright (c) 2026-present, Vanilagy and contributors'))
    for(const [label,href] of [['Apache License 2.0','https://www.apache.org/licenses/LICENSE-2.0'],['CueCarry · tryu-ai','https://github.com/tryu-ai/cuecarry'],['Mediabunny · full source','https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz'],['Mozilla Public License 2.0','https://mozilla.org/MPL/2.0/']]){
      const a=make('a',label);a.href=href;a.target='_blank';a.rel='noreferrer'
      const p=make('p');p.append(a);area.append(p)
    }
  }else{
    part(cn?'请别人听一句':'Ask someone to listen',cn?'在右侧点「请人听这句旧版原声」，写下问题。可以从字幕里再选几句，生成短片。对方只需按编号回复。在「回复归位」里核对后，点「带回跟片」就能对照新版。换设备或关掉页面前留好试听片原件。':'Pick a row, choose “Ask about this original line” and add a question. You can add more clips from the same file. Make the video and keep your own original copy. When a reply arrives, choose “Place replies”, check the times and bring the notes back here.')
    part(cn?'听一下第六句':'Try line six',cn?'按「听两版」。原来在 17.55 秒的这句话，现在成了开场白。换成西语字幕，仍然停在这一句。':'Choose “Hear both cuts”. The line at 17.55 seconds now opens the story. Switch to the Spanish track to see where the translation landed.')
    part(cn?'三份字幕，一次决定':'Check translations together',cn?'在「待确认」里找到上周五那句。勾选另外两份字幕，看看译文，再决定放在哪里或一起跳过。只同步原本起止时间相同、还在等你确认的行。':'In Review, find the line about Friday. Tick the box to see the other translations. You can skip them together or give them the same timing. Each track keeps its own words.')
    part(cn?'放进自己的文件':'Bring two exports',cn?'选对照的旧版和新版，最好是同一段访谈的不同剪辑。多音轨文件建议先单独导出原声。两版需保留相同速度和部分相同原声。WAV、MP3 最稳。视频和其他格式依浏览器解码能力而定。常规读取每版最长 75 分钟，支持分段读取时最长 2 小时。长片建议用电脑。':'Choose the original and the recut with part of the same recorded sound at the same speed. Export the intended audio separately for multi-track files. Try WAV or MP3 first. Video support depends on the browser. Allow up to 75 minutes per cut or 2 hours with streaming. Use a computer for longer cuts.')
    part(cn?'找出这句话的上下文':'Find the original context',cn?'把完整访谈当作旧版，短片当作新版。只放这两份文件就能查时间。选“新版”，填入短片时间，再听旧版的上下文。仅在这两个文件之间检索。':'Use a full interview as Before and an excerpt as After. Select just these two files. Choose After and enter the moment in the excerpt, then hear the context in Before. Search is limited to these files.')
    part(cn?'可以同时放几种语言':'Bring every language',cn?'输入 UTF-8 编码的 SRT、VTT、时间加文字的 TXT、Audacity 标签或 CSV。TXT 每行一条。CSV 用 Start,End,Comment，结束列可省。时间为秒数或时分秒。带帧号的批注要选帧率。只输出时间和批注内容，作者等列不保留。':'Load UTF-8 SRT, WebVTT, Audacity labels, plain TXT notes or CSV. TXT takes one timestamp and note per line. In CSV use Start,End,Comment in seconds or clock time. End is optional. For frame numbers, set fps. Extra columns such as author are left out.')
    area.append(make('code',t('example')))
    part(cn?'先听有疑问的地方':'Start with Review',cn?'只有找到完整且去向唯一的行才会自动放进草稿。选中行可改时间、跳过或还原。点新版波形，到要放的位置停下，再点「取新版播放位置」。橙色带标出所选部分，空段表示需要复听，不保证有新台词。':'Cues stay out of the draft if the whole range cannot be placed once. Listen to alternatives, adjust a position or skip a line. Click a waveform, pause at the right spot, then choose Use B playhead. Unmatched audio might be a new line or just quiet.')
    part(cn?'声音相同，内容可能不同':'The ear has limits',cn?'时间轴按音轨计算，到最后一个声音采样为止。尾部只有画面的部分请在剪辑软件里检查。重配音、背景音乐或两人同时说话，都可能让程序跟住背景声。尽量使用单独的人声轨。':'The map ends at the last audio sample. Check any picture-only tail in your editor. With a music bed or simultaneous speakers, a match might follow the background. When possible, use isolated dialogue.')
    part(cn?'把修改意见摆在画面上':'Put feedback on screen',cn?'选中批注文件，点「批注上屏」。把 review-only.srt 当作单独字幕轨放在新片零秒处。方括号标明原条目，新增行标 +。同一时刻的意见会叠放，每组显示到下一条，最长三秒。密集批注请查复核表。交片前关掉这条轨道。':'Open a notes track and choose Notes on video. Place review-only.srt on a separate caption track at the beginning of the recut. Numbers refer to source rows, + marks additions. Simultaneous notes appear together for up to three seconds or until the next note. Use the review sheet for dense notes. Turn this track off before delivery.')
    part(cn?'交付前':'Before delivery',cn?'重配音、变速、降噪、音乐盖过说话、过短的切片都可能误判。即使声音完全一致，也可能换了镜头。草稿只含已定位的行。「全部导出」另外打包复核 CSV、可复用的 edit-map.json 和新版空段。不含音视频。':'Dubbing, speed changes, heavy mixing, noise reduction and short inserts can fool the matcher. The shot may have changed even when the sound is identical. The draft contains placed cues only. Export all adds review sheets, an edit map and possible additions, without media.')
    part(cn?'打不开视频或文件太大？':'Large or unsupported video?',cn?'可以先用剪辑软件分别导出两份音频，从片头零秒开始。也可以在装有 FFmpeg 的电脑上分别运行下方命令，替换文件名。':'Export each timeline as audio from the same zero point. With FFmpeg installed you can also run this once per video, changing both filenames.')
    area.append(make('code','ffmpeg -n -copyts -start_at_zero -i before.mp4 -map 0:a:0 -vn -ac 1 -ar 16000 -af aresample=async=1:first_pts=0 before.wav'))
  }
  el('info').showModal()
}
function setImports(id,files){
  imports[id]=Array.from(files)
  const label=el(id).parentElement, list=imports[id]
  label.classList.toggle('got',!!list.length)
  label.querySelector('small').textContent=list.length?(list.length>2?list[0].name+' + '+(list.length-1):list.map(f=>f.name).join(', ')):
    t(id==='sheets'?'types':'choose')
}
for(const id of fileBoxes){
  const input=el(id),box=input.parentElement
  input.onchange=()=>setImports(id,input.files)
  box.ondragover=e=>{e.preventDefault();box.classList.add('over')}
  box.ondragleave=()=>box.classList.remove('over')
  box.ondrop=e=>{
    e.preventDefault();e.stopPropagation()
    box.classList.remove('over')
    if(!activeRequest) setImports(id,Array.from(e.dataTransfer.files).slice(0,input.multiple?33:1))
  }
}
for(const rate of FPS)el('fpsChoice').append(new Option(rate,rate))
function openFiles(add=false) {
  if(activeRequest)return
  stopAudio();appending=add
  for(const id of fileBoxes){el(id).value='';setImports(id,[])}
  for(const id of ['pasted','origin','fpsChoice']) el(id).value=''
  for(const id of ['paste','more']) el(id).open=false
  el('pair').hidden=el('hint').hidden=add
  el('thirdName').textContent=t(add?'third':'addOptional')
  el('dialogTitle').textContent=t(add?'append':'load')
  el('start').textContent=t(add?'add':'start')
  el('replace').textContent=add?'':data&&!data.demo?t('replace'):t('private')
  el('demo').hidden=add
  el('loadError').hidden=true
  popup.showModal()
}

async function getNotes(files,options) {
  if(!files.length&&appending)throw appError('needTrack')
  if(files.length+(appending&&data?data.tracks.length:0)>32)throw appError('tooMany')
  const tracks=[]
  for(const f of files){
    try {
      if(f.size>6000000) throw appError('text')
      let text
      try {text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())}
      catch{throw appError('text')}
      tracks.push(parseTrack(f.name,text,options))
    } catch(e) {e.file=f.name;throw e}
  }
  return tracks
}
function samplePair(){
  const sample=JSON.parse(el('sample').textContent)
  const pair=sample.pair.map(([file,buffer])=>new File([bytes64(buffer)],file,{type:'audio/mpeg'}))
  const primary=lang==='zh'?'zh':'en'
  sample.texts.sort((a,b)=>Number(b[0].endsWith(primary+'.srt'))-Number(a[0].endsWith(primary+'.srt')))
  const tracks=sample.texts.map(([name,text])=>parseTrack(name,text))
  return {pair,tracks}
}
function reportError(e){
  const note=popup.open?el('loadError'):el('fail')
  note.textContent=(e.file?e.file+' · ':'')+message(e)
  note.hidden=false
  if(e.tag==='fps'||e.tag==='drop')el('more').open=true
  if(popup.open)note.scrollIntoView({block:'nearest'})
}
function lock(state){
  el('load').disabled=el('start').disabled=el('demo').disabled=el('plus').disabled=state
  el('deskListen').disabled=state||!data
  el('mix').hidden=el('cancel').hidden=!state
  for (const n of popup.querySelectorAll('input,select,textarea')) n.disabled=state
}
function progress(which,n){
  el('mix').querySelector('progress').value=(which+n)/3*100
  el('mix').querySelector('p').textContent=which===2?t('building'):t('opening',t(which?'after':'before'))
}
async function launch(demo=false){
  if(activeRequest)return
  const add=!demo&&appending&&data
  if(!add&&(dirty||listeningWork())&&!confirm(t('again')))return
  const ctrl=new AbortController()
  activeRequest=ctrl
  el('loadError').hidden=el('fail').hidden=true
  lock(true);progress(0,0)
  try {
    let tracks,pair
    if(demo) ({pair,tracks}=samplePair())
    else{
      pair=[imports.before[0],imports.after[0]]
      if(!add&&pair.some(f=>!f))throw appError('needFiles')
      const files=imports.sheets.slice()
      if(el('pasted').value.trim())files.push(new File([el('pasted').value],'notes.txt',{type:'text/plain'}))
      tracks=await getNotes(files,{fps:+el('fpsChoice').value||undefined,origin:el('origin').value.trim()||'0'})
    }
    ctrl.signal.throwIfAborted()
    if(add){
      initTracks(tracks,data.map)
      const next=data.tracks.length
      data.tracks.push(...tracks)
      activateTrack(next)
    } else {
      const ready=await compareFiles(...pair,progress,ctrl.signal)
      initTracks(tracks,ready.map)
      const gaps=uncovered(ready.map,'next').map((p,i)=>({...p,index:i,status:'uncovered'}))
      stopAudio()
      clearListening()
      if(data) for(const a of data.audio)URL.revokeObjectURL(a.url)
      query=null;seeking=false
      data={demo,tracks,audio:ready.tracks,map:ready.map,gaps,
        lookupBefore:translator(ready.map),lookupAfter:translator(reverseMap(ready.map))}
      dirty=false;trackNo=0;filter='all';idx=demo?5:0;page=0
      el('searchBox').value=''
      el('work').hidden=false
      setMedia()
      if(!tracks.length) {
        const candidate=ready.map.segments.slice().sort((a,b)=>b.length-a.length)[0]
        openFinder(0,candidate?candidate.old+Math.floor(candidate.length/2):0)
      } else if(demo&&location.hash.endsWith('-quote'))openFinder(1,840)
      else {syncSelection();redraw()}
      if(!ready.map.segments.length){
        el('fail').textContent=t('noMatch');el('fail').hidden=false
      }
    }
    if(popup.open)popup.close()
    for(const id of fileBoxes){el(id).value='';setImports(id,[])}
    el('pasted').value=''
  } catch(e) {
    if(!ctrl.signal.aborted) reportError(e)
  } finally {
    activeRequest=null
    lock(false)
    el('splash').hidden=true
    el('stage').setAttribute('aria-busy','false')
  }
}
for(const b of document.querySelectorAll('.close')) b.onclick=()=>b.closest('dialog').close()
popup.addEventListener('close',()=>activeRequest?.abort())
el('cancel').onclick=()=>activeRequest?.abort()
el('load').onclick=()=>openFiles(false)
el('plus').onclick=()=>openFiles(true)
el('demo').onclick=()=>launch(true)
el('start').onclick=()=>launch(false)
el('how').onclick=()=>guidance(false)
el('about').onclick=()=>guidance(true)
el('language').onchange=e=>{lang=e.target.value;localize()}
el('offline').onclick=()=>download('CueCarry.html',offlineCopy,'text/html;charset=utf-8')
el('stage').addEventListener('click',()=>{if(!data&&!activeRequest) openFiles()})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')stopAudio()
  if(!data || popup.open || el('listening').open || el('info').open || e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,button,select,summary'))return
  if(e.key===' '){e.preventDefault();if(activeSide<0)playRegion(1);else stopAudio()}
  if(!seeking&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();moveBy(e.key==='ArrowUp'?-1:1)}
})
window.addEventListener('dragover',e=>{if(e.dataTransfer?.types.includes('Files')) e.preventDefault()})
window.addEventListener('drop',e=>{
  if(!e.dataTransfer?.files.length)return
  e.preventDefault()
  if(activeRequest||el('listening').open||el('info').open)return
  const files=[...e.dataTransfer.files]
  const notes=files.filter(f=>/\.(srt|vtt|csv|txt|tsv)$/i.test(f.name))
  const mediaFiles=files.filter(f=>!notes.includes(f))
  if(!popup.open)openFiles(false)
  if(!appending)mediaFiles.slice(0,2).forEach((f,i)=>setImports(fileBoxes[i],[f]))
  if(notes.length)setImports('sheets',notes)
})
localize()
launch(true)
