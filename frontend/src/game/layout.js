// Where every snowman piece starts and where it belongs, for a given screen size.

// Offsets from the snowman's base point and radius, in units of `base`
const PIECES = [
  { type: "snowball-base", img: "/snowball.webp", dx: 0, dy: 0, r: 0.13, z: 1 },
  { type: "snowball-middle", img: "/snowball.webp", dx: 0, dy: -0.16, r: 0.1, z: 2 },
  { type: "snowball-head", img: "/snowball.webp", dx: 0, dy: -0.29, r: 0.075, z: 4 },
  { type: "carrot", img: "/carrot.webp", dx: 0.01, dy: -0.28, r: 0.05, z: 7 },
  { type: "eyes", img: "/eyes.webp", dx: 0, dy: -0.31, r: 0.06, z: 6 },
  { type: "mouth", img: "/mouth.webp", dx: 0, dy: -0.26, r: 0.05, z: 6 },
  { type: "hat", img: "/hat.webp", dx: 0, dy: -0.38, r: 0.09, z: 6 },
  { type: "hand-left", img: "/hand-left.webp", dx: -0.13, dy: -0.16, r: 0.08, z: 1 },
  { type: "hand-right", img: "/hand-right.webp", dx: 0.13, dy: -0.16, r: 0.08, z: 1 },
  { type: "scarf", img: "/scarf.svg", dx: 0, dy: -0.195, r: 0.09, z: 5 },
];

export const TOTAL_PIECES = PIECES.length;

// Portrait: pieces wait in these rows between the score and the snowman
const PORTRAIT_ROWS = [
  ["snowball-base", "snowball-middle", "snowball-head"],
  ["hat", "scarf", "hand-left", "hand-right"],
  ["carrot", "eyes", "mouth"],
];
const HUD_HEIGHT = 72;
const ROW_GAP = 8;
const BOTTOM_MARGIN = 16;
const SIDE_MARGIN = 16;

function portraitHomes(width, base) {
  const radius = Object.fromEntries(PIECES.map((p) => [p.type, p.r * base]));
  const homes = {};
  let top = HUD_HEIGHT;
  for (const row of PORTRAIT_ROWS) {
    const rowRadius = Math.max(...row.map((type) => radius[type]));
    const free = width - row.reduce((sum, type) => sum + 2 * radius[type], 0);
    const gap = free / (row.length + 1);
    let x = gap;
    for (const type of row) {
      homes[type] = { x: x + radius[type], y: top + rowRadius };
      x += 2 * radius[type] + gap;
    }
    top += 2 * rowRadius + ROW_GAP;
  }
  return homes;
}

// Landscape: pieces wait in columns beside the snowman, without overlapping,
// so a pinch always picks up the piece it is on
function landscapeHomes(width, height, base) {
  const radius = Object.fromEntries(PIECES.map((p) => [p.type, p.r * base]));
  const homes = {};
  const [snowballs, large, small] = PORTRAIT_ROWS;
  const place = (types, x) => {
    const free = height - types.reduce((sum, type) => sum + 2 * radius[type], 0);
    const gap = free / (types.length + 1);
    let y = gap;
    for (const type of types) {
      homes[type] = { x, y: y + radius[type] };
      y += 2 * radius[type] + gap;
    }
  };
  const outer = width - SIDE_MARGIN - radius.hat;
  place(snowballs, SIDE_MARGIN + radius["snowball-base"]);
  place(large, outer);
  place(small, outer - radius.hat - SIDE_MARGIN - radius.eyes);
  return homes;
}

export function getLayout(width, height) {
  const portrait = height > width;
  // Portrait stacks the rows (0.26 + 0.18 + 0.12) on top of the snowman (0.60)
  const base = portrait
    ? Math.min(width * 1.2, (height - HUD_HEIGHT - 3 * ROW_GAP - BOTTOM_MARGIN) / 1.16)
    : Math.min(width, height);
  const baseY = portrait ? height - BOTTOM_MARGIN - base * 0.13 : height - base * 0.2;
  const homes = portrait ? portraitHomes(width, base) : landscapeHomes(width, height, base);

  return {
    // How close to its place a piece must be dropped
    dropDistance: Math.min(150, base * 0.2),
    pieces: PIECES.map((p) => ({
      type: p.type,
      img: p.img,
      r: p.r * base,
      z: p.z,
      home: homes[p.type],
      target: { x: width / 2 + p.dx * base, y: baseY + p.dy * base },
    })),
  };
}
