import { useLayoutEffect, useRef } from 'react';
import type { ProjectedGameState, TableMove } from '@kabbo/shared';
import type { TableAudio } from './audio';

type Flights = Map<Animation, () => void>;
type Pose = { x: number; y: number; w: number; h: number; angle: number };
type Snapshot = ReturnType<typeof snapshot>;

function snapshot(s: ProjectedGameState) {
  return {
    match: s.matchId, room: s.roomCode, phase: s.phase, turn: s.currentTurnPlayerId,
    count: s.drawCount, caller: s.kabboCallerId,
    inspections: s.activeInspections.map(i => i.inspectionId),
    revision: s.stateRevision,
    discard: s.topDiscard && s.topDiscard.suit + s.topDiscard.rank,
    occupied: new Map(s.players.map(p => [p.id, new Set(
      p.slots.filter(sl => sl.occupied).map(sl => sl.slotIndex),
    )])),
  };
}

function seat(id: string | null) {
  return Array.from(document.querySelectorAll<HTMLElement>('.kabbo-seat'))
    .find(el => el.dataset.testid === 'seat-' + id);
}

function slot(id: string, index: number) {
  return seat(id)?.querySelector<HTMLElement>(`[data-slot="${index}"]`);
}

// Measure stable button centers, never the bounding box of a flying face.
function pose(el: HTMLElement): Pose {
  const r = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  // The illustrated backs sit inside larger touch targets along the rail.
  const left = parseFloat(style.paddingLeft), right = parseFloat(style.paddingRight);
  const top = parseFloat(style.paddingTop), bottom = parseFloat(style.paddingBottom);
  return {
    x: r.left + (r.width + left - right) / 2, y: r.top + (r.height + top - bottom) / 2,
    w: el.offsetWidth - left - right, h: el.offsetHeight - top - bottom,
    angle: parseFloat(style.getPropertyValue('--tilt') || style.rotate) || 0,
  };
}

function track(group: Flights, animation: Animation, cleanup?: () => void) {
  const done = () => {
    if (group.delete(animation)) cleanup?.();
  };
  group.set(animation, done);
  animation.onfinish = animation.oncancel = done;
  return animation;
}

function cancel(group: Flights) {
  for (const [animation, done] of group) {
    animation.cancel();
    // Remove overlays synchronously, including on a page hide or rapid second tap.
    done();
  }
}

// A sampled arc with a short skid on contact. All geometry is calculated once.
// The same path can be painted relative to the source (back) or destination (face).
function path(a: Pose, b: Pose, anchor: Pose, bend: number, bank: number,
  mode: 'back' | 'face' | 'deal' | 'slide' = 'slide') {
  const dx = b.x - a.x, dy = b.y - a.y;
  const distance = Math.hypot(dx, dy) || 1;
  const lift = Math.min(22, distance * .14);
  const curve = Math.min(distance * .28, Math.max(a.w, b.w) * .76) * bend;
  // Six samples suffice for a dealt back. A turnover uses just its visible half.
  const samples = mode === 'deal' ? [0, 2, 5, 8, 11, 12]
    : mode === 'back' ? [0, 1, 2, 3, 4, 5, 6]
    : mode === 'face' ? [6, 7, 8, 9, 10, 11, 12]
    : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return samples.map(i => {
    const time = i / 12;
    const t = i === 11 ? 1.008 : 1 - (1 - time) ** 1.8;
    const air = Math.sin(Math.PI * Math.min(t, 1));
    const x = a.x - anchor.x + dx * t - dy / distance * curve * air;
    const y = a.y - anchor.y + dy * t + (dx / distance * curve - lift) * air;
    const scale = 1 + air * .105;
    const w = (a.w + (b.w - a.w) * t) / anchor.w * scale;
    const h = (a.h + (b.h - a.h) * t) / anchor.h * scale;
    const angle = a.angle + (b.angle - a.angle) * t + bank * air;
    const flip = mode === 'back' ? 90 * (i / 6) ** 2 : mode === 'face' ? -90 * ((12 - i) / 6) ** 2 : 0;
    return {
      ...(mode === 'deal' ? { offset: time, opacity: i ? 1 : 0 } : {}),
      rotate: '0deg',
      transform: `translate3d(${x}px,${y}px, 0) perspective(520px) rotate(${angle}deg) rotateX(${-12 * air}deg) rotateY(${flip}deg) scale(${w},${h})`,
    };
  });
}

