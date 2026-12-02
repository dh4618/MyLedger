// Pixel art: the creatures, and the app's own glyphs below.
//
// A sprite is a palette plus one string per row, where a character indexes the palette and
// '.' is transparent. The creatures are drawn in the Hatchery-iOS repository's art/ — a PNG
// per animation, fox/adult/fox_adult_blink.png — and its scripts/make-sprites.py writes them
// here as data, into creatureArt.js, for the native apps and this one alike. Data rather than
// images, so a creature costs a few KB, renders crisp at any size through <Pixel>, and the
// rules can measure it (where the heart goes, what a tap lands on).
//
// Each creature has named animations — an egg's idle and wobble; everyone else's idle, blink
// and pet — and the three frames this app draws are read from them:
//
//   rows   idle      · an egg: still
//   alt    blink     · an egg: the first wobble, nudged a pixel one way
//   happy  pet: ^^ and a blush · an egg: the second wobble, the other way
//
// Three properties of the drawings are load-bearing, and the script checks all three:
//
//   - One canvas size for everything. A stage's frames stack exactly, which is what lets
//     the blink be one sprite drawn over another rather than a swap, and it keeps the
//     stages at their true relative sizes: a kid is smaller than an adult because it is
//     drawn smaller, not because <Pixel> was told a number.
//   - Bottom-aligned. Every creature stands on the canvas's last row, so a sprite placed
//     in the room stands on the floor whatever shape it is.
//   - Every pixel solid or clear. The frog's eyes, the cat's muzzle and Inky's page are
//     white paint, not holes, and only a real alpha channel says which is which.

import { CREATURES, SPECIES_TIERS, SPECIES_FROM as ART_FROM } from './creatureArt.js';

// Each pet's rarity, as the art lists it: { species: 'common' | 'rare' | 'legendary' }.
export { SPECIES_TIERS };

// Which pets come from a hidden achievement instead of a store egg, as the art says. The
// browser suites can stand in a map of their own while the dev server runs — every pet drawn
// so far comes from store eggs, so without one there would be nothing to see — and nothing
// else can: a production build reads the art's and only the art's.
const testFrom = typeof window !== 'undefined' && import.meta.env && import.meta.env.DEV ? window.__hatcheryFrom : null;
export const SPECIES_FROM = testFrom && typeof testFrom === 'object' ? testFrom : ART_FROM;

export const PIXEL_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

const first = (frames) => (frames && frames.length ? frames[0] : undefined);

const toSprite = ({ w, h, palette, animations }) => ({
  w,
  h,
  palette,
  animations,
  rows: first(animations.idle),
  alt: first(animations.blink) || first(animations.wobble),
  happy: first(animations.pet) || (animations.wobble && animations.wobble[1]),
});

export const SPRITES = Object.fromEntries(Object.entries(CREATURES).map(([species, stages]) => [
  species,
  Object.fromEntries(Object.entries(stages).map(([stage, sprite]) => [stage, toSprite(sprite)])),
]));

export const SPECIES_IDS = Object.keys(SPRITES);
export const STAGES = ['egg', 'kid', 'young', 'adult'];

// Shown before a generic egg is opened, and as the app's face before anything is
// hatched. Deliberately the plainest of the four eggs so it reads as "unknown".
export const MYSTERY_EGG = SPRITES.inky.egg;

export const spriteFor = (species, stage) => {
  const s = SPRITES[species];
  if (!s) return MYSTERY_EGG;
  return s[stage] || s.egg;
};

// A pet not yet discovered: its shape in one flat colour — whatever it is drawn in — so the
// collection can show what there is to find without giving away how it looks.
export const silhouette = (sprite) => (sprite ? { ...sprite, palette: sprite.palette.map(() => 'currentColor') } : sprite);

// Whether a sprite has a second frame at all. The furniture below does not, and the
// room asks before it stacks one.
export const hasAltFrame = (sprite) => !!(sprite && sprite.alt);

