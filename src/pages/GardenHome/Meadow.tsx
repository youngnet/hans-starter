import { useState } from "react";
import { Dialog } from "../../components/Dialog";
import { landmarks, type Landmark } from "../../domain/garden";
import { GardenArt } from "../../media/GardenArt";
import RabbitCompanion from "../../media/RabbitCompanion";
import { feedback } from "../../media/audioEngine";
import "./meadow.css";

export function Meadow({
  decor,
  count,
  effects,
  resting,
  dusk,
  onClose,
}: {
  decor: Landmark["id"][];
  count: number;
  effects: boolean;
  resting?: boolean;
  dusk: boolean;
  onClose: () => void;
}) {
  const [play, setPlay] = useState<{ spot: Landmark; seq: number }>();
  const [lit, light] = useState(dusk);
  const [waves, wave] = useState(0);
  const next = landmarks.find((d) => !decor.includes(d.id));
  const dark = play?.spot.id === "lantern" && !lit;
  function touch(spot: Landmark) {
    setPlay((p) => ({ spot, seq: (p?.seq ?? 0) + 1 }));
    if (spot.id === "lantern") light(!lit);
    feedback(spot.cue, effects);
  }
  return (
    <Dialog title="小兔的秘密花园" onClose={onClose} className="meadow-dialog">
      <div
        className={
          "meadow" + (dusk ? " evening" : "") + (resting ? " sleeping" : "")
        }
      >
        {!decor.length && !resting ? (
          <button
            className={"meadow-rabbit" + (waves ? "" : " rabbit-point")}
            onClick={() => {
              wave((n) => n + 1);
              feedback("pick", effects);
            }}
            aria-label="和小兔打招呼"
          >
            <RabbitCompanion key={waves} mood={waves ? "wave" : "idle"} />
          </button>
        ) : (
          <RabbitCompanion
            paused={resting}
            mood={resting ? "idle" : play ? "happy" : "wave"}
            className="meadow-rabbit"
          />
        )}
        {landmarks.map((d, i) => {
          if (!decor.includes(d.id)) return null;
          const active = play?.spot === d;
          return (
            <button
              key={d.id}
              className={
                "meadow-spot spot-" + d.id + (active ? " playing" : "")
              }
              disabled={resting}
              onClick={() => touch(d)}
              aria-label={d.name}
              aria-pressed={d.id === "lantern" ? lit : undefined}
            >
              <span className="spot-action" key={active ? play.seq : 0}>
                <GardenArt sheet="landmarks" tile={i} className="spot-main" />
                {d.id === "pond" && (
                  <GardenArt
                    sheet="landmarks"
                    tile={10}
                    className="spot-fish"
                  />
                )}
                {d.id === "birdhouse" && (
                  <GardenArt
                    sheet="landmarks"
                    tile={11}
                    className="spot-bird"
                  />
                )}
                {d.id === "tea" && <i className="spot-steam" />}
                {d.id === "apple" && <i className="spot-fruit" />}
                {d.id === "rainbow" && <i className="spot-stars">✦　✧　✦</i>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="meadow-notice" role="status">
        {resting
          ? "晚安，花园里的小伙伴们。"
          : dark
            ? "灯笼睡着了，再点一下叫醒它吧。"
            : (play?.spot.text ??
              (decor.length
                ? "点一点，花园里藏着什么？"
                : waves
                  ? "你好呀！和小兔一起种花吧。"
                  : "点点小兔，打个招呼吧！"))}
      </div>
      <div className="meadow-growth">
        <GardenArt
          sheet="landmarks"
          tile={next ? landmarks.indexOf(next) : 9}
        />
        <span>
          {next
            ? "再认识 " + (next.count - count) + " 个字 · " + next.name
            : "花园里的朋友到齐啦！"}
        </span>
        <b>
          {decor.length} / {landmarks.length}
        </b>
      </div>
    </Dialog>
  );
}
