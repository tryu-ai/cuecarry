// UTF-8 sidecars. Reject an unparsed row instead of losing a client note.
export const FPS = [23.976, 24, 25, 29.97, 30, 50, 59.94, 60]
const pad2 = n => String(n).padStart(2,'0')
export function clock(ms, sep = '.') {
  const t = Math.abs(Math.round(ms))
  return (ms < 0 ? '-' : '') + pad2(Math.floor(t / 3600000)) + ':' +
    pad2(Math.floor(t / 60000) % 60) + ':' + pad2(Math.floor(t / 1000) % 60) +
    sep + String(t % 1000).padStart(3,'0')
}
export function shortTime(t) {
  return clock(t).replace(/^00:/,'').replace(/\.000$/,'')
}
function bad(tag, ref) {
  throw Object.assign(new Error(tag + (ref === undefined ? '' : ' (' + ref + ')')), {tag, ref})
}
export function timecode(value, fps) {
  const text = String(value).trim()
  const frame = /^(\d{1,3}):([0-5]\d):([0-5]\d)([:;])(\d\d)$/.exec(text)
  if (frame) {
    if (!FPS.includes(fps)) bad('fps', text)
    const [,h,m,s,sep,f] = frame, base = Math.round(fps), mins = +h*60 + +m
    let count = (mins*60 + +s)*base + +f
    if (+f >= base) bad('timecode', text)
    if (sep === ';') {
      if (fps !== 29.97 && fps !== 59.94) bad('drop', text)
      const skip = fps === 29.97 ? 2 : 4
      if (mins % 10 && s === '00' && +f < skip) bad('drop', text)
      count -= skip * (mins - Math.floor(mins/10))
    }
    return Math.round(count * (fps === base ? 1000 : 1001) / base)
  }
  const match = /^(?:(?:(\d{1,3}):)?(\d{1,5}):)?(\d{1,6})(?:[.,](\d{1,6}))?$/.exec(text)
  if (!match) bad('timecode', text.slice(0,28))
  const [,hh,mm,ss,frac] = match
  if ((hh && +mm >= 60) || (mm && +ss >= 60)) bad('timecode', text)
  return Math.round(((+hh || 0)*3600 + (+mm || 0)*60 + +ss + Number('0.'+(frac||'0'))) * 1000)
}
function add(track, start, end, text, ref, extra = {}) {
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start ||
      end > 864000000 || text.length > 100000) bad('row',ref)
  track.cues.push({start, end, text, ...extra})
  if (track.cues.length > 50000) bad('tooMany')
}
function subtitles(track, body) {
  const vtt = track.kind === 'vtt'
  const blocks = body.trim().split(/\n(?:[ \t]*\n)+/)
  if (vtt) {
    if (!/^WEBVTT(?:\s|$)/.test(blocks[0]) || /-->|X-TIMESTAMP-MAP/.test(blocks[0])) bad('header')
    track.prefix = [blocks.shift()]
  }
  for (const [k,block] of blocks.entries()) {
    if (vtt && /^(?:NOTE|REGION|STYLE)(?:\s|$)/.test(block)) {
      if (block.includes('-->')) bad('block', k+1)
      track.prefix.push(block)
      continue
    }
    const lines = block.split('\n')
    const id = !lines[0].includes('-->') ? lines.shift() : ''
    const timing = /^\s*((?:\d{1,3}:)?\d{1,4}:\d\d[.,]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{1,4}:\d\d[.,]\d{1,3})([ \t].*)?$/.exec(lines.shift() || '')
    if (!timing || (!vtt && id && !/^\s*\d+\s*$/.test(id)) || !lines.length ||
        lines.some(l => /^\s*[\d:.,]+\s*-->/.test(l))) bad('block', k+1)
    const start = timecode(timing[1]), end = timecode(timing[2]), text = lines.join('\n')
    if (start >= end || !text.trim()) bad('block', k+1)
    if (vtt && /<(\d+:)?\d+:\d+[.,]\d+>/.test(text)) bad('inline',k+1)
    add(track, start, end, text, k+1, {id, settings:timing[3] || ''})
  }
}

