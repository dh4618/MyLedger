// The hatchery's rules. Pure: no React, no storage, no randomness it doesn't own.
//
// The game reads the task log and never writes to it. Completing a task is the only
// thing that earns anything, and nothing here can tick a task on your behalf — the
// report and the streak stay true whatever happens in here.

import { SPECIES_IDS } from './pixels.js';
import { SLOTS, ACCESSORIES, itemById, defaultIn } from './items.js';

// TESTING VALUE. The real price is 10 stars — enough that the first egg is something
// you work towards, which is what makes buying one worth anything. Turned down to 1 so
// the loop can be walked end to end in a handful of taps. Put it back, along with
// STAGE_STEPS below, before this is used for real.
export const EGG_PRICE = 1;

// How many eggs you can hold at once.
//
// Opened and unopened both count: it is three spaces on a shelf, not a rule about
// what you have looked at. Hatching frees one — an egg that grows into a creature
// leaves the eggs and joins the creatures, which is what settle() does — so the cap
// paces how many you have on the go rather than how many you may ever buy.
export const MAX_EGGS = 3;

// What each stage costs: to hatch, then to young adult, then to adult.
//
// TESTING VALUE. The real pacing is [5, 10, 15] — 30 tasks for a full creature, each
// stage asking more than the last so later growth is actually earned. This is turned
// down to walk the whole loop in a few taps; put it back before shipping for real.
export const STAGE_STEPS = [1, 1, 1];

// Cumulative, derived rather than written out a second time: these two used to be
// separate hand-written lists, so changing the pacing in one left the other quietly
// disagreeing about where a stage begins.
export const STAGE_AT = STAGE_STEPS.reduce((acc, step) => [...acc, acc[acc.length - 1] + step], [0]);
const STAGE_NAMES = ['egg', 'kid', 'young', 'adult'];

export const emptyGame = () => ({
  // The completed-task count when the hatchery first ran. Stars are earned above this
  // line, which is how "start from zero now" works with no migration and no backfill.
  baseline: null,
  spent: 0,
  eggs: [],       // { id, species: null until opened, progress }
  creatures: [],  // { id, species, progress }
  activeId: null, // the one egg or creature on show, and the one food goes to
  // The picture pinned as the app's icon: { species, stage }, or null for the generic
  // egg. The only genuinely new state the album needs — which pictures you own is
  // implied by how far your creatures have got.
  icon: null,
  // ---- the room ----
  // What you have bought, by item id. Free items — the default wall, nest and
  // carpet — are owned by everyone and never listed, so an untouched save
  // furnishes a whole room and nothing has to be backfilled.
  owned: [],
  // Which item fills each slot, when it is not the default: { wallpaper: id, ... }.
  // Empty means "the room as it comes", which is what every save written before
  // any of this existed says.
  room: {},
});

export function normalizeGame(raw) {
  const g = { ...emptyGame(), ...(raw && typeof raw === 'object' ? raw : {}) };
  const withProgress = (x) => ({ ...x, progress: Number.isFinite(x.progress) ? x.progress : 0 });
  g.eggs = (Array.isArray(g.eggs) ? g.eggs : []).map(withProgress);
  g.creatures = (Array.isArray(g.creatures) ? g.creatures : []).map(withProgress);
  g.spent = Number.isFinite(g.spent) ? g.spent : 0;
  // Shapes, not contents: an id naming an item that is not in the catalogue is
  // left in `owned` rather than dropped, because art can leave the app and come
  // back and losing a purchase to a release is worse than carrying a dead id.
  // roomOf() below is where an unknown id stops mattering.
  g.owned = (Array.isArray(g.owned) ? g.owned : []).filter((id) => typeof id === 'string');
  g.room = g.room && typeof g.room === 'object' && !Array.isArray(g.room) ? g.room : {};
  // `activeFrom` is deliberately not defaulted here. Growth used to accrue from the
  // task count while something sat in the slot, and that field was where the count
  // stood when it entered. Feeding replaced it, and its absence from emptyGame is what
  // lets migrate() below tell an old save from a new one — see there.
  return g;
}

// Values, not keys. Unticking writes completed[id] = false rather than deleting the
// entry, so counting keys would pay you for work you undid — the trap the streak hit.
export function totalCompleted(days) {
  let n = 0;
  Object.keys(days || {}).forEach((ds) => {
    const c = (days[ds] || {}).completed || {};
    Object.keys(c).forEach((id) => { if (c[id]) n += 1; });
  });
  return n;
}

// Derived, never banked: anything recomputable from `days` is not state.
export function stars(game, total) {
  const g = normalizeGame(game);
  const baseline = Number.isFinite(g.baseline) ? g.baseline : total;
  const earned = Math.max(0, total - baseline);
  return { earned, spent: g.spent, balance: Math.max(0, earned - g.spent) };
}

