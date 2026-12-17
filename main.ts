// Proud Little Baker — one square picture, drawn entirely by this program.
// A tiny, earnest kitchen robot, dusted in flour, proudly hoists a hilariously
// lopsided sourdough loaf overhead like a trophy. One clear comic idea:
// the loaf is far too big and far too crooked, and the robot could not be
// prouder. Rendered with a small signed-distance-field painter (no assets,
// no dependencies) and written as a 1024x1024 PNG to /output/entry.png.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const W = 1024;
const H = 1024;
type RGB = [number, number, number];
const buf = new Float32Array(W * H * 3);

const hex = (s: string): RGB => [
  parseInt(s.slice(1, 3), 16),
  parseInt(s.slice(3, 5), 16),
  parseInt(s.slice(5, 7), 16),
];
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Palette: warm bakery cream, mint-teal robot, golden crust.
const C = {
  wallTop: hex("#fbe8c8"),
  wallBot: hex("#f3c48d"),
  arch: hex("#fff6df"),
  archEdge: hex("#e8a96b"),
  sun: hex("#ffd977"),
  floor: hex("#b96f3e"),
  floorDark: hex("#9a5527"),
  counter: hex("#d98e52"),
  ink: hex("#4a2c1a"),
  robot: hex("#7fd1c0"),
  robotDark: hex("#4ea893"),
  robotLight: hex("#b8ecdd"),
  cream: hex("#fffaf0"),
  apron: hex("#fff3da"),
  apronShade: hex("#f2d9ae"),
  cheek: hex("#ff9d8a"),
  crust: hex("#d98a3d"),
  crustLight: hex("#f2b25c"),
  crustDark: hex("#a85a1e"),
  score: hex("#ffe9c4"),
  flour: hex("#ffffff"),
  wood: hex("#8a4f26"),
  woodLight: hex("#a96a38"),
  red: hex("#e4573d"),
  teal: hex("#2e7f74"),
};

// Paint a shape given by a signed distance function (negative inside).
// colorFn receives the pixel position and the distance, so gradients and
// shading follow the form. feather widens the edge for soft shadows/glows.
type Dist = (x: number, y: number) => number;
type Paint = (x: number, y: number, d: number) => RGB;
function fill(
  dist: Dist,
  paint: Paint,
  box: [number, number, number, number],
  alpha = 1,
  feather = 1.4,
) {
  const pad = feather * 1.6 + 2;
  const x0 = Math.max(0, Math.floor(box[0] - pad));
  const y0 = Math.max(0, Math.floor(box[1] - pad));
  const x1 = Math.min(W - 1, Math.ceil(box[2] + pad));
  const y1 = Math.min(H - 1, Math.ceil(box[3] + pad));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = dist(x + 0.5, y + 0.5);
      const a = clamp01(0.5 - d / feather) * alpha;
      if (a <= 0) continue;
      const c = paint(x + 0.5, y + 0.5, d);
      const i = (y * W + x) * 3;
      buf[i] += (c[0] - buf[i]) * a;
      buf[i + 1] += (c[1] - buf[i + 1]) * a;
      buf[i + 2] += (c[2] - buf[i + 2]) * a;
    }
  }
}
const solid = (c: RGB): Paint => () => c;
// Vertical gradient between two stops over a y range.
const vgrad =
  (top: RGB, bot: RGB, y0: number, y1: number): Paint =>
  (_x, y) =>
    mix(top, bot, clamp01((y - y0) / (y1 - y0)));

// --- distance helpers -------------------------------------------------------
const circle =
  (cx: number, cy: number, r: number): Dist =>
  (x, y) =>
    Math.hypot(x - cx, y - cy) - r;
function ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0): Dist {
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const u = (dx * cs + dy * sn) / rx;
    const v = (-dx * sn + dy * cs) / ry;
    return (Math.hypot(u, v) - 1) * Math.min(rx, ry);
  };
}
function rrect(cx: number, cy: number, hw: number, hh: number, r: number, rot = 0): Dist {
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  return (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const px = Math.abs(dx * cs + dy * sn) - (hw - r);
    const py = Math.abs(-dx * sn + dy * cs) - (hh - r);
    const ax = Math.max(px, 0);
    const ay = Math.max(py, 0);
    return Math.hypot(ax, ay) + Math.min(Math.max(px, py), 0) - r;
  };
}
function capsule(x1: number, y1: number, x2: number, y2: number, r: number): Dist {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  return (x, y) => {
    const t = clamp01(((x - x1) * vx + (y - y1) * vy) / len2);
    return Math.hypot(x - (x1 + vx * t), y - (y1 + vy * t)) - r;
  };
}
// Union of shapes: the loaf is built from overlapping ellipses so its
// silhouette leans, bulges and droops instead of sitting like a neat oval.
const union =
  (...ds: Dist[]): Dist =>
  (x, y) =>
    Math.min(...ds.map((d) => d(x, y)));
// Stroke along a shape's edge (used for outlines and scoring slashes).
const stroke = (d: Dist, w: number): Dist => (x, y) => Math.abs(d(x, y)) - w / 2;

// Deterministic RNG for flour speckles (same picture every run).
let seed = 20261217;
const rnd = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};

// --- background: warm wall, glowing arch, wooden counter --------------------
fill(() => -1, vgrad(C.wallTop, C.wallBot, 0, H), [0, 0, W, H]);
// Soft halo behind the heroes so the silhouette pops at thumbnail size.
fill(circle(512, 430, 430), solid(C.arch), [60, 0, 964, 880], 0.55, 160);
// Arched bakery window.
const archShape = union(
  rrect(512, 470, 360, 360, 40),
  ellipse(512, 210, 360, 210),
);
fill(archShape, vgrad(C.arch, hex("#ffe3b3"), 0, 830), [140, -10, 884, 840]);
fill(stroke(archShape, 10), solid(C.archEdge), [140, -10, 884, 840], 0.8);
// Morning sun peeking in, top-left of the arch.
fill(circle(300, 215, 62), solid(C.sun), [230, 145, 370, 285], 0.95, 30);
fill(circle(300, 215, 46), solid(hex("#ffe9a8")), [250, 165, 350, 265]);
// Counter the robot stands on.
fill(rrect(512, 905, 560, 130, 24), vgrad(C.counter, C.floor, 800, 1024), [0, 790, W, H]);
fill(rrect(512, 812, 560, 16, 8), solid(C.floorDark), [0, 790, W, 835], 0.55);
// Grounding shadow under robot + loaf.
fill(ellipse(500, 838, 330, 42), solid(hex("#7c421c")), [150, 780, 860, 890], 0.35, 36);

