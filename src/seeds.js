// Stable pseudo-random numbers from an id: the same id gives the same numbers on every
// render, on every device, for ever. This is how a pet keeps its own blink rhythm, its
// own gait and its own spot in a crowd without any of that being stored.
//
// Its own module because it is not a rule of anything. It lived in game.js, which meant
// Pet.jsx imported the hatchery's rules to get a hash for its blink timing.

// Avalanche mix (murmur3's finalizer). A plain `h * 31 + char` hash is not enough here:
// genId() is a timestamp plus a short random suffix, so two creatures bought in the same
// session differ in one or two characters — and with a weak hash their positions landed
// within a couple of percent of each other and the room looked like one stacked pile.
// This spreads a one-character difference across the whole range.
const mix = (n) => {
  let h = n >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
};

// Each quantity a caller needs — where it stands, how far it roams, how fast, when it
// blinks — comes from its own re-mix of the seed, so they vary independently instead of
// moving together. `index` names which quantity; callers keep their indices distinct.
export const seedAt = (seed, index) => mix(seed + index * 0x9e3779b9);

// One creature, one number, wherever it is drawn: the room and the feeding card read the
// same seed off the same id, so a pet blinks on its own rhythm and keeps it when it moves
// between the two. FNV-1a over the characters, then the mix above.
export const seedFromId = (id) =>
  mix([...String(id)].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261));
