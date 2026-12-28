import { useLayoutEffect, useRef, useState } from "react";
import {
  Check,
  ChatTeardropDots,
  Microphone,
  SpeakerHigh,
  Stop,
} from "@phosphor-icons/react";
import { Dialog } from "../../components/Dialog";
import {
  feedback,
  speakCharacter,
  speakGuide,
  stopAudio,
} from "../../media/audioEngine";
import { listenForVoice, microphoneGranted } from "../../media/voiceLevel";
import type { CharacterData, AppSettings } from "../../types";
import { sceneFor, SoundScene } from "./scenes";
import "./speak.css";

type Phase =
  | "ready"
  | "requesting"
  | "listening"
  | Exclude<Awaited<ReturnType<typeof listenForVoice>>, "cancelled">;
const notices = {
  requesting: "正在准备麦克风，请稍等…",
  quiet: "小声读也可以，读好了就点勾。",
  denied: "自己读一读，读好了就点勾。",
  unavailable: "自己读一读，读好了就点勾。",
  timeout: "自己读一读，读好了就点勾。",
};

type Props = {
  item: CharacterData;
  settings: AppSettings;
  onDialog?: (open: boolean) => void;
};
export default function SpeakAlong({ item, settings, onDialog }: Props) {
  const [canListen, setCanListen] = useState(false);
  const [turn, setTurn] = useState(false);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [level, setLevel] = useState(0);
  const [demoFailed, setDemoFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  const playing = useRef(0);
  const scene = sceneFor(item.char);
  const busy = phase === "requesting" || phase === "listening";
  const done = phase === "heard";

  function cancel() {
    active.current?.abort();
    active.current = null;
    playing.current++;
    stopAudio();
  }
  function close() {
    cancel();
    setOpen(false);
    onDialog?.(false);
  }
  // 在弹窗关闭和旅程暂停、切字、离开时都停止采集，恢复时必须重新点击。
  useLayoutEffect(() => {
    if (!open) return;
    let alive = true;
    if (settings.enableMicrophone)
      void microphoneGranted().then((ok) => {
        if (alive) setCanListen(ok);
      });
    const onVisibilityChange = () => {
      if (document.hidden) close();
    };
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      alive = false;
      onDialog?.(false);
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancel();
    };
  }, [open]);

  function demo() {
    if (active.current || !settings.sound) return;
    setDemoFailed(false);
    const id = ++playing.current;
    setTurn(false);
    const yourTurn = () => {
      if (id === playing.current) setTurn(true);
    };
    void speakCharacter(item.id, { onEnded: yourTurn, onError: yourTurn }).then(
      (ok) => {
        if (id === playing.current && !ok) {
          setDemoFailed(true);
          setTurn(true);
        }
      },
    );
  }
  function prepare() {
    setPhase("ready");
    setCanListen(false);
    setTurn(!settings.sound);
    onDialog?.(true);
    setOpen(true);
    demo();
  }
  async function start() {
    if (
      active.current ||
      document.hidden ||
      !settings.enableMicrophone ||
      !canListen
    )
      return;
    cancel();
    const request = new AbortController();
    active.current = request;
    setLevel(0);
    setPhase("requesting");
    const granted = await microphoneGranted();
    if (request.signal.aborted) return;
    if (!granted || document.hidden) {
      active.current = null;
      setCanListen(false);
      setPhase("denied");
      return;
    }
    const result = await listenForVoice(request.signal, (value) => {
      if (request.signal.aborted) return;
      setPhase("listening");
      setLevel(Math.round(value * 10));
    });
    if (active.current !== request) return;
    active.current = null;
    if (result === "cancelled") return;
    setPhase(result);
    if (result === "heard" && settings.sound) void speakGuide(scene.guide);
    else if (result === "denied" || result === "unavailable")
      setCanListen(false);
  }
  const message =
    phase === "ready" || phase === "listening"
      ? turn || demoFailed || busy
        ? "轮到你啦，读一读「" + item.char + "」"
        : "先听小兔读一遍"
      : done
        ? scene.celebration
        : notices[phase];
  return (
    <>
      <button className="button secondary speak-entry" onClick={prepare}>
        <ChatTeardropDots weight="duotone" size={25} />
        开口跟读
      </button>
      {open && (
        <Dialog className="speak-dialog" title="开口跟读" onClose={close}>
          <SoundScene scene={scene.name} celebrate={done || (turn && !busy)} />
          <div className="voice-word">
            <div>
              {settings.pinyin && <small>{item.pinyin}</small>}
              <strong>{item.char}</strong>
            </div>
            {settings.sound ? (
              <button disabled={busy} onClick={demo}>
                <SpeakerHigh weight="fill" size={22} />
                听示范
              </button>
            ) : (
              <span>看着字，读一读</span>
            )}
          </div>
          <div className="voice-status" role="status">
            {message}
          </div>
          {phase === "listening" && (
            <div
              className="voice-meter"
              aria-label="当前音量"
              role="meter"
              aria-valuemin={0}
              aria-valuemax={10}
              aria-valuenow={level}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <i key={i} className={i < level ? "lit" : ""} />
              ))}
            </div>
          )}
          <div className="voice-controls">
            {busy ? (
              <button
                className="button secondary"
                onClick={() => {
                  cancel();
                  setPhase("ready");
                  setTurn(true);
                }}
              >
                <Stop weight="fill" size={21} /> 停止跟读
              </button>
            ) : (
              canListen && (
                <button
                  className="button secondary"
                  onClick={() => void start()}
                >
                  <Microphone weight="fill" size={23} /> 检测音量
                </button>
              )
            )}
            <button
              className="button primary"
              onClick={() => {
                close();
                feedback("bloom", settings.sound && settings.enableSfx);
              }}
            >
              <Check size={27} weight="bold" /> 读好了
            </button>
          </div>
          <div className="voice-alternatives">
            <button onClick={close}>这次跳过</button>
          </div>
        </Dialog>
      )}
    </>
  );
}
