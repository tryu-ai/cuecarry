import {ordinal, stamp, questionAt} from './core.mjs'

const typeUI='-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif'
const typeFixed='ui-monospace,Menlo,Consolas,monospace'
const typeQuote='Georgia,"Songti SC","Noto Serif CJK SC","Source Han Serif SC",serif'
const ink='#123830', chalk='#f9f6e9', frost='#bbd9cc', calm='#74c5a6', gold='#fbbe70'
function graphemes(s){
  if(typeof Intl.Segmenter==='function')
    return Array.from(new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s),e=>e.segment)
  return Array.from(s)
}
const memoCard=new WeakMap()
function textBlock(ctx,text){
  // Leave natural word boundaries in Latin text. Break long words only
  // if there is no other choice. Keep closing marks on their preceding line.
  for(let size=86;size>=30;size-=2){
    const font='600 '+size+'px '+typeQuote
    ctx.font=font
    const width=749,lines=[]
    let line=''
    const units=text.match(/[a-zA-Z0-9'’_-]+|[^a-zA-Z0-9'’_-]+/gu)||[]
    for(const group of units){
      const tokens=/^[a-zA-Z0-9'’_-]/.test(group)&&ctx.measureText(group).width<=width?[group]:graphemes(group)
      for(const part of tokens){
        if(!line&&!part.trim())continue
        if(line&&ctx.measureText(line+part).width>width){
          if(/^[，、。？！.?!;:：；”’」）),]/.test(part)&&Array.from(line).length>1){
            const s=graphemes(line)
            const tail=s.pop()
            lines.push(s.join('').trim())
            line=tail+part
          }else{
            lines.push(line.trim())
            line=part.trimStart()
          }
        }else line+=part
      }
    }
    if(line.trim())lines.push(line.trim())
    if(lines.length*size*1.21<=302 && lines.every(q=>ctx.measureText(q).width<=width+2))
      return {font,lines,step:size*1.21}
  }
  throw Object.assign(new Error('question'),{code:'question'})
}
function solid(ctx,x,y,w,h,colour){
  ctx.fillStyle=colour
  ctx.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))
}
function label(ctx,x,y,s,f,colour=chalk,align='left'){
  ctx.font=f;ctx.fillStyle=colour;ctx.textAlign=align;ctx.textBaseline='middle'
  ctx.fillText(s,x,y)
}
export function paintCard(canvas,plan,peaks,t){
  const zh=plan.lang==='zh'
  const ctx=canvas.getContext('2d',{alpha:false})
  const index=plan.cards.findIndex(c=>c.until>t)
  const i=index<0?plan.cards.length-1:index
  const c=plan.cards[i],key=questionAt(plan,c)
  let block=memoCard.get(c)
  if(!block||block.key!==key){
    block={key,...textBlock(ctx,key)}
    memoCard.set(c,block)
  }
  const pct=Math.max(0,Math.min(1,(t-c.on)/(c.off-c.on)))
  ctx.save()
  ctx.setTransform(canvas.width/900,0,0,canvas.height/900,0,0)
  solid(ctx,0,0,900,900,ink)
  solid(ctx,0,0,900,10,'#29594c')
  solid(ctx,0,0,900*Math.min(1,t/plan.duration),10,gold)
  label(ctx,68,120,ordinal(c.number),'650 108px '+typeUI,gold)
  label(ctx,219,137,'/ '+ordinal(plan.cards.length),'430 38px '+typeFixed,frost)
  label(ctx,831,87,c.anchor===undefined?(zh?'原片位置':'ORIGINAL'):(zh?'批注在 ':'NOTE AT ')+stamp(c.anchor),'600 26px '+typeUI,frost,'right')
  label(ctx,831,138,stamp(c.start)+' – '+stamp(c.end),'500 28px '+typeFixed,chalk,'right')
  solid(ctx,71,213,758,2,'#396256')
  for(const [j,s] of block.lines.entries())
    label(ctx,71,398+(j-(block.lines.length-1)/2)*block.step,s,block.font)
  const bars=peaks[i],stride=758/bars.length
  for(let j=0;j<bars.length;j++){
    const h=6+Math.round(141*bars[j])
    const col= j<bars.length*pct?gold:calm
    const x=71+j*stride
    solid(ctx,x,650-h/2,stride*.57,h,col)
  }
  if(c.anchor!==undefined){
    const pos=(c.anchor-c.start)/(c.end-c.start)
    solid(ctx,69+758*pos,555,4,12,gold)
    solid(ctx,69+758*pos,733,4,12,gold)
  }
  if(t>=c.on&&t<c.off)solid(ctx,70+758*pct,568,2,164,chalk)
  solid(ctx,71,752,758,2,'#396256')
  label(ctx,71,811,zh?'按编号回复就好':'Reply by number','530 31px '+typeUI,frost)
  const tick=elapsed=>Math.floor(elapsed/60000)+':'+String(Math.floor(elapsed/1000)%60).padStart(2,'0')
  label(ctx,829,811,tick(t)+' / '+tick(plan.duration)+(plan.duration%1000?'.'+String(plan.duration%1000).padStart(3,'0').replace(/0+$/,''):''),'500 28px '+typeFixed,frost,'right')
  ctx.restore()
}
