import { useLayoutEffect, useRef, useState } from "react";
import { microphoneGranted } from "../../media/voiceLevel";

export function MicrophoneSetting({
  enabled,
  change,
}: {
  enabled: boolean;
  change: (enabled: boolean) => void;
}) {
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  const latest = useRef(change);
  useLayoutEffect(() => {
    latest.current = change;
  });
  useLayoutEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  async function toggle() {
    setNotice("");
    const token = ++request.current;
    if (waiting || enabled) {
      setWaiting(false);
      change(false);
      return;
    }
    setWaiting(true);
    let allowed = false;
    try {
      const input = await navigator.mediaDevices.getUserMedia({ audio: true });
      input.getTracks().forEach((track) => track.stop());
      if (token !== request.current) return;
      allowed = await microphoneGranted();
    } catch {
      // 拒权、设备不可用和权限状态未知都保持自读。
    }
    if (token !== request.current) return;
    setWaiting(false);
    if (allowed) latest.current(true);
    else setNotice("无法确认麦克风授权，已保留无麦跟读。");
  }
  return (
    <>
      <div className="setting-row">
        <strong>
          {waiting ? "正在请求授权，可取消" : "跟读时允许检测音量"}
        </strong>
        <button
          className={"toggle " + (enabled ? "on" : "")}
          role="switch"
          aria-label="跟读时允许检测音量"
          aria-checked={enabled}
          onClick={toggle}
        >
          <span />
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
    </>
  );
}
