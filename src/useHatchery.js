import { useEffect, useMemo, useState } from 'react';
import { useDurableValue } from './useStore';
import { genId } from './ids';
import { spriteFor, MYSTERY_EGG } from './pixels';
import {
  emptyGame, normalizeGame, stars, buyEgg, buyItem, openEgg, selectPet, feed, migrate, iconFor, pinIcon, clearIcon,
  totalCompleted, countedTicks, settleDebt, startQuest, questDay, pendingRewards, claimReward,
  bonusState, claimBonus, achievementFacts, giftsWaiting, acceptGift, undiscovered, MAX_EGGS,
} from './game';

// The picture you pinned, mirrored to this device.
//
// The pin lives in the `game` blob, which is exactly what the loading screen is waiting
// for — so the screen that waits for your pet could never show it. A copy here is read
// before the first paint and written whenever the pin changes, which costs one tiny
// localStorage entry and means the app opens on your creature rather than on a generic
// egg that swaps a second later.
//
// It is a cache, not state: `iconFor` still validates the real pin against the album,
// and an unknown species falls back to the mystery egg by itself.
const BOOT_ICON_KEY = 'ledger-boot-icon';
const readBootIcon = () => {
  try {
    const raw = localStorage.getItem(BOOT_ICON_KEY);
    const icon = raw ? JSON.parse(raw) : null;
    return icon && icon.species && icon.stage ? icon : null;
  } catch (e) { return null; }
};

// The hatchery: the game blob, the rules in game.js applied to it, and the app's face.
//
// Stars are earned from the day log and never written back to it, which is why `days`
// comes in from useTasks rather than living here: the daily quest reads the day's ticks,
// `total` is what ticks from before the quest earned (countedTicks), and `completed`, every
// tick there is, is only for bringing a save from before feeding up to date.
// `allDone` is whether today has tasks and every one is ticked, for the all-done bonus.
// `recurring` and `goals` are for the hidden achievements, which read the whole history.
export default function useHatchery(store, { days, todayStr, allDone, recurring = [], goals = [] }) {
  const stored = useDurableValue(store, {
    key: 'game', backup: 'game', label: 'error.label.game', empty: emptyGame, read: normalizeGame,
    accepts: (v) => !!v && typeof v === 'object' && !Array.isArray(v),
  });
  const save = stored.save;

  // Growing is something you do now — feeding writes the progress and settles the
  // consequences on the spot — so nothing here watches the task count except this one
  // fold, which brings a save written under the old auto-growth rules up to date.
  const gameNorm = useMemo(() => normalizeGame(stored.value), [stored.value]);
  const completed = useMemo(() => totalCompleted(days), [days]);
  const game = useMemo(() => migrate(gameNorm, completed), [gameNorm, completed]);
  const total = useMemo(() => countedTicks(days, game, todayStr), [days, game, todayStr]);
  const quest = useMemo(() => questDay(days, game, todayStr), [days, game, todayStr]);
  const pending = useMemo(() => pendingRewards(days, game, todayStr), [days, game, todayStr]);
  const facts = useMemo(() => achievementFacts({ days, recurring, goals, today: todayStr }), [days, recurring, goals, todayStr]);
  const gift = useMemo(() => giftsWaiting(game, facts)[0] || null, [game, facts]);
  // migrate returns the same object when there is nothing to do, so this writes once,
  // on the first load of an old save, and never again.
  useEffect(() => { if (game !== gameNorm) save(game); }, [game, gameNorm]);

  // The baseline and the quest's first day are written once, the first time the hatchery
  // sees this account (or, for the quest, the first time it runs on a save from before
  // it): until the baseline exists there is nothing to earn above, which is how stars
  // start at zero without a migration. Gated on loading so it is set from the real
  // history, not from the empty log the app holds before the first read returns.
  useEffect(() => {
    if (store.loading) return;
    const next = startQuest(game, days, todayStr);
    if (next) save(next);
  }, [store.loading, game, days, todayStr]);

  // Unticking a task from before the quest whose star was already spent: the balance stays
  // at zero and the shortfall is let off. Watching the numbers rather than the untick
  // catches it however it happened — a goal's page, another device, a restored backup.
  useEffect(() => {
    if (store.loading) return;
    const next = settleDebt(game, total);
    if (next) save(next);
  }, [store.loading, game, total]);

  // The app's face: the picture you pinned, or the generic egg. Nothing else sets it —
  // it used to follow whatever you were raising, which meant the icon changed under you
  // every time a creature grew. The rule lives in game.js so the album can show which
  // of the two modes it is in without re-deriving it.
  const face = iconFor(game);

  // Keep the device's copy in step with the real pin, so the next cold start opens on
  // it. Written on every change rather than on pin, which also covers unpinning and a
  // pin that the album no longer backs.
  useEffect(() => {
    try {
      if (face) localStorage.setItem(BOOT_ICON_KEY, JSON.stringify(face));
      else localStorage.removeItem(BOOT_ICON_KEY);
    } catch (e) { /* private mode, blocked storage: the egg is a fine fallback */ }
  }, [face && face.species, face && face.stage]);

  // Read once, before anything has loaded. useState's initialiser rather than a ref so
  // it is not re-read on every render.
  const [bootIcon] = useState(readBootIcon);

  // Each rule returns null when it can't — no stars, nothing to feed, already grown —
  // and the button is disabled for the same reasons, so a null is simply not saved.
  const apply = (next) => { if (next) save(next); };

  return {
    game,
    total,
    balance: stars(game, total).balance,
    // Today's quest, and every reward reached and not yet collected, oldest first.
    quest,
    pending,
    collect: (date, at) => apply(claimReward(game, days, todayStr, date, at)),
    // The hidden achievements' eggs: the first one earned and not yet taken in, whether the
    // shelf has room for it (if not, it waits on the doorstep), and taking it in.
    gift,
    giftFits: game.eggs.length < MAX_EGGS,
    acceptGift: (id) => apply(acceptGift(game, id, genId(), facts)),
    // The pets not yet had, for the collection to show greyed out.
    dex: undiscovered(game),
    // Today's all-done bonus: 'locked', 'ready' or 'claimed'.
    bonus: bonusState(game, todayStr, allDone),
    collectBonus: () => apply(claimBonus(game, todayStr, allDone)),
    faceSprite: face ? spriteFor(face.species, face.stage) : MYSTERY_EGG,
    bootSprite: bootIcon ? spriteFor(bootIcon.species, bootIcon.stage) : MYSTERY_EGG,

    open: (id) => apply(openEgg(game, id, Math.floor(Math.random() * 100000))),
    select: (id) => apply(selectPet(game, id)),
    feed: () => apply(feed(game, total)),
    pin: (species, stage) => apply(pinIcon(game, species, stage)),
    unpin: () => save(clearIcon(game)),
    buyEgg: () => apply(buyEgg(game, total, genId())),
    // One handler for everything in the catalogue, because the catalogue is what decides
    // what is in it. buyItem puts a slot item in its slot as well, so a bought wallpaper
    // is on the wall rather than in a drawer.
    buyItem: (itemId) => apply(buyItem(game, total, itemId)),

    // A backup carries the game as the app reads it — normalised and brought up to date —
    // rather than whatever was last written.
    stored: [{ ...stored.slice, snapshot: () => game }],
  };
}