export const stageOf = (progress) => {
  let i = 0;
  while (i + 1 < STAGE_AT.length && progress >= STAGE_AT[i + 1]) i += 1;
  return STAGE_NAMES[i];
};

export const isFullyGrown = (progress) => progress >= STAGE_AT[STAGE_AT.length - 1];

// What the next stage costs and how far along this one is. Returns null once grown,
// which is how the feeding card knows there is nothing left to feed.
export function nextStage(progress) {
  for (let i = 0; i + 1 < STAGE_AT.length; i += 1) {
    if (progress < STAGE_AT[i + 1]) {
      return { into: STAGE_NAMES[i + 1], from: STAGE_AT[i], to: STAGE_AT[i + 1], done: progress - STAGE_AT[i], need: STAGE_AT[i + 1] - STAGE_AT[i] };
    }
  }
  return null;
}

// How far along something is. Nothing live about it any more: growth is fed, so what
// an entry has eaten is all there is. This used to add everything completed since the
// entry took the slot, which meant progress arrived by itself and the slot was the
// only thing you ever chose.
export const progressOf = (entry) => (entry ? entry.progress || 0 : 0);

export function activeEntry(game) {
  const g = normalizeGame(game);
  if (!g.activeId) return null;
  return g.creatures.find((c) => c.id === g.activeId) || g.eggs.find((e) => e.id === g.activeId) || null;
}

// ---- reducers: each returns a new game, or null when the action isn't allowed ----

export function buyEgg(game, total, newId) {
  const g = normalizeGame(game);
  if (g.eggs.length >= MAX_EGGS) return null;
  const { balance } = stars(g, total);
  if (balance < EGG_PRICE) return null;
  return { ...g, spent: g.spent + EGG_PRICE, eggs: [...g.eggs, { id: newId, species: null, progress: 0 }] };
}

// How many spaces are left on the egg shelf. The store needs the number rather
// than the yes-or-no so it can say which of the two reasons the button is off.
export const eggsLeft = (game) => Math.max(0, MAX_EGGS - normalizeGame(game).eggs.length);

// Rolled once and written down. A collection that re-rolled on render would be
// worthless, so `pick` is called here and the result is stored, never re-derived.
export function openEgg(game, eggId, pick) {
  const g = normalizeGame(game);
  const egg = g.eggs.find((e) => e.id === eggId);
  if (!egg || egg.species) return null;
  const species = SPECIES_IDS[Math.abs(pick) % SPECIES_IDS.length];
  return { ...g, eggs: g.eggs.map((e) => (e.id === eggId ? { ...e, species } : e)) };
}

// Which of your pets is on show, and where food goes. Tapping one in the collection
// is the whole interaction: there is no putting down and nothing to free, because
// choosing another is what moves it.
//
// It used to refuse while anything else was in the slot, and refuse a grown creature
// outright. Both rules existed to protect a queue that no longer exists — progress is
// on the entry and nothing accrues to the slot, so swapping costs nothing. A grown
// creature can be selected like any other; it simply has nothing left to eat.
//
// Still refused: an egg you have not opened. There is nothing to show yet, and the
// card offers you Open instead.
export function selectPet(game, id) {
  const g = normalizeGame(game);
  const target = g.eggs.find((e) => e.id === id) || g.creatures.find((c) => c.id === id);
  if (!target || !target.species) return null;
  return { ...g, activeId: id };
}

// What one meal costs. A star buys a step of growth, which is the whole economy: the
// day's work becomes stars, and stars become either a new egg or a bigger creature.
export const FEED_COST = 1;

// Feed the thing in the slot. This is the only way anything grows.
//
// Completing a task used to grow your pet by itself, which made the whole hatchery
// something that happened to you rather than something you did. Now a task earns a
// star, and you choose what to spend it on.
//
// Returns null when there is nothing to feed, nothing to feed it with, or it is
// already grown — so the caller can leave the button disabled for exactly the reasons
// this refuses.
export function feed(game, total, id) {
  const g = normalizeGame(game);
  const targetId = id || g.activeId;
  if (!targetId) return null;
  const entry = g.creatures.find((c) => c.id === targetId) || g.eggs.find((e) => e.id === targetId);
  if (!entry || !entry.species) return null;
  if (isFullyGrown(progressOf(entry))) return null;
  if (stars(g, total).balance < FEED_COST) return null;
  const grow = (x) => (x.id === targetId ? { ...x, progress: progressOf(x) + 1 } : x);
  return settle({
    ...g,
    spent: g.spent + FEED_COST,
    eggs: g.eggs.map(grow),
    creatures: g.creatures.map(grow),
  });
}

