# Does a time still point to the same sound?

[Use CueCarry](../README.md) · [Source of the matcher](../src/match.mjs) · [Fixed edit results](fixed.json) · [Counterexamples](stress.json)

There are two different questions here. With a cut list we can count errors. For a real broadcast edit without a cut list, we can check a proposed position against a second search, but we cannot label it correct on that basis.

## A cut with a known answer

Two independent files of 20 spoken passages each, 274.88 s in all. The [new order](edit.py) uses 18 takes per file. It repeats take 7, omits 9, 11 and 19, and moves the others. Indices start at zero.

Place a half-second cue 250 ms into each passage, then one per second, stopping at least 250 ms before its end. This gives **218 cues with one destination**. The test allows 40 ms of timing error in either direction. For comparison, leaving times alone recovered 0. An oracle allowed to pick the best single offset for each entire file after seeing the answers recovered 38 (23 + 15).

| Recut | Within 40 ms | Misplaced | Held for review |
|---|---:|---:|---:|
| 8 kHz PCM | 214 | 0 | 4 |
| 44.1 kHz MP3 with gain change | 214 | 0 | 4 |
| MP3 with bass cut and compression | 213 | 0 | 5 |

Each row uses the **same 218 cues**. There were also 10 queries in a duplicated take, 28 in removed takes and 34 across changed edit boundaries. All 72 stayed out of each draft. Matching each file against the unrelated other recording held all 290 queries. Zero observed errors here is not an error bound. Short speech near edits and long, overlapping subtitles are underrepresented.

### Reproduce the cuts

Run from the repository root with little-endian PCM, Python 3.10+, PyArrow, FFmpeg with libmp3lame and Node 22+. The first command downloads about 5 MB and verifies both inputs. Start with a fresh working directory. The web app never runs these scripts.

```sh
python3 bench/prepare.py ../cuecarry-run
python3 bench/edit.py ../cuecarry-run
node bench/trial.mjs ../cuecarry-run --errors
node bench/stress.mjs ../cuecarry-run
```

