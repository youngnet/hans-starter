"""离线验证音频换源、增量生成和失败时保留旧资源。"""

import importlib.util
import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import wave

spec = importlib.util.spec_from_file_location("generate_audio", Path(__file__).with_name("generate-audio.py"))
generator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generator)


def write_wav(path, value=1):
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(44100)
        audio.writeframes(bytes([value, 0]) * 4410)


class GenerationTests(unittest.IsolatedAsyncioTestCase):
    def test_quiz_tail_trim_keeps_internal_pause_and_final_syllable(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "retry.wav"
            sound = bytes([0, 8]) * 4410
            for tail_ms, trimmed in [(0, 0), (120, 0), (900, 700)]:
                with wave.open(str(path), "wb") as wav:
                    wav.setparams((1, 2, 44100, 0, "NONE", ""))
                    wav.writeframes(sound + bytes(44100) + sound + bytes(2 * (44100 * tail_ms // 1000)))
                self.assertEqual(generator._COMPRESS._guide_trim_ms(path), trimmed)

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        data = self.root / "src/data"
        data.mkdir(parents=True)
        self.items = [{"id": "ri", "char": "日", "word": "日出", "meaning": "日就是太阳。"}]
        (data / "characters.json").write_text(json.dumps(self.items))
        (data / "guides.json").write_text(json.dumps({"learn": "点喇叭，跟我读。"}))
        self.calls = []

    async def synthesize(self, text, destination, voice, rate, capture_timings=False):
        self.calls.append((text, voice, rate))
        write_wav(destination, len(self.calls))

    async def generate(self, **kwargs):
        with patch.object(generator, "synthesize", self.synthesize), patch.object(generator, "publish_audio", return_value={}):
            return await generator.generate(self.root, **kwargs)

    def publish_fixture(self, root):
        def convert(source, destination):
            destination.parent.mkdir(exist_ok=True, parents=True)
            destination.write_bytes(source.read_bytes())

        with patch.object(generator._COMPRESS, "valid_m4a", return_value=True), \
                patch.object(generator._COMPRESS, "duration_seconds", return_value=0.1), \
                patch.object(generator._COMPRESS, "decoded_audio_valid", return_value=True):
            return generator._COMPRESS.publish(root, converter=convert)

    async def test_rhyme_alternates_rabbit_and_narrator_and_validates_names(self):
        path = self.root / "src/data/rhymes.json"
        rhyme = {"id": "park", "title": "小船", "lines": ["小船摇", "摇呀摇", "哪里去", "小石桥"]}
        path.write_text(json.dumps([rhyme]))
        result = await self.generate(rabbit_voice="zh-CN-XiaoyiNeural", rabbit_rate="-5%")
        for i, line in enumerate(rhyme["lines"]):
            entry = result["clips"][f"rhymes/park-{i}.wav"]
            self.assertEqual(entry["role"], "rabbit" if i % 2 == 0 else "narrator")
            self.assertIn((line, entry["voice"], entry["rate"]), self.calls)
        for bad in [[rhyme, rhyme], [{**rhyme, "id": "../park"}], [{**rhyme, "lines": [""]}]]:
            path.write_text(json.dumps(bad))
            with self.assertRaises(ValueError):
                generator._COMPRESS.content_clips(self.root)

    async def test_failed_publish_keeps_previous_timings_during_encoding(self):
        timing_path = self.root / "assets/source/audio-timings.json"
        timing_path.parent.mkdir(parents=True, exist_ok=True)
        timing_path.write_text("old timings")

        def fail(root):
            self.assertEqual(timing_path.read_text(), "old timings")
            raise OSError("encoder unavailable")

        with patch.object(generator, "synthesize", self.synthesize), patch.object(generator, "publish_audio", side_effect=fail):
            with self.assertRaises(OSError):
                await generator.generate(self.root)
        self.assertEqual(timing_path.read_text(), "old timings")

    async def test_existing_system_audio_is_replaced_without_trusting_wav_alone(self):
        write_wav(self.root / "assets/source/audio/ri.wav", 99)
        await self.generate()
        self.assertEqual([c[0] for c in self.calls], ["日。日出。", "日。日出。日就是太阳。", "点喇叭，跟我读。"])
        manifest = json.loads((self.root / "assets/source/audio/manifest.json").read_text())
        self.assertEqual(manifest["provider"], "edge-tts")
        self.assertEqual(len(manifest["clips"]), 3)

    async def test_books_generate_page_clips_and_deduplicated_isolated_letters(self):
        page = lambda index, text: {
            "text": text, "image": f"sun-{index}", "alt": "", "spots": [],
        }
        books = [{
            "id": "sun", "title": "日出", "level": 1, "threshold": 8,
            "pages": [page(0, "日出，龘。"), page(1, "龘在山上。"),
                      page(2, "月亮。"), page(3, "日月。")],
        }]
        (self.root / "src/data/books.json").write_text(json.dumps(books, ensure_ascii=False))
        await self.generate()
        self.assertIn("日出，龘。", [call[0] for call in self.calls])
        self.assertIn("龘。", [call[0] for call in self.calls])
        self.assertEqual([text for text, _, _ in self.calls].count("日。"), 1)
        manifest = json.loads((self.root / "assets/source/audio/manifest.json").read_text())
        self.assertIn("books/sun-0.wav", manifest["clips"])
        self.assertIn("letters/40856.wav", manifest["clips"])
        self.assertEqual(manifest["clips"]["books/sun-0.wav"]["role"], "narrator")

    async def test_page_readings_follow_source_and_reject_invalid_positions(self):
        data = self.root / "src/data"
        pages = [{"text": "来了。", "readings": {"1": "le5"}}] + [{"text": "月。"}] * 3
        books = [{"id": "sun", "pages": pages}]
        (data / "books.json").write_text(json.dumps(books))
        (data / "readings.json").write_text(json.dumps({"le5": {"book": "sun-0", "start": 10, "end": 80}}))
        result = await self.generate()
        self.assertIn("readings/le5.wav", result["clips"])
        self.assertFalse(any("books/" in text for text, _, _ in self.calls))
        path = self.root / "assets/source/audio/readings/le5.wav"
        with wave.open(str(path), "rb") as audio:
            self.assertAlmostEqual(audio.getnframes() / audio.getframerate(), 0.32, places=3)
        before = path.read_bytes()
        source = self.root / "assets/source/audio/books/sun-0.wav"
        source.write_bytes(b"broken")
        await self.generate()
        self.assertNotEqual(hashlib.sha256(path.read_bytes()).digest(), hashlib.sha256(before).digest())
        with self.assertRaises(ValueError):
            generator.extract_reading(source, path, 0, 150)
        for readings in [{"3": "le5"}, {"2": "le5"}, {"1": "../x"}, {"01": "le5"}]:
            pages[0]["readings"] = readings
            (data / "books.json").write_text(json.dumps(books))
            with self.assertRaises(ValueError):
                generator._COMPRESS.content_clips(self.root)

    async def test_book_word_boundaries_are_persisted_under_book_key(self):
        page = lambda index, text: {
            "text": text, "image": f"sun-{index}", "alt": "", "spots": [],
        }
        (self.root / "src/data/books.json").write_text(json.dumps([{
            "id": "sun", "title": "日出", "level": 1, "threshold": 8,
            "pages": [page(0, "日出。"), page(1, "山。"), page(2, "月。"), page(3, "天。")],
        }], ensure_ascii=False))

        async def synthesize_with_boundaries(text, destination, voice, rate, capture_timings=False):
            write_wav(destination, 2)
            return [{"text": "日出", "startMs": 120, "endMs": 640}] if capture_timings else []

        with patch.object(generator, "synthesize", synthesize_with_boundaries), patch.object(generator, "publish_audio", self.publish_fixture):
            await generator.generate(self.root)
        timings = json.loads((self.root / "assets/source/audio-timings.json").read_text())
        chunk = json.loads((self.root / "public/audio/timings/books/sun.json").read_text())
        self.assertEqual(chunk["books/sun-0"], timings["books/sun-0"])
        self.assertEqual(timings["books/sun-0"], [{"text": "日出", "startMs": 120, "endMs": 640}])

    async def test_word_boundary_events_are_written_as_measured_sentence_timings(self):
        async def synthesize_with_boundaries(text, destination, voice, rate, capture_timings=False):
            write_wav(destination, 2)
            return [{"text": "日出", "startMs": 120, "endMs": 640}]

        with patch.object(generator, "synthesize", synthesize_with_boundaries), patch.object(generator, "publish_audio", self.publish_fixture):
            self.items[0]["sentence"] = "我们看日出。"
            self.items[0]["question"] = "看到了吗？"
            (self.root / "src/data/characters.json").write_text(json.dumps(self.items, ensure_ascii=False))
            await generator.generate(self.root)
        timings = json.loads((self.root / "assets/source/audio-timings.json").read_text())
        self.assertEqual(timings, {"sentences/ri": [{"text": "日出", "startMs": 120, "endMs": 640}]})

    async def test_polyphonic_characters_use_word_context_without_an_isolated_reading(self):
        examples = [("fa-hair", "发", "头发"), ("bei", "背", "后背"),
                    ("chang-long", "长", "长彩带"), ("zhong-heavy", "重", "重一点"),
                    ("gei", "给", "给你"), ("sao", "扫", "扫地"),
                    ("qie", "茄", "茄子"), ("xiao-school", "校", "学校")]
        self.items = [{"id": key, "char": char, "word": word, "meaning": "和家长一起读。"}
                      for key, char, word in examples]
        (self.root / "src/data/characters.json").write_text(json.dumps(self.items))
        await self.generate()
        texts = [call[0] for call in self.calls]
        for _, char, word in examples:
            self.assertIn(f"{word}。", texts)
            self.assertIn(f"{word}。和家长一起读。", texts)
            self.assertFalse(any(text.startswith(f"{char}。") for text in texts))

    async def test_new_words_and_sentence_are_generated_and_updated_independently(self):
        self.items[0].update(words=["日出", "日历"], sentence="日历上画着一只小鸟。", question="你想画什么？")
        (self.root / "src/data/characters.json").write_text(json.dumps(self.items))
        await self.generate()
        self.assertIn("日出。日历。", [c[0] for c in self.calls])
        self.assertIn("日历上画着一只小鸟。你想画什么？", [c[0] for c in self.calls])
        self.calls.clear()
        self.items[0]["sentence"] = "我们在日历上画一朵花。"
        (self.root / "src/data/characters.json").write_text(json.dumps(self.items))
        await self.generate()
        self.assertEqual([c[0] for c in self.calls], ["我们在日历上画一朵花。你想画什么？"])

    async def test_unchanged_clips_are_reused_but_changed_text_is_regenerated(self):
        await self.generate()
        previous = json.loads((self.root / "assets/source/audio/manifest.json").read_text())
        self.calls.clear()
        await self.generate()
        self.assertEqual(self.calls, [])
        self.items[0]["meaning"] = "早上太阳升起来。"
        (self.root / "src/data/characters.json").write_text(json.dumps(self.items))
        await self.generate()
        self.assertEqual([c[0] for c in self.calls], ["日。日出。早上太阳升起来。"])
        current = json.loads((self.root / "assets/source/audio/manifest.json").read_text())
        self.assertNotEqual(current["revision"], previous["revision"])

    async def test_voice_rate_changes_and_corrupted_files_are_not_reused(self):
        await self.generate()
        self.calls.clear()
        await self.generate(rate="-20%")
        self.assertEqual(len(self.calls), 3)
        self.calls.clear()
        await self.generate(voice="zh-CN-XiaoyiNeural", rate="-20%")
        self.assertEqual(len(self.calls), 3)
        (self.root / "assets/source/audio/ri.wav").write_bytes(b"broken")
        self.calls.clear()
        await self.generate(voice="zh-CN-XiaoyiNeural", rate="-20%")
        self.assertEqual([c[0] for c in self.calls], ["日。日出。"])

    async def test_v1_cache_is_not_reused_for_a_role_with_a_different_voice(self):
        await self.generate(rabbit_voice=generator.RABBIT_VOICE, rabbit_rate=generator.RABBIT_RATE)
        output = self.root / "assets/source/audio"
        old_profile = {
            "provider": "edge-tts", "generatorVersion": 1,
            "voice": "zh-CN-XiaoxiaoNeural", "rate": "-10%",
        }
        old = json.loads((output / "manifest.json").read_text())
        old["generatorVersion"] = 1
        old["voice"] = old_profile["voice"]
        old["rate"] = old_profile["rate"]
        for name, entry in old["clips"].items():
            spec = next(clip for clip in generator._COMPRESS.content_clips(self.root) if clip.name == name)
            entry.pop("role", None)
            entry.pop("voice", None)
            entry.pop("rate", None)
            entry["fingerprint"] = generator._COMPRESS.legacy_fingerprint(old_profile, spec.text)
        (output / "manifest.json").write_text(json.dumps(old))
        self.calls.clear()

        await self.generate(rabbit_voice=generator.RABBIT_VOICE, rabbit_rate=generator.RABBIT_RATE)

        self.assertEqual([call[0] for call in self.calls], ["点喇叭，跟我读。"])

    async def test_edge_word_boundary_is_explicit_and_only_requested_for_sentences(self):
        calls = []

        class FakeCommunicate:
            def __init__(self, text, voice, rate=None, **kwargs):
                calls.append((text, voice, rate, kwargs))

            async def stream(self):
                yield {"type": "audio", "data": b"audio"}

        class FakeEdge:
            Communicate = FakeCommunicate

        with patch.dict(sys.modules, {"edge_tts": FakeEdge}):
            with tempfile.TemporaryDirectory() as temp:
                await generator._save_audio("日出。", Path(temp) / "plain.mp3", "voice", "-10%")
                await generator._save_with_word_boundaries("我们看日出。", Path(temp) / "sentence.mp3", "voice", "-10%")

        self.assertEqual(calls[0][3], {})
        self.assertEqual(calls[1][3], {"boundary": "WordBoundary"})

    async def test_missing_sentence_timings_are_not_retained_from_old_json(self):
        self.items[0].update(sentence="我们看日出。", question="看到了吗？")
        (self.root / "src/data/characters.json").write_text(json.dumps(self.items, ensure_ascii=False))

        async def with_timing(text, destination, voice, rate, capture_timings=False):
            write_wav(destination, 2)
            return [{"text": "旧句", "startMs": 1, "endMs": 2}] if capture_timings else []

        with patch.object(generator, "synthesize", with_timing), patch.object(generator, "publish_audio", self.publish_fixture):
            await generator.generate(self.root)
        manifest_path = self.root / "assets/source/audio/manifest.json"
        manifest = json.loads(manifest_path.read_text())
        manifest["clips"]["sentences/ri.wav"].pop("timings", None)
        manifest_path.write_text(json.dumps(manifest))
        self.calls.clear()

        with patch.object(generator, "synthesize", with_timing), patch.object(generator, "publish_audio", self.publish_fixture):
            await generator.generate(self.root)

        timings = json.loads((self.root / "assets/source/audio-timings.json").read_text())
        self.assertNotIn("sentences/ri", timings)

    async def test_fill_missing_timings_only_regenerates_the_sentence(self):
        self.items[0].update(words=["日出", "日历"], sentence="我们看日出。", question="看到了吗？")
        (self.root / "src/data/characters.json").write_text(json.dumps(self.items, ensure_ascii=False))

        async def with_timing(text, destination, voice, rate, capture_timings=False):
            write_wav(destination, 2)
            return [{"text": "日出", "startMs": 3, "endMs": 8}] if capture_timings else []

        with patch.object(generator, "synthesize", with_timing), patch.object(generator, "publish_audio", return_value={}):
            await generator.generate(self.root)
        manifest_path = self.root / "assets/source/audio/manifest.json"
        manifest = json.loads(manifest_path.read_text())
        manifest["clips"]["sentences/ri.wav"].pop("timings", None)
        manifest_path.write_text(json.dumps(manifest))
        self.calls.clear()

        async def record(text, destination, voice, rate, capture_timings=False):
            self.calls.append(text)
            write_wav(destination, 3)
            return [{"text": "日出", "startMs": 9, "endMs": 12}] if capture_timings else []

        with patch.object(generator, "synthesize", record), patch.object(generator, "publish_audio", return_value={}):
            await generator.generate(self.root, fill_missing_timings=True)

        self.assertEqual(self.calls, ["我们看日出。看到了吗？"])
        updated = json.loads(manifest_path.read_text())
        self.assertEqual(updated["clips"]["sentences/ri.wav"]["timings"], [{"text": "日出", "startMs": 9, "endMs": 12}])

    async def test_network_failure_preserves_all_previous_published_audio(self):
        await self.generate()
        output = self.root / "assets/source/audio"
        previous = {p.relative_to(output): hashlib.sha256(p.read_bytes()).hexdigest() for p in output.rglob("*") if p.is_file()}

        async def fail_on_story(text, destination, voice, rate, capture_timings=False):
            if "太阳" in text:
                raise RuntimeError("network unavailable")
            write_wav(destination, 25)

        with patch.object(generator, "synthesize", fail_on_story):
            with self.assertRaisesRegex(RuntimeError, "network unavailable"):
                await generator.generate(self.root, force=True)
        self.assertEqual({p.relative_to(output): hashlib.sha256(p.read_bytes()).hexdigest() for p in output.rglob("*") if p.is_file()}, previous)

    async def test_source_manifest_publish_failure_rolls_back_all_source_wavs(self):
        await self.generate()
        output = self.root / "assets/source/audio"
        previous = {p.relative_to(output): hashlib.sha256(p.read_bytes()).hexdigest() for p in output.rglob("*") if p.is_file()}
        replace = Path.replace

        def fail_manifest(path, destination):
            if destination == output / "manifest.json":
                raise OSError("cannot publish source manifest")
            return replace(path, destination)

        with patch.object(Path, "replace", fail_manifest):
            with self.assertRaisesRegex(OSError, "cannot publish source manifest"):
                await self.generate(force=True)
        self.assertEqual({p.relative_to(output): hashlib.sha256(p.read_bytes()).hexdigest() for p in output.rglob("*") if p.is_file()}, previous)


if __name__ == "__main__":
    unittest.main()
