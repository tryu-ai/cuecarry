"""Optional: download the two LibriSpeech samples and make 8 kHz mono PCM.
Python 3.10+, pyarrow and ffmpeg. Use a fresh directory outside the repo.
LibriSpeech: V. Panayotov et al., CC BY 4.0. See README.md for attribution.
"""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.request import urlopen
import pyarrow.parquet as pq

SOURCE = ("https://huggingface.co/datasets/sanchit-gandhi/librispeech_asr_dummy/"
          "resolve/0ecd59e6c3eb60bae5e124ec827f60d5f8e2a2d1/data/")
INPUTS = {
    "clean": ("test.clean-00000-of-00001-f9b7d4171ec2790c.parquet", 3184656,
              "a6fa5da4f5d77d07b8d504a4ceb2785a43d81d9f40478a6e1cd16828b780b2fe"),
    "other": ("test.other-00000-of-00001-8c8cf4aa8ad73042.parquet", 1893113,
              "3d06b56e2701fa5036555cc677a0bbe07b521d04d4c3e333f4a75f4d4b675b7b")
}

def prepare(root, name):
    file, size, digest = INPUTS[name]
    saved = root / (name+".parquet")
    if saved.exists():
        data = saved.read_bytes()
    else:
        with urlopen(SOURCE + file, timeout=60) as response:
            data = response.read(size+1)
    if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected corpus: " + name)
    if not saved.exists():
        with saved.open("xb") as f:
            f.write(data)
    rows = pq.read_table(saved).to_pylist()
    if len(rows) != 20:
        raise ValueError("Expected 20 utterances")
    chunks, boundaries = [], []
    n = 0
    for r in rows:
        result = subprocess.run([
            "ffmpeg", "-v", "error", "-nostdin", "-protocol_whitelist", "pipe",
            "-i", "pipe:0", "-ac", "1", "-ar", "8000", "-f", "s16le", "pipe:1"
        ], input=r["audio"]["bytes"], stdout=subprocess.PIPE, check=True)
        t = n + len(result.stdout)//2
        chunks.append(result.stdout)
        boundaries.append([n/8000, t/8000, str(r.get("id", ""))])
        n = t
    raw = b"".join(chunks)
    with (root / (name+".pcm")).open("xb") as f:
        f.write(raw)
    with (root / (name+".json")).open("x", encoding="utf-8") as f:
        json.dump(boundaries, f)
    print(name, n/8000, "s", hashlib.sha256(raw).hexdigest())

if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(parents=True, exist_ok=True)
    for partition in INPUTS:
        prepare(root, partition)
