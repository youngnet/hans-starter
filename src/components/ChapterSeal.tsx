import { useState } from "react";
import { SealCheck, Stamp } from "@phosphor-icons/react";
import type { chapterEnds } from "../domain/trail";
import "./ChapterSeal.css";

export function ChapterSeal({
  end,
  at,
  onStamp,
}: {
  end: (typeof chapterEnds)[number];
  at?: number;
  onStamp: (position: number) => void;
}) {
  const sealed = at !== undefined;
  const [pressed, setPressed] = useState(false);
  return (
    <button
      className={`chapter-seal${sealed && pressed ? " fresh-imprint" : ""}`}
      disabled={sealed}
      onClick={() => {
        setPressed(true);
        onStamp(end.position);
      }}
    >
      {sealed ? (
        <SealCheck weight="duotone" size={32} />
      ) : (
        <Stamp weight="duotone" size={32} />
      )}
      <span>
        第 {end.position} 站 · {end.name}
        <strong>{sealed ? "已盖进探险护照" : "点我盖章"}</strong>
      </span>
    </button>
  );
}
