import { launch, check, report, daysAgo, abort } from './harness.mjs';
// Thresholds from the app, never literals: this suite has to survive the pacing being
// put back to [5, 10, 15].
import { STAGE_AT } from '../../src/game.js';
// The catalogue, so that what the room should look like is read from the same file
// the app reads it from rather than copied into assertions that then go stale.
import { ROOM, LAYER, itemById } from '../../src/items.js';
// The art itself, so that where a heart ought to land is worked out from the drawing
// in this file rather than taken on trust from the code that places it.
import { SPRITES, SPECIES_IDS, STAGES } from '../../src/pixels.js';
const [, KID_AT, YOUNG_AT, ADULT_AT] = STAGE_AT;

const GID = 'g1';
const seed = (game, nHistory = 0) => {
  const days = {};
  for (let i = 1; i <= nHistory; i++) {
    days[daysAgo(i)] = { oneOff: [{ id: 'o' + i, name: 'x', goalId: GID }], completed: { ['o' + i]: true }, removedRecurring: [] };
  }
  return {
    goals: JSON.stringify([{ id: GID, name: 'Home', kind: 'ongoing' }]),
    'recurring-tasks': JSON.stringify([
      { id: 'r1', name: 'Water plants', goalId: GID, freq: 'weekly', days: [0, 1, 2, 3, 4, 5, 6], createdDate: daysAgo(60) },
    ]),
    presets: JSON.stringify([]),
    'all-days': JSON.stringify(days),
    groceries: JSON.stringify({ items: [] }),
    game: JSON.stringify(game),
  };
};

const openPet = async (page) => {
  await page.locator('.dt-tab[data-tab="pet"]').click();
  await page.waitForSelector(".dt-room");
};

// One egg waiting to hatch and one grown fox, which is the case that exercises both
// zones and both naming rules at once.
const mixed = {
  baseline: 0, spent: 0,
  eggs: [{ id: 'egg-1', species: 'frog', progress: 0 }],
  creatures: [{ id: 'cre-1', species: 'fox', progress: ADULT_AT }],
  activeId: null, activeFrom: 0, icon: null,
};

// The room, measured. Positions are relative to the room's own box so an assertion
// reads as "the egg is in the nest" rather than as viewport arithmetic.
const layout = (page) => page.locator('.dt-room').evaluate((room) => {
  const base = room.getBoundingClientRect();
  const rel = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left - base.left, right: r.right - base.left,
      top: r.top - base.top, bottom: r.bottom - base.top,
      w: Math.round(r.width), h: Math.round(r.height),
      cx: r.left + r.width / 2 - base.left, cy: r.top + r.height / 2 - base.top,
    };
  };
  const style = getComputedStyle(room);
  // Pieces are named by their art rather than found by position in the DOM, and the
  // name is the catalogue's own (`nest_back`, `carpet`), read from the markup. It used to
  // be dug out of the picture's file name, which only exists on the dev server: a
  // build inlines every one of these as a data URI with no name in it at all.
  const pieces = [...room.querySelectorAll('.dt-room-piece')].map((el) => ({
    art: el.dataset.art || '',
    z: Number(getComputedStyle(el).zIndex),
    ...rel(el),
  }));
  return {
    room: { w: Math.round(base.width), h: Math.round(base.height) },
    scale: Number(style.getPropertyValue('--s')),
    tile: room.dataset.tile || '',
    tileSize: style.backgroundSize,
    repeat: style.backgroundRepeat,
    pieces,
    pets: [...room.querySelectorAll('.dt-resident')].map((el) => ({
      title: el.getAttribute('title'),
      label: el.getAttribute('aria-label'),
      tag: el.tagName,
      shown: el.classList.contains('active'),
      walks: el.classList.contains('walks'),
      z: Number(getComputedStyle(el).zIndex),
      ...rel(el),
    })),
  };
});