// Expects a normalized game, and returns it unchanged — same reference — when there
// is nothing to do, so callers can use identity to decide whether to persist.
//
// An egg that reaches its first threshold becomes a creature, keeping its id and so
// its place on show. Growing up used to release the slot as well, on the grounds that
// a grown creature sat in it earning nothing; now the slot is just which pet you are
// looking at, and taking it off screen the moment it finished growing would be the
// opposite of what you asked for.
export function settle(game) {
  const g = game;
  const hatched = g.eggs.filter((e) => e.species && progressOf(e) >= STAGE_AT[1]);
  if (!hatched.length) return g;
  return {
    ...g,
    eggs: g.eggs.filter((e) => !hatched.includes(e)),
    creatures: [...g.creatures, ...hatched.map((e) => ({ id: e.id, species: e.species, progress: progressOf(e) }))],
  };
}

// One-time, for saves written while growth still came from completing tasks: fold what
// the old rules had accrued into banked progress, so nobody loses a pet's worth of
// growth to the change. Stars are untouched — none were ever spent on growing.
//
// `activeFrom` is the marker. It was in every old save and is in no new one, and
// normalizeGame deliberately does not default it, so its presence is the question
// "has this save been through here yet".
//
// Like settle, it expects an already-normalized game and returns that same reference
// when there is nothing to do. Minting a new object on every call is what turned the
// caller's "persist if it changed" into an infinite render loop once before.
export function migrate(g, total) {
  if (!Number.isFinite(g.activeFrom)) return g;
  const gained = g.activeId ? Math.max(0, total - g.activeFrom) : 0;
  const grow = (x) => (x.id === g.activeId ? { ...x, progress: progressOf(x) + gained } : x);
  const next = { ...g, eggs: g.eggs.map(grow), creatures: g.creatures.map(grow) };
  delete next.activeFrom;
  return settle(next);
}

// Everything you own, most advanced first — the collection view, and what the album and
// the room are both derived from.
// These no longer take the completed-task count. They used to, because progress was
// partly a function of it; now progress is on the entry and nothing here depends on
// the log at all. A `total` they quietly ignored would say the opposite.
export function collection(game) {
  const g = normalizeGame(game);
  const rows = [
    ...g.creatures.map((c) => ({ ...c, kind: 'creature', progress: progressOf(c) })),
    ...g.eggs.map((e) => ({ ...e, kind: 'egg', progress: progressOf(e) })),
  ];
  rows.forEach((r) => { r.stage = r.species ? stageOf(r.progress) : 'egg'; });
  return rows.sort((a, b) => b.progress - a.progress);
}

// Which species you can put a name to.
//
// Opening an egg tells you which creature is inside, but it doesn't tell *you*: the
// name is the payoff for hatching it, so until one of a species has been out of its
// shell the app shows ??? in place of the name. Once one has hatched the species is
// named for good — it is the same animal either way, so a second fox egg has nothing
// left to hide.
//
// Derived, like everything else here: progress only goes up, so "has one of these ever
// hatched" is just "is any of them past the egg stage".
export function knownSpecies(game) {
  const known = new Set();
  collection(normalizeGame(game)).forEach((row) => {
    if (row.species && row.stage !== 'egg') known.add(row.species);
  });
  return known;
}

// ---- the album ----

// Every picture you have collected, grouped by species.
//
// It needs no stored state of its own: progress only ever goes up, so the stages a
// creature has passed through are implied by where it is now. A young adult fox has
// been an egg and a kid; an opened egg that hasn't hatched yet is just an egg; an
// unopened one contributes nothing, because you don't know what it is.
//
// Two creatures of the same species contribute to the same row rather than appearing
// twice — a picture is a picture, however many of that animal you have raised.
export function album(game) {
  const g = normalizeGame(game);
  const bySpecies = new Map();
  collection(g).forEach((row) => {
    if (!row.species) return;
    const reached = STAGE_NAMES.indexOf(row.stage);
    if (reached < 0) return;
    const seen = bySpecies.get(row.species) || new Set();
    for (let i = 0; i <= reached; i += 1) seen.add(STAGE_NAMES[i]);
    bySpecies.set(row.species, seen);
  });
  // Species in sprite-sheet order, stages in growth order, so the album reads the same
  // way every time rather than reshuffling as creatures overtake one another.
  return SPECIES_IDS
    .filter((species) => bySpecies.has(species))
    .map((species) => ({
      species,
      stages: STAGE_NAMES.filter((stage) => bySpecies.get(species).has(stage)),
    }));
}

export const hasPicture = (game, species, stage) =>
  album(game).some((row) => row.species === species && row.stages.includes(stage));

// Pinning is an override, so it needs an undo: without one, the automatic behaviour
// becomes unreachable the moment you pin for the first time.
export function pinIcon(game, species, stage) {
  const g = normalizeGame(game);
  if (!hasPicture(g, species, stage)) return null;
  return { ...g, icon: { species, stage } };
}

