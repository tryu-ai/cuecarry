// CueCarry. All positions inside the matcher are 8 kHz mono PCM sample indices.
// Each short-lived index votes on *relative offsets*. We never compare words.
export const RATE = 8000
const HOP = 80, FFT = 256, BAND = 12, STRIDE = 160, EDGE = 21
const KEYS = 5, BITS = 18, SIZE = 1 << BITS
const edges = [2, 5, 8, 12, 16, 22, 29, 38, 49, 63, 80, 101, 121]
const windowFFT = Float64Array.from({length: FFT}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (FFT - 1)))
const cosFFT = Float64Array.from(windowFFT, (_, i) => Math.cos(-2 * Math.PI * i / FFT))
const sinFFT = Float64Array.from(windowFFT, (_, i) => Math.sin(-2 * Math.PI * i / FFT))
const reversed = Uint8Array.from(windowFFT, (_, i) => {
  let y = 0
  for (let k = 0; k < 8; k++) { y = 2 * y + (i & 1); i >>>= 1 }
  return y
})

function spectrum(x) {
  const count = Math.max(0, 1 + Math.floor((x.length - FFT) / HOP))
  const features = new Float32Array(count * BAND), loud = new Uint8Array(count)
  const re = new Float64Array(FFT), im = new Float64Array(FFT)
  for (let i = 0; i < count; i++) {
    const offset = i * HOP
    let peak = 0
    for (let k = 0; k < FFT; k++) {
      const v = x[offset + k]
      peak = Math.max(peak, Math.abs(v))
      re[reversed[k]] = v * windowFFT[k]
    }
    if (peak < 12) continue
    loud[i] = 1
    im.fill(0)
    for (let half = 1; half < FFT; half *= 2) {
      const step = FFT / (2 * half)
      for (let b = 0; b < FFT; b += 2 * half) {
        for (let t = 0; t < half; t++) {
          const l = b + t, r = l + half, w = t * step
          const u = re[r] * cosFFT[w] - im[r] * sinFFT[w]
          const v = im[r] * cosFFT[w] + re[r] * sinFFT[w]
          re[r] = re[l] - u; im[r] = im[l] - v
          re[l] += u; im[l] += v
        }
      }
    }
    for (let j = 0; j < BAND; j++) {
      let e = 0
      for (let k = edges[j]; k < edges[j + 1]; k++) e += re[k] ** 2 + im[k] ** 2
      features[i * BAND + j] = Math.log1p(e / (edges[j + 1] - edges[j]))
    }
  }
  return {features, loud, count}
}

// Compare the energy in one band at two moments. Relative energy tolerates
// different mastering levels and fixed EQ. Multiple masks support lossy audio.
function maskOffsets() {
  const pairs = []
  let seed = 7531
  function next(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * n)
  }
  for (let k = 0; k < BITS * KEYS; k++) {
    const channel = next(BAND), width = next(22) + 4
    const a = next(42 - width) - 20
    pairs.push(a * BAND + channel, (a + width) * BAND + channel)
  }
  return Int16Array.from(pairs)
}
const pairs = maskOffsets()
function signature(features, row, mask) {
  let key = 0
  const start = mask * BITS * 2
  for (let a = start; a < start + 2 * BITS; a += 2)
    key = (key << 1) + (features[row + pairs[a]] > features[row + pairs[a + 1]] ? 1 : 0)
  return mask * SIZE + key
}

function indexTrack({features, loud, count}) {
  const head = new Int32Array(SIZE * KEYS).fill(-1)
  const next = new Int32Array(count * KEYS)
  const hits = new Uint8Array(SIZE * KEYS)
  for (let i = EDGE; i < count - EDGE; i++) {
    if (!loud[i]) continue
    for (let k = 0; k < KEYS; k++) {
      const key = signature(features, i * BAND, k)
      if (hits[key] < 255) hits[key]++
      next[i * KEYS + k] = head[key]
      head[key] = i
    }
  }
  return {head, next, hits}
}

