# 你发来的第 18 秒，在我这儿是开头

[听听两版](https://tryu-ai.github.io/cuecarry/at/#zh) · [English](README.md) · [书签格式和实测](FORMAT.md) · [两份录音都在手](../README.zh.md)

你在 00:18 留言，问我能不能把这句话剪到开头。巧了，我刚剪好。你听的是昨天的版本，我手里只有今天这份。

打开[这枚书签](https://tryu-ai.github.io/cuecarry/at/#zh/at1.AABGUAyAQAEy__8BAdf____9BwHA_gHA_f_9A-kBMPjYAQHgH__9OyABAQEYvAIBAQDd__WCAV3-_SoBEf_fAQEQ__8HA-H8QAEBygH-_7___QEBAe_7__8XFvnxAQEBAe5EAf__UcfOBgEg_v__AQHufwEBAQH4_P_eCAEBIgBd_zUA__w)，点「用示例新版」，然后听 **00:00.84**。旁白说的就是那句「最后五秒，我差点就剪掉了」。前面的声音换了，听过之后由你决定要不要采用这个位置。

[![两条波形上，同一句话从第 18 秒挪到了新版开头](example-zh.png)](https://tryu-ai.github.io/cuecarry/at/#zh)

## 给剪辑师留言

1. 点「发书签」，选自己听的那份录音。暂停，或者输入时间，例如 `03:41.5`。写下想说的话，生成书签。
2. 点「复制留言和链接」，发到你们平时聊天的地方。收到的人打开链接，选择手头的录音。想把批注一起带进来，就在「收书签」里粘贴整条消息。
3. 有好几条意见时，可以一次贴一段时间笔记，每行一条。生成之后勾选准备发的几条，保存为 JSON。对方一次就能打开整份。

链接里有原时间和约六秒声音的特征。持有相似录音的人可以认出这段话。留言文字写在链接旁边。书签文件会带上你勾选的留言和声音特征。发之前看一眼选了哪几条。

## 收到之后

点时间，先听前后几秒。附近剪过、或同一段声音用了好几次，就由你来选。可以手动改时间，也能暂时不导出某一条。实在找不到的原话会留在列表里。

确认后可按新版顺序保存时间笔记，或另存成 [Audacity 点标签](https://manual.audacityteam.org/man/importing_and_exporting_labels.html)。在 Audacity 打开相同起点的音频，然后导入标签。又收到一版新剪辑时，这两种文本都可以接着用[跟片](https://tryu-ai.github.io/cuecarry/#zh)处理。

点页尾「保存离线版」可以下载空白工具，里面有两段虚构的示例录音。断网时双方可以互传 JSON 文件，也能把链接当作文字粘进去。关闭页面前记得保存笔记。

网页可打开浏览器能解码的音频，时长 7 秒至 75 分钟，文件不超过 150 MB。可以先试 MP3 或 WAV。试听是单声道，长节目会降到 8 kHz，适合找台词。判断混音音质请听原件。

## 给助手或批处理用

本机准备好 Node 22 或更高版本和 FFmpeg。在仓库根目录运行。两条命令之间只需要传 `sound-notes.json`。

```sh
node at/cli.mjs send example/before.mp3 example/notes.zh.txt > sound-notes.json
node at/cli.mjs receive example/after.mp3 sound-notes.json --pairs
```

标准输出是 `[[15750,12710],[24830,21550]]`，分别是原时间和新时间，单位为毫秒。标准错误另报三条待确认。去掉 `--pairs` 可读完整报告。`at` 是可直接使用的时间或 `null`。`positions` 里的候选只用来试听。

```sh
node at/cli.mjs mark example/before.mp3 00:18
node at/cli.mjs receive example/after.mp3 sound-notes.json --labels > labels.txt
node at/cli.mjs receive example/after.mp3 sound-notes.json --text > ready.txt
```

命令行只读本机音频，每份最长三小时。输入笔记的位置可写 `-` 从标准输入读取。每批最多 80 条。命令行默认你已选好要交的内容，请只放准备交出的几行。输出另存为新文件。

加 `--strict` 表示有任何一条没定就以退出码 2 结束。和 `--pairs`、`--text` 或 `--labels` 合用时，标准输出留空。默认的 JSON 模式仍会列出待确认的项目。读取或解码失败为退出码 1。

[接入播放器和运行测试](README.md#in-a-player) · [只有短片段的情况](FORMAT.md) · [许可](../LICENSE) · [示例来源](../NOTICE)
