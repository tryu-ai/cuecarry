import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { parseTrack } from '../src/tracks.mjs'
import { reverseMap, translator } from '../src/carry.mjs'

const cwd=fileURLToPath(new URL('../',import.meta.url))
const ffmpeg=(...args)=>spawnSync('ffmpeg',['-v','error','-n','-nostdin',...args],{cwd,encoding:'utf8'})
const missing=ffmpeg('-version').status!==0
function cli(expect,...args) {
  const cmd=spawnSync(process.execPath,['bin/cuecarry.mjs',...args],{cwd,encoding:'utf8'})
  assert.equal(cmd.status,expect,cmd.stderr||cmd.stdout)
  return expect===1?cmd.stderr:JSON.parse(cmd.stdout)
}
function folder(t) {
  const dir=mkdtempSync(join(tmpdir(),'cuecarry-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
test('A reverse map swaps both durations and tests for uniqueness again',()=>{
  const map={format:'cuecarry/1',old:5000,next:9000,segments:[
    {old:0,next:1500,length:3000,similarity:.99},
    {old:0,next:6000,length:3000,similarity:.9}
  ]}
  assert.deepEqual(reverseMap(reverseMap(map)),map)
  assert.equal(translator(reverseMap(map))({start:7200,end:7200}).status,'conflict')
})
test('CLI refuses missing files, unknown flags, reusing an output path and invalid fps',t=>{
  const d=folder(t)
  assert.match(cli(1,'run','before','after','notes','-o',d),/exists/)
  assert.ok(cli(1,'locate',join(d,'missing'),'40'))
  assert.ok(cli(1,'locate','here','00:02','--unknown'))
  assert.match(cli(1,'apply','here','notes','--fps','0','-o',d),/fps/)
})
test('End to end: three languages, two notes, no silent losses, map reuse and reverse lookup',{skip:missing},t=>{
  const d=folder(t),out=join(d,'drafts')
  const files=['beach.en.srt','beach.zh.srt','beach.es.vtt','notes.txt','notes.zh.txt'].map(s=>'example/'+s)
  const summary=cli(2,'run','example/before.mp3','example/after.mp3',...files,'-o',out,'--strict')
  const mapFile=join(out,'edit-map.json')
  assert.deepEqual(summary.tracks.map(s=>[s.ready,s.review]),[[7,1],[7,1],[7,1],[4,1],[4,1]])
  for(const [i,track] of summary.tracks.entries()){
    const path=join(out,track.draft)
    const draft=parseTrack(track.draft,readFileSync(path,'utf8'))
    const expected=i<3?[390,4240,7840,10910,14510,18120,21020]:[840,12710,15060,21550]
    assert.equal(draft.cues.length,expected.length)
    assert.ok(draft.cues.every((r,k)=>Math.abs(r.start-expected[k])<=3))
  }
  const applied=join(d,'again')
  cli(0,'apply',mapFile,...files,'-o',applied)
  assert.deepEqual(readFileSync(join(out,'summary.json')),readFileSync(join(applied,'summary.json')))
  for(const {draft} of summary.tracks)assert.deepEqual(readFileSync(join(out,draft)),readFileSync(join(applied,draft)))
  assert.ok(Math.abs(cli(0,'locate',mapFile,'00:18','--strict').start-840)<=2)
  assert.ok(Math.abs(cli(0,'locate',mapFile,'0.84','--reverse').start-18000)<=2)
  assert.equal(cli(2,'locate',mapFile,'00:07.500','--strict').start,null)
  assert.equal(cli(2,'locate',mapFile,'00:05','00:08','--strict').start,null)
  const reverse=join(d,'reverse')
  cli(0,'apply',mapFile,join(out,summary.tracks[0].draft),'--reverse','-o',reverse)
  assert.ok(existsSync(join(reverse,'edit-map.json')))
  assert.match(cli(1,'map','example/before.mp3','example/after.mp3','-o',mapFile),/exists/)
})
test('A video with 800 ms of picture before sound retains its delay',{skip:missing},t=>{
  const d=folder(t),video=join(d,'delayed.mp4'),dest=join(d,'map.json')
  const movie=ffmpeg('-f','lavfi','-i','color=c=black:s=120x72:r=25:d=30','-itsoffset','0.8',
    '-i','example/after.mp3','-c:v','mpeg4','-pix_fmt','yuv420p','-c:a','aac','-ar','48000',video)
  if (movie.status && /Unknown encoder|not found|No such filter/i.test(movie.stderr)){
    t.skip('Need FFmpeg color, MPEG-4 and AAC')
    return
  }
  assert.equal(movie.status,0,movie.stderr)
  cli(0,'map','example/before.mp3',video,'-o',dest)
  const r=cli(0,'locate',dest,'18')
  assert.ok(Math.abs(r.start-1640)<=25,JSON.stringify(r))
})
