// What can be in the room, what each thing costs, and where each thing goes.
//
// This file is the catalogue and nothing else: no art, no React, no save. That is
// deliberate, and it is the reason it exists apart from room.js — game.js has to
// know an item's price to charge for it, and game.js is read by a pure node test
// suite that cannot load a PNG. So the numbers live here and the pictures live next
// door, joined by the `art` keys below.
//
// Adding to the room should be a data change. A new wallpaper, a second nest, a
// lamp in the corner: an entry here, a file in assets/room, a name in strings.js.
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
      { art: 'nestBack', w: 38, h: 15, y: 51, layer: LAYER.furnitureBack },
      // Only drawn while something is in the nest — an empty bowl shows its back
      // half, which is what the art was drawn for.
      { art: 'nestFront', w: 38, h: 15, y: 51, layer: LAYER.furnitureFront, overNested: true },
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
// The one on show stands where its furniture seats it. Everyone else spreads along
// whatever floor is left over, which has to be worked out rather than tuned: a band
// hand-fitted around one nest is wrong for the next one, and the whole point of the
// catalogue is that the next one is a data change.
//
// Pure geometry, here rather than in the panel, so the node suite can check it —
// placement bugs are the kind you only see in a screenshot otherwise.

// Half a sprite off each wall, so nobody is clipped by one. This used to be a hand
// tuned 6%, which at 134 base pixels hung four pixels of creature off the left edge.
export const EDGE = ROOM.sprite / 2 / ROOM.base.w;

// A stretch of the room's width, as a share of it: something `w` base pixels across
// standing at `at`. Worked out against ROOM.base.w, which is the narrowest the room
// ever is — the scale steps up to 3 at a 384px screen, and 384/3 is 128.
export const spanAt = (at, w) => [at - w / 2 / ROOM.base.w, at + w / 2 / ROOM.base.w];

const SLIVER = 0.004;   // narrower than a base pixel: rounding, not floor

// What is left of some spans once the blocks are taken out of them.
export function clearOf(spans, blocks) {
  let out = spans;
  blocks.forEach(([b0, b1]) => {
    out = out.flatMap(([a0, a1]) => {
      if (b1 <= a0 || b0 >= a1) return [[a0, a1]];
      const kept = [];
      if (a0 < b0 - SLIVER) kept.push([a0, b0]);
      if (b1 + SLIVER < a1) kept.push([b1, a1]);
      return kept;
    });
  });
  return out;
}

export const widthOf = (spans) => spans.reduce((n, [a, b]) => n + (b - a), 0);

// Space enough for `count` pets to stand without being hidden behind one another:
// not a whole sprite each, because they overlap by design and the one in front is
// drawn in front, but enough of one to see.
export const floorFor = (count) => (count * ROOM.sprite * 0.6) / ROOM.base.w;

// The play area: the floor the pets who are not on show may use.
//
// `hard` is furniture you cannot stand in, which a nest says with `solid`. That one
// is absolute — the nest's end of the room is not the play area, and no amount of
// crowding makes it one. Eggs live in the nest and pets live in front of the rest of
// the room, and those are two different places.
//
// `soft` is where the one on show is standing, and that does give way, because the
// room is 128 base pixels across at its narrowest and the pets will not always fit
// beside each other. They are asked to keep well clear of it, then merely clear of
// it, then to share — whichever first leaves floor enough for the number of them.
// Sharing a patch of floor reads as one pet in front of another, since they stand at
// different depths and the nearer is drawn in front.
export function freeFloor(hard = [], soft = [], count = 0) {
  const play = clearOf([[EDGE, 1 - EDGE]], hard);
  if (!play.length) return [[EDGE, 1 - EDGE]];
  const need = floorFor(count);
  for (let i = 0; i < 2; i += 1) {
    const shrink = 1 - i * 0.5;
    const spans = clearOf(play, soft.map(([a, b]) => {
      const mid = (a + b) / 2;
      const half = ((b - a) / 2) * shrink;
      return [mid - half, mid + half];
    }));
    if (widthOf(spans) >= need) return spans;
  }
  return play;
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

// Lay the free spans end to end, place evenly along that strip, then map back to
// where it lands in the room.
//
// Even rather than seeded: a hash put a cat eight pixels behind a fox, which at this
// size is a cat you cannot see at all. Seeding is still what varies a pet's height
// up the room, its gait and its blink — just not the one thing there is no room for.
export function spreadAlong(spans, index, count) {
  const total = spans.reduce((n, [a, b]) => n + (b - a), 0);
  if (!spans.length || total <= 0) return 0.5;
  const share = Math.min(1, Math.max(0, (index + 0.5) / Math.max(1, count)));
  let want = total * share;
  for (let i = 0; i < spans.length; i += 1) {
    const [a, b] = spans[i];
    if (want <= b - a) return a + want;
    want -= b - a;
  }
  return spans[spans.length - 1][1];
}

export const itemById = (id) => ITEMS.find((it) => it.id === id) || null;
export const itemsIn = (slot) => ITEMS.filter((it) => it.slot === slot);
export const defaultIn = (slot) => itemsIn(slot).find((it) => !it.price) || null;
export const ACCESSORIES = itemsIn('accessory');

// What the store has rows for: everything with a price. The egg is not in here —
// it is not furniture, you buy as many as you like, and it has its own rules.
export const FOR_SALE = ITEMS.filter((it) => it.price > 0);
