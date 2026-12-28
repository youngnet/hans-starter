import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Sparkle, ArrowLeft, ArrowClockwise } from "@phosphor-icons/react";
import { useFreePlay } from "../../app/ActivityControls";
import { GardenArt } from "../../media/GardenArt";
import { Dialog } from "../../components/Dialog";
import { learnedCount } from "../../domain/books";
import { feedback, speakGuide, stopAudio } from "../../media/audioEngine";
import RabbitCompanion from "../../media/RabbitCompanion";
import { useRabbitHelp } from "../useRabbitHelp";
import type { LearningState } from "../../types";
import {
  availableRecipes,
  recipeFor,
  recipes,
  type MagicRecipe,
} from "./recipes";
import "./index.css";

export type MagicWorkbenchProps = {
  learning: LearningState;
  discoveries: string[];
  onDiscover: (char: string) => void;
  onExit: () => void;
  sound: boolean;
  enableSfx: boolean;
};

type Status = { tone: "hint" | "success" | "retry"; text: string };

function isReducedMotion() {
  return (
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

function Piece({
  char,
  onPlace,
  drop,
  suggested,
  dragging,
}: {
  char: string;
  onPlace: (char: string) => void;
  drop: RefObject<HTMLDivElement | null>;
  suggested: boolean;
  dragging: (active: boolean) => void;
}) {
  const drag = useRef<{ x: number; y: number; pointer: number } | null>(null);
  const moved = useRef(false);
  return (
    <button
      type="button"
      className={
        "magic-workbench-piece" +
        (suggested ? " rabbit-focus rabbit-point" : "")
      }
      aria-label={`积木${char}`}
      onClick={() => {
        if (!moved.current) onPlace(char);
        moved.current = false;
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary) return;
        dragging(true);
        drag.current = {
          x: event.clientX,
          y: event.clientY,
          pointer: event.pointerId,
        };
        moved.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onLostPointerCapture={() => dragging(false)}
      onPointerMove={(event) => {
        if (drag.current?.pointer !== event.pointerId) return;
        moved.current ||=
          Math.hypot(
            event.clientX - drag.current.x,
            event.clientY - drag.current.y,
          ) > 8;
        if (moved.current) {
          event.currentTarget.style.transform = `translate(${event.clientX - drag.current.x}px, ${event.clientY - drag.current.y}px)`;
          event.currentTarget.style.zIndex = "2";
        }
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointer !== event.pointerId) return;
        const box = drop.current?.getBoundingClientRect();
        const droppedOnTable = Boolean(
          box &&
            event.clientX >= box.left &&
            event.clientX <= box.right &&
            event.clientY >= box.top &&
            event.clientY <= box.bottom,
        );
        if (moved.current && droppedOnTable) onPlace(char);
        event.currentTarget.style.transform = "";
        event.currentTarget.style.zIndex = "";
        drag.current = null;
      }}
      onPointerCancel={(event) => {
        if (drag.current?.pointer !== event.pointerId) return;
        // 拖动失败时回到积木架，不触发按钮 click。
        event.currentTarget.style.transform = "";
        event.currentTarget.style.zIndex = "";
        drag.current = null;
        moved.current = false;
      }}
    >
      <span aria-hidden="true">{char}</span>
    </button>
  );
}

export default function MagicWorkbench({
  learning,
  discoveries,
  onDiscover,
  onExit,
  sound,
  enableSfx,
}: MagicWorkbenchProps) {
  const familiarCount = learnedCount(learning);
  const available = useMemo(
    () => availableRecipes(familiarCount),
    [familiarCount],
  );
  const pieces = [...new Set(available.flatMap((r) => r.parts))];
  const [placed, setPlaced] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>({
    tone: "hint",
    text: "把两块积木放到木桌上，看看会变成什么字。",
  });
  const [result, setResult] = useState<MagicRecipe>();
  const resting = useFreePlay(true, stopAudio);
  const [showDiscoveries, setShowDiscoveries] = useState(false);
  const [reduced] = useState(isReducedMotion);
  const tableRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const help = useRabbitHelp({
    active: !showDiscoveries && !result && !dragging,
    action: placed.join(""),
    onHelp(level, requested) {
      if (sound && (level === 2 || requested)) void speakGuide("magic");
    },
  });
  const firstVisit = useRef(!discoveries.length);
  useEffect(() => {
    if (sound && firstVisit.current && !document.hidden)
      void speakGuide("magic");
    return stopAudio;
  }, [sound]);
  const example = available.find(
    (r) => !placed.length || r.parts.includes(placed[0]),
  );
  const hint =
    !result &&
    example &&
    (!discoveries.length || help.level >= 2 || status.tone === "retry");
  const suggested =
    hint && example.parts[example.parts[0] === placed[0] ? 1 : 0];

  function place(char: string) {
    if (resting && result) return;
    help.reset();
    const next = result ? [char] : [...placed, char];
    if (result) setResult(undefined);
    if (next.length < 2) {
      setPlaced(next);
      setStatus({ tone: "hint", text: "再放一块积木，魔法就要发生啦。" });
      return;
    }
    const match = recipeFor(next);
    if (!match || !available.some((recipe) => recipe.result === match.result)) {
      setPlaced(next.slice(0, 1));
      setStatus({
        tone: "retry",
        text: "这两块还没变身，再试一块别的积木吧。",
      });
      feedback("retry", sound && enableSfx);
      return;
    }
    setPlaced([...match.parts]);
    setResult(match);
    setStatus({
      tone: "success",
      text: `成功啦！${match.parts.join("＋")}变成了「${match.result}」。`,
    });
    feedback("done", sound && enableSfx);
    if (!discoveries.includes(match.result)) onDiscover(match.result);
  }

  function reset() {
    setPlaced([]);
    setResult(undefined);
    setStatus({
      tone: "hint",
      text: "把两块积木放到木桌上，看看会变成什么字。",
    });
  }

  const discoveryCards = discoveries
    .map((char) => recipes.find((recipe) => recipe.result === char))
    .filter((recipe): recipe is (typeof recipes)[number] => Boolean(recipe));

  return (
    <main className="magic-workbench" aria-label="汉字积木魔法台">
      <header className="magic-workbench-header">
        <button
          type="button"
          className="magic-workbench-exit"
          onClick={onExit}
          aria-label="退出魔法台"
        >
          <ArrowLeft size={20} weight="bold" />
          {resting ? "回花园" : "游乐场"}
        </button>
        <div>
          <h1>汉字积木魔法台</h1>
        </div>
        <button
          type="button"
          className="magic-workbench-discoveries"
          onClick={() => {
            stopAudio();
            setShowDiscoveries(true);
          }}
          aria-label="查看奇遇发现"
        >
          <Sparkle weight="fill" size={20} /> {discoveries.length}
        </button>
      </header>

      <section className="magic-workbench-scene" aria-label="木桌组合区">
        <div className="magic-guide">
          <button
            type="button"
            aria-label="小兔帮忙"
            onClick={help.request}
            disabled={!!result}
          >
            <RabbitCompanion mood={result ? "happy" : "idle"} />
          </button>
          <p
            className="magic-workbench-instruction"
            role="status"
            data-tone={status.tone}
          >
            {hint && example && status.tone !== "retry" ? (
              <span className="magic-example">
                {example.parts.join(" ＋ ")} → {example.result}
              </span>
            ) : (
              status.text
            )}
          </p>
        </div>
        <div className="magic-workbench-table" ref={tableRef}>
          <GardenArt tile={11} sheet="landmarks" className="magic-bird" />
          <div className="magic-workbench-slots" aria-label="已放置积木">
            {[0, 1].map((index) =>
              placed[index] && !result ? (
                <button
                  className="is-filled"
                  aria-label={"取下" + placed[index]}
                  onClick={resting ? onExit : reset}
                  key={index}
                >
                  {placed[index]}
                </button>
              ) : (
                <span
                  className={placed[index] ? "is-filled" : "is-empty"}
                  key={index}
                >
                  {placed[index] ?? "＋"}
                </span>
              ),
            )}
          </div>
          {result && (
            <div className="magic-workbench-result" aria-live="polite">
              <strong>{result.result}</strong>
              <span>{result.story}</span>
            </div>
          )}
          {result && !reduced && (
            <span
              className="magic-workbench-fireworks"
              aria-label="成功烟花"
              role="img"
            >
              ✦　✧　✦
            </span>
          )}
        </div>
        {result && (
          <button
            type="button"
            className="magic-workbench-again"
            onClick={resting ? onExit : reset}
          >
            <ArrowClockwise size={19} weight="bold" />
            {resting ? "玩好了" : "再搭一次"}
          </button>
        )}
      </section>

      {!(resting && result) && (
        <section className="magic-workbench-pieces" aria-label="积木架">
          {!result && <p>点一下，或把积木拖到木桌上</p>}
          <div className="magic-workbench-piece-row">
            {pieces.map((char) => (
              <Piece
                char={char}
                key={char}
                onPlace={place}
                drop={tableRef}
                suggested={suggested === char}
                dragging={(active) => {
                  setDragging(active);
                  if (active) help.reset();
                }}
              />
            ))}
          </div>
        </section>
      )}

      {showDiscoveries && (
        <Dialog
          title="奇遇发现卡"
          onClose={() => setShowDiscoveries(false)}
          className="magic-workbench-dialog"
        >
          {discoveryCards.length ? (
            <div className="magic-workbench-cards">
              {discoveryCards.map((recipe) => (
                <article key={recipe.result}>
                  <strong>{recipe.result}</strong>
                  <span>
                    <b>{recipe.parts.join(" ＋ ")}</b>
                    {recipe.story}
                  </span>
                </article>
              ))}
            </div>
          ) : (
            <p>还没有发现卡，去桌上试试看吧！</p>
          )}
        </Dialog>
      )}
    </main>
  );
}