export function table(text, sep = ',') {
  const rows = []
  let row = [], cell = '', quoted = false, closed = false
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quoted) {
      if (c !== '"') { cell += c; continue }
      if (text[i+1] === '"') { cell += '"'; i++; continue }
      quoted = false; closed = true
    } else if (c === sep || c === '\n') {
      row.push(cell)
      if (c === '\n') {
        if (row.some(s => s.trim().length)) rows.push(row)
        row = []
      }
      cell = ''; closed = false
      if (row.length > 100 || rows.length > 50001) bad('tooMany')
    } else if (closed) {
      if (!/\s/.test(c)) bad('csv',rows.length+1)
    } else if (c === '"' && !cell) quoted = true
    else cell += c
  }
  if (quoted) bad('csv',rows.length+1)
  return rows
}
function notesCSV(track, body, fps, zero) {
  const columns = body.split('\n',1)[0]
  const sep = columns.includes('\t') ? '\t' : columns.includes(',') ? ',' : ';'
  const data = table(body, sep)
  const headers = (data.shift() || []).map(s => s.toLowerCase().replace(/[\s_().-]+/g,''))
  const find = keys => keys.map(k => headers.indexOf(k)).find(i => i >= 0)
  const st = find(['timecodein','starttimecode','timecode','timestamp','starttime','start','in','time','position','seconds','时间码','时间','开始'])
  const en = find(['timecodeout','endtimecode','endtime','end','out','结束'])
  const du = find(['duration','length','时长'])
  const msg = find(['comment','comments','commenttext','note','notes','text','description','markername','name','title','批注','备注','内容'])
  if (st === undefined || msg === undefined) bad('columns')
  for (const [i, row] of data.entries()) {
    if (row.length !== headers.length) bad('csv',i+2)
    const start = timecode(row[st],fps) - zero
    const end = row[en]?.trim() ? timecode(row[en],fps) - zero :
                row[du]?.trim() ? start + timecode(row[du],fps) : start
    add(track, start, end, row[msg],i+2)
  }
}
function notesTXT(track, body, fps, zero) {
  for (const [k, line] of body.split('\n').entries()) {
    if (!line.trim()) continue
    const label = /^(\d+(?:[.,]\d+)?)\t(\d+(?:[.,]\d+)?)(?:\t(.*))?$/.exec(line)
    if (label) {
      if (track.kind === 'txt' && track.cues.length) bad('row',k+1)
      track.kind = 'labels'
      add(track,timecode(label[1])-zero,timecode(label[2])-zero,label[3]||'',k+1)
    } else {
      const m = /^\s*[\[(]?(\d+(?::\d+){1,3}(?:[.,;]\d+)?)[\])]?(?:\s+(?:[-–—|]\s+)?(.*))?\s*$/.exec(line)
      if (!m || track.kind === 'labels') bad('row',k+1)
      const start = timecode(m[1],fps)-zero
      add(track,start,start,m[2]||'',k+1)
    }
  }
}

export function parseTrack(name, text, options = {}) {
  if (typeof text !== 'string' || text.length > 6000000 || text.includes('\0')) bad('text')
  const body = text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/^\n+|\n+$/g,'')
  const ext = name.toLowerCase().split('.').pop()
  const kind = /^WEBVTT(?:\s|$)/.test(body) ? 'vtt' :
      ['csv','tsv'].includes(ext) ? 'csv' :
      /\d[.,]\d+\s*-->\s*\d/.test(body) ? 'srt' :
      (['srt','vtt','txt'].includes(ext) ? ext : 'txt')
  const track = {name, kind, cues:[]}
  const zero = timecode(options.origin ?? '0', options.fps)
  if (kind === 'vtt' || kind === 'srt') subtitles(track,body)
  if (kind === 'csv') notesCSV(track,body,options.fps,zero)
  if (kind === 'txt') notesTXT(track,body,options.fps,zero)
  if (!track.cues.length) bad('empty')
  return track
}

// Prevent a spreadsheet program from interpreting pasted user text as a formula.
export function cell(value) {
  let x = String(value ?? '')
  if (/^[\s\uFEFF]*[=+@\-＝＋＠－]/.test(x) || /^[\t\n\r]/.test(x)) x = "'" + x
  return '"' + x.replace(/"/g,'""') + '"'
}
export function csv(rows) {
  return '\uFEFF'+rows.map(fields=>fields.map(cell).join(',')).join('\r\n')+'\r\n'
}
export function exportTrack(track, sorted) {
  const format = track.kind
  if (format === 'csv') return csv([['Start','End','Comment'], ...sorted.map(row=>
    [clock(row.start),clock(row.end),row.cue.text])])
  if (format === 'labels') return sorted.map(r=>
    [(r.start/1000).toFixed(6),(r.end/1000).toFixed(6),r.cue.text.replace(/[\n\t]/g,' ')].join('\t')+'\n').join('')
  if (format === 'txt') return sorted.map(r=>clock(r.start)+'  '+r.cue.text.replace(/\n/g,' ')+'\n').join('')
  const vtt = format === 'vtt', sep = vtt ? '.' : ','
  const blocks = sorted.map(({start,end,cue},i)=>{
    const id = vtt ? (cue.id ? cue.id+'\n' : '') : (i+1)+'\n'
    return id+clock(start,sep)+' --> '+clock(end,sep)+(cue.settings||'')+'\n'+cue.text
  })
  return (vtt ? track.prefix.join('\n\n')+'\n\n' : '')+blocks.join('\n\n')+'\n'
}
export function reviewCSV(rows,original=[]) {
  return csv([['Source row','Old start','Old end','New start','New end','Status','Text','Choices','Original text'],
    ...rows.map(r=>[r.index+1, r.status === 'added'?'':clock(r.cue.start), r.status === 'added'?'':clock(r.cue.end),
      r.start===null?'':clock(r.start), r.end===null?'':clock(r.end),r.status,r.cue.text,
      r.options.map(s=>clock(s.start)).join(' | '),r.status==='added'?'':original[r.index]?.text??r.cue.text])])
}
