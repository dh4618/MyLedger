import {
  emptyGame, normalizeGame, totalCompleted, stars, stageOf, nextStage, isFullyGrown,
  buyEgg, openEgg, selectPet, feed, settle, migrate, collection,
  progressOf, activeEntry, EGG_PRICE, FEED_COST, STAGE_AT, STAGE_STEPS,
  album, hasPicture, pinIcon, clearIcon, isPinned, iconFor, residents, knownSpecies,
  MAX_EGGS, eggsLeft, isOwned, roomOf, buyItem, equip,
  DAILY_STARS, tickCounts, takenBack, dailyLimit, countedTicks, settleDebt,
  QUEST, QUEST_MAX, questDay, pendingRewards, claimReward, questStars, startQuest,
  BONUS_STARS, bonusState, claimBonus,
  ACHIEVEMENTS, STREAK_EGGS, PROJECT_TASKS, DAILY_RUN, achievementFacts, earnedAchievements, giftsWaiting, acceptGift,
  undiscovered, storePets, isAsleep, SLEEP_HOURS,
  TIERS, TIER_WEIGHT, TIER_STEPS, RARE_AFTER_ADULTS, tierOf, unlocks, eggPool, eggsWaiting, eggBlock,
} from '../src/game.js';
import { withTick, withoutTask } from '../src/tasks.js';
// The catalogue is pure on purpose — this suite reads it in plain node, which is why
// the art lives in src/room.js and the numbers do not.
import { ITEMS, SLOTS, FOR_SALE, LAYER, ROOM, itemById, defaultIn, itemsIn, clutchSpots, playArea, spreadOut, lanesFor, WALK_SWAY } from '../src/items.js';
import { SPECIES_TIERS, SPECIES_ARCHIVED, SPECIES_FROM, SPECIES_NOCTURNAL, SPRITES, SPECIES_IDS, STAGES, PIXEL_ALPHABET, hasAltFrame, spriteFor, MYSTERY_EGG, headAnchor, contentBox } from '../src/pixels.js';

// Boundaries come from STAGE_AT, never from literals: what these assert is "one below a
// threshold is still the earlier stage, the threshold itself is the later one", and that
// stays true at any pacing. Hard-coded numbers made the suite fail on a tuning change,
// which is noise rather than signal.
const [EGG_AT, KID_AT, YOUNG_AT, ADULT_AT] = STAGE_AT;

let pass = 0, fail = 0;
const check = (n, c, d = '') => { if (c) { pass++; console.log('PASS  ' + n); } else { fail++; console.log('FAIL  ' + n + '  -- ' + d); } };

// ---- counting the log ----
{
  const days = {
    '2026-11-01': { completed: { a: true, b: true } },
    '2026-11-02': { completed: { c: true, d: false } },   // d was ticked then unticked
    '2026-11-03': { completed: {} },
  };
  check('completed tasks are counted by value, not key', totalCompleted(days) === 3, String(totalCompleted(days)));
  check('an empty log counts zero', totalCompleted({}) === 0);
}

// ---- stars ----
{
  const g = { ...emptyGame(), baseline: 100 };
  check('history before the baseline is worth nothing', stars(g, 100).balance === 0);
  check('a task after the baseline is one star', stars(g, 101).balance === 1);
  check('unticking takes the star back', stars(g, 100).balance === 0);
  const spent = { ...g, spent: 10 };
  check('spending reduces the balance', stars(spent, 115).balance === 5, String(stars(spent, 115).balance));
  check('balance never goes negative', stars({ ...g, spent: 50 }, 101).balance === 0);
  const fresh = { ...emptyGame() };
  check('with no baseline yet, a fresh account starts at zero', stars(fresh, 999).balance === 0);
}

// ---- stages ----
{
  check('0 tasks is an egg', stageOf(0) === 'egg');
  check('no progress is an egg', stageOf(EGG_AT) === 'egg');
  check('one below the hatch threshold is still an egg', stageOf(KID_AT - 1) === 'egg');
  check('the hatch threshold hatches', stageOf(KID_AT) === 'kid');
  check('one below young adult is still a kid', stageOf(YOUNG_AT - 1) === 'kid');
  check('the young-adult threshold reaches young adult', stageOf(YOUNG_AT) === 'young');
  check('one below adult is still a young adult', stageOf(ADULT_AT - 1) === 'young');
  check('the adult threshold reaches adult', stageOf(ADULT_AT) === 'adult');
  check('and stays an adult beyond it', stageOf(ADULT_AT + 99) === 'adult');
  check('fully grown exactly at the last threshold', isFullyGrown(ADULT_AT) && !isFullyGrown(ADULT_AT - 1));
  check('each step asks for its own cost', nextStage(EGG_AT).need === STAGE_STEPS[0]
    && nextStage(KID_AT).need === STAGE_STEPS[1] && nextStage(YOUNG_AT).need === STAGE_STEPS[2]);
  check('a step starts at zero done', nextStage(KID_AT).done === 0);
  check('an adult has no next stage', nextStage(ADULT_AT) === null);
  check('STAGE_AT is a running total of STAGE_STEPS',
    JSON.stringify(STAGE_AT) === JSON.stringify(STAGE_STEPS.reduce((a, x) => [...a, a[a.length - 1] + x], [0])));
}

// ---- buying and opening ----
{
  let g = { ...emptyGame(), baseline: 0 };
  check('cannot buy below the price', buyEgg(g, EGG_PRICE - 1, 'e1') === null);
  g = buyEgg(g, EGG_PRICE, 'e1');
  check('buying works at exactly the price', !!g && g.eggs.length === 1);
  check('buying spends the stars', stars(g, EGG_PRICE).balance === 0);
  check('a bought egg has no species yet', g.eggs[0].species === null);

  const opened = openEgg(g, 'e1', 7);
  check('opening reveals a species', !!opened.eggs[0].species, JSON.stringify(opened.eggs[0]));
  check('the same roll gives the same species', openEgg(g, 'e1', 7).eggs[0].species === opened.eggs[0].species);
  check('an already-open egg cannot be re-rolled', openEgg(opened, 'e1', 99) === null);
  check('opening an unknown egg is refused', openEgg(g, 'nope', 1) === null);
}

// ---- the egg shelf holds three ----
//
// The cap is on eggs held, opened or not, and hatching is what frees a space. Every
// assertion goes through MAX_EGGS rather than the number 3, so turning the cap up or
// down is a one-line change rather than a failing suite.
{
  const rich = MAX_EGGS * EGG_PRICE + 10;   // never the binding constraint here
  let g = { ...emptyGame(), baseline: 0 };
  for (let i = 0; i < MAX_EGGS; i += 1) {
    g = buyEgg(g, rich, `e${i}`);
    check(`buying egg ${i + 1} of ${MAX_EGGS} works`, !!g && g.eggs.length === i + 1);
    check(`${MAX_EGGS - i - 1} spaces left after ${i + 1}`, eggsLeft(g) === MAX_EGGS - i - 1);
  }
  check('the shelf refuses one too many', buyEgg(g, rich, 'over') === null);
  check('and says it is full', eggsLeft(g) === 0);
  check('a refused purchase costs nothing', stars(g, rich).balance === rich - MAX_EGGS * EGG_PRICE);

  // Opened still counts: it is a shelf, not a rule about what you have looked at.
  const openedAll = g.eggs.reduce((acc, e) => openEgg(acc, e.id, 3) || acc, g);
  check('an opened egg still takes its space', buyEgg(openedAll, rich, 'over') === null);

  // Hatching is the only thing that frees one. STAGE_AT[1] feeds is what it takes.
  let hatching = selectPet(openedAll, openedAll.eggs[0].id);
  for (let i = 0; i < STAGE_AT[1]; i += 1) hatching = feed(hatching, rich, hatching.activeId) || hatching;
  check('hatching moves it off the shelf', hatching.eggs.length === MAX_EGGS - 1 && hatching.creatures.length === 1,
    JSON.stringify({ eggs: hatching.eggs.length, creatures: hatching.creatures.length }));
  check('which makes room for another', !!buyEgg(hatching, rich, 'next'));
  check('and a hatched creature is not counted against the cap', eggsLeft(hatching) === 1);
}

