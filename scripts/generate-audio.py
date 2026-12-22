#!/usr/bin/env python3
"""用 Edge-TTS 生成普通话教学音频，校验整批成功后再替换网站资源。"""

import argparse
import asyncio
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import wave
import importlib.util

VOICE = "zh-CN-XiaoxiaoNeural"
RATE = "-10%"
RABBIT_VOICE = "zh-CN-XiaoyiNeural"
RABBIT_RATE = "-5%"

_COMPRESS_SPEC = importlib.util.spec_from_file_location("compress_audio", Path(__file__).with_name("compress-audio.py"))
if _COMPRESS_SPEC is None or _COMPRESS_SPEC.loader is None:
    raise RuntimeError("无法加载压缩发布脚本")
_COMPRESS = importlib.util.module_from_spec(_COMPRESS_SPEC)
_COMPRESS_SPEC.loader.exec_module(_COMPRESS)


def valid_audio(path: Path) -> bool:
    try:
        with wave.open(str(path), "rb") as audio:
            return (
                audio.getnframes() > 0
                and audio.getnchannels() == 1
                and audio.getsampwidth() == 2
                and audio.getframerate() == 44100
                and audio.getcomptype() == "NONE"
            )
    except (OSError, EOFError, wave.Error):
        return False


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _has_timings(value: object) -> bool:
    return isinstance(value, list) and bool(value)


def _timing_from_event(event: dict) -> dict | None:
    if event.get("type") != "WordBoundary" or not isinstance(event.get("text"), str):
        return None
    try:
        start_ms = round(int(event["offset"]) / 10000)
        end_ms = round((int(event["offset"]) + int(event["duration"])) / 10000)
    except (KeyError, TypeError, ValueError):
        return None
    if end_ms <= start_ms:
        return None
    return {"text": event["text"], "startMs": start_ms, "endMs": end_ms}


async def _save_audio(text: str, source: Path, voice: str, rate: str) -> None:
    import edge_tts

    with source.open("wb") as output:
        async for event in edge_tts.Communicate(text, voice, rate=rate).stream():
            if event.get("type") == "audio":
                output.write(event.get("data", b""))


async def _save_with_word_boundaries(text: str, source: Path, voice: str, rate: str) -> list[dict]:
    import edge_tts

    timings = []
    with source.open("wb") as output:
        async for event in edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary").stream():
            if event.get("type") == "audio":
                output.write(event.get("data", b""))
            else:
                timing = _timing_from_event(event)
                if timing is not None:
                    timings.append(timing)
    return timings


async def synthesize(text: str, destination: Path, voice: str, rate: str, capture_timings: bool = False) -> list[dict]:
    converter = _COMPRESS.ffmpeg_binary() or shutil.which("afconvert")
    if converter is None:
        raise RuntimeError("转换 WAV 需要 macOS 自带的 afconvert，或已安装的 ffmpeg")
    source = destination.with_suffix(".mp3")
    for attempt in range(3):
        try:
            if capture_timings:
                timings = await _save_with_word_boundaries(text, source, voice, rate)
            else:
                await _save_audio(text, source, voice, rate)
                timings = []
            break
        except Exception:
            if attempt == 2:
                raise
            await asyncio.sleep(2 ** attempt)
    if Path(converter).name == "afconvert":
        command = [converter, "-f", "WAVE", "-d", "LEI16@44100", "-c", "1", str(source), str(destination)]
    else:
        command = [converter, "-y", "-v", "error", "-i", str(source), "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", str(destination)]
    subprocess.run(command, check=True, capture_output=True)
    if not valid_audio(destination):
        raise RuntimeError(f"音频校验失败：{destination.name}")
    return timings