function readPrint(card: HTMLElement) {
  const { backgroundImage, backgroundSize, backgroundPosition } = getComputedStyle(card);
  return { backgroundImage, backgroundSize, backgroundPosition };
}

function back(at: Pose, kind: string, print?: ReturnType<typeof readPrint>) {
  const el = document.createElement('div');
  el.className = 'kabbo-flight-card salon-flight ' + kind + '-flight';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, {
    width: at.w + 'px', height: at.h + 'px',
    left: at.x - at.w / 2 + 'px', top: at.y - at.h / 2 + 'px',
  });
  if (print) Object.assign(el.style, print);
  document.body.append(el);
  return el;
}

function deal(deck: HTMLElement, group: Flights, audio: TableAudio) {
  const hands = Array.from(document.querySelectorAll('.kabbo-hand__base-grid'));
  // Complete each circuit before moving on to the next panel of the print.
  const cards = [0, 1, 2, 3].flatMap(i => hands.flatMap(hand => {
    const card = hand.children[i]?.querySelector<HTMLElement>('.kabbo-card--back:not(.peek-cover)');
    return card ? [{ card, dest: pose(card.parentElement!) }] : [];
  }));
  const a = pose(deck);
  const step = Math.min(78, 710 / Math.max(1, cards.length - 1));
  cards.forEach(({ card, dest }, i) => {
    const delay = i * step;
    const duration = 265 + Math.min(85, Math.hypot(a.x - dest.x, a.y - dest.y) * .21);
    // Mark each pass around the table once, regardless of seat count.
    if (i % hands.length === 0) audio.card('deal', (delay + duration) / 1000);
    if (!dest.w || !dest.h) return;
    const side = dest.x > a.x ? 1 : -1;
    const frames = path(a, dest, dest, side * .32, side * (7 + i % 3), 'deal');
    // The real painted back travels. A tap can replace it immediately.
    track(group, card.animate(frames,
      { duration, delay, fill: 'backwards', id: 'deal' }));
  });
}

function draw(a: Pose, b: Pose, face: HTMLElement | null, group: Flights) {
  const ghost = back(a, 'draw');
  if (!face) {
    // Stay face down in the opponent's hand until their next decision.
    const held = track(group, ghost.animate(path(a, b, a, .5, 11), { duration: 310, fill: 'forwards' }),
      () => ghost.remove());
    held.onfinish = null;
    return;
  }
  const launch = path(a, b, a, -.42, -10, 'back');
  const land = path(a, b, b, -.42, -10, 'face');
  track(group, ghost.animate(launch, { duration: 168, fill: 'forwards' }), () => ghost.remove());
  // The private value only ever exists on the authorized React node.
  track(group, face.animate(land, { duration: 168, delay: 168, fill: 'backwards', id: 'draw-face' }));
  const label = face.parentElement?.querySelector('.drawn-card__name');
  if (label) track(group, label.animate([{ opacity: 0 }, { opacity: 1 }],
    { duration: 95, delay: 185, fill: 'backwards' }));
}

function hide(card: HTMLElement, duration: number, group: Flights) {
  track(group, card.animate([{ opacity: 0 }, { opacity: 0 }], { duration }));
}

function fly(a: Pose, b: Pose, group: Flights, kind: string, duration: number,
  delay = 0, direction = 1, print?: ReturnType<typeof readPrint>) {
  const ghost = back(a, kind, print);
  track(group, ghost.animate(path(a, b, a, direction, 11 * direction),
    { duration, delay, fill: 'backwards' }), () => ghost.remove());
}

