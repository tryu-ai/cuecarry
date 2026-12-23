// Reuse CueCarry's local 32 ms Hann windows. One sample frame every 10 ms.
export const RATE=8000
const HOP=80, FFT=256, BAND=8
const edges=[3,7,12,18,27,39,56,81,113]
const windowFFT = Float64Array.from({length: FFT}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (FFT - 1)))
const cosFFT = Float64Array.from(windowFFT, (_, i) => Math.cos(-2 * Math.PI * i / FFT))
const sinFFT = Float64Array.from(windowFFT, (_, i) => Math.sin(-2 * Math.PI * i / FFT))
const reversed = Uint8Array.from(windowFFT, (_, i) => {
  let y = 0
  for (let k = 0; k < 8; k++) { y = 2 * y + (i & 1); i >>>= 1 }
  return y
})

export function spectrum(x) {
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
