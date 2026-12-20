import { useMemo } from "react";
import { ArrowRight, Leaf } from "@phosphor-icons/react";
import { Dialog } from "../components/Dialog";
import { ThemeVisual } from "../pages/PageParts";
import { byId } from "../domain/curriculum";
import { practiceItems } from "../domain/scheduler";
import type { CharacterData, LearningState, ThemeData } from "../types";
import styles from "./Dialogs.module.css";

export function ThemeDialog({
  theme,
  state,
  start,
  onClose,
}: {
  theme: ThemeData;
  state: LearningState;
  start: (items: CharacterData[]) => void;
  onClose: () => void;
}) {
  const items = useMemo(
    () => theme.characters.map((id) => byId.get(id)!),
    [theme],
  );
  const practice = useMemo(() => practiceItems(items, state), [items, state]);
  return (
    <Dialog title={theme.name} onClose={onClose}>
      <ThemeVisual theme={theme} dialog />
      <p>{theme.description}</p>
      <div className={styles.letters}>
        {items.map((c) => (
          <button
            key={c.id}
            onClick={() => start([c])}
            aria-label={`单独认识${c.char}`}
          >
            {c.char}
            {state.progress[c.id] && <Leaf size={12} />}
          </button>
        ))}
      </div>
      <p className="small muted">点一个字，或者点下面的绿色按钮。</p>
      <button
        className={`button primary full-width ${styles.play}`}
        disabled={!practice.length}
        onClick={() => start(practice)}
      >
        开始玩 <ArrowRight size={20} />
      </button>
    </Dialog>
  );
}
