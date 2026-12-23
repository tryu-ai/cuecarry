import {counts, placed} from './carry.mjs'
import {clock, exportTrack, reviewCSV, csv} from './tracks.mjs'
import {uncovered} from './match.mjs'

export function safeBase(name) {
  const stem = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|\x00-\x1f\x7f\u202A-\u202E\u2066-\u2069]/g, '_')
  let base = ''
  // Keep exported names under the 255-byte limit, even with CJK or emoji.
  let length = 0
  const encode = new TextEncoder()
  for(const char of stem){
    length += encode.encode(char).length
    if(length>210) break
    base += char
  }
  return base.replace(/^[\s.]+|[\s.]+$/g, '') || 'track'
}
export function stem(track, index) {
  return String(index+1).padStart(2,'0') + '-' + safeBase(track.name)
}
export function extension(track) {
  return track.kind === 'labels' ? 'txt' : track.kind
}
export function collisions(rows) {
  const overlap = new Set()
  let top = null
  for (const r of placed(rows)) {
    if (r.start === r.end) continue
    if (top && r.start < top.end) { overlap.add(top.index); overlap.add(r.index) }
    if (!top || top.end < r.end) top = r
  }
  return overlap
}
export function isNotes(track) {
  return ['txt','csv','labels'].includes(track.kind)
}

// A temporary subtitle track for reviewing notes on top of a cut.
// The actual note file keeps the original text, point/range and precision.
// Coalesce simultaneous comments. End the display at the next group.
export function noteOverlay(rows, duration) {
  const groups=[]
  for(const r of placed(rows)) {
    let group=groups.at(-1)
    if(!group || group.start!==r.start) {
      if(group) group.end=Math.min(group.end,r.start)
      group={start:r.start, end:Math.min(duration,r.start+3000), lines:[]}
      groups.push(group)
    }
    const id=r.status==='added'?'+':'#'+(r.index+1)
    const text=r.cue.text.replace(/\s+/g,' ').trim()
      .replaceAll('<','＜').replaceAll('>','＞').replaceAll('{','｛').replaceAll('}','｝')
    group.lines.push('['+id+'] '+text)
  }
  return exportTrack({kind:'srt'},groups.map(({start,end,lines})=>({
    start,end,cue:{text:lines.join('\n')}
  })))
}

export function deliver(map, tracks) {
  const outs = new Map()
  const meta = {format:'cuecarry-report/1', tracks:[]}
  for (const [idx,track] of tracks.entries()) {
    const key = stem(track, idx)
    const rows = placed(track.rows)
    const stats = counts(track.rows)
    const name = key + '.draft.' + extension(track)
    if (rows.length) outs.set(name, exportTrack(track,rows))
    outs.set(key+'.review.csv', reviewCSV(track.rows,track.cues))
    const overlay = isNotes(track) && rows.length ? key + '.review-only.srt' : null
    if (overlay) outs.set(overlay, noteOverlay(track.rows,map.next))
    meta.tracks.push({input:track.name, draft:rows.length ? name : null, overlay, ...stats,
      overlappingRows:[...collisions(track.rows)].map(i=>i+1)})
  }
  const need = uncovered(map,'next')
  outs.set('check-new-audio.csv',csv([['Start','End'],...need.map(n=>[clock(n.start),clock(n.end)])]))
  outs.set('edit-map.json',JSON.stringify(map,null,2)+'\n')
  meta.checkNewAudio = need
  outs.set('summary.json',JSON.stringify(meta,null,2)+'\n')
  return {outs, meta}
}

// Store uncompressed UTF-8 sidecars. No audio, footage, remote dependencies or ZIP64.
const crcTable = Uint32Array.from({length:256},(_,i)=>{
  for(let k=0;k<8;k++) i = i&1 ? 0xedb88320^(i>>>1) : i>>>1
  return i
})
function crc32(bytes) {
  let z = 0xffffffff
  for(const b of bytes) z = crcTable[(z^b)&255] ^ (z>>>8)
  return (z ^ 0xffffffff) >>> 0
}
export function bundle(outs) {
  const encode = new TextEncoder(), headers = [], data = []
  let offset=0, size=0
  function numbers(...list) {
    const buf=[]
    for(const [num,bytes=2] of list)
      for(let i=0;i<bytes;i++) buf.push(num >>> (8*i) & 255)
    return Uint8Array.from(buf)
  }
  for (const [name,content] of outs) {
    const id=encode.encode(name), raw=encode.encode(content)
    const fields=[[20],[0x800],[0],[0],[0x21],[crc32(raw),4],[raw.length,4],[raw.length,4],[id.length],[0]]
    const start=numbers([0x04034b50,4],...fields)
    data.push(start,id,raw)
    const central=numbers([0x02014b50,4],[20],...fields,[0],[0],[0],[0,4],[offset,4])
    headers.push(central,id)
    size+=central.length+id.length
    offset+=start.length+id.length+raw.length
    if(offset>512*1024*1024 || outs.size>65000 || id.length>1024) throw Error('Too many files')
  }
  return new Blob([...data,...headers,numbers([0x06054b50,4],[0],[0],[outs.size],[outs.size],[size,4],[offset,4],[0])],
                  {type:'application/zip'})
}
