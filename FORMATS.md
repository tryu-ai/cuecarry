# The files in a handoff

[Editor](https://tryu-ai.github.io/cuecarry/#en) · [English](README.md) · [中文](README.zh.md)

## Prepare the two cuts

Export each cut starting at its own timeline zero. Use the same dialogue stem on both if possible. Check a slate or transient near each end before working on a long show. A soundtrack with different underlying performances, remastering, speed changes or a long quiet lead can defeat the match.

- **Browser.** Try WAV or MP3 first. For video the browser needs WebCodecs, a supported audio codec and container, and gzip decompression. We use the first audio stream for packet decoding. Playback support is separate from reading the audio. A native decoder can handle files up to 160 MiB and 75 minutes. The packet path can read larger files and cuts up to 2 hours. Prefer a desktop for long takes. Memory and codec support can impose lower limits.
- **Command line.** FFmpeg reads the first audio stream. The limit is 3 hours per cut. Supply ordinary local files that you trust. For multi-track or unusual containers a clean mono export avoids ambiguity.
- **Timebase.** The map ends at the last decoded audio sample. A picture-only tail requires separate review. Positions are in whole milliseconds. Audio encoders, edit lists and player rounding can add a small delay. Check against picture before making frame-level decisions.

A local audio proxy for one video, preserving a delayed audio start

```sh
ffmpeg -n -copyts -start_at_zero -i before.mp4 -map 0:a:0 -vn -ac 1 -ar 16000 -af aresample=async=1:first_pts=0 before.wav
```

Repeat for the other cut with new filenames. Use PCM proxies if the web player cannot play your file.

## Old cut inputs

UTF-8. Up to 32 sidecars per run, 6 MB and 50,000 rows each. In the browser you can also use **Find time** with no sidecar at all.

| File | What is read | Draft |
|---|---|---|
| SRT | Timing and text, including multiple lines | Renumbered in new time order |
| Standalone WebVTT | Text, caption IDs and settings | Header and NOTE, REGION and STYLE blocks are collected at the top |
| Plain TXT | One clock time and a note per line | `00:00:12.300  Note` |
| [Audacity labels](https://manual.audacityteam.org/man/importing_and_exporting_labels.html) | Tab-separated seconds, end seconds and optional label | Same layout with six decimals, millisecond precision |
| CSV or TSV | A time column, optional end or duration, and message | UTF-8 CSV with Start, End and Comment |

Use a blank line between subtitle cues. Inline WebVTT word clocks and HLS timestamp maps require a subtitle editor. Karaoke timing, ASS styling, rich review annotations and threaded replies are outside this format. Empty or malformed rows can stop the import. Fix the original file and retry.

For notes, a plain example is `[01:42] Keep this reaction.` Plain notes require at least minutes and seconds. Decimal seconds also work in CSV. A missing end makes a point note. A semicolon or tab can separate columns. Quoted fields may contain commas or line breaks. The draft keeps only the selected timing and comment columns. Save the source spreadsheet if you need IDs, names, attachments, replies or status.

```csv
Start,End,Comment
00:18.000,,Open with this line.
00:24.300,00:26.900,"Leave this pause, please."
```

When multiple clocks exist, the CSV reader looks for **Timecode In** before Start Timecode, Timecode, Timestamp, Start Time, Start, In, Time, Position or Seconds. A matching end column takes priority over Duration. Use Duration in seconds or a clock time, not a frame count. Names like `Comment`, `Note`, `Text`, `Description`, `Marker Name`, `备注` or `内容` work. Extra columns are not round-tripped. Normalize an unfamiliar export into the sample shape and keep an untouched original.

For frame labels like `01:00:00:12`, choose 23.976, 24, 25, 29.97, 30, 50, 59.94 or 60 fps. Use a semicolon before the frame number for 29.97 or 59.94 drop-frame labels. If the exported notes start at the reel timecode, subtract that origin at import. Leave the origin at zero when using file-relative time. This subtraction does not affect SRT or VTT. Exports always start from file zero.

## Check a line in several translations

Switching subtitle tracks keeps the selected line when both files have a single cue with the same original start and end. Line numbers can differ. The position follows the original timing even after a manual edit.

In **Review**, tick the box to preview other pending lines with exactly those times and the same issue. Pick a position, enter a time or skip. Each translation keeps its own text. This choice applies once. **Reset** can undo the group from any participating line. A later individual change detaches that line from the group.

If the match misses a subtitle boundary by at most 20 ms, you may see a play button beside a proposed time. Listen for a clipped word, then choose the check mark to place it. This applies to SRT and WebVTT cues at least one second long. Until selected, the position stays in the review sheet as a choice.

## What gets saved

- **Save SRT / VTT / TXT / CSV** exports the selected track, sorted by new time, with only placed rows. If none are placed, the draft is omitted.
- **Notes on video** creates an optional `review-only.srt` for note tracks. Put it on a separate track at zero. Source rows are numbered in brackets. A plus sign marks an addition. Each group stays up to 3 seconds or until the next group. Brackets used as styling characters are widened and spaces are collapsed. Use the original notes or CSV for exact text and dense timestamps. Remove the track before delivery.
- **Export all** also includes a review CSV per input with old and new clocks, status, options, edited text and original text. Cells that resemble spreadsheet formulas receive a leading apostrophe. Keep the unmodified inputs. `summary.json` gives counts and overlapping row numbers per track. Overlapping lines are warned about, not trimmed.
- **check-new-audio.csv** lists initially unmatched stretches of at least 850 ms. This list stays tied to the sound comparison, including after you add a line. It can include silence, a new mix or a missed match. Shorter additions may not appear.
- **edit-map.json** describes the two timelines. It has no media, filenames or transcript. Use it only with the pair of cuts that produced it. There is no file identity check. A saved map cannot restore a browser editing session.

The page keeps the work in memory. Export before closing. Opening the hosted page contacts the page host. Analysis and playback use local data with no analytics or upload step. **Save offline** stores the untouched program and built-in example. It never saves a project. Treat ZIPs as sensitive. Source names and private text can appear in them.

## Listening copies

[Listen](listen/README.md) can turn selected original lines into questions for a guest. The copy uses its own clock. The card times and original times travel in the exported video. A point note can play surrounding context while retaining its original position. Check the file and version before placing replies.

The main editor imports replies as point comments in a new track. The standalone tool also saves Audacity labels and a private JSON map. [Command line details](listen/README.md#a-local-script-can-place-replies) include the status of unanswered numbers.

## CLI contract

```text
node bin/cuecarry.mjs run BEFORE AFTER TRACK... -o NEW_FOLDER
node bin/cuecarry.mjs map BEFORE AFTER -o NEW_MAP.json
node bin/cuecarry.mjs apply MAP.json TRACK... -o NEW_FOLDER
node bin/cuecarry.mjs locate MAP.json START [END]
```

`--fps 25` and `--origin 01:00:00:00` parse reel-relative notes or a locate query. Add `--reverse` to `apply` or `locate` for the opposite direction. Use `map` once and `apply` as languages arrive. The latter two saved-map commands require only Node.

Each command prints JSON to standard output. `locate` returns the requested range and its result. For example, this is the meaningful part of the sample's reply at `00:18`

```json
{"unit":"ms","input":{"start":18000,"end":18000},"status":"moved","start":840,"end":840}
```

- `kept` and `moved` go in the draft. A later manual placement has status `set`. A new cue is `added`. The review sheet records `skipped` separately.
- `unmatched`, `edge`, `outside`, `multiple` and `conflict` have null destination times. `options` can hold up to 20 suggestions, not an instruction to select the first one. Ask an editor before resolving these.
- Exit 0 means the command completed. Fatal errors write to stderr and return 1. With `--strict`, unresolved input rows or a held location yield 2 **after** the valid outputs are written. New audio, overlapping captions and unrecognized speech are separate checks.
- The program refuses existing output paths. It also refuses non-file media paths. Keep filenames out of logs when working on private shows.

The [matcher and checks](bench/README.md) describe the millisecond map and cases where the audio can mislead you.
