import React, { useEffect, useRef, useState } from 'react';
import Pixel from './Pixel';
import { genId } from './ids';
import { PIXEL_STAR, PIXEL_PLUS_ONE } from './pixels';

// Collecting a quest reward earns stars, and each flies from the Collect button to the
// counter so you can see where it went. Each flight is a transient entry here, cleared when its
// animation ends — nothing about it is stored, and it never touches the task log.
//
// `counterRef` goes on the counter, which is where every star is aimed.
export function useStarFlights() {
  const counterRef = useRef(null);
  const [flights, setFlights] = useState([]);
  // A brief squeeze as each star lands, so the number doesn't silently tick over.
  const [landed, setLanded] = useState(0);

  // `delay` (ms) staggers several stars thrown at once: all are in the list from the start,
  // so the counter holds every one of them back until it lands.
  const launch = (fromRect, delay = 0) => {
    const target = counterRef.current;
    if (!fromRect || !target) return;
    // Honour the same preference the rest of the app does: the count still updates, it
    // just arrives without the journey.
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = target.getBoundingClientRect();
    const x = fromRect.left + fromRect.width / 2;
    const y = fromRect.top + fromRect.height / 2;
    const dx = (to.left + to.width / 2) - x;
    const dy = (to.top + to.height / 2) - y;
    const span = Math.hypot(dx, dy);
    setFlights((list) => [...list, {
      id: genId(),
      x,
      y,
      dx,
      dy,
      // It is thrown, not dragged: the CSS carries the star along the straight line
      // between the two points and adds this much lift at the top, which bends that
      // line into an arc. Scaled by the distance so a tick near the counter is a flick
      // and one from the bottom of a long day is a proper lob, and capped so a tall
      // screen doesn't throw it off the top.
      lift: Math.round(Math.min(130, 36 + span * 0.24)),
      // Whole-pixel hops rather than a glide, about one per 14px travelled. Moving pixel
      // art smoothly is what made the straight line read as a browser effect laid over
      // the game instead of part of it. Set here rather than in the stylesheet because
      // it follows from the distance.
      steps: Math.min(26, Math.max(9, Math.round(span / 14))),
      delay,
    }]);
  };

  const land = (id) => {
    setFlights((list) => list.filter((f) => f.id !== id));
    setLanded((n) => n + 1);
  };
  useEffect(() => {
    if (!landed) return undefined;
    const handle = setTimeout(() => setLanded(0), 420);
    return () => clearTimeout(handle);
  }, [landed]);

  return { counterRef, flights, landed: landed > 0, launch, land };
}

// Fixed and pointer-events:none, so a star in flight never swallows a tap on the row
// underneath — you can tick three things in a row without waiting.
//
// Three nested elements because a thrown thing is two motions at once: the outer one
// carries the star along the straight line between the checkbox and the counter, the
// middle one adds the rise and fall that bends that line into an arc, and the sprite
// does the pop and the blink. One keyframe set would have to spell the parabola out
// step by step, and could not scale its height to how far the star was thrown.
export default function StarFlights({ flights, onLand }) {
  return flights.map((f) => (
    <div
      key={f.id}
      className="dt-star-flight"
      style={{
        left: f.x,
        top: f.y,
        '--dx': `${f.dx}px`,
        '--dy': `${f.dy}px`,
        '--lift': `${f.lift}px`,
        '--delay': `${f.delay || 0}ms`,
        animationTimingFunction: `steps(${f.steps}, end)`,
      }}
      /* Animation events bubble, and the arc and the sprite have their own. Only the
         travel finishing means the star has arrived. */
      onAnimationEnd={(e) => { if (e.target === e.currentTarget) onLand(f.id); }}
      aria-hidden="true"
    >
      <div className="dt-star-arc">
        {/* 3x and 3x. Both whole multiples of the sprite, which is the rule for
            everything drawn here — see dt-star-pop for the other half of it. */}
        <div className="dt-star-sprite">
          <Pixel sprite={PIXEL_STAR} size={27} />
          <Pixel sprite={PIXEL_PLUS_ONE} size={21} className="dt-star-plus" />
        </div>
      </div>
    </div>
  ));
}