// ---- the catalogue is well-formed ----
//
// The point of a catalogue is that adding furniture needs no code. Which means
// nothing compiles a mistake away: these are what catch a bad entry when the room
// gets more art in it, and they are the most useful tests in this file for that.
{
  const ids = ITEMS.map((it) => it.id);
  check('item ids are unique', new Set(ids).size === ids.length, JSON.stringify(ids));
  check('every item is in a slot or is an accessory',
    ITEMS.every((it) => it.slot === 'accessory' || SLOTS.includes(it.slot)));
  check('every slot has exactly one free default',
    SLOTS.every((s) => itemsIn(s).filter((it) => !it.price).length === 1),
    JSON.stringify(SLOTS.map((s) => [s, itemsIn(s).filter((it) => !it.price).length])));
  check('every price is a whole number of stars',
    ITEMS.every((it) => Number.isInteger(it.price) && it.price >= 0));
  check('the store sells exactly the priced items',
    FOR_SALE.length === ITEMS.filter((it) => it.price > 0).length);

  // Anything drawn needs a position, a size and a depth, or it lands in a corner at
  // nothing by nothing and there is no telling why.
  const drawn = ITEMS.filter((it) => it.pieces);
  check('every drawn item has a position',
    drawn.every((it) => typeof it.at === 'number' && it.at > 0 && it.at < 1),
    JSON.stringify(drawn.map((it) => [it.id, it.at])));
  const pieces = drawn.flatMap((it) => it.pieces);
  check('every piece has a size', pieces.every((p) => p.w > 0 && p.h > 0));
  check('every piece names its art', pieces.every((p) => typeof p.art === 'string' && !!p.art));
  check('every piece sits at a named depth',
    pieces.every((p) => Object.values(LAYER).includes(p.layer)));
  check('nothing hangs off the bottom of the room',
    pieces.every((p) => p.y + p.h <= ROOM.base.h),
    JSON.stringify(pieces.filter((p) => p.y + p.h > ROOM.base.h).map((p) => p.art)));
  check('everything on the floor layer is below the floor line',
    pieces.filter((p) => p.layer === LAYER.floor).every((p) => p.y >= ROOM.floorTopY));

  // The one ordering the whole scene depends on.
  check('furniture is behind the pets', pieces.every((p) => p.layer < LAYER.pets));
  check('a nest holds what sits in it',
    LAYER.furnitureBack < LAYER.nested && LAYER.nested < LAYER.furnitureFront);

  // Anything with a seat has to say where, or a pet stands in mid-air.
  check('furniture that seats a pet says where',
    ITEMS.filter((it) => it.seat).every((it) => Number.isFinite(it.seat.y)));
  check('every slot a pet can be shown on has a seat',
    ['nest', 'carpet'].every((s) => !!defaultIn(s).seat));

  // A nest has to seat every egg the shelf can hold, since an egg's place is the
  // nest. These two numbers live in different files and have no other way to agree.
  const nest = defaultIn('nest');
  check(`the nest seats a clutch of every size up to ${MAX_EGGS}`,
    nest.clutch.length >= MAX_EGGS, JSON.stringify([nest.clutch.length, MAX_EGGS]));
  check('and each arrangement has a spot per egg',
    nest.clutch.every((row, i) => row.length === i + 1),
    JSON.stringify(nest.clutch.map((r) => r.length)));
  check('with every spot a pair of whole pixels',
    nest.clutch.every((row) => row.every(([dx, dy]) => Number.isInteger(dx) && Number.isInteger(dy))),
    JSON.stringify(nest.clutch));
  // Two eggs in one place is one egg as far as anyone looking can tell.
  check('and no two eggs in a clutch sharing one',
    nest.clutch.every((row) => new Set(row.map((s) => s.join(','))).size === row.length),
    JSON.stringify(nest.clutch));
  // An egg is 12 base pixels of drawing in a 24-pixel box, so a spot may sit up to 6
  // outside the nest's own width without a pixel of egg leaving the bowl.
  const halfNest = nest.pieces[0].w / 2;
  check('every spot keeps its egg inside the nest',
    nest.clutch.every((row) => row.every(([dx]) => Math.abs(dx) + 6 <= halfNest)),
    JSON.stringify([nest.clutch, halfNest]));
  check('clutchSpots gives one spot per egg, whatever it is asked for',
    [0, 1, 2, 3, 4, 7].every((n) => clutchSpots(nest, n).length === n),
    JSON.stringify([0, 1, 2, 3, 4, 7].map((n) => clutchSpots(nest, n).length)));
  check('and nothing for a nest that seats nobody', clutchSpots({ }, 3).length === 0);

  // Clearances, worked out at the narrowest the room ever is. ROOM.base.w is exactly
  // that: the scale steps to 3 at a 384px screen, and 384/3 is 128.
  //
  // Nothing may overlap something solid — a cushion half inside the nest is a
  // drawing mistake nobody can fix from the app, because the spots are fixed. A rug
  // is not solid and a cushion resting on one is just a cushion on a rug.
  const span = (it) => {
    const w = Math.max(...it.pieces.map((p) => p.w));
    return [it.at * ROOM.base.w - w / 2, it.at * ROOM.base.w + w / 2];
  };
  const clashes = [];
  drawn.forEach((a, i) => drawn.slice(i + 1).forEach((b) => {
    if (!a.solid && !b.solid && !(a.slot === 'accessory' && b.slot === 'accessory')) return;
    const [a0, a1] = span(a);
    const [b0, b1] = span(b);
    if (a0 < b1 && b0 < a1) clashes.push(`${a.id}/${b.id}`);
  }));
  check('nothing overlaps solid furniture, and no two accessories share a spot',
    clashes.length === 0, JSON.stringify(clashes));
  check('nothing is drawn off the side of the narrowest room',
    drawn.every((it) => span(it)[0] >= 0 && span(it)[1] <= ROOM.base.w),
    JSON.stringify(drawn.map((it) => [it.id, span(it)])));
}

// ---- the room: owning, buying and equipping ----
{
  const cushion = itemById('cushion');
  const wall = defaultIn('wallpaper');
  check('the catalogue has a free default for every slot', SLOTS.every((s) => !!defaultIn(s)),
    JSON.stringify(SLOTS.filter((s) => !defaultIn(s))));
  check('everything for sale costs something', FOR_SALE.every((it) => it.price > 0));
  check('nothing free is for sale', !FOR_SALE.some((it) => !it.price));

  const fresh = { ...emptyGame(), baseline: 0 };
  check('a free item is owned without buying', isOwned(fresh, wall.id));
  check('a priced item is not', !isOwned(fresh, cushion.id));
  check('an item that is not in the catalogue is owned by nobody', !isOwned(fresh, 'no-such-thing'));

  // An untouched save furnishes a whole room: this is what makes the whole feature
  // additive, with nothing to backfill for anyone who was already playing.
  const asItComes = roomOf(fresh);
  check('an untouched save has the default in every slot',
    SLOTS.every((s) => asItComes[s] === defaultIn(s).id), JSON.stringify(asItComes));
  check('and nothing on the floor', asItComes.accessories.length === 0);
  check('a save written before any of this normalizes the same way',
    JSON.stringify(roomOf({ baseline: 0, spent: 0, eggs: [], creatures: [] })) === JSON.stringify(asItComes));

  check('cannot buy below the price', buyItem(fresh, cushion.price - 1, cushion.id) === null);
  const bought = buyItem(fresh, cushion.price, cushion.id);
  check('buying works at exactly the price', !!bought);
  check('buying spends the stars', stars(bought, cushion.price).balance === 0);
  check('an owned accessory is in the room', roomOf(bought).accessories.includes(cushion.id));
  check('and is owned', isOwned(bought, cushion.id));
  check('buying the same thing twice is refused', buyItem(bought, 999, cushion.id) === null);
  check('a free item cannot be bought', buyItem(fresh, 999, wall.id) === null);
  check('an unknown item cannot be bought', buyItem(fresh, 999, 'no-such-thing') === null);

  // An accessory has one fixed spot, so there is nothing to equip and nothing to
  // choose. A slot item is the other way round.
  check('an accessory cannot be equipped', equip(bought, cushion.id) === null);
  check('an unowned slot item cannot be equipped', equip(fresh, 'not-a-wallpaper') === null);
  check('the default is already in its slot, so equipping it changes nothing',
    equip(fresh, wall.id) === null);

  // A hand-edited blob, or art that has left the app: the room still draws.
  const nonsense = { ...fresh, room: { wallpaper: 'gone', nest: 'cushion', carpet: 42 } };
  const safe = roomOf(nonsense);
  check('a slot naming something unknown falls back to the default', safe.wallpaper === wall.id);
  check('a slot naming an item from another slot falls back too', safe.nest === defaultIn('nest').id,
    String(safe.nest));
  check('and so does a slot holding something that is not a string', safe.carpet === defaultIn('carpet').id);

  // Claiming something is in a slot does not make it yours.
  const claimed = { ...fresh, room: { accessory: cushion.id }, owned: [] };
  check('an unowned item in a slot is not honoured', !roomOf(claimed).accessories.includes(cushion.id));

  // Unknown ids are kept rather than dropped: art can leave a release and come back,
  // and losing a purchase to an upgrade is worse than carrying a dead id around.
  const stale = normalizeGame({ ...fresh, owned: ['cushion', 'from-a-later-version', 7] });
  check('a dead id survives normalizing', stale.owned.includes('from-a-later-version'));
  check('but a non-string is dropped', !stale.owned.includes(7), JSON.stringify(stale.owned));
  check('and a dead id furnishes nothing', roomOf(stale).accessories.length === 1);

  // Stars are one pot: furniture and eggs spend the same ones.
  const both = buyEgg(buyItem({ ...emptyGame(), baseline: 0 }, 99, cushion.id), 99, 'e1');
  check('eggs and furniture spend from the same balance',
    stars(both, 99).balance === 99 - cushion.price - EGG_PRICE, String(stars(both, 99).balance));
}

// ---- choosing which pet is on show ----
{
  let g = { ...emptyGame(), baseline: 0 };
  g = buyEgg(g, 100, 'e1'); g = buyEgg(g, 100, 'e2');
  g = openEgg(g, 'e1', 0); g = openEgg(g, 'e2', 1);
  check('an unopened egg cannot be chosen', selectPet({ ...g, eggs: [{ id: 'x', species: null }] }, 'x') === null);
  check('nor can something you do not own', selectPet(g, 'nope') === null);

  g = selectPet(g, 'e1');
  check('choosing one puts it on show', g.activeId === 'e1');
  // The old rule was one at a time, and putting the first down was how you got to the
  // second. Nothing accrues to the slot any more, so swapping costs nothing and the
  // refusal was only ever protecting a queue.
  const swapped = selectPet(g, 'e2');
  check('choosing another just moves it', swapped && swapped.activeId === 'e2', JSON.stringify(swapped && swapped.activeId));
  check('and the first keeps everything it had',
    swapped.eggs.find((e) => e.id === 'e1').progress === g.eggs.find((e) => e.id === 'e1').progress);
  check('choosing the one already on show is a no-op worth allowing',
    selectPet(swapped, 'e2').activeId === 'e2');
}

