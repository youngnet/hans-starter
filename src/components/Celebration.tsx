import { useEffect, useRef, useState, type CSSProperties } from "react";
import { byId } from "../domain/curriculum";
import { speakGuide, stopAudio, type Cue } from "../media/audioEngine";
import type { Book } from "../domain/books";
import { Check, Flower, Sparkle, BookOpen } from "@phosphor-icons/react";
import { GardenArt } from "../media/GardenArt";
import { wearVerb, type Accessory } from "../domain/garden";
import { Dialog } from "./Dialog";
import "./Celebration.css";

import type { BadgeId, BadgeRecords } from "../types";
import { badgeDefinitions, badgeShape } from "../data/badges";

// 固定轨迹让每次庆祝保持轻巧，也避免重新渲染时粒子跳动。
const particles = [
  [-112, -72, -28],
  [-65, -100, 22],
  [18, -108, -15],
  [90, -86, 35],
  [124, -27, -20],
  [112, 50, 45],
  [62, 93, -35],
  [-22, 104, 25],
  [-91, 75, -15],
  [-128, 12, 38],
  [-40, -65, 15],
  [52, 47, -28],
];

function CelebrationBurst() {
  return (
    <span className="celebration-burst" aria-hidden="true">
      {particles.map(([x, y, rotate], index) => (
        <span
          key={index}
          className={`celebration-particle particle-${index % 3}`}
          style={
            {
              "--particle-x": `${x}px`,
              "--particle-y": `${y}px`,
              "--particle-rotate": `${rotate}deg`,
              "--particle-delay": `${(index % 4) * 35}ms`,
            } as CSSProperties
          }
        >
          {index % 3 === 0 ? (
            <Sparkle weight="fill" />
          ) : index % 3 === 1 ? (
            <Flower weight="fill" />
          ) : (
            <i />
          )}
        </span>
      ))}
    </span>
  );
}

function GiftBox({
  effect,
  onOpen,
}: {
  effect: (cue: Cue) => void;
  onOpen: () => void;
}) {
  const [untied, setUntied] = useState(false);
  return (
    <button
      className="unwrap-gift"
      onClick={() => {
        if (untied) {
          effect("badge");
          onOpen();
        } else {
          effect("ribbon");
          setUntied(true);
        }
      }}
    >
      <span className={`gift-box${untied ? " untied" : ""}`} aria-hidden="true">
        <span className="gift-lid" />
        <GardenArt tile={14} className="gift-ribbon" />
      </span>
      <span aria-live="polite">{untied ? "打开礼盒" : "解开蝴蝶结"}</span>
    </button>
  );
}

function BookLetter({
  book,
  effect,
  onRead,
}: {
  book: Book;
  effect: (cue: Cue) => void;
  onRead?: (book: Book) => void;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <button
      className={`book-letter${opened ? " opened" : ""}`}
      onClick={() => {
        if (opened) return onRead?.(book);
        effect("letter");
        setOpened(true);
      }}
    >
      <span className="letter-art" aria-hidden="true">
        <span className="letter-flight">
          <img
            className="letter-bird"
            src="/assets/game/pieces/bird.webp"
            alt=""
          />
          <GardenArt tile={15} className="letter-envelope" />
          <GardenArt tile={15} className="letter-wax" />
        </span>
        {opened && (
          <img className="letter-cover" src={book.pages[0].image} alt="" />
        )}
      </span>
      <span aria-live="polite">
        {opened ? (
          <>
            <small>{book.title}</small>
            <BookOpen size={23} weight="duotone" aria-hidden="true" />{" "}
            马上读故事
          </>
        ) : (
          "拆开绘本来信"
        )}
      </span>
    </button>
  );
}

