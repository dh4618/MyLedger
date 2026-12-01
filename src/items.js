// What can be in the room, what each thing costs, and where each thing goes.
//
// This file is the catalogue and nothing else: no art, no React, no save. That is
// deliberate, and it is the reason it exists apart from room.js — game.js has to
// know an item's price to charge for it, and game.js is read by a pure node test
// suite that cannot load a PNG. So the numbers live here and the pictures live next
// door, joined by the `art` keys below.
//
// Adding to the room should be a data change. A new wallpaper, a second nest, a
// lamp in the corner: an entry here, a picture in the Hatchery-iOS art/room, a name in strings.js.
// Nothing in HatcheryPanel.jsx or theme.css should need touching, and if it does,
// something that belongs in this file has leaked into them.

// The room's own measurements. Base pixels on the canvas the art was drawn for; a
// whole-number scale (--s) turns them into screen pixels, which is what keeps the
// art crisp. See theme.css.
export const ROOM = {
  base: { w: 128, h: 72 },
  tileWidth: 32,
  floorTopY: 46,
  // How big a creature is, which is the unit the floor is measured in: how much of
  // it a pet takes up, and how far apart two of them have to stand.
  sprite: 24,
  // The two depths the pets who are not on show stand at: the top of the sprite's box.
  // The back row's feet land well behind the rug's far edge, the front row's just in
  // front of where the one on show stands (41) — and both inside the room, walk and
  // hop included.
  lanes: { back: 33, front: 44 },
};

// Back to front. One table, because "what is in front of what" is a fact about the
// room rather than about whichever component happens to draw a piece — these used
// to be loose numbers in the panel's JSX and in theme.css, which is exactly how an
// accessory ends up painted over a pet.
//
// Pets get `pets` plus a seeded nudge, so a crowd overlaps by how far down the room
// each one stands. The gap above `pets` is room for that.
export const LAYER = {
  floor: 1,          // a rug, a cushion: flat on the floor, everything walks over it
  furnitureBack: 2,  // the outside of a thing you can sit in
  nested: 3,         // and whatever is sitting in it, plus one per egg: see `clutch`
  furnitureFront: 7, // ...and its near rim, drawn over everything it holds
  pets: 8,
};

// A slot holds exactly one item, and every slot has a free default, so an untouched
// save furnishes a whole room. Accessories are not a slot: you own any number and
// each has its own fixed spot.
export const SLOTS = ['wallpaper', 'nest', 'carpet'];

// Every item in the game.
//
// `price: 0` means it is the slot's default and nobody buys it. Anything dearer
// than that appears in the store on its own row, bought once and owned for good.
//
// Geometry is per item, not global. `at` is where its centre sits as a share of the
// room's width — proportional, because the room is as wide as the phone and wider
// than the 128px the art was drawn at. `pieces` are its layers, each with its own
// size and y in base pixels. `seat` is where a pet stands when it is using the
// thing, which belongs to the furniture: taller nest art moves the egg up with it,
// instead of the art being here and the y it implies being somewhere else.
export const ITEMS = [
  {
    id: 'wall-plaster',
    slot: 'wallpaper',
    price: 0,
    // The one piece of room art that follows the colour theme: a plain wall should
    // take the palette you picked, so there is a tile per theme and room.js
    // chooses. A bought wallpaper is a look of its own and brings one image —
    // which is the decision to make when that art is drawn, because a patterned
    // paper either comes in four palettes or ignores them.
    themed: true,
  },
  {
    id: 'nest-woven',
    slot: 'nest',
    price: 0,
    at: 0.25,
    // Two halves so that what sits in it sits *in* it: the back behind, the near
    // rim in front, and `nested` depth in between.
    pieces: [
      { art: 'nest_back', w: 38, h: 15, y: 51, layer: LAYER.furnitureBack },
      // Only drawn while something is in the nest — an empty bowl shows its back
      // half, which is what the art was drawn for.
      { art: 'nest_front', w: 38, h: 15, y: 51, layer: LAYER.furnitureFront, overNested: true },
    ],
    seat: { y: 37 },
    // Every egg you have is in the nest — that is what a nest is for — so this has to
    // say where they go for every number of them the game can produce, which is
    // MAX_EGGS. Offsets in base pixels from the nest's centre and the seat line.
    //
    // They overlap, and they have to: the opening in the near rim is 22 base pixels
    // across and an egg is 12, so two just fit and three cannot. Listed back to
    // front, which is also the order they are drawn in, so a clutch reads as eggs
    // nestled together rather than as three cut-outs in a row.
    clutch: [
      [[0, 0]],
      [[-6, 1], [6, 1]],
      [[-7, 0], [7, 0], [0, 3]],
    ],
    // You cannot stand in a nest, so the pets keep off it rather than walking
    // through. A carpet says nothing, and they walk over that.
    solid: true,
  },
  {
    id: 'carpet-round',
    slot: 'carpet',
    price: 0,
    at: 0.70,
    pieces: [{ art: 'carpet', w: 48, h: 14, y: 55, layer: LAYER.floor }],
    seat: { y: 41 },
    // Under whoever is standing on it, and nothing when nobody is.
    shadow: { art: 'shadow', w: 14, h: 3, y: 63 },
  },
  {
    id: 'cushion',
    slot: 'accessory',
    // TESTING VALUE, like EGG_PRICE and STAGE_STEPS in game.js. Three stars is
    // what makes the whole buy-it-and-see-it path walkable in a few taps; what
    // furniture should actually cost is a decision for when there is a catalogue
    // of it rather than one worked example.
    price: 3,
    // Against the back wall of the play area, where the floor meets the paper. A pet
    // standing in front of it covers part of it, and that is right: it is furniture
    // at the back of a room, not a thing that has to be kept in view. Being on the
    // floor layer is what puts every pet in front of it.
    //
    // Its bottom edge is a row above the rug's far edge, so the two read as objects
    // on the same floor at different depths rather than as one on top of the other.
    // At the near end of the play area, where a pet is least often standing: with
    // the one on show on the rug, the others spread from here rightwards. It is
    // still sometimes behind one of them, and that is the deal — a floor decoration
    // in a room 128 base pixels across cannot be both in the room and always in
    // view. The wall is the spot nothing can cover, and the catalogue would take one
    // today: a piece with a y above ROOM.floorTopY.
    at: 0.52,
    pieces: [{ art: 'cushion', w: 16, h: 9, y: 46, layer: LAYER.floor }],
  },
];

