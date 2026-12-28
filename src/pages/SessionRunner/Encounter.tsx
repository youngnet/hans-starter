import { useLayoutEffect, useState } from "react";
import { MagicWand, SpeakerHigh } from "@phosphor-icons/react";
import {
  type ActivityStepProps,
  useReading,
  Sentence,
} from "../../activities/shared";
import MorphIntro from "../../activities/MorphIntro";
import { getMorphStory } from "../../activities/MorphIntro/morphData";
import { Dialog } from "../../components/Dialog";
import { CharacterPicture } from "../../components/CharacterPicture";
import {
  speakGuide,
  speakCharacter,
  speakStory,
  speakWord,
  stopAudio,
} from "../../media/audioEngine";

export default function Encounter(
  props: ActivityStepProps & {
    shortReading: boolean;
    onDialog: (open: boolean) => void;
  },
) {
  const { item, settings, shortReading } = props;
  const voice = useReading(props);
  const [selected, setSelected] = useState(-1);
  const [showMorph, setShowMorph] = useState(false);
  const story = item.level === 1 && getMorphStory(item.id);
  useLayoutEffect(() => {
    if (!settings.sound || props.paused || showMorph || !props.autoPrompt)
      return;
    // 讲解音频已经包含读字和例词，避免初见时连续读两遍。
    void voice.read(
      (events) =>
        shortReading
          ? speakCharacter(item.id, events)
          : speakStory(item.id, events),
      false,
      false,
      props.onNarrated,
    );
  }, [settings.sound, props.paused, props.autoPrompt, item.id, shortReading]);
  function openMorph() {
    stopAudio();
    setShowMorph(true);
    props.onDialog(true);
  }
  function closeMorph() {
    stopAudio();
    setShowMorph(false);
    props.onDialog(false);
  }
  const guideKey = ("morph-" + item.id) as Parameters<typeof speakGuide>[0];
  return (
    <>
      <div className="encounter-heading">
        <h1>你好，{item.char}！</h1>
        {story && (
          <button className="encounter-magic invite-magic" onClick={openMorph}>
            <MagicWand weight="duotone" size={23} />
            变一变
          </button>
        )}
      </div>
      {showMorph && story && (
        <Dialog
          title={item.char + "的变形故事"}
          className="morph-dialog"
          onClose={closeMorph}
        >
          <MorphIntro
            item={item}
            onReturn={closeMorph}
            paused={props.paused}
            pinyin={settings.pinyin}
            onStory={() =>
              void voice.read((events) => speakGuide(guideKey, events))
            }
            onChangeStep={() => props.effect("tap")}
          />
          {voice.notice && <p role="status">{voice.notice}</p>}
        </Dialog>
      )}
      <div className="journey-spread">
        <div className="journey-letter">
          {settings.pinyin && <span>{item.pinyin}</span>}
          <button
            className="letter-voice"
            aria-label={"听" + item.char + "的读音"}
            onClick={() =>
              voice.read((events) => speakCharacter(item.id, events))
            }
          >
            <strong>{item.char}</strong>
            <small>
              <SpeakerHigh weight="fill" size={22} />
              听读音
            </small>
          </button>
        </div>
        <button
          className="journey-picture"
          aria-label="听图画和解释"
          onClick={() => voice.read((events) => speakStory(item.id, events))}
        >
          <span>
            <CharacterPicture item={item} />
          </span>
          <small>
            <SpeakerHigh weight="fill" size={22} />
            {item.word}
          </small>
        </button>
      </div>
      <h2 className="journey-words-title">词语朋友</h2>
      <div className="journey-words">
        {item.words.map((word, i) => (
          <button
            key={word}
            aria-label={"听" + word}
            className={selected === i ? "picked" : ""}
            onClick={() => {
              setSelected(i);
              void voice.read(() => speakWord(item.id, i));
              props.effect("word");
            }}
          >
            <SpeakerHigh size={19} />
            {word}
          </button>
        ))}
      </div>
      <button
        className="journey-sentence"
        aria-label="听例句和问题"
        onClick={() => voice.sentence()}
      >
        <SpeakerHigh size={22} />
        <Sentence item={item} highlight={voice.highlight} />
      </button>
      {!showMorph && voice.notice && <p role="status">{voice.notice}</p>}
    </>
  );
}
