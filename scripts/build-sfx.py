"""从本地 CC0 素材生成单声道音效及毫秒索引。来源与本地文件名见 docs/audio.md。"""
import argparse
from array import array
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import wave
import zipfile

ROOT = Path(__file__).resolve().parents[1]
RATE = 16000
KENNEY = "RPGsounds_Kenney.zip"
RPG = "rpg_sound_pack.zip"
XYLO = "xylo.zip"

# 名称、源文件、包内文件、起点和长度（毫秒）。不展开归档内的其他文件。
CLIPS = [
    ("bird", "bird.mp3", None, 1970, 610),
    ("water", "water.mp3", None, 4530, 370),
    ("bell", "bell1.wav", None, 5, 460),
    ("chime", "bell2.wav", None, 45, 610),
    ("note", XYLO, "child's_xylophone-1.wav", 25, 340),
    ("flourish", XYLO, "child's_xylophone-2.wav", 0, 470),
    ("page", KENNEY, "OGG/bookFlip2.ogg", 0, 400),
    ("letter", KENNEY, "OGG/bookOpen.ogg", 0, 130),
    ("rustle", KENNEY, "OGG/bookFlip1.ogg", 245, 300),
    ("close", KENNEY, "OGG/bookClose.ogg", 40, 185),
    ("thud", KENNEY, "OGG/bookPlace1.ogg", 0, 200),
    ("stamp", KENNEY, "OGG/bookPlace2.ogg", 5, 245),
    ("ribbon", KENNEY, "OGG/clothBelt.ogg", 0, 390),
    ("cloth", KENNEY, "OGG/cloth1.ogg", 45, 455),
    ("treasure", KENNEY, "OGG/handleCoins.ogg", 30, 355),
    ("wood", RPG, "RPG Sound Pack/inventory/wood-small.wav", 0, 230),
    ("pop", RPG, "RPG Sound Pack/inventory/bubble.wav", 5, 300),
    ("bubble", RPG, "RPG Sound Pack/inventory/bubble2.wav", 35, 320),
    ("beads", RPG, "RPG Sound Pack/inventory/beads.wav", 0, 260),
    ("coin", RPG, "RPG Sound Pack/inventory/coin.wav", 0, 475),
]


def sample(path, member, start, length):
    data = None
    if member:
        with zipfile.ZipFile(path) as archive:
            data = archive.read(member)
    raw = subprocess.check_output([
        os.environ.get("HANS_FFMPEG", "ffmpeg"), "-loglevel", "error", "-nostdin",
        "-i", "pipe:0" if member else str(path), "-ac", "1",
        "-af", f"aresample={RATE},atrim=start_sample={start * RATE // 1000}:end_sample={(start + length) * RATE // 1000},asetpts=N/SR/TB",
        "-f", "s16le", "-",
    ], input=data)
    pcm = array("h", raw)
    if sys.byteorder != "little":
        pcm.byteswap()
    if len(pcm) != length * RATE // 1000 or not any(pcm):
        raise ValueError(f"采样过短或无声 {path} {member}")
    # 限制峰值和均方根电平，保留敲击瞬态，末端淡出。
    rms = (sum(x*x for x in pcm) / len(pcm)) ** 0.5
    scale = min(6800 / max(map(abs, pcm)), 1150 / rms)
    for i, x in enumerate(pcm):
        fade = min(1, i / 32, (len(pcm) - i - 1) / 720)
        pcm[i] = round(x * scale * fade)
    if sys.byteorder != "little":
        pcm.byteswap()
    return pcm.tobytes()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    output = io.BytesIO()
    offsets = {}
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        for name, filename, member, start, length in CLIPS:
            offsets[name] = [audio.tell() * 1000 // RATE, length]
            audio.writeframes(sample(args.source / filename, member, start, length))
            audio.writeframes(bytes(2 * RATE * 12 // 1000))
    data = output.getvalue()
    if len(data) >= 250000:
        raise ValueError("音效超出 250 KB 预算")
    index = {"revision": hashlib.sha256(data).hexdigest()[:16], "clips": offsets}
    folder = ROOT / "public/sfx"
    folder.mkdir(exist_ok=True)
    (folder / "garden.wav").write_bytes(data)
    (ROOT / "src/data/sfx.json").write_text(json.dumps(index, indent=2) + "\n")
    print(len(offsets), "clips,", len(data), "bytes,", index["revision"])


if __name__ == "__main__":
    main()
