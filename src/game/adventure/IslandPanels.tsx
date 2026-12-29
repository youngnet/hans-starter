import {
  Check,
  Gift,
  LockSimple,
  Play,
  SpeakerHigh,
  Star,
} from "@phosphor-icons/react";
import { Dialog } from "../../components/Dialog";
import { familiar } from "../../domain/catalog";
import { speakStory } from "../../media/audioEngine";
import type { LearningState } from "../../types";
import sprites from "../../../godot/adventure/art/sprites.png";
import discoveries from "../../../godot/adventure/art/discoveries.png";
import chart from "../../../godot/adventure/art/chart.webp";
import {
  bonusOf,
  choicesFor,
  entry,
  letter,
  nameOf,
  reading,
  voice,
  type Panel,
} from "./island";
import {
  activities,
  friendIds,
  friends,
  gifts,
  isBonus,
  isFriend,
  itemIds,
  items,
  owner,
  owns,
  sightIds,
  sights,
  type Sight,
  type AdventureProgress,
  type Friend,
  type Item,
  type Zone,
} from "./progress";

export function Sprite({ tile }: { tile: number }) {
  if (tile >= 48)
    return (
      <span
        className="isle-art"
        aria-hidden="true"
        style={{
          backgroundImage: "url(" + discoveries + ")",
          backgroundSize: "400% 300%",
          backgroundPosition:
            ((tile % 4) * 100) / 3 +
            "% " +
            Math.floor((tile - 48) / 4) * 50 +
            "%",
        }}
      />
    );
  return (
    <span
      className="isle-art"
      aria-hidden="true"
      style={{
        backgroundImage: "url(" + sprites + ")",
        backgroundPosition:
          ((tile % 8) * 100) / 7 + "% " + Math.floor(tile / 8) * 20 + "%",
      }}
    />
  );
}

export function ObjectArt({ id }: { id: Item }) {
  return <Sprite tile={items[id].tile} />;
}

type Props = {
  panel: Panel;
  progress: AdventureProgress;
  learning: LearningState;
  pinyin: boolean;
  audible: boolean;
  show: (panel?: Panel, action?: "read") => void;
  speak: (...tracks: string[]) => void;
  visit: (zone: Zone) => void;
  design: (id: Item) => void;
  collect: (id: Item) => void;
  play: (id: Item) => void;
  search: () => void;
};

export function Word({ id }: { id: Friend | Item | Sight }) {
  const word = entry(id).word;
  return (
    <strong className="isle-word">
      {Array.from(word, (c, i) =>
        c === letter(id).char ? <em key={i}>{c}</em> : c,
      )}
    </strong>
  );
}

