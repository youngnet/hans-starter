import {
  ArrowLeft,
  ArrowsClockwise,
  Check,
  Pause,
  SpeakerHigh,
  SpeakerSlash,
} from "@phosphor-icons/react";
import { useRabbitHelp } from "../../activities/useRabbitHelp";
import { byId } from "../../domain/curriculum";
import type { Cue } from "../../media/audioEngine";
import { Sprite } from "./IslandPanels";
import { voice, wordTrack, type PondState } from "./island";
import { pond as cards } from "./progress";
import "./pond.css";

type Props = {
  state: PondState;
  update: (next: PondState) => void;
  paused: boolean;
  audible: boolean;
  pinyin: boolean;
  speak: (...tracks: string[]) => void;
  effect: (cue: Cue) => void;
  leave: () => void;
  restart: () => void;
  suspend: () => void;
};

type Card = keyof typeof cards;

function read(card: Card) {
  const { id, word } = cards[card];
  return wordTrack(id, word);
}

export function SunPond({
  state,
  update,
  paused,
  audible,
  pinyin,
  speak,
  effect,
  leave,
  restart,
  suspend,
}: Props) {
  const { sun, water, ripples } = state;
  const complete = sun && water;
  const next = sun ? "water" : "sun";
  const help = useRabbitHelp({
    active: !paused && !complete,
    action: complete ? "done" : sun ? "sun" : water ? "water" : "start",
    onHelp(level) {
      if (level === 2) speak(read(next));
    },
  });

  function activate(card: Card) {
    if (paused) return;
    help.reset();
    const tracks = [read(card)];
    if (!complete && (card === "sun" ? water : sun))
      tracks.push(voice("reflection"));
    else if (card === "sun" && !sun) tracks.push(voice("sunrise"));
    speak(...tracks);
    effect(card === "water" ? "water" : "done");
    update({
      ...state,
      [card]: true,
      ripples: card === "water" ? ripples + 1 : ripples,
    });
  }

  function tile(card: Card) {
    const { id, word } = cards[card];
    const { char, pinyin: spelling } = byId.get(id)!;
    const level = !complete && next === card ? help.level : 0;
    return (
      <button
        className={"pond-card " + card + (level > 1 ? " rabbit-point" : "")}
        aria-label={char + "，" + word}
        aria-pressed={state[card]}
        data-help={level}
        onClick={() => activate(card)}
      >
        {card === "sun" ? <Sprite tile={30} /> : <Sprite tile={49} />}
        <span>
          {pinyin && <small>{spelling}</small>}
          {char}
        </span>
        {state[card] && <Check size={21} weight="bold" aria-hidden />}
      </button>
    );
  }

  return (
    <section
      className="isle-hud pond"
      aria-label="水中的太阳"
      inert={paused}
      onKeyDown={(event) => {
        if (event.key === "Escape") suspend();
      }}
    >
      <header className="isle-top">
        <button className="isle-pad" aria-label="回到星灯岛" onClick={leave}>
          <ArrowLeft size={25} weight="bold" />
        </button>
        <button
          className="isle-name"
          aria-label="听玩法"
          onClick={() => {
            if (complete) speak(voice("reflection"));
            else if (audible) speak(voice("pond"));
            else help.request();
          }}
        >
          水中的太阳
          {audible ? (
            <SpeakerHigh size={18} weight="fill" />
          ) : (
            <SpeakerSlash size={18} />
          )}
        </button>
        <button
          className="isle-pad"
          aria-label="再玩一次"
          onClick={() => {
            help.reset();
            restart();
          }}
        >
          <ArrowsClockwise size={25} weight="bold" />
        </button>
        <button className="isle-pad" aria-label="暂停" onClick={suspend}>
          <Pause size={24} weight="fill" />
        </button>
      </header>
      {complete && (
        <button
          className={"pond-reflection" + (ripples === 1 ? " rabbit-point" : "")}
          aria-label="点点水中的太阳"
          onClick={() => {
            if (paused) return;
            update({ ...state, ripples: ripples + 1 });
            effect("water");
          }}
        />
      )}
      <div className="pond-words">
        {tile("sun")}
        {tile("water")}
      </div>
    </section>
  );
}
