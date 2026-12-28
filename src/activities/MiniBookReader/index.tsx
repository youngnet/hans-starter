import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  FastForward,
  Pause,
  Play,
  Stamp,
  SpeakerHigh,
  ImageBroken,
  ArrowCounterClockwise,
  MusicNotes,
  Drop,
  Heart,
  Sparkle,
  Leaf,
} from "@phosphor-icons/react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { PauseDialog, useActivity } from "../../app/ActivityControls";
import type { Book } from "../../domain/books";
import {
  feedback,
  speakBookLetter,
  speakBookPage,
  stopAudio,
} from "../../media/audioEngine";
import type { Cue } from "../../media/audioEngine";
import type { AppSettings } from "../../types";
import "./MiniBookReader.css";

export type MiniBookReaderProps = {
  book: Book;
  settings: AppSettings;
  startPage: number;
  onPage: (index: number) => void;
  onComplete: () => void;
  onExit: (stamped?: boolean) => void;
};

const spotIcons = {
  heart: Heart,
  note: MusicNotes,
  leaf: Leaf,
  splash: Drop,
  sparkle: Sparkle,
};
const effectCues: Record<
  Book["pages"][number]["spots"][number]["effect"],
  Cue
> = {
  sparkle: "bloom",
  splash: "water",
  leaf: "bloom",
  heart: "done",
  note: "word",
};

type ReadingMode = "story" | "self";

function clampPage(page: number, total: number) {
  if (!Number.isFinite(page)) return 0;
  return Math.max(0, Math.min(total - 1, Math.floor(page)));
}

function usePageReader(
  book: Book,
  pageIndex: number,
  settings: AppSettings,
  mode: ReadingMode,
  paused: boolean,
  onComplete: () => void,
  setStatus: (status: string) => void,
) {
  const [replay, setReplay] = useState(0);
  const [narration, setNarration] = useState<"reading" | "ended" | "failed">(
    "reading",
  );
  const token = useRef(0);
  const completed = useRef(false);
  const completeRef = useRef(onComplete);
  const [highlighted, setHighlighted] = useState(-1);
  completeRef.current = onComplete;

  const complete = useCallback(() => {
    if (completed.current) return;
    completed.current = true;
    setStatus("这本绘本读完啦！");
    completeRef.current();
  }, [setStatus]);
  useEffect(() => {
    token.current += 1;
    const current = token.current;
    setHighlighted(-1);
    setNarration("reading");
    if (paused || mode === "self" || !settings.sound) {
      stopAudio();
      return;
    }

    const page = book.pages[pageIndex];
    if (!page) return;
    const failed = () => {
      if (current !== token.current) return;
      token.current++;
      setNarration("failed");
      setStatus("声音暂时没准备好，看看图，点箭头翻页吧。");
    };
    void speakBookPage(
      book.id,
      pageIndex,
      page.text,
      (index) => {
        if (current === token.current) setHighlighted(index);
      },
      () => {
        if (current !== token.current) return;
        setNarration("ended");
        if (pageIndex === book.pages.length - 1) complete();
      },
      failed,
    )
      .then((ok) => {
        if (!ok) failed();
      })
      .catch(failed);

    return () => {
      token.current += 1;
      stopAudio();
    };
  }, [
    book,
    pageIndex,
    mode,
    paused,
    settings.sound,
    setStatus,
    replay,
    complete,
  ]);

  return {
    narration,
    highlighted,
    highlight: setHighlighted,
    complete,
    repeat: () => setReplay((n) => n + 1),
  };
}

