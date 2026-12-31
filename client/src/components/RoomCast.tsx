import React, { memo, useEffect, useRef, useState } from 'react';
import type { TableMove } from '@kabbo/shared';
import { portraitIndex } from './PlayerAvatar';

// The original wide six-player painting already has a continuous rail.
export function salonImage(count: number, wide: boolean) {
  return wide && count === 6 ? '/salon-wide.webp' : '/salon' + (wide ? '-wide-' : '-') + count + '.webp';
}

export function roomArt(count: number) {
  return {
    '--portrait-room': 'url("' + salonImage(count, false) + '")',
    '--wide-room': 'url("' + salonImage(count, true) + '")',
  } as React.CSSProperties;
}

// Eye centres in the painted rooms, in opponent order (far rail, then wings).
// Portrait coordinates use a 680 × 1360 canvas, landscape uses 1500 × 938.
type Eyes = [number, number, number, number];
const portrait: Eyes[][] = [
  [[324,180,356,171]],
  [[199,194,228,199],[487,183,516,173]],
  [[149,203,178,208],[323,185,350,176],[534,188,562,179]],
  [[231,205,257,209],[406,191,430,182],[83,256,108,263],[576,259,601,245]],
  [[177,199,199,204],[316,188,340,179],[472,187,494,178],[73,241,96,247],[592,256,615,240]],
];
const man: Eyes = [407,154,434,159], elder: Eyes = [718,144,746,135];
const woman: Eyes = [1060,143,1086,134], red: Eyes = [166,262,195,269], hat: Eyes = [1293,240,1318,227];
const landscape = [[elder],[man,woman],[man,elder,woman],[[498,154,525,159] as Eyes,woman,red,hat],[man,elder,woman,red,hat]];

// Reuse only the relevant piece of the already decoded background. No scene
// resize work on the main thread and no new image requests for individual seats.
function crop(wide: boolean, x: number, y: number, width: number, height: number): React.CSSProperties {
  const w = wide ? 1500 : 680, h = wide ? 938 : 1360;
  const left = x - width / 2, top = y - height / 2;
  return {
    left: left / w * 100 + '%', top: top / h * 100 + '%',
    width: width / w * 100 + '%', height: height / h * 100 + '%',
    backgroundSize: w / width * 100 + '% ' + h / height * 100 + '%',
    backgroundPosition: left / (w - width) * 100 + '% ' + top / (h - height) * 100 + '%',
  };
}

const Face = memo(function Face({ eyes, cast, wide }: { eyes: Eyes; cast: number; wide: boolean }) {
  const [x,y,u,v] = eyes;
  const cx = (x+u)/2, cy = (y+v)/2, d = Math.hypot(u-x,v-y);
  const size = d * 4.6;
  const shoulder = [ -1.3, -1.7, 0, 1.5, 1.6 ][cast]!;
  return (
    <div className="cast-member">
      <div className="cast-breath" style={{
        ...crop(wide, cx + shoulder*d, cy + 2.18*d, (cast === 2 ? 6 : 4)*d, 2.15*d),
        animationDuration: [4.7,3.9,5.4,4.4,5.1][cast] + 's', animationDelay: -cast * 1.37 + 's',
      }} />
      <div className="cast-head" style={crop(wide,cx,cy,size,size)} />
    </div>
  );
});

// Glass coordinates as percentages of the painting. Each run ends above the
// sill or the nearest silhouette. The mullions move between compositions.
const panes = {
  portrait: {
    x: [21, 27, 32, 40, 45, 52, 61, 67, 79, 84],
    ends: [
      [15, 12, 15, 11, 8, 8, 14, 12, 16, 14],
      [11, 8, 9, 12, 16, 13, 15, 13, 9, 11],
      [9, 10, 13, 11, 9, 9, 15, 12, 13, 10],
      [15, 11, 9, 10, 15, 13, 10, 10, 15, 11],
      [11, 9, 11, 13, 10, 9, 13, 12, 11, 14],
    ],
  },
  wide: {
    x: [19, 22, 26, 32, 38, 44, 51, 57, 64, 80],
    ends: [
      [18, 13, 20, 16, 19, 12, 10, 16, 20, 15],
      [17, 13, 9, 15, 20, 14, 18, 13, 20, 16],
      [16, 12, 9, 18, 19, 11, 10, 16, 20, 16],
      [18, 14, 16, 9, 14, 17, 19, 13, 20, 15],
      [16, 12, 9, 18, 19, 11, 10, 16, 20, 16],
    ],
  },
};

const WindowGlass = memo(function WindowGlass({ wide, seats }: { wide: boolean; seats: number }) {
  const { x, ends } = wide ? panes.wide : panes.portrait;
  const tower = wide ? 65.6 : seats < 4 ? 78.6 : seats === 4 ? 76.6 : 75;
  return (
    <>
      <div className="tower-reflection" style={{ left: tower + '%' }} />
      <div className="harbor-reflection" />
      {x.map((left, i) => (
        <div key={i} className="rain-run" style={{
          left: left + '%',
          height: ends[seats - 2]![i]! / 4 + '%',
          animationDuration: (43 + i * 17 % 47) / 10 + 's',
          animationDelay: -(i * 2.73 + .7) + 's',
        }} />
      ))}
    </>
  );
});