export const clearIcon = (game) => ({ ...normalizeGame(game), icon: null });

export const isPinned = (game, species, stage) => {
  const icon = normalizeGame(game).icon;
  return !!icon && icon.species === species && icon.stage === stage;
};

// What the app draws as its face: the picture you pinned, or nothing — in which case
// the caller shows the generic egg.
//
// It used to fall back to whatever you were raising, which meant the icon changed under
// you every time a creature grew. Pinning is the only thing that sets it now, so the
// icon stays put until you say otherwise.
//
// The pin is checked against the album rather than trusted: a pin naming a picture you
// do not own gives the generic egg instead of a creature you never raised. Nothing in
// the app can produce that today, but a hand-edited blob can.
export function iconFor(game) {
  const g = normalizeGame(game);
  if (g.icon && hasPicture(g, g.icon.species, g.icon.stage)) return g.icon;
  return null;
}

// ---- the room ----
//
// Two ideas, kept apart: owning an item, and having it in the room. They are the
// same thing for an accessory — it has one fixed spot, so buying one puts it there
// and there is nothing to arrange — and different for a slot, where owning three
// wallpapers means choosing between them.

// Free items need no buying: they are what the room comes with. Everything else is
// in `owned` or it is not yours.
export function isOwned(game, itemId) {
  const item = itemById(itemId);
  if (!item) return false;
  if (!item.price) return true;
  return normalizeGame(game).owned.includes(itemId);
}

// What furnishes the room: one item per slot, plus every accessory you own.
//
// Resolved rather than read back. A slot you have never chosen falls back to its
// free default, and so does one naming something you do not own or something that
// is no longer in the catalogue — so the room is always drawable, whatever a save
// written by an older or a newer version of the app says.
export function roomOf(game) {
  const g = normalizeGame(game);
  const out = {};
  SLOTS.forEach((slot) => {
    const chosen = itemById(g.room[slot]);
    const usable = chosen && chosen.slot === slot && isOwned(g, chosen.id);
    const fallback = defaultIn(slot);
    out[slot] = usable ? chosen.id : (fallback ? fallback.id : null);
  });
  // In catalogue order, not the order you bought them, so the room does not
  // reshuffle its depth as you add to it.
  out.accessories = ACCESSORIES.filter((it) => g.owned.includes(it.id)).map((it) => it.id);
  return out;
}

// Buy a piece of furniture. Returns null for the four reasons the button is off:
// it does not exist, it is free, you have it, or you cannot afford it.
//
// A slot item is put in its slot by the same act. You bought a wallpaper to look
// at, and one that needed applying afterwards would need a picker — which is worth
// building when there is a second wallpaper to choose between, not before.
export function buyItem(game, total, itemId) {
  const g = normalizeGame(game);
  const item = itemById(itemId);
  if (!item || !item.price) return null;
  if (g.owned.includes(itemId)) return null;
  if (stars(g, total).balance < item.price) return null;
  const next = { ...g, spent: g.spent + item.price, owned: [...g.owned, itemId] };
  if (item.slot !== 'accessory') next.room = { ...g.room, [item.slot]: itemId };
  return next;
}

// Put an owned item in its slot — the undo for the line above, and what a picker
// will call. Nothing calls it yet, because with one item per slot there is nothing
// to choose; the rule belongs here either way rather than inside whatever draws
// the picker later.
export function equip(game, itemId) {
  const g = normalizeGame(game);
  const item = itemById(itemId);
  if (!item || item.slot === 'accessory') return null;
  if (!isOwned(g, itemId)) return null;
  if (roomOf(g)[item.slot] === itemId) return null;
  return { ...g, room: { ...g.room, [item.slot]: itemId } };
}

// Who is in the pet space. Hatched creatures wander; an opened egg that hasn't hatched
// sits there too, because an empty room while you are actively incubating something
// would be a strange thing to show. Unopened eggs stay out of it — you don't know what
// is in them yet.
//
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

// Each quantity a caller needs — where it stands, how far it roams, how fast — comes
// from its own re-mix of the seed, so they vary independently instead of moving together.
export const seedAt = (seed, index) => mix(seed + index * 0x9e3779b9);

// One creature, one number, wherever it is drawn: the room and the slot read the same
// seed off the same id, so a pet blinks on its own rhythm and keeps it when it moves
// between the two.
export const seedFromId = (id) =>
  mix([...String(id)].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261));

// `seed` is derived from the id so a resident keeps its spot and its gait across
// re-renders instead of leaping about whenever React repaints.
export function residents(game) {
  const g = normalizeGame(game);
  return collection(g)
    .filter((row) => row.species)
    .map((row) => ({
      id: row.id,
      species: row.species,
      stage: row.stage,
      walks: row.kind === 'creature',
      isActive: g.activeId === row.id,
      seed: seedFromId(row.id),
    }));
}
