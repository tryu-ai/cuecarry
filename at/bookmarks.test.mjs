import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {readFileSync} from 'node:fs'
import {prepare,inspect} from './mark.mjs'
import {findInWindow} from './window.mjs'
import {trimPadding,mp3Range,downsample24} from './decode.mjs'
import {parseSheet,parseNotes,makeSheet,resolveSheet,link,clock,parseTime,timedText,readyPairs} from './sheet.mjs'

const sound=(seconds,seed=13)=>{
  const x=new Int16Array(Math.round(8000*seconds))
  let state=seed>>>0
  const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
  for(let j=0;j<x.length;){
    const n=340+Math.floor(rand()*920)
    const hz=96+rand()*820,tone=250+rand()*2800
    const volume=3000+rand()*4200
    for(let k=0;k<n&&j<x.length;k++,j++){
      const t=2*Math.PI*k/8000
      x[j]=volume*Math.sin(Math.PI*k/n)*(Math.sin(t*hz)+.55*Math.sin(t*tone)+.1*rand())
    }
  }
  return x
}
const cat=(...pieces)=>{
  const x=new Int16Array(pieces.reduce((a,c)=>a+c.length,0))
  let at=0
  for(const p of pieces){x.set(p,at);at+=p.length}
  return x
}
const s=sound(22)
const index=prepare(s)
const t=12580
const token=index.mark(t)
const file=name=>fileURLToPath(new URL(name,import.meta.url))

test('a link and a plain token describe the very same note',()=>{
  assert.equal(token.length,183)
  assert.deepEqual(inspect(token),{from:t,repeated:false})
  assert.deepEqual(parseSheet(link(token,'zh')),parseSheet(token))
  assert.deepEqual(parseSheet(link(token)),parseSheet(token))
  assert.deepEqual(index.find(token),{from:t,repeated:false,status:'found',positions:[t],more:false})
})

test('three insertions shift different lines by different amounts',()=>{
  const y=cat(sound(3.2,123),s.slice(0,64000),sound(5.75,45),s.slice(64000,128000),sound(2.1,9),s.slice(128000))
  const dest=prepare(y.map(v=>Math.round(v*.35)))
  const rows=parseNotes('00:04.25 Opening\n00:12.100 Middle\n00:19 Closing')
  const out=resolveSheet(dest,makeSheet(index,rows))
  assert.deepEqual(out.items.map(i=>i.at),[7450,21050,30050])
  assert.equal(out.review,0)
})

test('repeated destination never picked automatically',()=>{
  const z=prepare(cat(s,s))
  const x=resolveSheet(z,makeSheet(index,[{from:t}]))
  assert.deepEqual(x.items[0].positions,[t,t+22000])
  assert.equal(x.items[0].at,null)
  assert.equal(x.review,1)
})

test('the sender remembers repeats even when only one copy remains',()=>{
  const z=prepare(cat(s,s))
  const mark=z.mark(t+22000)
  assert.equal(inspect(mark).repeated,true)
  const x=index.find(mark)
  assert.deepEqual(x.positions,[t])
  assert.equal(x.status,'listen')
  assert.equal(resolveSheet(index,makeSheet(z,[{from:t+22000}])).items[0].at,null)
})

test('a bounded result list indicates when other candidates remain',()=>{
  const res=prepare(cat(...Array(14).fill(s))).find(token)
  assert.equal(res.positions.length,12)
  assert.equal(res.more,true)
  assert.equal(res.status,'multiple')
})

test('different episode, silence and a hole through the phrase',()=>{
  for(const y of [sound(43,82),new Int16Array(80000),cat(s.slice(0,(t-800)*8),s.slice((t+800)*8))]){
    assert.deepEqual(prepare(y).find(token).positions,[])
  }
  assert.equal(prepare(new Int16Array(80000)).mark(1300),null)
  const empty=makeSheet(prepare(new Int16Array(80000)),[{from:320,note:'quiet'}])
  assert.equal(resolveSheet(index,parseSheet(JSON.stringify(empty))).items[0].at,null)
})

test('short playback windows report absolute time and no automatic decision',()=>{
  const y=findInWindow(s.slice(64000,140000),8000,token)
  assert.deepEqual(y.positions,[t])
  assert.equal(y.status,'listen')
  const wrong=findInWindow(sound(19,2),675,token)
  assert.equal(wrong.status,'not-in-window')
  assert.throws(()=>findInWindow(s,-80,token))
})

test('dates, units, invalid input and truncation fail explicitly',()=>{
  for(const v of ['1:99','24:00:01','1:00:60','-1:00','02:01.1081','1:60:06','02:06pm','1.1'])assert.throws(()=>parseTime(v))
  for(const v of [0,17,750,1990,60664,600000,37867225]){
    assert.equal(parseTime(clock(v)),v)
    assert.equal(parseTime(clock(v,true)),v)
  }
  assert.equal(parseTime('62:31,3'),3751300)
  assert.throws(()=>prepare(new Float32Array(150000)))
  assert.throws(()=>prepare(s.slice(0,55999)))
  assert.throws(()=>index.mark(22000))
  assert.throws(()=>index.mark(5.2))
  assert.throws(()=>makeSheet(index,[{from:-1}]))
})

test('the note format preserves a non-ASCII comment and literal markup',()=>{
  const text='- [00:18.000] 这句提前？\r\n* 00:07.500 <em>Friday</em>'
  const sheet=makeSheet(index,parseNotes(text))
  assert.deepEqual(parseSheet(JSON.stringify(sheet)),sheet)
  assert.deepEqual(sheet.items.map(v=>v.note),['这句提前？','<em>Friday</em>'])
  assert.throws(()=>parseNotes('00:06 hello\ntext'),e=>e.line===2)
  assert.throws(()=>parseNotes('00:00 \n'.repeat(81)))
  assert.throws(()=>parseNotes('00:06 '+('a'.repeat(501))))
  assert.throws(()=>parseNotes('00:06 a\u202eb'))
})

