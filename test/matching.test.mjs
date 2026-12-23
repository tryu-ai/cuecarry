import { test } from 'node:test'
import assert from 'node:assert/strict'
import { align, uncovered, RATE } from '../src/match.mjs'
import { translator, allRows, counts, placed, checkMap } from '../src/carry.mjs'

const span=(old,next,length)=>({old,next,length,similarity:.95})
const fixture=(...segments)=>({format:'cuecarry/1',old:20000,next:20000,segments})
const cue=(start,end=start)=>({start,end,text:'line'})
const map=fixture(span(12000,1000,4000),span(0,5000,6000),span(9500,11500,2000))
test('Reordering preserves duration and source identity while drafts use destination order',()=>{
  const rows=allRows(map,[cue(200,300),cue(7000),cue(13000,13500),cue(10000),cue(12100)])
  assert.deepEqual(placed(rows).map(r=>[r.index,r.start,r.end]),
    [[4,1100,1100],[2,2000,2500],[0,5200,5300],[3,12000,12000]])
  assert.deepEqual(counts(rows),{total:5,ready:4,review:1,skipped:0,statuses:{moved:4,unmatched:1}})
})
test('Use half-open intervals, hold crossed edits, flag timestamps outside the old cut',()=>{
  const tr=translator(map)
  assert.equal(tr(cue(5999)).start,10999)
  assert.equal(tr(cue(5250,6000)).start,10250)
  assert.equal(tr(cue(6000)).status,'edge')
  assert.equal(tr(cue(5250,6001)).status,'edge')
  assert.equal(tr(cue(3999,13350)).status,'edge')
  assert.equal(tr(cue(7000)).status,'unmatched')
  assert.equal(tr(cue(20000)).status,'outside')
  assert.equal(tr(cue(15000,20500)).status,'outside')
  assert.throws(()=>tr(cue(2000,1000)))
  assert.throws(()=>tr(cue(-50)))
})
test('A repeated line has alternatives and never picks the first by default',()=>{
  const tr=translator(fixture(span(0,8000,5000),span(0,0,5000)))
  const hit=tr(cue(1050,2000))
  assert.equal(hit.status,'multiple')
  assert.deepEqual(hit.options.map(h=>h.start),[1050,9050])
  assert.equal(hit.start,null)
  assert.equal(tr(cue(0)).start,null)
})
test('Partial repetitions and two sources sharing one destination both require a decision',()=>{
  const a=translator(fixture(span(0,0,6000),span(4000,10000,3000)))
  assert.equal(a(cue(2000,5000)).status,'conflict')
  assert.equal(a(cue(1000,2000)).status,'kept')
  const b=translator(fixture(span(0,0,6000),span(11000,2000,2000)))
  assert.equal(b(cue(2500)).status,'conflict')
  assert.equal(b(cue(11500)).status,'conflict')
})
test('Gaps are the complement of the union, including the beginning and end',()=>{
  const spans=fixture(span(100,6000,3000),span(10500,2000,6000),span(2000,9350,3500))
  assert.deepEqual(uncovered(spans,'next'),[{start:0,end:2000},{start:12850,end:20000}])
  assert.deepEqual(uncovered(fixture(),'old'),[{start:0,end:20000}])
  assert.deepEqual(uncovered(map,'next',350),[{start:0,end:1000},{start:11000,end:11500},{start:13500,end:20000}])
})
test('Maps with spans outside either cut or invalid dimensions are rejected',()=>{
  for(const x of [null,{},fixture(null),fixture(span(-1,10,5)),fixture(span(0,1,0)),
    fixture(span(19999,0,2)),fixture(span(0,19999,2)),fixture(span(1.9,5,2)),
    fixture({...span(0,0,10),similarity:NaN}),{...map,old:'1'},{...map,format:'v2'}])
    assert.throws(()=>checkMap(x))
})
test('Two independent silences do not locate an edit',()=>{
  const raw=new Int16Array(RATE*3)
  assert.equal(align(raw,raw).segments.length,0)
  assert.throws(()=>align(raw,new Int16Array(7999)))
  assert.throws(()=>align([],raw))
})
// Deterministic noise with a slow, varying filter and envelope. No external samples.
function source(seconds,seed) {
  const out=new Int16Array(Math.floor(seconds*RATE))
  let previous=0
  for(let i=0;i<out.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    previous=previous*(.46+.31*Math.sin(i/1397))+(seed/4294967296-.5)*16500
    out[i]=Math.round(previous*(.55+.4*Math.cos(i/331)))
  }
  return out
}
const concat=(...parts)=>{
  const out=new Int16Array(parts.reduce((s,p)=>s+p.length,0))
  let offset=0
  for(const part of parts){out.set(part,offset);offset+=part.length}
  return out
}
test('Audio: a non-round insert, two moved takes, a missing take and a gain change',()=>{
  const a=source(3.125,7),b=source(2.7,8),c=source(3.241,9),d=source(1.073,10)
  const x=concat(a,b,c)
  const y=concat(d,c,a).map(n=>Math.round(n*-.63))
  const cut=align(x,y)
  const tr=translator(cut)
  for(const [from,to] of [[1000,5314],[7025,2273]])assert.ok(Math.abs(tr(cue(from,from+610)).start-to)<=2)
  assert.equal(tr(cue(4220)).start,null)
  assert.equal(tr(cue(2880,3600)).start,null)
})
test('Audio: duplicated material is held in both directions',()=>{
  const a=source(4,11),b=source(3,12),x=concat(a,b),y=concat(a,b,a)
  const f=translator(align(x,y)),r=translator(align(y,x))
  assert.equal(f(cue(2350)).status,'multiple')
  assert.equal(f(cue(5610)).start,5610)
  for(const t of [2350,9350])assert.equal(r(cue(t)).status,'conflict')
})
test('Audio: different recordings with similar loudness do not match',()=>{
  const x=source(6,999),y=source(6,481)
  assert.equal(align(x,y).segments.length,0)
})
