# A sound bookmark for two different edits

[Play the example](https://tryu-ai.github.io/cuecarry/at/#en) · [中文](README.zh.md) · [Format and checks](FORMAT.md) · [Two-file editor](../README.md)

I leave you a note at **0:18**. “Could we open with this line?” You already moved it. I have the old recording. You have the new one.

[Open my bookmark](https://tryu-ai.github.io/cuecarry/at/#at1.AABGUAyAQAEy__8BAdf____9BwHA_gHA_f_9A-kBMPjYAQHgH__9OyABAQEYvAIBAQDd__WCAV3-_SoBEf_fAQEQ__8HA-H8QAEBygH-_7___QEBAe_7__8XFvnxAQEBAe5EAf__UcfOBgEg_v__AQHufwEBAQH4_P_eCAEBIgBd_zUA__w) and choose **Use the edited example**. Press **0:00.84** to hear the line, then **Use this** to keep it. The new opening starts just before the sentence. This is why you get to hear it before it goes into your list.

[![A note and the same line in two different places on the waveforms](example.png)](https://tryu-ai.github.io/cuecarry/at/#en)

## Pass a note

1. Choose **Make a bookmark** and open a local recording. Pause near a word or enter a time like `03:41.5`. Add a comment if useful.
2. Use **Copy message**. Send the text and link in your usual chat. The other person opens the link and chooses their own file. Pasting the entire message into **Open a bookmark** brings in the words too.
3. For several notes, paste one timestamp and comment per line or open a UTF-8 text file. Choose which notes to share and save the JSON file. The other person opens that file once for all the notes.

A short sound pattern and the original time are in the link. Someone with similar audio can identify the passage. The message text stays beside the link. The notes file includes the selected words and patterns. Keep private remarks out of the selection.

## At the editing desk

Preview a time to hear the surrounding words. If the cut crosses the phrase, or the recording repeats, listen and choose a time. You can also set a time yourself, leave a note out or undo a choice. A missing line stays on screen with no export time.

Save the ready notes in playback order as text or [Audacity point labels](https://manual.audacityteam.org/man/importing_and_exporting_labels.html). Open the edited recording in Audacity, then import the labels at the same project origin. Both types of text file also open in the [CueCarry editor](https://tryu-ai.github.io/cuecarry/#en) if the producer changes the cut again.

**Save offline app** downloads an empty copy of the tool with the fictional example. Open that copy in a browser and pass JSON files or paste links when offline. The recording stays on your device. Save the work you want to keep before closing the tab.

The browser accepts recordings from seven seconds to 75 minutes, up to 150 MB, in a format your browser can decode. Try MP3 or WAV. For longer recordings use the command line. The browser previews in mono. On long shows the preview uses an 8 kHz copy for speech. Judge mix quality in your editor.

## Command line

Use Node 22 or later with FFmpeg on PATH. Run from the repository root. Only the JSON file needs to travel between these two steps.

```sh
node at/cli.mjs send example/before.mp3 example/notes.txt > sound-notes.json
node at/cli.mjs receive example/after.mp3 sound-notes.json --pairs
```

Standard output is `[[15750,12710],[24830,21550]]`, in input order. Standard error reports three held notes. For the full review list, omit `--pairs`. Times are integer milliseconds. `at` is the automatic time or `null`. Values in `positions` are for preview.

```sh
node at/cli.mjs mark example/before.mp3 00:18
node at/cli.mjs receive example/after.mp3 sound-notes.json --labels > labels.txt
node at/cli.mjs receive example/after.mp3 sound-notes.json --text > ready.txt
```

Use `-` for a notes input on stdin. Audio must be a local file, up to three hours. Each batch takes up to 80 notes. Command-line input already counts as your selection. Include only the notes you mean to send.

Add `--strict` to `receive` to exit 2 when any note needs review. With `--pairs`, `--labels` or `--text` this also leaves stdout empty. The default JSON report still includes the review items. An input or decoding error exits 1. Always write to new files.

## In a player

```js
import {prepare} from './at/mark.mjs'
import {findInWindow} from './at/window.mjs'

// Mono Int16Array at 8000 samples per second.
const bookmark = prepare(sourcePcm).mark(18000)
if (bookmark) {
  const hit = prepare(myPcm).find(bookmark)
  // Only 'found' has a single complete match.
  const automatic = hit.status === 'found' ? hit.positions[0] : null

  // If you only have part of a stream, pass the actual start of that buffer.
  // The returned positions are absolute times to audition.
  const preview = findInWindow(bufferPcm, bufferStartMs, bookmark)
}
```

Build one index per recording and reuse it for more notes. If both full exports are already on one machine, use the [two-file editor](../README.md). If the guest has no recording at all, [send them the excerpts](../listen/README.md).

## Run the checks

```sh
node at/build.mjs
node --test at/bookmarks.test.mjs
python at/browser.py chrome firefox webkit
```

The optional browser check needs Python, Playwright, Chrome and the Playwright Firefox and WebKit builds. Each handoff uses a fresh context. Clipboard writes stay in test memory. [Test results and limits](FORMAT.md).

[Apache 2.0](../LICENSE) · [Recording credits](../NOTICE)
