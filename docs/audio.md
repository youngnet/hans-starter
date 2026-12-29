# 识字音频

教学姐姐使用晓晓（`zh-CN-XiaoxiaoNeural`，语速 -10%），小兔使用试听后选定的晓伊（`zh-CN-XiaoyiNeural`，语速 -5%）。语音由 Edge-TTS 7.3.1 在开发时合成，应用只播放本地文件。小兔负责玩法、鼓励、部件提示、五个场景、绘本引导和 40 条字形故事。教学朗读涵盖单字、图画、词语、例句、表达问题和绘本正文。

## 资源构成

本次发布批次为 `f24f5f69ad3e4667`。1,670 段主音频和 806 个独立词语共占约 31.90 MiB。发布格式为单声道 44.1 kHz AAC/M4A，目标码率 36 kbps。300 个词语连读 WAV 仅用于生成点读切片，保留在源目录中。

| 相对 public/audio/ 的路径 | 数量 | 用途 |
| --- | ---: | --- |
| `{id}.m4a` | 300 | 单字与例词 |
| `stories/{id}.m4a` | 300 | 图画讲解 |
| `words/{id}-{i}.m4a` | 806 | 独立点读，序号从 0 开始 |
| `sentences/{id}.m4a` | 300 | 例句和表达问题 |
| `books/{bookId}-{i}.m4a` | 120 | 绘本正文，页码从 0 开始 |
| `letters/{codePoint}.m4a` | 378 | 绘本内的单字点读，以十进制 Unicode 码点命名 |
| `readings/{key}.m4a` | 49 | 指定语境的多音字、变调与轻声 |
| `rhymes/{theme}-{i}.m4a` | 40 | 十首四句童谣，小兔和姐姐交替朗读 |
| `guides/{key}.m4a` | 143 | 小兔引导和反馈，含 7 条跟读鼓励 |
| `guides/morph-{id}.m4a` | 40 | L1 字形故事 |
| `island/{key}.m4a` | 20 | 星灯岛独立引导，含倒影玩法 |
| `island/words/{id}-{i}.m4a` | 38 | 星灯岛单字与场景词连读，序号与课程词语一致 |

课程来自 `src/data/characters.json`，绘本正文来自 `src/data/books.json`，童谣来自 `src/data/rhymes.json`，引导文案来自 `src/data/guides.json`。常规字卡中的发、背、长、重、给、扫、茄、校采用完整例词，降低孤立读字选错读音的风险。源清单保留 1,970 段 WAV，均为单声道、44.1 kHz、16 位 PCM，保存在 `assets/source/audio/`。

## 生成和发布

使用 Python 3、FFmpeg 和 macOS 的 `afinfo`。合成需要联网。FFmpeg 不在 PATH 时可设置 `HANS_FFMPEG` 为可执行文件的绝对路径。系统的 `afconvert` 必须支持 AAC 编解码才能代替 FFmpeg。

```sh
python3 -m venv /tmp/hans-edge-tts
/tmp/hans-edge-tts/bin/python -m pip install -r scripts/requirements-audio.txt

# 按文本、角色、音色、语速与源文件哈希增量生成，并发布
/tmp/hans-edge-tts/bin/python -B scripts/generate-audio.py

# 为缺少实测词边界的例句和绘本页补录
/tmp/hans-edge-tts/bin/python -B scripts/generate-audio.py --fill-missing-timings

# 离线从已有 WAV 校验、切片并重新发布
python3 -B scripts/compress-audio.py
```

可通过 `--voice`、`--rate`、`--rabbit-voice`、`--rabbit-rate` 分别指定角色配置。负数语速使用 `--rate=-10%` 的写法。只有要重新合成全部源录音时才需要 `--force`。

生成程序先校验完整源批次，再替换源目录和清单。旧版指纹只有在文本、音色、语速和源哈希一致时才复用。压缩程序从词语 WAV 的停顿切分每个单词，检查哈希、容器、实际解码帧和时长。主音频、独立切片、分组时间轴、`src/data/audio-revision.json` 和 `assets/source/audio-timings.json` 共用发布事务。发布中断后，下次运行压缩程序会依据事务日志恢复上一批。更新资源后应重新构建前端。

`public/audio/manifest.json` 记录主音频指纹、哈希、格式、时长和批次。`word-slices-manifest.json` 单独记录切片及对应主批次。前端播放地址带版本号，这两份清单供离线脚本校验，构建时排除在 `dist/` 之外。

## 星灯岛点读

星灯岛音频单独制作，课程发布时保留整个 `public/audio/island/` 目录。更新岛上词表或课程原声后，运行 `python3 -B scripts/build-island-readings.py`。脚本读取 `godot/adventure/island.json` 里的物品、朋友、风景和倒影字卡，从现有单字和词语 WAV 取出对应原声，离线生成连读文件。日光在风景和倒影中共用一条录音。

单字和词语之间的目标停顿为 220 毫秒。脚本保留字尾 80 毫秒和词头 50 毫秒，中间补 90 毫秒静音。编码后用 FFmpeg 解码复测，以 10 毫秒为一帧，按 −55 dBFS 识别静音。停顿超出 180 至 260 毫秒会停止发布。点读只播放一个文件，任务引导与点读之间另留 175 毫秒。

## 播放和高亮

