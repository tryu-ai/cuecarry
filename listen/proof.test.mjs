import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,writeFileSync,rmSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {parseTrack} from '../src/tracks.mjs'
import {allRows} from '../src/carry.mjs'
import {makePlan,readPlan,numberedReplies,feedback,timeIndex,parseIndex,pickRange,shapeList,inputTime,questionAt} from './core.mjs'
import {copyWindow,stitch,pcmWave} from './samples.mjs'

const list=[
  {start:17550,end:20700,question:'  Opening? ',text:'a hidden line',filename:'internal.wav'},
  {start:400,end:3350,question:'Which year?'}
]
const p=makePlan(list,27480,'en')
const example=path=>readFileSync(new URL('../example/'+path,import.meta.url),'utf8')
const code=(f,k)=>assert.throws(f,e=>e.code===k)
test('Presentation order can differ from source order. A reply returns to the selected source.',()=>{
  assert.equal(p.duration,8400)
  assert.deepEqual(p.cards.map(c=>[c.start,c.at,c.on,c.off,c.until]),[[17550,0,500,3650,4300],[400,4300,4800,7750,8400]])
  assert.equal(questionAt(p,p.cards[0]),'Opening?')
  assert.ok(!JSON.stringify(p).includes('hidden'))
  const replies=numberedReplies('02 Yes.\n#1 Keep it.',2)
  const result=feedback(p,replies)
  assert.deepEqual(result.rows.map(x=>x.number),[2,1])
  const stamps=parseTrack('replies.txt',result.txt)
  assert.deepEqual(stamps.cues.map(c=>[c.start,c.text]),[[400,'#02 Yes.'],[17550,'#01 Keep it.']])
  const ranges=parseTrack('range.txt',result.labels)
  assert.equal(ranges.kind,'labels')
  assert.deepEqual(ranges.cues.map(c=>[c.start,c.end]),[[400,3350],[17550,20700]])
  const map={format:'cuecarry/1',old:27480,next:27480,segments:[{old:0,next:3840,length:6680,similarity:1},{old:17160,next:0,length:3840,similarity:1}]}
  assert.deepEqual(allRows(map,stamps.cues).map(r=>r.start),[4240,390])
})
test('No opinion for an unanswered question and no guess for duplicate numbers',()=>{
  assert.deepEqual(numberedReplies('1: Keep, #2: More time',2),['Keep','More time'])
  for(const s of ['1 Keep, 2 more seconds','1 听着好，2 秒就够了','1 Good, 2 bad'])code(()=>numberedReplies(s,2),'badReply')
  assert.deepEqual(numberedReplies('１ 保留，２ 改一下',2),['保留','改一下'])
  assert.deepEqual(numberedReplies('1. Keep 2.5 seconds.\n#02: Shorten 00:25',2),['Keep 2.5 seconds.','Shorten 00:25'])
  assert.deepEqual(feedback(p,numberedReplies('2 是的',2)).pending,[1])
  for(const v of ['3 Yes','1','Ask again','1.5 minutes','01:23 End','1 Y\nmore','0 yes','1 \n'])code(()=>numberedReplies(v,2),'badReply')
  code(()=>numberedReplies('1 Yes\n01 No',2),'duplicateReply')
  code(()=>feedback(p,['','']),'noReply')
})
test('Printed times round-trip with no question text, filename or other data in the index',()=>{
  const data=timeIndex(p)
  assert.deepEqual(Object.keys(JSON.parse(data)),['format','times'])
  assert.equal(data,'{"format":"cue-times/1","times":[[17550,20700,0,4300],[400,3350,4300,8400]]}')
  const back=parseIndex(data,'zh',8425)
  assert.deepEqual(feedback(p,['A','B']),feedback(back,['A','B']))
  assert.deepEqual(readPlan({...p,extra:'discard'}),p)
  for(const bad of ['null','{}',data.replace('4300','3000'),data.replace('8400','9999'),data.replace('17550','99000')])code(()=>parseIndex(bad,'zh',8400),'badVideo')
  code(()=>parseIndex(data,'en',8600),'badVideo')
  code(()=>readPlan({...p,duration:1}),'badMap')
})
test('A sound can be intentionally selected twice with different questions',()=>{
  const repeated=makePlan([list[0],{...list[0],question:'Other?'}],27480,'en')
  assert.deepEqual(feedback(repeated,['one','two']).rows.map(i=>i.text),['one','two'])
})
test('Inputs accept ranges, point notes, Audacity, plain subtitles, VTT and comma-separated notes',()=>{
  for(const s of ['beach.zh.srt','beach.en.srt','beach.es.vtt','notes.zh.txt','notes.txt'])
    assert.equal(shapeList(s,example(s)).length,s.endsWith('.txt')?5:8)
  assert.equal(shapeList('a.txt','1.000\t2.500\tkeep')[0].end,2500)
  assert.equal(shapeList('b.csv','Start,End,Comment\n0.4,3.35,"name, exact"')[0].text,'name, exact')
  const items=shapeList('from.txt','00:01.020 --> 00:02.3  First\n0:14–0:15 Last')
  assert.deepEqual(items.map(c=>[c.start,c.end]),[[1020,2300],[14000,15000]])
  assert.equal(shapeList('input.txt','00:00:01,000 --> 00:00:02,500\nHello.\n')[0].text,'Hello.')
  assert.deepEqual(pickRange(shapeList('a.txt','00:00.500 ?')[0],5000),{start:0,end:3500,anchor:500})
  assert.deepEqual(pickRange(shapeList('a.txt','00:04.500 ?')[0],5000),{start:2500,end:5000,anchor:4500})
  code(()=>pickRange(items[0],1500),'bounds')
  code(()=>shapeList('a.txt','00:01.020 --> 00:02.3 First\nMissing'), 'badList')
  assert.equal(inputTime('1:09.087'),69087)
  code(()=>inputTime('01:62.011'),'badTime')
})
test('A point note keeps its own clock when we listen from two seconds earlier',()=>{
  const note=shapeList('old.txt','00:18.000 Check the line')[0]
  const range=pickRange(note,27480)
  const layout=makePlan([range],27480,'en')
  const index=timeIndex(layout)
  assert.deepEqual(JSON.parse(index).times,[[16000,21000,0,6150,18000]])
  for(const plan of [layout,readPlan(layout),parseIndex(index,'zh',layout.duration)]){
    const out=feedback(plan,['OK'])
    assert.equal(out.txt,'00:00:18.000 #01 OK\n')
    assert.equal(out.labels,'18.000\t18.000\t#01 OK\n')
  }
  for(const anchor of [-1,15999,21000,24002,NaN,'18000'])
    code(()=>makePlan([{...range,anchor}],27480,'zh'),'anchorOutside')
  code(()=>parseIndex(index.replace('18000','22000'),'zh',6150),'badVideo')
})
test('No empty, backward, overlong, non-finite or out-of-bounds clip',()=>{
  code(()=>makePlan([],1000,'zh'),'count')
  code(()=>makePlan(Array(13).fill(list[1]),27480,'zh'),'count')
  code(()=>makePlan(list,18000,'zh'),'bounds')
  code(()=>makePlan([{start:5,end:2}],1000,'zh'),'badTime')
  code(()=>makePlan([{start:0,end:NaN}],1000,'zh'),'badTime')
  code(()=>makePlan([{start:0,end:100}],1000,'en'),'length')
  code(()=>makePlan([{start:1,end:52000}],80000,'en'),'length')
  code(()=>makePlan(Array(4).fill({start:0,end:45000}),60000,'en'),'total')
  code(()=>makePlan([{...list[0],question:'界'.repeat(85)}],27480,'zh'),'question')
  code(()=>makePlan([{...list[0],question:'text\u202e'}],27480,'zh'),'badLabel')
})
test('Interpolation taps never reach into surrounding audio on a sample-rate change',()=>{
  for(const hz of [8000,16000,22050,32000,44100,48000,96000]){
    for(const t of [.001,.005,.111,.333,1.004,6.015]){
      const ms=Math.floor(t*1000)
      const len=400,end=ms+len
      const samples=new Float32Array(hz*(Math.ceil(t)+1)).fill(1)
      samples.fill(.125,Math.ceil(ms*hz/1000),Math.ceil(end*hz/1000))
      const mix=new Float32Array(len*48)
      copyWindow(mix,ms,end,0,[samples],hz)
      assert.ok(mix.every(x=>x===.125),hz+' '+t)
    }
  }
})
test('A late first audio packet has silence before it. No packet is copied after the selected end.',()=>{
  const dest=new Float32Array(9600)
  copyWindow(dest,600,800,.72,[new Float32Array(4800).fill(.25)],48000)
  assert.equal(dest.findIndex(x=>x>0),5760)
  assert.ok(dest.subarray(5760).every(x=>x===.25))
  copyWindow(dest,600,800,.8,[new Float32Array(4800).fill(.9)],48000)
  assert.equal(dest.at(-1),.25)
})
test('PCM output has silent dividers. Only dedicated waveform data is saved.',()=>{
  const mixed=stitch(p,p.cards.map(c=>new Float32Array((c.end-c.start)*48).fill(.2)))
  assert.equal(mixed.peaks.length,2)
  assert.ok(mixed.out.subarray(0,500*48).every(x=>x===0))
  assert.ok(mixed.out.subarray(3650*48,4800*48).every(x=>x===0))
  assert.ok(mixed.out.subarray(7750*48).every(x=>x===0))
  assert.equal(pcmWave(mixed.out).length,44+2*48*8400)
  code(()=>stitch(p,p.cards.map(c=>new Float32Array((c.end-c.start)*48))),'silence')
})
test('CLI validates before writing and retains unanswered numbers in strict mode',()=>{
  const base=mkdtempSync(join(tmpdir(),'listening-copy-'))
  const run=(dest)=>spawnSync(process.execPath,[fileURLToPath(new URL('./replies.mjs',import.meta.url)),'map.json','answers.txt','-o',dest,'--strict'],{cwd:base,encoding:'utf8'})
  try{
    writeFileSync(join(base,'map.json'),JSON.stringify(p))
    writeFileSync(join(base,'answers.txt'),'1 keep it\n')
    const partial=run('ready')
    assert.equal(partial.status,2)
    assert.deepEqual(JSON.parse(partial.stdout).pending,[2])
    assert.ok(!partial.stdout.includes('keep it'))
    assert.equal(run('ready').status,1)
    writeFileSync(join(base,'answers.txt'),'bad input\n')
    assert.equal(run('bad').status,1)
    assert.ok(!existsSync(join(base,'bad')))
  }finally{rmSync(base,{recursive:true,force:true})}
})

test('The two sample answers restore the original clock and questions do not leak into the index',()=>{
  const data=readPlan(JSON.parse(example('listen-times.json')))
  assert.equal(data.duration,8400)
  const printed=timeIndex(data)
  assert.equal(printed,'{"format":"cue-times/1","times":[[400,3350,0,4100],[17550,20700,4100,8400]]}')
  const text=example('answers.txt')
  const answers=numberedReplies(text,2)
  const out=feedback(data,answers)
  assert.deepEqual(out,feedback(parseIndex(printed,'en',8400),answers))
  assert.equal(out.txt,'00:00:00.400 #01 Yes, eleven summers.\n00:00:17.550 #02 Keep it at the end.\n')
})
