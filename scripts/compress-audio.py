#!/usr/bin/env python3
"""Validate source WAVs and atomically publish AAC/M4A website audio."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile
from dataclasses import dataclass
from typing import Callable
import wave

FORMAT = "m4a"
CODEC = "aac"
BITRATE = 36000
EXTENSION = ".m4a"
CONTEXTUAL_CHARACTERS = {"发", "背", "长", "重", "给", "扫", "茄", "校"}
NARRATOR_ROLE = "narrator"
RABBIT_ROLE = "rabbit"


@dataclass(frozen=True)
class ClipSpec:
    """A source clip and its playback role/timing policy."""

    name: str
    text: str
    role: str = NARRATOR_ROLE
    emit_timings: bool = False
    excerpt: tuple[str, int, int] | None = None


def ffmpeg_binary() -> str | None:
    return os.environ.get("HANS_FFMPEG") or shutil.which("ffmpeg")


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _is_hanzi(character: str) -> bool:
    """Return whether a character is a CJK ideograph used for point-reading."""
    codepoint = ord(character)
    return (
        character == "〇"
        or 0x3400 <= codepoint <= 0x4DBF
        or 0x4E00 <= codepoint <= 0x9FFF
        or 0xF900 <= codepoint <= 0xFAFF
        or 0x20000 <= codepoint <= 0x323AF
    )


def _load_books(root: Path) -> list[dict]:
    """Load optional story books while keeping legacy fixtures book-free."""
    path = root / "src/data/books.json"
    if not path.is_file():
        return []
    try:
        books = json.loads(path.read_text())
    except (OSError, ValueError) as error:
        raise ValueError(f"绘本清单无法读取：{path}") from error
    if not isinstance(books, list):
        raise ValueError("绘本清单必须是数组")
    for book in books:
        if not isinstance(book, dict) or not isinstance(book.get("id"), str):
            raise ValueError("绘本必须包含字符串 id")
        if not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", book["id"]):
            raise ValueError("绘本 ID 必须只含小写英文和连字符")
        pages = book.get("pages")
        if not isinstance(pages, list) or not 4 <= len(pages) <= 6:
            raise ValueError(f"绘本 {book['id']} 必须包含 4 至 6 页")
        for page in pages:
            if not isinstance(page, dict) or not isinstance(page.get("text"), str):
                raise ValueError(f"绘本 {book['id']} 页面必须包含字符串 text")
    return books


def content_clips(root: Path) -> list[ClipSpec]:
    items = json.loads((root / "src/data/characters.json").read_text())
    guides = json.loads((root / "src/data/guides.json").read_text())
    books = _load_books(root)
    ids = [item["id"] for item in items]
    book_ids = [book["id"] for book in books]
    all_ids = [*ids, *guides, *book_ids]
    if any(len(set(group)) != len(group) for group in (ids, book_ids)) or any(not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", key) for key in all_ids):
        raise ValueError("课程或引导 ID 重复或格式不合法")

    def intro(item: dict) -> str:
        word = f'{item["word"]}。'
        return word if item["char"] in CONTEXTUAL_CHARACTERS else f'{item["char"]}。{word}'

    clips = [ClipSpec(f'{item["id"]}.wav', intro(item)) for item in items]
    clips += [ClipSpec(f'stories/{item["id"]}.wav', intro(item) + item["meaning"]) for item in items]
    clips += [ClipSpec(f'words/{item["id"]}.wav', '。'.join(item["words"]) + '。') for item in items if item.get("words")]
    clips += [ClipSpec(f'sentences/{item["id"]}.wav', item["sentence"] + item["question"], emit_timings=True) for item in items if item.get("sentence")]
    clips += [ClipSpec(f'guides/{key}.wav', text, role=RABBIT_ROLE) for key, text in guides.items()]
    body_letters = dict.fromkeys(
        character
        for book in books
        for page in book["pages"]
        for character in page["text"]
        if _is_hanzi(character)
    )
    clips += [
        ClipSpec(f"books/{book['id']}-{index}.wav", page["text"], emit_timings=True)
        for book in books
        for index, page in enumerate(book["pages"])
    ]
    clips += [ClipSpec(f"letters/{ord(character)}.wav", f"{character}。") for character in body_letters]
    reading_path = root / "src/data/readings.json"
    readings = json.loads(reading_path.read_text()) if reading_path.is_file() else {}
    used = set()
    for book in books:
        for page in book["pages"]:
            for pos, key in page.get("readings", {}).items():
                if (not re.fullmatch(r"0|[1-9][0-9]*", pos) or int(pos) >= len(page["text"]) or not _is_hanzi(page["text"][int(pos)])
                        or key not in readings or not re.fullmatch(r"[a-z0-9]+", key)):
                    raise ValueError(f"无效绘本点读位置或读音：{book['id']} / {pos}")
                used.add(key)
    sources = {c.name: c.text for c in clips if c.name.startswith("books/")}
    for key in sorted(used):
        reading = readings[key]
        name = f"readings/{key}.wav"
        if "text" in reading:
            clips.append(ClipSpec(name, reading["text"]))
        else:
            source = f"books/{reading['book']}.wav"
            start, end = reading["start"], reading["end"]
            if source not in sources or not 0 <= start < end:
                raise ValueError(f"无效绘本切片：{key}")
            clips.append(ClipSpec(name, f"{source}:{start}-{end}:{sources[source]}", excerpt=(source, start, end)))
    path = root / "src/data/rhymes.json"
    if path.is_file():
        rhymes = json.loads(path.read_text())
        if not isinstance(rhymes, list):
            raise ValueError("儿歌清单必须是数组")
        seen = set()
        for rhyme in rhymes:
            key = rhyme.get("id") if isinstance(rhyme, dict) else None
            if not isinstance(key, str) or not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", key) or key in seen:
                raise ValueError("儿歌 ID 重复或格式不合法")
            seen.add(key)
            lines = rhyme.get("lines")
            if not isinstance(lines, list) or len(lines) != 4 or not all(isinstance(line, str) and line.strip() for line in lines):
                raise ValueError(f"儿歌 {key} 必须包含 4 句非空文本")
            clips += [
                ClipSpec(f"rhymes/{key}-{i}.wav", line, role=RABBIT_ROLE if i % 2 == 0 else NARRATOR_ROLE)
                for i, line in enumerate(lines)
            ]
    return clips


def clip_specs_by_name(root: Path) -> dict[str, ClipSpec]:
    return {clip.name: clip for clip in content_clips(root)}


def fingerprint(profile: dict, text: str) -> str:
    return digest(json.dumps({**profile, "text": text}, ensure_ascii=False, sort_keys=True).encode())


def legacy_fingerprint(profile: dict, text: str) -> str:
    """Fingerprint used by generator v1, retained for old WAV cache reuse."""
    return fingerprint({key: profile[key] for key in ("provider", "generatorVersion", "voice", "rate")}, text)


def valid_wav(path: Path) -> bool:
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


def split_wav_on_pauses(path: Path, count: int) -> list[tuple[int, int]]:
    """Return sample ranges split at measured pauses between utterances.

    Existing word WAVs contain one long pause at each punctuation boundary. The
    detector intentionally uses the requested word count and only accepts long
    low-energy gaps, so short intra-syllable dips never become a slice boundary.
    """
    if count < 1:
        raise ValueError("切片数量必须为正数")
    with wave.open(str(path), "rb") as audio:
        rate = audio.getframerate()
        samples = struct.unpack("<" + "h" * audio.getnframes(), audio.readframes(audio.getnframes()))
    if not samples:
        raise ValueError(f"空 WAV：{path}")
    frame = max(1, rate // 100)
    rms = [
        (sum(sample * sample for sample in samples[start:start + frame]) / max(1, len(samples[start:start + frame]))) ** 0.5
        for start in range(0, len(samples), frame)
    ]
    threshold = max(30.0, max(rms) * 0.02)
    low = [value <= threshold for value in rms]
    gaps: list[tuple[int, int]] = []
    start = None
    for index, is_low in enumerate(low + [False]):
        if is_low and start is None:
            start = index
        elif not is_low and start is not None:
            if index - start >= 30:  # >= 300ms pause
                gaps.append((start * frame, min(len(samples), index * frame)))
            start = None
    # Ignore leading/trailing silence and select the longest internal gaps.
    internal = [gap for gap in gaps if gap[0] > 0 and gap[1] < len(samples)]
    if len(internal) < count - 1:
        raise ValueError(f"无法从 {path.name} 检出 {count - 1} 个停顿")
    boundaries = sorted(internal, key=lambda gap: gap[1] - gap[0], reverse=True)[:count - 1]
    boundaries.sort()
    ranges = []
    begin = 0
    for gap_start, gap_end in boundaries:
        ranges.append((begin, gap_start))
        begin = gap_end
    ranges.append((begin, len(samples)))
    if len(ranges) != count or any(end <= start for start, end in ranges):
        raise ValueError(f"停顿切分结果不完整：{path.name}")
    return ranges


def afinfo(path: Path) -> str:
    converter = shutil.which("afinfo")
    if converter is None:
        raise RuntimeError("校验 M4A 需要 macOS 自带的 afinfo")
    result = subprocess.run([converter, str(path)], check=False, capture_output=True, text=True)
    if result.returncode != 0:
        return ""
    return result.stdout


def duration_seconds(path: Path) -> float:
    match = re.search(r"estimated duration:\s*([0-9.]+) sec", afinfo(path))
    return float(match.group(1)) if match else 0.0


def codec_for_m4a(path: Path) -> str:
    info = afinfo(path)
    if re.search(r"AAC", info, re.IGNORECASE):
        return CODEC
    if re.search(r"Int16", info, re.IGNORECASE):
        return "pcm_s16le"
    return ""


def decoded_audio_valid(path: Path, expected_duration: float) -> bool:
    """Decode the published file back to PCM and verify frames are present."""
    ffmpeg = ffmpeg_binary()
    converter = ffmpeg or shutil.which("afconvert")
    if converter is None:
        return False
    with tempfile.TemporaryDirectory(prefix="hans-audio-decode-") as temp_dir:
        decoded = Path(temp_dir) / "decoded.wav"
        try:
            command = (
                [converter, "-nostdin", "-v", "error", "-i", str(path), "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", str(decoded)]
                if ffmpeg else
                [converter, "-f", "WAVE", "-d", "LEI16@44100", "-c", "1", str(path), str(decoded)]
            )
            subprocess.run(command, check=True, capture_output=True)
            if not valid_wav(decoded):
                return False
            with wave.open(str(decoded), "rb") as audio:
                actual_duration = audio.getnframes() / audio.getframerate()
            return abs(actual_duration - expected_duration) <= max(0.1, expected_duration * 0.05)
        except (OSError, subprocess.SubprocessError, wave.Error):
            return False


def valid_m4a(path: Path) -> bool:
    if not path.is_file() or path.stat().st_size <= 1000:
        return False
    try:
        with path.open("rb") as stream:
            stream.seek(4)
            if stream.read(4) != b"ftyp":
                return False
        return duration_seconds(path) > 0 and codec_for_m4a(path) == CODEC
    except (OSError, ValueError, subprocess.SubprocessError):
        return False


def convert_clip(source: Path, destination: Path) -> None:
    ffmpeg = ffmpeg_binary()
    converter = ffmpeg or shutil.which("afconvert")
    if converter is None:
        raise RuntimeError("压缩 AAC 需要 ffmpeg 或支持 AAC 的 afconvert；可通过 HANS_FFMPEG 指定工具路径")
    destination.parent.mkdir(parents=True, exist_ok=True)
    command = (
        [converter, "-nostdin", "-y", "-v", "error", "-i", str(source), "-ac", "1", "-ar", "44100", "-c:a", "aac", "-b:a", str(BITRATE), "-movflags", "+faststart", str(destination)]
        if ffmpeg else
        [converter, "-f", "m4af", "-d", "aac", "-b", str(BITRATE), "-c", "1", str(source), str(destination)]
    )
    subprocess.run(command, check=True, capture_output=True)


def source_entries(root: Path, specs: dict[str, ClipSpec] | None = None) -> tuple[Path, dict]:
    source = root / "assets/source/audio"
    manifest_path = source / "manifest.json"
    recover_directory_transaction(source, manifest_path)
    try:
        manifest = json.loads(manifest_path.read_text())
    except (OSError, ValueError) as error:
        raise RuntimeError(f"缺少源音频清单：{manifest_path}") from error
    clips = manifest.get("clips") if isinstance(manifest, dict) else None
    if not isinstance(clips, dict) or not clips:
        raise RuntimeError("源音频清单没有 clips")
    if any(not isinstance(name, str) or not name.endswith(".wav") for name in clips):
        raise RuntimeError("源音频清单必须全部列出 WAV 文件")
    specs = specs or clip_specs_by_name(root)
    texts = {name: spec.text for name, spec in specs.items()}
    if set(clips) != set(texts):
        raise RuntimeError("源音频清单与当前课程不一致，请先运行 generate-audio.py")
    profile = {key: manifest.get(key) for key in ("provider", "generatorVersion", "voice", "rate")}
    if profile["provider"] != "edge-tts" or profile["generatorVersion"] not in (1, 2) or not all(isinstance(profile[key], str) and profile[key] for key in ("voice", "rate")):
        raise RuntimeError("源音频生成配置不完整")
    expected = set(clips)
    actual = {
        path.relative_to(source).as_posix()
        for path in source.rglob("*.wav")
        if path.is_file()
    }
    if actual != expected:
        missing = sorted(expected - actual)
        extra = sorted(actual - expected)
        raise RuntimeError(f"源 WAV 与清单不一致：缺失 {missing[:3]}，多余 {extra[:3]}")
    for name, entry in clips.items():
        path = source / name
        if not valid_wav(path):
            raise RuntimeError(f"源 WAV 校验失败：{name}")
        if not isinstance(entry, dict) or entry.get("sha256") != digest(path.read_bytes()):
            raise RuntimeError(f"源 WAV SHA256 与清单不一致：{name}")
        spec = specs[name]
        if profile["generatorVersion"] == 2:
            role = spec.role
            voice = manifest["voices"][role]
            rate = manifest["rates"][role]
            if (entry.get("role"), entry.get("voice"), entry.get("rate")) != (role, voice, rate):
                raise RuntimeError(f"角色音色或语速不一致：{name}")
            expected_fingerprint = fingerprint({**profile, "role": role, "voice": voice, "rate": rate}, spec.text)
        else:
            expected_fingerprint = legacy_fingerprint(profile, spec.text)
        if entry.get("fingerprint") != expected_fingerprint:
            raise RuntimeError(f"源音频文本指纹与当前课程不一致：{name}，请先运行 generate-audio.py")
    return source, manifest


def _write_revision(path: Path, data: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.next")
    try:
        temporary.write_text(data)
        temporary.replace(path)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise


def _timing_path(output: Path) -> Path:
    # 仅主音频发布事务包含完整时间轴，output 为 <root>/public/audio。
    return output.parents[1] / "assets/source/audio-timings.json"


def recover_directory_transaction(output: Path, revision_path: Path) -> None:
    """Recover an interrupted replacement before reading or publishing a batch."""
    backup = output.parent / f".{output.name}.previous"
    journal = output.parent / f".{output.name}.transaction.json"
    if not journal.exists():
        if backup.exists():
            if output.exists():
                shutil.rmtree(backup)
            else:
                backup.replace(output)
        return
    data = json.loads(journal.read_text())
    if (not isinstance(data, dict) or not isinstance(data.get("hadOutput"), bool)
            or "previousRevision" not in data
            or not isinstance(data["previousRevision"], (str, type(None)))
            or not isinstance(data.get("previousTimings"), (str, type(None)))):
        raise RuntimeError(f"音频事务日志不完整：{journal}")
    if backup.exists():
        if output.exists():
            shutil.rmtree(output)
        backup.replace(output)
    elif not data["hadOutput"] and output.exists():
        shutil.rmtree(output)
    if data["previousRevision"] is None:
        revision_path.unlink(missing_ok=True)
    else:
        revision_path.parent.mkdir(parents=True, exist_ok=True)
        revision_path.write_text(data["previousRevision"])
    if "previousTimings" in data:
        timing_path = _timing_path(output)
        if data["previousTimings"] is None:
            timing_path.unlink(missing_ok=True)
        else:
            timing_path.parent.mkdir(parents=True, exist_ok=True)
            timing_path.write_text(data["previousTimings"])
    journal.unlink()


def _replace_directory_with_revision(
    staging: Path, output: Path, revision_path: Path, revision_data: str,
    timing_data: str | None = None,
) -> None:
    """Replace a complete batch; a journal enables rollback after interruption."""
    output.parent.mkdir(parents=True, exist_ok=True)
    recover_directory_transaction(output, revision_path)
    backup = output.parent / f".{output.name}.previous"
    journal = output.parent / f".{output.name}.transaction.json"
    temporary_journal = journal.with_suffix(".next")
    previous = {
        "hadOutput": output.exists(),
        "previousRevision": revision_path.read_text() if revision_path.exists() else None,
    }
    timing_path = _timing_path(output)
    if timing_data is not None:
        previous["previousTimings"] = timing_path.read_text() if timing_path.exists() else None
    temporary_journal.write_text(json.dumps(previous))
    temporary_journal.replace(journal)
    try:
        if output.exists():
            output.replace(backup)
        staging.replace(output)
        _write_revision(revision_path, revision_data)
        if timing_data is not None:
            _write_revision(timing_path, timing_data)
    except Exception:
        recover_directory_transaction(output, revision_path)
        raise
    journal.unlink()
    if backup.exists():
        shutil.rmtree(backup, ignore_errors=True)


def _write_segment_wav(source: Path, destination: Path, start: int, end: int) -> None:
    with wave.open(str(source), "rb") as source_audio:
        params = source_audio.getparams()
        source_audio.setpos(start)
        frames = source_audio.readframes(end - start)
    destination.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(destination), "wb") as output_audio:
        output_audio.setparams(params)
        output_audio.writeframes(frames)


def _word_slice_specs(root: Path, specs: dict[str, ClipSpec] | None = None) -> list[tuple[ClipSpec, list[str]]]:
    items = json.loads((root / "src/data/characters.json").read_text())
    specs = specs or clip_specs_by_name(root)
    return [
        (specs[f"words/{item['id']}.wav"], list(item.get("words", [])))
        for item in items
        if item.get("words")
    ]


def _read_slice_manifest(path: Path) -> dict:
    try:
        data = json.loads(path.read_text())
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _reusable_slices(manifest: dict) -> dict:
    if (manifest.get("bitrate"), manifest.get("format"), manifest.get("codec")) != (BITRATE, FORMAT, CODEC):
        return {}
    return manifest.get("clips", {})


def _slice_duration_is_valid(path: Path, expected: float | None = None) -> tuple[bool, float]:
    if not valid_m4a(path):
        return False, 0.0
    actual = duration_seconds(path)
    if actual <= 0 or (expected is not None and abs(actual - expected) > max(0.1, expected * 0.05)):
        return False, actual
    if not decoded_audio_valid(path, actual):
        return False, actual
    return True, actual


def _stage_word_slices(
    root: Path,
    source: Path,
    current_words: Path | None,
    staging: Path,
    previous: dict,
    converter: Callable[[Path, Path], None],
    audio_revision: str | None,
    specs: dict[str, ClipSpec] | None = None,
) -> dict:
    """Build and fully validate word slices in an uncommitted directory."""
    staging.mkdir(parents=True, exist_ok=True)
    entries = {}
    for clip, words in _word_slice_specs(root, specs):
        source_path = source / clip.name
        ranges = split_wav_on_pauses(source_path, len(words))
        source_sha = digest(source_path.read_bytes())
        for index, word in enumerate(words):
            relative = f"{clip.name[:-4]}-{index}.m4a"
            destination = staging / relative.removeprefix("words/")
            old = previous.get(relative, {}) if isinstance(previous, dict) else {}
            current = (current_words / destination.name) if current_words else None
            reusable = False
            actual_duration = 0.0
            if isinstance(old, dict) and current is not None and current.is_file():
                expected_duration = old.get("duration")
                reusable = (
                    old.get("sourceSha256") == source_sha
                    and old.get("word") == word
                    and isinstance(old.get("sha256"), str)
                    and digest(current.read_bytes()) == old["sha256"]
                )
                if reusable:
                    reusable, actual_duration = _slice_duration_is_valid(
                        current,
                        float(expected_duration) if isinstance(expected_duration, (int, float)) else None,
                    )
            if reusable:
                shutil.copy2(current, destination)
            else:
                with tempfile.TemporaryDirectory(prefix="hans-word-segment-") as segment_dir:
                    segment = Path(segment_dir) / "segment.wav"
                    _write_segment_wav(source_path, segment, *ranges[index])
                    converter(segment, destination)
                valid, actual_duration = _slice_duration_is_valid(destination)
                if not valid:
                    raise RuntimeError(f"词语切片 M4A 校验失败：{relative}")
            entries[relative] = {
                "word": word,
                "index": index,
                "source": clip.name,
                "sourceSha256": source_sha,
                "sha256": digest(destination.read_bytes()),
                "duration": round(float(actual_duration), 3),
            }
    return {
        "version": 1,
        "format": FORMAT,
        "codec": CODEC,
        "bitrate": BITRATE,
        "audioRevision": audio_revision,
        "clips": entries,
    }


def _current_audio_revision(root: Path) -> str | None:
    manifest = _read_slice_manifest(root / "public/audio/manifest.json")
    if isinstance(manifest.get("revision"), str):
        return manifest["revision"]
    revision = root / "src/data/audio-revision.json"
    try:
        data = json.loads(revision.read_text())
        return data.get("revision") if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def publish_word_slices(root: Path, converter: Callable[[Path, Path], None] = convert_clip) -> dict:
    """Split existing concatenated word WAVs and atomically publish slices."""
    specs = clip_specs_by_name(root)
    source, _ = source_entries(root, specs)
    output = root / "public/audio"
    current_words = output / "words"
    if not current_words.is_dir():
        raise RuntimeError("缺少既有 words 发布目录，先运行主音频发布")
    manifest_path = output / "word-slices-manifest.json"
    recover_directory_transaction(current_words, manifest_path)
    previous_manifest = _read_slice_manifest(manifest_path)
    with tempfile.TemporaryDirectory(prefix="hans-word-slices-", dir=root) as temp_dir:
        staging = Path(temp_dir) / "words"
        staging.mkdir()
        manifest = _stage_word_slices(
            root, source, current_words, staging, _reusable_slices(previous_manifest), converter,
            _current_audio_revision(root), specs,
        )
        manifest_data = json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
        _replace_directory_with_revision(staging, current_words, manifest_path, manifest_data)
    print(f"已生成并校验 {len(manifest['clips'])} 条独立词语切片。", flush=True)
    return manifest


def _write_timing_groups(root: Path, staging: Path, timings: dict) -> None:
    """Keep the full verification index in src and serve only the current theme/book."""
    themes = {
        item["id"]: item.get("theme", "default")
        for item in json.loads((root / "src/data/characters.json").read_text())
    }
    groups = {}
    for key, cues in timings.items():
        section, clip = key.split("/", 1)
        group = clip.rsplit("-", 1)[0] if section == "books" else themes[clip]
        if not isinstance(group, str) or not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", group):
            raise ValueError(f"非法时间轴分组：{group}")
        groups.setdefault((section, group), {})[key] = cues
    for (section, group), values in groups.items():
        path = staging / "timings" / section / (group + ".json")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(values, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n")


def _guide_trim_ms(path: Path) -> int:
    """只裁末尾连续的低能量帧，给尾音保留 200 ms，不动源录音。"""
    with wave.open(str(path), "rb") as audio:
        frame = audio.getframerate() // 100
        end = audio.getnframes()
        for quiet in range(end // frame):
            audio.setpos(end - (quiet + 1) * frame)
            samples = struct.unpack(f"<{frame}h", audio.readframes(frame))
            if sum(x * x for x in samples) > frame * 32768**2 * 1e-4:
                return max(0, quiet * 10 - 200)
    return 0


def publish(root: Path, converter: Callable[[Path, Path], None] = convert_clip) -> dict:
    recover_directory_transaction(root / "public/audio", root / "src/data/audio-revision.json")
    specs = clip_specs_by_name(root)
    source, source_manifest = source_entries(root, specs)
    clips = source_manifest["clips"]
    output = root / "public/audio"
    revision_entries = {}
    with tempfile.TemporaryDirectory(prefix="hans-audio-publish-", dir=root) as temp_dir:
        staging = Path(temp_dir) / "audio"
        # 星灯岛引导和字词连读单独制作，整批替换课程时一并保留。
        if (output / "island").is_dir():
            shutil.copytree(output / "island", staging / "island")
        # 连读 WAV 仍参与完整性检查和切片，客户端只点读单个词。
        # 仅复用同码率、源文件及压缩文件哈希同时匹配的音频，仍进行完整解码校验。
        cached = _reusable_slices(_read_slice_manifest(output / "manifest.json")) if converter is convert_clip else {}
        main_clips = sorted(name for name in clips if not name.startswith("words/"))
        for index, name in enumerate(main_clips, start=1):
            source_path = source / name
            published_name = f"{name[:-4]}{EXTENSION}"
            destination = staging / published_name
            old = cached.get(published_name, {})
            current = output / published_name
            trim = _guide_trim_ms(source_path) if name in ("guides/listen.wav", "guides/retry.wav") else 0
            with wave.open(str(source_path), "rb") as audio:
                rate = audio.getframerate()
                frames = audio.getnframes() - trim * rate // 1000
                expected_duration = frames / rate
            if (isinstance(old, dict) and old.get("sourceSha256") == clips[name]["sha256"]
                    and old.get("trimEndMs", 0) == trim
                    and current.is_file() and old.get("sha256") == digest(current.read_bytes())):
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(current, destination)
            elif trim:
                shortened = Path(temp_dir) / name
                _write_segment_wav(source_path, shortened, 0, frames)
                converter(shortened, destination)
            else:
                converter(source_path, destination)
            if not valid_m4a(destination):
                raise RuntimeError(f"压缩 M4A 校验失败：{published_name}")
            actual_duration = duration_seconds(destination)
            if actual_duration <= 0 or abs(actual_duration - expected_duration) > max(0.1, expected_duration * 0.05):
                raise RuntimeError(f"压缩 M4A 时长校验失败：{published_name}")
            if not decoded_audio_valid(destination, expected_duration):
                raise RuntimeError(f"压缩 M4A 解码校验失败：{published_name}")
            revision_entries[published_name] = {
                "fingerprint": clips[name]["fingerprint"],
                "sourceSha256": clips[name]["sha256"],
                "sha256": digest(destination.read_bytes()),
                "duration": round(actual_duration, 3),
            }
            spec = specs[name]
            if trim:
                revision_entries[published_name]["trimEndMs"] = trim
            revision_entries[published_name]["role"] = spec.role
            if index % 50 == 0 or index == len(main_clips):
                print(f"已压缩并校验 {index}/{len(main_clips)}", flush=True)
        old_words = output / "words"
        old_slice_manifest = output / "word-slices-manifest.json"
        previous_slices = _read_slice_manifest(old_slice_manifest)
        slice_manifest = None
        if any(name.startswith("words/") for name in clips):
            slice_manifest = _stage_word_slices(
                root,
                source,
                old_words if old_words.is_dir() else None,
                staging / "words",
                _reusable_slices(previous_slices),
                converter,
                None,
                specs,
            )
        timings = {
            name[:-4]: entry["timings"]
            for name, entry in clips.items()
            if specs[name].emit_timings
            and isinstance(entry.get("timings"), list)
            and entry["timings"]
        }
        _write_timing_groups(root, staging, timings)
        payload = {"main": revision_entries, "words": slice_manifest, "timings": timings, "bitrate": BITRATE}
        revision = digest(json.dumps(payload, sort_keys=True).encode())[:16]
        manifest = {
            "clips": revision_entries,
            "codec": CODEC,
            "format": FORMAT,
            "bitrate": BITRATE,
            "generatorVersion": source_manifest.get("generatorVersion", 1),
            "provider": source_manifest.get("provider", "edge-tts"),
            "rate": source_manifest.get("rate"),
            "revision": revision,
            "voice": source_manifest.get("voice"),
            "voices": source_manifest.get("voices"),
            "rates": source_manifest.get("rates"),
        }
        if slice_manifest is not None:
            slice_manifest["audioRevision"] = revision
            (staging / "word-slices-manifest.json").write_text(
                json.dumps(slice_manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
            )
        (staging / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2, sort_keys=True) + "\n")
        revision_data = json.dumps({"format": FORMAT, "revision": revision}, ensure_ascii=False, indent=2) + "\n"
        timing_data = json.dumps(timings, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
        _replace_directory_with_revision(staging, output, root / "src/data/audio-revision.json", revision_data, timing_data)
    print(f"已发布 {len(revision_entries)} 段 {manifest['codec']}/M4A，批次 {manifest['revision']}。", flush=True)
    return manifest


def run() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    try:
        publish(args.root)
    except (OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"压缩发布未完成：{error}") from error


if __name__ == "__main__":
    run()
