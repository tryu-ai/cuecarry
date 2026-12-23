"""Independent corroboration, not ground truth. Timings in ms. No network.
Usage: python level_check.py from.mp3 to.mp3 grid.json > levels.json
Grid columns: at, prediction, status. For each sample, search the full
destination for a four-second envelope, centered on at, over a 20 ms grid.
"""
from collections import Counter
import json
import subprocess
import sys
import numpy as np

def envelope(audio):
    raw = subprocess.run([
        "ffmpeg", "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe",
        "-i", audio, "-map", "0:a:0", "-vn", "-ac", "1", "-ar", "12000",
        "-f", "s16le", "pipe:1"
    ], stdout=subprocess.PIPE, check=True).stdout
    pcm = np.frombuffer(raw, dtype="<i2")
    samples = pcm[:pcm.size//240*240].reshape(-1, 240)
    energy = np.einsum("ij,ij->i", samples, samples, dtype=np.float64)
    return np.log1p(energy / 240)

def rolling(data, width):
    acc = np.concatenate(([0.], data.cumsum()))
    return acc[width:] - acc[:-width]

def check(first, second, grid):
    x, y = envelope(first), envelope(second)
    n = 200
    scale = np.sqrt(np.maximum(rolling(y*y,n)-rolling(y,n)**2/n,0))
    scale[scale<1e-6] = np.inf
    rows=[]
    for item in grid:
        i = round(item["at"]/20)
        clip = x[i-100:i+100]
        if len(clip) != n:
            rows.append(dict(item, result="too_short"))
            continue
        a = clip-clip.mean()
        scores = np.correlate(y, a / max(1e-6, np.linalg.norm(a)), "valid") / scale
        j = int(scores.argmax())
        best = (j+100)*20
        top = float(scores[j])
        pred = item["prediction"]
        if pred is not None:
            delta = best-pred
            result = "supported" if abs(delta)<=100 and top>.8 else "not_supported"
        else:
            delta = None
            result = "held_high" if top>.8 else "held_low"
        rows.append(dict(item, result=result, level_peak=best, corr=round(top,5), delta=delta))
    return dict(n=len(grid), counts=Counter(r["result"] for r in rows), rows=rows)

if __name__ == "__main__":
    with open(sys.argv[3],encoding="utf-8") as stream:
        print(json.dumps(check(sys.argv[1], sys.argv[2], json.load(stream)), indent=2))
