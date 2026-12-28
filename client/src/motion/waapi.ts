import { useLayoutEffect, useRef } from 'react';
import type { ProjectedGameState, TableMove } from '@kabbo/shared';
import type { TableAudio } from './audio';

type Snapshot = ReturnType<typeof snapshot>;
function snapshot(s: ProjectedGameState) {
  const penaltyCounts: Record<string, number> = {};
  for (const p of s.players) {
    penaltyCounts[p.id] = p.slots.filter((sl) => sl.slotIndex >= 4 && sl.occupied).length;
  }
  return {
    match: s.matchId,
    room: s.roomCode,
    phase: s.phase,
    turn: s.currentTurnPlayerId,
    count: s.drawCount,
    caller: s.kabboCallerId,
    power: s.myPendingPower?.stage,
    powerType: s.myPendingPower?.powerType,
    discard: s.topDiscard && s.topDiscard.suit + s.topDiscard.rank,
    inspections: s.activeInspections.map((i) => i.inspectionId),
    revision: s.stateRevision,
    burst: s.opportunity?.status,
    penaltyCounts,
    transferReceiver: s.pendingTransfer?.receiverId ?? null,
    transferGiver: s.pendingTransfer?.giverId ?? null,
  };
}

const EASE_SNAP = 'cubic-bezier(0.18, 0.9, 0.24, 1)';
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

function isMotionReduced(reducedProp: boolean): boolean {
  if (reducedProp) return true;
  if (typeof document !== 'undefined' && document.documentElement.dataset.reducedMotion === 'true') {
    return true;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

function findSeatEl(playerId: string | null | undefined): Element | null {
  if (!playerId) return null;
  return (
    Array.from(document.querySelectorAll('.kabbo-seat')).find(
      (el) => el.getAttribute('data-testid') === 'seat-' + playerId,
    ) ?? null
  );
}

function spawnGhost(size: DOMRect, fromRect: DOMRect): HTMLDivElement {
  const ghost = document.createElement('div');
  ghost.className = 'kabbo-flight-card kabbo-card--back';
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    width: size.width + 'px',
    height: size.height + 'px',
    left: fromRect.left + (fromRect.width - size.width) / 2 + 'px',
    top: fromRect.top + (fromRect.height - size.height) / 2 + 'px',
  });
  document.body.append(ghost);
  return ghost;
}

function trackAnimation(animations: Set<Animation>, anim: Animation, cleanup?: () => void) {
  animations.add(anim);
  const done = () => {
    cleanup?.();
    animations.delete(anim);
  };
  anim.onfinish = done;
  anim.oncancel = done;
}

// Move only the painted back. Buttons and private values stay at their real slots.
function deal(deck: Element, animations: Set<Animation>, audio: TableAudio, still: boolean) {
  const hands = Array.from(document.querySelectorAll('.kabbo-hand__base-grid'));
  const cards = [0, 1, 2, 3]
    .flatMap((i) => hands.map((hand) => hand.children[i]?.querySelector('.kabbo-card--back')))
    .filter((card): card is Element => !!card);
  const origin = deck.getBoundingClientRect();
  const rects = cards.map((card) => card.getBoundingClientRect());
  const step = Math.min(60, 720 / Math.max(1, cards.length));
  cards.forEach((card, i) => {
    const dest = rects[i]!;
    audio.card((i * step) / 1000);
    if (still || !card.animate || !dest.width) return;
    const x = origin.left - dest.left + (origin.width - dest.width) / 2;
    const y = origin.top - dest.top + (origin.height - dest.height) / 2;
    const flight = card.animate(
      [
        {
          transform: `translate(${x}px,${y}px) rotate(-12deg) scale(${origin.width / dest.width})`,
          opacity: 0,
        },
        { opacity: 1, offset: 0.09 },
        {
          transform: `translate(${x * 0.35}px,${y * 0.4 - 14}px) rotate(${x > 0 ? 9 : -9}deg) scale(1.08)`,
          offset: 0.5,
        },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 290, delay: step * i, fill: 'backwards', easing: EASE_SNAP },
    );
    trackAnimation(animations, flight);
  });
}

