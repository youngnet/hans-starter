import { useState } from "react";
import { avatars, type ProfileIndex, type Profile } from "../../domain/store";
import { byId } from "../../domain/curriculum";
import { weeklyReport } from "../../domain/report";
import { dayKey } from "../../domain/scheduler";
import { badgeDefinitions } from "../../data/badges";
import type { TwinPair } from "../../domain/questions";
import type { Assistance, BadgeId, LearningState } from "../../types";
import type { DailyTask } from "../../domain/daily";

export type FamilyProps = {
  profiles: ProfileIndex;
  changeProfiles: (next: ProfileIndex) => Promise<void>;
};

export function Profiles({ profiles: index, changeProfiles }: FamilyProps) {
  const current = index.profiles.find((p) => p.id === index.current)!;
  const [edit, setEdit] = useState<Profile>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(profile: Profile) {
    if (busy || !profile.name.trim()) return;
    const updated = { ...profile, name: profile.name.trim() };
    const profiles = index.profiles.some((p) => p.id === updated.id)
      ? index.profiles.map((p) => (p.id === updated.id ? updated : p))
      : [...index.profiles, updated];
    setBusy(true);
    try {
      await changeProfiles({ current: updated.id, profiles });
      setEdit(undefined);
      setProblem("");
    } catch {
      setProblem("这次没能保存档案，请检查本机存储后重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="family-chooser">
      <h3>宝贝的花园</h3>
      <div>
        {index.profiles.map((p) => (
          <button
            key={p.id}
            disabled={busy}
            aria-pressed={p.id === current.id}
            onClick={() => (p.id === current.id ? setEdit(p) : void save(p))}
          >
            {avatars[p.avatar]} {p.name}
            {p.id === current.id ? " · 编辑" : ""}
          </button>
        ))}
        {index.profiles.length < 4 && (
          <button
            disabled={busy}
            onClick={() =>
              setEdit({
                id:
                  "kid-" +
                  Array.from(crypto.getRandomValues(new Uint32Array(3))).join(
                    "-",
                  ),
                avatar: "bear",
                name: "",
              })
            }
          >
            ＋ 添加宝贝
          </button>
        )}
      </div>
      {edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(edit);
          }}
        >
          <input
            aria-label="宝贝昵称"
            placeholder="宝贝昵称"
            maxLength={12}
            required
            value={edit.name}
            onChange={(e) => setEdit({ ...edit, name: e.target.value })}
          />
          {(Object.keys(avatars) as Profile["avatar"][]).map((id) => (
            <button
              type="button"
              key={id}
              aria-pressed={edit.avatar === id}
              onClick={() => setEdit({ ...edit, avatar: id })}
            >
              {avatars[id]}
            </button>
          ))}
          <button
            className="button primary"
            disabled={busy || !edit.name.trim()}
          >
            保存档案
          </button>
          <button type="button" onClick={() => setEdit(undefined)}>
            取消
          </button>
        </form>
      )}
      {problem && <p role="alert">{problem}</p>}
    </section>
  );
}

const helpDescriptions: Record<Assistance, string> = {
  retry: "重试后选对了",
  picture: "看过图片提示后选对了",
  sample: "看过样字示范后选对了",
  muted: "在静音下完成了样字配对",
  unavailable: "因题音播放失败，改用样字配对完成了",
};

export function Week({
  state,
  daily,
  compare,
}: {
  state: LearningState;
  daily?: DailyTask;
  compare?: (pair: TwinPair) => void;
}) {
  const week = weeklyReport(state);
  const today = dayKey(Date.now());
  const task = daily?.day === today ? daily : undefined;
  const ids = task?.done ?? task?.round?.ids ?? [];
  const notes = ids.flatMap((id) => {
    const help = state.progress[id]?.history
      .filter((event) => event.assistance && dayKey(event.at) === today)
      .at(-1)?.assistance;
    return help
      ? ["「" + byId.get(id)!.char + "」" + helpDescriptions[help] + "。"]
      : [];
  });
  const praise = (Object.keys(state.badges) as BadgeId[]).filter((id) => {
    const badge = state.badges[id]!;
    return dayKey(badge.upgradedAt ?? badge.earnedAt) === today;
  });
  return (
    <section className="family-week">
      <h3>近 7 天成长卡</h3>
      <div className="week-stats">
        <span>
          <b>{Math.round(week.seconds / 6) / 10}</b>陪伴分钟
        </span>
        <span>
          <b>{week.sprouts}</b>新芽
        </span>
        <span>
          <b>{week.blooms}</b>练过的开花字
        </span>
      </div>
      {!!ids.length && (
        <p className="family-daily">
          今日小任务{task?.done ? "已完成" : "进行中"}，练习
          {ids.map((id) => "「" + byId.get(id)!.char + "」").join("和")}。
          {notes.join("")}
        </p>
      )}
      {week.pairs.map(({ target, chosen, count }) => {
        const left = byId.get(target)!,
          right = byId.get(chosen)!;
        return (
          <div className="week-pair" key={target + chosen}>
            <span>
              「{left.char}」和「{right.char}」混淆 {count} 次
            </span>
            {compare && (
              <button onClick={() => compare({ left, right })}>
                带 TA 对比玩一次
              </button>
            )}
          </div>
        );
      })}
      <details>
        <summary>本周亲子小任务 · {week.tips.length} 个</summary>
        {!week.tips.length && <p>学完第一个字，就有新的亲子小任务。</p>}
        {week.tips.map((id) => {
          const item = byId.get(id)!;
          return (
            <p key={id}>
              <b>{item.char}</b>　{item.parentTip}
            </p>
          );
        })}
      </details>
      <h3>今日表扬锦囊</h3>
      {praise.length ? (
        praise.map((id) => (
          <p key={id}>
            <b>{badgeDefinitions[id].title}</b>　
            {id === "trying"
              ? "第一次没选对，孩子又试了一次。可以夸夸这份坚持。"
              : badgeDefinitions[id].reason +
                " 试着对孩子说“" +
                badgeDefinitions[id].message +
                "”"}
          </p>
        ))
      ) : (
        <p>和孩子聊聊今天最喜欢的字，听听孩子有什么新发现。</p>
      )}
    </section>
  );
}
