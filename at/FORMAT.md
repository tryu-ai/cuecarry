# What a sound bookmark tells you

[Try one](https://tryu-ai.github.io/cuecarry/at/#en) · [Command line](README.md#command-line) · [播放器接入](README.zh.md)

A listener marks a moment in one recording. An editor has a different export of the same take. To locate the moment, the editor needs only the bookmark and that second export.

## Pick the simplest tool

- Same edit, new encoding? Try the original time.
- Only the opening changed? Check one line near the start and one near the end. One constant shift may be enough.
- Both files on hand? The [two-file editor](../README.md) uses more context and can move ranges.
- Different people, one version each, with cuts in the middle? Try a bookmark for each line.
- Only one person has the recording? [Share short listening excerpts](../listen/README.md).

## What happens on real recordings

[Original episode](https://archive.org/details/TuxJam15) · [Syndicated program](https://archive.org/details/hpr1104)

The second release is about 102 seconds longer. The body of the show moved **39.10 seconds**. Picking one verified offset beat the bookmarks on this pair.

| Method | One correct time out of 66 checked | Other results |
| --- | ---: | --- |
| Use the old time | 0 | 66 wrong |
| Add the difference in file durations | 0 | 66 wrong |
| Apply the first verified offset | 66 | None |
| One sound bookmark per note, FFmpeg on both ends | 63 | 3 with multiple candidates |

Taken from 76 fixed points on TuxJam 15, Ogg to MP3, starting at 18 seconds and stepping by 47 seconds. To get a separate reference, compare two-second waveform windows against the entire other release by normalized correlation at 1 kHz. Require a peak of at least 0.6, a margin of 0.15 over the strongest peak two seconds away or farther, and a peak of at least 0.6 on a local search at 8 kHz. Ten positions failed that check. Seven of those ten got one candidate from the bookmark. They remain **unscored**.

Using each of Chrome, Firefox, WebKit and FFmpeg for both ends gave 16 combinations. Between 63 and 64 of the 66 verified points had one correct candidate, with up to 15 ms of error. The rest had several. All combinations use the same material. They are a compatibility check.

## What changes when audio is inserted mid-show

On [Low Tech Podcast 63](https://archive.org/details/low-tech-podcast-063-future-composting), [68](https://archive.org/details/low-tech-podcast-068-tree-felling) and the May 3, 2016 Book Design episode of [Medea Vox](https://archive.org/details/medea_vox), take one mark at 18 seconds and then every 29 seconds, leaving eight seconds at the end. The 161 times are from three episodes in two shows.

Insert 13.4 seconds of sound at the start, then 31.6 and 9.7 seconds at 30% and 65% of the original duration, lower the level by 6 dB and encode again. A correct single location must be within 250 ms. The original time got 0 right, adding the intro got 48, bookmarks got 160 and the two-file editor got all 161. These were controlled edits, not live ad requests.

One passage in episode 68 occurs several times. Deleting 1.6 seconds around each mark still yielded two plausible locations for one deleted point. Removing another copy left a single convincing wrong location. The sender now checks its own recording for repeats. A match flagged as repeated stays in review even if only one copy survives. Another edit can still create a convincing substitute. Always listen before quoting.

## A single bookmark

A token contains 183 ASCII characters. The prefix is `at1.` or `ar1.`. The latter means the original recording already gave ambiguous evidence. The rest is unpadded base64url of 134 bytes.

| Bytes | Field |
| --- | --- |
| 0–3 | Original time in integer milliseconds, unsigned big-endian |
| 4–5 | Offset from the start of the sampled trace, milliseconds, unsigned big-endian |
| 6–133 | 128 measurements at 50 ms intervals. A byte describes the direction of energy change in eight frequency bands. Zero marks a weak frame. |

[mark.mjs](mark.mjs) encodes, validates and finds bookmarks. [spectrum.mjs](spectrum.mjs) computes bands from 32 ms Hann windows spaced 10 ms apart. Use mono signed 16-bit PCM at 8 kHz. The link is `https://tryu-ai.github.io/cuecarry/at/#` followed by the token, or `#zh/` and the token. The pattern can be matched to audio elsewhere. It carries no transcript, title or filename. It does not authenticate a quote or its speaker.

## Notes and results

The JSON notes format is `cuecarry-notes/1` with a nonempty `items` array of up to 80 records. Each record has `from` in milliseconds, `note` as a single line up to 500 UTF-16 code units, and `token` as a bookmark or `null` for a time without a usable trace. The original time must agree with the encoded time.

A `cuecarry-positions/1` report keeps input order, adds the target `duration` and a count of items needing `review`. Each item includes `from`, `note`, `repeated`, `status`, `positions`, `more` and `at`. Positions are integer milliseconds. Zero is a valid time.

| Status | What to do |
| --- | --- |
| `found` | One complete match. `at` gives its time. |
| `listen` | Play the candidate before choosing. The sound may repeat or the edit may cross this word. |
| `multiple` | Preview and choose. At most 12 locations are shown. `more` flags further candidates. |
| `missing` | No passage found. Check whether the line was cut, re-recorded, masked by music or sped up. |
| `weak` | Too little distinctive sound. Try a nearby word. |

Only `found` can supply an automatic time. Use `readyPairs(report)` from [sheet.mjs](sheet.mjs) or `receive --pairs` to keep just those time pairs in input order. Text and label exports use playback order.

### Working from part of a recording

[window.mjs](window.mjs) accepts a decoded buffer and its actual presentation start time. A window is at least seven seconds long. It returns `listen`, `multiple` or `not-in-window`. A local match cannot tell you what exists outside that window. This interface does not fetch streams or contact a player.

The tests above used public recordings for local comparisons. No third-party audio, transcripts or bookmarks from them are bundled here.