`src/media/audioEngine.ts` 统一管理读音和逐字高亮，互动采样由 `src/media/effects.ts` 播放。`playSequence` 让初见讲解、玩法引导和题目串行播放，默认间隔 260 毫秒。听音辨字的引导或重试接目标字时使用 100 毫秒。发布脚本只对 `guides/listen` 和 `guides/retry` 的编码副本裁剪连续尾部静音，保留 200 毫秒余量，实际裁剪量记录在清单的 `trimEndMs` 中。新播放、静音、暂停或退出会取消整组及待播间隔。只有目标音开始才算听到题目。教学发音失败时可由家长陪读，提示或静音完成的题目按辅助记录。

播放例句时按主题读取 `public/audio/timings/sentences/{theme}.json`，播放绘本时按书读取 `public/audio/timings/books/{id}.json`。共 40 份，同一组复用请求，失败后下次点读重试。完整的 `assets/source/audio-timings.json` 保留给发布校验和浏览器测试，不进入应用脚本。

300 条例句和 120 页绘本录制时捕获 Edge-TTS 的 `WordBoundary`，保存每个词的文本、开始和结束毫秒。前端用播放器当前时间定位词，再在词内按字均分时间。无边界的旧录音只按实际时长估算。可用下方脚本实播绘本，按播放器时间记录 DOM 高亮变化，和词内插值时间对比，最大偏差要求小于 120 毫秒。这个测试不测量同一词内每个字的实际发音起点。

绘本页可用 `readings` 覆盖指定位置的单字音，键为从 0 开始、含标点的字符下标。已为 73 页的 127 个位置指定读音，例如「发新芽」和「毛发」。其他位置沿用 `letters` 的独立字音。`src/data/readings.json` 中 26 个音键用指定文字或同音字合成，23 个轻声音键按来源页 WAV 的起止毫秒截取。重录原声要复核切点。脚本检查下标、音键和切片边界，声调、轻重音和邻字串音还需人工试听。

## 互动采样

20 段音效共用 `public/sfx/garden.wav`，单声道 16 kHz、16 位 PCM，235,084 字节。独立于人声发布目录。每段保留起音并淡出，段间留 12 毫秒静音。首次手势唤醒 Web Audio 并预解码，按 `src/data/sfx.json` 中的毫秒位置播放。新交互、暂停、静音或切到后台会取消待播的旧音效。加载和解码失败时，下次触发可重试。

素材来自 OpenGameArt，作者均标注 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。下表列出用于重建的本地文件名。

| 来源 | 作者 | 本地文件 | 使用片段 |
| --- | --- | --- | --- |
| [Children’s Xylophone](https://opengameart.org/content/childrens-xylophone) | AntumDeluge | `xylo.zip` | 两段儿童木琴 |
| [Bell Dings/Chimes](https://opengameart.org/content/bell-dingschimes) | PWL | `bell1.wav`、`bell2.wav` | 两声铃响 |
| [Water Drops](https://opengameart.org/content/water-drops) | CeoxBlackj | `water.mp3` | 水滴 |
| [Bird Chirping Sounds](https://opengameart.org/content/bird-chirping-sounds) | syncopika | `bird.mp3` | 鸟鸣 |
| [50 RPG Sound Effects](https://opengameart.org/content/50-rpg-sound-effects) | Kenney | `RPGsounds_Kenney.zip` | 翻书、落印、布料、钱币等九段 |
| [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) | artisticdude | `rpg_sound_pack.zip` | 木块、气泡、珠子、钱币共五段 |

准备好上表中的七个本地文件后，运行 `python3 -B scripts/build-sfx.py 素材目录`。脚本仅从压缩包读取指定成员，用 FFmpeg 转为 PCM，同时重建 WAV 和带内容版本号的索引。常规应用构建直接使用已发布的文件。

## 跟读与麦克风

进入跟读时复用晓晓的字卡示范音，点「开始跟读」才停止播放并请求音频输入。网页版需要 HTTPS 或本机安全上下文。Android 使用系统麦克风权限，iOS 提供 `NSMicrophoneUsageDescription`。不支持麦克风、拒绝权限或未检测到声音时，仍可和家人一起完成动画。

`src/media/voiceLevel.ts` 将输入连接到 Web Audio 分析器，不接扬声器。每 32 毫秒采样一次均方根音量，前 8 帧估计环境底噪，随后检测持续约 0.2 秒的声音。较响的环境声也可能触发动画。界面只接收音量值和结束原因，不生成录音文件，不上传音频，不识别或评判发音。

等待授权最多 20 秒，取得输入后最多监听 7 秒。停止、退出、切后台、音轨中断和超时都会清理输入，已取消的授权请求即使延迟返回也会关闭音轨。检测到声音后先关闭麦克风，再播放对应的晓伊反馈。手动完成仅播放互动音效，不会提示听到了孩子的声音。

## 验证

```sh
python3 -B -m unittest discover -s scripts -p 'test_*.py'
npm test -- src/media/playback.test.ts src/media/audioEngine.test.ts src/media/effects.test.ts src/media/voiceLevel.test.ts scripts/audio.test.js
JOURNEY_BASE_URL=http://127.0.0.1:5173 node scripts/speak-along.smoke.mjs
JOURNEY_BASE_URL=http://127.0.0.1:5173 node scripts/radio.smoke.mjs
JOURNEY_BASE_URL=http://127.0.0.1:5173 node scripts/effects.smoke.mjs
BOOK_TIMING=1 JOURNEY_BASE_URL=http://127.0.0.1:5173 node scripts/books.smoke.mjs
```

自动校验覆盖音色路由、增量生成、切片、时间轴、哈希、解码、事务恢复和播放切换。上线前仍需逐条人工检查读音、声调、停顿、切片边界和语气。
