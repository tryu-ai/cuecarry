"""Post-hoc comparison. Search a half-second waveform against all samples
of the other cut at 2 kHz, with no candidate times or edit map as input.
The reported agreement is acoustic corroboration, not human labels.
"""
import json
import subprocess
import sys
from collections import Counter
import numpy as np

RATE = 2000
WIDTH = 1000
NFFT = 65536

def mono(file):
    raw = subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe",
        "-i", file, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", str(RATE), "-f", "s16le", "pipe:1"
    ], stdout=subprocess.PIPE, check=True).stdout
    return np.frombuffer(raw, dtype="<i2")

def search(x, y, times):
    clips = np.array([x[i:i+WIDTH] for i in times], dtype=np.float64)
    clips -= clips.mean(axis=1, keepdims=True)
    scale = np.linalg.norm(clips,axis=1,keepdims=True)
    clips /= np.maximum(1,scale)
    queries = np.conj(np.fft.rfft(clips.astype(np.float32), n=NFFT, axis=1))
    peaks = np.full(len(times), -1.)
    locs = np.zeros(len(times), dtype=int)
    for base in range(0,len(y)-WIDTH+1,NFFT-WIDTH+1):
        z = y[base:base+NFFT].astype(np.float64)
        n = len(z)-WIDTH+1
        s = np.concatenate(([0.], z.cumsum()))
        v = np.concatenate(([0.], (z*z).cumsum()))
        norm = np.sqrt(np.maximum(0, v[WIDTH:]-v[:-WIDTH]-(s[WIDTH:]-s[:-WIDTH])**2/WIDTH))
        norm[norm < 2*np.sqrt(WIDTH)] = np.inf
        spectrum = np.fft.rfft(z.astype(np.float32), n=NFFT)
        for j in range(0,len(times),8):
            part = slice(j,j+8)
            scores = np.fft.irfft(queries[part]*spectrum,n=NFFT,axis=1)[:,:n]
            scores /= norm.astype(scores.dtype)
            at = scores.argmax(axis=1)
            vals = scores[np.arange(len(at)),at]
            locs[part] = np.where(vals>peaks[part],at+base,locs[part])
            peaks[part] = np.maximum(peaks[part],vals)
    return [(int(i)*1000/RATE, float(c)) for i,c in zip(locs,peaks)]

if __name__ == "__main__":
    with open(sys.argv[3],encoding="utf-8") as stream:
        grid = json.load(stream)
    hits = search(mono(sys.argv[1]), mono(sys.argv[2]), [r["at"]*RATE//1000 for r in grid])
    counts = Counter()
    rows = []
    for item, (stamp,score) in zip(grid,hits):
        t = item["prediction"]
        if t is None:
            result = "held_high" if score > .70 else "held_low"
        else:
            result = "supported" if score > .70 and abs(stamp-t)<=10 else "not_supported"
        counts[result]+=1
        rows.append(dict(item, wave_peak=stamp, corr=round(score,6), result=result))
    print(json.dumps(dict(n=len(grid),counts=counts,rows=rows),indent=2))
