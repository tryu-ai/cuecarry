// Draw only peaks and links. The selected voice region stays in the foreground.
function drawMap(canvas, map, audio, item) {
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w || !h) return
  const dpr=Math.min(3,window.devicePixelRatio||1)
  const bar=Number.parseInt(getComputedStyle(canvas.parentElement).getPropertyValue('--bar'))
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)
  const ctx=canvas.getContext('2d')
  ctx.scale(dpr,dpr)
  const fill=(color,x,y,width,height)=>{ctx.fillStyle=color;ctx.fillRect(x,y,width,height)}
  const main='#f7c16a', aqua='#91dbbf'
  const old=item && item.status!=='uncovered' && item.status!=='added'?item.cue:null
  const fresh=item?.start!=null?item:null
  const top=bar+4,bottom=h-bar-4,m=(top+bottom)/2
  const active = s => old&&fresh&&old.start>=s.old-20&&old.start<=s.old+s.length&&
        Math.abs((fresh.start-old.start)-(s.next-s.old))<22
  const segments=map.segments.slice().sort((a,b)=>Number(active(a))-Number(active(b)))
  const left=(s,i)=>i===0?s.old/map.old:s.next/map.next
  // Do not paint thousands of crossing diagonals across a condensed overview.
  const links=segments.length<=105?segments:segments.filter(s=>active(s)||s.length>.018*map.next)
  for (const seg of links) {
    const a=left(seg,0)*w, b=left(seg,1)*w, wa=seg.length/map.old*w, wb=seg.length/map.next*w
    if(Math.max(wa,wb)<.7&&!active(seg))continue
    const chosen=active(seg)
    ctx.beginPath();ctx.moveTo(a,top)
    ctx.bezierCurveTo(a,m,b,m,b,bottom);ctx.lineTo(b+wb,bottom)
    ctx.bezierCurveTo(b+wb,m,a+wa,m,a+wa,top);ctx.closePath()
    ctx.fillStyle=chosen?'#f1b54934':'#73c5ae20';ctx.fill()
    ctx.strokeStyle=chosen?'#f5c473aa':'#85c9ae4d';ctx.lineWidth=.85;ctx.stroke()
  }
  for(let i=0;i<2;i++){
    const duration=i?map.next:map.old, start=i?h-bar:0, p=audio[i].peaks
    const y=start+bar/2
    ctx.save();ctx.beginPath();ctx.rect(0,start,w,bar);ctx.clip()
    fill('#213d38',0,start,w,bar)
    ctx.strokeStyle='#395650';ctx.lineWidth=1.1;ctx.beginPath()
    for(let j=-bar;j<w;j+=6){ ctx.moveTo(j,start+bar);ctx.lineTo(j+bar,start) }
    ctx.stroke()
    const shades=new Uint8Array(Math.ceil(w)+1)
    for(const s of segments){
      const lhs=left(s,i)*w, width=s.length/duration*w
      const on=active(s)
      fill(on?'#594d34':'#214d44',lhs,start,width,bar)
      shades.fill(on?2:1,Math.floor(lhs),Math.ceil(lhs+width))
    }
    fill('#a1c9bd45',0,y,w,1)
    const spacing=w<540?2:2.5
    for(let x=1;x<w;x+=spacing){
      const a=Math.floor(x/w*p.length),b=Math.ceil(Math.min(1,(x+spacing)/w)*p.length)
      let amp=0
      for(let q=a;q<b;q++)amp=Math.max(amp,p[q])
      const k=Math.max(.7,amp*(bar/2-3))
      const color=['#849e95',aqua,main][shades[Math.floor(x)]]
      fill(color,x,y-k,spacing*.66,k*2)
    }
    const target=i?fresh:old
    if(target){
      const sx=target.start/duration*w, width=Math.max(2,(target.end-target.start)/duration*w)
      fill('#ffd07738',sx,start,width,bar)
      ctx.lineWidth=1.35;ctx.strokeStyle=main;ctx.strokeRect(sx+.5,start+.7,width-1,bar-1.4)
    }
    ctx.restore()
  }
  if(old&&fresh){
    const a=(old.start+old.end)/2/map.old*w, b=(fresh.start+fresh.end)/2/map.next*w
    if(a>w||a<0)return
    ctx.strokeStyle=main;ctx.lineWidth=1.9;ctx.beginPath();ctx.moveTo(a,top)
    ctx.bezierCurveTo(a,m,b,m,b,bottom);ctx.stroke()
    ctx.fillStyle=main
    for(const [x,y] of [[a,top],[b,bottom]]){ctx.beginPath();ctx.arc(x,y,3.1,0,Math.PI*2);ctx.fill()}
  }
}
