const pageRows=90
let data=null, trackNo=0, idx=0, filter='all', page=0, dirty=false
let toastTimer=0
const el=id=>document.getElementById(id)
const make=(tag,text='',css='')=>{
  const n=document.createElement(tag)
  if(css) n.className=css
  if(text!=='') n.textContent=text
  return n
}
function icon(id) {
  const ns='http://www.w3.org/2000/svg', element=document.createElementNS(ns,'svg')
  element.setAttribute('aria-hidden','true')
  const u=document.createElementNS(ns,'use')
  u.setAttribute('href','#'+id);element.append(u)
  return element
}
const btn=(label, css, fn, svg)=>{
  const b=make('button',label,css)
  b.type='button'
  if(svg)b.prepend(icon(svg))
  b.onclick=fn
  return b
}
function named(b,label){ b.title=label;b.setAttribute('aria-label',label);return b }
function toast(s){
  clearTimeout(toastTimer)
  el('notice').hidden=false;el('notice').textContent=s
  toastTimer=setTimeout(()=>{el('notice').hidden=true},4800)
}
function download(name,content,type='text/plain;charset=utf-8'){
  const link=make('a')
  link.download=name
  link.href=URL.createObjectURL(content instanceof Blob ? content : new Blob([content],{type}))
  document.body.append(link);link.click();link.remove()
  setTimeout(()=>URL.revokeObjectURL(link.href),45000)
}
function current(){return data?.tracks[trackNo]}
function selected(){return seeking?lookupRow():(filter==='gaps'?data?.gaps:current()?.rows)?.[idx]}
function waiting(r){return !INCLUDED.has(r.status)&&r.status!=='skipped'}
function shift(r) {
  if(!r||!['moved','set'].includes(r.status))return ''
  const delta=r.start-r.cue.start
  return delta===0?'':t('by',String(Math.round(Math.abs(delta))/1000),t(delta<0?'earlier':'later'))
}
function filtered() {
  if(filter==='gaps')return data.gaps
  const query=el('searchBox').value.trim().toLocaleLowerCase()
  let rows=current().rows
  if(filter==='review') rows=rows.filter(waiting)
  return query?rows.filter(r=>r.cue.text.toLocaleLowerCase().includes(query)||clock(r.cue.start).includes(query)):rows
}
function draw() {
  if(data) drawMap(el('ribbons'),data.map,data.audio,selected())
}
function syncSelection(){
  if(!data)return
  selectedTime(selected())
  draw();describe()
  if(!seeking)pageForSelection()
}
function pageForSelection(){
  const list=filtered(),pos=list.findIndex(r=>r.index===idx)
  page=Math.floor(Math.max(0,pos)/pageRows)
}
function gotoRow(n, reveal=false){
  if(!data)return
  stopAudio()
  idx=n;syncSelection()
  paintQueue();inspectRow()
  const list=el('lines'), chosen=list.querySelector('[aria-current=true]')
  if(chosen){
    const viewport=list.getBoundingClientRect(),row=chosen.getBoundingClientRect()
    if(row.top<viewport.top) list.scrollTop+=row.top-viewport.top
    else if(row.bottom>viewport.bottom) list.scrollTop+=row.bottom-viewport.bottom
  }
  if (reveal && matchMedia('(max-width:820px)').matches)
    el('inspector').scrollIntoView({block:'nearest'})
}
function applyFilter(f){
  if(!data)return
  filter=f
  page=0
  el('searchBox').value=''
  const row=filtered()[0]
  gotoRow(row?.index??-1)
}
function moveBy(direction){
  const view=filtered()
  const pos=view.findIndex(r=>r.index===idx)
  if(view.length)gotoRow(view[(pos+direction+view.length)%view.length].index)
}
function paintQueue(){
  const tr=current(),stats=counts(tr.rows), list=filtered()
  const upper=el('filters')
  upper.replaceChildren()
  for(const [f,num] of [['all',stats.total],['review',stats.review],['gaps',data.gaps.length]]){
    const b=btn(t(f),'',()=>applyFilter(f))
    b.setAttribute('aria-pressed',String(filter===f))
    b.dataset.filter=f
    const n=make('span',num)
    if(!num) n.dataset.zero='1'
    b.append(n);upper.append(b)
  }
  const gaps=filter==='gaps'
  el('searchBox').parentElement.hidden=gaps
  const labels=el('colnames').children
  labels[1].textContent=t(gaps?'startLabel':'before')
  labels[3].textContent=t(gaps?'endLabel':'after')
  labels[4].textContent=t(gaps?'after':'cue')
  const box=el('lines'),scroll=box.scrollTop
  const rows=document.createDocumentFragment()
  if(!list.length)rows.append(make('p',t(gaps?'none':'noResults'),'empty'))
  const start=page*pageRows,end=Math.min(start+pageRows,list.length)
  for(const r of list.slice(start,end)){
    const b=btn('','gridrow',()=>gotoRow(r.index,true))
    b.setAttribute('aria-current',String(r.index===idx))
    b.dataset.idx=r.index
    const from=make('time',r.status==='added'?'—':shortTime(gaps?r.start:r.cue.start))
    const to=r.start===null?make('span',t(r.status==='skipped'?'skipped':'review'),r.status==='skipped'?'flag skip':'flag'):make('time',shortTime(gaps?r.end:r.start))
    const label=make('span',gaps?t('newWarning'):r.cue.text,'cue-text')
    b.title=label.textContent.slice(0,500)
    b.append(make('span',r.index+1,'index'),from,icon('arrow'),to,label)
    rows.append(b)
  }
  box.replaceChildren(rows)
  const pages=Math.ceil(list.length/pageRows)
  if(box.dataset.page!==String(page))box.scrollTop=0
  else box.scrollTop=scroll
  box.dataset.page=page
  const pager=el('pager')
  pager.hidden=pages<=1
  if(pages>1){
    const buttons=make('div','','pager-control')
    for(const dir of [-1,1]){
      const b=named(btn('',dir<0?'back':'',()=>{
        page+=dir
        gotoRow(list[page*pageRows].index)
      },'go'),t(dir<0?'last':'next'))
      b.disabled=(dir<0?page===0:page>=pages-1)
      buttons.append(b)
    }
    pager.replaceChildren(make('span',t('jump',start+1,end,list.length)),buttons)
  }
}
function tracksBar(){
  current().overlaps=collisions(current().rows)
  const choices=el('tracks')
  choices.replaceChildren(...data.tracks.map((track,k)=>{
    const o=make('option',track.name);o.value=k;return o
  }))
  choices.value=trackNo
  choices.title=current().name
  choices.setAttribute('aria-label',t('current'))
  el('draft').querySelector('span').textContent=t('saveTrack',extension(current()).toUpperCase())
  const stats=counts(current().rows)
  el('overlay').hidden=!isNotes(current())
  el('overlay').title=t('overlayHelp')
  el('overlay').disabled=el('draft').disabled=!stats.ready
  el('draft').title=t('notSaved')
  el('deliver').title=t('zipMsg')
  const full=make('span', t('total',stats.ready,stats.review,stats.skipped))
  const report=btn(t('report'),'',()=>download(stem(current(),trackNo)+'.review.csv',reviewCSV(current().rows,current().cues),'text/csv;charset=utf-8'))
  const tools=make('div','','sheet-tools')
  tools.append(report)
  if(!data.demo) tools.append(btn(t('clear'),'',()=>{location.reload()}))
  el('manifest').replaceChildren(full,tools)
}
function redraw(){
  if(!data)return
  el('badge').textContent=t(data.demo?'sample':'unit')
  const title=data.demo?t('movie'):data.audio.map(a=>a.file.name).join(' → ')
  el('project').textContent=title;el('project').title=title
  el('ribbons').setAttribute('aria-label',t('map'))
  if(current())tracksBar()
  finderBar();playbackText()
  if(!seeking){paintQueue();inspectRow()}
  describe();draw();playerState()
}
function activateTrack(n) {
  stopAudio()
  const row = !seeking && filter!=='gaps' ? selected() : null
  const sibling = row && row.status!=='added' && siblingIndex(current(), row.cue)===row.index
    ? siblingIndex(data.tracks[n], row.cue) : -1
  seeking=false;trackNo=n;filter='all';idx=Math.max(0,sibling);page=0
  el('searchBox').value=''
  syncSelection();redraw()
  if (sibling >= 0) {
    const list=el('lines'), selectedLine=list.querySelector('[aria-current=true]')
    if (selectedLine) list.scrollTop=selectedLine.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop-list.clientHeight/2
  }
}

