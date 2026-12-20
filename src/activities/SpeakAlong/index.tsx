import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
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
import { listenForVoice } from "../../media/voiceLevel";
import type { CharacterData, AppSettings } from "../../types";
import { sceneFor, SoundScene } from "./scenes";
import "./speak.css";

type Phase =
  | "ready"
  | "requesting"
  | "listening"
  | "family"
  | Exclude<Awaited<ReturnType<typeof listenForVoice>>, "cancelled">;
const notices = {
  requesting: "正在准备麦克风，请稍等…",
  quiet: "没听清，休息一下再试吧。",
  denied: "没有麦克风权限，和家人一起读吧。",
  unavailable: "麦克风暂时用不了，和家人一起读吧。",
  timeout: "麦克风还没准备好，稍后再试吧。",
};

type Props = { item: CharacterData; settings: AppSettings };
export default function SpeakAlong({ item, settings }: Props) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [level, setLevel] = useState(0);
  const [demoFailed, setDemoFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  const playing = useRef(0);
  const scene = sceneFor(item.char);
  const busy = phase === "requesting" || phase === "listening";
  const done = phase === "heard" || phase === "family";

  function cancel() {
    active.current?.abort();
    active.current = null;
    playing.current++;
    stopAudio();
  }
  function close() {
    cancel();
    setOpen(false);
  }
  // 在弹窗关闭和旅程暂停、切字、离开时都停止采集，恢复时必须重新点击。
  useLayoutEffect(() => {
    if (!open) return;
    const onVisibilityChange = () => {
      if (document.hidden) close();
    };
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      cancel();
    };
  }, [open]);

  function demo() {
    if (active.current || !settings.sound) return;
    setDemoFailed(false);
    const id = ++playing.current;
    void speakCharacter(item.id).then((ok) => {
      if (id === playing.current && !ok) setDemoFailed(true);
    });
  }
  function prepare() {
    setPhase("ready");
    setOpen(true);
    demo();
  }
  function celebrate(result: "heard" | "family") {
    setPhase(result);
    if (result === "heard" && settings.sound) void speakGuide(scene.guide);
    else feedback("bloom", settings.sound && settings.enableSfx);
  }
  async function start() {
    if (active.current || document.hidden) return;
    cancel();
    const request = new AbortController();
    active.current = request;
    setLevel(0);
    setPhase("requesting");
    const result = await listenForVoice(request.signal, (value) => {
      if (request.signal.aborted) return;
      setPhase("listening");
      setLevel(Math.round(value * 10));
    });
    if (active.current !== request) return;
    active.current = null;
    if (result === "heard") celebrate(result);
    else if (result !== "cancelled") setPhase(result);
  }
  const message =
    phase === "ready"
      ? demoFailed
        ? "示范音暂时打不开，可以和家人一起读。"
        : scene.invitation + "吧！"
      : phase === "listening"
        ? "轮到你啦，读一读「" + item.char + "」"
        : phase === "heard" || phase === "family"
          ? scene.celebration
          : notices[phase];
  return (
    <>
      <button className="button secondary speak-entry" onClick={prepare}>
        <Microphone weight="duotone" size={25} />
        开口跟读
      </button>
      {open && (
        <Dialog className="speak-dialog" title="开口跟读" onClose={close}>
          <SoundScene scene={scene.name} celebrate={done} />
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
              <span>和家人一起读</span>
            )}
          </div>
          <div className="voice-status" role="status">
            {message}
          </div>
          {phase === "listening" ? (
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
          ) : (
            !done && (
              <div className="voice-privacy">
                {phase === "ready" ? (
                  <>
                    点「开始跟读」才会使用麦克风。
                    <br />
                    只在本机测音量，不录音、不上传。
                  </>
                ) : busy ? (
                  "请家长确认麦克风权限。"
                ) : phase === "denied" ? (
                  "如需开启，请家长在系统或浏览器设置中允许使用麦克风。"
                ) : (
                  "不用麦克风也可以点「和家人读完了」。"
                )}
              </div>
            )
          )}
          <div className="voice-controls">
            {busy ? (
              <button
                className="button secondary"
                onClick={() => {
                  cancel();
                  setPhase("ready");
                }}
              >
                <Stop weight="fill" size={21} />
                停止跟读
              </button>
            ) : done ? (
              <>
                <button className="button secondary" onClick={prepare}>
                  <ArrowCounterClockwise size={21} />
                  再读一次
                </button>
                <button className="button primary" onClick={close}>
                  回到字卡
                </button>
              </>
            ) : (
              <button className="button primary" onClick={() => void start()}>
                <Microphone weight="fill" size={23} />
                {phase === "ready" ? "开始跟读" : "再试一次"}
              </button>
            )}
          </div>
          {!done && (
            <div className="voice-alternatives">
              {!busy && (
                <button
                  onClick={() => {
                    cancel();
                    celebrate("family");
                  }}
                >
                  和家人读完了
                </button>
              )}
              <button onClick={close}>这次跳过</button>
            </div>
          )}
        </Dialog>
      )}
    </>
  );
}
