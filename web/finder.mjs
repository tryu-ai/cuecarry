// Single time lookup is read-only. It never edits a cue or resolves a repeat.
let seeking=false, query=null
const fromCut=el('fromCut'), atTime=el('atTime')
function lookupRow(){
  if(!query)return null
  const first=query.side===0?query.at:query.result.start
  const second=query.side===0?query.result.start:query.at
  const text=t('focusLine')
  if(first==null)return {status:'uncovered',start:second,end:second,cue:{text}}
  return {status:query.result.status,start:second,end:second,cue:{start:first,end:first,text}}
}
function probe(side,at){
  if(!data)return
  if(!Number.isSafeInteger(at)||at<0||at>=times(side)){
    el('lookError').textContent=t('invalidTime')
    el('lookError').hidden=false
    return
  }
  stopAudio()
  const tr=side?data.lookupAfter:data.lookupBefore
  query={side,at,result:tr({start:at,end:at})}
  el('lookError').hidden=true
  fromCut.value=String(side);atTime.value=clock(at)
  syncSelection()
  showAnswer()
}
function openFinder(side=0,at=positions[side]){
  if(!data)return
  seeking=true
  probe(side,Math.max(0,Math.min(times(side)-1,at)))
  redraw()
}
function leaveFinder(){
  if(!data?.tracks.length)return
  stopAudio()
  seeking=false
  syncSelection();redraw()
}
function showAnswer(){
  if(!query)return
  const {side,at,result:r}=query, to=1-side
  const dest=el('answer')
  dest.replaceChildren()
  const found=r.start!==null
  dest.append(make('span',found?t('directMatch'):t(r.status),found?'status':'status warn'))
  const stamp=make('div','','stamp')
  stamp.append(make('b',shortTime(at)),icon('arrow'))
  if(found)stamp.append(make('b',shortTime(r.start)))
  else stamp.append(make('span',t('noTarget')))
  dest.append(stamp)
  const actions=make('div','','compare')
  const listen=(i,ms)=>btn(t('played',titleFor(i)),'line',()=>playRegion(i,ms,ms),'play')
  const context=(i,ms)=>named(btn(t('surround'),'line',()=>playRegion(i,
      Math.max(0,ms-6890),Math.min(times(i),ms+6880)),'play'),t('surround')+' · '+titleFor(i))
  actions.append(listen(side,at))
  if(found)actions.append(listen(to,r.start),context(to,r.start))
  dest.append(actions)
  if(found)dest.append(make('p',t('surrounding'),'note'))
  else {
    const reason={edge:'nearCut',unmatched:'missedTime'}
    dest.append(make('p',r.options.length?t('toReview'):t(reason[r.status]||'noTarget'),'note'))
    for(const option of r.options) {
      const row=make('div','','compare')
      row.append(btn(shortTime(option.start),'line',()=>playRegion(to,option.start,option.end),'play'),context(to,option.start))
      dest.append(row)
    }
  }
}
function finderBar(){
  const alone=!data.tracks.length
  const title=t(seeking?'contextTitle':'title')
  document.querySelector('.intro h1').textContent=title
  document.querySelector('.intro p').textContent=t(seeking?'contextLead':'lead')
  document.title='CueCarry — '+title
  el('desk').hidden=seeking
  el('finder').hidden=!seeking
  el('findTime').hidden=el('returnList').hidden=el('tracks').hidden=alone
  el('findTime').setAttribute('aria-pressed',String(seeking))
  el('queryNote').textContent=t(data.demo?'lookupDemo':'lookupNote')
  el('deliver').querySelector('span').textContent=t(alone?'mapOnly':'pack')
  el('deliver').title=t(alone?'mapHelp':'zipMsg')
  named(fromCut,t('which'));named(atTime,t('instant'))
  if(seeking)showAnswer()
  if(alone) {
    el('overlay').hidden=el('draft').hidden=true
    for(const id of ['tracks','lines','inspector','filters','pager'])el(id).replaceChildren()
    const clear=btn(t('clear'),'',()=>location.reload())
    el('manifest').replaceChildren(make('span',t('mapHelp')),clear)
  }else el('draft').hidden=false
}
function lookupInput(){
  let requested
  try {requested=timecode(atTime.value)} catch {requested=-1}
  probe(+fromCut.value,requested)
}
el('findTime').onclick=()=>{
  if(seeking)leaveFinder()
  else if(data.demo)openFinder(1,840)
  else openFinder()
}
el('returnList').onclick=leaveFinder
el('goTime').onclick=lookupInput
atTime.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();lookupInput()}}
fromCut.onchange=()=>{atTime.focus();atTime.select()}
el('here').onclick=()=>probe(+fromCut.value,positions[+fromCut.value])
