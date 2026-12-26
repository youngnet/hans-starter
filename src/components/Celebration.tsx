import { useEffect, useId, useState } from "react";
import { byId } from "../domain/curriculum";
import {
  feedback,
  speakGuide,
  stopAudio,
  type Cue,
} from "../media/audioEngine";
import type { Book } from "../domain/books";
import {
  ArrowsClockwise,
  BookOpen,
  Check,
  Sparkle,
  SpeakerHigh,
} from "@phosphor-icons/react";
import { GardenArt } from "../media/GardenArt";
import { wearVerb, type Accessory } from "../domain/garden";
import { Dialog } from "./Dialog";
import { RewardBurst } from "./RewardBurst";
import "./Celebration.css";

import { BADGE_IDS, type BadgeId, type BadgeRecords } from "../types";
import { badgeDefinitions, badgeShape } from "../data/badges";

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
          onOpen();
          effect("badge");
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
  onReveal,
}: {
  onReveal: () => void;
  book: Book;
  effect: (cue: Cue) => void;
  onRead?: (book: Book) => void;
}) {
  const [opened, setOpened] = useState(false);
  return (
    <button
      className={`book-letter${opened ? " opened" : ""}`}
      disabled={opened && !onRead}
      onClick={() => {
        if (opened) return onRead?.(book);
        onReveal();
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
          <>
            <img className="letter-cover" src={book.pages[0].image} alt="" />
            <RewardBurst />
          </>
        )}
      </span>
      <span aria-live="polite">
        {opened ? (
          <>
            <small>{book.title}</small>
            <BookOpen size={23} weight="duotone" aria-hidden="true" />{" "}
            {onRead ? "一起读" : "明天读"}
          </>
        ) : (
          "拆信"
        )}
      </span>
    </button>
  );
}

function AccessoryGift({
  item,
  effect,
  onWear,
  onReveal,
}: {
  onReveal: () => void;
  item: Accessory;
  effect: (cue: Cue) => void;
  onWear?: (item: Accessory) => void;
}) {
  const [opened, setOpened] = useState(false);
  const [worn, setWorn] = useState(false);
  if (!opened)
    return (
      <GiftBox
        effect={effect}
        onOpen={() => {
          onReveal();
          setOpened(true);
        }}
      />
    );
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
      <span className="prize-art">
        <GardenArt tile={item.tile} />
        <RewardBurst key={worn ? "wear" : "open"} />
      </span>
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
  const Icon = badgeDefinitions[id].icon;
  return (
    <span
      className="reward-medal"
      data-shape={badgeShape(id)}
      aria-hidden="true"
    >
      <span className="reward-ribbon ribbon-left" />
      <span className="reward-ribbon ribbon-right" />
      <span className="reward-seal">
        <span className="reward-stars">
          <Sparkle size={12} weight="fill" />
          <Sparkle size={19} weight="fill" />
          <Sparkle size={12} weight="fill" />
        </span>
        <Icon weight="duotone" />
      </span>
    </span>
  );
}

type BadgeSound = { sound: boolean; enableSfx: boolean };
const tiers = ["", "青铜", "白银", "黄金"];

export function RoundBadges({
  before,
  badges,
  sound,
  enableSfx,
}: BadgeSound & { before: BadgeRecords; badges: BadgeRecords }) {
  const [selected, select] = useState<BadgeId>();
  const earned = BADGE_IDS.filter((id) => {
    const previous = before[id];
    const current = badges[id];
    return current && (!previous || (current.tier ?? 1) > (previous.tier ?? 1));
  });
  if (!earned.length) return null;
  return (
    <>
      <div className="round-badges" role="group" aria-label="本轮徽章">
        {earned.map((id, i) => {
          const { tier } = badges[id]!;
          const name = badgeDefinitions[id].title;
          return (
            <button
              key={id}
              aria-label={`查看${name}${tier ? " · " + tiers[tier] : ""}`}
              aria-haspopup="dialog"
              onClick={() => select(id)}
            >
              <span className="round-medal" data-tier={tier}>
                {i === 0 && <RewardBurst />}
                <BadgeMedal id={id} />
              </span>
              <strong>{name}</strong>
            </button>
          );
        })}
      </div>
      {selected && (
        <BadgeDialog
          badgeId={selected}
          record={badges[selected]!}
          sound={sound}
          enableSfx={enableSfx}
          onClose={() => select(undefined)}
        />
      )}
    </>
  );
}