function AccessoryGift({
  item,
  effect,
  onWear,
}: {
  item: Accessory;
  effect: (cue: Cue) => void;
  onWear?: (item: Accessory) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [worn, setWorn] = useState(false);
  if (!opened)
    return <GiftBox effect={effect} onOpen={() => setOpened(true)} />;
  return (
    <button
      className="accessory-prize"
      autoFocus
      disabled={worn}
      onClick={() => {
        onWear?.(item);
        setWorn(true);
        effect("bloom");
      }}
    >
      <GardenArt tile={item.tile} />
      {worn ? (
        <span role="status">
          <small>{item.name}</small>换好啦！
        </span>
      ) : (
        wearVerb(item) + item.name
      )}
    </button>
  );
}

function BadgeMedal({ id }: { id: BadgeId }) {
  const reward = badgeDefinitions[id];
  const Icon = reward.icon;
  return (
    <div
      className="reward-medal"
      data-shape={badgeShape(id)}
      aria-hidden="true"
    >
      <span className="reward-ribbon ribbon-left" />
      <span className="reward-ribbon ribbon-right" />
      <div className="reward-seal">
        <span className="reward-stars">
          <Sparkle size={12} weight="fill" />
          <Sparkle size={19} weight="fill" />
          <Sparkle size={12} weight="fill" />
        </span>
        <Icon size={64} weight="duotone" />
        <span className="reward-seal-label">{reward.label}</span>
      </div>
    </div>
  );
}

export function BadgeDialog({
  badgeId,
  earnedAt,
  onClose,
  isNew = false,
  count,
  sound,
  record,
  effect,
}: {
  effect?: (cue: Cue) => void;
  sound?: boolean;
  record?: BadgeRecords[BadgeId];
  badgeId: BadgeId;
  earnedAt: number;
  onClose: () => void;
  isNew?: boolean;
  count?: number;
}) {
  const reward = badgeDefinitions[badgeId];
  const [reverse, flip] = useState(false);
  const [unwrapped, setUnwrapped] = useState(false);
  const accept = useRef<HTMLButtonElement>(null);
  const wrapped = isNew && !unwrapped && !!effect;
  const tier = record?.tier && ["", "青铜", "白银", "黄金"][record.tier];
  const featured = record?.featuredId && byId.get(record.featuredId)?.char;
  useEffect(
    () => () => {
      if (!isNew) stopAudio();
    },
    [isNew],
  );
  return (
    <Dialog
      title={isNew ? "送你一枚小徽章" : "我的小徽章"}
      onClose={onClose}
      className={`reward-dialog reward-${badgeId}`}
    >
      <div className="reward-content">
        <div className="reward-stage" data-tier={record?.tier}>
          <span className="reward-orbit orbit-one" />
          <span className="reward-orbit orbit-two" />
          {wrapped && effect ? (
            <GiftBox
              effect={effect}
              onOpen={() => {
                setUnwrapped(true);
                accept.current?.focus({ preventScroll: true });
              }}
            />
          ) : isNew ? (
            <div className="medal-reveal">
              <CelebrationBurst />
              <BadgeMedal id={badgeId} />
            </div>
          ) : (
            <button
              className="badge-flip"
              aria-label="翻看徽章"
              aria-pressed={reverse}
              onClick={() => flip(!reverse)}
            >
              <BadgeMedal id={badgeId} />
              <span className="badge-back">
                {featured && <b>{featured}</b>}
                {tier}
                <br />
                {new Date(earnedAt).toLocaleDateString("zh-CN")}
              </span>
            </button>
          )}
          <Flower
            className="reward-decoration decoration-flower"
            size={28}
            weight="duotone"
          />
          <Sparkle
            className="reward-decoration decoration-star"
            size={28}
            weight="duotone"
          />
        </div>
        {reverse && sound && (
          <button
            className="text-button"
            onClick={() => void speakGuide("done")}
          >
            听小兔鼓励
          </button>
        )}
        <p className="reward-eyebrow" aria-live="polite">
          {!isNew
            ? "点点徽章，翻个面"
            : tier && !wrapped
              ? (record?.upgradedAt !== undefined ? "升级为" : "获得") +
                tier +
                "章"
              : "每一次尝试，都在长大"}
        </p>
        <h3>{reward.title}</h3>
        <p className="reward-message">{reward.message}</p>
        <p className="reward-reason">获得原因：{reward.reason}</p>
        <span className="reward-round">
          <Check size={17} weight="bold" aria-hidden="true" />
          {isNew && count
            ? `和 ${count} 个汉字朋友一起玩过啦`
            : `首次获得 · ${new Date(earnedAt).toLocaleDateString("zh-CN")}`}
        </span>
        <button
          ref={accept}
          className="button primary reward-accept"
          onClick={onClose}
        >
          <Flower size={23} weight="duotone" aria-hidden="true" />{" "}
          {isNew ? "开心收下" : "看好啦"}
        </button>
        <p className="reward-footnote">拍拍小手，也给自己一个拥抱吧。</p>
      </div>
    </Dialog>
  );
}

export function CompletionReward({
  mode,
  count,
  badges,
  newBadgeIds,
  newBook,
  newAccessory,
  onRead,
  onWear,
  effect,
}: {
  effect: (cue: Cue) => void;
  newBook?: Book;
  newAccessory?: Accessory;
  onRead?: (book: Book) => void;
  onWear?: (item: Accessory) => void;
  mode: "pair" | "learn" | "listen";
  count: number;
  badges: BadgeRecords;
  newBadgeIds: BadgeId[];
}) {
  const firstNew =
    newBook || newAccessory
      ? undefined
      : newBadgeIds.includes(mode)
        ? mode
        : newBadgeIds[0];
  const [selection, setSelection] = useState<{
    id: BadgeId;
    isNew: boolean;
  } | null>(() => (firstNew ? { id: firstNew, isNew: true } : null));
  const hasOpened = useRef(Boolean(firstNew));
  const reopen = useRef<HTMLButtonElement>(null);
  const keepsake = firstNew ?? mode;
  const otherBadges = newBadgeIds.filter((id) => id !== keepsake);
  const reward = badgeDefinitions[keepsake];
  const Icon = reward.icon;

  useEffect(() => {
    if (selection) hasOpened.current = true;
    else if (hasOpened.current) reopen.current?.focus({ preventScroll: true });
  }, [selection]);

  return (
    <>
      {newBook || newAccessory ? (
        <div className="trail-present">
          {newBook ? (
            <BookLetter book={newBook} effect={effect} onRead={onRead} />
          ) : (
            newAccessory && (
              <AccessoryGift
                item={newAccessory}
                effect={effect}
                onWear={onWear}
              />
            )
          )}
        </div>
      ) : (
        <div className="reward-keepsake">
          <span className="reward-keepsake-icon" aria-hidden="true">
            <Icon size={28} weight="duotone" />
          </span>
          <div>
            <small>
              {newBadgeIds.includes(keepsake)
                ? "新徽章已加入收藏册"
                : "又完成一次小探索"}
            </small>
            <strong>{reward.title}</strong>
          </div>
          <button
            ref={reopen}
            className="text-button"
            onClick={() => setSelection({ id: keepsake, isNew: false })}
          >
            看看这枚徽章
          </button>
        </div>
      )}
      {otherBadges.length > 0 && (
        <div className="round-effort-badges" role="status">
          <p>这一轮的努力，也留下了小纪念</p>
          {otherBadges.map((id) => (
            <span key={id}>
              <Flower size={18} aria-hidden="true" />
              {badgeDefinitions[id].title}
            </span>
          ))}
          <small>都已加入「宝藏册」里的徽章收藏册。</small>
        </div>
      )}
      {selection && badges[selection.id] && (
        <BadgeDialog
          badgeId={selection.id}
          record={badges[selection.id]}
          effect={effect}
          earnedAt={badges[selection.id]!.earnedAt}
          count={count}
          isNew={selection.isNew}
          onClose={() => setSelection(null)}
        />
      )}
    </>
  );
}
