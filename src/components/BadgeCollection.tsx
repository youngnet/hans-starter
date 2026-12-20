import { useState } from "react";
import { Leaf, Sparkle } from "@phosphor-icons/react";
import { badgeDefinitions, badgeShape } from "../data/badges";
import { BADGE_IDS, type BadgeId, type BadgeRecords } from "../types";
import { BadgeDialog } from "./Celebration";
import "./BadgeCollection.css";

const activityBadgeIds: BadgeId[] = [
  "learn",
  "listen",
  "pair",
  "scene",
  "writer",
  "builder",
  "twins",
  "reader",
];
const effortBadgeIds: BadgeId[] = ["listening", "trying", "revisit"];

function formatEarnedDate(earnedAt: number) {
  const date = new Date(earnedAt);
  if (Number.isNaN(date.getTime())) return "日期待定";
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}

function BadgeCard({
  id,
  earnedAt,
  tier,
  onOpen,
}: {
  id: BadgeId;
  earnedAt?: number;
  tier?: number;
  onOpen: (id: BadgeId) => void;
}) {
  const definition = badgeDefinitions[id];
  const Icon = definition.icon;
  const earned = typeof earnedAt === "number";
  const shape = badgeShape(id);

  if (earned) {
    return (
      <button
        type="button"
        className="badge-collection-card badge-collection-card-earned"
        onClick={() => onOpen(id)}
        aria-label={`查看${definition.title}`}
      >
        <span
          data-shape={shape}
          data-tier={tier}
          className="badge-collection-medal"
          aria-hidden="true"
        >
          <Icon size={31} weight="duotone" />
          <Sparkle
            className="badge-collection-medal-sparkle"
            size={13}
            weight="fill"
          />
        </span>
        <span className="badge-collection-card-copy">
          <strong>{definition.title}</strong>
          <span>
            {tier ? ["", "青铜", "白银", "黄金"][tier] + " · " : ""}第一次获得：
            <time>{formatEarnedDate(earnedAt)}</time>
          </span>
        </span>
      </button>
    );
  }

  return (
    <div className="badge-collection-card badge-collection-card-unearned">
      <span
        data-shape={shape}
        data-tier={tier}
        className="badge-collection-medal"
        aria-hidden="true"
      >
        <Icon size={29} weight="duotone" />
      </span>
      <span className="badge-collection-card-copy">
        <strong>{definition.title}</strong>
        <span>还可以这样探索：{definition.reason}</span>
      </span>
    </div>
  );
}

function BadgeGroup({
  title,
  ids,
  badges,
  onOpen,
}: {
  title: string;
  ids: BadgeId[];
  badges: BadgeRecords;
  onOpen: (id: BadgeId) => void;
}) {
  return (
    <div className="badge-collection-group">
      <h3 className="badge-collection-group-title">{title}</h3>
      <div className="badge-collection-grid">
        {ids.map((id) => (
          <BadgeCard
            key={id}
            id={id}
            earnedAt={badges[id]?.earnedAt}
            tier={badges[id]?.tier}
            onOpen={onOpen}
          />
        ))}
      </div>
    </div>
  );
}

export function BadgeCollection({
  badges = {},
  sound,
}: {
  badges: BadgeRecords;
  sound: boolean;
}) {
  const [selectedBadge, setSelectedBadge] = useState<BadgeId | null>(null);
  const earnedCount = BADGE_IDS.filter(
    (id) => typeof badges[id]?.earnedAt === "number",
  ).length;
  const selectedEarnedAt = selectedBadge
    ? badges[selectedBadge]?.earnedAt
    : undefined;

  return (
    <section className="badge-collection" aria-label="我的小徽章">
      <div className="badge-collection-heading">
        <div className="badge-collection-heading-copy">
          <span className="badge-collection-kicker">
            <Leaf size={16} weight="fill" aria-hidden="true" />
            一点一点，慢慢长大
          </span>
          <h2>我的小徽章</h2>
          <p>把好奇和努力，留成小纪念。</p>
        </div>
        <span className="badge-collection-count" aria-live="polite">
          已获得 <strong>{earnedCount}</strong> 枚
        </span>
      </div>

      {earnedCount === 0 && (
        <div className="badge-collection-empty" role="note">
          <span className="badge-collection-empty-art" aria-hidden="true">
            <Sparkle size={22} weight="fill" />
          </span>
          <p>
            完成一次探索，或尝试听读，
            <br className="badge-collection-empty-break" />
            这里就会留下小纪念。
          </p>
        </div>
      )}

      <BadgeGroup
        title="看一看 · 听一听 · 玩一玩"
        ids={activityBadgeIds}
        badges={badges}
        onOpen={setSelectedBadge}
      />
      <BadgeGroup
        title="给坚持一点小掌声"
        ids={effortBadgeIds}
        badges={badges}
        onOpen={setSelectedBadge}
      />

      {(["words", "chapter", "theme"] as const).map((prefix, i) => (
        <BadgeGroup
          key={prefix}
          title={["识字里程碑", "四章星月章", "主题收藏"][i]}
          ids={BADGE_IDS.filter((id) => id.startsWith(prefix + "-"))}
          badges={badges}
          onOpen={setSelectedBadge}
        />
      ))}
      <p className="badge-collection-footnote">
        徽章保存在本机，家长可以导出备份。
      </p>

      {selectedBadge && typeof selectedEarnedAt === "number" && (
        <BadgeDialog
          badgeId={selectedBadge}
          earnedAt={selectedEarnedAt}
          sound={sound}
          record={badges[selectedBadge]}
          isNew={false}
          onClose={() => setSelectedBadge(null)}
        />
      )}
    </section>
  );
}

export default BadgeCollection;
