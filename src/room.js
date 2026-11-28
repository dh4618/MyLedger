// The room's pictures, and the scene one save adds up to.
//
// src/items.js is the catalogue — ids, prices, sizes, positions, depths — and holds
// no art, so game.js and the node suite can read it. This file is the other half:
// it imports the images and joins them to the catalogue by the `art` keys there,
// then answers one question for the panel that draws the room. Adding furniture is
// an entry in items.js, a file in assets/room, and one line in ART below.
//
// These are images rather than <Pixel> sprites, which the rest of the app uses for
// everything it draws. Three reasons: the wallpaper is a dotted-and-bricked texture
// that run-collapsing barely dents, so a room would be a couple of thousand SVG
// rects per theme; the art is pre-themed, so there is nothing for CSS tokens to do;
// and every file is under a kilobyte, so Vite inlines each one as a data URI and
// the app still makes no image requests and still works offline from the first
// paint.

import { ROOM, itemById, SLOTS } from './items';
import { roomOf } from './game';

import tileRosePineDawn from './assets/room/room-tile-rose-pine-dawn.png';
import tileWaIro from './assets/room/room-tile-wa-iro.png';
import tileDracula from './assets/room/room-tile-dracula.png';
import tileSwiss from './assets/room/room-tile-swiss.png';
import nestBack from './assets/room/nest-back.png';
import nestFront from './assets/room/nest-front.png';
import carpet from './assets/room/carpet.png';
import shadow from './assets/room/shadow.png';
import cushion from './assets/room/cushion.png';

// One tile per colour theme, for the wallpaper that follows the theme. A bought
// wallpaper would bring a single image and sit in ART like everything else.
export const ROOM_TILES = {
  'rose-pine-dawn': tileRosePineDawn,
  'wa-iro': tileWaIro,
  dracula: tileDracula,
  swiss: tileSwiss,
};

// Every picture, by the key items.js refers to it by. Furniture only: the heart that
// rises when you pet a creature went with the creature, into Pet.jsx, because it
// belongs to the pet and not to the room it happens to be standing in.
export const ROOM_ART = { nestBack, nestFront, carpet, shadow, cushion };

const FALLBACK_TILE = tileRosePineDawn;

// Which picture papers the wall, by name. The name rides along with the picture
// because the picture alone cannot say: in a build every one of these is inlined as an
// anonymous data URI, and a room of ten of them is unreadable in a debugger.
const tileNameFor = (item, themeId) => {
  if (!item) return 'rose-pine-dawn';
  if (item.themed) return ROOM_TILES[themeId] ? themeId : 'rose-pine-dawn';
  return ROOM_ART[item.art] ? item.art : 'rose-pine-dawn';
};
const tileFor = (item, themeId) => {
  const name = tileNameFor(item, themeId);
  return ROOM_TILES[name] || ROOM_ART[name] || FALLBACK_TILE;
};

// An item's layers, with the art resolved and the item's own position filled in. A
// piece may name its own `at` if a future item has two parts standing apart.
const piecesOf = (item) =>
  !item || !item.pieces ? [] : item.pieces.map((p, i) => ({
    key: `${item.id}-${i}`,
    art: ROOM_ART[p.art],
    // The catalogue's name for the picture, for the markup: see tileNameFor.
    name: p.art,
    w: p.w,
    h: p.h,
    y: p.y,
    at: p.at === undefined ? item.at : p.at,
    layer: p.layer,
    // The nest's near rim: drawn only while the nest has something in it.
    overNested: !!p.overNested,
  }));

// Everything the panel needs to draw the room, from what the save says is in it.
//
// The panel used to carry this as seven hand-written layers and four hard-coded
// positions, which meant every new thing in the room was a code change in a file
// about React. Now it maps over `pieces` and reads `nest`/`carpet` for where a pet
// stands — so a cushion, a second nest or a bought wallpaper changes this and
// nothing else.
export function roomScene(game, themeId) {
  const chosen = roomOf(game);
  const furniture = [...SLOTS.map((slot) => chosen[slot]), ...chosen.accessories]
    .map(itemById)
    .filter(Boolean);
  const nest = itemById(chosen.nest);
  const carpetItem = itemById(chosen.carpet);
  return {
    tile: tileFor(itemById(chosen.wallpaper), themeId),
    tileName: tileNameFor(itemById(chosen.wallpaper), themeId),
    // Sorted so the DOM reads back to front as well, which the z-indexes already
    // guarantee but a person reading the elements in a debugger does not.
    pieces: furniture.flatMap(piecesOf).sort((a, b) => a.layer - b.layer),
    // Where a pet stands, and how much floor the others have to keep clear of it.
    // Both come off the furniture, so new art of a different size moves the pets
    // with it rather than leaving them hanging in the air.
    nest: nest
      ? { at: nest.at, seatY: nest.seat.y, width: nest.pieces[0].w, solid: !!nest.solid, item: nest }
      : null,
    carpet: carpetItem
      ? {
        at: carpetItem.at,
        seatY: carpetItem.seat.y,
        width: carpetItem.pieces[0].w,
        solid: !!carpetItem.solid,
        shadow: carpetItem.shadow
          ? { ...carpetItem.shadow, art: ROOM_ART[carpetItem.shadow.art], name: carpetItem.shadow.art }
          : null,
      }
      : null,
  };
}

// What the store shows for a row: a wallpaper is its tile, anything else is its
// first layer. Sized in base pixels, so the row scales it however it likes.
export function thumbOf(itemId, themeId) {
  const item = itemById(itemId);
  if (!item) return null;
  if (item.slot === 'wallpaper') return { art: tileFor(item, themeId), w: ROOM.tileWidth, h: ROOM.base.h };
  const piece = (item.pieces || [])[0];
  return piece ? { art: ROOM_ART[piece.art], w: piece.w, h: piece.h } : null;
}

// A table of sixteen hand-measured head positions used to live here, so that the
// heart you get for petting a creature landed on its head rather than its ear. It
// does not any more: headAnchor() in pixels.js reads the same thing off the drawing,
// and reproduces every one of those sixteen entries exactly. A fifth species now
// gets its heart placed for nothing, which is what "it should work for all pets"
// has to mean if it is to survive the next creature.
