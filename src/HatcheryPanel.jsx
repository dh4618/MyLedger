import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import Pixel from './Pixel';
import Pet from './Pet';
import TierBadge from './TierBadge';
import { spriteFor, contentBox, silhouette, MYSTERY_EGG, PIXEL_STAR_SMALL } from './pixels';
import { ROOM, LAYER, WALK_SWAY, playArea, spreadOut, lanesFor, clutchSpots } from './items';
import { roomScene } from './room';
import { useTheme } from './ThemeProvider';
import { stars, collection, activeEntry, progressOf, nextStage, stageOf, album, isPinned, residents, knownSpecies, tierOf, isAsleep, FEED_COST } from './game';
import { seedAt, seedFromId } from './seeds';

// ---- the room ----
//
// Base pixels on a 128x72 canvas, drawn at a whole-number scale: --s is 3 where the
// screen is wide enough for the whole scene (384px and up) and 2 below it, set in
// theme.css because only a media query knows the width. Every length here is written
// in base pixels and multiplied by it, which is what keeps the art crisp.
const bpx = (n) => `calc(${n}px * var(--s))`;

// The nest and the carpet are placed by proportion rather than by their drawn x, so
// the scene spreads with the screen instead of sitting in a 128px island. The art is
// drawn to suit: a nest and the egg in it share a centre, and so do a carpet, its
// shadow and the pet standing on it.
const across = (at) => ({ left: `${at * 100}%`, transform: 'translateX(-50%)' });
const piece = ({ art, w, h, y }, at) => ({
  ...across(at),
  top: bpx(y),
  width: bpx(w),
  height: bpx(h),
  backgroundImage: `url(${art})`,
});

// Where a tap lands: an invisible patch over the pixels a creature actually draws, in
// shares of its 24x24 box.
//
// A tap should land on the creature, not on the empty corners of its canvas — in the
// nest three eggs' boxes overlap almost completely, so the one in front would swallow
// every tap meant for the two behind. This used to be done by clipping the whole pet
// to its drawn pixels, which worked until the pet walked: the clip stayed where the pet
// had been and sliced it in half as it moved. The patch rides inside the element that
// walks, and nothing is clipped at all.
//
// The still frame's pixels, not every frame's: an egg's wobble frames are the egg moved
// a pixel each way, and covering those too widened the front egg's patch just enough to
// take the taps meant for the one behind it.
const hitArea = (sprite) => {
  const b = contentBox(sprite.rows, sprite.w, sprite.h);
  const pc = (n, of) => `${(n / of) * 100}%`;
  return { left: pc(b.x, sprite.w), top: pc(b.y, sprite.h), width: pc(b.w, sprite.w), height: pc(b.h, sprite.h) };
};