async function run() {
  // ---- the room is the supplied scene ----
  {
    const { browser, page, errors } = await launch({ seed: seed({ ...mixed, activeId: 'egg-1' }) });
    await openPet(page);
    const L = await layout(page);

    // 128x72 drawn at a whole number. The test window is 402 wide, so x3.
    check('the room is drawn at a whole-number scale', L.scale === 3, String(L.scale));
    check('and is 72 base pixels tall', L.room.h === 72 * L.scale, JSON.stringify(L.room));
    check('it runs the full width of the screen', L.room.w === 402, JSON.stringify(L.room));
    check('the wallpaper tiles rather than stretching', /repeat-x/.test(L.repeat), L.repeat);
    check('one tile wide, full height', L.tileSize === `${32 * L.scale}px 100%`, L.tileSize);
    check('the wallpaper is the default wall', L.tile === 'rose-pine-dawn', L.tile);

    // Each piece is drawn where the catalogue says, at the size the catalogue says.
    // The numbers come from items.js rather than from here, so the one place a piece
    // of furniture is described is the one place it has to be changed.
    const at = (name) => L.pieces.find((p) => p.art === name);
    const ITEM = (id) => itemById(id);
    const drawn = [
      ['nest_back', ITEM('nest-woven'), ITEM('nest-woven').pieces[0]],
      ['carpet', ITEM('carpet-round'), ITEM('carpet-round').pieces[0]],
    ];
    drawn.forEach(([name, item, spec]) => {
      const piece = at(name);
      check(`${name} is drawn`, !!piece, JSON.stringify(L.pieces.map((p) => p.art)));
      check(`${name} is ${spec.w}x${spec.h} base px`,
        piece.w === spec.w * L.scale && piece.h === spec.h * L.scale, JSON.stringify(piece));
      check(`${name} sits at ${item.at} across`, Math.abs(piece.cx / L.room.w - item.at) < 0.01,
        String(piece.cx / L.room.w));
      check(`${name} is at base y ${spec.y}`, Math.abs(piece.top - spec.y * L.scale) < 1, String(piece.top));
      check(`${name} sits at its named depth`, piece.z === spec.layer, `${piece.z} vs ${spec.layer}`);
    });
    check('everything on the floor layer is below the floor line',
      L.pieces.filter((p) => p.z === LAYER.floor).every((p) => p.top > ROOM.floorTopY * L.scale),
      JSON.stringify(L.pieces.map((p) => [p.art, p.top])));
    check('the scenery cannot be tapped',
      await page.locator('.dt-room-piece').evaluateAll((els) => els.every((e) => getComputedStyle(e).pointerEvents === 'none')));
    check('and is hidden from assistive tech',
      await page.locator('.dt-room-piece').evaluateAll((els) => els.every((e) => e.getAttribute('aria-hidden') === 'true')));

    // Nothing is in the room that is not owned: the default three slots, and no more.
    check('an unbought accessory is not in the room', !at('cushion'), JSON.stringify(L.pieces.map((p) => p.art)));

    // The one on show here is an egg, so it is in the nest, the nest's front rim is
    // drawn over it, and nothing is on the carpet.
    check('an egg on show puts the front rim up', !!at('nest_front'), JSON.stringify(L.pieces.map((p) => p.art)));
    check('and leaves the carpet empty, so no shadow', !at('shadow'), JSON.stringify(L.pieces.map((p) => p.art)));
    const egg = L.pets.find((p) => p.shown);
    const nest = at('nest_back');
    check('the egg is centred on the nest', Math.abs(egg.cx - nest.cx) < 2, JSON.stringify([egg.cx, nest.cx]));
    check('and sits inside it, not on top of it', egg.bottom > nest.top && egg.bottom < nest.bottom + 2,
      JSON.stringify([egg, nest]));
    // The whole reason the rim is a layer of its own: it goes over the egg, which is
    // what makes the egg sit inside the nest rather than on top of it.
    const order = await page.locator('.dt-room').evaluate((r) => ({
      egg: Number(getComputedStyle(r.querySelector('.dt-resident.active')).zIndex),
      others: [...r.querySelectorAll('.dt-resident:not(.active)')].map((e) => Number(getComputedStyle(e).zIndex)),
    }));
    check('the rim is drawn over the egg', at('nest_front').z > order.egg,
      JSON.stringify([at('nest_front').z, order.egg]));
    check('but not over anyone standing in front of the nest',
      order.others.every((z) => z > at('nest_front').z), JSON.stringify(order));
    check('and the back of the nest is behind the egg', at('nest_back').z < order.egg,
      JSON.stringify([at('nest_back').z, order.egg]));

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a bought accessory is in the room, at its fixed spot ----
  //
  // The whole buy-it-and-see-it path, which is what the catalogue is for: the same
  // save with one id added to `owned` puts a piece of furniture in the room, at the
  // place and depth items.js gives it, with no other difference anywhere.
  {
    const cushion = itemById('cushion');
    const spec = cushion.pieces[0];
    const { browser, page, errors } = await launch({
      seed: seed({ ...mixed, activeId: 'cre-1', owned: ['cushion'] }),
    });
    await openPet(page);
    const L = await layout(page);
    const piece = L.pieces.find((p) => p.art === 'cushion');

    check('an owned accessory is in the room', !!piece, JSON.stringify(L.pieces.map((p) => p.art)));
    check('at the size the catalogue gives it',
      piece.w === spec.w * L.scale && piece.h === spec.h * L.scale, JSON.stringify(piece));
    check('at its fixed spot', Math.abs(piece.cx / L.room.w - cushion.at) < 0.01, String(piece.cx / L.room.w));
    check('on the floor, behind the pets', piece.z === LAYER.floor && piece.z < LAYER.pets, String(piece.z));
    check('inside the room', piece.left > -1 && piece.right < L.room.w + 1, JSON.stringify(piece));

    // The reason it is in that corner rather than in the inviting-looking gap between
    // the nest and the rug: this is the one patch of floor nobody can stand on.
    check('and nobody is standing on it',
      L.pets.every((p) => p.right < piece.left || p.left > piece.right),
      JSON.stringify(L.pets.map((p) => [p.left, p.right])));

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a hatched pet stands on the carpet ----
  {
    const onMat = { ...mixed, activeId: 'cre-1' };
    const { browser, page, errors } = await launch({ seed: seed(onMat) });
    await openPet(page);
    const L = await layout(page);
    const carpet = L.pieces.find((p) => p.art === 'carpet');
    const shadow = L.pieces.find((p) => p.art === 'shadow');
    const pet = L.pets.find((p) => p.shown);

    check('a hatched pet on show stands on the carpet', Math.abs(pet.cx - carpet.cx) < 2, JSON.stringify([pet.cx, carpet.cx]));
    check('with its feet on it', pet.bottom > carpet.top && pet.bottom < carpet.bottom + 2, JSON.stringify([pet, carpet]));
    check('and a shadow under it', !!shadow && Math.abs(shadow.cx - carpet.cx) < 2, JSON.stringify(shadow));
    // The egg in this save is not the one on show, and it is in the nest all the
    // same: an egg's place is the nest, not a reward for being selected.
    const nest = L.pieces.find((p) => p.art === 'nest_back');
    const egg = L.pets.find((p) => /Egg/.test(p.title));
    check('the egg is in the nest even though a creature is on show',
      !!egg && Math.abs(egg.cx - nest.cx) < 3, JSON.stringify([egg && egg.cx, nest.cx]));
    check('so the front rim is up', !!L.pieces.find((p) => p.art === 'nest_front'),
      JSON.stringify(L.pieces.map((p) => p.art)));
    check('the one on show does not wander off its carpet', !pet.walks, JSON.stringify(pet));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- everyone else mills about ----
  {
    const crowd = {
      baseline: 0, spent: 0,
      eggs: [{ id: 'e1', species: 'frog', progress: 0 }, { id: 'e2', species: null, progress: 0 }],
      creatures: [
        { id: 'c1', species: 'fox', progress: ADULT_AT },
        { id: 'c2', species: 'inky', progress: KID_AT },
        { id: 'c3', species: 'cat', progress: YOUNG_AT },
      ],
      activeId: 'c1', icon: null,
    };
    const { browser, page, errors } = await launch({ seed: seed(crowd) });
    await openPet(page);
    const L = await layout(page);
    const shown = L.pets.find((p) => p.shown);
    const rest = L.pets.filter((p) => !p.shown);

    check('the unopened egg stays out of the room', L.pets.length === 4, String(L.pets.length));
    check('everyone else is in it', rest.length === 3, String(rest.length));
    // Only what has hatched walks. The opened egg is in the nest, which is not the
    // play area and never was.
    const afoot = rest.filter((p) => !/Egg/.test(p.title));
    check('every hatched creature wanders', afoot.every((p) => p.walks), JSON.stringify(rest.map((p) => [p.title, p.walks])));
    check('and the egg does not', rest.filter((p) => /Egg/.test(p.title)).every((p) => !p.walks),
      JSON.stringify(rest.map((p) => [p.title, p.walks])));
    // The failure this replaced: a seeded x put a cat eight pixels behind a fox, which
    // at this size is a cat you cannot see at all.
    //
    // Four pets, a nest and a rug want more than the 128 base pixels this room has, so
    // half a sprite between centres is what it can promise rather than a whole one —
    // freeFloor() gives up the furniture before it gives up this much, for exactly
    // that reason.
    const apart = (ROOM.sprite / 2) * L.scale;
    const gaps = rest.concat([shown]).map((p) => p.cx).sort((a, b) => a - b)
      .map((x, i, all) => (i ? x - all[i - 1] : Infinity)).slice(1);
    check('nobody is hidden behind anybody', Math.min(...gaps) >= apart, JSON.stringify(gaps));
    check('they keep clear of the one on show',
      rest.every((p) => Math.abs(p.cx - shown.cx) >= apart), JSON.stringify(rest.map((p) => p.cx - shown.cx)));
    check('and everyone stays in the room',
      L.pets.every((p) => p.left > -4 && p.right < L.room.w + 4 && p.bottom <= L.room.h + 1),
      JSON.stringify(L.pets.map((p) => [p.left, p.right, p.bottom])));
    check('everyone stands on the floor',
      L.pets.every((p) => p.bottom > 46 * L.scale), JSON.stringify(L.pets.map((p) => p.bottom)));
    // On the floor. The eggs are in the nest, which has an order of its own (checked
    // with the clutch) and is a different place: nobody on the floor stands where an
    // egg sits, so which of the two is drawn first never shows.
    const afloor = L.pets.filter((p) => !/Egg/.test(p.title));
    check('whoever is lower down is in front',
      afloor.every((a) => afloor.every((b) => a.cy <= b.cy || a.z >= b.z)),
      JSON.stringify(afloor.map((p) => [Math.round(p.cy), p.z])));

    // ...and they actually move. The class being on the right element is not the
    // same thing: @keyframes dt-wander went missing in a CSS splice while the
    // animation-name referring to it survived, and a name that matches no keyframes
    // rule produces no animation at all. Everything looked wired up and nobody moved,
    // because what the suite checked was the class. So ask the browser what it is
    // actually running, and that it covers some ground while it does.
    const walking = await page.locator('.dt-resident.walks .dt-resident-body').evaluateAll((els) =>
      els.map((el) => {
        const anim = el.getAnimations().find((a) => a.animationName === 'dt-wander');
        if (!anim) return null;
        const seen = [];
        [0, 0.25, 0.5, 0.75].forEach((f) => {
          anim.currentTime = anim.effect.getComputedTiming().duration * f;
          seen.push(el.getBoundingClientRect().left);
        });
        const timing = anim.effect.getComputedTiming();
        return { gait: `${timing.duration}/${timing.delay}`, seen };
      }));
    check('the wander animation is really running', walking.every(Boolean), JSON.stringify(walking));
    // Same length of walk and same offset into it means two pets pacing in step,
    // which reads as a mechanism rather than as animals. Whole seconds gave nine
    // lengths and eleven offsets, and three pets found a collision straight away.
    check('and no two pets pace in step',
      new Set(walking.map((w) => w && w.gait)).size === walking.length,
      JSON.stringify(walking.map((w) => w && w.gait)));
    check('and each of them covers some ground',
      walking.every((w) => Math.max(...w.seen) - Math.min(...w.seen) > 4),
      JSON.stringify(walking.map((w) => w && w.seen)));

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the clutch: one egg, two eggs, three ----
  //
  // An egg's place is the nest, however many of them there are and whichever one is
  // selected. The shelf holds three, so three is what the nest's art has to seat,
  // and the three cases are checked here because they are three different pictures:
  // one centred, two side by side, and three that cannot help overlapping — the
  // opening in the near rim is 22 base pixels across and an egg is 12.
  {
    const EGGS = [
      { id: 'e1', species: 'frog', progress: 0 },
      { id: 'e2', species: 'fox', progress: 0 },
      { id: 'e3', species: 'cat', progress: 0 },
    ];
    for (const n of [1, 2, 3]) {
      const { browser, page, errors } = await launch({
        seed: seed({ baseline: 0, spent: 0, icon: null, eggs: EGGS.slice(0, n), creatures: [], activeId: 'e1' }),
      });
      await openPet(page);
      const L = await layout(page);
      const nest = L.pieces.find((p) => p.art === 'nest_back');
      const rim = L.pieces.find((p) => p.art === 'nest_front');
      const eggs = L.pets;

      check(`${n}: all ${n} eggs are in the room`, eggs.length === n, String(eggs.length));
      check(`${n}: the near rim is up`, !!rim, JSON.stringify(L.pieces.map((p) => p.art)));
      check(`${n}: every egg is drawn under it`, eggs.every((e) => e.z < rim.z),
        JSON.stringify(eggs.map((e) => e.z).concat(rim.z)));
      check(`${n}: and over the back of the nest`, eggs.every((e) => e.z > nest.z),
        JSON.stringify([eggs.map((e) => e.z), nest.z]));
      check(`${n}: none of them walks`, eggs.every((e) => !e.walks), JSON.stringify(eggs.map((e) => e.walks)));

      // Inside the bowl, not perched on its rim or hanging off its side. The sprite
      // box is 24 wide and an egg is drawn 12 of that, so the box may overhang by up
      // to 6 on each side without a pixel of egg leaving the nest.
      const slack = 6 * L.scale;
      check(`${n}: every egg is inside the nest`,
        eggs.every((e) => e.left >= nest.left - slack - 1 && e.right <= nest.right + slack + 1),
        JSON.stringify(eggs.map((e) => [e.left, e.right]).concat([[nest.left, nest.right]])));
      check(`${n}: and sits down in it rather than on top of it`,
        eggs.every((e) => e.bottom > nest.top && e.bottom < nest.bottom + 2),
        JSON.stringify(eggs.map((e) => e.bottom).concat([nest.top, nest.bottom])));

      // Each has a spot of its own. One egg is centred; more than one spreads.
      if (n === 1) {
        check('1: the only egg is centred in the nest', Math.abs(eggs[0].cx - nest.cx) < 2,
          JSON.stringify([eggs[0].cx, nest.cx]));
      } else {
        const xs = eggs.map((e) => Math.round(e.cx)).sort((a, b) => a - b);
        check(`${n}: no two eggs share a spot`, new Set(xs).size === n, JSON.stringify(xs));
        check(`${n}: and the clutch is centred on the nest`,
          Math.abs((xs[0] + xs[xs.length - 1]) / 2 - nest.cx) < 2, JSON.stringify([xs, nest.cx]));
      }

      // Every one of them can be petted. Their 24-wide boxes overlap almost
      // completely, so without the hit box clipped to the drawn pixels the egg in
      // front would take every tap meant for the two behind it.
      // Tapped at the middle of the egg itself, which is the point that matters: an
      // egg is drawn 12 pixels wide in a 24-wide box, so a sliver of untouched box
      // out at the corner is no use to anybody's thumb. Scanning the whole box found
      // exactly that sliver and passed with the hit box switched off.
      const reachable = await page.locator('.dt-room').evaluate((room) => {
        const out = {};
        [...room.querySelectorAll('.dt-resident')].forEach((el) => {
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width * 0.5, r.top + r.height * 0.75);
          out[el.dataset.pet] = !!at && at.closest('.dt-resident') === el;
        });
        return out;
      });
      check(`${n}: every egg answers a tap on itself`, Object.values(reachable).every(Boolean),
        JSON.stringify(reachable));

      check(`${n}: no errors`, errors.length === 0, errors.join(' | '));
      await browser.close();
    }
  }

  // ---- a clutch keeps its order ----
  //
  // Spots go by id, not by how grown each egg is. The collection sorts by progress,
  // and eggs that swapped places in the nest every time you fed one of them would be
  // a strange thing to watch.
  {
    const eggs = [
      { id: 'e1', species: 'frog', progress: 0 },
      { id: 'e2', species: 'fox', progress: 0 },
      { id: 'e3', species: 'cat', progress: 0 },
    ];
    const places = async (game) => {
      const { browser, page } = await launch({ seed: seed(game) });
      await openPet(page);
      const L = await layout(page);
      await browser.close();
      return Object.fromEntries(L.pets.map((p) => [p.title, Math.round(p.cx)]));
    };
    const before = await places({ baseline: 0, spent: 0, icon: null, eggs, creatures: [], activeId: 'e1' });
    // One of them is a step further on, which is what reorders the collection.
    const after = await places({
      baseline: 0, spent: 0, icon: null, activeId: 'e3',
      eggs: eggs.map((e) => (e.id === 'e3' ? { ...e, progress: Math.max(0, KID_AT - 1) } : e)),
      creatures: [],
    });
    check('feeding one egg does not shuffle the clutch',
      JSON.stringify(before) === JSON.stringify(after), JSON.stringify([before, after]));
  }

  // ---- nothing in the room is ever cut off ----
  //
  // A frog was: its tap area was clipped to its drawn pixels, the clip stayed put while
  // the walk moved the frog, and the frog slid out of its own clip and lost a side. The
  // tap area now rides along with the pet and nothing is clipped. So: no clip-path
  // anywhere in the room, and every sprite wholly inside it at both ends of its walk,
  // however many pets there are, at x3 and at x2.
  {
    const pool = [
      { id: 'c1', species: 'frog', progress: ADULT_AT }, { id: 'c2', species: 'cat', progress: YOUNG_AT },
      { id: 'c3', species: 'inky', progress: ADULT_AT }, { id: 'c4', species: 'cat', progress: KID_AT },
    ];
    for (const width of [402, 375]) {
      for (const n of [1, 2, 4]) {
        const { browser, page, errors } = await launch({
          viewport: { width, height: 874 },
          seed: seed({ baseline: 0, spent: 0, icon: null, owned: ['cushion'], activeId: 'fox',
            eggs: [{ id: 'e1', species: 'frog', progress: 0 }, { id: 'e2', species: 'fox', progress: 0 }],
            creatures: [{ id: 'fox', species: 'fox', progress: ADULT_AT }, ...pool.slice(0, n)] }),
        });
        await openPet(page);
        const seen = [];
        for (const f of [0, 0.25, 0.5, 0.75]) {
          seen.push(await page.evaluate((frac) => {
            document.getAnimations().forEach((a) => {
              if (a.animationName === 'dt-wander') { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * frac; }
            });
            const room = document.querySelector('.dt-room').getBoundingClientRect();
            return {
              clipped: [...document.querySelectorAll('.dt-room, .dt-room *')].filter((e) => getComputedStyle(e).clipPath !== 'none').length,
              outside: [...document.querySelectorAll('.dt-resident .dt-pet-frames > .dt-pixel')].filter((svg) => {
                const r = svg.getBoundingClientRect();
                return r.left < room.left - 0.5 || r.right > room.right + 0.5 || r.top < room.top - 0.5 || r.bottom > room.bottom + 0.5;
              }).map((svg) => svg.closest('.dt-resident').dataset.pet),
            };
          }, f));
        }
        check(`${width}px, ${n} besides the fox: nothing in the room is clipped`, seen.every((x) => x.clipped === 0),
          JSON.stringify(seen.map((x) => x.clipped)));
        check(`${width}px, ${n} besides the fox: every pet stays inside the room all through its walk`,
          seen.every((x) => x.outside.length === 0), JSON.stringify(seen.map((x) => x.outside)));
        check(`${width}px, ${n}: no errors`, errors.length === 0, errors.join(' | '));
        await browser.close();
      }
    }
  }

  // ---- two pets and a fox on the rug: apart, not on top of each other ----
  //
  // The screenshot this came from had a frog standing half inside a fox. One other pet
  // now goes as far from the one on show as the floor allows, so their drawn pixels do
  // not touch at all — at any point in the walk.
  {
    const { browser, page, errors } = await launch({
      seed: seed({ baseline: 0, spent: 0, icon: null, activeId: 'fox',
        eggs: [{ id: 'e1', species: 'cat', progress: 0 }],
        creatures: [{ id: 'frog', species: 'frog', progress: ADULT_AT }, { id: 'fox', species: 'fox', progress: ADULT_AT }] }),
    });
    await openPet(page);
    const touching = [];
    for (const f of [0, 0.25, 0.5, 0.75]) {
      touching.push(await page.evaluate((frac) => {
        document.getAnimations().forEach((a) => {
          if (a.animationName === 'dt-wander') { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * frac; }
        });
        // The tap patch is exactly the box of drawn pixels, so it is what "touching" means.
        const box = (id) => document.querySelector(`.dt-resident[data-pet="${id}"] .dt-resident-hit`).getBoundingClientRect();
        const a = box('frog'); const b = box('fox');
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      }, f));
    }
    check('the frog and the fox never overlap', touching.every((x) => !x), JSON.stringify(touching));
    const nest = await page.locator('.dt-room-piece[data-art="nest_back"]').evaluate((el) => el.getBoundingClientRect().right);
    const frog = await page.locator('.dt-resident[data-pet="frog"] .dt-resident-hit').evaluate((el) => el.getBoundingClientRect().left);
    check('and the frog stands near the nest, at the near end of the play area', frog - nest < 8 * 3, `${frog - nest}px from the nest`);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- petting ----
  {
    const { browser, page, errors } = await launch({ seed: seed({ ...mixed, activeId: 'cre-1' }) });
    await openPet(page);

    check('a pet is a button', await page.locator('.dt-resident').first().evaluate((e) => e.tagName) === 'BUTTON');
    check('and says what tapping it does',
      /Pet the Fox/.test(await page.locator('.dt-resident.active').getAttribute('aria-label')),
      await page.locator('.dt-resident.active').getAttribute('aria-label'));
    check('nothing is happy to begin with', await page.locator('.dt-pet-frames.is-happy').count() === 0);
    check('and no heart', await page.locator('.dt-pet-heart').count() === 0);

    await page.locator('.dt-resident.active').click();
    await page.waitForTimeout(120);
    check('tapping it makes it happy', await page.locator('.dt-resident.active .dt-pet-frames.is-happy').count() === 1);
    check('a heart appears', await page.locator('.dt-resident.active .dt-pet-heart').count() === 1);
    const react = await page.locator('.dt-resident.active').evaluate((el) => {
      const frames = el.querySelector('.dt-pet-frames');
      const happy = el.querySelector('.dt-happy-frame');
      const blink = el.querySelector('.dt-blink-frame');
      const heart = el.querySelector('.dt-pet-heart');
      const sprite = el.querySelector('.dt-pixel');
      const s = Number(getComputedStyle(el.closest('.dt-room')).getPropertyValue('--s'));
      // Measured against the pet's own box, not the sprite's: the sprite is mid-hop
      // and two pixels up, which is exactly what the hop is for.
      const r = el.getBoundingClientRect();
      const h = heart.getBoundingClientRect();
      return {
        hop: getComputedStyle(frames).animationName,
        happyShown: getComputedStyle(happy).opacity,
        blinkPaused: getComputedStyle(blink).animationName,
        rise: getComputedStyle(heart).animationName,
        heartW: Math.round(h.width / s), heartH: Math.round(h.height / s),
        aboveHead: Math.round((r.top - h.bottom) / s),
        centred: Math.abs((h.left + h.width / 2) - (r.left + r.width / 2)) < 2 * s,
      };
    });
    check('it hops', react.hop === 'dt-pet-hop', react.hop);
    check('the happy frame is the one showing', react.happyShown === '1', react.happyShown);
    check('and the blink is paused while it is pleased', react.blinkPaused === 'none', react.blinkPaused);
    check('the heart rises', react.rise === 'dt-heart-rise', react.rise);
    check('the heart is 7x6 base px', react.heartW === 7 && react.heartH === 6, JSON.stringify(react));
    check('and sits above the head', react.aboveHead >= 0 && react.aboveHead < 12, String(react.aboveHead));
    check('roughly over the middle of it', react.centred, JSON.stringify(react));

    await page.waitForTimeout(1500);
    check('it settles back on its own', await page.locator('.dt-pet-frames.is-happy').count() === 0);
    check('and the heart is gone', await page.locator('.dt-pet-heart').count() === 0);

    // An egg has no face, so it shakes instead.
    await page.locator('.dt-resident:not(.active)').first().click();
    await page.waitForTimeout(120);
    const eggReact = await page.locator('.dt-resident:not(.active)').first().evaluate((el) => ({
      anim: getComputedStyle(el.querySelector('.dt-pet-frames')).animationName,
      happy: getComputedStyle(el.querySelector('.dt-happy-frame')).opacity,
      heart: !!el.querySelector('.dt-pet-heart'),
    }));
    check('petting an egg shakes it', eggReact.anim === 'dt-egg-shake', eggReact.anim);
    check('it does not pull a face', eggReact.happy === '0', eggReact.happy);
    check('but it does get a heart', eggReact.heart, JSON.stringify(eggReact));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the heart lands on the head of every creature there is ----
  //
  // The point of this one. Where the heart goes used to be sixteen pairs of numbers
  // measured by hand, which worked and was a trap: a fifth species needed four more
  // measurements, nothing checked them, and a wrong one puts a heart on an ear.
  //
  // So the anchor is read off the drawing now, and this is what holds it to that.
  // What a head is, it works out here from the sprite rows directly rather than by
  // calling headAnchor — the top row the creature draws on, and the middle of what it
  // draws — so this is a second opinion and not an echo of the code under test.
  {
    const wanted = [];
    for (const s of SPECIES_IDS) for (const st of STAGES) wanted.push([s, st]);
    // Three eggs is what the shelf holds, so the fourth species' egg goes in a second
    // pass rather than breaking the game's own rule to test it.
    const eggSpecies = SPECIES_IDS.slice(0, 3);
    const creatures = [];
    SPECIES_IDS.forEach((s) => {
      [['kid', KID_AT], ['young', YOUNG_AT], ['adult', ADULT_AT]].forEach(([st, at]) => {
        creatures.push({ id: `${s}-${st}`, species: s, progress: at });
      });
    });
    const everyone = {
      baseline: 0, spent: 0,
      eggs: eggSpecies.map((s) => ({ id: `${s}-egg`, species: s, progress: 0 })),
      creatures, activeId: 'fox-adult', icon: null,
    };
    const { browser, page, errors } = await launch({ seed: seed(everyone) });
    await openPet(page);

    // What the drawing says a head is, worked out from the sprite data in node.
    const headFromArt = (sprite) => {
      let top = Infinity; let lo = Infinity; let hi = -Infinity;
      sprite.rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x += 1) {
          if (row[x] === '.') continue;
          if (y < top) top = y;
          if (x < lo) lo = x;
          if (x > hi) hi = x;
        }
      });
      return { top, mid: (lo + hi) / 2 };
    };

    const off = [];
    for (const [species, stage] of wanted) {
      if (stage === 'egg' && !eggSpecies.includes(species)) continue;
      const id = `${species}-${stage}`;
      // Clicked through the DOM rather than by pointer: fifteen creatures in a room
      // this size overlap, and hit-testing would pet whoever is in front.
      await page.locator(`.dt-resident[data-pet="${id}"]`).evaluate((el) => el.click());
      await page.waitForTimeout(60);
      const seen = await page.locator(`.dt-resident[data-pet="${id}"]`).evaluate((el) => {
        const heart = el.querySelector('.dt-pet-heart');
        if (!heart) return null;
        const box = el.querySelector('.dt-pet').getBoundingClientRect();
        const h = heart.getBoundingClientRect();
        return {
          unit: box.width / 24,                        // one sprite pixel, on screen
          midX: h.left + h.width / 2 - box.left,
          bottom: h.bottom - box.top,
          w: h.width, hh: h.height, boxW: box.width,
        };
      });
      const art = headFromArt(SPRITES[species][stage]);
      if (!seen) { off.push([id, 'no heart']); continue; }
      // The middle of the heart over the middle of the head, within a pixel. A
      // creature an even number of pixels wide has no middle pixel, so the heart
      // lands half a pixel to one side of true centre and the allowance covers it.
      const wantMid = (art.mid + 0.5) * seen.unit;
      // ...and its underside clear of the top of the head, but not by much: this is a
      // heart over a creature, not a balloon.
      const gap = art.top * seen.unit - seen.bottom;
      const ok = Math.abs(seen.midX - wantMid) <= seen.unit
        && gap >= 0 && gap <= 3 * seen.unit
        && Math.abs(seen.w / seen.boxW - 7 / 24) < 0.001
        && Math.abs(seen.hh / seen.boxW - 6 / 24) < 0.001;
      if (!ok) off.push([id, { seen, wantMid: Math.round(wantMid), gap: Math.round(gap) }]);
      await page.waitForTimeout(1300);   // let it settle before petting the next one
    }
    check(`the heart lands on the head of all ${wanted.length - 1} creatures`, off.length === 0,
      JSON.stringify(off));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- and it is the same heart at any size ----
  //
  // The heart is placed in shares of the pet's own box rather than in base pixels, so
  // that one component is the pet in the room at whatever whole-number scale the
  // screen gets, and the pet in the feeding card at 104px, without being told which.
  // A narrow screen drops the room to x2, which is the cheapest way to prove it.
  {
    const { browser, ctx, page, errors } = await launch({ seed: seed({ ...mixed, activeId: 'cre-1' }) });
    await page.setViewportSize({ width: 360, height: 780 });
    await openPet(page);
    await page.locator('.dt-resident.active').evaluate((el) => el.click());
    await page.waitForTimeout(120);
    const small = await page.locator('.dt-resident.active').evaluate((el) => {
      const box = el.querySelector('.dt-pet').getBoundingClientRect();
      const h = el.querySelector('.dt-pet-heart').getBoundingClientRect();
      const s = Number(getComputedStyle(el.closest('.dt-room')).getPropertyValue('--s'));
      return { s, unit: box.width / 24, w: h.width, hh: h.height };
    });
    check('a narrow screen draws the room at x2', small.s === 2, String(small.s));
    check('and the heart is still 7x6 sprite pixels there',
      Math.round(small.w / small.unit) === 7 && Math.round(small.hh / small.unit) === 6,
      JSON.stringify(small));
    check('on whole screen pixels, like everything else',
      Number.isInteger(small.w) && Number.isInteger(small.hh), JSON.stringify(small));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the loading screen shows what you pinned ----
  {
    const pinned = {
      baseline: 0, spent: 0, eggs: [],
      creatures: [{ id: 'c1', species: 'fox', progress: ADULT_AT }],
      activeId: 'c1', icon: { species: 'fox', stage: 'adult' },
    };
    // First run: nothing is cached, so the wait shows the plain egg and the app writes
    // the pin to this device on the way past.
    const first = await launch({ seed: seed(pinned) });
    await first.page.waitForSelector('.dt-room', { timeout: 20000 }).catch(() => {});
    await first.page.locator('.dt-tab[data-tab="pet"]').click();
    await first.page.waitForTimeout(400);
    const cached = await first.page.evaluate(() => localStorage.getItem('ledger-boot-icon'));
    check('the pinned picture is mirrored to the device', !!cached && /fox/.test(cached), String(cached));
    await first.browser.close();

    // Second run, with that cache in place and the server held up: the loading screen
    // has to draw the fox before anything has loaded.
    const slow = await launch({ seed: seed(pinned), local: { 'ledger-boot-icon': '{"species":"fox","stage":"adult"}' }, hold: 1500 });
    const art = await slow.page.locator('.dt-loading').evaluate((el) => ({
      rects: el.querySelectorAll('rect').length,
      fills: [...new Set([...el.querySelectorAll('rect')].map((r) => r.getAttribute('fill')))].join(','),
    }));
    check('the loading screen draws a sprite', art.rects > 10, JSON.stringify(art));
    // The fox's palette is orange; the mystery egg's is cream and grey. Comparing the
    // colours is what tells the two apart without asserting on pixel data.
    check('and it is the pinned fox, not the plain egg', /#E07A3A/i.test(art.fills), art.fills);
    await slow.page.waitForSelector('.dt-app', { timeout: 20000 });
    check('and the app comes up behind it', await slow.page.locator('.dt-tabbar').count() === 1);
    await slow.browser.close();

    // A cache naming something you cannot own falls back rather than drawing nothing.
    const bogus = await launch({ seed: seed(pinned), local: { 'ledger-boot-icon': '{"species":"nope","stage":"adult"}' }, hold: 1200 });
    check('a stale cache falls back to the plain egg',
      await bogus.page.locator('.dt-loading rect').count() > 10);
    await bogus.browser.close();

    const junk = await launch({ seed: seed(pinned), local: { 'ledger-boot-icon': 'not json' }, hold: 1200 });
    check('and so does a corrupt one', await junk.page.locator('.dt-loading rect').count() > 10);
    await junk.browser.close();
  }

  // ---- the collection is a grid of squares ----
  {
    const lot = {
      baseline: 0, spent: 0,
      eggs: [{ id: 'e1', species: 'frog', progress: 0 }, { id: 'e2', species: null, progress: 0 }],
      creatures: [
        { id: 'c1', species: 'fox', progress: ADULT_AT },     // tall and wide
        { id: 'c2', species: 'frog', progress: KID_AT },      // the flattest sprite there is
        { id: 'c3', species: 'inky', progress: YOUNG_AT },
      ],
      activeId: 'c1', icon: null,
    };
    const { browser, page, errors } = await launch({ seed: seed(lot) });
    await openPet(page);

    const art = await page.locator('.dt-collection').evaluate((grid) =>
      [...grid.querySelectorAll('.dt-creature-card')].map((card) => {
        const svg = card.querySelector('.dt-pixel');
        const r = svg.getBoundingClientRect();
        return { w: Math.round(r.width), h: Math.round(r.height), view: svg.getAttribute('viewBox') };
      }));
    check('every picture is square', art.every((a) => a.w === a.h), JSON.stringify(art));
    check('and they are all the same square', new Set(art.map((a) => a.w + 'x' + a.h)).size === 1,
      JSON.stringify(art));
    // Square because the whole 24x24 canvas is drawn, not because the art was stretched.
    check('drawn on the whole canvas, not cropped to the art',
      art.every((a) => a.view === '0 0 24 24'), JSON.stringify(art.map((a) => a.view)));

    // Sorted most advanced first, so the first card is an adult and the last an egg.
    const rects = await page.locator('.dt-collection .dt-creature-card > .dt-pixel').evaluateAll(
      (els) => els.map((e) => {
        const ys = [...e.querySelectorAll('rect')].map((r) => +r.getAttribute('y'));
        return { top: Math.min(...ys), bottom: Math.max(...ys) };
      }));
    check('every creature stands on the bottom of its square',
      rects.every((r) => r.bottom >= 22), JSON.stringify(rects));
    check('and an adult fills more of it than an egg',
      rects[0].top < rects[rects.length - 1].top, JSON.stringify(rects));

    // Nothing is written under a picture: the only words left in the grid belong to
    // the Open button and the one badge that says a creature has nowhere left to grow.
    const text = (await page.locator('.dt-collection').innerText()).split('\n').map((x) => x.trim()).filter(Boolean);
    check('no caption is written under any picture',
      text.every((line) => ['Open', 'Fully grown'].includes(line)), JSON.stringify(text));
    // Which it is, and how far along, still reach a screen reader.
    const titles = await page.locator('.dt-creature-card').evaluateAll((els) => els.map((e) => e.getAttribute('title')));
    check('every card is titled with its stage',
      titles.every((x) => /Egg|Kid|Young adult|Adult|Unopened/.test(x)), JSON.stringify(titles));
    check('an unopened egg still says so there', titles.some((x) => /Unopened/.test(x)), JSON.stringify(titles));
    // And the album is a strip of bare pictures too.
    const shots = await page.locator('.dt-album-shot').evaluateAll(
      (els) => els.map((e) => [e.innerText.trim(), e.getAttribute('title')]));
    check('no caption under an album thumbnail', shots.every(([txt]) => txt === ''), JSON.stringify(shots));
    check('but each is titled with its species and stage',
      shots.every(([, title]) => / · /.test(title)), JSON.stringify(shots));
    const shotArt = await page.locator('.dt-album-shot .dt-pixel').evaluateAll((els) => els.map((e) => {
      const r = e.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    }));
    check('album thumbnails are square', shotArt.every((a) => a.w === a.h), JSON.stringify(shotArt));
    check('and all the same square', new Set(shotArt.map((a) => a.w)).size === 1, JSON.stringify(shotArt));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the blink ----
  {
    const crowd = {
      baseline: 0, spent: 0,
      eggs: [{ id: 'e1', species: 'frog', progress: 0 }],
      creatures: [
        { id: 'c1', species: 'fox', progress: ADULT_AT },
        { id: 'c2', species: 'inky', progress: KID_AT },
        { id: 'c3', species: 'cat', progress: KID_AT },
      ],
      activeId: 'c1', icon: null,
    };
    const { browser, page, errors } = await launch({ seed: seed(crowd) });
    await openPet(page);
    const anim = await page.locator('.dt-room').evaluate((room) =>
      [...room.querySelectorAll('.dt-resident')].map((el) => {
        const frames = [...el.querySelectorAll('.dt-pet-frames .dt-pixel')];
        const blink = el.querySelector('.dt-blink-frame');
        const happy = el.querySelector('.dt-happy-frame');
        const st = blink && getComputedStyle(blink);
        const box = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
        return {
          shown: el.classList.contains('active'),
          frames: frames.length,
          bob: getComputedStyle(el.querySelector('.dt-pet-frames')).animationName,
          blink: st && st.animationName,
          dur: st && st.animationDuration,
          delay: st && st.animationDelay,
          hidden: st && st.opacity,
          happyHidden: happy && getComputedStyle(happy).opacity,
          // All three have to sit on top of one another, or a blink is a jump.
          aligned: frames.length === 3 && new Set(frames.map((f) => JSON.stringify(box(f)))).size === 1,
          // And be three different drawings — a copy would animate perfectly and show
          // nothing, which is the one failure a screenshot of a paused frame misses.
          differs: new Set(frames.map((f) => f.innerHTML)).size === frames.length,
        };
      }));

    check('every pet carries three frames', anim.every((a) => a.frames === 3), JSON.stringify(anim.map((a) => a.frames)));
    check('all three are different drawings', anim.every((a) => a.differs), JSON.stringify(anim.map((a) => a.differs)));
    check('and all three line up exactly', anim.every((a) => a.aligned), JSON.stringify(anim.map((a) => a.aligned)));
    check('the blink and the happy face start hidden',
      anim.every((a) => a.hidden === '0' && a.happyHidden === '0'), JSON.stringify(anim));
    check('everybody blinks, the one on show included',
      anim.every((a) => a.blink === 'dt-blink'), JSON.stringify(anim.map((a) => a.blink)));
    check('and bobs', anim.every((a) => a.bob === 'dt-pet-bob'), JSON.stringify(anim.map((a) => a.bob)));
    check('nobody blinks in unison',
      new Set(anim.map((a) => a.dur + a.delay)).size === anim.length,
      JSON.stringify(anim.map((a) => [a.dur, a.delay])));
    check('each blink is a few seconds apart, not a flicker',
      anim.every((a) => parseFloat(a.dur) >= 4 && parseFloat(a.dur) <= 10), JSON.stringify(anim.map((a) => a.dur)));

    // Scrubbed rather than waited on: the blink is a sixth of a second somewhere in a
    // window of several, and a sleep would catch it about one time in thirty.
    const swap = await page.locator('.dt-resident').first().evaluate((el) => {
      const alt = el.querySelector('.dt-blink-frame');
      // getTiming() reports a CSS animation's duration as 'auto'; getComputedTiming()
      // gives the number. The delay is negative on purpose — these start part-way
      // through so nobody is in step — so the phase needs both.
      const at = (frac) => {
        alt.getAnimations().forEach((a) => {
          const { duration, delay } = a.effect.getComputedTiming();
          a.pause();
          a.currentTime = delay + duration * frac;
        });
        return getComputedStyle(alt).opacity;
      };
      return { rest: at(0.5), mid: at(0.97), after: at(0.995) };
    });
    check('mid-blink the closed frame is fully up', swap.mid === '1', JSON.stringify(swap));
    check('and it is down the rest of the time', swap.rest === '0' && swap.after === '0', JSON.stringify(swap));

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the slot blinks too ----
  {
    const raising = {
      baseline: 0, spent: 0,
      eggs: [],
      creatures: [{ id: 'c1', species: 'fox', progress: KID_AT }, { id: 'c2', species: 'cat', progress: KID_AT }],
      activeId: 'c1', icon: null,
    };
    const { browser, page, errors } = await launch({ seed: seed(raising) });
    await openPet(page);

    const slot = await page.locator('.dt-raise-card').evaluate((card) => {
      const frames = [...card.querySelectorAll('.dt-pet-frames .dt-pixel')];
      const alt = card.querySelector('.dt-blink-frame');
      const st = alt && getComputedStyle(alt);
      const box = (n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; };
      return {
        frames: frames.length,
        blink: st && st.animationName,
        dur: st && st.animationDuration,
        delay: st && st.animationDelay,
        hidden: st && st.opacity,
        aligned: frames.length === 3 && new Set(frames.map((f) => JSON.stringify(box(f)))).size === 1,
        differs: new Set(frames.map((f) => f.innerHTML)).size === frames.length,
      };
    });
    check('the pet in the slot carries its frames', slot.frames === 3, JSON.stringify(slot));
    check('and blinks', slot.blink === 'dt-blink', JSON.stringify(slot));
    check('its frames line up', slot.aligned, JSON.stringify(slot));
    check('and are different drawings', slot.differs, JSON.stringify(slot));
    check('the closed frame starts hidden', slot.hidden === '0', JSON.stringify(slot));

    // The same creature in two places: one seed, one rhythm, so the slot and the room
    // do not show the same animal blinking at two different times.
    const inRoom = await page.locator('.dt-resident.active .dt-blink-frame').evaluate((el) => {
      const st = getComputedStyle(el);
      return { dur: st.animationDuration, delay: st.animationDelay };
    });
    check('the room and the slot blink the same pet on the same rhythm',
      inRoom.dur === slot.dur && inRoom.delay === slot.delay, JSON.stringify([inRoom, slot]));

    const other = await page.locator('.dt-resident:not(.active) .dt-blink-frame').evaluate((el) => {
      const st = getComputedStyle(el);
      return st.animationDuration + st.animationDelay;
    });
    check('a different pet keeps its own rhythm', other !== slot.dur + slot.delay,
      JSON.stringify([other, slot.dur + slot.delay]));

    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- ??? until it hatches ----
  {
    const { browser, page, errors } = await launch({ seed: seed(mixed) });
    await openPet(page);
    const sheet = () => page.locator('.dt-page').innerText();
    const L = await layout(page);
    const egg = L.pets.find((r) => /Egg/.test(r.title));
    const fox = L.pets.find((r) => !/Egg/.test(r.title));

    check('the opened egg is not named in the room', /\?\?\?/.test(egg.title) && !/Frog/.test(egg.title), egg.title);
    check('the hatched fox is', /Fox/.test(fox.title), fox.title);
    // The label a screen reader reads when you pet it is masked the same way.
    check('and the mask reaches what tapping it announces',
      /\?\?\?/.test(egg.label) && /Fox/.test(fox.label), JSON.stringify([egg.label, fox.label]));

    // The collection is pictures and a stage now — no names at all, so the only thing
    // to check there is that none leaked back in.
    const cards = await page.locator('.dt-creature-card').allInnerTexts();
    check('no name is printed in the collection at all',
      !/Frog|Fox|Tabby|Inky|\?\?\?/.test(cards.join(' ')), JSON.stringify(cards));
    // It is still named to a screen reader, and the mask still applies there.
    const labels = await page.locator('.dt-creature-card .dt-pixel').evaluateAll(
      (els) => els.map((e) => e.getAttribute('aria-label')));
    check('the pictures still carry a name for a screen reader',
      labels.filter(Boolean).length === cards.length, JSON.stringify(labels));
    check('the unhatched one is ??? to a screen reader too', labels.includes('???'), JSON.stringify(labels));
    check('and never Frog', !labels.includes('Frog'), JSON.stringify(labels));
    check('while the fox is named', labels.includes('Fox'), JSON.stringify(labels));

    // The album is grouped by species, so it is the other place a name could leak.
    const album = await page.locator('.dt-album-row').allInnerTexts();
    check('the album has a row for each', album.length === 2, JSON.stringify(album));
    check('the unhatched one is ??? there too', album.some((r) => /\?\?\?/.test(r)), JSON.stringify(album));
    check('and nothing in the album says Frog', !/Frog/.test(album.join(' ')), JSON.stringify(album));
    check('the fox row is named', album.some((r) => /Fox/.test(r)), JSON.stringify(album));
    check('the panel never prints the species anywhere', !/Frog/.test(await sheet()), await sheet());
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- the slot: ??? plus a reason ----
  {
    const raising = { ...mixed, activeId: 'egg-1', activeFrom: 0 };
    const { browser, page, errors } = await launch({ seed: seed(raising) });
    await openPet(page);
    const card = await page.locator('.dt-raise-card').innerText();
    check('the egg in the slot is ???', /\?\?\?/.test(card), card);
    check('it is not named', !/Frog/.test(card), card);
    check('and the panel does not explain itself', await page.locator('.dt-raise-hint').count() === 0);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- growing up is what tells you: hatching alone does not ----
  {
    // One meal short of the threshold, with a star in the bank to pay for it.
    const onTheEdge = {
      baseline: 0, spent: 0,
      eggs: [{ id: 'egg-1', species: 'frog', progress: KID_AT - 1 }],
      creatures: [], activeId: 'egg-1', icon: null,
    };
    const { browser, page, errors } = await launch({ seed: seed(onTheEdge, 3) });
    await openPet(page);
    check('before: ???', /\?\?\?/.test(await page.locator('.dt-page').innerText()));
    check('before: not named', !/Frog/.test(await page.locator('.dt-page').innerText()));

    await page.locator('.dt-feed-btn').click();
    await page.waitForTimeout(400);
    const tada = await page.locator('.dt-tada').innerText();
    check('the meal that hatches it does not name it', /\?\?\?/.test(tada) && !/Frog/.test(tada), tada);
    await page.locator('.dt-tada').click();
    await page.waitForTimeout(250);
    check('the kid is still ???', /\?\?\?/.test(await page.locator('.dt-raise-card').innerText())
      && !/Frog/.test(await page.locator('.dt-page').innerText()));
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }
  {
    // A young adult one meal short of grown.
    const nearlyGrown = {
      baseline: 0, spent: 0, eggs: [],
      creatures: [{ id: 'c1', species: 'frog', progress: ADULT_AT - 1 }], activeId: 'c1', icon: null,
    };
    const { browser, page, errors } = await launch({ seed: seed(nearlyGrown, 3) });
    await openPet(page);
    check('a young adult is still ???', !/Frog/.test(await page.locator('.dt-page').innerText()));
    await page.locator('.dt-feed-btn').click();
    await page.waitForTimeout(400);
    const tada = await page.locator('.dt-tada').innerText();
    check('the meal that grows it up announces the name', /Frog/.test(tada), tada);
    await page.locator('.dt-tada').click();
    await page.waitForTimeout(250);

    const after = await page.locator('.dt-page').innerText();
    check('and the panel names it from then on', /Frog/.test(after), after);
    check('??? is gone', !/\?\?\?/.test(after), after);
    check('the room names it too',
      /Frog/.test((await layout(page)).pets[0].title), (await layout(page)).pets[0].title);
    check('no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  // ---- a theme swaps the wallpaper and nothing else ----
  {
    const paint = {};
    for (const theme of ['rose-pine-dawn', 'wa-iro', 'dracula', 'swiss']) {
      const { browser, page, errors } = await launch({ seed: { ...seed(mixed), theme } });
      await openPet(page);
      paint[theme] = await page.locator('.dt-room').evaluate((room) => ({
        tile: getComputedStyle(room).backgroundImage,
        pieces: [...room.querySelectorAll('.dt-room-piece')].map((e) => getComputedStyle(e).backgroundImage),
      }));
      check(`${theme}: the room has a wallpaper`, /url\(/.test(paint[theme].tile), paint[theme].tile.slice(0, 40));
      check(`${theme}: no errors`, errors.length === 0, errors.join(' | '));
      await browser.close();
    }
    const tiles = Object.values(paint).map((p) => p.tile);
    check('all four themes paper the room differently', new Set(tiles).size === 4,
      JSON.stringify(tiles.map((t) => t.slice(-28))));
    // The nest, the carpet and the shadow are the same in every room: a theme is a
    // wallpaper swap and nothing more.
    const furniture = Object.values(paint).map((p) => JSON.stringify(p.pieces));
    check('and the furniture is the same in all of them', new Set(furniture).size === 1,
      JSON.stringify(furniture.map((f) => f.length)));
  }

  // ---- reduced motion: nobody vanishes or piles up ----
  {
    const { browser: b, page: p } = await launch({ seed: seed(mixed), reducedMotion: true });
    await p.locator('.dt-tab[data-tab="pet"]').click();
    await p.waitForSelector(".dt-room");
    const L = await layout(p);
    check('reduced motion: both pets are still shown', L.pets.length === 2, String(L.pets.length));
    check('reduced motion: the room is still drawn', L.pieces.length >= 2 && !!L.tile,
      JSON.stringify([L.pieces.map((p) => p.art), L.tile]));
    check('reduced motion: everyone is still standing on the floor',
      L.pets.every((x) => x.bottom > 46 * L.scale), JSON.stringify(L.pets.map((x) => x.bottom)));

    // Petting still works; it just does not move. The happy face is an opacity rather
    // than an animation, and the heart has to be drawn without one or a filled-forwards
    // rise with no duration would land on its last frame and be invisible.
    await p.locator('.dt-resident').first().click();
    await p.waitForTimeout(150);
    const quiet = await p.locator('.dt-resident').first().evaluate((el) => ({
      happy: getComputedStyle(el.querySelector('.dt-happy-frame')).opacity,
      heart: !!el.querySelector('.dt-pet-heart'),
      rise: el.querySelector('.dt-pet-heart') && getComputedStyle(el.querySelector('.dt-pet-heart')).animationName,
      shown: el.querySelector('.dt-pet-heart') && getComputedStyle(el.querySelector('.dt-pet-heart')).opacity,
    }));
    check('reduced motion: petting still shows the happy face', quiet.happy === '1', JSON.stringify(quiet));
    check('reduced motion: and a heart', quiet.heart && quiet.shown === '1', JSON.stringify(quiet));
    check('reduced motion: which does not rise', quiet.rise === 'none', JSON.stringify(quiet));
    await b.close();
  }

  // ---- zh and narrow screens ----
  {
    const { browser, page, errors } = await launch({ seed: { ...seed(mixed), theme: 'dracula' }, lang: 'zh-CN' });
    await openPet(page);
    const text = await page.locator('.dt-room').innerText();
    check('zh: the room has no captions either', text.trim() === '', text);
    check('zh: and tapping a pet is announced in Chinese',
      /摸一摸/.test(await page.locator('.dt-resident').first().getAttribute('aria-label')),
      await page.locator('.dt-resident').first().getAttribute('aria-label'));
    const sheet = await page.locator('.dt-page').innerText();
    check('zh: the unhatched egg is still ???', /\?\?\?/.test(sheet));
    check('zh: and is not named', !/青蛙/.test(sheet), sheet);
    check('zh: the grown fox is named, in English as everywhere', /Fox/.test(sheet) && !/狐狸/.test(sheet), sheet);
    for (const w of [402, 440]) {
      await page.setViewportSize({ width: w, height: 874 });
      await page.waitForTimeout(150);
      check(`zh: no horizontal overflow at ${w}px`,
        !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
      const L = await layout(page);
      check(`zh: the room fills the width at ${w}px`, L.room.w === Math.min(w, 480), JSON.stringify(L.room));
      check(`zh: pets stay in the room at ${w}px`,
        L.pets.every((r) => r.right < L.room.w + 4 && r.bottom < L.room.h + 2), JSON.stringify(L.pets.map((p) => [p.right, p.bottom])));
    }
    check('zh: no errors', errors.length === 0, errors.join(' | '));
    await browser.close();
  }

  await report();
}
run().catch(abort);