// Normalised correlation. A silence cannot locate a cut, even if it is exact.
function correlation(x, y, i, d, length, step = 1) {
  let xx = 0, yy = 0, xy = 0, u = 0, v = 0
  for (let k = i; k < i + length; k += step) {
    const a = x[k], b = y[k + d]
    xx += a * a; yy += b * b; xy += a * b; u += a; v += b
  }
  const n = Math.ceil(length / step)
  xx -= u * u / n; yy -= v * v / n
  if (xx < 324 * n && yy < 324 * n) return 0
  if (Math.min(xx, yy) < 16 * n) return -1
  return Math.abs(xy - u * v / n) / Math.sqrt(xx * yy)
}

function fineOffset(x, y, i, coarse) {
  const length = 640
  const center = i - length / 2
  if (center < 0 || center + length > x.length) return null
  let score = .62, at = null
  const lower = Math.max(-center, coarse - HOP * 1.6)
  const upper = Math.min(y.length - center - length, coarse + HOP * 1.6)
  for (let d = lower; d <= upper; d++) {
    const c = correlation(x, y, center, d, length, 4)
    if (c > score) { at = d; score = c }
  }
  if (at === null || correlation(x, y, center, at, length) < .65) return null
  return at
}

// Matching speech after bass roll-off is easier in the middle of the spectrum.
// The same symmetric FIR on each side preserves their relative sample offset.
function emphasize(x) {
  const v = new Int16Array(x.length)
  for (let i = 3; i < x.length - 3; i++) {
    const y = x[i-3] + 2*x[i-2] - x[i-1] - 4*x[i] - x[i+1] + 2*x[i+2] + x[i+3]
    v[i] = Math.max(-32767, Math.min(32767, y * .25))
  }
  return v
}

// Grow a verified offset over contiguous audio, stopping on mismatches.
// Store how much audio actually agreed, independently of the covered span.
function grow(x, y, seed, shift, rawX, rawY) {
  let first = Infinity, last = -1, checks = 0, sum = 0
  for (const sign of [-1, 1]) {
    const step = sign * STRIDE
    let blank = 0, bad = 0
    for (let i = sign === 1 ? seed : seed - STRIDE;
         i >= 0 && i + shift >= 0 && i + STRIDE <= x.length && i + shift + STRIDE <= y.length;
         i += step) {
      let score = correlation(x, y, i, shift, STRIDE)
      // Quiet vowels can survive in the raw signal after their high frequencies fade.
      if (score === 0) {
        const raw = correlation(rawX, rawY, i, shift, STRIDE)
        if (raw >= .80) score = raw
      }
      if (score >= .64) {
        blank = bad = 0
        first = Math.min(first, i); last = Math.max(last, i + STRIDE)
        sum += score; checks++
      } else {
        blank++
        // Leave a short subtitle handle in shared quiet at either end.
        if (!bad && score === 0 && blank <= 15 && last >= 0) {
          first = Math.min(first, i); last = Math.max(last, i + STRIDE)
        }
        if (score !== 0) bad++
        if (blank > 46 || bad > 4) break
      }
    }
  }
  if (checks < 22 || sum / checks < .805 || last - first < 5600) return null
  return {first, last, shift, score: sum / checks, checks}
}

function discover(x, y, old, index, targetFrames, tick, rawX, rawY) {
  const {features, loud, count} = old
  const {head, next, hits} = index
  const acc = new Uint16Array(targetFrames + count + 6)
  const anchor = new Int32Array(acc.length)
  const seen = new Map(), spans = []
  const origin = count + 2
  const touched = []
  for (let start = EDGE; start < count - EDGE; start += 48) {
    if ((start - EDGE) % 1200 === 0) tick(.48 + .5 * (start / count))
    const last = Math.min(count - EDGE, start + 48)
    for (let i = start; i < last; i += 4) {
      if (!loud[i]) continue
      for (let m = 0; m < KEYS; m++) {
        const key = signature(features, i * BAND, m)
        if (hits[key] > 36) continue
        for (let j = head[key]; j !== -1; j = next[j * KEYS + m]) {
          const q = origin + j - i
          if (acc[q]++ === 0) touched.push(q)
          anchor[q] = i
        }
      }
    }
    const candidates = []
    for (const q of touched) {
      if (acc[q] < 2 || acc[q] <= acc[q - 1] || acc[q] < acc[q + 1]) continue
      const votes = acc[q] + acc[q - 1] + acc[q + 1]
      if (votes >= 4) candidates.push({q, votes})
    }
    candidates.sort((a, b) => b.votes - a.votes)
    for (const {q} of candidates.slice(0, 20)) {
      const center = anchor[q] * HOP + FFT / 2
      const known = seen.get(q)
      if (known && known.first <= center && center <= known.last) continue
      const rough = (q - origin) * HOP
      const shift = fineOffset(x, y, center, rough)
      if (shift === null) continue
      const piece = grow(x, y, center, shift, rawX, rawY)
      if (!piece) continue
      spans.push(piece)
      for (let k = q - 1; k <= q + 1; k++) seen.set(k, piece)
    }
    for (const q of touched) acc[q] = 0
    touched.length = 0
  }
  return spans
}

