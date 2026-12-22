import {
  accessories,
  type AccessoryId,
  type Outfit,
  type Slot,
} from "../../domain/garden";
import type { Fit, Joint } from "./rig";

type Rect = [x: number, y: number, width: number, height: number];

export type Sprite = {
  // draw 是相对挂点的位置，crop 是相对图集单格的取样范围。
  draw: Rect;
  crop?: Rect;
  clip?: string;
  spin?: [number, number];
};

type Attachment = {
  at: Joint;
  scale?: number;
  dyePack?: boolean;
  sprites: Sprite[];
};

const hat =
  (draw: Rect, clip?: string) =>
  (fit: Fit): Attachment => ({
    at: fit.brow,
    sprites: [{ draw, clip }],
  });
const prop =
  (draw: Rect) =>
  (fit: Fit): Attachment => ({
    at: fit.grip,
    sprites: [{ draw }],
  });

// 角色和图标共用一份配饰目录。每件装备只定义自身的局部坐标与分件。
const mounts: Record<AccessoryId, (fit: Fit) => Attachment> = {
  straw: hat(
    [-133, -145, 266, 236],
    "M-134 -133H134V69L85 62Q69 4 0 2Q-69 4 -85 62H-134Z",
  ),
  beret: hat([-107, -134, 212, 194]),
  chef: hat([-107, -143, 214, 197]),
  crown: hat([-82, -99, 164, 164]),
  wreath: hat([-106, -117, 212, 212]),
  flower: ({ pin }) => ({
    at: [...pin, 0],
    sprites: [{ draw: [-33, -33, 66, 66] }],
  }),
  bow: ({ collar }) => ({
    at: collar,
    sprites: [{ draw: [-62, -43, 124, 124] }],
  }),
  scarf: ({ collar }) => ({
    at: collar,
    sprites: [{ draw: [-91, -36, 182, 168] }],
  }),
  cape: ({ collar, coat: [width, height] }) => ({
    at: collar,
    sprites: [
      { draw: [-width / 2, -21, width, height], crop: [0, 40, 313.5, 237] },
    ],
  }),
  bag: ({ star: [x, y, size, angle] }) => ({
    at: [x, y, angle],
    scale: size / 100,
    dyePack: true,
    sprites: [
      {
        draw: [-50, -50, 100, 100],
        crop: [109, 91, 100, 100],
        clip: "M0 -46L17 -16L49 -10L26 14L29 46L0 31L-29 46L-26 13L-48 -10L-17 -16Z",
      },
    ],
  }),
  lens: prop([-113, -172, 226, 226]),
  wand: prop([-121, -188, 242, 242]),
  pinwheel: ({ grip }) => ({
    at: grip,
    sprites: [
      { draw: [-11, -117, 22, 157], crop: [142, 195, 30, 106] },
      {
        draw: [-82, -198, 164, 138],
        crop: [45, 10, 226, 190],
        clip: "M-83 -200H83V-58H10V-86Q-1 -72 -14 -67V-58H-83Z",
        spin: [0, -120],
      },
    ],
  }),
  umbrella: ({ grip: [x, y], umbrella: [angle, scale] }) => ({
    at: [x, y, angle],
    scale,
    sprites: [
      { draw: [-10, -224, 20, 210], crop: [143, 174, 30, 44] },
      { draw: [-53, -38, 76, 103], crop: [90, 178, 96, 125] },
      { draw: [-151, -362, 302, 169], crop: [0, 0, 313.5, 175] },
    ],
  }),
};

export function mount(outfit: Outfit, slot: Slot, fit: Fit) {
  const item = accessories.find(
    (a) => a.slot === slot && a.id === outfit[slot],
  );
  if (item) return { item, ...mounts[item.id](fit) };
}