function triggerShockwave(discardEl: Element, animations: Set<Animation>) {
  if (!discardEl.animate) return;
  const r = discardEl.getBoundingClientRect();
  const size = Math.max(r.width, r.height) * 1.15;
  const ring = document.createElement('div');
  ring.className = 'kabbo-shockwave';
  ring.setAttribute('aria-hidden', 'true');
  Object.assign(ring.style, {
    width: size + 'px',
    height: size + 'px',
    left: r.left + r.width / 2 - size / 2 + 'px',
    top: r.top + r.height / 2 - size / 2 + 'px',
  });
  document.body.append(ring);
  const ringAnim = ring.animate(
    [
      { transform: 'scale(0.75)', opacity: 0.85 },
      { transform: 'scale(2.05)', opacity: 0 },
    ],
    { duration: 310, easing: EASE_OUT },
  );
  trackAnimation(animations, ringAnim, () => ring.remove());

  const slam = discardEl.animate(
    [
      { transform: 'scale(1.16) translateY(-4px)' },
      { transform: 'scale(0.95)', offset: 0.55 },
      { transform: 'none' },
    ],
    { duration: 240, easing: EASE_SNAP },
  );
  trackAnimation(animations, slam);
}

function triggerKabboRimPulse(animations: Set<Animation>) {
  const tray = document.querySelector('.kabbo-tray');
  if (!tray || !tray.animate) return;
  const pulse = document.createElement('div');
  pulse.className = 'kabbo-rim-pulse';
  pulse.setAttribute('aria-hidden', 'true');
  tray.append(pulse);
  const anim = pulse.animate(
    [
      { opacity: 0, transform: 'scale(0.995)' },
      { opacity: 0.95, transform: 'scale(1.008)', offset: 0.3 },
      { opacity: 0.5, transform: 'scale(1.014)', offset: 0.65 },
      { opacity: 0, transform: 'scale(1.022)' },
    ],
    { duration: 480, easing: EASE_OUT },
  );
  trackAnimation(animations, anim, () => pulse.remove());
}

