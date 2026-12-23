"""Build known recuts and lossy variants in an isolated working directory."""
from pathlib import Path
from subprocess import run, PIPE
import json,sys
ROOT = Path(sys.argv[1])
order = [7,0,1,6,14,18,5,10,3,2,17,12,7,15,16,13,8,4]
for group in ("clean","other"):
    samples = (ROOT / (group+".pcm")).read_bytes()
    rows = json.loads((ROOT / (group+".json")).read_text())
    takes = [samples[2*round(start*8000):2*round(end*8000)] for start,end,_ in rows]
    assert len(takes)==20 and sum(map(len,takes)) == len(samples)
    path=ROOT/(group+"-lossless.pcm")
    with path.open("xb") as f:
        for j in order:
            f.write(takes[j])
    for name,effects in (("mp3","volume=0.71"),
            ("filtered","highpass=f=160,acompressor=threshold=0.075:ratio=5:attack=5:release=50")):
        base=["ffmpeg","-n","-v","error","-nostdin"]
        target=ROOT / (group+"-"+name+".mp3")
        run([*base,"-f","s16le","-ac","1","-ar","8000","-i",path,
             "-af",effects,"-ar","44100","-codec:a","libmp3lame","-b:a","96k",target],check=True)
        run([*base,"-i",target,"-ac","1","-ar","8000","-f","s16le",target.with_suffix(".pcm")],check=True)
