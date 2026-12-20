import { useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Check, DownloadSimple, UploadSimple } from "@phosphor-icons/react";
import { Dialog } from "../../components/Dialog";
import { characters, themes } from "../../data/content";
import { byId } from "../../domain/curriculum";
import { dueItems, markKnown, stages } from "../../domain/scheduler";
import { parseBackup, type AppSnapshot } from "../../domain/storage";
import type { AppSettings, CharacterData } from "../../types";
import { PrintSheets } from "./PrintSheets";
import "./parent.css";

const tabs = ["学习与设置", "管理汉字", "本机备份"];
const labels = {
  seed: "未遇见",
  sprout: "初相识",
  bud: "眼熟",
  bloom: "老朋友",
};
const switches = [
  ["sound", "播放普通话读音"],
  ["pinyin", "显示拼音"],
  ["enableStroke", "萤火虫描红"],
  ["enableSfx", "互动音效"],
  ["enableSpeakAlong", "开口跟读"],
] as const;

function Choices<T extends string | number>({
  title,
  options,
  selected,
  change,
  format,
}: {
  title: string;
  options: readonly T[];
  selected: T;
  change: (value: T) => void;
  format: (value: T) => string;
}) {
  return (
    <fieldset className="duration-setting">
      <legend>{title}</legend>
      <div>
        {options.map((value) => (
          <button
            key={value}
            aria-pressed={selected === value}
            className={selected === value ? "selected" : ""}
            onClick={() => change(value)}
          >
            {format(value)} {selected === value && <Check size={16} />}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Backup({
  snapshot,
  restore,
}: {
  snapshot: AppSnapshot;
  restore: (snapshot: AppSnapshot) => void;
}) {
  const [pending, setPending] = useState<AppSnapshot | null>(null);
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  const [exportText, setExportText] = useState("");
  async function download() {
    const data = JSON.stringify(snapshot, null, 2);
    const name =
      "小小汉字园-" + new Date().toISOString().slice(0, 10) + ".json";
    const file = new File([data], name, { type: "application/json" });
    if (Capacitor.isNativePlatform()) {
      // 部分系统 WebView 无法下载 blob 链接。优先用系统文件面板，再提供可复制的完整 JSON。
      try {
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file] });
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
      }
      setExportText(data);
      return;
    }
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function choose(file?: File) {
    const token = ++request.current;
    setPending(null);
    setExportText("");
    setNotice("");
    if (!file) return;
    const fail = () => {
      if (token === request.current)
        setNotice("无法读取这份备份。请检查文件，当前记录已保留。");
    };
    if (file.size > 2_000_000) {
      fail();
      return;
    }
    const reader = new FileReader();
    reader.onerror = fail;
    reader.onload = () => {
      if (token !== request.current) return;
      const parsed = parseBackup(String(reader.result));
      if (parsed) setPending(parsed);
      else fail();
    };
    reader.readAsText(file);
  }
  return (
    <section className="parent-backup">
      <h3>把花园带到另一台设备</h3>
      <p>
        备份包含学习记录、场景进度、绘本、奖励和教学设置。文件由你保管，恢复时在本机读取。
      </p>
      <button className="button primary" onClick={download}>
        <DownloadSimple size={22} />
        导出 JSON 备份
      </button>
      <label className="button secondary">
        <UploadSimple size={22} />
        选择备份文件
        <input
          type="file"
          accept="application/json,.json"
          onChange={(e) => {
            choose(e.currentTarget.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
      </label>
      {exportText && (
        <label>
          请复制全部内容，另存为 .json 文件。
          <textarea
            aria-label="备份内容"
            rows={5}
            readOnly
            value={exportText}
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
      )}
      {pending && (
        <div className="restore-preview">
          <p>
            这份备份有 {Object.keys(pending.learning.progress).length}{" "}
            个字的记录，共 {pending.learning.sessions}{" "}
            次探索。恢复将替换当前进度和设置。
          </p>
          <button
            className="button primary"
            onClick={() => {
              restore(pending);
              setPending(null);
              setNotice("已载入备份。");
            }}
          >
            确认替换并恢复
          </button>
          <button className="button" onClick={() => setPending(null)}>
            取消
          </button>
        </div>
      )}
      <p role="status">{notice}</p>
    </section>
  );
}

export default function ParentHub({
  start,
  snapshot,
  onChange,
  onClose,
}: {
  snapshot: AppSnapshot;
  start: (items: CharacterData[]) => void;
  onChange: (next: AppSnapshot) => void;
  onClose: () => void;
}) {
  const [tab, setTab] = useState(0);
  const [theme, setTheme] = useState("all");
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("all");
  const [stage, setStage] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const { learning, settings } = snapshot;
  const { progress, confusions } = learning;
  const due = dueItems(characters, learning);
  const pairs = Object.entries(confusions)
    .flatMap(([target, row]) =>
      Object.entries(row).map(([chosen, count]) => ({ target, chosen, count })),
    )
    .sort((a, b) => b.count - a.count);
  const filtered = characters.filter(
    (c) =>
      (level === "all" || String(c.level) === level) &&
      (theme === "all" || c.theme === theme) &&
      (stage === "all" ||
        (stage === "known"
          ? learning.parentKnown.includes(c.id)
          : (progress[c.id]?.stage ?? "seed") === stage)) &&
      [c.char, c.pinyin, c.word, ...c.words].some((text) =>
        text.includes(query.trim()),
      ),
  );
  function mark(known: boolean) {
    onChange({ ...snapshot, learning: markKnown(learning, selected, known) });
    setSelected([]);
  }
  function change<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    onChange({ ...snapshot, settings: { ...settings, [key]: value } });
  }
  return (
    <Dialog title="家长工作台" className="parent-hub" onClose={onClose}>
      <div className="parent-tabs">
        {tabs.map((name, i) => (
          <button key={name} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {name}
          </button>
        ))}
      </div>
      {tab === 0 && (
        <>
          <div className="parent-stages">
            {stages.map((s) => (
              <button
                key={s}
                className={s}
                onClick={() => {
                  setTab(1);
                  setQuery("");
                  setLevel("all");
                  setTheme("all");
                  setStage(s);
                  setSelected([]);
                }}
              >
                <b>
                  {
                    characters.filter(
                      (c) => (progress[c.id]?.stage ?? "seed") === s,
                    ).length
                  }
                </b>
                {labels[s]}
              </button>
            ))}
          </div>
          <p>
            已探索 {learning.sessions} 次，今天可以复习 {due.length} 个字。
          </p>
          {pairs.length > 0 && (
            <section className="parent-confusions">
              <h3>容易混淆的字</h3>
              {pairs.map(({ target, chosen, count }) => (
                <p key={target + "-" + chosen}>
                  把「{byId.get(target)?.char}」选成了「{byId.get(chosen)?.char}
                  」 · {count} 次
                </p>
              ))}
            </section>
          )}
          <div className="parent-switches">
            {switches.map(([key, label]) => (
              <div className="setting-row" key={key}>
                <strong>{label}</strong>
                <button
                  className={"toggle " + (settings[key] ? "on" : "")}
                  role="switch"
                  aria-label={label}
                  aria-checked={settings[key]}
                  onClick={() => change(key, !settings[key])}
                >
                  <span />
                </button>
              </div>
            ))}
          </div>
          <p>
            跟读开关保存在本机。点「开始跟读」才会申请麦克风，只检测音量，不保存或上传声音，不评判发音。
          </p>
          <Choices
            title="每日推荐新字上限"
            options={[1, 2, 3] as const}
            selected={settings.dailyNewLimit}
            change={(v) => change("dailyNewLimit", v)}
            format={(v) => v + " 个"}
          />
          <Choices
            title="听音辨字选项"
            options={["auto", 2, 3, 4] as const}
            selected={settings.quizChoices}
            change={(v) => change("quizChoices", v)}
            format={(v) => (v === "auto" ? "自动" : v + " 选 1")}
          />
          <Choices
            title="休息提醒"
            options={[5, 8, 10] as const}
            selected={settings.sessionMinutes}
            change={(v) => change("sessionMinutes", v)}
            format={(v) => v + " 分钟"}
          />
        </>
      )}
      {tab === 1 && (
        <>
          <p>已认识的字会跳过自动推荐。恢复推荐后，原有练习记录仍保留。</p>
          <div className="parent-filters">
            <input
              placeholder="搜索汉字、拼音或词语"
              aria-label="管理搜索"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected([]);
              }}
            />
            <select
              aria-label="课程级别"
              value={level}
              onChange={(e) => {
                setLevel(e.target.value);
                setSelected([]);
              }}
            >
              <option value="all">全部级别</option>
              {[1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>
                  第 {n} 级
                </option>
              ))}
            </select>
            <select
              aria-label="管理主题"
              value={theme}
              onChange={(e) => {
                setTheme(e.target.value);
                setSelected([]);
              }}
            >
              <option value="all">全部主题</option>
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select
              aria-label="掌握情况"
              value={stage}
              onChange={(e) => {
                setStage(e.target.value);
                setSelected([]);
              }}
            >
              <option value="all">全部状态</option>
              {stages.map((s) => (
                <option value={s} key={s}>
                  {labels[s]}
                </option>
              ))}
              <option value="known">已标记跳过</option>
            </select>
          </div>
          <div className="parent-batch">
            <button
              onClick={() =>
                setSelected(
                  selected.length === filtered.length
                    ? []
                    : filtered.map((c) => c.id),
                )
              }
            >
              {selected.length && selected.length === filtered.length
                ? "取消全选"
                : "全选当前 " + filtered.length + " 字"}
            </button>
            <button disabled={!selected.length} onClick={() => mark(true)}>
              标为已认识
            </button>
            <button disabled={!selected.length} onClick={() => mark(false)}>
              恢复推荐
            </button>
          </div>
          {selected.length === 1 && (
            <button
              className="button primary full-width"
              onClick={() => start([byId.get(selected[0])!])}
            >
              一起学
            </button>
          )}
          {selected.length === 1 && (
            <History id={selected[0]} snapshot={snapshot} />
          )}
          {!Capacitor.isNativePlatform() &&
            typeof window.print === "function" && (
              <PrintSheets selected={selected} state={learning} />
            )}
          <div className="parent-letters">
            {filtered.map((c) => (
              <button
                key={c.id}
                className={progress[c.id]?.stage ?? "seed"}
                aria-label={"选择" + c.char}
                title={labels[progress[c.id]?.stage ?? "seed"]}
                aria-pressed={selected.includes(c.id)}
                onClick={() =>
                  setSelected((ids) =>
                    ids.includes(c.id)
                      ? ids.filter((id) => id !== c.id)
                      : [...ids, c.id],
                  )
                }
              >
                {c.char}
                {learning.parentKnown.includes(c.id) && <Check size={13} />}
              </button>
            ))}
          </div>
          {!filtered.length && (
            <>
              <p role="status">没有符合条件的字，试试其他筛选条件。</p>
              <button
                className="button secondary"
                onClick={() => {
                  setQuery("");
                  setStage("all");
                  setLevel("all");
                  setTheme("all");
                }}
              >
                查看现有汉字
              </button>
            </>
          )}
        </>
      )}
      {tab === 2 && (
        <Backup
          snapshot={snapshot}
          restore={(value) => {
            setSelected([]);
            onChange(value);
          }}
        />
      )}
      <button className="button primary full-width" onClick={onClose}>
        设置好了，继续陪伴
      </button>
    </Dialog>
  );
}

function History({ id, snapshot }: { id: string; snapshot: AppSnapshot }) {
  const item = byId.get(id)!;
  const p = snapshot.learning.progress[id];
  const label = {
    stroke: "完成描红",
    build: "拼好部件",
    exposure: "看过字卡",
    incorrect: "首次误选",
    independent: "独立完成",
    assisted: "辅助完成",
  };
  return (
    <section className="letter-history" aria-label={item.char + "的学习轨迹"}>
      <h3>
        {item.char} · 第 {item.level} 级
      </h3>
      {p ? (
        <>
          <p>
            独立 {p.independentCount} 次　辅助 {p.assistedCount} 次　误选{" "}
            {p.incorrectCount} 次
          </p>
          <details open>
            <summary>最近的练习</summary>
            <ol>
              {[...p.history].reverse().map((e, i) => (
                <li key={i}>
                  <time>{new Date(e.at).toLocaleString("zh-CN")}</time>　
                  {e.chosenId
                    ? "误选了" + byId.get(e.chosenId)?.char
                    : label[e.outcome]}
                </li>
              ))}
            </ol>
          </details>
        </>
      ) : (
        <p>还没有练习记录。</p>
      )}
    </section>
  );
}