export function BadgeDialog({
  badgeId,
  onClose,
  sound,
  enableSfx,
  record,
}: BadgeSound & {
  record: NonNullable<BadgeRecords[BadgeId]>;
  badgeId: BadgeId;
  onClose: () => void;
}) {
  const reward = badgeDefinitions[badgeId];
  const Icon = reward.icon;
  const [reverse, flip] = useState(false);
  const details = useId();
  const { earnedAt, tier, featuredId } = record;
  const featured = featuredId && byId.get(featuredId)?.char;
  const effects = sound && enableSfx;
  useEffect(() => {
    feedback("badge", effects);
    return stopAudio;
  }, [effects]);
  return (
    <Dialog title="我的小徽章" onClose={onClose} className="reward-dialog">
      <div className="reward-content">
        {sound && (
          <button
            className="icon-button reward-voice"
            aria-label="听小兔鼓励"
            onClick={() => void speakGuide("done")}
          >
            <SpeakerHigh size={24} weight="fill" />
          </button>
        )}
        <div className="reward-stage" data-tier={tier}>
          <RewardBurst />
          <Sparkle className="reward-glint" weight="fill" aria-hidden="true" />
          <Sparkle className="reward-glint" weight="fill" aria-hidden="true" />
          <button
            className="badge-flip"
            aria-label="翻看徽章"
            aria-pressed={reverse}
            aria-describedby={
              reverse ? `${details} ${details}-reason` : undefined
            }
            onClick={() => {
              flip(!reverse);
              feedback("turn", effects);
            }}
          >
            <span className="badge-coin">
              <BadgeMedal id={badgeId} />
              <span className="badge-back" id={details} aria-hidden={!reverse}>
                {featured ? (
                  <b>{featured}</b>
                ) : (
                  <Icon size={40} weight="duotone" aria-hidden="true" />
                )}
                {tier && <strong>{tiers[tier]}章</strong>}
                <small>
                  首次获得{" "}
                  <span>{new Date(earnedAt).toLocaleDateString("zh-CN")}</span>
                </small>
              </span>
            </span>
            <span className="flip-hint" aria-hidden="true">
              <ArrowsClockwise weight="bold" size={23} />
            </span>
          </button>
        </div>
        <div
          className="reward-reason"
          id={`${details}-reason`}
          aria-live="polite"
        >
          {reverse &&
            (tier ? `主题识字达到 ${[0, 25, 60, 100][tier]}%` : reward.reason)}
        </div>
        <h3>{reward.title}</h3>
        <button className="button primary reward-accept" onClick={onClose}>
          看好啦 <Check size={22} weight="bold" aria-hidden="true" />
        </button>
      </div>
    </Dialog>
  );
}

export function CompletionReward({
  newBook,
  newAccessory,
  onRead,
  onWear,
  effect,
  sound,
  onReveal,
}: {
  effect: (cue: Cue) => void;
  newBook?: Book;
  newAccessory?: Accessory;
  onRead?: (book: Book) => void;
  onWear?: (item: Accessory) => void;
  sound?: boolean;
  onReveal?: () => void;
}) {
  if (!newBook && !newAccessory) return null;
  function reveal() {
    onReveal?.();
    const id = newBook ? "gift-book-" + newBook.id : "gift-" + newAccessory?.id;
    if (sound) void speakGuide(id as Parameters<typeof speakGuide>[0]);
  }
  return (
    <div className="trail-present">
      {newBook ? (
        <BookLetter
          book={newBook}
          effect={effect}
          onRead={onRead}
          onReveal={reveal}
        />
      ) : (
        newAccessory && (
          <AccessoryGift
            item={newAccessory}
            effect={effect}
            onWear={onWear}
            onReveal={reveal}
          />
        )
      )}
    </div>
  );
}