interface Props {
  seats?: number;
  reduced: boolean;
  active?: number;
  actor?: number;
  other?: number;
  move?: TableMove | null;
}

export const RoomCast = memo(function RoomCast({ seats = 6, reduced, ...cues }: Props) {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    if (reduced || !Element.prototype.animate) return;
    const aspect = matchMedia('(min-aspect-ratio: 1/1)');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let generation = 0;
    const sync = () => {
      const current = ++generation;
      setWide(null);
      if (!Image.prototype.decode || document.hidden || still.matches || seats < 2 || seats > 6) return;
      const landscape = aspect.matches;
      const painting = new Image();
      painting.src = salonImage(seats, landscape);
      // A second rotation or tab switch can overtake an outstanding decode.
      void painting.decode().then(() => {
        if (generation === current) setWide(landscape);
      }).catch(() => {}); // Keep the static room on load failure.
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    aspect.addEventListener('change', sync);
    still.addEventListener('change', sync);
    return () => {
      generation++;
      document.removeEventListener('visibilitychange', sync);
      aspect.removeEventListener('change', sync);
      still.removeEventListener('change', sync);
    };
  }, [reduced, seats]);
  if (reduced || wide == null || seats < 2 || seats > 6) return null;
  return <Ensemble key={String(wide) + seats} wide={wide} seats={seats} {...cues} />;
});

function Ensemble({ wide, seats, active = -1, actor = -1, other = -1, move }: Omit<Props,'reduced'> & {wide: boolean; seats: number}) {
  const root = useRef<HTMLDivElement>(null);
  const previous = useRef({active, move});
  const faces = (wide ? landscape : portrait)[seats - 2]!;

  useEffect(() => {
    const last = previous.current;
    previous.current = {active, move};
    const heads = root.current!.querySelectorAll<HTMLElement>('.cast-head');
    function react(index: number, dip: number, duration: number, delay = 0, glance = 0) {
      const head = heads[index];
      if (!head || head.getAnimations().length) return;
      head.style.backgroundImage = 'var(--room)';
      const reaction = head.animate([
        {transform:'translate(0,0)', offset:0, easing:'ease-in-out'},
        {transform:`translate(${glance}%,${dip}%)`, offset:.32, easing:'ease-out'},
        {transform:`translate(${glance}%,${dip*.85}%)`, offset:.51, easing:'ease-in-out'},
        {transform:'translate(0,0)', offset:1},
      ], {id:'cast-reaction', duration, delay});
      reaction.onfinish = reaction.oncancel = () => { head.style.backgroundImage = ''; };
    }
    // Never inspect cards, scores or hidden targets to drive expressions.
    if (move && move !== last.move) {
      if (move.kind === 'call') {
        const source = faces[actor]?.[0] ?? (wide ? 750 : 340);
        faces.forEach(([x], i) => {
          if (i === actor) return react(i, 1.9, 930);
          const cast = portraitIndex(seats-1, i);
          const delay = [270, 180, 470, 325, 220][cast]!;
          react(i, cast === 2 ? -.85 : -1.5, 710 + delay, delay, Math.sign(source-x)*.85);
        });
      } else if (move.kind === 'miss') react(actor, 2.35, 1200);
      else if (move.kind === 'burst') {
        faces.forEach((_, i) => {
          if (i === actor) react(i, -1.85, 610);
          else react(i, .85, 720, 90 + i * 50, i % 2 ? -.42 : .42);
        });
      } else if (move.kind === 'kingSwap') {
        react(actor, 1.4, 780);
        react(other, -1.65, 920, 220);
      } else if (move.kind === 'exchange' || move.kind === 'discard') react(actor, 1.1, 730, 80);
    }
    if (active !== last.active) react(active, 1.35, 940, 140);
  }, [active, move, actor, other, faces, seats, wide]);

  return (
    <div className="room-cast" aria-hidden="true" ref={root}>
      <WindowGlass wide={wide} seats={seats} />
      {faces.map(([x, y, right, bottom], i) => (
        <div key={'light-' + i} className="seat-light" style={{
          left: ((x + right) / 2) / (wide ? 1500 : 680) * 100 + '%',
          top: ((y + bottom) / 2) / (wide ? 938 : 1360) * 100 + '%',
          opacity: active === i ? 1 : 0,
        }} />
      ))}
      {faces.map((eyes, i) => <Face key={i} wide={wide} eyes={eyes} cast={portraitIndex(seats-1,i)} />)}
      <div className="lamp-spill" />
      <div className="lamp-spill lamp-spill--right" />
    </div>
  );
}