// ---- where a pet stands ----
//
// The one on show stands where its furniture seats it. Everyone else spreads over the
// play area — the floor that is not the nest's end of the room — as far from each
// other, and from the one on show, as that floor allows.
//
// Pure geometry, here rather than in the panel, so the node suite can check it —
// placement bugs are the kind you only see in a screenshot otherwise.
//
// Everything below takes the room's real width in base pixels. It used to assume the
// narrowest the room ever is, 128, which on a 402pt phone (134) and every wider screen
// made the nest look bigger than it is and squeezed the pets into the far corner.

// How far a pet's walk takes it from its spot: the walk sways it sideways by this share
// of its own width, and back by most of that. The panel sets the sway from these; the
// edges below allow for the furthest of it, so a pet at the wall is never walked into it
// and cut off by the room's edge.
export const WALK_SWAY = { min: 8, max: 16 };     // percent of the sprite's width
const REACH = ROOM.sprite / 2 + Math.ceil((ROOM.sprite * WALK_SWAY.max) / 100);

// The play area, as shares of the room's width: from just past the nest to the far
// wall. "Just past" lets a pet stand at the nest's edge, a few pixels in front of its
// rim, rather than a whole sprite's width away from it.
export function playArea(nest, roomW = ROOM.base.w) {
  const wall = REACH / roomW;
  const fromNest = nest ? nest.at + (nest.width / 2 + ROOM.sprite / 3) / roomW : 0;
  return [Math.max(wall, fromNest), 1 - wall];
}

// Where `count` pets stand in the play area [lo, hi]: as far apart as it allows.
//
// With somebody on show at `fixed`, that one cannot move, so the question is how many
// of the others go on each side of them. Every split is tried, and the one whose
// closest pair is furthest apart wins — which is how one other pet ends up at the far
// end of the floor rather than standing right beside the one on show, as it did when
// placement spread them over whatever strips were left near it.
//
// Returned in ascending order.
export function spreadOut(count, [lo, hi], fixed = null) {
  if (count <= 0) return [];
  if (fixed === null || fixed < lo || fixed > hi) {
    if (count === 1) return [(lo + hi) / 2];
    return Array.from({ length: count }, (unused, j) => lo + (j * (hi - lo)) / (count - 1));
  }
  let best = null;
  for (let left = 0; left <= count; left += 1) {
    const right = count - left;
    const dl = left ? (fixed - lo) / left : Infinity;
    const dr = right ? (hi - fixed) / right : Infinity;
    const gap = Math.min(dl, dr);
    if (!best || gap > best.gap) best = { gap, left, right, dl, dr };
  }
  const xs = [];
  for (let j = 0; j < best.left; j += 1) xs.push(lo + j * best.dl);
  for (let j = 1; j <= best.right; j += 1) xs.push(fixed + j * best.dr);
  return xs;
}

// Which depth each of those pets stands at: ROOM.lanes.back or .front, alternating
// outward from the one on show, nearest first and starting at the back. Neighbours on
// the floor are then never at the same depth, so where they do overlap one stands
// clearly behind the other instead of the two merging into one shape.
export function lanesFor(xs, fixed = null) {
  const lane = new Array(xs.length);
  const ids = xs.map((x, i) => i);
  const alternate = (side) => side.forEach((i, k) => { lane[i] = k % 2 ? 'front' : 'back'; });
  if (fixed === null) {
    alternate([...ids].sort((a, b) => xs[a] - xs[b]));
  } else {
    alternate(ids.filter((i) => xs[i] < fixed).sort((a, b) => xs[b] - xs[a]));
    alternate(ids.filter((i) => xs[i] >= fixed).sort((a, b) => xs[a] - xs[b]));
  }
  return lane;
}

// Where the eggs sit in a nest, for however many there are.
//
// Past what the nest was drawn for, the last arrangement is reused and the extras
// stack on its final spot. That cannot happen while MAX_EGGS is three and the nest
// lists three, and the node suite holds those two to each other — but a nest that
// drew nothing would be a worse way to find out.
export function clutchSpots(item, n) {
  const rows = (item && item.clutch) || [];
  if (!rows.length || n <= 0) return [];
  const row = rows[Math.min(n, rows.length) - 1];
  return Array.from({ length: n }, (unused, i) => row[Math.min(i, row.length - 1)]);
}

export const itemById = (id) => ITEMS.find((it) => it.id === id) || null;
export const itemsIn = (slot) => ITEMS.filter((it) => it.slot === slot);
export const defaultIn = (slot) => itemsIn(slot).find((it) => !it.price) || null;
export const ACCESSORIES = itemsIn('accessory');

// What the store has rows for: everything with a price. The egg is not in here —
// it is not furniture, you buy as many as you like, and it has its own rules.
export const FOR_SALE = ITEMS.filter((it) => it.price > 0);
