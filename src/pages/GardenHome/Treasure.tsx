import { useEffect, useState } from "react";
import { Star, SpeakerHigh } from "@phosphor-icons/react";
import { byId } from "../../domain/curriculum";
import { Dialog } from "../../components/Dialog";
import { RewardBurst } from "../../components/RewardBurst";
import { CharacterPicture } from "../../components/CharacterPicture";
import {
  currentPlayback,
  feedback,
  playSequence,
  stopAudio,
} from "../../media/audioEngine";

export default function Treasure({
  id,
  sound,
  effects,
  close,
}: {
  id: string;
  sound: boolean;
  effects: boolean;
  close: () => void;
}) {
  const item = byId.get(id)!;
  const [found, light] = useState(false);
  const [notice, tell] = useState("");
  async function listen() {
    if (!sound) return tell("静音陪读，请家人读一读。");
    const special = ["ri", "shui", "shan", "mi", "mian"].includes(id);
    tell("");
    const prompt = playSequence([
      id,
      special ? "guides/hunt-" + id : "guides/hunt",
    ]);
    const token = currentPlayback();
    if (!(await prompt) && token === currentPlayback())
      tell("和家人一起看看下面的提示吧。");
  }
  useEffect(() => {
    void listen();
    return stopAudio;
  }, [id, sound]);
  return (
    <Dialog title="小兔的生活寻宝卡" onClose={close} className="treasure-card">
      <button onClick={listen} aria-label="再听寻宝任务">
        <CharacterPicture item={item} />
        <b>{item.char}</b>
        <SpeakerHigh size={28} />
      </button>
      <p>{item.parentTip}</p>
      <p role="status">{notice}</p>
      <button
        className="button primary full-width"
        aria-pressed={found}
        onClick={() => {
          if (found) return;
          light(true);
          feedback("done", effects);
        }}
      >
        <span className="treasure-star">
          <Star weight={found ? "fill" : "regular"} size={32} color="#ffd067" />
          {found && <RewardBurst />}
        </span>
        {found ? "找到了！" : "找到后点亮星星"}
      </button>
    </Dialog>
  );
}