// --- the lopsided loaf, hoisted like a trophy -------------------------------
// Built from a leaning stack: a wide base, a tall off-centre hump, a drooping
// snout on the right and a small knob — nothing lines up, on purpose.
const loaf = union(
  ellipse(665, 405, 245, 150, -0.16), // wide leaning base
  ellipse(590, 285, 150, 145, -0.28), // tall hump, shifted left
  ellipse(845, 330, 118, 82, 0.5), // drooping snout, right
  ellipse(520, 215, 78, 66, -0.4), // little knob on top
  ellipse(760, 470, 150, 92, -0.1), // sagging belly
);
const loafBox: [number, number, number, number] = [400, 120, 990, 590];
// Crust: light from upper-left, deep toast toward the bottom-right.
fill(
  loaf,
  (x, y) => {
    const t = clamp01((x - 430) / 560) * 0.45 + clamp01((y - 150) / 430) * 0.55;
    return mix(C.crustLight, C.crustDark, t);
  },
  loafBox,
);
// Warm mid-tone so the form reads round, not flat.
fill(ellipse(640, 340, 230, 150, -0.2), solid(C.crust), loafBox, 0.45, 90);
fill(ellipse(585, 255, 120, 80, -0.35), solid(hex("#f7c877")), loafBox, 0.7, 60);
// Darker toasted underside where the little hands grip.
fill(ellipse(680, 520, 220, 70, -0.08), solid(C.crustDark), loafBox, 0.5, 55);
// Outline to lock the silhouette.
fill(stroke(loaf, 7), solid(hex("#7e4212")), loafBox, 0.85);
// The grigne: a crisp raised ear along the hump where the crust split.
for (let i = 0; i < 18; i++) {
  const t = i / 17;
  const gx = 478 + t * 235;
  const gy = 232 - Math.sin(t * Math.PI) * 62 + t * 46;
  fill(ellipse(gx, gy, 20, 11, -0.45 + t * 0.5), solid(hex("#f7c877")),
    [gx - 26, gy - 20, gx + 26, gy + 20], 0.9, 7);
}
// Scoring slashes: pale curved cuts following the lean of the loaf.
for (const [sx, sy, len, ang] of [
  [565, 258, 92, -0.62],
  [655, 328, 104, -0.56],
  [750, 398, 92, -0.5],
  [838, 326, 62, 0.3],
] as const) {
  const slash = capsule(
    sx - Math.cos(ang) * len * 0.5,
    sy - Math.sin(ang) * len * 0.5,
    sx + Math.cos(ang) * len * 0.5,
    sy + Math.sin(ang) * len * 0.5,
    13,
  );
  fill(slash, solid(C.score), [sx - len, sy - len, sx + len, sy + len], 0.95, 6);
  fill(
    capsule(sx - Math.cos(ang) * len * 0.5, sy - Math.sin(ang) * len * 0.5 + 12,
      sx + Math.cos(ang) * len * 0.5, sy + Math.sin(ang) * len * 0.5 + 12, 5),
    solid(C.crustDark),
    [sx - len, sy - len, sx + len, sy + len],
    0.5,
    5,
  );
}
// Flour dusted over the crust, heavier on the hump.
for (const [fx, fy, fr] of [
  [545, 205, 52], [620, 250, 40], [500, 300, 34], [700, 300, 30], [845, 285, 26],
] as const) {
  fill(ellipse(fx, fy, fr, fr * 0.55, -0.3), solid(C.flour), [fx - fr, fy - fr, fx + fr, fy + fr], 0.5, 26);
}
// Steam curls rising off the loaf, the middle one curling into a heart.
function steam(cx: number, cy: number, s: number) {
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const px = cx + Math.sin(t * Math.PI * 1.6) * 20 * s;
    const py = cy - t * 105 * s;
    const r = (7 + 9 * t) * s;
    fill(circle(px, py, r), solid(C.flour), [px - r - 4, py - r - 4, px + r + 4, py + r + 4], 0.34 * (1 - t * 0.55), 12);
  }
}
steam(540, 150, 0.9);
steam(700, 175, 1.05);
steam(845, 240, 0.8);
// A little steam heart above the hump: the baker's pride, made visible.
{
  const hx = 672;
  const hy = 92;
  const heart = union(
    circle(hx - 24, hy - 11, 27),
    circle(hx + 24, hy - 11, 27),
    rrect(hx, hy + 16, 27, 27, 9, Math.PI / 4),
  );
  fill(heart, solid(C.red), [hx - 45, hy - 35, hx + 45, hy + 48], 0.92, 4);
  fill(circle(hx - 14, hy - 14, 6), solid(C.flour), [hx - 22, hy - 22, hx - 6, hy - 6], 0.8, 4);
}

// --- the tiny robot ----------------------------------------------------------
// Arms first (behind the loaf's belly line, hands gripping underneath):
// both arms stretched up, elbows bent with effort.
fill(capsule(330, 640, 470, 520, 30), solid(C.robotDark), [290, 480, 520, 690]);
fill(capsule(470, 520, 560, 545, 27), solid(C.robot), [430, 480, 610, 590]);
fill(capsule(455, 650, 610, 560, 30), solid(C.robotDark), [420, 520, 660, 700]);
fill(capsule(610, 560, 720, 555, 27), solid(C.robot), [570, 510, 770, 600]);
// Mitten hands pressed under the loaf.
fill(ellipse(575, 548, 44, 30, -0.25), solid(C.robotLight), [520, 505, 630, 595]);
fill(ellipse(735, 552, 46, 30, 0.15), solid(C.robotLight), [680, 510, 790, 600]);
fill(stroke(ellipse(575, 548, 44, 30, -0.25), 5), solid(C.teal), [520, 505, 630, 595], 0.7);
fill(stroke(ellipse(735, 552, 46, 30, 0.15), 5), solid(C.teal), [680, 510, 790, 600], 0.7);

