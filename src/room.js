// The pet room: the supplied art, and the layout that goes with it.
//
// Everything here is base pixels on a 128x72 canvas, drawn at a whole-number scale —
// the numbers are mascot-room-layout.json, kept as code so the room and the layout
// cannot drift apart.
//
// These are images rather than <Pixel> sprites, which the rest of the app uses for
// everything it draws. Three reasons: the wallpaper is a dotted-and-bricked texture
// that run-collapsing barely dents, so a room would be a couple of thousand SVG rects
// per theme; the art is pre-themed, so there is nothing for CSS tokens to do; and
// every file is under a kilobyte, so Vite inlines each one as a data URI and the app
// still makes no image requests and still works offline from the first paint.

import tileRosePineDawn from './assets/room/room-tile-rose-pine-dawn.png';
import tileWaIro from './assets/room/room-tile-wa-iro.png';
import tileDracula from './assets/room/room-tile-dracula.png';
import tileSwiss from './assets/room/room-tile-swiss.png';
import nestBack from './assets/room/nest-back.png';
import nestFront from './assets/room/nest-front.png';
import carpet from './assets/room/carpet.png';
import shadow from './assets/room/shadow.png';
import heart from './assets/room/heart.png';

// One tile per colour theme, and the only thing a theme changes about the room — the
// nest, the carpet, the shadow and the heart are the same in all four.
export const ROOM_TILES = {
  'rose-pine-dawn': tileRosePineDawn,
  'wa-iro': tileWaIro,
  dracula: tileDracula,
  swiss: tileSwiss,
};

export const ROOM_ART = { nestBack, nestFront, carpet, shadow, heart };

export const ROOM = {
  base: { w: 128, h: 72 },
  tileWidth: 32,
  floorTopY: 46,
  sprite: 24,
  nest: { w: 38, h: 15, y: 51 },
  carpet: { w: 48, h: 14, y: 55 },
  shadow: { w: 14, h: 3, y: 63 },
  // Tops of the 24x24 frame when a pet is in the nest / on the carpet.
  eggY: 37,
  petY: 41,
  heart: { w: 7, h: 6, above: 8 },
  // The room is as wide as the screen, which is wider than the 128px it was drawn at,
  // so the two halves are placed by proportion and the tile repeats behind them. The
  // art is centred the same way: the nest and the egg that sits in it share a centre,
  // and so do the carpet, the shadow and the pet standing on it — which is what lets
  // one number place all three.
  nestAt: 0.25,
  carpetAt: 0.70,
};

// Where each mascot's head is, per stage: the top of it, and its middle across. The
// heart rises from there. 'tabby-cat' in the art is 'cat' here, as everywhere else.
export const HEADS = {
  fox: { egg: [8, 12], kid: [8, 11], young: [3, 11], adult: [1, 11] },
  frog: { egg: [8, 12], kid: [13, 11], young: [11, 11], adult: [3, 12] },
  cat: { egg: [8, 12], kid: [6, 11], young: [4, 11], adult: [0, 12] },
  inky: { egg: [8, 12], kid: [11, 12], young: [8, 12], adult: [5, 12] },
};

// Top-left of the heart, in base pixels relative to the sprite's own 24x24 box.
export function heartOffset(species, stage) {
  const [top, centreX] = (HEADS[species] || HEADS.fox)[stage] || HEADS.fox.adult;
  return { x: centreX - Math.floor(ROOM.heart.w / 2), y: top - ROOM.heart.above };
}
