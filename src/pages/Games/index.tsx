import { scenes, sceneIds, type SceneId } from "../../game/contracts";
import type { AppSnapshot } from "../../domain/storage";
import "./worlds.css";
import {
  GameController,
  MagicWand,
  ArrowRight,
  Heart,
  SpeakerHigh,
  HandHeart,
} from "@phosphor-icons/react";
import { characters, pictureCharacters } from "../../data/content";
import type { CharacterData, LearningState, ThemeId } from "../../types";
import type { ActivityMode } from "../../types";
import { practiceItems } from "../../domain/scheduler";
import { PageHeading, ThemeButtons } from "../PageParts";
export default function Games({
  state,
  gameTheme,
  setGameTheme,
  start,
  startPark,
  sessions,
  onMagic,
  discoveries,
}: {
  onMagic: () => void;
  discoveries: number;
  state: LearningState;
  gameTheme: ThemeId | "all";
  setGameTheme: (value: ThemeId | "all") => void;
  start: (items: CharacterData[], mode: ActivityMode) => void;
  startPark: (id: SceneId) => void;
  sessions: AppSnapshot["scenes"];
}) {
  const gameItems = characters.filter(
    (c) => gameTheme === "all" || c.theme === gameTheme,
  );
  const pairItems = pictureCharacters.filter(
    (c) => gameTheme === "all" || c.theme === gameTheme,
  );

  return (
    <>
      <PageHeading
        eyebrow="选一个，玩一玩"
        title="趣味游乐场"
        text="慢慢来，试几次都可以。"
        icon={GameController}
      />
      <button
        className="magic-entry"
        onClick={onMagic}
        aria-label="汉字积木魔法台"
      >
        <span aria-hidden="true">
          <b>木</b>
          <b>木</b>
          <MagicWand size={26} weight="duotone" />
        </span>
        <span>
          汉字积木魔法台
          <small>
            {discoveries
              ? "已收藏 " + discoveries + " 张奇遇发现卡"
              : "碰一碰，两个字会变成什么？"}
          </small>
        </span>
        <ArrowRight size={23} />
      </button>
      <div>
        <ThemeButtons
          label="选择练习主题"
          value={gameTheme}
          onChange={setGameTheme}
        />
      </div>
      <section className="worlds-list" aria-label="场景探险">
        {sceneIds.map((id) => {
          const scene = scenes[id],
            phase = sessions[id]?.phase ?? "intro";
          const label =
            phase === "intro"
              ? scene.startLabel
              : phase === "complete"
                ? scene.visitLabel
                : scene.resumeLabel;
          return (
            <button
              className="world-tile"
              key={id}
              aria-label={label}
              onClick={() => startPark(id)}
            >
              <img src={scene.background} alt="" />
              <strong>
                {scene.name}
                <ArrowRight size={19} />
              </strong>
              <span>{phase === "intro" ? scene.description : label}</span>
            </button>
          );
        })}
      </section>
      <div className="games-grid">
        {[
          {
            mode: "listen" as const,
            title: "听一听，找一找",
            text: "竖起小耳朵，找到听见的那个字。",
            icon: SpeakerHigh,
            color: "sage",
            example: practiceItems(gameItems, state)
              .map((c) => c.char)
              .join(" "),
          },
          {
            mode: "pair" as const,
            title: "给字找图片",
            text: pairItems.length
              ? "汉字和图片，谁和谁是一对？"
              : "这个主题适合用声音和生活中的动作来认识。",
            icon: Heart,
            color: "butter",
            example: "日 · 日出",
          },
        ].map((game) => (
          <article className={`game-card ${game.color}`} key={game.mode}>
            <game.icon size={42} weight="duotone" />
            <div className="game-preview" aria-hidden="true">
              {game.example}
            </div>
            <h2>{game.title}</h2>
            <p>{game.text}</p>
            <button
              className="button secondary"
              disabled={
                !practiceItems(
                  game.mode === "pair" ? pairItems : gameItems,
                  state,
                ).length
              }
              onClick={() =>
                start(
                  practiceItems(
                    game.mode === "pair" ? pairItems : gameItems,
                    state,
                  ),
                  game.mode,
                )
              }
            >
              {game.mode === "listen"
                ? "听声音，点字"
                : pairItems.length
                  ? "给字找图片"
                  : "这个主题用听音练习"}{" "}
              <ArrowRight size={20} />
            </button>
          </article>
        ))}
      </div>
      <div className="explore-note">
        <HandHeart size={28} />
        <div>
          <h3>不确定的时候，一起找答案</h3>
          <p>可以重听声音、再看图片。多一次相遇，就多一点熟悉。</p>
        </div>
      </div>
    </>
  );
}