// Legs braced apart under the weight, big rounded feet.
fill(capsule(355, 770, 320, 822, 26), solid(C.robotDark), [285, 735, 395, 855]);
fill(capsule(450, 770, 492, 822, 26), solid(C.robotDark), [415, 735, 535, 855]);
fill(ellipse(305, 832, 58, 26), solid(C.teal), [240, 798, 372, 865]);
fill(ellipse(512, 832, 58, 26), solid(C.teal), [447, 798, 578, 865]);
fill(ellipse(290, 822, 30, 12), solid(C.robotLight), [255, 805, 330, 840], 0.7, 8);
fill(ellipse(497, 822, 30, 12), solid(C.robotLight), [462, 805, 537, 840], 0.7, 8);

// Body: a plump rounded barrel, chest puffed out with pride.
const body = rrect(402, 682, 118, 122, 62, -0.04);
fill(body, vgrad(C.robotLight, C.robot, 560, 810), [275, 550, 535, 815]);
fill(stroke(body, 6), solid(C.teal), [275, 550, 535, 815], 0.75);
// Belly light.
fill(ellipse(368, 660, 62, 88, -0.1), solid(C.cream), [300, 565, 440, 760], 0.35, 40);
// Apron, tied on crooked, with a pocket.
const apron = rrect(408, 712, 88, 92, 34, 0.05);
fill(apron, vgrad(C.apron, C.apronShade, 620, 810), [310, 610, 510, 815]);
fill(stroke(apron, 5), solid(hex("#d9b57e")), [310, 610, 510, 815], 0.9);
fill(rrect(408, 756, 46, 34, 12, 0.05), solid(C.apronShade), [355, 715, 465, 800], 0.8);
fill(stroke(rrect(408, 756, 46, 34, 12, 0.05), 4), solid(hex("#d9b57e")), [355, 715, 465, 800], 0.9);
// A tiny wooden spoon tucked in the pocket.
fill(capsule(438, 742, 466, 688, 7), solid(C.woodLight), [425, 675, 485, 755]);
fill(ellipse(470, 680, 15, 20, 0.5), solid(C.wood), [448, 655, 495, 708]);
// Red neckerchief knot at the throat.
fill(ellipse(402, 592, 34, 20), solid(C.red), [362, 565, 445, 620]);
fill(ellipse(428, 618, 16, 26, 0.4), solid(hex("#c7432c")), [405, 588, 455, 650]);

// Head: big, round and earnest — the charm lives here.
const head = ellipse(398, 452, 142, 126, -0.03);
fill(head, vgrad(C.robotLight, C.robot, 330, 580), [245, 315, 555, 590]);
fill(stroke(head, 6), solid(C.teal), [245, 315, 555, 590], 0.75);
// Ear knobs.
fill(circle(258, 462, 30), solid(C.robotDark), [222, 426, 295, 500]);
fill(circle(540, 452, 30), solid(C.robotDark), [503, 416, 577, 490]);
fill(circle(258, 462, 15), solid(C.sun), [240, 444, 278, 482]);
fill(circle(540, 452, 15), solid(C.sun), [522, 434, 560, 472]);
// Face screen: a soft cream panel the expression sits on.
const face = ellipse(402, 462, 108, 92, -0.02);
fill(face, vgrad(C.cream, hex("#ffe8c9"), 370, 560), [285, 360, 520, 565]);
fill(stroke(face, 5), solid(C.robotDark), [285, 360, 520, 565], 0.55);

