import { useState } from "react";
import { Flower, Plant, Sun } from "@phosphor-icons/react";
import { Dialog } from "../components/Dialog";
import type { AppSettings } from "../types";

export function Setup({
  settings,
  save,
}: {
  settings: AppSettings;
  save: (next: AppSettings) => void;
}) {
  const [pace, select] = useState(settings.pace);
  const [trace, setTrace] = useState(settings.enableStroke);
  const finish = () =>
    save({ ...settings, pace, enableStroke: trace, setupDone: true });
  return (
    <Dialog title="家长先选一选" className="setup-garden" onClose={finish}>
      <p>按孩子现在的兴趣选，随时可以在家长专区调整。</p>
      <fieldset>
        <legend>起步节奏</legend>
        <button
          aria-pressed={pace === "gentle"}
          onClick={() => select("gentle")}
        >
          <Plant weight="duotone" />
          轻松启蒙<small>每轮 2 字，二选一，暂不填句</small>
        </button>
        <button
          aria-pressed={pace === "steady"}
          onClick={() => select("steady")}
        >
          <Flower weight="duotone" />
          稳步认字<small>每轮 2–3 字，逐步增加选项，熟字看图填句</small>
        </button>
      </fieldset>
      <fieldset>
        <legend>动手方式</legend>
        <button aria-pressed={!trace} onClick={() => setTrace(false)}>
          <Sun weight="duotone" />
          点亮笔画<small>点萤火虫看笔顺，拼积木</small>
        </button>
        <button aria-pressed={trace} onClick={() => setTrace(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
            <path d="M7 13L17 3a3 3 0 0 1 4 4L11 17zM6 15q-3 0-4 7 7-1 7-4z" />
          </svg>
          手指描红<small>沿虚线写一写，拼积木</small>
        </button>
      </fieldset>
      <button className="button primary full-width" onClick={finish}>
        进入花园
      </button>
    </Dialog>
  );
}
