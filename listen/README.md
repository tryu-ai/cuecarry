# CueCarry Listen

[Try the 8.4-second example](https://tryu-ai.github.io/cuecarry/listen/#en) · [中文版](https://tryu-ai.github.io/cuecarry/listen/#zh) · [Two-cut editor](https://tryu-ai.github.io/cuecarry/#en)

The guest remembers eleven summers at the beach. You remember ten. You'd also like their take on a new opening line. One short video can ask both questions.

[![Two numbered questions beside a square listening card with a waveform, the first line and its original times](../example/listen.png)](https://tryu-ai.github.io/cuecarry/listen/#en)

## Send a question

1. Open a recording. Use **Play original** and pause, then **Add by time**. You can also pick lines from an SRT, WebVTT, Audacity label file or set of timed notes. The original text is there for reference. If you want it on the card, choose **Copy wording into question**.
2. Hear the selection. Nudge either edge by half a second or type a precise time. Set a reply time if the note belongs in the middle. A point note at 18 seconds starts with two seconds of lead-in and three seconds after, clipped to the available recording. Its reply stays at 18.
3. Write one question per clip. Reorder the cards, make a listening copy and play the saved file all the way through. Send it through the channel you already use. Keep the original export yourself.

The recipient can answer in the same chat.

```text
1 Yes, eleven summers.
2 Keep it at the end.
```

## Get the notes back

Try **Place replies → Try sample replies** in the demo. With your own replies, choose **Your saved video** and open the exact MP4 or WebM you sent. You can also use its matching JSON time map. Paste the numbered answers, **Match by number**, check the fields, then **Check reply times**. Type straight into the fields if the message is ambiguous. Unanswered numbers stay out of the export.

| Reply | Card appears | Sound starts in the original | Same sound in the recut |
|---|---:|---:|---:|
| 1 · Yes, eleven summers. | 0.000 s | 0.400 s | 4.240 s |
| 2 · Keep it at the end. | 4.100 s | 17.550 s | 0.390 s |

The example is fictional. The numbers keep the conversation intact when the order changes. They have meaning within **one export only**.

- **Save notes TXT** creates point comments. **Audacity labels** keeps the selected ranges, except that a pinned reply is a point in either export.
- In the [two-cut editor](https://tryu-ai.github.io/cuecarry/#en), choose **Ask about this original line**. Or open the listening tool in the footer. After checking replies, **Bring notes to both edits** adds a separate point track. Listen to the matches, especially under music.
- To reopen a project later, load both edits, then use the listening tool in the footer. Compare the name of the first edit with your records before adding replies. A time map cannot identify a recording.

## What leaves the machine

The page works on local files. It has no send button, account or upload step. **Save offline copy** saves the tool with the built-in example. Closing the tab discards the session.

The square video renders the selected sound in mono, short fades, a waveform, numbers, questions and original times. It creates new frames and doesn't copy source video frames. A time index in the container comment records card and source times in milliseconds, including an optional pinned time. The separate JSON map also includes the questions. Keep that file private.

An excerpt can still identify a speaker, include another voice or cut a quote short. Check permission and review the boundaries. A new encode can move a boundary by a few frames. When context matters, let the guest hear enough to judge. A reply to an excerpt doesn't approve the whole episode.

## Limits

- One audio track, up to two hours, timeline starting at zero. Use MP3, WAV or compatible audio in a video file. For multiple tracks, export one mix first. Long or compressed sources need browser decoding support.
- Up to 12 excerpts, each 0.2–45 s, up to 3 minutes with pauses. Up to 84 characters per question, subject to layout. UTF-8 files only. [Input formats](../FORMATS.md) for CSV, TSV and text. For frame labels or a nonzero reel start, import through the two-cut editor.
- MP4 needs H.264 and AAC encoding. WebM uses VP9 and Opus. With no video encoder, send the WAV with the copied question list and save the JSON map. WAV contains audio only.
- Messaging services may strip metadata when recompressing. Use the untouched local file or its JSON map. The video index checks timing and structure. It cannot authenticate the sender, the answer or an edit.

## A local script can place replies

From the project root, use Node 22+ and a new output directory. The first command needs only the answer text and time map. You can substitute the exported `listen.mp4` or `listen.webm` for the JSON. The second command uses FFmpeg to locate the answers in a new edit.

```sh
node listen/replies.mjs example/listen-times.json example/answers.txt -o answers --strict
node bin/cuecarry.mjs run example/before.mp3 example/after.mp3 answers/replies.txt -o second-cut --strict
```

The first command writes `replies.txt`, `replies-labels.txt` and `summary.json`. Standard output includes the note numbers, original positions in milliseconds and pending numbers. It omits what the guest said. Treat the text files as private. With `--strict`, pending answers return 2 after writing the known replies. Duplicate numbers or invalid input return 1. Use one numbered reply per line.

```sh
node build.mjs
node --test test/*.test.mjs listen/*.test.mjs
python listen/browser.py chrome firefox webkit
python listen/handoff.py chrome firefox webkit
```

Python and Playwright are optional for the last two checks. They exercise export, reopening offline, a changed shot order, context around a point note, a declined import, and bringing replies to a new cut. The test recordings are the two files in [example](../example/). See [licenses and credits](../NOTICE).
