import { test } from 'node:test'
import assert from 'node:assert/strict'
import {clock, timecode, parseTrack, exportTrack, cell, table, reviewCSV} from '../src/tracks.mjs'
import {allRows, placed} from '../src/carry.mjs'
import {noteOverlay, deliver, bundle, safeBase, collisions} from '../src/deliver.mjs'
const map={format:'cuecarry/1',old:30000,next:33000,
  segments:[{old:0,next:3000,length:30000,similarity:1}]}
const parse=(name,body,opts)=>{
  const track=parseTrack(name,body,opts)
  track.rows=allRows(map,track.cues)
  return track
}
const render=tr=>exportTrack(tr,placed(tr.rows))
test('Multiline SRT, CRLF, BOM, styling and non-Latin text survive a cut',()=>{
  const tr=parse('日本語.SRT','\uFEFF9\r\n00:00:01,100 --> 00:00:02,999\r\n星\r\n<i>at night</i>\r\n')
  assert.equal(render(tr),'1\n00:00:04,100 --> 00:00:05,999\n星\n<i>at night</i>\n')
  assert.equal(parseTrack('x.srt',render(tr)).cues[0].text,'星\n<i>at night</i>')
})
test('WebVTT carries headers, STYLE, NOTE, identifiers and settings',()=>{
  const head='WEBVTT - same text\n\nSTYLE\n::cue {color: blue}\n\nNOTE four languages\n'
  const tr=parse('dialogue.vtt',head+'\nintro-heading\n00:01.400 --> 00:05.000 line:10% align:start\n<v A>Hi,\nyou.')
  assert.equal(render(tr),head+'\nintro-heading\n00:00:04.400 --> 00:00:08.000 line:10% align:start\n<v A>Hi,\nyou.\n')
  assert.equal(parseTrack('dialogue.vtt',render(tr)).cues[0].id,'intro-heading')
})
test('Unsupported timestamp mapping, word clocks and incomplete subtitles stop the track',()=>{
  for (const [file,text] of [
    ['x.vtt','WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:10\n\n00:01.000 --> 00:02.000\nx'],
    ['x.vtt','WEBVTT\n\n00:01.000 --> 00:02.000\nHi <00:01.200>you'],
    ['x.srt','1\n00:01.000 --> 00:02.000\nx\n2\n00:02.000 --> 00:05.000\ny'],
    ['x.srt','1\n00:01.000 --> 00:01.000\nx'],
    ['x.txt','00:18 nice\nno time here'],
    ['x.txt','\u0000'],
    ['x.txt','00:01 good\n0\t3\tother style'],
    ['x.csv','Start,End,Comment\n0,5,"broken'],
    ['x.csv','Start,End,Comment\n0,5,a,b'],
    ['x.csv','Start,End,Comment\n1,0,bad'],
    ['x.csv','Start,Text\n']
  ])assert.throws(()=>parseTrack(file,text))
})
test('Notes accept mm:ss, brackets, hours, milliseconds and bilingual text',()=>{
  const tr=parse('chat.txt','[0:18.125] 片头\n(00:00:02) — keep\n00:02,4 | after')
  assert.equal(render(tr),'00:00:05.000  keep\n00:00:05.400  after\n00:00:21.125  片头\n')
  assert.deepEqual(tr.rows.map(r=>r.start),[21125,5000,5400])
})
test('Audacity point and range labels retain both coordinates and empty labels',()=>{
  const tr=parse('labels.txt','1.125000\t1.125000\tone\n2.000\t3.125\t\n')
  assert.equal(render(tr),'4.125000\t4.125000\tone\n5.000000\t6.125000\t\n')
  assert.equal(parseTrack('labels.txt',render(tr)).kind,'labels')
})
test('Frame labels, 1000/1001 fractions and skipped drop-frame labels',()=>{
  assert.equal(timecode('00:00:00:15',25),600)
  assert.equal(timecode('00:00:01:00',23.976),1001)
  assert.equal(timecode('01:00:00:00',29.97),3603600)
  assert.equal(timecode('01:00:00;00',29.97),3599996)
  assert.equal(timecode('00:01:00;02',29.97),60060)
  assert.equal(timecode('00:01:00;04',59.94),60060)
  assert.equal(timecode('00:10:00;00',59.94),599999)
  for (const args of [['00:01:00;00',29.97],['00:02:00;03',59.94],['00:00:00;12',24],
    ['00:00:00:25',25],['00:00:00:02'],['a'],[''],[-1],['12:60'],['02:72:02']])
    assert.throws(()=>timecode(...args))
  for(let i=0;i<90000000;i+=114383)assert.equal(timecode(clock(i)),i)
})
test('Reel start affects notes, never a subtitle file',()=>{
  const opts={fps:25,origin:'01:00:00:00'}
  const tr=parse('test.csv','Timecode In,Timecode Out,Comment\n01:00:01:02,01:00:02:01,"red, blue"',opts)
  assert.equal(tr.rows[0].start,4080)
  assert.equal(tr.rows[0].end,5040)
  assert.equal(parse('test.srt','00:01.100 --> 00:03.000\nOne',opts).rows[0].start,4100)
  assert.throws(()=>parse('test.txt','00:59:59:23 too early',opts))
})
test('Quoted CSV, tabs, multiline comments and duration columns',()=>{
  const tr=parse('a.csv','Start,Duration,Comment,Other\n1.125,2,"a ""quote"",\nmore",unused\n')
  assert.equal(tr.rows[0].end,6125)
  assert.equal(parseTrack('x.csv',render(tr)).cues[0].text,'a "quote",\nmore')
  assert.deepEqual(parse('a.tsv','开始\t结束\t备注\n1\t3\t甲').rows.map(r=>r.cue.text),['甲'])
  assert.equal(parse('a.csv','Start;Comment\n1;Hello').rows[0].start,4000)
})
test('Spreadsheet cells are inert and edits retain a source column',()=>{
  for(const v of ['+2','-3','＠a','  =SUM(1)','\t=4','\n1'])assert.ok(cell(v).startsWith('"\''))
  const tr=parse('a.csv','Start,Comment\n1,=2+2')
  tr.rows[0]={...tr.rows[0],status:'set',cue:{...tr.cues[0],text:'Edited'}}
  const row=table(reviewCSV(tr.rows,tr.cues).slice(1).replaceAll('\r\n','\n'))[1]
  assert.equal(row[6],'Edited')
  assert.equal(row.at(-1),"'=2+2")
})
test('Review-only subtitles group simultaneous notes, clamp at end, exclude unplaced notes',()=>{
  const tr=parse('n.txt','00:05 Late\n00:01 <one>\n00:01 {two}\n00:02 Third\n00:29 Tail\n00:31 Outside')
  const preview=noteOverlay(tr.rows,map.next), srt=parseTrack('n.srt',preview)
  assert.equal(srt.cues[0].text,'[#2] ＜one＞\n[#3] ｛two｝')
  assert.deepEqual(srt.cues.map(c=>[c.start,c.end]),[[4000,5000],[5000,8000],[8000,11000],[32000,33000]])
  assert.ok(!preview.includes('Outside'))
  const out=deliver(map,[tr])
  assert.equal(out.outs.get(out.meta.tracks[0].overlay),preview)
  assert.equal(out.meta.tracks[0].review,1)
})
test('Empty drafts are absent, held cue text remains, and the map has no words',async()=>{
  const tr=parse('n.txt','00:42 Original message')
  const {outs,meta}=deliver(map,[tr])
  assert.equal(meta.tracks[0].draft,null)
  assert.equal(meta.tracks[0].overlay,null)
  assert.match(outs.get('01-n.review.csv'),/Original message/)
  assert.ok(!outs.get('edit-map.json').includes('Original'))
  const bytes=new Uint8Array(await bundle(outs).arrayBuffer())
  assert.deepEqual([...bytes.slice(-22,-18)],[80,75,5,6])
})
test('File names are portable, unique per input and short in UTF-8',()=>{
  const s=safeBase('../🌒'.repeat(120)+'\u202e/x.srt')
  assert.doesNotMatch(s,/[/:\\\u202e�]/u)
  assert.ok(Buffer.byteLength(s)<=210)
  const tr=parse('copy.txt','00:01 X')
  assert.equal(new Set(deliver(map,[tr,tr]).meta.tracks.map(t=>t.draft)).size,2)
})
test('Overlaps count ranges, not point markers or touching endpoints',()=>{
  const tr=parse('l.txt','0\t10\ta\n1\t2\tb\n2\t4\tc\n5\t5\td\n10\t11\te\n')
  assert.deepEqual([...collisions(tr.rows)],[0,1,2])
})

test('When a marker export has several clocks, use the file-relative frame label',()=>{
  const columns='Comment,Timecode Source,Timecode,Time In,Frame,Timecode In,Timecode Out,Duration'
  const markers=columns+'\nLower music,01:00:00:12,00:00:02:12,00:00:02,60,00:00:02:12,00:00:03:06,18'
  assert.throws(()=>parseTrack('notes.csv',markers),e=>e.tag==='fps')
  const t=parseTrack('notes.csv',markers,{fps:24})
  assert.deepEqual(t.cues,[{start:2500,end:3250,text:'Lower music'}])
})
