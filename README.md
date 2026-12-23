# CueCarry

**Move subtitles and review notes to a new cut by matching the sound of two exports.**

[Open the editor](https://tryu-ai.github.io/cuecarry/#en) · [Find the original quote](https://tryu-ai.github.io/cuecarry/#en-quote) · [Ask a guest](https://tryu-ai.github.io/cuecarry/listen/#en) · [中文说明](README.zh.md) · [How it was tested](bench/README.md)

The client says “open with the line at 00:18.” You already did. Where did the other notes land?

In the sample, **00:18 becomes 00:00.840**. One line is gone, two more swap places, and there's an extra sentence at the end. Both files are exactly the same length. A single time shift can only fix part of the file.

[![The highlighted line near the end of the first cut becomes the opening line in the second](example/editor.png)](https://tryu-ai.github.io/cuecarry/#en)

## Try it in a minute

1. In the [demo](https://tryu-ai.github.io/cuecarry/#en), play **Before** and **After** on line six. “I almost cut the last five seconds” is now the first thing you hear.
2. Switch to `notes.txt`. Choose **Notes on video** to see the editor's comments as a temporary SRT track. Turn it off before final delivery.
3. Open **Review** to hear what got left behind. **New audio?** flags stretches of the recut worth checking for extra dialogue. Edit, skip or add a line, then export the drafts and review sheets together.

For a clip and a full interview, open [Find time](https://tryu-ai.github.io/cuecarry/#en-quote). Use the full recording as Before and the clip as After. Enter a moment in either file. **Hear context** plays the surrounding seconds in the other recording. No captions needed.

## A guest only needs to hear two lines

[Make an 8.4-second listening copy](https://tryu-ai.github.io/cuecarry/listen/#en). Pick the lines, add a question to each, and send the short video yourself. Your guest can reply “2 Keep it at the end” in the same chat. In the example, number 2 takes you to 17.55 seconds in the original and 0.39 seconds in the recut.

In the editor, choose **Ask about this original line**. A reply comes back as a separate track. With one recording, use [Listen on its own](listen/README.md). Keep the exported video or JSON map to restore the times, and check the excerpts before sharing.

## Use your own files

Choose two local exports with some of the **same recorded sound at the same speed**. WAV and MP3 are easiest. Video needs a compatible browser and codec. You can load several SRT, WebVTT or notes files at once. Paste notes like these directly into the file chooser.

```text
00:18 Open with this line.
00:07.500 Can we lose the date?
00:24.830 Leave the pause before “laughing”.
```

**Save offline** gives you a single HTML file with the example inside. Open it directly with no web server, login or API key. It does not include your edits. **Export all** saves a ZIP with your text, times, track filenames and review decisions. It contains no media. Close the page to end the session.

[Formats and workflow](FORMATS.md) covers frame labels, reel start time, Audacity labels, CSV columns, size limits, CLI integration and what an editor should double-check.

## Where it helps

- You've got the two renders, an approved translation or a pile of notes, and no edit decision list. One comparison can serve every language.
- A guest asks what came before a line in a clip. You have the longer recording and want to hear that moment without uploading it.
- If all the dialogue has a constant delay, shifting the whole subtitle file in a subtitle editor is quicker. If you have a trusted edit list, use it for exact picture changes.

CueCarry follows audio. A shared music bed can hide a replacement voice. A shot can change without changing the sound. It will also miss some short, noisy, repeated or retimed passages. **Review drafts before delivery.** [See the failure cases](bench/README.md#two-ways-to-get-fooled).

## From a terminal

Node 22+ and FFmpeg on your path. No npm install. Pick an output directory that does not already exist.

```sh
node bin/cuecarry.mjs run example/before.mp3 example/after.mp3 example/beach.en.srt example/notes.txt -o out
node bin/cuecarry.mjs locate out/edit-map.json 00:18
node bin/cuecarry.mjs locate out/edit-map.json 0.840 --reverse
node bin/cuecarry.mjs apply out/edit-map.json example/beach.zh.srt example/beach.es.vtt -o out/more
```

For batch jobs or assistants, add `--strict`. Exit 2 keeps the output but flags rows that need a person. Results use integer milliseconds. A missing position is `null`.

```sh
node build.mjs
node --test test/*.test.mjs listen/*.test.mjs
```

The [optional browser test](test/browser.py) exercises file import, two-way search, playback, edits, undo, export and reopening offline. The [benchmark](bench/README.md) includes a real broadcast edit and a controlled test with known cuts.

## Found a bad handoff?

A useful [report](https://github.com/tryu-ai/cuecarry/issues) can be three lines. Which format was it, where did you expect the cue, and where did it go? A made-up timestamp or one of the example files is enough. Please keep client media, private notes and full reports off public issues.

[Apache-2.0](LICENSE) · [Credits and third-party code](NOTICE). The demo is an original fictional story narrated with OpenAI Sound. Video decoding uses an unmodified [Mediabunny](https://github.com/Vanilagy/mediabunny) module under the [MPL-2.0](vendor/LICENSE.MPL).