// Eyes gazing up at the loaf: big, glossy, utterly devoted.
for (const ex of [356, 448]) {
  fill(ellipse(ex, 448, 27, 34), solid(C.ink), [ex - 32, 408, ex + 32, 490]);
  // Pupil drifted up-right, toward the bread.
  fill(circle(ex + 9, 434, 10), solid(hex("#5a3a22")), [ex - 4, 420, ex + 24, 450]);
  fill(circle(ex + 12, 430, 6.5), solid(C.flour), [ex + 2, 420, ex + 24, 442]);
  fill(circle(ex - 6, 462, 4), solid(C.flour), [ex - 12, 455, ex, 470], 0.85);
}
// Raised, hopeful brows.
fill(capsule(326, 402, 382, 390, 7), solid(C.ink), [315, 378, 395, 415]);
fill(capsule(420, 390, 476, 400, 7), solid(C.ink), [408, 378, 488, 415]);
// Open, delighted smile with a little tongue.
fill(ellipse(404, 512, 38, 30), solid(hex("#7c3325")), [360, 478, 450, 548]);
fill(ellipse(404, 528, 26, 15), solid(hex("#ff8f7a")), [372, 508, 438, 548]);
fill(rrect(404, 494, 34, 10, 5), solid(C.flour), [365, 480, 445, 510]);
// Rosy cheeks, one with a flour smudge across it.
fill(ellipse(308, 500, 30, 19, -0.2), solid(C.cheek), [272, 475, 348, 528], 0.85, 14);
fill(ellipse(498, 494, 30, 19, 0.2), solid(C.cheek), [462, 469, 534, 522], 0.85, 14);
fill(ellipse(316, 492, 26, 13, -0.5), solid(C.flour), [285, 470, 350, 518], 0.75, 12);
// Flour dusting: a white cap of it on the head, smears on the body.
fill(ellipse(360, 352, 74, 30, -0.25), solid(C.flour), [280, 315, 445, 390], 0.85, 20);
fill(ellipse(468, 372, 40, 20, 0.3), solid(C.flour), [422, 345, 515, 400], 0.7, 18);
fill(ellipse(330, 640, 30, 44, 0.3), solid(C.flour), [295, 590, 370, 695], 0.55, 22);
fill(ellipse(452, 700, 24, 36, -0.3), solid(C.flour), [422, 658, 485, 745], 0.45, 20);
// Flour handprints smeared across the apron: this loaf took work.
fill(ellipse(362, 690, 26, 20, -0.4), solid(C.flour), [330, 662, 398, 720], 0.8, 12);
fill(ellipse(448, 652, 20, 15, 0.4), solid(C.flour), [422, 630, 478, 678], 0.7, 12);

// Chef hat, tilted at a jaunty angle, one puff flopped over.
{
  const hat = union(
    ellipse(352, 300, 66, 58, -0.2),
    ellipse(428, 282, 74, 66, 0.1),
    ellipse(498, 312, 56, 48, 0.45),
    ellipse(300, 338, 44, 38, -0.5),
  );
  fill(hat, vgrad(C.flour, hex("#f3e2c8"), 210, 380), [245, 205, 565, 385]);
  fill(stroke(hat, 5), solid(hex("#e0c298")), [245, 205, 565, 385], 0.8);
  // Hat band, slightly askew like everything this baker touches.
  const band = rrect(402, 356, 118, 30, 14, -0.06);
  fill(band, vgrad(C.cream, C.apronShade, 325, 390), [278, 318, 530, 395]);
  fill(stroke(band, 5), solid(hex("#d9b57e")), [278, 318, 530, 395], 0.9);
  // Flour handprint on the band — evidence of effort.
  fill(circle(470, 356, 11), solid(C.flour), [455, 342, 488, 372], 0.9, 5);
  for (const [ox, oy] of [[-14, -14], [-5, -18], [5, -18], [14, -13]] as const) {
    fill(circle(470 + ox, 356 + oy, 5), solid(C.flour), [450, 330, 492, 365], 0.9, 4);
  }
}