test('reject bad versions, impossible times, mixed links, missing fields and noncanonical codes',()=>{
  const sheet=JSON.parse(JSON.stringify(makeSheet(index,[{from:t}])))
  sheet.items[0].from++
  for(const text of ['null','{}','{','[]',JSON.stringify(sheet),token.slice(0,177),'x'+token,
         'at1.'+'A'.repeat(179),link(token)+'?x=1',link(token).replace('tryu-ai.github.io','example.org'),
         'at1._____'+token.slice(9)]){
    assert.throws(()=>parseSheet(text))
  }
  for(const junk of [null,{},'x'.repeat(190000),false,Infinity])assert.throws(()=>parseSheet(junk))
})

test('remove encoder delay only if a complete untrimmed file was decoded',()=>{
  const mp3=readFileSync(file('../example/before.mp3'))
  const header=mp3Range(mp3.buffer.slice(mp3.byteOffset,mp3.byteOffset+mp3.byteLength))
  assert.equal(header.start,576)
  assert.equal(header.end,576)
  const x=new Int16Array(220032)
  const y=trimPadding(x,8000,header)
  assert.equal(y.length,219840)
  assert.equal(y.byteOffset,192)
  assert.equal(trimPadding(y,8000,header),y)
  assert.equal(trimPadding(x,8000,null),x)
  assert.equal(mp3Range(new ArrayBuffer(2)),null)
  assert.equal(downsample24(new Int16Array(24000)).length,8000)
  for(let n=0;n<250;n++)assert.doesNotThrow(()=>mp3Range(mp3.buffer.slice(mp3.byteOffset,mp3.byteOffset+n)))
})

const ff=spawnSync('ffmpeg',['-version']).status===0
function cmd(args,input){
  const out=spawnSync(process.execPath,[file('cli.mjs'),...args],{encoding:'utf8',input})
  return {code:out.status,stdout:out.stdout,stderr:out.stderr}
}
test('local files, standard input and strict exit codes across a real edit',{skip:!ff},()=>{
  const a=file('../example/before.mp3'),b=file('../example/after.mp3')
  const sender=cmd(['send',a,file('../example/notes.zh.txt')])
  assert.equal(sender.code,0,sender.stderr)
  const out=cmd(['receive',b,'-','--strict'],sender.stdout)
  assert.equal(out.code,2,out.stderr)
  const r=JSON.parse(out.stdout)
  assert.deepEqual(r.items.map(x=>x.status),['listen','missing','listen','found','found'])
  assert.deepEqual(r.items.map(x=>x.at),[null,null,null,12710,21550])
  assert.deepEqual(r.items[0].positions,[840])
  assert.ok(!sender.stdout.includes('before.mp3'))
  const query=JSON.parse(cmd(['mark',a,'00:18']).stdout).items[0]
  assert.deepEqual(JSON.parse(cmd(['receive',b,query.link]).stdout).items[0].positions,[840])
})

test('invalid links and broken media return a machine readable error',()=>{
  const bad=cmd(['receive','missing','at1.123'])
  assert.equal(bad.code,1)
  assert.equal(JSON.parse(bad.stderr).error,'bookmark')
  if(ff){
    const noAudio=cmd(['mark',file('./sheet.mjs'),'00:18'])
    assert.equal(noAudio.code,1)
    assert.equal(noAudio.stdout,'')
  }
})

test('export only ready notes in playback order, with an Audacity point at each time',()=>{
  const rows=[{at:3400,note:'第二句'},{at:null,note:'review'},{at:2150,note:'Start.'}]
  assert.equal(timedText(rows,true),'2.150000\t2.150000\tStart.\n3.400000\t3.400000\t第二句\n')
  assert.equal(timedText(rows),'00:02.150 Start.\n00:03.400 第二句\n')
  assert.equal(timedText([{at:null,note:'no'}]),'')
  assert.equal(rows[0].at,3400)
  assert.throws(()=>timedText([{at:1,note:'two\tcolumns'}],true))
})

test('a ready pair cannot come from a preview or a repeated excerpt',()=>{
  const good={from:9000,at:0,status:'found',repeated:false,more:false,positions:[0]}
  const cases=[good,{...good,repeated:true},{...good,status:'listen'},{...good,at:1},
    {...good,at:null},{...good,more:true},{...good,positions:[0,1]}]
  assert.deepEqual(readyPairs({duration:23000,items:cases}),[[9000,0]])
})
test('the CLI writes just the requested artifact and reports held notes separately',{skip:!ff},()=>{
  const a=file('../example/before.mp3'),b=file('../example/after.mp3')
  const sheet=cmd(['send',a,'-'],'00:18 Check\n00:24.830 B\n00:15.750 A').stdout
  const ready=cmd(['receive',b,'-','--pairs'],sheet)
  assert.equal(ready.code,0)
  assert.deepEqual(JSON.parse(ready.stdout),[[24830,21550],[15750,12710]])
  assert.deepEqual(JSON.parse(ready.stderr),{review:1,ready:2})
  const strict=cmd(['receive',b,'-','--strict','--pairs'],sheet)
  assert.equal(strict.code,2)
  assert.equal(strict.stdout,'')
  assert.equal(cmd(['receive',b,'-','--text'],sheet).stdout,'00:12.710 A\n00:21.550 B\n')
  assert.equal(cmd(['receive',b,'-','--labels'],sheet).stdout,'12.710000\t12.710000\tA\n21.550000\t21.550000\tB\n')
  assert.equal(cmd(['receive',b,'-','--text','--labels'],sheet).code,1)
})
