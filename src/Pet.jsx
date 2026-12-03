import React from 'react';
import Pixel from './Pixel';
import { hasAltFrame, headAnchor } from './pixels';
import { seedAt } from './seeds';
import { PICTURES } from './artPictures';

// A creature, drawn and alive: three frames stacked, blinking on its own rhythm,
// bobbing on the spot, and — when you pet it — pleased about it, with a heart.
//
// All of that used to be split in two. This component drew the frames, and whatever
// was showing it had to know to draw a heart as well, where that heart went for each
// species and stage, and what to key it on so a second tap restarted the rise. Which
// meant petting worked in exactly one place and a new creature needed four more
// hand-measured numbers in a table in room.js before its heart sat on its head.
//
// Now the whole reaction belongs to the pet. Anywhere one is drawn, petting it works,
// and a creature nobody has drawn yet works too.

// The heart, in the sprite's own pixels: seven across, six tall, floating eight
// above the top of the head.
const HEART = { w: 7, h: 6, above: 8 };

// How far it rises, as a share of its own height — four sprite pixels of a six-pixel
// heart. Stepped, like everything else in here.
const RISE = (4 / HEART.h) * 100;

// The zzz of a pet asleep (art/effects/zzz.png): four 16x16 frames side by side, stepped
// through at half a second each by the CSS, its top-left one right of the head's centre
// and fourteen above the top of the head — from the same anchor as the heart.
const ZZZ = { w: 16, h: 16, dx: 1, dy: -14 };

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
// it was nudged — and faithfully undo the wobble. It is also what the heart's
// placement assumes: the box it is positioned inside is the sprite's whole 24x24.
// Asleep (`asleep`), it shows its blink frame and nothing else, breathes rather than bobs,
// and wears the zzz; the caller makes a tap do nothing.
export default function Pet({ sprite, size, label, seed, isEgg, happy, pets = 0, asleep = false }) {
  const head = headAnchor(sprite);
  // Everything about the heart is a share of the pet's own box rather than a length
  // in pixels. That is what lets one component be the pet in the room, drawn at a
  // whole-number scale a media query picks, and the pet in the feeding card, drawn at
  // 104px — without either of them having to tell it which. In the room the shares
  // still land on whole pixels, because the box is 24 sprite pixels times a whole
  // number and these are all twenty-fourths of it.
  const acrossPc = (n) => `${(n / sprite.w) * 100}%`;
  const downPc = (n) => `${(n / sprite.h) * 100}%`;

  return (
    <div className="dt-pet">
      <div
        className={`dt-pet-frames ${happy && !asleep ? 'is-happy' : ''} ${isEgg ? 'is-egg' : ''} ${asleep ? 'is-asleep' : ''}`}
        style={{
          // Tenths of a second, not whole ones: six possible periods and seven
          // possible offsets is 42 combinations, and three creatures found a
          // collision on the first try.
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
      {/* Outside the hopping element, so it rises straight up rather than hopping
          along with the creature. Keyed on the tap count, so tapping again mid-rise
          remounts it and starts the rise over. */}
      {asleep && (
        <span
          className="dt-pet-zzz"
          aria-hidden="true"
          style={{
            left: acrossPc(head.x + ZZZ.dx),
            top: downPc(head.y + ZZZ.dy),
            width: acrossPc(ZZZ.w),
            height: downPc(ZZZ.h),
            backgroundImage: `url(${PICTURES.zzz})`,
          }}
        />
      )}
      {happy && !asleep && (
        <img
          key={pets}
          className="dt-pet-heart"
          src={PICTURES.heart}
          alt=""
          style={{
            left: acrossPc(head.x - (HEART.w - 1) / 2),
            top: downPc(head.y - HEART.above),
            width: acrossPc(HEART.w),
            height: downPc(HEART.h),
            '--rise': `${RISE}%`,
          }}
        />
      )}
    </div>
  );
}