function swap(move: Extract<TableMove, { kind: 'kingSwap' }>, group: Flights) {
  const first = slot(move.actor, move.slot);
  const second = slot(move.other, move.otherSlot);
  const left = first?.querySelector<HTMLElement>('.kabbo-card--back:not(.peek-cover)');
  const right = second?.querySelector<HTMLElement>('.kabbo-card--back:not(.peek-cover)');
  if (!first || !second || !left || !right) return;
  const a = pose(first), b = pose(second);
  if (!a.w || !b.w) return;
  // Opposite travel vectors turn a shared bend into two separate lanes.
  const front = readPrint(left), rear = readPrint(right);
  fly(a, b, group, 'swap', 490, 0, 1, front);
  fly(b, a, group, 'swap', 490, 0, 1, rear);
  hide(left, 490, group);
  hide(right, 490, group);
}

function discard(from: Pose, group: Flights, exchange = false) {
  const pile = document.querySelector<HTMLElement>('.kabbo-pile--discard');
  if (!pile?.querySelector('.kabbo-card--face')) return;
  for (const animation of pile.getAnimations()) {
    if (!group.has(animation)) continue;
    animation.cancel();
    group.get(animation)?.();
  }
  const dest = pose(pile);
  if (!dest.w) return;
  // Move the new public card itself so its rank is readable from release.
  const name = exchange ? 'exchange-flight' : 'discard-flight';
  pile.classList.add(name);
  track(group, pile.animate(path(from, dest, dest, .34, from.x < dest.x ? 13 : -13),
    { duration: 325, id: name }), () => pile.classList.remove(name));
}

function pulse(group: Flights) {
  const tray = document.querySelector('.kabbo-tray');
  if (!tray) return;
  const rim = document.createElement('div');
  rim.className = 'kabbo-rim-pulse';
  rim.setAttribute('aria-hidden', 'true');
  tray.append(rim);
  track(group, rim.animate([
    { opacity: 0, transform: 'scale(.995)' },
    { opacity: .95, transform: 'scale(1.008)', offset: .3 },
    { opacity: 0, transform: 'scale(1.022)' },
  ], { duration: 320 }), () => rim.remove());
}

function opponentHold(actor: string | null): Pose | null {
  const hand = seat(actor)?.querySelector<HTMLElement>('.kabbo-hand__base-grid');
  const first = hand?.querySelector<HTMLElement>('.kabbo-slot');
  if (!hand || !first) return null;
  const area = hand.getBoundingClientRect();
  const card = pose(first);
  return { ...card, x: area.left + area.width * .54, y: area.top + area.height * .44, angle: 13 };
}

function changedSlot(before: Snapshot, after: Snapshot, penaltyOnly = false) {
  for (const [id, indices] of after.occupied) {
    const old = before.occupied.get(id);
    if (!old) continue;
    for (const i of indices) {
      if (!old.has(i) && (!penaltyOnly || i >= 4)) return slot(id, i);
    }
  }
  return null;
}