// A later edit detaches that row. Resetting its former group must not
// overwrite the newer decision.
const groupedEdits = new WeakMap()
function liveGroup(row) {
  return (groupedEdits.get(row)||[]).filter(x => x.track.rows[x.before.index]===x.after)
}
function together(row,updated) {
  if (!el('syncTiming')?.checked || !['skipped','set'].includes(updated?.status)) return 1
  const peers = openSiblings(data.tracks, current(), row)
  if (!peers.length) return 1
  const group = [{track:current(),before:row,after:updated}]
  for (const {track,before} of peers) {
    const after={...before,start:updated.start,end:updated.end,status:updated.status}
    track.rows[before.index]=after
    group.push({track,before,after})
  }
  for (const {after} of group) groupedEdits.set(after, group)
  return group.length
}
function sharedControl(r){
  const peers=openSiblings(data.tracks,current(),r)
  if(!peers.length) return null
  const box=make('div','','groupEdit')
  const label=make('label'), check=make('input')
  const list=make('ul')
  check.type='checkbox';check.id='syncTiming'
  list.id='syncPreview';list.hidden=true
  check.setAttribute('aria-controls',list.id)
  check.onchange=()=>{list.hidden=!check.checked}
  label.append(check,make('span',t(peers.length===1?'linkOne':'linkMany',peers.length)))
  for(const {track,before} of peers) {
    const item=make('li')
    item.append(make('b',track.name),make('span',before.cue.text))
    list.append(item)
  }
  box.append(label,list)
  return box
}
function changeRow(r,updated) {
  const howMany=together(r,updated)
  const rows=current().rows
  const prev=filtered().findIndex(x=>x.index===r.index)
  if(updated) rows[r.index]=updated
  else rows.splice(r.index,1)
  rows.forEach((x,i)=>x.index=i)
  dirty=true
  const list=filtered()
  if(!list.length) {
    filter='all'
    el('searchBox').value=''
    idx=Math.max(0,Math.min(rows.length-1,r.index))
  } else idx=list[Math.min(list.length-1,Math.max(0,prev))].index
  stopAudio();syncSelection();redraw()
  toast(howMany>1?t('linked',howMany):t('saved'))
}
function timeField(label,value) {
  const l=make('label')
  const input=make('input')
  input.type='text';input.autocomplete='off';input.spellcheck=false
  input.value=value==null?'':clock(value)
  input.placeholder='00:00:00.000'
  l.append(make('span',label),input)
  return l
}
function editor(r) {
  const tr=current(), gap=r.status==='uncovered', custom=r.status==='added'
  const details=make('details')
  const summary=make('summary',t(gap?'newLine':'edit'))
  const form=make('div','','form-line')
  const start=timeField(t('startLabel'),r.start),end=timeField(t('endLabel'),r.end)
  const point=tr.kind==='txt'
  form.append(start,end)
  end.hidden=point
  const a=start.lastElementChild,b=end.lastElementChild
  const txt=make('textarea')
  txt.value=gap?'':r.cue.text
  txt.setAttribute('aria-label',t('cue'))
  txt.placeholder=t('cue')
  const error=make('p','','error');error.hidden=true
  const line=make('div','','edit-actions')
  const use=btn(t('useHead'),'line',()=>{
    const begin=positions[1],duration=gap?Math.max(1000,r.end-r.start):r.cue.end-r.cue.start
    a.value=clock(begin);b.value=clock(Math.min(data.map.next,begin+duration))
  })
  const ok=btn(t('save'),'primary',()=>{
    try {
      const x=timecode(a.value),y=point?x:timecode(b.value)
      const word=txt.value.trim()
      if(!word || word.length>100000 || /\0/.test(word) || (['srt','vtt'].includes(tr.kind)&&/\n\s*\n|-->/.test(word))||
        (tr.kind==='vtt'&&/<(\d+:)?\d+:\d+[.,]\d+>/.test(word)) || (/[\t\n]/.test(word)&&['labels','txt'].includes(tr.kind))||
        x>y||x>=data.map.next||y>data.map.next||((tr.kind==='srt'||tr.kind==='vtt')&&x===y))throw Error()
      if(gap) {
        const i=tr.rows.length
        tr.rows.push({index:i,cue:{start:x,end:y,text:word},start:x,end:y,status:'added',options:[]})
        filter='all';idx=i;pageForSelection();dirty=true;stopAudio();syncSelection();redraw()
        el('lines').scrollTop=el('lines').scrollHeight
        toast(t('saved'))
      } else {
        changeRow(r,{...r,cue:{...r.cue,text:word},start:x,end:y,status:custom?'added':'set'})
      }
    }catch{error.textContent=t('invalid');error.hidden=false}
  })
  line.append(use,ok)
  details.append(summary,txt,form,line,error)
  return details
}
function inspectRow(){
  const aside=el('inspector'),r=selected()
  aside.replaceChildren()
  if(!r){aside.append(make('p',t(filter==='gaps'?'none':'noResults'),'note'));return}
  const gap=r.status==='uncovered',skip=r.status==='skipped',custom=r.index>=current().cues.length&&!gap
  const alert=waiting(r)||gap
  const top=make('div','','micro')
  const badge=make('span',t(r.status)+(shift(r)?' · '+shift(r):''),alert?'status warn':skip?'status pass':'status')
  if(!alert&&!skip) badge.prepend(icon('check'))
  const nav=make('div','','line-nav')
  for(const direction of [-1,1]){
    const b=named(btn('',direction<0?'back':'',()=>moveBy(direction),'go'),t(direction<0?'last':'next'))
    b.disabled=filtered().length<2
    nav.append(b)
  }
  top.append(badge,nav)
  const word=make('p',gap?t('newWarning'):r.cue.text,'word')
  const stamp=make('div','','stamp')
  if(!custom&&!gap)stamp.append(make('b',shortTime(r.cue.start)),icon('arrow'))
  if(gap)stamp.append(make('b',shortTime(r.start)),icon('arrow'))
  if(r.start!==null)stamp.append(make('b',shortTime(gap?r.end:r.start)))
  else stamp.append(make('span',t('hold')))
  const listen=make('div','','compare')
  if(!gap&&!custom)listen.append(btn(t('played',t('before')),'line',()=>playRegion(0,r.cue.start,r.cue.end),'play'))
  if(r.start!==null)listen.append(btn(t('played',t('after')),'line',()=>playRegion(1,r.start,r.end),'play'))
  aside.append(top,word,stamp,listen)
  const reason=r.status==='edge' && r.options.length?'shortEdge':{unmatched:'reasonUnmatched',multiple:'reasonMultiple',outside:'reasonOutside',conflict:'reasonConflict',edge:'reasonEdge',skipped:'reasonSkipped',uncovered:'reasonGap'}[r.status]
  if(reason)aside.append(make('p',t(reason),'note'))
  if (alert && !gap) {
    const control = sharedControl(r)
    if (control) aside.append(control)
  }
  if(['multiple','conflict','edge'].includes(r.status) && r.options.length){
    const list=make('div','','options')
    for(const o of r.options){
      const row=make('div','','line-nav')
      row.append(btn(shortTime(o.start),'line',()=>playRegion(1,o.start,o.end),'play'),
        named(btn('','line',()=>changeRow(r,{...r,...o,status:'set'}),'check'),t('alt')))
      list.append(row)
    }
    aside.append(list)
  }
  if(!gap&&current().overlaps.has(r.index))aside.append(make('p',t('overlaps'),'note warning'))
  if(!skip) aside.append(editor(r))
  if(!gap){
    const controls=make('div','','edit-actions')
    if(!skip&&!custom)controls.append(btn(t('remove'),'line',()=>changeRow(r,{...r,start:null,end:null,status:'skipped'})))
    const group=liveGroup(r)
    if(skip||r.status==='set'||custom)controls.append(btn(group.length>1?t('resetAll',group.length):t(custom?'delete':'undo'),'line',()=>{
      if (group.length>1) {
        for (const {track,before} of group) track.rows[before.index]=before
        changeRow(r,current().rows[r.index]);toast(t('linked',group.length));return
      }
      const cue=current().cues[r.index]
      if(cue)changeRow(r,{index:r.index,cue,...translator(data.map,current().kind)(cue)})
      else changeRow(r,null)
    }))
    if(!waiting(r)&&current().rows.some(waiting))controls.append(btn(t('reviewNext'),'quiet',()=>applyFilter('review')))
    aside.append(controls)
    if(!custom){
      const ask=btn(t('addForReview'),'quiet requestListen',()=>openListening(r.index))
      ask.id='requestListen'
      aside.append(ask)
    }
  }
}