def extract_reading(source: Path, destination: Path, start: int, end: int) -> None:
    """从本批绘本原声截取轻声，做 5 ms 淡入淡出并在两端留白。"""
    from array import array
    with wave.open(str(source), "rb") as wav:
        rate = wav.getframerate()
        if end * rate // 1000 > wav.getnframes():
            raise ValueError(f"点读切片超出原声：{source.name}")
        wav.setpos(start * rate // 1000)
        samples = array("h", wav.readframes((end - start) * rate // 1000))
    fade = min(len(samples) // 2, rate // 200)
    for i in range(fade):
        samples[i] = round(samples[i] * i / fade)
        samples[-1-i] = round(samples[-1-i] * i / fade)
    silence = bytes(2 * (rate // 8))
    with wave.open(str(destination), "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", ""))
        wav.writeframes(silence + samples.tobytes() + silence)


def publish_audio(root: Path) -> dict:
    """在源 WAV 清单完整更新后，原子发布压缩网站资源。"""
    return _COMPRESS.publish(root)


async def generate(root: Path, voice: str = VOICE, rate: str = RATE, force: bool = False, rabbit_voice: str | None = None, rabbit_rate: str | None = None, fill_missing_timings: bool = False) -> dict:
    # Direct API callers retain v1's single-profile override semantics. The CLI
    # passes explicit rabbit defaults so normal releases use the dual-role profile.
    rabbit_voice = rabbit_voice or voice
    rabbit_rate = rabbit_rate or rate
    clips = _COMPRESS.content_clips(root)
    output = root / "assets/source/audio"
    manifest_path = output / "manifest.json"
    _COMPRESS.recover_directory_transaction(output, manifest_path)
    try:
        previous = json.loads(manifest_path.read_text())
        if not isinstance(previous, dict) or not isinstance(previous.get("clips"), dict):
            previous = {}
    except (OSError, ValueError):
        previous = {}
    profile = {
        "provider": "edge-tts", "generatorVersion": 2, "voice": voice, "rate": rate,
        "voices": {"narrator": voice, "rabbit": rabbit_voice},
        "rates": {"narrator": rate, "rabbit": rabbit_rate},
    }
    entries = {}
    pending = []
    for spec in clips:
        role_voice = voice if spec.role == "narrator" else rabbit_voice
        role_rate = rate if spec.role == "narrator" else rabbit_rate
        clip_profile = {"provider": "edge-tts", "generatorVersion": 2, "voice": role_voice, "rate": role_rate, "role": spec.role}
        clip_fingerprint = _COMPRESS.fingerprint(clip_profile, spec.text)
        destination = output / spec.name
        old = previous.get("clips", {}).get(spec.name, {})
        old_legacy_profile = {key: previous.get(key) for key in ("provider", "generatorVersion", "voice", "rate")}
        legacy = (
            _COMPRESS.legacy_fingerprint(old_legacy_profile, spec.text)
            if old_legacy_profile.get("generatorVersion") == 1 and all(old_legacy_profile.values())
            else None
        )
        legacy_reusable = (
            legacy is not None
            and role_voice == old_legacy_profile.get("voice")
            and role_rate == old_legacy_profile.get("rate")
        )
        reusable = (
            not force
            and isinstance(old, dict)
            and old.get("fingerprint") == clip_fingerprint
            and old.get("role", spec.role) == spec.role
            and old.get("voice", role_voice) == role_voice
            and old.get("rate", role_rate) == role_rate
            and valid_audio(destination)
            and old.get("sha256") == digest(destination.read_bytes())
        )
        reusable = reusable or (
            not force
            and isinstance(old, dict)
            and legacy_reusable
            and old.get("fingerprint") == legacy
            and old.get("role", spec.role) == spec.role
            and old.get("voice", old_legacy_profile.get("voice")) == old_legacy_profile.get("voice")
            and old.get("rate", old_legacy_profile.get("rate")) == old_legacy_profile.get("rate")
            and valid_audio(destination)
            and old.get("sha256") == digest(destination.read_bytes())
        )
        missing_timings = spec.emit_timings and (not isinstance(old, dict) or not _has_timings(old.get("timings")))
        # 原声被修复或重新合成时，依赖这页的轻声也要重新切片。
        if spec.excerpt and spec.excerpt[0] not in entries:
            reusable = False
        if fill_missing_timings and missing_timings:
            reusable = False
        if reusable:
            entry = {
                **old,
                "fingerprint": clip_fingerprint,
                "role": spec.role,
                "voice": role_voice,
                "rate": role_rate,
            }
            if spec.emit_timings and not _has_timings(entry.get("timings")):
                entry.pop("timings", None)
            entries[spec.name] = entry
        else:
            pending.append((spec, clip_fingerprint, role_voice, role_rate))

    # 两个并发请求；不完整的批次不会替换已有音频。
    semaphore = asyncio.Semaphore(2)
    completed = 0
    with tempfile.TemporaryDirectory(prefix="hans-edge-", dir=root) as temp_dir:
        staging = Path(temp_dir)

        async def render_clip(spec, clip_fingerprint, role_voice, role_rate):
            nonlocal completed
            async with semaphore:
                destination = staging / spec.name
                destination.parent.mkdir(parents=True, exist_ok=True)
                if spec.excerpt:
                    source, start, end = spec.excerpt
                    original = staging / source if (staging / source).exists() else output / source
                    extract_reading(original, destination, start, end)
                    measured_timings = []
                else:
                    measured_timings = await synthesize(spec.text, destination, role_voice, role_rate, capture_timings=spec.emit_timings)
                if not valid_audio(destination):
                    raise RuntimeError(f"音频校验失败：{spec.name}")
                entry = {
                    "fingerprint": clip_fingerprint,
                    "sha256": digest(destination.read_bytes()),
                    "role": spec.role,
                    "voice": role_voice,
                    "rate": role_rate,
                }
                if spec.emit_timings and measured_timings:
                    entry["timings"] = measured_timings
                entries[spec.name] = entry
                completed += 1
                if completed % 20 == 0 or completed == len(pending):
                    print(f"已生成并校验 {completed}/{len(pending)}", flush=True)

        results = await asyncio.gather(*(render_clip(*clip) for clip in pending if not clip[0].excerpt), return_exceptions=True)
        if not any(isinstance(result, BaseException) for result in results):
            results += await asyncio.gather(*(render_clip(*clip) for clip in pending if clip[0].excerpt), return_exceptions=True)
        failures = [result for result in results if isinstance(result, BaseException)]
        if failures:
            raise RuntimeError(f"{len(failures)} 段生成失败，旧音频未替换：{failures[0]}") from failures[0]
        revision = digest(json.dumps(entries, sort_keys=True).encode())[:16]
        manifest = {**profile, "revision": revision, "clips": entries}
        complete = staging / "complete"
        pending_names = {spec.name for spec, _, _, _ in pending}
        for name in entries:
            destination = complete / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            if name in pending_names:
                (staging / name).replace(destination)
            else:
                shutil.copy2(output / name, destination)
        archive = output / "manifest.wav.json"
        if archive.exists():
            shutil.copy2(archive, complete / archive.name)
        manifest_data = json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
        (complete / "manifest.json").write_text(manifest_data)
        _COMPRESS._replace_directory_with_revision(complete, output, manifest_path, manifest_data)
    # 时间轴属于已发布的 AAC 批次。编码和解码校验期间保留上一批的时间轴。
    publish_audio(root)
    print(f"Edge-TTS {voice}，语速 {rate}；新生成 {len(pending)} 段，保留 {len(clips) - len(pending)} 段。", flush=True)
    return manifest


def run() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true", help="重新生成全部音频")
    parser.add_argument("--voice", default=VOICE, help="Edge-TTS 音色名称")
    parser.add_argument("--rate", default=RATE, help="语速，如 --rate=-10%%")
    parser.add_argument("--rabbit-voice", default=RABBIT_VOICE, help="小兔角色音色名称")
    parser.add_argument("--rabbit-rate", default=RABBIT_RATE, help="小兔角色语速")
    parser.add_argument("--fill-missing-timings", action="store_true", help="仅重新生成缺少 WordBoundary 的例句或绘本页面")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    try:
        asyncio.run(generate(root, voice=args.voice, rate=args.rate, force=args.force, rabbit_voice=args.rabbit_voice, rabbit_rate=args.rabbit_rate, fill_missing_timings=args.fill_missing_timings))
    except (ImportError, RuntimeError, ValueError) as error:
        raise SystemExit(f"生成未完成：{error}。依赖安装见 docs/audio.md。") from error


if __name__ == "__main__":
    run()
