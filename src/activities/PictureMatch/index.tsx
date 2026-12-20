import { useRef, useState } from "react";
import { Check, Heart } from "@phosphor-icons/react";
import { CharacterPicture } from "../../components/CharacterPicture";
import { shuffled } from "../../domain/shuffle";
import { speakCharacter, speakGuide } from "../../media/audioEngine";
import type { CharacterData, LearningOutcome } from "../../types";

export default function PictureMatch({
  items,
  paused,
  sound,
  answer,
  advance,
  encourage,
}: {
  items: CharacterData[];
  paused: boolean;
  sound: boolean;
  answer: (id: string, result: LearningOutcome) => void;
  advance: (item: CharacterData) => void;
  encourage: () => void;
}) {
  const [pictures] = useState(() => shuffled(items));
  const [selected, select] = useState<CharacterData | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [notice, tell] = useState("先点一个字，再找它的图片。");
  const errors = useRef(new Set<string>());
  function pick(c: CharacterData) {
    if (!selected || paused || matched.includes(c.id)) return;
    const id = selected.id;
    if (errors.current.has(id)) encourage();
    if (c.id !== id) {
      if (!errors.current.has(id)) answer(id, "incorrect");
      errors.current.add(id);
      tell("再试试另一张图。");
      if (sound) void speakGuide("pair-retry");
      return;
    }
    setMatched([...matched, id]);
    select(null);
    answer(id, "assisted");
    tell("找到一对啦！再点一个字。");
    advance(selected);
    if (sound && matched.length + 1 < items.length)
      void speakGuide("pair-correct");
  }
  return (
    <>
      <h1>{selected ? "它的图片在哪儿？" : "给字找图片"}</h1>
      <div className="pair-board">
        <div className="pair-column">
          {items.map((c) => (
            <button
              key={c.id}
              className={
                "pair-tile character" +
                (selected === c ? " selected" : "") +
                (matched.includes(c.id) ? " matched" : "")
              }
              aria-label={"选择汉字" + c.char}
              aria-pressed={selected === c}
              disabled={paused || matched.includes(c.id)}
              onClick={() => {
                select(c);
                tell("点一张图，试试看。");
                if (sound) void speakCharacter(c.id);
              }}
            >
              {c.char}
              {matched.includes(c.id) && <Check size={24} />}
            </button>
          ))}
        </div>
        <div className="pair-connector">
          <Heart size={32} weight="duotone" />
        </div>
        <div className="pair-column">
          {pictures.map((c) => (
            <button
              key={c.id}
              className={
                "pair-tile picture" + (matched.includes(c.id) ? " matched" : "")
              }
              aria-label={"配对图片" + c.word}
              disabled={paused || !selected || matched.includes(c.id)}
              onClick={() => pick(c)}
            >
              <span className="pair-picture" aria-hidden="true">
                <CharacterPicture item={c} />
              </span>
              {matched.includes(c.id) && <Check size={24} />}
            </button>
          ))}
        </div>
      </div>
      <p className="journey-hint" role="status">
        {notice}
      </p>
    </>
  );
}