// Where completed tasks turn into something. Tasks earn stars, stars buy an egg, the
// egg reveals one of four creatures, and you raise it by carrying on with your day.
//
// The panel only ever reads the task log. Nothing in here can tick a task, which is
// what keeps the report and the streak honest while this sits on top of them.
export default function HatcheryPanel({ game, total, onOpen, onSelect, onFeed, onPin, onUnpin, dex = [], doorstep = false }) {
  const { t } = useLang();
  const { balance } = stars(game, total);
  const active = activeEntry(game);
  const rows = useMemo(() => collection(game), [game]);
  const pictures = album(game);
  const living = useMemo(() => residents(game), [game]);

  // What the room looks like: the furniture in each slot, every accessory you own,
  // and where a pet stands on each. One call, because none of it is this file's
  // business — see src/items.js. A colour theme still changes the default wall and
  // nothing else.
  const { themeId, petsSleep, hour } = useTheme();
  const scene = useMemo(() => roomScene(game, themeId), [game, themeId]);

  // The room has two places in it, and which one you are in is what you are, not
  // which one you happen to be selected.
  //
  // Every egg is in the nest. That is what a nest is for, and the shelf holds three,
  // so the nest's own art says where a clutch of one, two or three sits. Sorted by
  // id and not by progress: the collection sorts by how grown things are, and a
  // clutch that reshuffled itself every time you fed one of them would be a strange
  // thing to watch.
  const clutch = useMemo(
    () => living.filter((w) => w.stage === 'egg').sort((a, b) => (a.id < b.id ? -1 : 1)),
    [living],
  );
  const spots = clutchSpots(scene.nest && scene.nest.item, clutch.length);

  // How wide the room really is, in base pixels. It is as wide as the screen, so 134
  // on a 402pt phone and 187 on a 375pt one at x2 — and the floor maths needs the real
  // number: worked out against the narrowest the room can be, the nest took up more of
  // the floor than it does and the pets were squeezed into the far corner.
  const roomRef = useRef(null);
  const [roomW, setRoomW] = useState(ROOM.base.w);
  useLayoutEffect(() => {
    const el = roomRef.current;
    if (!el) return undefined;
    const measure = () => {
      const scale = parseFloat(getComputedStyle(el).getPropertyValue('--s')) || 1;
      const w = el.clientWidth / scale;
      if (w > 0) setRoomW((prev) => (Math.abs(prev - w) < 0.5 ? prev : w));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);

  // Everything hatched is in the play area, which is the floor that is not the
  // nest's end of the room. The one on show stands on the carpet and stays put,
  // since a pet that wandered off would leave its shadow behind. The rest stand as far
  // apart as the floor allows, at alternating depths — see spreadOut and lanesFor.
  //
  // Who gets which spot goes by id, like the clutch, so feeding one does not send the
  // others shuffling across the room.
  const walkers = useMemo(() => living.filter((w) => w.stage !== 'egg'), [living]);
  const onCarpet = walkers.some((w) => w.isActive);
  const others = useMemo(
    () => walkers.filter((w) => !w.isActive).map((w) => w.id).sort(),
    [walkers],
  );
  const floor = useMemo(() => {
    const fixed = onCarpet && scene.carpet ? scene.carpet.at : null;
    const xs = spreadOut(others.length, playArea(scene.nest, roomW), fixed);
    const lanes = lanesFor(xs, fixed);
    return new Map(others.map((id, i) => [id, { x: xs[i], top: ROOM.lanes[lanes[i]] }]));
  }, [others, onCarpet, scene, roomW]);

  // Petting. `pets` only counts taps, so that remounting the heart with it as a key
  // restarts the rise when you tap the same pet again mid-reaction.
  const [petted, setPetted] = useState(null);
  const [pets, setPets] = useState(0);
  const petTimer = useRef(null);
  const petIt = (id) => {
    setPetted(id);
    setPets((n) => n + 1);
    clearTimeout(petTimer.current);
    petTimer.current = setTimeout(() => setPetted(null), 1300);
  };
  useEffect(() => () => clearTimeout(petTimer.current), []);

  const activeProgress = progressOf(active);
  const activeTier = active ? tierOf(active.species) : null;
  const step = active ? nextStage(activeProgress, activeTier) : null;
  const activeStage = active ? stageOf(activeProgress, activeTier) : null;
  const canFeed = !!active && !!step && balance >= FEED_COST;

  // Every name in the panel comes through here, which is what makes "you don't know
  // what it is until it hatches" one rule rather than six places to keep in step.
  const known = knownSpecies(game);
  const creatureName = (species) => (known.has(species) ? t(`species.${species}`) : t('game.unknownName'));
  const stageName = (stage) => t(`stage.${stage}`);

  // ---- ta-da ----
  // Watches every owned entry's stage rather than only the one on show. Feeding only
  // grows that one, so today the two come to the same thing — but watching them all
  // costs one Map, and does not quietly depend on that staying true. (It used to be
  // load-bearing: growing up released the slot in the same update that changed the
  // stage, so watching the slot missed the last transition of the four.)
  const [tada, setTada] = useState(null);
  // The greyed-out pet whose card is open, if any.
  const [peek, setPeek] = useState(null);
  const stages = useMemo(() => new Map(rows.map((r) => [r.id, r.stage])), [rows]);
  const seen = useRef(null);
  useEffect(() => {
    const before = seen.current;
    seen.current = stages;
    // Nothing on the first pass: opening the panel is not a transition.
    if (!before) return;
    for (const [id, stage] of stages) {
      if (before.has(id) && before.get(id) !== stage) {
        const row = rows.find((r) => r.id === id);
        setTada({ id, species: row.species, stage });
        return;
      }
    }
  }, [stages, rows]);
  // Long enough to read the name, short enough not to need dismissing — though a tap
  // closes it, because anything covering the screen should.
  useEffect(() => {
    if (!tada) return undefined;
    const handle = setTimeout(() => setTada(null), 2200);
    return () => clearTimeout(handle);
  }, [tada]);

  return (
    /* A tab's page, not a sheet pulled up over the day. No title row and no close
       button: the tab bar says where you are, and there is nothing to close. */
    <div className="dt-page">
      {/* ---- the room ----
          The wallpaper tile, then every piece of furniture at its own depth, then the
          pets, then a heart when you pet one. What furniture there is comes from what
          you own: this maps over a list rather than naming the nest and the carpet,
          so a cushion, a second nest or a bought wallpaper is an entry in
          src/items.js and no change here at all. */}
      <div
        ref={roomRef}
        className="dt-room"
        data-tile={scene.tileName}
        style={{
          '--tile': `url(${scene.tile})`,
          '--tile-w': bpx(ROOM.tileWidth),
          height: bpx(ROOM.base.h),
        }}
      >
        {/* Each is one image at one place. They carry no state, nothing can be
            tapped, and they are hidden from assistive tech — the pets are the
            content. The nest's near rim is the one conditional piece: an empty bowl
            shows only its back half, which is what the art was drawn for. */}
        {scene.pieces.filter((p) => !p.overNested || clutch.length > 0).map((p) => (
          <div
            key={p.key}
            className="dt-room-piece"
            /* What it is, in the catalogue's words. In a build the picture is an
               inlined data URI with no name in it, so this is the only way to tell
               the nest from the carpet without decoding PNGs. */
            data-art={p.name}
            style={{ ...piece(p, p.at), zIndex: p.layer }}
            aria-hidden="true"
          />
        ))}
        {onCarpet && scene.carpet && scene.carpet.shadow && (
          <div
            className="dt-room-piece"
            data-art={scene.carpet.shadow.name}
            style={{ ...piece(scene.carpet.shadow, scene.carpet.at), zIndex: LAYER.floor }}
            aria-hidden="true"
          />
        )}

        {living.map((who) => {
          const sprite = spriteFor(who.species, who.stage);
          const isEgg = who.stage === 'egg';
          const name = creatureName(who.species);
          // Asleep, with "Pets can sleep" on, in its sleeping hours: it stays where it
          // stands, and a tap does nothing.
          const asleep = petsSleep && isAsleep(who.species, who.stage, hour);
          // Three places something can be, and which one is decided by what it is
          // rather than by which one you have selected.
          //
          // An egg is in the nest, at its spot in the clutch. The seat and the spots
          // both come off the nest itself, so nest art of another shape moves the
          // eggs with it rather than leaving a number behind in this file.
          const seat = clutch.indexOf(who);
          const [dx, dy] = seat >= 0 ? (spots[seat] || [0, 0]) : [0, 0];
          const home = isEgg ? scene.nest : scene.carpet;
          const onFloor = floor.get(who.id);
          const spot = isEgg && scene.nest
            ? {
              left: `${scene.nest.at * 100}%`,
              top: bpx(scene.nest.seatY + dy),
              transform: `translateX(-50%) translateX(${bpx(dx)})`,
            }
            : who.isActive && home
              ? { ...across(home.at), top: bpx(home.seatY) }
              : onFloor
                ? { ...across(onFloor.x), top: bpx(onFloor.top) }
                : { ...across(0.5), top: bpx(ROOM.lanes.front) };
          const top = isEgg ? null : who.isActive && home ? home.seatY : (onFloor ? onFloor.top : ROOM.lanes.front);
          // Painter's order: whoever stands further down the room is nearer, so they
          // overlap the ones behind, and two pets sharing a patch of floor read as one
          // in front of the other rather than as a drawing order nobody chose.
          //
          // The nest is the exception, and the reason its near rim is a separate layer
          // at all: what is in it goes *under* that rim, which is what makes an egg
          // sit inside the nest rather than on top of it. Within the nest the clutch
          // is ordered back to front, so the one nestled in front overlaps the two
          // behind it. Both depths are named in items.js, with room left above each
          // for exactly these two nudges.
          //
          // On the floor, depth is simply how far down the room a pet stands: its row,
          // or the carpet's seat for the one on show.
          const depth = isEgg
            ? LAYER.nested + Math.max(0, seat)
            : LAYER.pets + Math.max(0, top - ROOM.lanes.back);
          return (
            <button
              key={who.id}
              type="button"
              /* Which pet this is, in the markup. A roomful of creatures overlap by
                 design, so "the third button" is no way to name one. */
              data-pet={who.id}
              /* An egg never walks: it is in the nest, and the one on show stays on
                 its carpet or it would leave its shadow behind. */
              className={`dt-resident ${who.isActive ? 'active' : ''} ${!isEgg && !who.isActive && !asleep ? 'walks' : ''} ${asleep ? 'asleep' : ''}`}
              data-asleep={asleep ? '1' : undefined}
              style={{
                ...spot,
                zIndex: depth,
                /* A gentle sway rather than a stroll: far enough to read as alive,
                   short enough that a pet does not walk into its neighbour or off the
                   edge of the room. The edges in items.js allow for the most of it.
                   Tenths of a second for the timing, for the same reason the blink
                   uses them: whole seconds had two of three pets pacing in step. */
                '--drift': `${WALK_SWAY.min + (seedAt(who.seed, 5) % (WALK_SWAY.max - WALK_SWAY.min + 1))}%`,
                '--walk-dur': `${7 + (seedAt(who.seed, 3) % 81) / 10}s`,
                '--walk-delay': `-${(seedAt(who.seed, 4) % 150) / 10}s`,
              }}
              title={`${name} · ${stageName(who.stage)}`}
              aria-label={t(asleep ? 'game.asleepAria' : 'game.petAria', { name })}
              onClick={() => { if (!asleep) petIt(who.id); }}
            >
              {/* The wander is on its own element so the outer can keep the half-width
                  offset that centres the sprite on its spot — one transform cannot do
                  both — and the bob and the hop are on a third, for the same reason.
                  The heart is the pet's own business: see Pet.jsx. */}
              <div className="dt-resident-body">
                <Pet
                  sprite={sprite}
                  /* The CSS scales it: see .dt-resident .dt-pixel. */
                  size={ROOM.sprite}
                  seed={who.seed}
                  isEgg={isEgg}
                  happy={petted === who.id}
                  pets={pets}
                  label={name}
                  asleep={asleep}
                />
                {/* What a tap lands on — see hitArea. Inside the element that walks, so
                    it walks too; the rest of the button lets taps through. */}
                <span className="dt-resident-hit" style={hitArea(sprite)} aria-hidden="true" />
              </div>
            </button>
          );
        })}

        {living.length === 0 && <div className="dt-habitat-empty">{t('game.habitatEmpty')}</div>}
      </div>

      <div className="dt-field-label" style={{ marginTop: 18 }}>{t('game.raising')}</div>
      {active ? (
        <div className="dt-raise-card">
          {/* The one you are raising blinks too — it is the pet you are looking at
              while you feed it. Canvas-fit, like the room, so it is a touch larger
              a number than the 72 a cropped sprite used to be given, so an egg still fills the slot. */}
          <Pet
            sprite={spriteFor(active.species, activeStage)}
            size={104}
            seed={seedFromId(active.id)}
            label={creatureName(active.species)}
          />
          <div className="dt-raise-body">
            <div className="dt-raise-name">{creatureName(active.species)} <TierBadge tier={activeTier} size={14} /></div>
            <div className="dt-raise-stage">{stageName(activeStage)}</div>
            {/* A line about the pet, once it has hatched: an opened egg is not named yet, and
                this would name it. A pet drawn without one simply has none. */}
            {activeStage !== 'egg' && t(`about.${active.species}`) !== `about.${active.species}` && (
              <div className="dt-raise-about">{t(`about.${active.species}`)}</div>
            )}
            {step ? (
              <>
                <div className="dt-raise-track">
                  <div className="dt-raise-fill" style={{ width: `${Math.round((step.done / step.need) * 100)}%` }} />
                </div>
                <div className="dt-raise-meta">
                  {t('game.toNext', { done: step.done, need: step.need, stage: stageName(step.into) })}
                </div>
              </>
            ) : (
              <div className="dt-raise-meta">{t('game.fullyGrown')}</div>
            )}
            {/* Feeding is the only button here. Raise and Put down used to flank it
                — tapping a pet in the collection is both of those now, so the slot
                is simply whichever one you picked. Disabled for exactly the reasons
                feed() refuses, and absent entirely once there is nothing to grow. */}
            {step && (
              <div className="dt-raise-actions">
                <button className="dt-feed-btn" disabled={!canFeed} onClick={onFeed}>
                  {/* An egg is not fed, it is hatched. Same star, same step of
                      progress, different word for the one stage where feeding is
                      the wrong verb. */}
                  {t(activeStage === 'egg' ? 'game.hatch' : 'game.feed')}
                  {' '}<Pixel sprite={PIXEL_STAR_SMALL} size={14} /> {FEED_COST}
                </button>
              </div>
            )}
            {step && !canFeed && (
              <div className="dt-raise-meta">{t('game.needMore', { n: FEED_COST - balance })}</div>
            )}
          </div>
        </div>
      ) : (
        <div className="dt-empty-manage" style={{ padding: '10px 0' }}>{t('game.nothingRaising')}</div>
      )}

      {/* ---- what you own ---- */}
      <div className="dt-field-label" style={{ marginTop: 20 }}>{t('game.collection')}</div>
      {rows.length === 0
        ? <div className="dt-empty-manage" style={{ padding: '10px 0' }}>{t('game.collectionEmpty')}</div>
        /* The Raise button used to say what a card was for. Tapping one does not, so
           this does. */
        : <div className="dt-hint" style={{ marginTop: 0, marginBottom: 8 }}>{t('game.collectionHint')}</div>}
      {/* An earned egg with no space for it yet. It arrives, with its popup, when a hatch
          makes room. */}
      {doorstep && <div className="dt-doorstep" role="status">{t('gift.doorstep')}</div>}
      <div className="dt-collection">
        {rows.map((row) => {
          const unopened = !row.species;
          const isActive = game.activeId === row.id;
          const grown = !unopened && !nextStage(row.progress, row.tier);
          const body = (
            <>
              {/* Canvas-fit, so every picture is the same square and every creature
                  stands on its bottom edge — a row of them lines up instead of each
                  being blown up to fill a box of its own shape. It also puts the
                  stages at their true relative sizes, which is the same reason the
                  room uses it: an egg is small and an adult is not.

                  The name used to sit under here. The picture says which animal it
                  is, and a word under every one of a dozen cards was the noisiest
                  thing in the grid. */}
              <Pixel
                sprite={unopened ? MYSTERY_EGG : spriteFor(row.species, row.stage)}
                size={56}
                fit="canvas"
                label={unopened ? t('game.mysteryEgg') : creatureName(row.species)}
              />
              {/* Rarity shows as soon as the egg is opened, before the name does: what
                  kind of find it is is the first thing you learn, and the name is
                  still the payoff for hatching it. */}
              <TierBadge tier={row.tier} />
            </>
          );
          // Nothing is written under a picture. The name went first, then the stage:
          // a dozen captions were the noisiest thing on the page, and the sprite
          // already says which animal it is and how far along. Both still reach a
          // screen reader — the species through the sprite's label, the stage through
          // the card's title, the same pairing the room uses.
          const caption = unopened ? t('game.unopened') : `${creatureName(row.species)} · ${stageName(row.stage)}`;
          // An unopened egg stays a plain card, because it holds the Open button and
          // a button inside a button is not a thing. Everything else *is* the button:
          // tapping a pet puts it on show, which is all choosing one means now.
          if (unopened) {
            return (
              <div key={row.id} className="dt-creature-card" title={caption}>
                {body}
                <button className="dt-preset-btn" onClick={() => onOpen(row.id)}>
                  <Sparkles size={13} /> {t('game.open')}
                </button>
              </div>
            );
          }
          return (
            <button
              key={row.id}
              type="button"
              className={`dt-creature-card ${isActive ? 'active' : ''}`}
              title={caption}
              aria-pressed={isActive}
              onClick={() => onSelect(row.id)}
            >
              {body}
              {/* No "on show" flag here: the pet that is selected is the one shown
                  under Feeding, and saying it twice makes the grid noisier without
                  saying anything the ring does not. "Fully grown" stays, because it
                  is about the creature rather than about which one you picked. */}
              {grown && <div className="dt-creature-flag done">{t('game.fullyGrown')}</div>}
            </button>
          );
        })}
        {/* Every pet not yet had, greyed out: its shape, and nothing else. Tapping one says
            only what it would take to meet it — for a pet from a hidden achievement, a hint. */}
        {dex.map((d) => (
          <button
            key={`dex-${d.species}`}
            type="button"
            className="dt-dex-card"
            data-dex={d.species}
            aria-label={t('dex.unknown')}
            onClick={() => setPeek(d)}
          >
            <Pixel sprite={silhouette(spriteFor(d.species, 'adult'))} size={56} fit="canvas" />
          </button>
        ))}
      </div>

      {/* ---- the album ---- */}
      <div className="dt-field-label" style={{ marginTop: 20 }}>{t('game.album')}</div>
      {pictures.length === 0 ? (
        <div className="dt-empty-manage" style={{ padding: '10px 0' }}>{t('game.albumEmpty')}</div>
      ) : (
        <>
          {/* Says which of the two modes the icon is in, so "nothing is ringed" reads
              as "the plain egg" rather than as nothing having been set. */}
          <div className="dt-hint" style={{ marginTop: 0 }}>
            {game.icon ? t('game.pinHint') : t('game.following')}
          </div>
          {pictures.map((row) => (
            <div key={row.species} className="dt-album-row">
              <div className="dt-album-species">{creatureName(row.species)} <TierBadge tier={row.tier} size={14} /></div>
              <div className="dt-album-stages">
                {row.stages.map((stage) => {
                  const pinned = isPinned(game, row.species, stage);
                  return (
                    <button
                      key={stage}
                      className={`dt-album-shot ${pinned ? 'pinned' : ''}`}
                      aria-pressed={pinned}
                      title={`${creatureName(row.species)} · ${stageName(stage)}`}
                      onClick={() => (pinned ? onUnpin() : onPin(row.species, stage))}
                    >
                      {/* Square, like the collection: the whole canvas, so a row of
                          stages lines up on one baseline and reads as the creature
                          growing rather than as four pictures of different shapes.
                          No caption either — the row is a strip of pictures, and the
                          button's title still names the stage. */}
                      <Pixel sprite={spriteFor(row.species, stage)} size={44} fit="canvas" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </>
      )}

    {/* ---- ta-da ----
        Over the whole panel rather than inside the card, because a stage change is
        the thing the stars were for and it deserves the screen for two seconds. The
        sprite is the new one, so hatching reveals both the animal and its name here
        — which is the first time either has been shown. */}
    {peek && (
      <div className="dt-modal-overlay" onClick={() => setPeek(null)}>
        <div className="dt-modal-sheet dt-dex-sheet" role="dialog" aria-modal="true" aria-label={t('dex.unknown')} onClick={(e) => e.stopPropagation()}>
          <div className="dt-dex-peek">
            <Pixel sprite={silhouette(spriteFor(peek.species, 'adult'))} size={72} fit="canvas" />
            <div>
              <div className="dt-dex-name">{t('game.unknownName')}</div>
              <div className="dt-dex-hint" data-hint={peek.from || 'egg'}>{t(peek.from ? `hint.${peek.from}` : 'dex.fromEgg')}</div>
            </div>
          </div>
          <button className="dt-btn-secondary" style={{ width: '100%', marginTop: 16 }} onClick={() => setPeek(null)}>{t('common.close')}</button>
        </div>
      </div>
    )}
    {tada && (
      <div className="dt-tada" onClick={(e) => { e.stopPropagation(); setTada(null); }} role="status">
        <div className="dt-tada-card">
          <div className="dt-tada-burst" aria-hidden="true">
            {/* Eight sparks on the compass points, flung out and gone. Plain divs:
                a spark is one square, and a sprite for that would be a sprite of a
                square. */}
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <span key={i} className="dt-tada-spark" style={{ '--angle': `${i * 45}deg` }} />
            ))}
            <Pixel sprite={spriteFor(tada.species, tada.stage)} size={96} label={creatureName(tada.species)} />
          </div>
          <div className="dt-tada-word">{t('game.tada')}</div>
          {/* Just the name: the moment is meeting it, not reading its stage or tier, which
              the Feeding card and the collection already say. */}
          <div className="dt-tada-name">{creatureName(tada.species)}</div>
        </div>
      </div>
    )}
    </div>
  );
}