export function AreaMap({
  progress,
  visit,
}: Pick<Props, "progress" | "visit">) {
  const destinations: Zone[] = ["home", ...friendIds];
  return (
    <div className="isle-chart">
      <img src={chart} alt="" draggable="false" />
      {destinations.map((zone) => {
        const place =
          zone === "home"
            ? { name: "小兔家", x: 640, y: 560, tile: 0 }
            : friends[zone];
        const count =
          zone === "home"
            ? 0
            : gifts(zone).filter((id) => owns(progress, id)).length;
        return (
          <button
            key={zone}
            data-zone={zone}
            style={{ left: place.x / 12.8 + "%", top: place.y / 11.2 + "%" }}
            aria-label={
              zone === "home" ? "回小兔家" : "找" + friends[zone].word
            }
            aria-current={zone === progress.zone ? "location" : undefined}
            onClick={() => visit(zone)}
          >
            <Sprite tile={place.tile} />
            <b>{place.name}</b>
            {zone !== "home" && (
              <span aria-label={"已收集 " + count + " 件礼物"}>
                {[0, 1, 2].map((i) => (
                  <Star
                    key={i}
                    weight="fill"
                    size={14}
                    data-earned={i < count}
                  />
                ))}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function FriendPanel({
  who,
  progress,
  show,
  speak,
}: Pick<Props, "progress" | "show" | "speak"> & { who: Friend }) {
  const npc = friends[who];
  const bonus = bonusOf(who);
  return (
    <>
      <button
        className="isle-host"
        aria-label={"听一听，" + npc.word}
        onClick={() => speak(reading(who), voice(who))}
      >
        <Sprite tile={npc.tile} />
        <span>
          <Word id={who} />
          <small>
            {gifts(who).every((id) => owns(progress, id))
              ? "礼物都带回家啦"
              : "挑一件礼物吧！"}
          </small>
        </span>
        <SpeakerHigh weight="fill" size={22} />
      </button>
      <div className="isle-cards">
        {gifts(who).map((id) => (
          <button
            key={id}
            aria-label={"认识" + items[id].word}
            onClick={() => show({ kind: "item", id }, "read")}
          >
            <ObjectArt id={id} />
            <Word id={id} />
            {owns(progress, id) && (
              <Check weight="bold" className="isle-tick" />
            )}
          </button>
        ))}
      </div>
      <div className="isle-bonus">
        <ObjectArt id={bonus} />
        <span>
          {owns(progress, bonus) ? "已得到" : "集齐三件送"}
          <b>{nameOf(bonus)}</b>
        </span>
      </div>
    </>
  );
}

function Journal(props: Props) {
  const { panel, progress, show } = props;
  const trail = panel.kind === "book" && !!panel.discoveries;
  const marks = [...friendIds, ...sightIds];
  return (
    <>
      <div className="isle-tabs">
        <button aria-pressed={!trail} onClick={() => show({ kind: "book" })}>
          物品 {itemIds.filter((id) => owns(progress, id)).length}/
          {itemIds.length}
        </button>
        <button
          aria-pressed={trail}
          onClick={() => show({ kind: "book", discoveries: true })}
        >
          岛上发现 {progress.discovered.length}/{marks.length}
        </button>
      </div>
      {!trail ? (
        <Collection {...props} inventory={false} />
      ) : (
        <>
          <div className="isle-album">
            {marks.map((id) => {
              const seen = progress.discovered.includes(id);
              return (
                <button
                  key={id}
                  className={seen ? "" : "isle-locked"}
                  aria-label={"看看" + entry(id).word}
                  onClick={() => show({ kind: "sight", id, fromBook: true }, "read")}
                >
                  <Sprite tile={entry(id).tile} />
                  <Word id={id} />
                  {seen && <Check className="isle-tick" weight="bold" />}
                </button>
              );
            })}
          </div>
          <div className="isle-caption">点小伙伴打招呼，点风景收集新字</div>
        </>
      )}
    </>
  );
}

function Collection({
  inventory,
  progress,
  show,
  design,
}: Pick<Props, "progress" | "show" | "design"> & { inventory: boolean }) {
  const displayed = inventory
    ? itemIds.filter((id) => owns(progress, id))
    : itemIds;
  return (
    <>
      <div className="isle-album">
        {displayed.map((id) => {
          const mine = owns(progress, id);
          const placed = progress.layout.some((obj) => obj.id === id);
          const found = progress.found.includes(id);
          const label = inventory ? (placed ? "移动" : "布置") : "看看";
          return (
            <button
              key={id}
              className={mine ? "" : "isle-locked"}
              aria-label={label + nameOf(id)}
              onClick={() =>
                inventory
                  ? design(id)
                  : show({ kind: "item", id, fromBook: true }, "read")
              }
            >
              <ObjectArt id={id} />
              {inventory ? <small>{nameOf(id)}</small> : <Word id={id} />}
              {!mine ? (
                <LockSimple weight="fill" />
              ) : inventory ? (
                placed && <Check weight="bold" className="isle-tick" />
              ) : (
                found && <Star weight="fill" className="isle-star" />
              )}
            </button>
          );
        })}
      </div>
      {inventory && displayed.length < itemIds.length && (
        <button
          className="isle-action plain"
          onClick={() => show({ kind: "map" })}
        >
          <Sprite tile={26} /> 去找更多礼物
        </button>
      )}
      {!inventory && (
        <div className="isle-caption">
          <Star weight="fill" /> 在家里找到过 {progress.found.length} 种物件
        </div>
      )}
    </>
  );
}

function ReadCard({
  id,
  pinyin,
  speak,
  audible,
}: Pick<Props, "pinyin" | "speak" | "audible"> & {
  id: Item | Friend | Sight;
}) {
  const item = letter(id);
  return (
    <>
      <button
        className="isle-reading"
        aria-label={"读一读，" + item.char + "，" + entry(id).word}
        onClick={() => speak(reading(id))}
      >
        <Sprite tile={entry(id).tile} />
        <span className="isle-letter">
          {pinyin && <small>{item.pinyin}</small>}
          <b>{item.char}</b>
          <Word id={id} />
        </span>
        {audible && <SpeakerHigh weight="fill" size={24} />}
      </button>
      <div className="isle-meaning">{item.meaning}</div>
    </>
  );
}

function SightCard(props: Props & { id: Friend | Sight }) {
  const { id, audible, progress, visit, show } = props;
  return (
    <>
      <ReadCard {...props} />
      <div className="isle-options">
        {audible && (
          <button
            className="isle-action plain"
            onClick={() => void speakStory(entry(id).id)}
          >
            <SpeakerHigh weight="fill" size={20} /> 听讲解
          </button>
        )}
        {isFriend(id) ? (
          <button className="isle-action" onClick={() => visit(id)}>
            去找{friends[id].word}
          </button>
        ) : (
          <button className="isle-action" onClick={() => show()}>
            继续散步
          </button>
        )}
      </div>
      {!isFriend(id) && !progress.discovered.includes(id) && (
        <div className="isle-caption">找一找 · {sights[id].hint}</div>
      )}
    </>
  );
}

function ItemPanel({
  id,
  progress,
  learning,
  pinyin,
  speak,
  audible,
  visit,
  collect,
  design,
  play,
  show,
}: Props & { id: Item }) {
  const item = letter(id);
  const mine = owns(progress, id);
  const friend = owner(id);
  const placed = progress.layout.some((obj) => obj.id === id);
  const take = friend === progress.zone && !isBonus(id);
  const known = familiar(learning, item.id);
  return (
    <>
      <ReadCard {...{ id, pinyin, speak, audible }} />
      <div className="isle-options">
        {audible && (
          <button
            className="isle-action plain"
            onClick={() => void speakStory(item.id)}
          >
            <SpeakerHigh weight="fill" size={20} /> 听讲解
          </button>
        )}
        {mine ? (
          <>
            {placed && activities[id] && (
              <button className="isle-action" onClick={() => play(id)}>
                <Play weight="fill" size={18} /> {activities[id]}
              </button>
            )}
            <button className="isle-action" onClick={() => design(id)}>
              <Sprite tile={27} />
              {placed ? "搬一搬" : "去摆放"}
            </button>
          </>
        ) : take ? (
          <button
            className="isle-action"
            onClick={() =>
              known
                ? collect(id)
                : show({ kind: "quiz", id, choices: choicesFor(id, progress) })
            }
          >
            {known ? (
              <>
                <Gift weight="fill" size={21} />
                带回家
              </>
            ) : (
              <>
                <Sprite tile={29} />
                找一找
              </>
            )}
          </button>
        ) : (
          friend && (
            <button className="isle-action" onClick={() => visit(friend)}>
              <Sprite tile={friends[friend].tile} />
              去找{friends[friend].word}
            </button>
          )
        )}
      </div>
      {!mine && isBonus(id) && friend && (
        <small className="isle-caption">
          集齐{friends[friend].word}的三件礼物就能得到它
        </small>
      )}
    </>
  );
}

function Quiz({
  quiz,
  speak,
  show,
  collect,
  audible,
}: Pick<Props, "show" | "collect" | "speak" | "audible"> & {
  quiz: Extract<Panel, { kind: "quiz" }>;
}) {
  const { id, choices, missed } = quiz;
  const target = letter(id).char;
  const reveal = !audible || !!missed;
  return (
    <>
      <button
        className="isle-clue"
        aria-label={"再听一次，" + items[id].word}
        onClick={() => speak(reading(id))}
      >
        <ObjectArt id={id} />
        <span>
          {Array.from(items[id].word).map((char, i) =>
            char !== target ? char : <em key={i}>{reveal ? char : "？"}</em>,
          )}
        </span>
        {audible && <SpeakerHigh weight="fill" size={24} />}
      </button>
      <div className="isle-choices">
        {choices.map((choice) => (
          <button
            aria-label={"选" + letter(choice).char}
            key={choice}
            className={missed === choice ? "isle-missed" : ""}
            onClick={() =>
              choice === id ? collect(id) : show({ ...quiz, missed: choice })
            }
          >
            {letter(choice).char}
          </button>
        ))}
      </div>
      <div className="isle-caption" aria-live="polite">
        {missed
          ? "再看看，找和上面一样的字"
          : audible
            ? "听一听，选出藏起来的字"
            : "看看图片，找出一样的字"}
      </div>
      <button className="isle-link" onClick={() => show({ kind: "item", id })}>
        再看一眼
      </button>
    </>
  );
}

export function IslandPanels(props: Props) {
  const { panel, progress, show, visit, design, search, speak } = props;

  const title = () => {
    switch (panel.kind) {
      case "friend":
        return friends[panel.who].name;
      case "map":
        return "星灯岛地图";
      case "book":
        return "汉字图鉴";
      case "sight":
        return progress.discovered.includes(panel.id)
          ? "岛上发现"
          : "你见过它吗？";
      case "inventory":
        return "我的物品";
      case "item":
        return isBonus(panel.id) ? nameOf(panel.id) : "一起读一读";
      case "quiz":
        return "哪个字藏起来了？";
      case "won":
        return panel.bonus ? "又多一座游乐设施！" : "收到礼物啦！";
      case "found":
        return "找到啦！";
    }
  };
  const close = () =>
    show(
      (panel.kind === "item" || panel.kind === "sight") && panel.fromBook
        ? { kind: "book", discoveries: panel.kind === "sight" }
        : undefined,
    );
  return (
    <Dialog
      className={"isle-panel isle-" + panel.kind}
      title={title()}
      onClose={close}
    >
      {panel.kind === "map" && <AreaMap progress={progress} visit={visit} />}
      {panel.kind === "friend" && <FriendPanel {...props} who={panel.who} />}
      {panel.kind === "book" && <Journal {...props} />}
      {panel.kind === "inventory" && <Collection {...props} inventory />}
      {panel.kind === "sight" && <SightCard {...props} id={panel.id} />}
      {panel.kind === "item" && <ItemPanel {...props} id={panel.id} />}
      {panel.kind === "quiz" && <Quiz {...props} quiz={panel} />}
      {panel.kind === "won" && (
        <>
          <div className="isle-rewards">
            {(panel.bonus ? [panel.id, panel.bonus] : [panel.id]).map((id) => (
              <button
                key={id}
                aria-label={"听一听，" + nameOf(id)}
                onClick={() => speak(reading(id))}
              >
                <ObjectArt id={id} />
                <Word id={id} />
              </button>
            ))}
          </div>
          <div className="isle-options">
            <button className="isle-action plain" onClick={close}>
              继续逛逛
            </button>
            <button
              className="isle-action"
              onClick={() => design(panel.bonus ?? panel.id)}
            >
              <Sprite tile={27} /> 回家布置
            </button>
          </div>
        </>
      )}
      {panel.kind === "found" && (
        <>
          <button
            className="isle-clue"
            onClick={() => speak(reading(panel.id))}
          >
            <ObjectArt id={panel.id} />
            <Word id={panel.id} />
          </button>
          <div className="isle-options">
            <button className="isle-action plain" onClick={close}>
              回家逛逛
            </button>
            {progress.layout.length > 1 && (
              <button className="isle-action" onClick={search}>
                再找一个
              </button>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