Sample data from [LibriSpeech ASR](https://www.openslr.org/12/) by Vassil Panayotov, Guoguo Chen, Daniel Povey and Sanjeev Khudanpur, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Files from [Sanchit Gandhi's small selection](https://huggingface.co/datasets/sanchit-gandhi/librispeech_asr_dummy/tree/0ecd59e6c3eb60bae5e124ec827f60d5f8e2a2d1/data) are resampled, concatenated, reordered and re-encoded locally. Another [73-utterance validation sample](https://huggingface.co/datasets/hf-internal-testing/librispeech_asr_dummy/tree/5be91486e11a2d616f4ec5db8d3fd248585ac07a/clean) was used in development. This is a small engineering check using the same corpus family. The reported run used FFmpeg 8.1, PyArrow 26.0.1 and Node 26.0.0. Different decoders can change the last few milliseconds and sometimes which lines qualify.

## What happens to complete subtitles?

For a longer example with real cue boundaries, take the [W3C introduction to web accessibility](https://www.w3.org/WAI/videos/standards-and-benefits/) and its Spanish WebVTT. This example uses a local recut made during development to study repeated sounds.

Move lines 34–36 to the opening and remove lines 21–23. Of the **46 surviving lines**, 36 were placed within 80 ms at both ends and 10 stayed in Review. All three removed lines stayed out of the draft. Adding a 3.5 s silent lead-in to the uncut file put **49 of 49** in place. Changing the play rate from 24 to 25 fps instead held **all 49**. For that job use a frame-rate conversion.

To make the first edit locally, save the [video](https://media.w3.org/wai/accessibility-intro/intro.mp4) as `intro.mp4` and the [Spanish subtitles](https://www.w3.org/WAI/wai-videos/video-introduction/video-introduction.es.vtt) as `es.vtt`. Run from the repository root. The times are in milliseconds, with the end excluded.

```sh
ffmpeg -v error -i intro.mp4 -vn -ac 1 -ar 24000 -t 247 before.wav
python3 - <<'PY'
import wave
cuts = [(160400,179000),(0,88200),(103000,160400),(179000,247000)]
with wave.open('before.wav') as src, wave.open('after.wav', 'wb') as dst:
    dst.setparams(src.getparams())
    for start, end in cuts:
        src.setpos(start * 24)
        dst.writeframes(src.readframes((end-start) * 24))
PY
node bin/cuecarry.mjs run before.wav after.wav es.vtt -o spanish
```

In `spanish/01-es.review.csv` the expected changes in start and end are +18.600 s for lines 1–20, +3.800 s for 24–33, −160.400 s for 34–36 and −14.800 s for 37–49. Keep the original timings as the reference even if you would subtitle the passage differently.

## Two ways to get fooled

[stress.mjs](stress.mjs) uses the first minute of the same recordings. Sixty intervals, each 300 ms long, one per second. These checks followed development.

- **Same loud background, different speech.** Mix two different voices at 18% of a common background's RMS level. The program places 26 of 60 intervals even though the quieter voice has been replaced. At 5% it places 48. An audio match is poor evidence about a particular speaker, word or shot. Prefer an isolated dialogue track.
- **Speed change.** Replaying the same material 1% faster by resampling left all 60 for review. The matcher assumes the same speed. With no speed change, ten six-second takes shuffled as whole units gave 60 placements within 40 ms. Adding a second voice at equal RMS to that shuffle cut the placements to 15.

Nothing here tests visual continuity. If only a shot changes, the input to the matcher is unchanged.

## An actual radio edit

[The Business of Doing Good](https://onbeing.org/programs/jonathan-greenblatt-the-business-of-doing-good/) from *On Being* offers both a finished show and an unedited conversation. **Can we find a moment from the show in the longer recording?** The two downloads used here ran 53:08.637 and 1:30:03.063. No transcript, manual alignment or edit list was supplied to the program.

From ten seconds into the show, try a 500 ms range every twenty seconds. Of 159 ranges, the CLI returned one location for 101. It held 58 (50 unmatched, 7 edges, 1 conflict). The first 4-second check below agreed with 95 of the 101. Its six disagreements were close to other edits. The second, shorter check was added **after seeing those disagreements**.

| Independent signal check on the same two recordings | Of the 101 placements | Of the 58 held, strong peak somewhere |
|---|---:|---:|
| 4 s of log energy, every 20 ms | 95 agreed | 6 |
| 500 ms of waveform, every 0.5 ms | 99 agreed | 8 |

93 passed both. Six passed only the second and two only the first. Neither search knows what the speaker said or which take the editor intended. A high peak for a held range may be a repeat. **There is no human ground truth for this pair.**

The same 159 point starts were also tried as point notes in the browser. Point notes need only one millisecond of coverage. Chrome and Firefox placed 99 each, WebKit 102. Where the CLI and browser both placed a note, the largest difference in the returned start was 1 ms. These figures use one machine, one pair of downloads and potentially different codecs.

### Check a pair of your own

Here the first argument is the short cut and the second is the longer one. The grid is computed without looking at match locations. The corroboration scripts search the entire longer cut from scratch using standard NumPy and FFmpeg. They inspect the prediction only when comparing results.

```sh
node bin/cuecarry.mjs map short.mp3 full.mp3 -o ../pair.json
node bench/anchors.mjs ../pair.json > ../queries.json
python3 bench/level_check.py short.mp3 full.mp3 ../queries.json
python3 bench/wave_check.py short.mp3 full.mp3 ../queries.json
```

The first check re-decodes at 12 kHz. It compares a 4 s envelope centered on each query start to all 20 ms shifts. Agreement requires a global peak above 0.80 within 100 ms. The second re-decodes at 2 kHz. It searches the 500 ms interval with normalized waveform correlation using blocked FFTs. Agreement requires a positive peak above 0.70 within 10 ms. Both may fail on silence, edits, ads and mixes. The audio is not distributed here. Podcast feeds may serve different editions. The exact download fingerprints for this run were

```text
9af8c0c26af50ef88d851027adedbc314cfc69cf6a9857668db99f8707712a88  short
734962aeffeb518b88dd2b18ab0645f92dc505e0347b0d25ddbdac764fc06501  full
```

## How one position travels

1. Decode to 8 kHz mono. Every 10 ms, compare energy across time in 12 bands. Five short binary signatures vote for local shifts. Frequent, uninformative signatures are skipped.
2. Refine a promising shift on the waveform, then walk outward in 20 ms steps. Short gaps and a little quiet near the ends are tolerated. This can bridge a very short change.
3. Keep spans about 700 ms or longer with enough correlated windows. The stored similarity summarizes accepted windows. It is not a confidence probability. Very short islands may disappear.
4. [Check both directions](../src/carry.mjs). An entire cue has to fit a single shift. Handle up to 20 ms of rounding at the recording ends. Near-identical offsets within 22 ms are grouped. Substantial competing spans in either cut send the cue to review. A repetition the matcher missed cannot trigger this guard.
5. The exported times are integer milliseconds, including for frame timecodes. This is intended for editorial review, not sample-accurate sound replacement.