// ---- growing is fed, not earned ----
{
  const STOCK = 100;                       // completed tasks, i.e. stars available
  let g = { ...emptyGame(), baseline: 0 };
  g = buyEgg(g, STOCK, 'e1'); g = openEgg(g, 'e1', 0);
  const species = g.eggs[0].species;

  // The heart of the change: the task count moves nothing by itself.
  check('completing tasks does not grow anything', progressOf(collection(g)[0]) === 0);
  check('and no amount of them does', progressOf(collection({ ...g })[0]) === 0);
  check('feeding with an empty slot is refused', feed(g, STOCK) === null);

  g = selectPet(g, 'e1');
  check('putting it on show does not grow it either', progressOf(activeEntry(g)) === 0);
  check('feeding with no stars left is refused', feed({ ...g, spent: STOCK }, STOCK) === null);

  const afterOne = feed(g, STOCK);
  check('one meal is one step of progress', progressOf(activeEntry(afterOne)) === 1);
  check('and costs exactly one star',
    stars(afterOne, STOCK).balance === stars(g, STOCK).balance - FEED_COST,
    String(stars(afterOne, STOCK).balance));
  check('feeding touches nothing else you own', afterOne.eggs.length + afterOne.creatures.length === 1);

  // Feed it all the way up, one star at a time.
  const eat = (game, n) => { let x = game; for (let i = 0; i < n; i += 1) x = feed(x, STOCK); return x; };

  let fed = eat(g, KID_AT - 1);
  check('one short of the threshold it is still an egg', fed.eggs.length === 1 && fed.creatures.length === 0);
  check('and still reads as an egg', collection(fed)[0].stage === 'egg');

  fed = feed(fed, STOCK);
  check('the meal that reaches the threshold hatches it', fed.creatures.length === 1 && fed.eggs.length === 0);
  check('the hatched creature keeps its species', fed.creatures[0].species === species);
  check('it stays in the slot to be raised', fed.activeId === 'e1');
  check('its progress carries across the hatch', progressOf(activeEntry(fed)) === KID_AT);
  check('and it shows as a kid', stageOf(progressOf(activeEntry(fed))) === 'kid');

  fed = eat(fed, YOUNG_AT - KID_AT);
  check('feeding on makes it a young adult', stageOf(progressOf(activeEntry(fed))) === 'young');
  check('still in the slot at young adult', fed.activeId === 'e1');

  fed = eat(fed, ADULT_AT - YOUNG_AT);
  check('the last meal makes it an adult', fed.creatures[0].progress === ADULT_AT, String(fed.creatures[0].progress));
  // Growing up used to free the slot. Now the slot is just which pet you are looking
  // at, and taking one off screen the moment it finished growing would be backwards.
  check('a grown creature stays on show', fed.activeId === 'e1');
  check('and can still be chosen like any other', selectPet(fed, 'e1').activeId === 'e1');
  check('and cannot be fed', feed(fed, STOCK, 'e1') === null);
  check('the whole creature cost its stages in stars',
    stars(fed, STOCK).balance === STOCK - EGG_PRICE - ADULT_AT * FEED_COST,
    String(stars(fed, STOCK).balance));
}

// ---- swapping away and back keeps what it ate ----
{
  const STOCK = 100;
  let g = { ...emptyGame(), baseline: 0 };
  g = buyEgg(g, STOCK, 'e1'); g = buyEgg(g, STOCK, 'e2');
  g = openEgg(g, 'e1', 0); g = openEgg(g, 'e2', 1);
  g = selectPet(g, 'e1');
  g = feed(g, STOCK);
  const away = selectPet(g, 'e2');
  // By id across both lists: at the testing pacing one meal already hatches it, so
  // which list it is in depends on STAGE_STEPS and is not what this is asserting.
  const find = (x, id) => x.eggs.find((e) => e.id === id) || x.creatures.find((c) => c.id === id);
  check('progress survives being swapped away from', progressOf(find(away, 'e1')) === 1, JSON.stringify(away));
  const back = selectPet(away, 'e1');
  check('coming back resumes from there', progressOf(activeEntry(back)) === 1);
  check('and it is the same entry, hatched or not', activeEntry(back).id === 'e1');
  // Food goes to whoever is on show, and only to them.
  check('feeding reaches the one on show', progressOf(activeEntry(feed(back, STOCK))) === 2);
  check('and not the other one', progressOf(find(feed(back, STOCK), 'e2')) === 0);
}

// ---- settling is idempotent ----
{
  const g = normalizeGame({ baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'fox', progress: KID_AT }], activeId: 'c1' });
  check('settle returns the same object when there is nothing to do', settle(g) === g);
}

// ---- the one-time fold for old saves ----
{
  // Written under the old rules: growth accrued from the task count while something
  // sat in the slot, and activeFrom was where the count stood when it entered.
  const old = normalizeGame({
    baseline: 0, spent: 0,
    eggs: [{ id: 'e1', species: 'fox', progress: 0 }], creatures: [],
    activeId: 'e1', activeFrom: 10,
  });
  const now = migrate(old, 10 + KID_AT - 1);
  check('what the old rules had accrued is banked', progressOf(now.eggs[0]) === KID_AT - 1, JSON.stringify(now.eggs[0]));
  check('the marker is gone', !('activeFrom' in now), JSON.stringify(Object.keys(now)));
  check('running it again is a no-op, by identity', migrate(now, 9999) === now);
  check('it does not touch stars', now.spent === old.spent);

  // The fold can cross a threshold, so it has to settle too.
  const ripe = migrate(normalizeGame({
    baseline: 0, spent: 0, eggs: [{ id: 'e1', species: 'frog', progress: 0 }], creatures: [],
    activeId: 'e1', activeFrom: 0,
  }), ADULT_AT);
  check('a fold that crosses the hatch threshold hatches it', ripe.creatures.length === 1 && ripe.eggs.length === 0);
  check('and what it hatches into is still the one on show', ripe.activeId === 'e1');

  const idle = migrate(normalizeGame({
    baseline: 0, spent: 0, eggs: [], creatures: [{ id: 'c1', species: 'cat', progress: KID_AT }],
    activeId: null, activeFrom: 0,
  }), 500);
  check('an old save with an empty slot gains nothing', progressOf(idle.creatures[0]) === KID_AT);

  const fresh = normalizeGame(emptyGame());
  check('a new save passes through untouched, by identity', migrate(fresh, 500) === fresh);
}

// ---- collection ----
{
  let g = { ...emptyGame(), baseline: 0 };
  g = buyEgg(g, 100, 'e1'); g = buyEgg(g, 100, 'e2');
  g = openEgg(g, 'e1', 0);
  const rows = collection(g);
  check('the collection lists everything owned', rows.length === 2);
  check('an unopened egg still shows as an egg', rows.find((r) => r.id === 'e2').stage === 'egg');
  check('nothing is destroyed by any of this', g.eggs.length + g.creatures.length === 2);
}


// ---- the album ----
{
  const base = { ...emptyGame(), baseline: 0 };
  check('an empty account has an empty album', album(base).length === 0);

  const unopened = { ...base, eggs: [{ id: 'e1', species: null, progress: 0 }] };
  check('an unopened egg contributes no picture', album(unopened).length === 0);

  const opened = { ...base, eggs: [{ id: 'e1', species: 'fox', progress: 0 }] };
  const a1 = album(opened);
  check('an opened egg contributes its egg picture', a1.length === 1 && a1[0].species === 'fox');
  check('and only the egg picture', JSON.stringify(a1[0].stages) === JSON.stringify(['egg']), JSON.stringify(a1[0].stages));

  const young = { ...base, creatures: [{ id: 'c1', species: 'frog', progress: YOUNG_AT }] };
  const a2 = album(young);
  check('a young adult carries every stage it passed through',
    JSON.stringify(a2[0].stages) === JSON.stringify(['egg', 'kid', 'young']), JSON.stringify(a2[0].stages));

  const adult = { ...base, creatures: [{ id: 'c1', species: 'cat', progress: ADULT_AT }] };
  check('an adult carries all four', album(adult)[0].stages.length === 4);

  const twins = { ...base, creatures: [
    { id: 'c1', species: 'fox', progress: ADULT_AT }, { id: 'c2', species: 'fox', progress: EGG_AT },
  ] };
  const a3 = album(twins);
  check('two of the same species share one row', a3.length === 1, JSON.stringify(a3.map((r) => r.species)));
  check('and the row keeps the furthest reach', a3[0].stages.length === 4, JSON.stringify(a3[0].stages));

  const mixed = { ...base, creatures: [
    { id: 'c1', species: 'inky', progress: KID_AT }, { id: 'c2', species: 'fox', progress: EGG_AT },
  ] };
  check('species appear in sprite-sheet order, not creature order',
    JSON.stringify(album(mixed).map((r) => r.species)) === JSON.stringify(['inky', 'fox']),
    JSON.stringify(album(mixed).map((r) => r.species)));

  check('hasPicture agrees with the album', hasPicture(young, 'frog', 'kid') && !hasPicture(young, 'frog', 'adult'));
  check('hasPicture is false for a species you never had', !hasPicture(young, 'cat', 'egg'));
}

// ---- pinning ----
{
  const owned = { ...emptyGame(), baseline: 0, creatures: [{ id: 'c1', species: 'frog', progress: ADULT_AT }] };

  check('you cannot pin a picture you do not own', pinIcon(owned, 'cat', 'adult') === null);
  const pinned = pinIcon(owned, 'frog', 'kid');
  check('pinning a picture you own works', !!pinned && pinned.icon.stage === 'kid');
  check('isPinned reports the pinned one', isPinned(pinned, 'frog', 'kid') && !isPinned(pinned, 'frog', 'adult'));
  check('clearing removes the pin', clearIcon(pinned).icon === null);
  check('pinning does not disturb the creatures', pinned.creatures.length === 1 && pinned.creatures[0].progress === ADULT_AT);
}