function mergeSpans(spans) {
  const byOffset = spans.sort((a,b) => a.shift - b.shift || a.first - b.first)
  const merged = []
  for (const p of byOffset) {
    const prev = merged.at(-1)
    if (prev && Math.abs(prev.shift - p.shift) <= 2 &&
        prev.last >= p.first && prev.first <= p.last) {
      prev.last = Math.max(prev.last, p.last)
      prev.first = Math.min(prev.first, p.first)
      if (prev.checks < p.checks) {
        prev.checks = p.checks; prev.score = p.score; prev.shift = p.shift
      }
    } else merged.push({...p})
  }
  return merged.sort((a,b) => a.first - b.first || a.shift - b.shift)
}

// A sound reused inside two intact scenes can connect the wrong scenes.
// Drop that cross-link only when BOTH occurrences already have matching
// audio that includes a full second of additional context on at least one
// flank. A new copy or a deleted original lacks it on one timeline.
function inContext(segments) {
  if (segments.length < 2) return segments
  function surrounded(side) {
    const sorted = segments.slice().sort((a,b) => a[side] - b[side] || b.length - a.length)
    const inside = new Set()
    let i = 0, earlierEnd = 0, far = 0
    for (const span of sorted) {
      while (i < sorted.length && sorted[i][side] <= span[side] - 1000) {
        const left = sorted[i++]
        earlierEnd = Math.max(earlierEnd, left[side] + left.length)
      }
      const end = span[side] + span.length
      if (earlierEnd >= end || far >= end + 1000) inside.add(span)
      far = Math.max(far, end)
    }
    return inside
  }
  const before = surrounded('old'), after = surrounded('next')
  return segments.filter(p => !before.has(p) || !after.has(p))
}

export function uncovered(map, side, minGap = 850) {
  const clips = map.segments.map(s => [s[side], s[side] + s.length]).sort((a, b) => a[0] - b[0])
  const out = []
  let n = 0
  for (const [start, end] of [...clips, [map[side], map[side]]]) {
    if (start - n >= minGap) out.push({start: n, end: start})
    n = Math.max(n, end)
  }
  return out
}

// Returns a reusable edit map in milliseconds. No file paths, voices or cue text.
export function align(x, y, tick = () => {}) {
  for (const track of [x,y]) {
    if (!(track instanceof Int16Array)) throw new TypeError('Expected 8 kHz mono Int16Array')
    if (track.length < RATE) throw new RangeError('Audio must last at least one second')
  }
  tick(.02)
  const before = spectrum(x)
  tick(.20)
  const after = spectrum(y)
  tick(.39)
  const index = indexTrack(after)
  tick(.48)
  const pieces = mergeSpans(discover(emphasize(x), emphasize(y), before, index, after.count, tick, x, y))
  const ms = n => Math.round(n * 1000 / RATE)
  const segments = pieces.map(p => ({
    old: ms(p.first), next: ms(p.first + p.shift), length: ms(p.last - p.first),
    similarity: Math.round(1000 * p.score) / 1000
  }))
  tick(1)
  return {format: 'cuecarry/1', old: ms(x.length), next: ms(y.length), segments: inContext(segments)}
}
