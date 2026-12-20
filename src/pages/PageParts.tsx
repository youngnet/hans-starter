import {
  ArrowRight,
  Bird,
  BowlFood,
  CloudSun,
  HandHeart,
  House,
  Leaf,
  PersonSimpleRun,
  Tree,
  Users,
  NumberCircleOne,
  ArrowsOut,
} from "@phosphor-icons/react";
import type { LearningState, ThemeData, ThemeId } from "../types";
import { themes } from "../data/content";
const themeIcons = {
  park: Tree,
  animals: Bird,
  body: HandHeart,
  family: Users,
  numbers: NumberCircleOne,
  weather: CloudSun,
  food: BowlFood,
  home: House,
  actions: PersonSimpleRun,
  opposites: ArrowsOut,
};

export function ThemeCards({
  onChoose,
  state,
  items = themes,
}: {
  onChoose: (theme: ThemeData) => void;
  state: LearningState;
  items?: ThemeData[];
}) {
  return (
    <div className="theme-grid">
      {items.map((theme) => {
        const Icon = themeIcons[theme.id];
        const seen = theme.characters.filter((id) => state.progress[id]).length;
        return (
          <button
            className={`theme-card theme-${theme.id}`}
            key={theme.id}
            onClick={() => onChoose(theme)}
          >
            <ThemeVisual theme={theme} />
            <div className="theme-card-content">
              <span className="theme-icon" style={{ color: theme.color }}>
                <Icon size={22} />
              </span>
              <div>
                <h3>{theme.name}</h3>
                <p>{theme.subtitle}</p>
                <span className="theme-meta">
                  {theme.characters.length} 个汉字朋友
                  {seen > 0 && ` · 已见过 ${seen} 个`}
                </span>
              </div>
              <ArrowRight size={20} className="theme-arrow" />
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function ThemeVisual({
  theme,
  dialog = false,
}: {
  theme: ThemeData;
  dialog?: boolean;
}) {
  return (
    <div
      className={dialog ? "theme-dialog-image" : "theme-art"}
      aria-hidden="true"
    >
      <img src={themeArtwork(theme.id)} alt="" loading="lazy" />
    </div>
  );
}

export function themeArtwork(id: ThemeId) {
  return ["park", "animals", "body"].includes(id)
    ? "/assets/" + id + ".jpg"
    : "/assets/garden/" + id + ".webp";
}

export function ThemeButtons({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ThemeId | "all";
  onChange: (value: ThemeId | "all") => void;
}) {
  return (
    <div className="game-themes" role="group" aria-label={label}>
      <button aria-pressed={value === "all"} onClick={() => onChange("all")}>
        全部主题
      </button>
      {themes.map((theme) => {
        const Icon = themeIcons[theme.id];
        return (
          <button
            key={theme.id}
            aria-pressed={value === theme.id}
            onClick={() => onChange(theme.id)}
          >
            <Icon size={21} weight="duotone" />
            {theme.name}
          </button>
        );
      })}
    </div>
  );
}

export function PageHeading({
  eyebrow,
  title,
  text,
  icon: Icon,
}: {
  eyebrow: string;
  title: string;
  text: string;
  icon: typeof Leaf;
}) {
  return (
    <div className="page-heading">
      <span className="eyebrow">
        <Icon size={17} /> {eyebrow}
      </span>
      <h1>{title}</h1>
      <p>{text}</p>
    </div>
  );
}