// The drawn pixels of a frame, ignoring any transparent margin. Cheap next to
// building the rects, which already walks every cell.
export function contentBox(rows, w, h) {
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] === '.') continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  });
  if (x1 < 0) return { x: 0, y: 0, w, h };     // nothing drawn
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// Where a heart appears when you pet a creature: the middle of the top of it, in the
// sprite's own pixels.
//
// Derived from the drawing rather than written down. This was a table of sixteen
// hand-measured pairs in room.js — one per species and stage — which meant four more
// measurements for every creature ever added, and nothing at all to catch a wrong
// one. Every single entry in that table is reproduced exactly by these two lines:
// the top of a creature's head is the topmost row it draws on, and the middle of it
// is the middle of what it draws. So a fifth species gets this for nothing.
//
// Always measured from the still frame. A blink or a happy face differs around the
// eyes, and anchoring to whichever frame is showing would make the heart twitch.
// Whole pixels, both of them. A creature an even number of pixels wide has its centre
// between two of them, and a heart placed on that half pixel is drawn across a pixel
// boundary — at x3 that is a 1.5px edge, and the browser smears the one thing in this
// app that must never be smeared. Rounding puts it half a pixel right of centre on
// those, which is what the hand-measured table did too, and is not something you can
// see on a shape seven pixels across.
export function headAnchor(sprite) {
  const box = contentBox(sprite.rows, sprite.w, sprite.h);
  return { x: Math.round(box.x + (box.w - 1) / 2), y: box.y };
}

/* ===========================================================================
   Furniture: the app's own pixel art, drawn here rather than extracted.

   The creatures above carry their own colours because they are artwork — recolouring
   a fox would wreck it. These are the opposite: UI parts, which have to sit inside
   four palettes without looking pasted on. So their palettes are CSS, not hex, and
   one sprite serves every theme. <Pixel> renders a non-hex entry as a style rather
   than an attribute, which is what makes var() and color-mix() work here.

   `currentColor` is the useful one: a star put inside an element with
   `color: var(--accent)` comes out in that theme's accent, and the same sprite in
   the header, the panel and mid-flight needs no variants.
   =========================================================================== */

// The five-pointed star that stands for a completed task, wherever stars are shown.
//
// Solid, after a version with a pale highlight through the upper arm: a highlight on
// a nine-pixel shape is two or three pixels, and mixed light enough to read as light
// it was indistinguishable from the background — the star looked notched rather than
// lit. A silhouette this small wants no shading at all.
export const PIXEL_STAR = {
  w: 9, h: 9,
  palette: ['currentColor'],
  rows: [
    '....0....',
    '...000...',
    '...000...',
    '000000000',
    '.0000000.',
    '..00000..',
    '..00.00..',
    '.00...00.',
    '.0.....0.',
  ],
};

// The same star at a size where 9 pixels wide would have to be drawn at a fraction of
// a pixel. Sprites are scaled by whole numbers on purpose — a 9-wide sprite at 14px
// renders some of its pixels 1px and some 2px, which on a shape this small is visible
// as a lopsided star. 7 wide at 2x fits the 14px slots in the header and the price
// button exactly, so it gets its own drawing rather than a bad scale of the other.
export const PIXEL_STAR_SMALL = {
  w: 7, h: 7,
  palette: ['currentColor'],
  rows: [
    '...0...',
    '..000..',
    '0000000',
    '.00000.',
    '..000..',
    '.00.00.',
    '.0...0.',
  ],
};

// A pet's rarity, as one to three of these: one for Common, two for Rare, three for
// Legendary. A four-pointed twinkle rather than the star, which already means "a task
// done" everywhere it appears — a rarity drawn as stars would read as a price.
export const PIXEL_SPARKLE = {
  w: 7, h: 7,
  palette: ['currentColor'],
  rows: [
    '...0...',
    '...0...',
    '..000..',
    '0000000',
    '..000..',
    '...0...',
    '...0...',
  ],
};

// The all-done bonus: a chest, shut until it is collected, then open. One colour, like the
// star: a gap for the seam under the lid and a notch for the lock, so it reads as a chest
// in whatever colour it is drawn in.
export const PIXEL_CHEST = {
  w: 12, h: 10,
  palette: ['currentColor'],
  rows: [
    '..00000000..',
    '.0000000000.',
    '000000000000',
    '000000000000',
    '............',
    '00000..00000',
    '00000..00000',
    '000000000000',
    '000000000000',
    '000000000000',
  ],
};
export const PIXEL_CHEST_OPEN = {
  w: 12, h: 10,
  palette: ['currentColor'],
  rows: [
    '.0000000000.',
    '000000000000',
    '............',
    '............',
    '000000000000',
    '0..........0',
    '000000000000',
    '000000000000',
    '000000000000',
    '000000000000',
  ],
};

// "+1", drawn rather than typeset: a 13px mono glyph beside a 9px sprite looked like
// a label stuck to the art. This is the same material as the star it rides with.
export const PIXEL_PLUS_ONE = {
  w: 7, h: 5,
  palette: ['currentColor'],
  rows: [
    '.....0.',
    '.0..00.',
    '000..0.',
    '.0...0.',
    '....000',
  ],
};

