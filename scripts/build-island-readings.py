#!/usr/bin/env python3
"""从课程原声制作星灯岛的单文件点读，避免字、词之间重启播放器。"""

import json
from pathlib import Path
import runpy
import shutil
import struct
import subprocess
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "assets/source/audio"
DEST = ROOT / "public/audio/island/words"
audio = runpy.run_path(str(ROOT / "scripts/compress-audio.py"))
RATE = 44100
FRAME = RATE // 100  # 每帧 10 ms，-55 dBFS 以下视为静音
THRESHOLD = (32768 * 10 ** (-55 / 20)) ** 2


def voiced(pcm: bytes) -> list[int]:
    samples = struct.unpack(f"<{len(pcm) // 2}h", pcm)
    return [
        i for i in range(0, len(samples) - FRAME + 1, FRAME)
        if sum(x * x for x in samples[i:i + FRAME]) > FRAME * THRESHOLD
    ]


def trim(path: Path, start=0, end=None) -> bytes:
    if not audio["valid_wav"](path):
        raise ValueError(f"需要单声道 44100 Hz 原声：{path}")
    with wave.open(str(path)) as stream:
        # 词语边界由较高能量阈值测得，向两侧取回余量，保留轻读和擦音。
        left = max(0, start - 15 * FRAME)
        right = min(stream.getnframes(), end + 15 * FRAME) if end else stream.getnframes()
        stream.setpos(left)
        pcm = stream.readframes(right - left)
    active = voiced(pcm)
    if not active or active[0] < 5 * FRAME or active[-1] + 9 * FRAME > len(pcm) // 2:
        raise ValueError(f"没有足够的静音余量，请人工检查切点：{path}")
    return pcm[2 * (active[0] - 5 * FRAME):2 * (active[-1] + 9 * FRAME)]


def build(tmp: Path, ffmpeg: str) -> None:
    chars = {c["id"]: c for c in json.loads((ROOT / "src/data/characters.json").read_text("utf-8"))}
    island = json.loads((ROOT / "godot/adventure/island.json").read_text("utf-8"))
    pairs = {(e["id"], e["word"]) for group in ("items", "friends", "sights", "pond")
             for e in island[group].values()}
    for key, word in sorted(pairs):
        item = chars[key]
        index = item["words"].index(word)
        path = SOURCE / "words" / f"{key}.wav"
        cuts = audio["split_wav_on_pauses"](path, len(item["words"]))
        letter = trim(SOURCE / "letters" / f"{ord(item['char'])}.wav")
        example = trim(path, *cuts[index])
        # 单字尾 80 ms + 中间 90 ms + 组词头 50 ms。
        pcm = letter + bytes(2 * 9 * FRAME) + example
        raw = tmp / "pair.wav"
        with wave.open(str(raw), "wb") as out:
            out.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
            out.writeframes(pcm)
        target = tmp / f"{key}-{index}.m4a"
        audio["convert_clip"](raw, target)
        decoded = subprocess.run(
            [ffmpeg, "-v", "error", "-xerror", "-i", str(target), "-f", "s16le", "-"],
            check=True, capture_output=True,
        ).stdout
        active = voiced(decoded)
        middle = len(letter) // 2 + 4 * FRAME
        gap = (min(i for i in active if i >= middle) - max(i for i in active if i < middle) - FRAME) // FRAME * 10
        if not 180 <= gap <= 260 or abs(len(decoded) - len(pcm)) > 2 * RATE // 10:
            raise ValueError(f"{word} 解码后长度或停顿异常：{gap} ms")
        print(f"{item['char']}，{word} {gap} ms")
    DEST.mkdir(parents=True, exist_ok=True)
    for clip in tmp.glob("*.m4a"):
        shutil.copyfile(clip, DEST / clip.name)


if __name__ == "__main__":
    ffmpeg = audio["ffmpeg_binary"]()
    if not ffmpeg:
        raise SystemExit("请安装 FFmpeg 或设置 HANS_FFMPEG")
    with tempfile.TemporaryDirectory(prefix="hanzi-island-") as folder:
        build(Path(folder), ffmpeg)
