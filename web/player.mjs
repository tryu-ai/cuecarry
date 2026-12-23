const media = [el('oldMedia'),el('newMedia')]
const sliders = [el('seekOld'),el('seekNext')]
const circles = [el('playOld'),el('playNext')]
const stamps = [el('posOld'),el('posNext')]
const cursors = document.querySelectorAll('.cursor')
let positions=[0,0],activeSide=-1,stopAt=Infinity,raf=0,session=0,comparison=null
const times = side => side===0?data.map.old:data.map.next
const titleFor = i => t(i?'after':'before')
function indicator(i,ms){
  const duration=times(i)
  const val=Math.min(Math.max(0,Math.round(ms)),duration)
  positions[i]=val
  sliders[i].value=val
  sliders[i].setAttribute('aria-valuetext',clock(val))
  cursors[i].hidden=false
  cursors[i].style.left=Math.min(100,100*val/duration)+'%'
  const tm=clock(val)
  const tiny=window.innerWidth<=640
  const at=duration>=3600000?tm.slice(0,8):tiny?tm.slice(3,8):tm.slice(3)
  const total=clock(duration).slice(duration>=3600000?0:3,8)
  const node=stamps[i]
  const label=at+'/'+total
  if(node.dataset.time!==label){
    node.dataset.time=label
    node.replaceChildren(at,make('small','/ '+total))
  }
}
function timeTo(i, ms) {
  indicator(i,ms)
  try{media[i].currentTime=positions[i]/1000}catch{}
}
function currentTime(){
  if(activeSide<0)return
  const player=media[activeSide]
  const at=player.currentTime*1000
  indicator(activeSide,at)
  if(at>=stopAt||player.ended){finishRegion();return}
  describePlaying(activeSide,at)
  raf=requestAnimationFrame(currentTime)
}
function playerState(){
  for(const i of [0,1]){
    const on=activeSide===i
    circles[i].setAttribute('aria-label',on?t('pause'):t('played',titleFor(i)))
    circles[i].querySelector('use').setAttribute('href',on?'#pause':'#play')
    sliders[i].setAttribute('aria-label',t('seek',titleFor(i)))
  }
  compareState()
}
function compareState() {
  const pair=el('hearPair'),row=selected()
  pair.hidden = !comparison && (activeSide!==-1 || seeking || !row ||
    row.start===null || row.status==='uncovered' || row.status==='added')
  el('stop').hidden=activeSide===-1 || !!comparison
  if(pair.hidden)return
  pair.title=t(comparison?'stop':'bothTitle')
  pair.querySelector('span').textContent=t(comparison?'stop':'both')
  pair.querySelector('use').setAttribute('href',comparison?'#pause':'#play')
}
function finishRegion(){
  if(comparison?.after) {
    const [a,b]=comparison.after
    playRegion(1,a,b,{after:null})
  } else stopAudio()
}
function stopAudio(){
  const restore=!!comparison
  session++;activeSide=-1;stopAt=Infinity;lastPlayed='';comparison=null
  for(const p of media) p.pause()
  cancelAnimationFrame(raf)
  playerState()
  if(data) {
    if(restore)selectedTime(selected())
    describe()
  }
}
async function playRegion(i,start=null,end=null,pair=null){
  if(!data) return
  if(activeSide===i && start===null){stopAudio();return}
  stopAudio()
  const run=session
  comparison=pair
  const src=media[i]
  if(start!==null){
    const point=start===end
    timeTo(i,start-(point?1150:110))
    stopAt=Math.min(times(i),end+(point?1600:120))
  }else if(positions[i]>=times(i)-80){
    timeTo(i,0)
  }else timeTo(i,positions[i])
  activeSide=i
  playerState()
  try{
    await src.play()
    if(session===run)currentTime()
  }catch{
    if(session===run){stopAudio();toast(t('unsupported'))}
  }
}

