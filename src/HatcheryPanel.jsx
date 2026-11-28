import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useLang } from './i18n/LanguageProvider';
import Pixel from './Pixel';
import Pet from './Pet';
import { spriteFor, contentBox, MYSTERY_EGG, PIXEL_STAR_SMALL } from './pixels';
import { ROOM, LAYER, spanAt, freeFloor, spreadAlong, clutchSpots } from './items';
import { roomScene } from './room';
import { useTheme } from './ThemeProvider';
import { stars, collection, activeEntry, progressOf, nextStage, stageOf, album, isPinned, residents, knownSpecies, FEED_COST } from './game';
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

// Where the pets that are not the one on show stand: spread along whatever floor is
// free, which freeFloor() in src/items.js works out from the furniture's own widths.
// It used to be two hand-tuned percentage bands here, which had a cat standing in the
// nest and would have been wrong the moment a nest of another size existed.
//
// The y still varies by a few pixels, which gives a crowd some depth and is also what
// decides who is in front — see the z-index below.
const wanderSpot = (seed, index, count, spans, floorY) => ({
  left: `${spreadAlong(spans, index, count) * 100}%`,
  top: bpx(floorY - 3 + (seedAt(seed, 2) % 7)),
});

// A tap should land on the creature, not on the empty corners of its canvas. Every
// sprite is drawn on a 24x24 box with a margin, and in the nest those boxes overlap
// almost completely: three eggs sit within 14 base pixels of each other, so the one
// drawn in front would swallow every tap meant for the two behind it.
//
// clip-path takes pointer events with it, which is the whole trick. Sideways only —
// the top is pulled well outside the box so the heart, which floats above the head,
// is neither clipped nor made untappable, and the bottom is left alone.
const hitBox = (sprite) => {
  const box = contentBox(sprite.rows, sprite.w, sprite.h);
  const left = (box.x / sprite.w) * 100;
  const right = ((sprite.w - box.x - box.w) / sprite.w) * 100;
  return `inset(-100% ${right}% 0% ${left}%)`;
};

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

  // What the room looks like: the furniture in each slot, every accessory you own,
  // and where a pet stands on each. One call, because none of it is this file's
  // business — see src/items.js. A colour theme still changes the default wall and
  // nothing else.
  const { themeId } = useTheme();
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

  // Everything hatched is in the play area, which is the floor that is not the
  // nest's end of the room. The one on show stands on the carpet and stays put,
  // since a pet that wandered off would leave its shadow behind.
  const walkers = useMemo(() => living.filter((w) => w.stage !== 'egg'), [living]);
  const onCarpet = walkers.some((w) => w.isActive);
  const others = walkers.filter((w) => !w.isActive).map((w) => w.id);
  const spans = useMemo(() => {
    const solid = [scene.nest, scene.carpet]
      .filter((f) => f && f.solid)
      .map((f) => spanAt(f.at, f.width + ROOM.sprite));
    const seat = onCarpet ? scene.carpet : null;
    return freeFloor(solid, seat ? [spanAt(seat.at, ROOM.sprite * 2)] : [], others.length);
  }, [scene, onCarpet, others.length]);
  const floorY = (scene.carpet && scene.carpet.seatY) || ROOM.floorTopY;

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
  // Watches every owned entry's stage rather than only the one on show. Feeding only
  // grows that one, so today the two come to the same thing — but watching them all
  // costs one Map, and does not quietly depend on that staying true. (It used to be
  // load-bearing: growing up released the slot in the same update that changed the
  // stage, so watching the slot missed the last transition of the four.)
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
          The wallpaper tile, then every piece of furniture at its own depth, then the
          pets, then a heart when you pet one. What furniture there is comes from what
          you own: this maps over a list rather than naming the nest and the carpet,
          so a cushion, a second nest or a bought wallpaper is an entry in
          src/items.js and no change here at all. */}
      <div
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

        {living.map((who, i) => {
          const sprite = spriteFor(who.species, who.stage);
          const isEgg = who.stage === 'egg';
          const name = creatureName(who.species);
          // Three places something can be, and which one is decided by what it is
          // rather than by which one you have selected.
          //
          // An egg is in the nest, at its spot in the clutch. The seat and the spots
          // both come off the nest itself, so nest art of another shape moves the
          // eggs with it rather than leaving a number behind in this file.
          const seat = clutch.indexOf(who);
          const [dx, dy] = seat >= 0 ? (spots[seat] || [0, 0]) : [0, 0];
          const home = isEgg ? scene.nest : scene.carpet;
          const spot = isEgg && scene.nest
            ? {
              left: `${scene.nest.at * 100}%`,
              top: bpx(scene.nest.seatY + dy),
              transform: `translateX(-50%) translateX(${bpx(dx)})`,
            }
            : who.isActive && home
              ? { ...across(home.at), top: bpx(home.seatY) }
              : { ...wanderSpot(who.seed, others.indexOf(who.id), others.length, spans, floorY), transform: 'translateX(-50%)' };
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
          const depth = isEgg
            ? LAYER.nested + Math.max(0, seat)
            : LAYER.pets + (who.isActive ? 3 : seedAt(who.seed, 2) % 7);
          return (
            <button
              key={who.id}
              type="button"
              /* Which pet this is, in the markup. A roomful of creatures overlap by
                 design, so "the third button" is no way to name one. */
              data-pet={who.id}
              /* An egg never walks: it is in the nest, and the one on show stays on
                 its carpet or it would leave its shadow behind. */
              className={`dt-resident ${who.isActive ? 'active' : ''} ${!isEgg && !who.isActive ? 'walks' : ''}`}
              style={{
                ...spot,
                zIndex: depth,
                /* Tapping lands on the creature rather than on the empty corners of
                   its canvas. Three eggs in a nest overlap — the opening is 22 base
                   pixels and an egg is 12 — so without this the one in front would
                   take every tap, since its 24-wide box covers the other two whole.
                   Clipped sideways only, and well above, so the heart still shows. */
                clipPath: hitBox(sprite),
                /* Tenths of a second, not whole ones, for the same reason the blink
                   uses them: nine possible walk lengths and eleven possible offsets
                   had two of three pets pacing in step on the first try. */
                '--drift': `${18 + (seedAt(who.seed, 5) % 20)}%`,
                '--walk-dur': `${7 + (seedAt(who.seed, 3) % 81) / 10}s`,
                '--walk-delay': `-${(seedAt(who.seed, 4) % 150) / 10}s`,
              }}
              title={`${name} · ${stageName(who.stage)}`}
              aria-label={t('game.petAria', { name })}
              onClick={() => petIt(who.id)}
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
                />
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
              {/* No "on show" flag here: the pet that is selected is the one shown
                  under Feeding, and saying it twice makes the grid noisier without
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
              as "the plain egg" rather than as nothing having been set. */}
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
