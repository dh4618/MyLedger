import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import Pixel from './Pixel';
import { spriteFor, hasAltFrame, MYSTERY_EGG, PIXEL_STAR_SMALL } from './pixels';
import { ROOM, ROOM_ART, ROOM_TILES, heartOffset } from './room';
import { useTheme } from './ThemeProvider';
import { stars, collection, activeEntry, progressOf, nextStage, stageOf, album, isPinned, residents, knownSpecies, seedAt, seedFromId, FEED_COST } from './game';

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
const piece = (art, { w, h, y }, at) => ({
  ...across(at),
  top: bpx(y),
  width: bpx(w),
  height: bpx(h),
  backgroundImage: `url(${art})`,
});

// Where the pets that are not the one on show stand.
//
// Spread evenly rather than scattered, along the half of the floor the one on show is
// not standing on. A seeded x put a cat eight pixels behind a fox, which at this size
// is a cat you cannot see at all — the room is 134 base pixels wide and a sprite is
// 24 of them, so there is not enough floor to leave placement to a hash.
//
// The y still varies by a few pixels, which gives a crowd some depth and is also what
// decides who is in front — see the z-index below.
const BAND = { low: [6, 54], high: [46, 94], all: [8, 92] };
const wanderSpot = (seed, index, count, away) => {
  const [from, to] = BAND[away] || BAND.all;
  const step = (to - from) / Math.max(1, count);
  return {
    left: `${from + step * (index + 0.5)}%`,
    top: bpx(ROOM.petY - 3 + (seedAt(seed, 2) % 7)),
  };
};

// A creature's three frames, stacked, blinking on its own rhythm.
//
// The frames sit exactly over one another and are uncovered a frame at a time. They
// can simply be revealed rather than cross-faded because they share a canvas and
// differ only around the eyes, so the top one covers the ones beneath wherever it is
// drawn at all — which also means one animation per frame and no two timelines to
// drift apart.
//
// An egg has no eyes. Its second and third frames are the whole shape nudged a pixel
// each way, so the same machinery wobbles it, and petting it shakes it rather than
// changing its face.
//
// `fit` is canvas here and not negotiable. Cropping to the drawn pixels would scale
// the frames differently — a wobble frame's bounding box differs by exactly the pixel
// it was nudged — and faithfully undo the wobble.
function Pet({ sprite, size, label, seed, isEgg, happy }) {
  return (
    <div
      className={`dt-pet-frames ${happy ? 'is-happy' : ''} ${isEgg ? 'is-egg' : ''}`}
      style={{
        // Tenths of a second, not whole ones: six possible periods and seven possible
        // offsets is 42 combinations, and three creatures found a collision on the
        // first try.
        '--blink-dur': `${4 + (seedAt(seed, 6) % 41) / 10}s`,
        '--blink-delay': `-${(seedAt(seed, 7) % 80) / 10}s`,
        '--bob-delay': `-${(seedAt(seed, 8) % 16) / 10}s`,
      }}
    >
      <Pixel sprite={sprite} size={size} fit="canvas" label={label} />
      {hasAltFrame(sprite) && (
        <Pixel sprite={sprite} frame="alt" size={size} fit="canvas" className="dt-blink-frame" />
      )}
      {sprite.happy && (
        <Pixel sprite={sprite} frame="happy" size={size} fit="canvas" className="dt-happy-frame" />
      )}
    </div>
  );
}