export function useTableEffects(
  state: ProjectedGameState | null, live: boolean, reduced: boolean, audio: TableAudio,
) {
  const last = useRef<Snapshot | null>(null);
  const held = useRef<Pose | null>(null);
  const flights = useRef<Flights>(new Map());
  const drawing = useRef<Flights>(new Map());
  const dealt = useRef<string | null>(null);
  const pendingDeal = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    const stop = () => {
      pendingDeal.current?.();
      held.current = null;
      cancel(flights.current);
      cancel(drawing.current);
    };
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    window.addEventListener('resize', stop);
    document.addEventListener('visibilitychange', stop);
    media.addEventListener('change', stop);
    return () => {
      window.removeEventListener('resize', stop);
      document.removeEventListener('visibilitychange', stop);
      media.removeEventListener('change', stop);
      stop();
    };
  }, [live, reduced, state?.roomCode, state?.matchId, state?.phase]);

  useLayoutEffect(() => {
    const prev = last.current;
    last.current = live && state && !document.hidden ? snapshot(state) : null;
    if (!state || !last.current) return;
    const now = last.current;
    const deck = document.querySelector<HTMLElement>('.kabbo-pile--draw');
    const still = reduced || window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !deck?.animate;
    const group = flights.current;
    const dealId = now.room + ':' + now.match;
    if (now.phase !== 'INITIAL_PEEK') dealt.current = null;
    if (deck && now.phase === 'INITIAL_PEEK' && dealt.current !== dealId) {
      dealt.current = dealId;
      const table = deck.closest('.kabbo-table');
      if (still || !table) {
        audio.card('deal');
        return;
      }
      // Let the browser lay out the new room before measuring. Neither the
      // table mount nor a slow first paint consumes the start of the deal.
      table.classList.add('before-deal');
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          if (deck.isConnected && !document.hidden) deal(deck, group, audio);
          pendingDeal.current?.();
        });
      });
      pendingDeal.current = () => {
        cancelAnimationFrame(frame);
        table.classList.remove('before-deal');
        pendingDeal.current = null;
      };
      return;
    }
    if (!prev || prev.match !== now.match || prev.room !== now.room ||
      now.phase === 'LOBBY' || now.revision === prev.revision) return;
    if (now.phase === 'ENDED') return;
    if (!still && now.caller && !prev.caller) pulse(group);
    if (now.inspections.some(id => !prev.inspections.includes(id))) audio.card('peek', .12);

    const move = state.moveCue;
    const discarded = move?.kind === 'discard' || now.discard && now.discard !== prev.discard;
    let origin = held.current;
    if (discarded || now.turn !== prev.turn || move?.kind === 'exchange') {
      // On a very quick play continue from the back's current position.
      const airborne = document.querySelector<HTMLElement>('.draw-flight');
      if (airborne && origin) {
        const r = airborne.getBoundingClientRect();
        origin = { ...origin, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      cancel(drawing.current);
      held.current = null;
    }
    if (!deck) return;
    if (move?.kind === 'kingSwap') {
      audio.card('swap', .44);
      if (!still) swap(move, group);
      return;
    }
    if (move?.kind === 'exchange') {
      audio.card('swap', .35);
      if (still) return;
      const target = slot(move.actor, move.slot);
      const card = target?.querySelector<HTMLElement>('.kabbo-card--back');
      if (!target || !card) return;
      const at = pose(target);
      const from = origin ?? (move.actor === state.viewerId ? null : opponentHold(move.actor)) ?? pose(deck);
      const print = readPrint(card);
      discard(at, group, true);
      fly(from, at, group, 'exchange', 345, 105, -1, print);
      hide(card, 450, group);
      return;
    }
    if (move?.kind === 'burst' || move?.kind === 'transfer') {
      const source = changedSlot(now, prev);
      const target = move.kind === 'transfer' ? changedSlot(prev, now) : null;
      audio.card(target ? 'swap' : 'discard', .26);
      if (still || !source) return;
      if (target) {
        const card = target.querySelector<HTMLElement>('.kabbo-card--back');
        fly(pose(source), pose(target), group, 'transfer', 310, 0, 1, card ? readPrint(card) : undefined);
        if (card) hide(card, 310, group);
      } else if (move.kind === 'burst') {
        discard(pose(source), group);
      }
      return;
    }
    const penalty = changedSlot(prev, now, true);
    if (penalty) {
      audio.card('deal', .29);
      if (still) return;
      const card = penalty.querySelector<HTMLElement>('.kabbo-card--back');
      const to = pose(penalty);
      const strip = penalty.parentElement!.getBoundingClientRect();
      to.x = Math.min(strip.right - to.w / 2, Math.max(strip.left + to.w / 2, to.x));
      fly(pose(deck), to, group, 'penalty', 325);
      if (card) hide(card, 325, group);
      return;
    }
    if (discarded) {
      audio.card('discard', .295);
      if (!still) discard(origin ?? pose(deck), group);
      return;
    }
    if (now.count >= prev.count && !(prev.count === 0 && now.count > 0)) return;
    audio.card('draw', .25);
    if (still) return;
    const face = document.querySelector<HTMLElement>('.drawn-card__face');
    const dest = face ? pose(face) : prev.turn !== state.viewerId ? opponentHold(prev.turn) : null;
    if (!dest?.w || !dest.h) return;
    cancel(drawing.current);
    held.current = dest;
    draw(pose(deck), dest, face, drawing.current);
  }, [state, live, reduced, audio]);
}