function selectedTime(row) {
  if(row && !['uncovered','added'].includes(row.status))timeTo(0,row.cue.start)
  else cursors[0].hidden=true
  if(row?.start!=null) timeTo(1,row.start)
  else cursors[1].hidden=true
}
function setMedia(){
  const any=data.audio.some(z=>videoName(z.file))
  for(let i=0;i<2;i++){
    const f=data.audio[i]
    const p=media[i]
    p.src=f.url;p.parentElement.hidden=!videoName(f.file)
    p.load()
    sliders[i].max=times(i)
    indicator(i,0)
  }
  el('picture').hidden=!any
  el('monitor').hidden=!any
  pictureLabel()
}
function pictureLabel(){el('picture').textContent=t(el('monitor').hidden?'video':'hideVideo')}
el('picture').onclick=()=>{el('monitor').hidden=!el('monitor').hidden;pictureLabel()}
el('stop').onclick=stopAudio
for(const i of [0,1]){
  const s=sliders[i],p=media[i]
  circles[i].onclick=()=>playRegion(i)
  p.onended=()=>{if(activeSide===i && p.ended)finishRegion()}
  p.onloadedmetadata=()=>{if(data&&activeSide!==i)timeTo(i,positions[i])}
  s.oninput=()=>{if(!data)return;stopAudio();timeTo(i,+s.value)}
  s.onchange=()=>{if(data)playRegion(i)}
  s.onpointermove=e=>{
    if(!data||e.pointerType==='touch')return
    const box=s.getBoundingClientRect(), ratio=Math.min(1,Math.max(0,(e.clientX-box.left)/box.width))
    const label=document.querySelector('.float-time')
    label.textContent=clock(times(i)*ratio)
    label.style.left=Math.max(52,Math.min(box.width-52,box.width*ratio))+'px'
    label.style.top=(i? s.parentElement.offsetTop-27 : box.height+4)+'px'
    label.hidden=false
  }
  s.onpointerleave=()=>{document.querySelector('.float-time').hidden=true}
}
function describe(){
  compareState()
  const r=selected()
  const box=el('now')
  if(!data||!r){box.textContent=t('listenNext');return}
  if(seeking && query){
    const {side,at,result}=query
    box.replaceChildren(make('strong',titleFor(side)+' '+shortTime(at)+' → '+
      (result.start==null?'—':titleFor(1-side)+' '+shortTime(result.start))))
    return
  }
  const times=r.status==='uncovered'?shortTime(r.start)+' – '+shortTime(r.end):
    r.status==='added'?shortTime(r.start):shortTime(r.cue.start)+' → '+(r.start==null?'—':shortTime(r.start))
  box.replaceChildren(make('strong',times),r.status==='uncovered'?t('newWarning'):r.cue.text)
}
function describePlaying(i,at){
  const source = lists[i]
  let l=0,h=source.length
  while(l<h) {
    const mid=(l+h)>>>1
    if(source[mid].start<=at)l=mid+1
    else h=mid
  }
  const found=source[l-1]
  const line=found && at<=Math.max(found.end,found.start+950)?found.text:'…'
  const key=i+'|'+line
  if(lastPlayed===key) return
  lastPlayed=key
  el('now').replaceChildren(make('strong',titleFor(i)),line)
}
let lists=[[],[]],lastPlayed=''
function playbackText(){
  if(!data)return
  const tr=current()
  lastPlayed=''
  lists=[
    (tr?.cues||[]).map(c=>({...c})).sort((a,b)=>a.start-b.start),
    placed(tr?.rows||[]).map(r=>({...r,text:r.cue.text}))
  ]
}

// Include a neighbouring line so a moved quote sounds different. Use the
// previous line when possible, or the next line when it became the opener.
function withNeighbour(i,start,end){
  const list=lists[i]
  if(start===end)return [Math.max(0,start-1900),Math.min(times(i),end+2200)]
  let prev=null,next=null
  for(const line of list) {
    if(line.start===line.end)continue
    if(line.end<=start && line.end>=start-1200 && line.start>=start-5000) prev=line
    if(line.start>=end) {
      if(line.start<=end+1200 && line.end<=end+5000)next=line
      break
    }
  }
  if(prev)return [prev.start,end]
  if(next)return [start<600?0:start,next.end]
  return [Math.max(0,start-1200),Math.min(times(i),end+1200)]
}
el('hearPair').onclick=()=>{
  if(comparison){stopAudio();return}
  const r=selected()
  if(!data || seeking || r?.start==null || r.status==='added' || r.status==='uncovered')return
  const before=withNeighbour(0,r.cue.start,r.cue.end)
  const after=withNeighbour(1,r.start,r.end)
  playRegion(0,...before,{after})
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden && activeSide!==-1 && Number.isFinite(stopAt))stopAudio()
})