// Where completed tasks turn into something. Tasks earn stars, stars buy an egg, the
// egg reveals one of four creatures, and you raise it by carrying on with your day.
//
// The panel only ever reads the task log. Nothing in here can tick a task, which is
// what keeps the report and the streak honest while this sits on top of them.
export default function HatcheryPanel({ game, total, onOpen, onSelect, onFeed, onPin, onUnpin }) {
  const { t } = useLang();
  const { balance } = stars(game, total);
  const active = activeEntry(game);
  const rows = useMemo(() => collection(game), [game]);
  const pictures = album(game);
  const living = residents(game);

  // The room's wallpaper is the only thing a colour theme changes about it.
  const { themeId } = useTheme();
  // Where the one on show is standing, which decides whether the nest's front rim is
  // drawn and whether there is a shadow on the carpet.
  const shown = living.find((w) => w.isActive) || null;
  const inNest = !!shown && shown.stage === 'egg';
  const onCarpet = !!shown && !inNest;
  // The others fill the floor away from whichever half the one on show is standing in.
  const others = living.filter((w) => !w.isActive).map((w) => w.id);
  const away = inNest ? 'high' : onCarpet ? 'low' : 'all';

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
  const step = active ? nextStage(activeProgress) : null;
  const activeStage = active ? stageOf(activeProgress) : null;
  const canFeed = !!active && !!step && balance >= FEED_COST;

  // Every name in the panel comes through here, which is what makes "you don't know
  // what it is until it hatches" one rule rather than six places to keep in step.
  const known = knownSpecies(game);
  const creatureName = (species) => (known.has(species) ? t(`species.${species}`) : t('game.unknownName'));
  const stageName = (stage) => t(`stage.${stage}`);

  // ---- ta-da ----
  // Watches every owned entry's stage, not just the one in the slot: reaching adult
  // releases the slot in the same update that changes the stage, so anything hanging
  // off `active` would miss the last and best transition of the four.
  const [tada, setTada] = useState(null);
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
          Seven layers, back to front: the wallpaper tile, the nest's back half, the
          carpet, the shadow under whoever is on it, the pets, the nest's front rim —
          which is what makes an egg sit *inside* the nest rather than on it — and a
          heart when you pet one.

          Everything is positioned in base pixels times --s, from src/room.js, so the
          art and the numbers that place it come from one file. A theme changes the
          wallpaper and nothing else. */}
      <div
        className="dt-room"
        style={{
          '--tile': `url(${ROOM_TILES[themeId] || ROOM_TILES['rose-pine-dawn']})`,
          '--tile-w': bpx(ROOM.tileWidth),
          height: bpx(ROOM.base.h),
        }}
      >
        <div className="dt-room-piece" style={piece(ROOM_ART.nestBack, ROOM.nest, ROOM.nestAt)} aria-hidden="true" />
        <div className="dt-room-piece" style={piece(ROOM_ART.carpet, ROOM.carpet, ROOM.carpetAt)} aria-hidden="true" />
        {onCarpet && (
          <div className="dt-room-piece" style={piece(ROOM_ART.shadow, ROOM.shadow, ROOM.carpetAt)} aria-hidden="true" />
        )}

        {living.map((who, i) => {
          const sprite = spriteFor(who.species, who.stage);
          const isEgg = who.stage === 'egg';
          const name = creatureName(who.species);
          // The one on show stands where the art was drawn for it — in the nest if it
          // is still an egg, on the carpet once it has hatched — and stays put, since
          // a pet that wandered off would leave its shadow behind. Everyone else you
          // have hatched mills about on the floor around them.
          const spot = who.isActive
            ? { ...across(isEgg ? ROOM.nestAt : ROOM.carpetAt), top: bpx(isEgg ? ROOM.eggY : ROOM.petY) }
            : { ...wanderSpot(who.seed, others.indexOf(who.id), others.length, away), transform: 'translateX(-50%)' };
          // Painter's order: whoever stands further down the room is nearer, so they
          // overlap the ones behind, and two pets sharing a patch of floor read as one
          // in front of the other rather than as a drawing order nobody chose.
          //
          // The egg in the nest is the exception, and the reason the rim is a separate
          // layer at all: it goes *under* that rim, which is what makes it sit inside
          // the nest rather than on top of it.
          const depth = who.isActive && isEgg
            ? 3
            : 5 + (who.isActive ? 3 : seedAt(who.seed, 2) % 7);
          const heart = heartOffset(who.species, who.stage);
          return (
            <button
              key={who.id}
              type="button"
              className={`dt-resident ${who.isActive ? 'active' : 'walks'}`}
              style={{
                ...spot,
                zIndex: depth,
                '--drift': `${18 + (seedAt(who.seed, 5) % 20)}%`,
                '--walk-dur': `${7 + (seedAt(who.seed, 3) % 9)}s`,
                '--walk-delay': `-${seedAt(who.seed, 4) % 11}s`,
              }}
              title={`${name} · ${stageName(who.stage)}`}
              aria-label={t('game.petAria', { name })}
              onClick={() => petIt(who.id)}
            >
              {/* The wander is on its own element so the outer can keep the half-width
                  offset that centres the sprite on its spot — one transform cannot do
                  both — and the bob and the hop are on a third, for the same reason. */}
              <div className="dt-resident-body">
                <Pet
                  sprite={sprite}
                  /* The CSS scales it: see .dt-room .dt-pixel. */
                  size={ROOM.sprite}
                  seed={who.seed}
                  isEgg={isEgg}
                  happy={petted === who.id}
                  label={name}
                />
              </div>
              {petted === who.id && (
                <img
                  key={pets}
                  className="dt-room-heart"
                  src={ROOM_ART.heart}
                  alt=""
                  style={{
                    left: bpx(heart.x),
                    top: bpx(heart.y),
                    width: bpx(ROOM.heart.w),
                    height: bpx(ROOM.heart.h),
                  }}
                />
              )}
            </button>
          );
        })}

        {/* Last, so the rim overlaps the egg sitting in it. Only while it is an egg:
            once it hatches it moves to the carpet and the nest is empty. */}
        {inNest && (
          <div className="dt-room-piece front" style={piece(ROOM_ART.nestFront, ROOM.nest, ROOM.nestAt)} aria-hidden="true" />
        )}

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
            <div className="dt-raise-name">{creatureName(active.species)}</div>
            <div className="dt-raise-stage">{stageName(activeStage)}</div>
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
      <div className="dt-collection">
        {rows.map((row) => {
          const unopened = !row.species;
          const isActive = game.activeId === row.id;
          const grown = !unopened && !nextStage(row.progress);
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
                size={60}
                fit="canvas"
                label={unopened ? t('game.mysteryEgg') : creatureName(row.species)}
              />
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
              {/* No "raising now" here: the pet that is selected is the one shown
                  under Raising, and saying it twice makes the grid noisier without
                  saying anything the ring does not. "Fully grown" stays, because it
                  is about the creature rather than about which one you picked. */}
              {grown && <div className="dt-creature-flag done">{t('game.fullyGrown')}</div>}
            </button>
          );
        })}
      </div>

      {/* ---- the album ---- */}
      <div className="dt-field-label" style={{ marginTop: 20 }}>{t('game.album')}</div>
      {pictures.length === 0 ? (
        <div className="dt-empty-manage" style={{ padding: '10px 0' }}>{t('game.albumEmpty')}</div>
      ) : (
        <>
          {/* Says which of the two modes the icon is in, so "nothing is ringed" reads
              as "following your pet" rather than as nothing having been set. */}
          <div className="dt-hint" style={{ marginTop: 0 }}>
            {game.icon ? t('game.pinHint') : t('game.following')}
          </div>
          {pictures.map((row) => (
            <div key={row.species} className="dt-album-row">
              <div className="dt-album-species">{creatureName(row.species)}</div>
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
          <div className="dt-tada-name">{creatureName(tada.species)}</div>
          <div className="dt-tada-stage">{stageName(tada.stage)}</div>
        </div>
      </div>
    )}
    </div>
  );
}
