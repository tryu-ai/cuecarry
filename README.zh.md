# 跟片 · CueCarry

[打开示例](https://tryu-ai.github.io/cuecarry/#zh) · [找一句话的上下文](https://tryu-ai.github.io/cuecarry/#zh-quote) · [选几句给嘉宾听](https://tryu-ai.github.io/cuecarry/listen/#zh) · [English](README.md) · [实验记录](bench/README.md)

客户说「第 18 秒那句放片头吧」。你已经剪完第二版，又收到了一串对着第一版写的修改意见。之前校过的三种字幕也要跟着改。

把两版成片和旧字幕放进来，跟片会沿着原声找新位置。片段前后换序，也能分段找。示例里，**第 18 秒去了第 0.84 秒**。还有一句剪没了，结尾多了一句。两版时长一模一样。

[![旧版后半段的一句话被提到了片头，两条波形之间用曲线标明去向](example/editor-zh.png)](https://tryu-ai.github.io/cuecarry/#zh)

## 听半分钟

1. 打开示例，选中第六句「最后五秒，我差点就剪掉了」。按「听旧版」和「听新版」对照。
2. 换到 `notes.zh.txt`，试试「批注上屏」。把生成的 `review-only.srt` 作为单独的字幕轨，从新片零秒处放进去。交片前关掉这条轨道。
3. 打开「待确认」，听听消失的第三句。再选「检查新增」，到结尾听听多出来的那句话。可以补一句、改时间、跳过或还原。
4. 「保存 SRT」只给当前文件的草稿。「全部导出」把各份草稿、每一行的复核表、可能的新声音和可复用时间表打进 ZIP。

**如果只想找原话**，可以不放字幕。把完整访谈选为旧版，短片选为新版，点「查时间」。从新版的某一秒反查原录音，点「听上下文」听前后各七秒。只查你提供的两个文件。

## 只想让嘉宾听两句

[打开选听](https://tryu-ai.github.io/cuecarry/listen/#zh)，听完这个 8.4 秒的例子。第一句想核对年份，第二句想问能不能拿来做开头。嘉宾在原来的聊天里回一句「2 这句留在最后吧」，你就能找到旧版的 17.55 秒和新版的 0.39 秒。

[![选听示例，第一张卡片问“是十一个夏天吗？”](example/listen-zh.png)](https://tryu-ai.github.io/cuecarry/listen/#zh)

1. 有两个版本，在跟片里选一句，点「请人听这句旧版原声」。只有一段录音，直接打开[选听](https://tryu-ai.github.io/cuecarry/listen/#zh)。可以填时间，也可以从字幕或批注里挑。点批注会往前多放两秒，回复仍落在原来的时间点。
2. 听过选段，再写问题。原文只作参考。生成的短片有问题、编号、原片时间和选中的声音。检查首尾有没有不适合外发的声音，把自己有权分享的片段发给对方。
3. 自己留好生成的原文件。点「回复归位」，从试听片恢复时间，粘贴回复，一行一条，核对后导出批注。也可以从跟片底部打开选听，处理完点「带回跟片」，单独加一轨。
4. 浏览器可能生成 MP4、WebM 或 WAV。WAV 只有声音，请另附问题。自己留好 JSON 时间表，聊天软件转码后可能丢失索引。JSON 里也有问题，别混在文件里发出去。

一次最多 12 处，每处 0.2 至 45 秒，含停顿共 3 分钟以内。原片最长两小时。支持单音轨，多语言视频先从零点另导一条音轨。关闭页面前请保存成品。

## 换自己的片子

选两份保留部分相同原声、原速的文件。WAV、MP3 最方便。视频取决于浏览器能否分段解码。遇到多音轨、画外音或底乐，优先从剪辑软件按时间线零秒导出两份单独人声。支持多选 SRT、WebVTT、Audacity 标签、CSV 和 TXT，也可以直接粘贴批注。

```text
00:18 这句放开头怎么样？
00:07.500 日期可以去掉吗？
00:24.830 说到爸爸笑之前，停顿留着。
```

「离线版」保存一个 HTML，只有工具和示例。双击打开就能断网工作。页面不会上传素材。关闭页面会结束本次工作，离开前请导出。ZIP 不含音视频，但包含批注、字幕、输入的文本文件名和时间，按客户材料保管。

## 哪些地方要靠耳朵

- 两版只差固定的几秒，直接用字幕编辑器整体平移更快。已经有可靠的剪辑清单，按清单对画面更准。
- 同一句在两处出现，听过再选。过短、变速、重配音和混音都可能让它找不到，或只跟住共同的背景声。光换镜头、声音没变时，它看不出区别。
- 在一组自行改剪的朗读录音里，218 个有唯一去向的半秒区间，MP3 版找回 214 个，其余 4 个留待复查。**把底声留着、换掉较轻的说话声，60 处中仍有 26 处被定位。** 这就是交片前必须听一遍的理由。[剪法、音量、反例与复跑命令](bench/README.md)。

## 批量处理

安装 Node 22 或更新版本，确保本机能运行 FFmpeg。在项目根目录执行下面两行，输出目录要用新名字。

```sh
node bin/cuecarry.mjs run example/before.mp3 example/after.mp3 example/beach.zh.srt example/notes.zh.txt -o out
node bin/cuecarry.mjs locate out/edit-map.json 00:18
```

查回去加 `--reverse`，追加 `--strict` 可在仍需人工判断时返回退出码 2。`apply` 能用已有时间表再处理其他语言，不必重读视频。[输入格式、限制和命令行](FORMATS.md)。

把嘉宾的回复变回原片批注，只需时间表和回复。也可以把时间表换成本地保存的试听片。用 `--strict` 时，还没人回答的编号会留在 `pending`，退出码为 2。[示例与输出](listen/README.md)。

```sh
node listen/replies.mjs example/listen-times.json example/answers.txt -o answers --strict
node bin/cuecarry.mjs run example/before.mp3 example/after.mp3 answers/replies.txt -o second-cut --strict
```

如果碰到错位，[说一声](https://github.com/tryu-ai/cuecarry/issues)文件格式、原来的位置、预期和实际去了哪里就够了。用自编的一行代替客户原文。请把客户文件留在本机。

[Apache-2.0](LICENSE) · [鸣谢与其他组件](NOTICE)。示例是虚构短篇《十一个夏天》，旁白用 OpenAI Sound 生成。Mediabunny 原版模块采用 [MPL-2.0](vendor/LICENSE.MPL)。
