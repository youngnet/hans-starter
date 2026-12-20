import type { CharacterData } from "../types";
import { characters } from "../data/content";

const ids = new Map(characters.map((c) => [c.char, c.id]));
const colors: Record<string, string> = {
  白: "#fffcf4",
  黑: "#2a2c30",
  红: "#db4534",
  黄: "#ffd240",
  蓝: "#4188ca",
  绿: "#5ca24f",
};

function picture(letter: string, x: number, y: number, size: number) {
  return (
    <image
      href={"/assets/pictures/" + ids.get(letter) + ".webp"}
      width={size}
      height={size}
      x={x}
      y={y}
    />
  );
}

// 数量和相对位置用确定的坐标排版，避免把画错的数量教给孩子。
function apples(n: number, columns: number, size: number) {
  return Array.from({ length: n }, (_, i) => (
    <g key={i}>
      {picture(
        "苹",
        (i % columns) * size,
        Math.floor(i / columns) * size,
        size,
      )}
    </g>
  ));
}
function comparison(letter: string) {
  if (colors[letter])
    return (
      <g>
        <path
          d="M29 60 Q52 17 107 29 Q184 12 205 52 Q245 92 176 116 Q128 136 56 111 Q7 103 29 60"
          stroke="#c7bda4"
          strokeWidth="2"
          fill={colors[letter]}
        />
        <path
          d="M57 54 Q75 40 112 43"
          stroke="#fff"
          strokeOpacity=".42"
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
        />
      </g>
    );
  if ("上下".includes(letter))
    return (
      <>
        {picture("桌", 58, 18, 124)}
        {picture("球", 100, letter === "上" ? 2 : 102, 40)}
      </>
    );
  if ("左右".includes(letter))
    return (
      <g
        transform={letter === "左" ? "translate(240 0) scale(-1 1)" : undefined}
      >
        {picture("兔", 6, 22, 110)}
        <path
          d="M122 78 H215 L183 46 M215 78 L183 110"
          stroke="#428264"
          strokeWidth="14"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    );
  if ("里外".includes(letter))
    return (
      <>
        <ellipse
          cx="86"
          cy="78"
          rx="68"
          ry="59"
          stroke="#608957"
          strokeWidth="5"
          fill="#faf6df"
        />
        {picture("兔", letter === "里" ? 50 : 163, 38, 74)}
      </>
    );
  if ("前后".includes(letter))
    return (
      <>
        <path
          d="M17 132 H219 L208 123"
          fill="none"
          stroke="#8fa07b"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <g opacity={letter === "后" ? 1 : 0.35}>{picture("鸭", 6, 33, 90)}</g>
        <g opacity={letter === "前" ? 1 : 0.35}>{picture("鸭", 132, 33, 90)}</g>
      </>
    );
  if ("远近".includes(letter))
    return (
      <>
        <path
          d="M105 12L20 135 M122 12L216 135"
          stroke="#d8b881"
          strokeWidth="4"
        />
        <g opacity={letter === "远" ? 1 : 0.3}>{picture("兔", 110, 2, 44)}</g>
        <g opacity={letter === "近" ? 1 : 0.3}>{picture("兔", 39, 37, 108)}</g>
      </>
    );
  if ("长短".includes(letter))
    return [180, 90].map((width, i) => (
      <image
        key={i}
        href="/assets/pictures/chang-long.webp"
        x="22"
        y={i * 68}
        width={width}
        height="76"
        preserveAspectRatio="none"
        opacity={letter === "长短"[i] ? 1 : 0.25}
      />
    ));
  const pair = ["大小", "多少", "高低", "快慢", "轻重", "软硬"].find((s) =>
    s.includes(letter),
  );
  if (!pair) return null;
  return [0, 1].map((i) => {
    const size = i ? 48 : 94;
    return (
      <g
        key={i}
        transform={"translate(" + i * 120 + " 0)"}
        opacity={pair[i] === letter ? 1 : 0.35}
      >
        <rect
          x="4"
          y="7"
          width="112"
          height="130"
          rx="22"
          stroke="#6d9666"
          strokeWidth={pair[i] === letter ? 4 : 1}
          fill="white"
        />
        {pair === "大小" ? (
          picture("球", 60 - size / 2, 74 - size / 2, size)
        ) : pair === "多少" ? (
          <g transform="translate(9 40)">{apples(i ? 2 : 6, 3, 34)}</g>
        ) : pair === "高低" ? (
          Array.from({ length: i ? 2 : 4 }, (_, j) => (
            <g key={j}>{picture("硬", 44, 97 - j * 27, 32)}</g>
          ))
        ) : (
          picture(
            (pair === "快慢" ? "跑龟" : pair === "软硬" ? "巾硬" : "轻重")[i],
            12,
            24,
            96,
          )
        )}
      </g>
    );
  });
}

export function CharacterPicture({ item }: { item: CharacterData }) {
  const n = "一二三四五六七八九十".indexOf(item.char) + 1;
  const contrast = item.theme === "opposites" ? comparison(item.char) : null;
  const viewBox = n
    ? "0 0 " + Math.min(n, 5) * 48 + " " + (n > 5 ? 96 : 48)
    : contrast
      ? "0 0 240 145"
      : "0 0 256 256";
  return (
    <svg
      className="concept-picture shared-character-picture"
      viewBox={viewBox}
      aria-hidden="true"
    >
      {n ? apples(n, 5, 48) : (contrast ?? picture(item.char, 0, 0, 256))}
    </svg>
  );
}