function initTracks(tracks,map) {
  for(const tr of tracks){
    tr.rows=allRows(map,tr.cues,tr.kind)
  }
}
el('tracks').onchange=e=>activateTrack(+e.target.value)
el('searchBox').oninput=()=>gotoRow(filtered()[0]?.index??-1)
el('overlay').onclick=()=>{
  download(stem(current(),trackNo)+'.review-only.srt',noteOverlay(current().rows,data.map.next))
  toast(t('overlayHelp'))
}
el('draft').onclick=()=>{
  const track=current(), suffix=extension(track)
  download(stem(track,trackNo)+'.draft.'+suffix,exportTrack(track,placed(track.rows)))
  if(counts(track.rows).review)toast(t('notSaved'))
}
el('deliver').onclick=()=>{
  if(!data.tracks.length){
    download('edit-map.json',JSON.stringify(data.map,null,2)+'\n','application/json')
    toast(t('mapHelp'));return
  }
  const {outs}=deliver(data.map,data.tracks)
  download('CueCarry.zip',bundle(outs))
  dirty=false
  toast(t('zipMsg'))
}
new ResizeObserver(draw).observe(el('ribbons'))
window.addEventListener('beforeunload',ev=>{if(dirty){ev.preventDefault();ev.returnValue=''}})