export function MiniBookReader({
  book,
  settings,
  startPage,
  onPage,
  onComplete,
  onExit,
}: MiniBookReaderProps) {
  const [pageIndex, setPageIndex] = useState(() =>
    clampPage(startPage, book.pages.length),
  );
  const [mode, setMode] = useState<ReadingMode>("story");
  const [continuous, setContinuous] = useState(false);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState(
    settings.sound ? "" : "已静音，点字仍会高亮。",
  );
  const [activatedSpot, setActivatedSpot] = useState<number | undefined>();
  const [imageRetry, setImageRetry] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);
  const pointerStart = useRef<number | undefined>(undefined);
  const [burst, setBurst] = useState(0);
  const finished = useRef(false);
  const currentPage = book.pages[pageIndex];

  const { narration, highlighted, highlight, repeat, complete } = usePageReader(
    book,
    pageIndex,
    settings,
    mode,
    paused,
    onComplete,
    setStatus,
  );

  const previousPage = useRef(pageIndex);
  useEffect(() => {
    if (previousPage.current === pageIndex) return;
    previousPage.current = pageIndex;
    feedback("turn", !paused && settings.sound && settings.enableSfx);
  }, [pageIndex, paused, settings.sound, settings.enableSfx]);

  const goToPage = useCallback(
    (next: number) => {
      const target = clampPage(next, book.pages.length);
      if (target === pageIndex || paused) return;
      setActivatedSpot(undefined);
      setStatus(settings.sound ? "" : "已静音，点字仍会高亮。");
      setImageFailed(false);
      setPageIndex(target);
      onPage(target);
    },
    [book.pages.length, onPage, pageIndex, paused, settings.sound],
  );

  const last = pageIndex === book.pages.length - 1;
  // 默认手动翻页。主动开启连播后也只认本页自然播完，点图、点字或暂停即取消。
  useEffect(() => {
    if (!continuous) return;
    if (
      !settings.sound ||
      paused ||
      mode !== "story" ||
      narration === "failed" ||
      last
    ) {
      setContinuous(false);
      return;
    }
    if (narration !== "ended") return;
    const timer = window.setTimeout(() => {
      if (!document.hidden && !document.querySelector("dialog[open]"))
        goToPage(pageIndex + 1);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [
    continuous,
    settings.sound,
    paused,
    mode,
    narration,
    last,
    goToPage,
    pageIndex,
  ]);
  function manual(event: { target: EventTarget }) {
    if (continuous && !(event.target as Element).closest(".mini-book-auto"))
      setContinuous(false);
  }

  const pause = useCallback((message = "绘本已暂停。") => {
    setContinuous(false);
    stopAudio();
    setPaused(true);
    setStatus(message);
  }, []);

  const resume = useCallback(() => {
    setPaused(false);
    setStatus("继续读这一页吧。");
  }, []);

  const switchMode = useCallback(
    (next: ReadingMode) => {
      if (paused || next === mode) return;
      stopAudio();
      setMode(next);
      setStatus(
        !settings.sound
          ? "已静音，点字仍会高亮。"
          : next === "story"
            ? "开始听这一页的故事。"
            : "自己读吧，点字可以听发音。",
      );
    },
    [mode, paused, settings.sound],
  );

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden")
        pause("切到后台了，绘本已暂停。");
    };
    const onPageHide = () => pause("切到后台了，绘本已暂停。");
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [pause]);

  const [confirming, setConfirming] = useState(false);
  const wasPaused = useRef(false);
  const ask = useCallback(() => {
    if (confirming) return;
    wasPaused.current = paused;
    pause();
    setConfirming(true);
  }, [confirming, paused, pause]);
  const home = useActivity(paused, ask, pause);

  useEffect(() => {
    return () => stopAudio();
  }, []);

  useEffect(() => {
    setStatus((current) => {
      if (!settings.sound) return "已静音，点字仍会高亮。";
      return current.startsWith("已静音") ? "" : current;
    });
  }, [settings.sound]);

  const onStagePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    pointerStart.current = event.clientX;
  };
  const onStagePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    pointerStart.current = undefined;
    if (start === undefined || paused) return;
    const delta = event.clientX - start;
    if (Math.abs(delta) < 48) return;
    goToPage(pageIndex + (delta < 0 ? 1 : -1));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      setContinuous(false);
      event.preventDefault();
      goToPage(pageIndex + 1);
    } else if (event.key === "ArrowLeft") {
      setContinuous(false);
      event.preventDefault();
      goToPage(pageIndex - 1);
    } else if (event.key === "Escape") {
      if (!confirming) ask();
    }
  };

  const readLetter = (char: string, index: number) => {
    if (paused) return;
    highlight(index);
    if (!settings.sound) {
      setStatus(`已静音，${char}仍被点亮。`);
      return;
    }
    setStatus(char);
    const reading = currentPage.readings?.[index];
    void (
      reading ? speakBookLetter(char, reading) : speakBookLetter(char)
    ).then((ok) => {
      if (!ok) setStatus("声音暂时没准备好。");
    });
  };

  const activateSpot = (
    index: number,
    label: string,
    effect: keyof typeof effectCues,
  ) => {
    if (paused) return;
    setActivatedSpot(index);
    setBurst((n) => n + 1);
    setStatus(label);
    feedback(effectCues[effect], settings.sound && settings.enableSfx);
  };

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    stopAudio();
    complete();
    onExit(true);
  };

  if (!currentPage) return null;
  // 数数的顿号不拆行，普通名词列举仍可折行。点读和高亮保留原文下标。
  const phrases = Array.from(
    currentPage.text.matchAll(
      /[一二三四五六七八九十](?:、[一二三四五六七八九十])+[^\p{Script=Han}]*|\p{Script=Han}+[^\p{Script=Han}]*|[^\p{Script=Han}]+/gu,
    ),
  );
  const cue =
    !paused && (narration !== "reading" || !settings.sound || mode === "self");

  return (
    <main
      className={`mini-book-reader${paused ? " is-paused" : ""}`}
      onPointerDownCapture={manual}
      onClickCapture={manual}
      onKeyDown={onKeyDown}
      tabIndex={-1}
      aria-label={`${book.title}绘本阅读器`}
    >
      <header className="mini-book-header">
        <button
          className="mini-book-exit"
          aria-label="退出绘本"
          type="button"
          onClick={ask}
        >
          <ArrowLeft size={24} aria-hidden="true" />
        </button>
        <div className="mini-book-heading">
          <p className="mini-book-kicker">第 {book.level} 级 · 小小绘本屋</p>
          <h1>{book.title}</h1>
        </div>
        <div className="mini-book-header-actions">
          <button
            className={`mini-book-rest${paused ? " is-resting" : ""}`}
            type="button"
            onClick={() =>
              paused ? resume() : pause("休息一下吧，准备好再继续。")
            }
            aria-label={paused ? "继续阅读" : "休息一下"}
          >
            {paused ? (
              <Play weight="fill" size={20} />
            ) : (
              <Pause weight="fill" size={20} />
            )}
            {paused ? "继续阅读" : "休息一下"}
          </button>
        </div>
      </header>

      <div className="mini-book-mode" role="group" aria-label="阅读方式">
        <button
          type="button"
          aria-pressed={mode === "story" && !continuous}
          className={mode === "story" && !continuous ? "is-selected" : ""}
          disabled={paused}
          onClick={() => switchMode("story")}
        >
          <SpeakerHigh weight="fill" size={21} /> 听故事
        </button>
        <button
          type="button"
          aria-pressed={mode === "self"}
          className={mode === "self" ? "is-selected" : ""}
          disabled={paused}
          onClick={() => switchMode("self")}
        >
          <BookOpen weight="fill" size={21} /> 自己读
        </button>
        {settings.sound && !last && (
          <button
            type="button"
            className={"mini-book-auto" + (continuous ? " is-selected" : "")}
            aria-pressed={continuous}
            disabled={paused}
            onClick={() => {
              setContinuous(!continuous);
              if (!continuous) {
                setMode("story");
                setStatus("听完自动翻页，点点图就停下来。");
                repeat();
              } else setStatus("留在这一页。");
            }}
          >
            <FastForward weight="fill" size={21} /> 连续听
          </button>
        )}
      </div>

      <section className="mini-book-progress" aria-label="阅读进度">
        <span>
          第 {pageIndex + 1} / {book.pages.length} 页
        </span>
        <progress value={pageIndex + 1} max={book.pages.length} />
      </section>

      <section
        className="mini-book-stage-wrap"
        aria-label="绘本插图"
        onPointerDown={onStagePointerDown}
        onPointerUp={onStagePointerUp}
      >
        <div className="mini-book-stage page-turn" key={pageIndex}>
          {imageFailed ? (
            <div
              className="mini-book-art-fallback"
              role="img"
              aria-label={`${currentPage.alt}（插图暂时不可用）`}
            >
              <ImageBroken size={40} />
              <p>插图暂时打不开，先听这一页的故事吧。</p>
              <button
                type="button"
                onClick={() => {
                  setImageFailed(false);
                  setImageRetry((value) => value + 1);
                }}
              >
                重新加载插图
              </button>
            </div>
          ) : (
            <img
              key={`${currentPage.image}-${imageRetry}`}
              className="mini-book-art"
              src={currentPage.image}
              alt={currentPage.alt}
              onError={() => setImageFailed(true)}
            />
          )}
          {!imageFailed && (
            <div className="mini-book-spots" aria-label="插图彩蛋">
              {currentPage.spots.map((spot, index) => {
                const active = activatedSpot === index;
                const Icon = spotIcons[spot.effect];
                return (
                  <button
                    key={index}
                    className={`mini-book-spot mini-book-spot-${spot.effect}${active ? " is-active" : ""}`}
                    style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                    type="button"
                    aria-label={spot.label}
                    aria-pressed={active}
                    onClick={() => activateSpot(index, spot.label, spot.effect)}
                  >
                    <Icon size={18} weight="fill" aria-hidden="true" />
                    {active && (
                      <i key={burst} aria-hidden="true">
                        {[0, 1, 2].map((n) => (
                          <Icon size={23} key={n} weight="fill" />
                        ))}
                      </i>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section className="mini-book-reading" aria-label="朗读文字">
        <p className="mini-book-text">
          {phrases.map((phrase) => (
            <span key={phrase.index} className="mini-book-phrase">
              {Array.from(phrase[0], (char, offset) => {
                const index = phrase.index + offset;
                return !/\p{Script=Han}/u.test(char) ? (
                  <span key={index}>{char}</span>
                ) : (
                  <button
                    key={`${char}-${index}`}
                    type="button"
                    className={`mini-book-letter${index === highlighted ? " is-highlighted" : ""}`}
                    data-testid={`book-letter-${index}`}
                    data-highlighted={index === highlighted ? "true" : "false"}
                    aria-label={`点读字：${char}`}
                    disabled={paused}
                    onClick={() => readLetter(char, index)}
                  >
                    {char}
                  </button>
                );
              })}
            </span>
          ))}
        </p>
        {mode === "story" && (
          <button
            type="button"
            className="mini-book-repeat"
            disabled={paused}
            onClick={() => {
              if (!settings.sound) return setStatus("已静音，点字也能点亮。");
              setStatus("");
              repeat();
            }}
          >
            <ArrowCounterClockwise size={20} />
            再听一遍
          </button>
        )}
      </section>

      <div className="mini-book-controls">
        <button
          type="button"
          className="mini-book-nav"
          onClick={() => goToPage(pageIndex - 1)}
          disabled={pageIndex === 0 || paused}
        >
          <ArrowLeft weight="bold" size={25} /> 上一页
        </button>
        {last ? (
          <button
            type="button"
            className="mini-book-nav is-ready"
            disabled={paused}
            onClick={finish}
          >
            <Stamp size={28} weight="duotone" /> 读完啦
          </button>
        ) : (
          <button
            type="button"
            className={"mini-book-nav" + (cue ? " is-ready" : "")}
            onClick={() => goToPage(pageIndex + 1)}
            disabled={paused}
          >
            下一页 <ArrowRight weight="bold" size={25} />
          </button>
        )}
      </div>

      <p className="mini-book-status" role="status" aria-live="polite">
        {status ||
          (continuous
            ? "自动翻页中，点图就停下来。"
            : "点字听读音，左右滑动翻页")}
      </p>
      {confirming && (
        <PauseDialog
          sound={settings.sound}
          shelf={() => onExit()}
          exit={home ?? (() => onExit())}
          resume={() => {
            setConfirming(false);
            if (!wasPaused.current) resume();
          }}
        />
      )}
      {paused && (
        <div className="mini-book-paused-note" aria-hidden="true">
          先歇一歇，准备好再继续
        </div>
      )}
    </main>
  );
}

export default MiniBookReader;