function triggerPenaltyFlight(
  deck: Element,
  seatEl: Element,
  animations: Set<Animation>,
) {
  if (!deck.animate) return;
  const target =
    seatEl.querySelector('.kabbo-hand__penalty-strip') ??
    seatEl.querySelector('.kabbo-hand__base-grid') ??
    seatEl;
  const a = deck.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const ghost = spawnGhost(a, a);
  const dx = b.left - a.left + (b.width - a.width) / 2;
  const dy = b.top - a.top + (b.height - a.height) / 2;
  const flight = ghost.animate(
    [
      { transform: 'scale(0.96) rotate(-6deg)', opacity: 0.95 },
      { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 22}px) rotate(12deg)`, offset: 0.52 },
      { transform: `translate(${dx}px,${dy}px) scale(0.76) rotate(4deg)`, opacity: 0 },
    ],
    { duration: 260, easing: EASE_SNAP },
  );
  trackAnimation(animations, flight, () => ghost.remove());

  const shake = seatEl.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-4px)', offset: 0.2 },
      { transform: 'translateX(4px)', offset: 0.45 },
      { transform: 'translateX(-2.5px)', offset: 0.7 },
      { transform: 'translateX(2.5px)', offset: 0.88 },
      { transform: 'translateX(0)' },
    ],
    { duration: 200, delay: 140, easing: EASE_OUT },
  );
  trackAnimation(animations, shake);
}

function slotBack(id: string, slot: number) {
  return findSeatEl(id)?.querySelector<HTMLElement>(`[data-slot="${slot}"] .kabbo-card--back`);
}

// Move only a generated card back, never a copy of a private face.
function flyBack(from: DOMRect, to: DOMRect, animations: Set<Animation>,
  kind: 'swap' | 'exchange', duration: number, delay = 0, tilt = 1) {
  const dx = to.left - from.left + (to.width - from.width) / 2;
  const dy = to.top - from.top + (to.height - from.height) / 2;
  const distance = Math.hypot(dx, dy);
  if (!distance || !from.width || !to.width) return;
  const bend = Math.min(distance / 3, Math.max(from.width, to.width) * 0.85);
  const ghost = spawnGhost(from, from);
  ghost.classList.add(kind + '-flight');
  const star = document.createElement('span');
  star.className = 'kabbo-card__back-star';
  ghost.append(star);
  const frames = Array.from({ length: 13 }, (_, index) => {
    const t = index / 12;
    const arc = Math.sin(Math.PI * t);
    const x = dx * t - dy / distance * bend * arc;
    const y = dy * t + dx / distance * bend * arc;
    const scale = 1 + (to.width / from.width - 1) * t;
    return { transform: `translate(${x}px, ${y}px) rotate(${tilt * arc * 10}deg) scale(${scale})` };
  });
  const flight = ghost.animate(frames, { duration, delay, easing: 'ease-in-out', fill: 'backwards' });
  trackAnimation(animations, flight, () => ghost.remove());
}

function hideBack(card: HTMLElement, duration: number, animations: Set<Animation>) {
  // Keep the real button interactive and its numbered marker visible.
  trackAnimation(animations, card.animate([{ opacity: 0 }, { opacity: 0 }], { duration }));
}

function triggerKingSwapArcs(
  move: Extract<TableMove, { kind: 'kingSwap' }>,
  animations: Set<Animation>,
) {
  const first = slotBack(move.actor, move.slot);
  const second = slotBack(move.other, move.otherSlot);
  if (!first?.animate || !second?.animate) return;
  const a = first.getBoundingClientRect();
  const b = second.getBoundingClientRect();
  if (!a.width || !b.width) return;
  const duration = 2 * 280;
  flyBack(a, b, animations, 'swap', duration);
  flyBack(b, a, animations, 'swap', duration, 0, -1);
  hideBack(first, duration, animations);
  hideBack(second, duration, animations);
}

function triggerExchange(
  move: Extract<TableMove, { kind: 'exchange' }>,
  drawn: DOMRect | null,
  animations: Set<Animation>,
) {
  const card = slotBack(move.actor, move.slot);
  const discard = document.querySelector('.kabbo-pile--discard .kabbo-card--face');
  if (!card?.animate || !discard) return;
  const slot = card.getBoundingClientRect();
  const pile = discard.getBoundingClientRect();
  const origin = drawn ?? document.querySelector('.kabbo-pile--draw')?.getBoundingClientRect();
  if (!slot.width || !pile.width || !origin?.width) return;
  // Let the old card clear the slot before the incoming card lands.
  flyBack(slot, pile, animations, 'exchange', 280);
  flyBack(origin, slot, animations, 'exchange', 280, 150, -1);
  hideBack(card, 430, animations);
}

export function useTableEffects(
  state: ProjectedGameState | null,
  live: boolean,
  reduced: boolean,
  audio: TableAudio,
) {
  const last = useRef<Snapshot | null>(null);
  const drawnPosition = useRef<DOMRect | null>(null);
  const flights = useRef(new Set<Animation>());

  useLayoutEffect(() => {
    const cancel = () => {
      drawnPosition.current = null;
      flights.current.forEach((animation) => animation.cancel());
      flights.current.clear();
    };
    window.addEventListener('resize', cancel);
    return () => {
      window.removeEventListener('resize', cancel);
      cancel();
    };
  }, [live, reduced, state?.matchId, state?.phase]);

  useLayoutEffect(() => {
    const prev = last.current;
    last.current = state ? snapshot(state) : null;
    if (!live || !state || document.hidden) return;
    const now = last.current!;
    const deck = document.querySelector('.kabbo-pile--draw');
    const still = isMotionReduced(reduced);

    if (deck && now.phase === 'INITIAL_PEEK' && prev?.phase !== 'INITIAL_PEEK') {
      deal(deck, flights.current, audio, still);
      return;
    }
    if (!prev || prev.match !== now.match || prev.room !== now.room || now.phase === 'LOBBY') return;

    if (now.phase === 'ENDED') {
      if (prev.phase !== 'ENDED') audio.chime([392, 494, 587, 784, 988]);
      return;
    }

    // Call Kabbo chime + brass rim pulse
    if (now.caller && !prev.caller) {
      audio.chime([330, 494, 659, 988]);
      if (!still) triggerKabboRimPulse(flights.current);
    } else if (
      now.turn === state.viewerId &&
      (prev.turn !== now.turn || (prev.phase === 'INITIAL_PEEK' && now.phase === 'PLAYING'))
    ) {
      audio.chime([523, 784]);
    } else if (now.burst === 'CLAIMED_OPEN' && prev.burst !== now.burst) {
      audio.chime([784, 1047]);
    } else if (
      now.power !== prev.power ||
      now.inspections.some((id) => !prev.inspections.includes(id))
    ) {
      audio.chip();
    }

    // Burst slam + discard shockwave ring
    if (now.burst === 'CLAIMED_OPEN' && prev.burst !== now.burst && !still) {
      const discardEl = document.querySelector('.kabbo-pile--discard');
      if (discardEl) triggerShockwave(discardEl, flights.current);
    }

    // Penalty card flight + subtle seat micro-shake
    if (!still && deck) {
      for (const p of state.players) {
        const before = prev.penaltyCounts[p.id] ?? 0;
        const after = now.penaltyCounts[p.id] ?? 0;
        if (after > before) {
          const seatEl = findSeatEl(p.id);
          if (seatEl) {
            audio.card();
            triggerPenaltyFlight(deck, seatEl, flights.current);
          }
        }
      }
    }

    const drawn = drawnPosition.current;
    drawnPosition.current = document.querySelector('.drawn-card__face')?.getBoundingClientRect() ?? null;
    if (state.moveCue && 'slot' in state.moveCue) {
      if (prev.revision !== now.revision) {
        audio.card();
        if (!still) {
          if (state.moveCue.kind === 'kingSwap') triggerKingSwapArcs(state.moveCue, flights.current);
          else triggerExchange(state.moveCue, state.moveCue.actor === state.viewerId ? drawn : null, flights.current);
        }
      }
      return; // Avoid a third, competing discard flight.
    }

    const discarded = Boolean(now.discard && prev.discard !== now.discard);
    const drawing = now.count < prev.count && !discarded;
    if (!drawing && !discarded) return;
    audio.card();
    if (still || !deck) return;

    const seat = findSeatEl(prev.turn);
    const hand = seat?.querySelector('.kabbo-hand__base-grid');
    const from = drawing ? deck : hand;
    const to = drawing
      ? (document.querySelector('.drawn-card__face') ?? hand)
      : document.querySelector('.kabbo-pile--discard');
    if (!from || !to || !deck.animate) return;

    const landing = to.querySelector('.kabbo-card--face');
    if (landing) {
      const reveal = landing.animate(
        [
          { opacity: 0, transform: 'perspective(420px) rotateY(-88deg)' },
          { opacity: 1, transform: 'none' },
        ],
        { delay: 135, duration: 150, easing: EASE_OUT, fill: 'backwards' },
      );
      trackAnimation(flights.current, reveal);
    }

    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    const size = deck.getBoundingClientRect();
    const ghost = spawnGhost(size, a);
    const dx = b.left - a.left + (b.width - a.width) / 2;
    const dy = b.top - a.top + (b.height - a.height) / 2;
    const flight = ghost.animate(
      [
        { transform: 'rotate(-5deg)' },
        { transform: `translate(${dx * 0.56}px,${dy * 0.56 - 16}px) rotate(9deg)`, offset: 0.55 },
        { transform: `translate(${dx}px,${dy}px) rotateY(78deg)`, opacity: 0 },
      ],
      { duration: 225, easing: EASE_SNAP },
    );
    trackAnimation(flights.current, flight, () => ghost.remove());
  }, [state, live, reduced, audio]);
}