// ---- the icon ----
{
  const none = { ...emptyGame(), baseline: 0 };
  check('nothing owned means no icon, so the caller shows the generic egg', iconFor(none) === null);

  const raising = {
    ...emptyGame(), baseline: 0,
    creatures: [{ id: 'c1', species: 'fox', progress: KID_AT }, { id: 'c2', species: 'cat', progress: ADULT_AT }],
    activeId: 'c1', activeFrom: KID_AT,
  };
  // The icon no longer follows the pet: creatures you own change nothing until you pin.
  check('owning creatures alone does not set the icon', iconFor(raising) === null);

  const pinned = pinIcon(raising, 'cat', 'egg');
  const chosen = iconFor(pinned);
  check('pinning is the only thing that sets it', chosen.species === 'cat' && chosen.stage === 'egg', JSON.stringify(chosen));
  check('and it does not drift when the pet grows',
    JSON.stringify(iconFor({ ...pinned, creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }, { id: 'c2', species: 'cat', progress: ADULT_AT }] })) === JSON.stringify(chosen));
  check('clearing returns to the generic egg', iconFor(clearIcon(pinned), KID_AT) === null);

  // Only a hand-edited blob can produce this, but it must not put a stranger on screen.
  const bogus = { ...raising, icon: { species: 'inky', stage: 'adult' } };
  check('a pin naming a picture you do not own gives the generic egg', iconFor(bogus) === null);
}

// ---- who lives in the pet space ----
{
  const none = { ...emptyGame(), baseline: 0 };
  check('an empty account has no residents', residents(none).length === 0);

  const mixed = {
    ...emptyGame(), baseline: 0,
    eggs: [{ id: 'e1', species: null, progress: 0 }, { id: 'e2', species: 'frog', progress: 0 }],
    creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }],
    activeId: 'e2', activeFrom: 0,
  };
  const who = residents(mixed);
  check('an unopened egg is not a resident', !who.some((r) => r.id === 'e1'), JSON.stringify(who.map((r) => r.id)));
  check('an opened egg is, so the room is not empty while you incubate', who.some((r) => r.id === 'e2'));
  check('and a hatched creature is', who.some((r) => r.id === 'c1'));
  check('creatures walk', who.find((r) => r.id === 'c1').walks === true);
  check('eggs do not walk', who.find((r) => r.id === 'e2').walks === false);
  check('the one being raised is flagged', who.find((r) => r.id === 'e2').isActive === true);
  check('the others are not', who.find((r) => r.id === 'c1').isActive === false);

  const seeds = who.map((r) => r.seed);
  check('every resident has a seed', seeds.every((x) => Number.isFinite(x)));
  check('the seed is stable across calls',
    JSON.stringify(residents(mixed).map((r) => r.seed)) === JSON.stringify(seeds));
  check('different ids get different seeds', new Set(seeds).size === seeds.length, JSON.stringify(seeds));
}

// ---- what you can put a name to ----
{
  const unopened = {
    ...emptyGame(), baseline: 0,
    eggs: [{ id: 'e1', species: null, progress: 0 }],
  };
  check('an unopened egg names nothing', knownSpecies(unopened).size === 0);

  const opened = {
    ...emptyGame(), baseline: 0,
    eggs: [{ id: 'e1', species: 'fox', progress: 0 }],
  };
  check('an opened egg still names nothing — the name is what raising it is for',
    knownSpecies(opened).size === 0, JSON.stringify([...knownSpecies(opened)]));

  // Hatching is not enough any more: the name waits until one of a species is grown.
  const nearly = { ...opened, eggs: [{ id: 'e1', species: 'fox', progress: KID_AT - 1 }], activeId: 'e1' };
  check('an egg one meal short names nothing', knownSpecies(nearly).size === 0);
  check('nor does the meal that hatches it', knownSpecies(feed(nearly, 99)).size === 0,
    JSON.stringify([...knownSpecies(feed(nearly, 99))]));
  const kid = { ...emptyGame(), baseline: 0, creatures: [{ id: 'c1', species: 'fox', progress: KID_AT }] };
  check('a kid is not named', knownSpecies(kid).size === 0);
  const young = { ...emptyGame(), baseline: 0, creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT - 1 }], activeId: 'c1' };
  check('nor a young adult one meal short of grown', knownSpecies(young).size === 0);
  check('the meal that grows it up is what names it', knownSpecies(feed(young, 99)).has('fox'),
    JSON.stringify([...knownSpecies(feed(young, 99))]));

  const grown = {
    ...emptyGame(), baseline: 0,
    creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }],
  };
  check('a grown creature names its species', knownSpecies(grown).has('fox'));
  check('and only its own', !knownSpecies(grown).has('frog'));

  // One grown fox tells you what a fox is, so a second fox has nothing to hide.
  const second = { ...grown, eggs: [{ id: 'e2', species: 'fox', progress: 0 }] };
  check('a species stays named once one is grown', knownSpecies(second).has('fox'));

  const both = {
    ...emptyGame(), baseline: 0,
    creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }, { id: 'c2', species: 'cat', progress: ADULT_AT },
      { id: 'c3', species: 'inky', progress: KID_AT }],
    eggs: [{ id: 'e1', species: 'frog', progress: 0 }, { id: 'e2', species: null, progress: 0 }],
  };
  const named = knownSpecies(both);
  check('two grown species are both named', named.has('fox') && named.has('cat'));
  check('a hatched kid and an unhatched egg among them are not', !named.has('frog') && !named.has('inky'), JSON.stringify([...named]));
  check('exactly the grown ones are named', named.size === 2, String(named.size));

  // The album is grouped by species and shows an unhatched egg's picture, so it reads
  // the same set: a row whose species is not named has to be labelled ??? too.
  const rows = album(both);
  check('the album still lists the unhatched egg', rows.some((r) => r.species === 'frog'));
  check('and knownSpecies is what decides whether that row can be named',
    !named.has(rows.find((r) => r.species === 'frog').species));
}

