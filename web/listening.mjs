// Build the companion from our own static shell. The file, selected row
// and notes are passed by reference to that document, never injected as HTML.
const listeningDialog=el('listening')
let listenFrame=null
function listeningTool(){
  return listenFrame?.contentWindow?.cueListen
}
function listeningWork(){return !!listeningTool()?.busy()}
function clearListening(){
  listenFrame?.remove()
  listenFrame=null
  el('listenBody').replaceChildren()
}
function toolDocument(){
  const source=JSON.parse(el('companion').textContent)
  const sample=JSON.parse(el('sample').textContent)
  return source.replace('%%AUDIO%%',sample.pair[0][1]).replace('%%CODEC%%',el('module').textContent.trim())
}
function addReplyTrack(rows,fromMap){
  if(!data||!listeningDialog.open||!rows.length)return false
  if(data.tracks.length>=32){alert(t('tooMany'));return false}
  if(rows.some(r=>r.start<0||r.start>=data.map.old)){alert(t('wrongSource'));return false}
  if(fromMap&&!confirm(t('verifySource',data.audio[0].file.name)))return false
  const names=new Set(data.tracks.map(x=>x.name))
  let name='replies.txt',k=1
  while(names.has(name))name='replies-'+(++k)+'.txt'
  const cues=rows.map(({start,number,text})=>({
    start,end:start,text:'#'+String(number).padStart(2,'0')+' '+text
  }))
  const track={name,kind:'txt',cues}
  initTracks([track],data.map)
  data.tracks.push(track)
  dirty=true
  listeningDialog.close()
  activateTrack(data.tracks.length-1)
  toast(t('repliesReady',rows.length))
  return true
}
function openListening(line=null){
  if(!data||activeRequest||listeningDialog.open)return
  stopAudio()
  const capture=data
  const cues=(current()?.cues||[]).map(({start,end,text})=>({start,end,text,point:start===end}))
  const enter=async()=>{
    if(!listeningDialog.open||data!==capture)return
    const tool=listeningTool()
    if(!tool){
      clearListening()
      el('listenBody').append(btn(t('recoverListen'),'primary',()=>download('CueCarry-Listen.html',toolDocument(),'text/html;charset=utf-8')))
      return
    }
    await tool.open({file:data.audio[0].file,lang,cues,line,demo:data.demo,addReplyTrack,save:(blob,name)=>download(name,blob,blob.type)})
  }
  listeningDialog.showModal()
  if(listeningTool()){enter();return}
  const frame=make('iframe')
  listenFrame=frame
  frame.title=t('oldOnly')
  frame.id='listenDesk'
  frame.onload=()=>{if(listenFrame===frame)enter()}
  frame.srcdoc=toolDocument()
  el('listenBody').replaceChildren(frame)
}
el('deskListen').onclick=()=>openListening()
el('deskReturn').onclick=()=>listeningDialog.close()
listeningDialog.addEventListener('close',()=>listeningTool()?.pause())
