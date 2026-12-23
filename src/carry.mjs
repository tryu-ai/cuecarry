// Mapping decisions are intentionally independent of the wording or language.
// A cue has one outcome. No rounding to the "closest" surviving sentence.
export const AUTO = new Set(['kept', 'moved'])
export const INCLUDED = new Set([...AUTO, 'set', 'added'])

export function checkMap(map) {
  const positive = ms => Number.isSafeInteger(ms) && ms > 0 && ms <= 864000000
  if (map?.format !== 'cuecarry/1' || !positive(map.old) || !positive(map.next) ||
      !Array.isArray(map.segments) || map.segments.length > 150000)
    throw new Error('Invalid edit map')
  for (const p of map.segments) {
    if (!p || !positive(p.length) || !Number.isFinite(p.similarity) || p.similarity < 0 || p.similarity > 1)
      throw new Error('Invalid edit span')
    for (const k of ['old', 'next']) {
      if (!Number.isSafeInteger(p[k]) || p[k] < 0 || p[k] + p.length > map[k])
        throw new Error('Span outside recording')
    }
  }
  return map
}

// Query from the recut into the older recording without decoding again.
export function reverseMap(map) {
  checkMap(map)
  return {
    format:map.format, old:map.next, next:map.old,
    segments:map.segments.map(s=>({old:s.next,next:s.old,length:s.length,similarity:s.similarity}))
  }
}

function intervals(rows, side) {
  const byStart = rows.slice().sort((a,b) => a[side] - b[side])
  let last = 0
  const far = byStart.map(p => last = Math.max(last, p[side] + p.length))
  return (start, end) => {
    let i = 0, j = byStart.length
    while (i < j) {
      const m = (i + j) >>> 1
      if (far[m] <= start) i = m + 1
      else j = m
    }
    const found = []
    for (; i < byStart.length && byStart[i][side] < end; i++) {
      const p = byStart[i]
      if (p[side] + p.length > start) found.push(p)
    }
    return found
  }
}

export function translator(map, kind = '') {
  checkMap(map)
  const captions = kind === 'vtt' || kind === 'srt'
  const ids = new Map(map.segments.map((seg, i) => [seg, i]))
  const onOld = intervals(map.segments, 'old')
  const onNew = intervals(map.segments, 'next')
  const delta = p => p.next - p.old
  const covers = (p, start, end) =>
    (p.old <= start || (start === 0 && p.old <= 20)) &&
    (p.old + p.length >= end || (end === map.old && p.old + p.length >= end - 20))
  return function translate(cue) {
    const {start, end} = cue
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end < start)
      throw new Error('Invalid cue position')
    const hold = (status, options = []) => ({status, start: null, end: null, options})
    if (end > map.old || start >= map.old) return hold('outside')
    const to = Math.max(end, start + 1)
    const nearby = onOld(Math.max(start - 20, 0), to + 20)
    if (!nearby.length) return hold('unmatched')
    const candidates = [], almost = []
    for (const p of nearby) {
      const t = start + delta(p), u = end + delta(p)
      if (t < 0 || u > map.next || t >= map.next) continue
      // A 20 ms analysis step can stop just short of a caption boundary.
      // Offer the whole line to play. It still needs an explicit choice.
      const full = covers(p, start, to)
      if (!full && (!captions || end-start < 1000 ||
          p.old > start+20 || p.old+p.length < end-20)) continue
      const list = full ? candidates : almost
      if (list.length >= 20 || list.some(c => Math.abs(c.start - t) < 22)) continue
      list.push({start:t, end:u, segment:ids.get(p)})
      if (candidates.length === 20) break
    }
    candidates.sort((a,b) => a.start - b.start)
    if (!candidates.length) return hold('edge', almost.sort((a,b) => a.start - b.start))
    if (candidates.length > 1) return hold('multiple', candidates)
    const hit = candidates[0], shift = hit.start - start
    // A second plausible cut can start half way through a long cue.
    // Check both directions: a duplicated line may also have been removed.
    const competing = (p, side, a, b) => Math.abs(shift - delta(p)) >= 22 &&
      Math.min(p[side] + p.length,b) - Math.max(p[side],a) > Math.min(85,(b-a)/4)
    if (nearby.some(p => competing(p, 'old', start, to)) ||
        onNew(hit.start, to + shift).some(p => competing(p, 'next', hit.start, to + shift)))
      return hold('conflict', candidates)
    return {...hit, status:shift === 0 ? 'kept' : 'moved', options:candidates}
  }
}

export function allRows(map, cues, kind) {
  const translate = translator(map, kind)
  return cues.map((cue, index) => ({index, cue, ...translate(cue)}))
}

export function placed(rows) {
  return rows.filter(r => INCLUDED.has(r.status)).sort((a,b) => a.start - b.start || a.index - b.index)
}

export function counts(rows) {
  const result = {total: rows.length, ready: 0, review: 0, skipped: 0, statuses:{}}
  for (const row of rows) {
    if (INCLUDED.has(row.status)) result.ready++
    else if (row.status==='skipped') result.skipped++
    else result.review++
    result.statuses[row.status] = (result.statuses[row.status] || 0) + 1
  }
  return result
}

// Translations can have different cue counts. Only an exact, unambiguous
// interval on the original timeline identifies a companion subtitle.
export function siblingIndex(track, cue) {
  if (!cue || (track?.kind !== 'srt' && track?.kind !== 'vtt')) return -1
  let at = -1
  for (let i = 0; i < track.cues.length; i++) {
    const candidate = track.cues[i]
    if (candidate.start !== cue.start || candidate.end !== cue.end) continue
    if (at !== -1) return -1
    at = i
  }
  return at
}

export function openSiblings(tracks, active, row) {
  if (!row || INCLUDED.has(row.status) || row.status === 'skipped' ||
      siblingIndex(active, row.cue) !== row.index) return []
  const siblings = []
  for (const track of tracks) {
    if (track === active) continue
    const index = siblingIndex(track, row.cue)
    if (index < 0) continue
    const before = track.rows[index]
    if (before.status === row.status) siblings.push({track, before})
  }
  return siblings
}