// ---- the art, as data ----
// Cheap to check and easy to get wrong when the set is regenerated from PNGs: a
// missing frame, a stray canvas size, a palette index with no colour behind it.
{
  check('eleven species, in the order the art lists them', JSON.stringify(SPECIES_IDS) === JSON.stringify(
    ['dumpling', 'cloudlet', 'pebble', 'ember', 'sprig', 'moonmoth', 'puddi', 'inky', 'fox', 'frog', 'cat']),
    JSON.stringify(SPECIES_IDS));
  const every = [];
  SPECIES_IDS.forEach((sp) => STAGES.forEach((st) => every.push([sp, st, SPRITES[sp][st]])));
  check('forty-four sprites, one per species and stage', every.length === 44 && every.every(([, , s]) => !!s));

  check('every sprite is the same canvas', every.every(([, , s]) => s.w === 24 && s.h === 24),
    JSON.stringify(every.filter(([, , s]) => s.w !== 24 || s.h !== 24).map(([a, b]) => a + '/' + b)));
  check('every sprite has as many rows as it is tall', every.every(([, , s]) => s.rows.length === s.h));
  check('every row is as wide as the canvas', every.every(([, , s]) => s.rows.every((r) => r.length === s.w)));

  check('every sprite has a second frame', every.every(([, , s]) => hasAltFrame(s)),
    JSON.stringify(every.filter(([, , s]) => !hasAltFrame(s)).map(([a, b]) => a + '/' + b)));
  check('and a third', every.every(([, , s]) => Array.isArray(s.happy)),
    JSON.stringify(every.filter(([, , s]) => !Array.isArray(s.happy)).map(([a, b]) => a + '/' + b)));
  const shapeOk = (s, f) => f.length === s.h && f.every((r) => r.length === s.w);
  check('all three frames are the same shape',
    every.every(([, , s]) => shapeOk(s, s.rows) && shapeOk(s, s.alt) && shapeOk(s, s.happy)));
  // A copy would animate perfectly and show nothing, which is the one failure mode a
  // screenshot of a paused frame would not catch — and the one <Pixel> had when it
  // understood 'alt' and nothing else, so a request for 'happy' drew the open frame.
  check('and all three are different drawings',
    every.every(([, , s]) => new Set([s.rows.join(''), s.alt.join(''), s.happy.join('')]).size === 3),
    JSON.stringify(every.filter(([, , s]) => new Set([s.rows.join(''), s.alt.join(''), s.happy.join('')]).size !== 3)
      .map(([a, b]) => a + '/' + b)));

  // The two frames share one palette, so every index used by either has to resolve.
  const badIndex = every.filter(([, , s]) => [...s.rows, ...s.alt, ...s.happy].some((row) => [...row].some((ch) => {
    if (ch === '.') return false;
    const i = PIXEL_ALPHABET.indexOf(ch);
    return i < 0 || i >= s.palette.length || !s.palette[i];
  })));
  check('every palette index in all three frames resolves to a colour', badIndex.length === 0,
    JSON.stringify(badIndex.map(([a, b]) => a + '/' + b)));
  check('creature palettes are plain hex, not themed',
    every.every(([, , s]) => s.palette.every((c) => /^#[0-9A-F]{6}$/.test(c))),
    JSON.stringify(every.flatMap(([, , s]) => s.palette.filter((c) => !/^#[0-9A-F]{6}$/.test(c)))));

  // Bottom-aligned is what puts a creature's feet on the floor whatever shape it is.
  // Except a pet the art says floats (Cloudlet), which is drawn a pixel or so up on purpose.
  const SPECIES_FLOATS = ['cloudlet']; // "floats": true in art/creatures/animations.json
  const standsOnTheFloor = ([sp, , s]) => SPECIES_FLOATS.includes(sp)
    || s.rows[s.h - 1].includes('0') || /[^.]/.test(s.rows[s.h - 1]);
  check('and it really is off the floor somewhere',
    every.some(([sp, , s]) => sp === 'cloudlet' && !/[^.]/.test(s.rows[s.h - 1])));
  check('every other creature stands on the last row of its canvas', every.every(standsOnTheFloor),
    JSON.stringify(every.filter((e) => !standsOnTheFloor(e)).map(([a, b]) => a + '/' + b)));

  // ---- where a heart goes ----
  //
  // This replaced a table of sixteen hand-measured pairs. These are those sixteen
  // pairs, kept here and nowhere else, so that what the table used to assert by
  // existing is now asserted on purpose: the drawing knows where its own head is.
  const WAS = {
    fox: { egg: [8, 12], kid: [8, 11], young: [3, 11], adult: [1, 11] },
    frog: { egg: [8, 12], kid: [13, 11], young: [11, 11], adult: [3, 12] },
    cat: { egg: [8, 12], kid: [6, 11], young: [4, 11], adult: [0, 12] },
    inky: { egg: [8, 12], kid: [11, 12], young: [8, 12], adult: [5, 12] },
  };
  const wrong = every.filter(([s]) => WAS[s]).filter(([s, st, sprite]) => {
    const { x, y } = headAnchor(sprite);
    const [wasY, wasX] = WAS[s][st];
    return x !== wasX || y !== wasY;
  });
  check('the derived head anchor reproduces all sixteen measured by hand',
    wrong.length === 0, JSON.stringify(wrong.map(([s, st, sp]) => [s + '/' + st, headAnchor(sp), WAS[s][st]])));

  // And it is a head, not a coincidence: above everything the creature draws, and
  // inside its own canvas, for anything anyone draws next.
  check('every head anchor is on a row the creature draws on',
    every.every(([, , s]) => /[^.]/.test(s.rows[headAnchor(s).y])),
    JSON.stringify(every.filter(([, , s]) => !/[^.]/.test(s.rows[headAnchor(s).y])).map(([a, b]) => a + '/' + b)));
  check('and nothing is drawn above it',
    every.every(([, , s]) => s.rows.slice(0, headAnchor(s).y).every((row) => !/[^.]/.test(row))),
    JSON.stringify(every.filter(([, , s]) => s.rows.slice(0, headAnchor(s).y).some((r) => /[^.]/.test(r))).map(([a, b]) => a + '/' + b)));
  check('and it sits inside the canvas',
    every.every(([, , s]) => { const a = headAnchor(s); return a.x >= 0 && a.x < s.w && a.y >= 0 && a.y < s.h; }));
  // On whole pixels, or the heart is drawn across a pixel boundary and the browser
  // smears it — which is the one thing a pixel-art app must never do.
  check('and on whole pixels',
    every.every(([, , s]) => { const a = headAnchor(s); return Number.isInteger(a.x) && Number.isInteger(a.y); }),
    JSON.stringify(every.map(([a, b, s]) => [a + '/' + b, headAnchor(s)]).filter(([, p]) => !Number.isInteger(p.x))));

  check('an unknown species falls back to the mystery egg', spriteFor('nope', 'adult') === MYSTERY_EGG);
  check('an unknown stage falls back to that species egg', spriteFor('fox', 'nope') === SPRITES.fox.egg);
  check('the furniture has no second frame', !hasAltFrame({ w: 1, h: 1, palette: ['#000'], rows: ['0'] }));
}


// ---- where the pets who are not on show stand ----
//
// As far apart as the floor allows, at alternating depths, and never so near a wall
// that their walk takes them through it. The floor maths takes the room's real width:
// it assumed the narrowest the room can be, which squeezed everyone into the far corner
// of every wider one.
{
  const nest = { at: defaultIn('nest').at, width: defaultIn('nest').pieces[0].w };
  const carpetAt = defaultIn('carpet').at;
  const reach = ROOM.sprite / 2 + Math.ceil((ROOM.sprite * WALK_SWAY.max) / 100);
  for (const W of [128, 134, 160, 187]) {
    const [lo, hi] = playArea(nest, W);
    check(`${W}px room: the play area starts just past the nest`,
      Math.abs(lo * W - (nest.at * W + nest.width / 2 + ROOM.sprite / 3)) < 1e-9, `${lo * W}`);
    check(`${W}px room: a pet at either end, walking, stays inside the room`,
      lo * W - reach >= 0 && hi * W + reach <= W + 1e-9, JSON.stringify([lo * W, hi * W, reach]));
  }
  // The case in the screenshot: one pet besides the fox on the rug. It goes to the far
  // end of the floor from the fox, not next to it.
  const area = playArea(nest, 134);
  const [one] = spreadOut(1, area, carpetAt);
  check('one other pet goes as far from the one on show as the floor allows',
    Math.abs(one - carpetAt) === Math.max(carpetAt - area[0], area[1] - carpetAt), String(one));
  check('which keeps the two sprites wholly apart in a 134px room',
    Math.abs(one - carpetAt) * 134 >= ROOM.sprite, String(Math.abs(one - carpetAt) * 134));

  // More of them: nobody nearer anyone than they have to be.
  for (let n = 1; n <= 6; n += 1) {
    const xs = spreadOut(n, area, carpetAt);
    const all = [...xs, carpetAt].sort((a, b) => a - b);
    const gaps = all.slice(1).map((x, i) => x - all[i]);
    check(`${n} pets: one spot each, in order, inside the play area`,
      xs.length === n && xs.every((x, i) => !i || x >= xs[i - 1]) && xs.every((x) => x >= area[0] - 1e-9 && x <= area[1] + 1e-9));
    // No other split of them between the two sides does better at the closest pair.
    let best = 0;
    for (let left = 0; left <= n; left += 1) {
      const dl = left ? (carpetAt - area[0]) / left : Infinity;
      const dr = n - left ? (area[1] - carpetAt) / (n - left) : Infinity;
      best = Math.max(best, Math.min(dl, dr));
    }
    check(`${n} pets: the closest pair is as far apart as any arrangement allows`,
      Math.abs(Math.min(...gaps) - best) < 1e-9, `${Math.min(...gaps)} vs ${best}`);
  }
  check('with nobody on show, they spread wall to wall', JSON.stringify(spreadOut(3, [0.2, 0.8])) === JSON.stringify([0.2, 0.5, 0.8]));
  check('and one alone stands in the middle', spreadOut(1, [0.2, 0.8])[0] === 0.5);
  check('nobody, nowhere', spreadOut(0, area, carpetAt).length === 0);

  // Depths: neighbours never share one.
  const xs = spreadOut(5, area, carpetAt);
  const lanes = lanesFor(xs, carpetAt);
  check('every pet gets a row', lanes.every((l) => l === 'back' || l === 'front'), JSON.stringify(lanes));
  const byX = xs.map((x, i) => [x, lanes[i]]).sort((a, b) => a[0] - b[0]);
  const sameSide = (a, b) => (a[0] < carpetAt) === (b[0] < carpetAt);
  check('neighbours on the same side of the one on show stand at different depths',
    byX.every((p, i) => !i || !sameSide(p, byX[i - 1]) || p[1] !== byX[i - 1][1]), JSON.stringify(byX));
  check('and whoever stands next to the one on show stands behind it',
    byX.filter((p) => p[0] < carpetAt).slice(-1).concat(byX.filter((p) => p[0] >= carpetAt).slice(0, 1)).every((p) => p[1] === 'back'));
  check('both rows are on the floor, and inside the room with a hop and a walk',
    ROOM.lanes.back + ROOM.sprite > ROOM.floorTopY && ROOM.lanes.front + ROOM.sprite + 1 <= ROOM.base.h && ROOM.lanes.back - 2 >= 0);
  check('the back row is further back than the one on show, the front row nearer',
    ROOM.lanes.back < defaultIn('carpet').seat.y && ROOM.lanes.front > defaultIn('carpet').seat.y);
}

// ---- stars before the quest: the daily limit ----
//
// A save from before the daily quest — no `questFrom` — counted a star per tick, at most
// DAILY_STARS a day. Those stars are kept: these hold the old rules to what they were, for
// the days they still decide.
{
  const T = '2026-12-01';
  // A day log where `n` tasks were ticked on `on`, all of them on the task day `ds`.
  const ticked = (ds, n, on) => {
    let day = { oneOff: [], completed: {}, removedRecurring: [] };
    for (let i = 0; i < n; i += 1) day = withTick(day, `${ds}-${i}`, true, on);
    return { [ds]: day };
  };
  const g0 = { ...emptyGame(), baseline: 0 };

  check('a day could earn five', DAILY_STARS === 5);
  {
    const days = ticked(T, 3, T);
    check('a tick remembers the day it was made', days[T].tickedOn[`${T}-0`] === T);
    check('ticks under the limit all count', countedTicks(days, g0, T) === 3);
    check('a day earned no more than its limit', countedTicks(ticked(T, 8, T), g0, T) === 5);
  }
  {
    const days = { ...ticked('2026-11-24', 4, T), ...ticked('2026-11-25', 4, T) };
    check('catching up on old days earned at most a day\'s limit', countedTicks(days, g0, T) === 5);
    const spread = { ...ticked('2026-11-24', 4, '2026-11-24'), ...ticked('2026-11-25', 4, '2026-11-25') };
    check('ticked on the days themselves, each day earned its own', countedTicks(spread, g0, T) === 8);
  }
  {
    const old = { [T]: { completed: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`t${i}`, true])) } };
    check('ticks saved before the limit keep every star', countedTicks(old, g0, T) === 9);
    check('the old count and the new agree on an old log', countedTicks(old, g0, T) === totalCompleted(old));
  }
  {
    const days = ticked(T, 3, '2026-12-02');
    check('a day still to come earns nothing yet', countedTicks(days, g0, T) === 0);
    check('and counts once it comes', countedTicks(days, g0, '2026-12-02') === 3);
  }
  {
    let day = withTick({ completed: {} }, 'a', true, T);
    day = withTick(day, 'a', false, T);
    check('unticking forgets the tick day', !day.tickedOn && day.completed.a === false);
    const gone = withoutTask(withTick({ completed: {} }, 'a', true, T), 'a');
    check('deleting a task takes its tick and its day', !('a' in gone.completed) && !gone.tickedOn);
    const tc = tickCounts({ [T]: { completed: { a: true, b: false }, tickedOn: { a: T, b: T } } });
    check('an unticked task\'s stale day counts for nothing', tc.byDay[T] === 1 && tc.untimed === 0);
  }
  {
    // Debts written under the old rules still take from the days they were owed on.
    const g = { ...g0, debts: { '2026-12-02': 7 }, forgiven: 7 };
    check('a debt of seven takes all of the first day', dailyLimit(g, '2026-12-02') === 0 && takenBack(g, '2026-12-02') === 5);
    check('and two of the next', dailyLimit(g, '2026-12-03') === 3);
    check('and none after that', dailyLimit(g, '2026-12-04') === 5);
    const gap = { ...g, debts: { '2026-12-02': 12, '2026-12-10': 1 } };
    check('a long debt runs out before a later one', dailyLimit(gap, '2026-12-04') === 3 && dailyLimit(gap, '2026-12-05') === 5
      && dailyLimit(gap, '2026-12-10') === 4);
  }
  {
    // Unticking an old task after its star was spent: let off, and nothing owed forward.
    const days = ticked(T, 3, T);
    const spentAll = { ...g0, spent: 3 };
    check('nothing owed, nothing settled', settleDebt(spentAll, countedTicks(days, spentAll, T)) === null);
    const after = { [T]: withTick(days[T], `${T}-0`, false, T) };
    const total = countedTicks(after, spentAll, T);
    const settled = settleDebt(spentAll, total);
    check('the shortfall is let off', settled && settled.forgiven === 1 && !settled.debts, JSON.stringify(settled));
    check('the balance stays at zero, not below', stars(settled, total).balance === 0);
    check('and settling again owes nothing more', settleDebt(settled, total) === null);
    check('with stars to spare, unticking just takes one back',
      stars({ ...g0, spent: 1 }, total).balance === 1 && settleDebt({ ...g0, spent: 1 }, total) === null);
  }
  {
    check('a save that never owed reads and writes as before',
      JSON.stringify(normalizeGame({ ...emptyGame(), baseline: 3 })) === JSON.stringify({ ...emptyGame(), baseline: 3 }));
    const odd = normalizeGame({ debts: { '2026-12-02': 2, nonsense: 3, '2026-12-03': -1, '2026-12-04': 1.5 }, forgiven: 'x' });
    check('debts are read forgivingly', JSON.stringify(odd.debts) === '{"2026-12-02":2}' && odd.forgiven === undefined);
    check('an empty debts object is dropped', !('debts' in normalizeGame({ debts: {} })));
    check('before the hatchery starts, nothing is settled', settleDebt({ ...emptyGame(), spent: 2 }, 0) === null);
  }
}

// ---- the daily quest ----
{
  const T = '2026-12-01';
  const ticked = (ds, n, on, from = 0) => {
    let day = { oneOff: [], completed: {}, removedRecurring: [] };
    for (let i = from; i < from + n; i += 1) day = withTick(day, `${ds}-${i}`, true, on);
    return { [ds]: day };
  };
  const total = (days, g, today = T) => countedTicks(days, g, today);

  check('milestones at one, three and five tasks', JSON.stringify(QUEST.map((m) => m.at)) === '[1,3,5]');
  check('paying one, two and two', JSON.stringify(QUEST.map((m) => m.stars)) === '[1,2,2]' && QUEST_MAX === 5);

  // A new account: the quest and the baseline start together, and stars start at zero.
  {
    const history = ticked('2026-11-20', 4, '2026-11-20');
    const g = startQuest(emptyGame(), history, T);
    check('a new save starts the quest today', g.questFrom === T);
    check('and its baseline at the history it has', g.baseline === 4 && stars(g, total(history, g)).balance === 0);
    check('started once', startQuest(g, history, T) === null);
  }

  // Ticking reaches milestones; each is collected once.
  let g = startQuest(emptyGame(), {}, T);
  {
    const none = questDay({}, g, T);
    check('nothing ticked: nothing reached', none.ticked === 0 && none.milestones.every((m) => !m.reached) && none.collected === 0);
    check('and nothing waiting', pendingRewards({}, g, T).length === 0);

    let days = ticked(T, 1, T);
    check('a tick earns no star of its own', stars(g, total(days, g)).balance === 0);
    check('it reaches the first milestone', JSON.stringify(pendingRewards(days, g, T)) === JSON.stringify([{ date: T, at: 1, stars: 1 }]));
    check('which can\'t be collected before it is reached', claimReward(g, days, T, T, 3) === null);
    g = claimReward(g, days, T, T, 1);
    check('collecting it pays a star', stars(g, total(days, g)).balance === 1 && JSON.stringify(g.claims) === `{"${T}":[1]}`);
    check('and it is not waiting any more', pendingRewards(days, g, T).length === 0);
    check('nor can it be collected twice', claimReward(g, days, T, T, 1) === null);

    days = ticked(T, 5, T);
    check('five ticks: three and five are waiting', JSON.stringify(pendingRewards(days, g, T).map((r) => r.at)) === '[3,5]');
    g = claimReward(claimReward(g, days, T, T, 5), days, T, T, 3);
    check('collected in any order, kept in milestone order', JSON.stringify(g.claims[T]) === '[1,3,5]');
    check('a full day pays five', stars(g, total(days, g)).balance === 5 && questDay(days, g, T).collected === 5);

    days = ticked(T, 9, T);
    check('ticking more pays nothing more', pendingRewards(days, g, T).length === 0 && questStars(g) === 5);

    // Collected stars stay when tasks are unticked, and ticking again doesn't pay twice.
    const fewer = ticked(T, 2, T);
    check('unticking keeps what was collected', stars(g, total(fewer, g)).balance === 5);
    check('and owes nothing', settleDebt({ ...g, spent: 5 }, total(fewer, g)) === null);
    check('ticking back up pays nothing again', pendingRewards(ticked(T, 5, T), g, T).length === 0);
  }

  // A tick counts on the day it was made, whatever day its task is on.
  {
    const g1 = startQuest(emptyGame(), {}, T);
    const catchUp = { ...ticked('2026-11-24', 2, T), ...ticked('2026-11-25', 2, T) };
    check('catching up on old days counts toward today', questDay(catchUp, g1, T).ticked === 4);
    check('ticking ahead counts toward today', questDay(ticked('2026-12-05', 3, T), g1, T).ticked === 3);
    check('a day still to come pays nothing yet', pendingRewards(ticked(T, 3, '2026-12-02'), g1, T).length === 0);
  }

  // A reward left uncollected on an earlier day is still waiting, oldest first.
  {
    const g1 = startQuest(emptyGame(), {}, T);
    const days = { ...ticked(T, 1, T), ...ticked('2026-12-02', 3, '2026-12-02') };
    const waiting = pendingRewards(days, g1, '2026-12-02');
    check('an earlier day\'s reward waits, before today\'s', JSON.stringify(waiting.map((r) => `${r.date}:${r.at}`))
      === JSON.stringify([`${T}:1`, '2026-12-02:1', '2026-12-02:3']));
    check('and can be collected', !!claimReward(g1, days, '2026-12-02', T, 1));
  }

  // A save from before the quest keeps its stars; from the day the quest starts, ticks count
  // toward the quest instead.
  {
    const history = ticked('2026-11-30', 4, '2026-11-30');
    const todays = ticked(T, 3, T);
    const days = { ...history, ...todays };
    const old = { ...emptyGame(), baseline: 0, spent: 1 };
    check('before: seven stars, one spent', stars(old, total(days, old)).balance === 6);
    const started = startQuest(old, days, T);
    check('the quest starts today, the baseline kept', started.questFrom === T && started.baseline === 0);
    check('today\'s ticks move to the quest', stars(started, total(days, started)).balance === 3);
    check('and are paid again by collecting it', JSON.stringify(pendingRewards(days, started, T).map((r) => r.stars)) === '[1,2]');
    let c = claimReward(started, days, T, T, 1);
    c = claimReward(c, days, T, T, 3);
    check('so nothing is lost', stars(c, total(days, c)).balance === 6);
    check('and nothing before the quest is a reward', pendingRewards(days, started, T).every((r) => r.date >= T));
  }

  // The all-done bonus: today's, once, and only when every task is ticked.
  {
    const g1 = startQuest(emptyGame(), {}, T);
    check('a bonus is one star', BONUS_STARS === 1);
    check('locked until every task is done', bonusState(g1, T, false) === 'locked' && claimBonus(g1, T, false) === null);
    check('then ready', bonusState(g1, T, true) === 'ready');
    const got = claimBonus(g1, T, true);
    check('collecting pays a star', stars(got, 0).balance === 1 && JSON.stringify(got.bonus) === `["${T}"]`);
    check('once', bonusState(got, T, true) === 'claimed' && claimBonus(got, T, true) === null);
    check('and it stays when a task is unticked', bonusState(got, T, false) === 'claimed' && stars(got, 0).balance === 1);
    check('tomorrow is a new chest', bonusState(got, '2026-12-02', true) === 'ready');
    check('none before the quest has begun', bonusState({ ...emptyGame(), baseline: 0 }, T, true) === 'locked');
    const odd = normalizeGame({ bonus: [T, T, 'x', 3, '2026-11-30'] });
    check('bonus days are read forgivingly', JSON.stringify(odd.bonus) === `["2026-11-30","${T}"]`);
  }

  // Reading a save.
  {
    const odd = normalizeGame({ questFrom: 'soon', claims: { [T]: [5, 1, 1, 2, 'x'], nonsense: [1], '2026-12-02': [] } });
    check('a quest start that is not a date is dropped', !('questFrom' in odd));
    check('claims are read forgivingly', JSON.stringify(odd.claims) === `{"${T}":[1,5]}`);
    check('an empty claims object is dropped', !('claims' in normalizeGame({ claims: {} })));
    check('a save from before the quest reads as before',
      JSON.stringify(normalizeGame({ ...emptyGame(), baseline: 3 })) === JSON.stringify({ ...emptyGame(), baseline: 3 }));
  }
}

// ---- rarity ----
//
// These pass maps of their own, so the shipped tiers can change without them: two commons,
// a rare and a legendary, in the album's order. F leaves the store just those four, by
// giving every other store pet an achievement to come from.
{
  const T = { dumpling: 'common', pebble: 'common', cloudlet: 'rare', inky: 'legendary' };
  const F = { ember: 'streak-5', moonmoth: 'daily-30', sprig: 'streak-10', puddi: 'project' };
  const RICH = 1000;
  const grownAt = (tier) => { let p = 0; while (nextStage(p, tier)) p += 1; return p; };
  const adult = (id, species) => ({ id, species, progress: grownAt(T[species]) });

  check('every shipped pet has a tier', SPECIES_IDS.every((s) => TIERS.includes(SPECIES_TIERS[s])));
  check('a pet with no tier is common', tierOf('dumpling', {}) === 'common' && tierOf('dumpling', { dumpling: 'mythic' }) === 'common');
  check('a tier is read from the map', tierOf('cloudlet', T) === 'rare' && tierOf('inky', T) === 'legendary');
  check('an unopened egg has no tier', tierOf(null, T) === 'common');

  // Growth by tier: each tier's stages are its own steps, added up.
  for (const tier of TIERS) {
    const steps = TIER_STEPS[tier];
    const at = steps.reduce((acc, n) => [...acc, acc[acc.length - 1] + n], [0]);
    check(`${tier}: hatches at ${at[1]}`, stageOf(at[1] - 1, tier) === 'egg' && stageOf(at[1], tier) === 'kid');
    check(`${tier}: an adult at ${at[3]}`, stageOf(at[3] - 1, tier) === 'young' && stageOf(at[3], tier) === 'adult');
    check(`${tier}: grown at ${at[3]}`, !isFullyGrown(at[3] - 1, tier) && isFullyGrown(at[3], tier) && nextStage(at[3], tier) === null);
    check(`${tier}: the next stage costs its step`, nextStage(at[1], tier).need === steps[1]);
  }

  let g = { ...emptyGame(), baseline: 0 };
  const open0 = unlocks(g, T);
  check('a new game finds commons only', open0.common && !open0.rare && !open0.legendary && open0.adults === 0);
  check('the pool is the commons, in album order', JSON.stringify(eggPool(g, T, F)) === '["dumpling","pebble"]');
  check('two eggs are waiting for them', eggsWaiting(g, T, F) === 2 && eggBlock(g, T, F) === null);

  g = buyEgg(g, RICH, 'e1', T, F); g = buyEgg(g, RICH, 'e2', T, F);
  check('two eggs bought', !!g && g.eggs.length === 2);
  check('a third has no new pet to hold, so is not sold', buyEgg(g, RICH, 'e3', T, F) === null && eggsWaiting(g, T, F) === 0);
  check('and the store hears why: the eggs hold them', eggBlock(g, T, F)?.reason === 'held');

  g = openEgg(g, 'e1', 0, T, F);
  check('the first roll is the first pet', g.eggs[0].species === 'dumpling');
  g = openEgg(g, 'e2', 0, T, F);
  check('an egg never holds a pet you have', g.eggs[1].species === 'pebble');
  check('with every common found, rare waits on two adults',
    JSON.stringify(eggBlock(g, T, F)) === JSON.stringify({ reason: 'rare', need: RARE_AFTER_ADULTS }));

  const rows = collection(g, T);
  check('collection rows carry their tier', rows.every((r) => r.tier === 'common'));
  check('an unopened egg row has none', collection({ ...g, eggs: [...g.eggs, { id: 'x', species: null, progress: 0 }] }, T)
    .find((r) => r.id === 'x').tier === null);

  // Raise them: an egg grows into a creature with the same id.
  const raise = (game, id) => {
    let h = selectPet(game, id);
    for (let i = 0; i < 200 && h; i += 1) { const next = feed(h, RICH, id, T); if (!next) break; h = next; }
    return h;
  };
  g = raise(g, 'e1');
  check('one adult: one more to go', JSON.stringify(eggBlock(g, T, F)) === JSON.stringify({ reason: 'rare', need: 1 }));
  g = raise(g, 'e2');
  check('two adults unlock rare', unlocks(g, T).rare && !unlocks(g, T).legendary);
  check('the rare pet is the pool', JSON.stringify(eggPool(g, T, F)) === '["cloudlet"]' && eggsWaiting(g, T, F) === 1);

  g = buyEgg(g, RICH, 'e3', T, F);
  check('an egg for it is sold', !!g);
  g = openEgg(g, 'e3', 12345, T, F);
  check('and holds it', g.eggs.find((e) => e.id === 'e3').species === 'cloudlet');
  check('legendary waits on a rare adult', eggBlock(g, T, F)?.reason === 'legendary');
  g = raise(g, 'e3');
  check('a rare adult unlocks legendary', unlocks(g, T).legendary && JSON.stringify(eggPool(g, T, F)) === '["inky"]');
  g = openEgg(buyEgg(g, RICH, 'e4', T, F), 'e4', 3, T, F);
  check('the legendary pet comes out of the next egg', g.eggs.find((e) => e.id === 'e4').species === 'inky');
  check('with every pet found, there is nothing left', eggBlock(g, T, F)?.reason === 'all' && buyEgg(g, RICH, 'e5', T, F) === null);

  // Weighted, each pet on its own: dumpling 0–5, cloudlet 6–8, pebble 9–14, then round again.
  const both = { ...emptyGame(), baseline: 0, creatures: [adult('a', 'inky'), adult('b', 'inky')], eggs: [{ id: 'e', species: null, progress: 0 }] };
  check('the pool for a weighted roll', JSON.stringify(eggPool(both, T, F)) === '["dumpling","cloudlet","pebble"]');
  const rolled = (pick) => openEgg(both, 'e', pick, T, F).eggs[0].species;
  check('weights are per pet', TIER_WEIGHT.common === 6 && TIER_WEIGHT.rare === 3 && TIER_WEIGHT.legendary === 1);
  check('rolls 0 and 5 are the dumpling', rolled(0) === 'dumpling' && rolled(5) === 'dumpling');
  check('rolls 6 and 8 are the cloudlet', rolled(6) === 'cloudlet' && rolled(8) === 'cloudlet');
  check('rolls 9 and 14 are the pebble', rolled(9) === 'pebble' && rolled(14) === 'pebble');
  check('roll 15 comes round to the dumpling', rolled(15) === 'dumpling');
  check('a negative or fractional roll still opens', rolled(-7.9) === 'cloudlet');

  // Eggs bought before rarity: more unopened eggs than new pets. They still open.
  const old = { ...emptyGame(), baseline: 0, eggs: ['a', 'b', 'c'].map((id) => ({ id, species: null, progress: 0 })) };
  let o = openEgg(old, 'a', 0, T, F); o = openEgg(o, 'b', 0, T, F); o = openEgg(o, 'c', 0, T, F);
  check('an old egg past the pool opens into a pet you lack', JSON.stringify(o.eggs.map((e) => e.species)) === '["dumpling","pebble","cloudlet"]');
  const full = { ...emptyGame(), baseline: 0, creatures: SPECIES_IDS.map((s, i) => adult(`c${i}`, s)), eggs: [{ id: 'z', species: null, progress: 0 }] };
  check('and with nothing left, into any pet', SPECIES_IDS.includes(openEgg(full, 'z', 1, T, F).eggs[0].species));
  check('repeats you already had count as found', eggBlock({ ...full, eggs: [] }, T, F)?.reason === 'all');

  // Rarer pets take more meals; feeding stops at the tier's own end.
  check('a grown pet is not fed', feed({ ...emptyGame(), baseline: 0, creatures: [adult('c', 'cloudlet')] }, RICH, 'c', T) === null);
  check('the album carries the tier', album({ ...emptyGame(), creatures: [adult('c', 'dumpling')] })[0].tier === 'common');
}

// ---- hidden achievements ----
//
// These pass a `from` map of their own, the same as the shipped one today — Ember from a
// 5-day streak, Moonmoth from 30 days running of an every-day task — so that retuning the art
// does not rewrite them.
{
  const FROM = { ember: 'streak-5', moonmoth: 'daily-30' };
  const T = '2026-12-01';
  const ago = (n) => { const d = new Date(Date.UTC(2026, 11, 1 - n)); return d.toISOString().slice(0, 10); };
  // `n` days running ending `end` days ago, a task ticked on each.
  const run = (n, end = 0, id = 'x') => Object.fromEntries(Array.from({ length: n }, (_, i) => [ago(end + i), { completed: { [id]: true } }]));

  check('ids are fixed names', JSON.stringify(ACHIEVEMENTS.map((a) => a.id)) === '["streak-5","streak-10","project","daily-30"]');
  check('the numbers are tuning', STREAK_EGGS[0] === 5 && STREAK_EGGS[1] === 10 && PROJECT_TASKS === 5 && DAILY_RUN === 30);

  // Streaks: the best run ever, so history counts.
  const four = achievementFacts({ days: run(4), today: T });
  check('a 4-day streak earns nothing', four.streak === 4 && earnedAchievements(four).length === 0);
  check('5 days earns the first', JSON.stringify(earnedAchievements(achievementFacts({ days: run(5), today: T }))) === '["streak-5"]');
  const old = achievementFacts({ days: run(12, 40), today: T });
  check('a best run of 12 long ago earns both', old.streak === 12
    && JSON.stringify(earnedAchievements(old)) === '["streak-5","streak-10"]');

  // Projects: an achieved project goal with more than PROJECT_TASKS of its tasks ticked.
  const goals = [{ id: 'p', kind: 'project', achievedDate: T }, { id: 'o', kind: 'ongoing' }, { id: 'q', kind: 'project', achievedDate: null }];
  const projectDays = (n, goal = 'p') => ({ [T]: {
    oneOff: Array.from({ length: n }, (_, i) => ({ id: `t${i}`, name: 'x', goalId: goal })),
    completed: Object.fromEntries(Array.from({ length: n }, (_, i) => [`t${i}`, true])),
  } });
  check('five tasks are not more than five', achievementFacts({ days: projectDays(5), goals, today: T }).project === 5
    && !earnedAchievements(achievementFacts({ days: projectDays(5), goals, today: T })).includes('project'));
  check('six on an achieved project earn it', earnedAchievements(achievementFacts({ days: projectDays(6), goals, today: T })).includes('project'));
  check('not on a project still open', achievementFacts({ days: projectDays(9, 'q'), goals, today: T }).project === 0);
  check('nor on a goal that is not a project', achievementFacts({ days: projectDays(9, 'o'), goals, today: T }).project === 0);
  const withRepeat = { ...projectDays(4), [ago(1)]: { completed: { r: true } }, [ago(2)]: { completed: { r: true } } };
  check('a repeating task of the project counts each tick',
    achievementFacts({ days: withRepeat, recurring: [{ id: 'r', goalId: 'p', createdDate: ago(9) }], goals, today: T }).project === 6);

  // Every-day repeats: 30 days running, a gap ends the run.
  const daily = { id: 'd', name: 'Walk', createdDate: ago(60), days: [0, 1, 2, 3, 4, 5, 6] };
  check('29 days running is not enough', achievementFacts({ days: run(29, 0, 'd'), recurring: [daily], today: T }).daily === 29);
  check('30 days running earns it', earnedAchievements(achievementFacts({ days: run(30, 0, 'd'), recurring: [daily], today: T })).includes('daily-30'));
  const gap = { ...run(20, 0, 'd'), ...run(20, 21, 'd') };
  check('a missed day ends the run', achievementFacts({ days: gap, recurring: [daily], today: T }).daily === 20);
  check('a weekday-only repeat is not every day',
    achievementFacts({ days: run(40, 0, 'd'), recurring: [{ ...daily, days: [1, 2, 3, 4, 5] }], today: T }).daily === 0);
  check('nor a monthly one', achievementFacts({ days: run(40, 0, 'd'), recurring: [{ ...daily, freq: 'monthly' }], today: T }).daily === 0);
  check('a repeat with no days given is every day', achievementFacts({ days: run(30, 0, 'd'), recurring: [{ ...daily, days: [] }], today: T }).daily === 30);
  check('days after it ended do not count',
    achievementFacts({ days: run(30, 0, 'd'), recurring: [{ ...daily, endDate: ago(10) }], today: T }).daily === 20);

  // Eggs: once each, only with a pet drawn for it, and only with room on the shelf.
  const facts = achievementFacts({ days: run(12), today: T });
  let g = { ...emptyGame(), baseline: 0 };
  check('Ember\'s egg waits; streak-10 has no pet', JSON.stringify(giftsWaiting(g, facts, FROM)) === '[{"id":"streak-5","species":"ember"}]');
  check('nothing waits without a pet from it', giftsWaiting(g, facts, {}).length === 0);
  g = acceptGift(g, 'streak-5', 'gift1', facts, FROM);
  check('taking it in adds an opened egg of Ember', !!g && JSON.stringify(g.eggs) === '[{"id":"gift1","species":"ember","progress":0}]');
  check('and writes the achievement down', JSON.stringify(g.gifts) === '["streak-5"]');
  check('so it never pays again', giftsWaiting(g, facts, FROM).length === 0 && acceptGift(g, 'streak-5', 'gift2', facts, FROM) === null);
  check('an achievement not met gives nothing', acceptGift({ ...emptyGame() }, 'daily-30', 'z', facts, FROM) === null);
  const full = { ...emptyGame(), baseline: 0, eggs: ['a', 'b', 'c'].map((id) => ({ id, species: 'dumpling', progress: 0 })) };
  check('a full shelf leaves it on the doorstep', acceptGift(full, 'streak-5', 'g', facts, FROM) === null
    && giftsWaiting(full, facts, FROM).length === 1);
  check('a space lets it in', !!acceptGift({ ...full, eggs: full.eggs.slice(1) }, 'streak-5', 'g', facts, FROM));

  // Achievement pets never come out of a store egg.
  const STORE = '["dumpling","cloudlet","pebble","sprig","puddi","inky"]';
  check('the store\'s pets leave them out', JSON.stringify(storePets(FROM)) === STORE, JSON.stringify(storePets(FROM)));
  check('so does the egg pool', JSON.stringify(eggPool({ ...emptyGame(), baseline: 0 }, {}, FROM)) === STORE);
  const both = { ...emptyGame(), baseline: 0, creatures: JSON.parse(STORE).map((species, i) => ({ id: `c${i}`, species, progress: 0 })) };
  check('with every store pet found, there is nothing left to buy', eggBlock(both, {}, FROM)?.reason === 'all');
  check('and an old egg opens into a store pet', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].every((pick) =>
    JSON.parse(STORE).includes(openEgg({ ...both, eggs: [{ id: 'e', species: null, progress: 0 }] }, 'e', pick, {}, FROM).eggs[0].species)));

  // The collection's greyed-out pets.
  const dex = undiscovered({ ...emptyGame(), creatures: [{ id: 'a', species: 'dumpling', progress: 0 }] }, FROM);
  check('pets not yet had, with where they come from', JSON.stringify(dex) === JSON.stringify([
    { species: 'cloudlet', from: null }, { species: 'pebble', from: null }, { species: 'ember', from: 'streak-5' },
    { species: 'sprig', from: null }, { species: 'moonmoth', from: 'daily-30' }, { species: 'puddi', from: null },
    { species: 'inky', from: null },
  ]), JSON.stringify(dex));
  check('an opened egg counts as had', !undiscovered({ ...emptyGame(), eggs: [{ id: 'e', species: 'ember', progress: 0 }] }, FROM)
    .some((d) => d.species === 'ember'));

  // Reading a save.
  check('gifts are read forgivingly, unknown ones kept',
    JSON.stringify(normalizeGame({ gifts: ['streak-5', 'streak-5', 3, '', 'from-later'] }).gifts) === '["streak-5","from-later"]');
  check('an empty gifts list is dropped', !('gifts' in normalizeGame({ gifts: [] })));
}

// ---- every pet has a line about it ----
{
  const { LANGUAGES } = await import('../src/i18n/strings.js');
  for (const lang of LANGUAGES) {
    const missing = SPECIES_IDS.filter((s) => !lang.strings[`about.${s}`]);
    check(`${lang.id}: every pet has a line about it`, missing.length === 0, JSON.stringify(missing));
  }
  // A pet's name is its name in every language: English, and no other table renames it.
  check('every pet has an English name', SPECIES_IDS.every((s) => LANGUAGES[0].strings[`species.${s}`]));
  check('and no other language translates it',
    LANGUAGES.slice(1).every((l) => SPECIES_IDS.every((s) => !(`species.${s}` in l.strings))));
}

// ---- asleep ----
{
  check('daytime pets sleep 21 to 7, nocturnal ones 9 to 17',
    JSON.stringify(SLEEP_HOURS) === JSON.stringify({ day: [21, 7], nocturnal: [9, 17] }));
  check('Moonmoth is nocturnal', JSON.stringify(SPECIES_NOCTURNAL) === '["moonmoth"]');
  check('a daytime pet sleeps through the night', [21, 23, 0, 6].every((h) => isAsleep('dumpling', 'kid', h)));
  check('and is up by day', [7, 12, 20].every((h) => !isAsleep('dumpling', 'kid', h)));
  check('a nocturnal one sleeps by day', [9, 12, 16].every((h) => isAsleep('moonmoth', 'adult', h)));
  check('and is up at night', [8, 17, 23, 2].every((h) => !isAsleep('moonmoth', 'adult', h)));
  check('an egg never sleeps', !isAsleep('dumpling', 'egg', 23) && !isAsleep(null, 'adult', 23));
}

// ---- archived pets ----
//
// Fox, Frog and Tabby Cat are archived: none is found any more, but one you have stays yours,
// drawn, named and growing as before.
{
  check('the shipped archive is the first three pets', JSON.stringify(SPECIES_ARCHIVED) === '["fox","frog","cat"]');
  check('an archived pet is still drawn', SPECIES_ARCHIVED.every((s) => STAGES.every((st) => !!SPRITES[s][st])));
  check('the store never sells one', SPECIES_ARCHIVED.every((s) => !storePets().includes(s)));
  check('without the archive it would', JSON.stringify(storePets({}, [])) === JSON.stringify(SPECIES_IDS));
  check('an archived pet cannot come from an achievement too', SPECIES_ARCHIVED.every((s) => !SPECIES_FROM[s]));
  const shelf = { ...emptyGame(), baseline: 0, eggs: [{ id: 'e', species: null, progress: 0 }] };
  const opened = Array.from({ length: 40 }, (_, pick) => openEgg(shelf, 'e', pick).eggs[0].species);
  check('no egg opens into one, whatever the roll', opened.every((s) => !SPECIES_ARCHIVED.includes(s)), JSON.stringify(opened));
  const everyStore = { ...emptyGame(), baseline: 0,
    creatures: storePets().map((species, i) => ({ id: `c${i}`, species, progress: 0 })), eggs: [{ id: 'z', species: null, progress: 0 }] };
  check('nor an old egg with nothing new left', !SPECIES_ARCHIVED.includes(openEgg(everyStore, 'z', 7).eggs[0].species));
  check('and having none of them still counts as every pet found', eggBlock({ ...everyStore, eggs: [] })?.reason === 'all');
  check('they are not greyed out as pets to find', undiscovered(emptyGame()).every((d) => !SPECIES_ARCHIVED.includes(d.species)));

  const kept = { ...emptyGame(), baseline: 0, active: 'f', creatures: [{ id: 'f', species: 'fox', progress: 0 }] };
  check('one you own is in your collection', collection(kept).some((r) => r.species === 'fox'));
  check('and in the album', album(kept).some((r) => r.species === 'fox'));
  check('and drawn', !!spriteFor('fox', 'egg'));
  const fed = feed(kept, 1000, 'f');
  check('and still grows', !!fed && fed.creatures[0].progress === 1);
}

console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exitCode = 1;