// --- flour everywhere: poofs at the feet, motes in the air ------------------
for (const [px, py, pr] of [
  [268, 838, 46], [340, 852, 38], [545, 845, 42], [620, 855, 30], [185, 855, 30],
] as const) {
  fill(ellipse(px, py, pr, pr * 0.45), solid(C.flour), [px - pr, py - pr, px + pr, py + pr], 0.8, 20);
}
for (let i = 0; i < 130; i++) {
  const x = 120 + rnd() * 800;
  const y = 120 + rnd() * 680;
  const r = 1.6 + rnd() * 3.6;
  fill(circle(x, y, r), solid(C.flour), [x - 7, y - 7, x + 7, y + 7], 0.5, 3);
}
// A small mixing bowl and flour sack, kept low and quiet at the edges.
fill(union(ellipse(168, 798, 76, 42), rrect(168, 782, 76, 18, 10)), solid(C.teal), [85, 750, 255, 848]);
fill(ellipse(168, 776, 76, 20), solid(hex("#3f9c8d")), [88, 750, 252, 802]);
fill(ellipse(168, 773, 58, 14), solid(C.flour), [104, 754, 236, 796]);
fill(ellipse(168, 812, 44, 12), solid(hex("#2e7f74")), [118, 795, 220, 830], 0.8, 8);
fill(rrect(862, 796, 58, 60, 22, 0.06), vgrad(hex("#e8cf9f"), hex("#cda96a"), 736, 862), [798, 730, 928, 862]);
fill(rrect(862, 748, 50, 16, 8, 0.06), solid(hex("#b98f4e")), [806, 726, 920, 772]);
fill(ellipse(862, 736, 42, 15), solid(C.flour), [814, 716, 912, 758]);
fill(stroke(rrect(862, 796, 58, 60, 22, 0.06), 5), solid(hex("#a87f42")), [798, 730, 928, 862], 0.8);
// Wheat stalk printed on the sack.
fill(capsule(862, 838, 862, 786, 4), solid(hex("#a87f42")), [850, 778, 876, 846]);
for (const s of [-1, 1]) {
  fill(ellipse(862 + s * 13, 796, 13, 7, s * -0.7), solid(hex("#a87f42")), [838, 782, 890, 814]);
  fill(ellipse(862 + s * 13, 816, 13, 7, s * -0.7), solid(hex("#a87f42")), [838, 802, 890, 834]);
}

// --- wooden plaque: the punchline -------------------------------------------
// "MY FIRST LOAF!" in a chunky 5x7 bitmap font, carved-cream on wood.
const FONT: Record<string, string[]> = {
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
{
  const plaque = rrect(512, 930, 318, 58, 26);
  fill(ellipse(512, 992, 300, 26), solid(hex("#7c421c")), [200, 958, 830, 1024], 0.35, 24);
  fill(plaque, vgrad(C.woodLight, C.wood, 872, 992), [185, 865, 845, 998]);
  fill(stroke(plaque, 6), solid(hex("#5f3517")), [185, 865, 845, 998], 0.9);
  // Two little nails.
  fill(circle(238, 930, 8), solid(hex("#5f3517")), [226, 918, 252, 944]);
  fill(circle(786, 930, 8), solid(hex("#5f3517")), [774, 918, 800, 944]);
  const text = "MY FIRST LOAF!";
  const scale = 7;
  const cw = 6 * scale;
  const tw = text.length * cw - scale;
  const x0 = 512 - tw / 2;
  const y0 = 930 - (7 * scale) / 2;
  for (let i = 0; i < text.length; i++) {
    const glyph = FONT[text[i]];
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 5; gx++) {
        if (glyph[gy][gx] !== "1") continue;
        const px = x0 + i * cw + gx * scale;
        const py = y0 + gy * scale;
        // Carved shadow, then cream face.
        fill(rrect(px + scale / 2, py + scale / 2 + 3, scale / 2 + 0.6, scale / 2 + 0.6, 1.5),
          solid(hex("#5f3517")), [px - 2, py, px + scale + 2, py + scale + 6]);
        fill(rrect(px + scale / 2, py + scale / 2, scale / 2 + 0.6, scale / 2 + 0.6, 1.5),
          solid(C.score), [px - 2, py - 2, px + scale + 2, py + scale + 2]);
      }
    }
  }
}

// Gentle vignette to finish the frame.
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = (x - 512) / 512;
    const dy = (y - 512) / 512;
    const v = 1 - 0.13 * clamp01((dx * dx + dy * dy - 0.55) / 0.9);
    const i = (y * W + x) * 3;
    buf[i] *= v;
    buf[i + 1] *= v;
    buf[i + 2] *= v;
  }
}

// --- PNG encoder (truecolor, filter 0, zlib) ---------------------------------
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3;
    const o = y * (1 + W * 3) + 1 + x * 3;
    raw[o] = Math.max(0, Math.min(255, Math.round(buf[i])));
    raw[o + 1] = Math.max(0, Math.min(255, Math.round(buf[i + 1])));
    raw[o + 2] = Math.max(0, Math.min(255, Math.round(buf[i + 2])));
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // truecolor RGB
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);

const outPath = process.env.ENTRY_OUT ?? "/output/entry.png";
try {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, png);
} catch {
  mkdirSync("output", { recursive: true });
  writeFileSync("output/entry.png", png);
}
console.log(`wrote ${W}x${H} PNG, ${png.length} bytes`);
