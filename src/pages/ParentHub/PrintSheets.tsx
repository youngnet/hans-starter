import { createPortal, flushSync } from "react-dom";
import { useState } from "react";
import { byId } from "../../domain/curriculum";
import { dayKey } from "../../domain/scheduler";
import type { LearningState } from "../../types";

export function PrintSheets({
  state,
  selected,
}: {
  state: LearningState;
  selected: string[];
}) {
  const [kind, setKind] = useState<"week" | "cards" | null>(null);
  const today = new Date();
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - ((today.getDay() + 6) % 7),
  );
  const week = Object.entries(state.days)
    .filter(([k]) => k >= dayKey(+monday) && k <= dayKey(+today))
    .sort();
  function print(next: "week" | "cards") {
    flushSync(() => setKind(next));
    window.print();
  }
  return (
    <div className="parent-print">
      <button
        className="button secondary"
        disabled={!selected.length}
        onClick={() => print("cards")}
      >
        打印选中字卡
      </button>
      <button
        className="button secondary"
        disabled={!week.length}
        onClick={() => print("week")}
      >
        打印本周伴读单
      </button>
      {kind &&
        createPortal(
          <article className="print-sheets">
            {kind === "cards" ? (
              <div className="print-cards">
                {selected.map((id) => {
                  const item = byId.get(id)!;
                  return (
                    <div key={id}>
                      <span>{item.pinyin}</span>
                      <b>{item.char}</b>
                      <p>{item.words.join("　")}</p>
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
                <h1>小小汉字园 · 本周伴读单</h1>
                <p>
                  {dayKey(+monday)} 至 {dayKey(+today)}
                </p>
                {week.map(([date, d]) => (
                  <section key={date}>
                    <h2>
                      {date} · {d.sessions} 轮
                    </h2>
                    <p>{d.ids.map((id) => byId.get(id)?.char).join("　")}</p>
                    {d.ids[0] && (
                      <p>一起试一试　{byId.get(d.ids[0])?.parentTip}</p>
                    )}
                    <p>孩子说　________________________________________</p>
                  </section>
                ))}
              </>
            )}
          </article>,
          document.body,
        )}
    </div>
  );
}
