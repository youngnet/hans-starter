"""压缩发布的离线校验与失败原子性测试。"""

import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import wave

spec = importlib.util.spec_from_file_location("compress_audio", Path(__file__).with_name("compress-audio.py"))
compressor = importlib.util.module_from_spec(spec)
spec.loader.exec_module(compressor)


def write_wav(path, value=1):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(44100)
        audio.writeframes(bytes([value, 0]) * 4410)


class CompressionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / "assets/source/audio"
        self.source.mkdir(parents=True)
        (self.root / "src/data").mkdir(parents=True)
        (self.root / "src/data/characters.json").write_text(json.dumps([{"id": "ri", "char": "日", "word": "日出", "meaning": "日就是太阳。"}]))
        (self.root / "src/data/guides.json").write_text("{}")
        write_wav(self.source / "ri.wav")
        write_wav(self.source / "stories/ri.wav")
        profile = {"provider": "edge-tts", "generatorVersion": 1, "voice": "zh-CN-XiaoxiaoNeural", "rate": "-10%"}
        texts = {"ri.wav": "日。日出。", "stories/ri.wav": "日。日出。日就是太阳。"}
        (self.source / "manifest.json").write_text(json.dumps({
            **profile,
            "revision": "oldrevision00001",
            "clips": {name: {"fingerprint": compressor.digest(json.dumps({**profile, "text": text}, ensure_ascii=False, sort_keys=True).encode()), "sha256": compressor.digest((self.source / name).read_bytes())} for name, text in texts.items()},
        }))

    def test_multi_part_story_ids_stay_within_guides(self):
        path = self.root / "src/data/guides.json"
        path.write_text(json.dumps({"morph-mu-eye": "目，像一只眼睛。"}))
        self.assertEqual(compressor.content_clips(self.root)[-1].name, "guides/morph-mu-eye.wav")
        for bad in ("morph-../mu", "-mu", "morph--mu", "morph-"):
            path.write_text(json.dumps({bad: "不可用"}))
            with self.assertRaises(ValueError):
                compressor.content_clips(self.root)

    def test_role_rate_is_independent_from_narrator_and_must_match(self):
        (self.root / "src/data/guides.json").write_text(json.dumps({"play":"玩吧。"}))
        write_wav(self.source / "guides/play.wav")
        path = self.source / "manifest.json"
        doc = json.loads(path.read_text())
        doc.update(generatorVersion=2,voices={"rabbit":"zh-CN-XiaoyiNeural","narrator":doc["voice"]},
                   rates={"rabbit":"-5%","narrator":"-10%"})
        for spec in compressor.content_clips(self.root):
            settings = dict(role=spec.role, voice=doc["voices"][spec.role], rate=doc["rates"][spec.role])
            profile = dict(provider="edge-tts", generatorVersion=2, **settings)
            doc["clips"][spec.name] = dict(**settings, sha256=compressor.digest((self.source / spec.name).read_bytes()),
                fingerprint=compressor.fingerprint(profile, spec.text))
        path.write_text(json.dumps(doc))
        compressor.source_entries(self.root)
        doc["clips"]["guides/play.wav"]["rate"]="-10%"
        path.write_text(json.dumps(doc))
        with self.assertRaises(RuntimeError):
            compressor.source_entries(self.root)

    def test_stale_text_fingerprint_is_rejected_before_conversion(self):
        (self.root / "src/data/characters.json").write_text(json.dumps([{"id": "ri", "char": "日", "word": "日出", "meaning": "修改后的解释。"}]))
        with self.assertRaisesRegex(RuntimeError, "指纹"):
            compressor.source_entries(self.root)

    def test_content_clips_expose_roles_and_sentence_timing(self):
        (self.root / "src/data/characters.json").write_text(json.dumps([{
            "id": "ri", "char": "日", "word": "日出", "meaning": "日就是太阳。",
            "words": ["日出", "日历"], "sentence": "我们看日出。", "question": "看到了吗？",
        }], ensure_ascii=False))
        (self.root / "src/data/guides.json").write_text(json.dumps({"learn": "跟我读。"}, ensure_ascii=False))
        clips = compressor.content_clips(self.root)
        by_name = {clip.name: clip for clip in clips}
        self.assertEqual(by_name["ri.wav"].role, "narrator")
        self.assertFalse(by_name["ri.wav"].emit_timings)
        self.assertEqual(by_name["words/ri.wav"].role, "narrator")
        self.assertEqual(by_name["sentences/ri.wav"].role, "narrator")
        self.assertTrue(by_name["sentences/ri.wav"].emit_timings)
        self.assertEqual(by_name["guides/learn.wav"].role, "rabbit")

    def test_content_clips_include_book_pages_and_deduplicated_body_letters(self):
        books = [{
            "id": "sun",
            "title": "日出",
            "level": 1,
            "threshold": 8,
            "pages": [
                {"text": "日出，龘。", "image": "sun-0", "alt": "太阳升起", "spots": []},
                {"text": "龘在山上。", "image": "sun-1", "alt": "山", "spots": []},
                {"text": "月亮。", "image": "sun-2", "alt": "月亮", "spots": []},
                {"text": "日月。", "image": "sun-3", "alt": "日月", "spots": []},
            ],
        }]
        (self.root / "src/data/books.json").write_text(json.dumps(books, ensure_ascii=False))
        clips = compressor.content_clips(self.root)
        by_name = {clip.name: clip for clip in clips}
        self.assertEqual(by_name["books/sun-0.wav"].text, "日出，龘。")
        self.assertEqual(by_name["books/sun-0.wav"].role, "narrator")
        self.assertTrue(by_name["books/sun-0.wav"].emit_timings)
        self.assertEqual(by_name["letters/26085.wav"].text, "日。")
        self.assertEqual(by_name["letters/40856.wav"].text, "龘。")
        self.assertEqual(by_name["letters/26376.wav"].text, "月。")
        self.assertEqual(sum(clip.name == "letters/26085.wav" for clip in clips), 1)

    def test_book_ids_and_page_count_are_validated(self):
        books_path = self.root / "src/data/books.json"
        page = {"text": "日。", "image": "", "alt": "", "spots": []}
        for book_id in ("Sun", "sun_1", "sun--east"):
            books_path.write_text(json.dumps([{
                "id": book_id, "title": "太阳", "level": 1, "threshold": 8,
                "pages": [page] * 4,
            }], ensure_ascii=False))
            with self.assertRaises(ValueError):
                compressor.content_clips(self.root)
        books_path.write_text(json.dumps([{
            "id": "sun", "title": "太阳", "level": 1, "threshold": 8,
            "pages": [page] * 3,
        }], ensure_ascii=False))
        with self.assertRaises(ValueError):
            compressor.content_clips(self.root)

    def test_split_wav_on_pauses_returns_requested_word_segments(self):
        source = self.root / "words.wav"
        with wave.open(str(source), "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(44100)
            for duration in [0.25, 0.35, 0.25]:
                audio.writeframes(bytes([80, 0]) * int(44100 * duration))
                audio.writeframes(bytes(2) * int(44100 * 0.55))
        segments = compressor.split_wav_on_pauses(source, 3)
        self.assertEqual(len(segments), 3)
        self.assertTrue(all(end > start for start, end in segments))

    def test_interrupted_publish_restores_old_directory_and_revision_on_recovery(self):
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        (output / "old.m4a").write_bytes(b"old")
        staging = self.root / "staging"
        staging.mkdir()
        (staging / "new.m4a").write_bytes(b"new")
        revision = self.root / "src/data/audio-revision.json"
        revision.write_text("old revision")
        with patch.object(compressor, "_write_revision", side_effect=KeyboardInterrupt):
            with self.assertRaises(KeyboardInterrupt):
                compressor._replace_directory_with_revision(staging, output, revision, "new revision")
        compressor.recover_directory_transaction(output, revision)
        self.assertEqual((output / "old.m4a").read_bytes(), b"old")
        self.assertFalse((output / "new.m4a").exists())
        self.assertEqual(revision.read_text(), "old revision")

    def test_interruption_after_timing_write_restores_both_metadata_files(self):
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        (output / "old.m4a").write_bytes(b"old")
        staging = self.root / "staging"
        staging.mkdir()
        revision = self.root / "src/data/audio-revision.json"
        timings = self.root / "assets/source/audio-timings.json"
        revision.write_text("old revision")
        timings.write_text("old timings")
        write = compressor._write_revision

        def interrupt(path, data):
            write(path, data)
            if path == timings:
                raise KeyboardInterrupt

        with patch.object(compressor, "_write_revision", side_effect=interrupt):
            with self.assertRaises(KeyboardInterrupt):
                compressor._replace_directory_with_revision(staging, output, revision, "new revision", "new timings")
        compressor.recover_directory_transaction(output, revision)
        self.assertEqual((output / "old.m4a").read_bytes(), b"old")
        self.assertEqual(revision.read_text(), "old revision")
        self.assertEqual(timings.read_text(), "old timings")

    def test_explicit_ffmpeg_encodes_aac_without_lowering_sample_rate(self):
        with patch.dict(os.environ, {"HANS_FFMPEG": "/temporary/ffmpeg"}), patch.object(compressor.subprocess, "run") as run:
            compressor.convert_clip(self.source / "ri.wav", self.root / "ri.m4a")
        command = run.call_args.args[0]
        self.assertEqual(command[0], "/temporary/ffmpeg")
        self.assertEqual(command[command.index("-c:a") + 1], "aac")
        self.assertEqual(command[command.index("-ar") + 1], "44100")

    def test_encoder_failure_does_not_publish_low_quality_pcm_fallback(self):
        error = subprocess.CalledProcessError(1, "afconvert", stderr=b"unknown or an unparseable PCM format")
        with patch.dict(os.environ, {}, clear=True), patch.object(compressor.shutil, "which", side_effect=lambda name: "/usr/bin/afconvert" if name == "afconvert" else None), patch.object(compressor.subprocess, "run", side_effect=error) as run:
            with self.assertRaises(subprocess.CalledProcessError):
                compressor.convert_clip(self.source / "ri.wav", self.root / "ri.m4a")
        self.assertEqual(run.call_count, 1)

    def test_backup_rename_failure_leaves_live_audio_untouched(self):
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        (output / "old.m4a").write_bytes(b"old")
        staging = self.root / "staging"
        staging.mkdir()
        revision = self.root / "src/data/audio-revision.json"
        revision.write_text("old revision")
        replace = Path.replace

        def failing_replace(path, destination):
            if path == output:
                raise OSError("cannot move live directory")
            return replace(path, destination)

        with patch.object(Path, "replace", failing_replace):
            with self.assertRaisesRegex(OSError, "cannot move"):
                compressor._replace_directory_with_revision(staging, output, revision, "new revision")
        self.assertEqual((output / "old.m4a").read_bytes(), b"old")
        self.assertEqual(revision.read_text(), "old revision")

    def test_publish_converts_every_source_clip_and_writes_m4a_manifest(self):
        island = self.root / "public/audio/island"
        (island / "words").mkdir(parents=True)
        (island / "welcome.m4a").write_bytes(b"guide")
        (island / "words/feng-0.m4a").write_bytes(b"pair")

        def fake_convert(source, destination):
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "codec_for_m4a", return_value="aac"), patch.object(compressor, "duration_seconds", return_value=0.1), patch.object(compressor, "decoded_audio_valid", return_value=True):
            manifest = compressor.publish(self.root, converter=fake_convert)
        self.assertTrue((self.root / "public/audio/ri.m4a").is_file())
        self.assertEqual((island / "welcome.m4a").read_bytes(), b"guide")
        self.assertEqual((island / "words/feng-0.m4a").read_bytes(), b"pair")
        self.assertEqual(manifest["format"], "m4a")
        self.assertEqual(manifest["codec"], "aac")
        self.assertEqual(list(manifest["clips"]), ["ri.m4a", "stories/ri.m4a"])

    def test_invalid_source_manifest_preserves_existing_published_resources(self):
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        old = output / "old.m4a"
        old.write_bytes(b"old")
        (self.source / "ri.wav").write_bytes(b"not wav")
        with self.assertRaisesRegex(RuntimeError, "源 WAV 校验失败"):
            compressor.publish(self.root)
        self.assertEqual(old.read_bytes(), b"old")

    def test_revision_write_failure_restores_old_audio_and_revision(self):
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        old_audio = output / "old.m4a"
        old_audio.write_bytes(b"old")
        revision = self.root / "src/data/audio-revision.json"
        revision.write_text('{"format":"m4a","revision":"old"}\n')

        def fake_convert(source, destination):
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "codec_for_m4a", return_value="aac"), patch.object(compressor, "duration_seconds", return_value=0.1), patch.object(compressor, "decoded_audio_valid", return_value=True), patch.object(
            compressor, "_write_revision", side_effect=OSError("disk full")
        ):
            with self.assertRaisesRegex(OSError, "disk full"):
                compressor.publish(self.root, converter=fake_convert)
        self.assertEqual(old_audio.read_bytes(), b"old")
        self.assertEqual(revision.read_text(), '{"format":"m4a","revision":"old"}\n')

    def test_decode_failure_preserves_existing_published_resources(self):
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        old = output / "old.m4a"
        old.write_bytes(b"old")

        def fake_convert(source, destination):
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "codec_for_m4a", return_value="aac"), patch.object(compressor, "duration_seconds", return_value=0.1), patch.object(compressor, "decoded_audio_valid", return_value=False):
            with self.assertRaisesRegex(RuntimeError, "解码校验失败"):
                compressor.publish(self.root, converter=fake_convert)
        self.assertEqual(old.read_bytes(), b"old")

    def test_duration_failure_preserves_existing_published_resources(self):
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        old = output / "old.m4a"
        old.write_bytes(b"old")

        def fake_convert(source, destination):
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "codec_for_m4a", return_value="aac"), patch.object(compressor, "duration_seconds", return_value=9.9):
            with self.assertRaisesRegex(RuntimeError, "时长校验失败"):
                compressor.publish(self.root, converter=fake_convert)
        self.assertEqual(old.read_bytes(), b"old")

    def _add_word_source(self):
        item = {"id": "ri", "char": "日", "word": "日出", "meaning": "日就是太阳。", "words": ["日出", "日历"]}
        (self.root / "src/data/characters.json").write_text(json.dumps([item], ensure_ascii=False))
        word_source = self.source / "words/ri.wav"
        word_source.parent.mkdir(parents=True, exist_ok=True)
        with wave.open(str(word_source), "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(44100)
            for duration in [0.25, 0.25]:
                audio.writeframes(bytes([80, 0]) * int(44100 * duration))
                audio.writeframes(bytes(2) * int(44100 * 0.55))
        manifest = json.loads((self.source / "manifest.json").read_text())
        manifest["clips"]["words/ri.wav"] = {
            "fingerprint": compressor.legacy_fingerprint(
                {key: manifest[key] for key in ("provider", "generatorVersion", "voice", "rate")},
                "日出。日历。",
            ),
            "sha256": compressor.digest(word_source.read_bytes()),
        }
        (self.source / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False))

    def test_word_slice_reuse_requires_file_hash_decode_and_duration(self):
        self._add_word_source()
        (self.root / "public/audio/words").mkdir(parents=True)
        conversions = []

        def fake_convert(source, destination):
            conversions.append(destination.name)
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "duration_seconds", return_value=0.2), patch.object(compressor, "decoded_audio_valid", return_value=True):
            first = compressor.publish_word_slices(self.root, converter=fake_convert)
        self.assertEqual(len(conversions), 2)
        conversions.clear()
        current = self.root / "public/audio/words/ri-0.m4a"
        current.write_bytes(b"tampered")
        decoded = lambda path, expected: path.parent != current.parent
        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "duration_seconds", return_value=0.2), patch.object(compressor, "decoded_audio_valid", side_effect=decoded):
            compressor.publish_word_slices(self.root, converter=fake_convert)
        self.assertEqual(len(conversions), 2)
        self.assertEqual(first["clips"]["words/ri-0.m4a"]["word"], "日出")

    def test_old_bitrate_slices_are_reencoded_even_if_the_source_is_the_same(self):
        self._add_word_source()
        (self.root / "public/audio/words").mkdir(parents=True)
        converted = []

        def convert(source, destination):
            converted.append(destination.name)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "duration_seconds", return_value=0.2), patch.object(compressor, "decoded_audio_valid", return_value=True):
            old = compressor.publish_word_slices(self.root, converter=convert)
            old["bitrate"] = 64000
            (self.root / "public/audio/word-slices-manifest.json").write_text(json.dumps(old))
            converted.clear()
            compressor.publish_word_slices(self.root, converter=convert)
        self.assertEqual(converted, ["ri-0.m4a", "ri-1.m4a"])

    def test_publish_stages_word_slices_before_replacing_main_audio(self):
        self._add_word_source()
        output = self.root / "public/audio"
        output.mkdir(parents=True)
        old = output / "old.m4a"
        old.write_bytes(b"old")

        def fake_convert(source, destination):
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        duration = lambda path: 1.6 if "words/ri" in str(path) else 0.1
        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "duration_seconds", side_effect=duration), patch.object(compressor, "decoded_audio_valid", return_value=True), patch.object(compressor, "_stage_word_slices", side_effect=RuntimeError("slice failed")):
            with self.assertRaisesRegex(RuntimeError, "slice failed"):
                compressor.publish(self.root, converter=fake_convert)
        self.assertEqual(old.read_bytes(), b"old")

    def test_slice_manifest_is_tied_to_main_audio_revision(self):
        self._add_word_source()

        def fake_convert(source, destination):
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        duration = lambda path: 1.6 if "words/ri" in str(path) else 0.1
        with patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "duration_seconds", side_effect=duration), patch.object(compressor, "decoded_audio_valid", return_value=True):
            manifest = compressor.publish(self.root, converter=fake_convert)
        slices = json.loads((self.root / "public/audio/word-slices-manifest.json").read_text())
        self.assertEqual(slices["audioRevision"], manifest["revision"])
        self.assertNotIn("words/ri.m4a", manifest["clips"])
        self.assertFalse((self.root / "public/audio/words/ri.m4a").exists())
        self.assertTrue((self.source / "words/ri.wav").is_file())
        self.assertEqual(set(slices["clips"]), {"words/ri-0.m4a", "words/ri-1.m4a"})
        self.assertEqual(slices["bitrate"], 36000)
        self.assertEqual(manifest["bitrate"], slices["bitrate"])

    def test_publish_builds_clip_specs_once_for_the_batch(self):
        calls = []
        original = compressor.clip_specs_by_name

        def record(root):
            calls.append(root)
            return original(root)

        def fake_convert(source, destination):
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(b"....ftypM4A " + source.read_bytes())

        with patch.object(compressor, "clip_specs_by_name", side_effect=record), patch.object(compressor, "valid_m4a", return_value=True), patch.object(compressor, "duration_seconds", return_value=0.1), patch.object(compressor, "decoded_audio_valid", return_value=True):
            compressor.publish(self.root, converter=fake_convert)
        self.assertLessEqual(len(calls), 2)


if __name__ == "__main__":
    unittest.main()
