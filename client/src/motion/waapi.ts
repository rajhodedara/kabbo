import { useLayoutEffect, useRef } from 'react';
import type { ProjectedGameState } from '@kabbo/shared';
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
    discardId: s.opportunity?.discardId,
    discard: s.topDiscard && s.topDiscard.suit + s.topDiscard.rank,
    inspections: s.activeInspections.map((i) => i.inspectionId),
    burst: s.opportunity?.status,
    penaltyCounts,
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
  if (document.querySelector('.harbor')) ghost.classList.add('harbor-flight');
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
  const rects = cards.map((card) => card.parentElement!.getBoundingClientRect());
  const step = Math.min(60, 590 / Math.max(1, cards.length - 1));
  cards.forEach((card, i) => {
    const dest = rects[i]!;
    if (i % Math.ceil(90 / step) === 0) audio.card((i * step) / 1000);
    if (still || !card.animate || !dest.width) return;
    const x = origin.left - dest.left + (origin.width - dest.width) / 2;
    const y = origin.top - dest.top + (origin.height - dest.height) / 2;
    const flight = card.animate(
      [
        {
          transform: `translate(${x}px,${y}px) rotate(-4deg) scale(${origin.width / dest.width})`,
          opacity: 0,
        },
        { opacity: 1, offset: 0.09 },
        {
          transform: `translate(${x * 0.42}px,${y * 0.42 - 12}px) rotate(${x > 0 ? 5 : -5}deg) scale(1.08)`,
          offset: 0.5,
        },
        { transform: 'translateY(-1px) scale(1.025)', offset: .84 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 255, delay: step * i, fill: 'backwards', easing: 'cubic-bezier(.22,.54,.28,1)' },
    );
    trackAnimation(animations, flight);
  });
}

function settle(card: Element, animations: Set<Animation>, burst = false) {
  if (!card.animate) return;
  trackAnimation(animations, card.animate([
    { transform: burst ? 'scale(1.06)' : 'translate(3px,-6px) rotate(5deg) scale(1.04)' },
    { transform: 'translateY(1px) scale(.985)', offset: .68 },
    { transform: 'none' },
  ], { duration: burst ? 145 : 190, easing: EASE_OUT }));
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
    { duration: 320, easing: EASE_OUT },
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
    seatEl.querySelector('.kabbo-slot--penalty:last-child') ??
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
    { duration: 220, easing: EASE_SNAP },
  );
  trackAnimation(animations, flight, () => ghost.remove());

}

function triggerKingSwapArcs(
  fromEl: Element,
  toEl: Element,
  animations: Set<Animation>,
) {
  if (!fromEl.animate) return;
  const size = fromEl.getBoundingClientRect();
  const a = fromEl.getBoundingClientRect();
  const b = toEl.getBoundingClientRect();
  const dx = b.left - a.left + (b.width - a.width) / 2;
  const dy = b.top - a.top + (b.height - a.height) / 2;

  const ghostA = spawnGhost(size, a);
  const animA = ghostA.animate(
    [
      { transform: 'scale(0.88) rotate(-8deg)', opacity: 0.95 },
      { transform: `translate(${dx * 0.5 - 24}px,${dy * 0.5 - 26}px) rotate(10deg) scale(0.96)`, offset: 0.5 },
      { transform: `translate(${dx}px,${dy}px) scale(0.82) rotate(6deg)`, opacity: 0 },
    ],
    { duration: 260, easing: EASE_OUT },
  );
  trackAnimation(animations, animA, () => ghostA.remove());

  const ghostB = spawnGhost(size, b);
  const animB = ghostB.animate(
    [
      { transform: 'scale(0.88) rotate(8deg)', opacity: 0.95 },
      { transform: `translate(${-dx * 0.5 + 24}px,${-dy * 0.5 + 20}px) rotate(-10deg) scale(0.96)`, offset: 0.5 },
      { transform: `translate(${-dx}px,${-dy}px) scale(0.82) rotate(-6deg)`, opacity: 0 },
    ],
    { duration: 260, easing: EASE_OUT },
  );
  trackAnimation(animations, animB, () => ghostB.remove());
}

export function useTableEffects(
  state: ProjectedGameState | null,
  live: boolean,
  reduced: boolean,
  audio: TableAudio,
) {
  const last = useRef<Snapshot | null>(null);
  const flights = useRef(new Set<Animation>());
  const dealt = useRef<string | null>(null);

  useLayoutEffect(() => {
    const cancel = () => {
      flights.current.forEach((animation) => animation.cancel());
      flights.current.clear();
    };
    window.addEventListener('resize', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      window.removeEventListener('resize', cancel);
      document.removeEventListener('visibilitychange', cancel);
      cancel();
    };
  }, [live, reduced, state?.matchId, state?.phase]);

  useLayoutEffect(() => {
    const prev = last.current;
    last.current = live && state && !document.hidden ? snapshot(state) : null;
    if (!live || !state || document.hidden) return;
    const now = last.current!;
    const deck = document.querySelector('.kabbo-pile--draw');
    const still = isMotionReduced(reduced);

    const dealId = now.room + ':' + now.match;
    if (now.phase !== 'INITIAL_PEEK') dealt.current = null;
    if (deck && now.phase === 'INITIAL_PEEK' && dealt.current !== dealId) {
      dealt.current = dealId;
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

    // Keep the public discard readable throughout the burst window.
    if (now.burst === 'CLAIMED_OPEN' && prev.burst !== now.burst && !still) {
      const discardEl = document.querySelector('.kabbo-pile--discard .kabbo-card');
      if (discardEl) settle(discardEl, flights.current, true);
    }

    let penalty = false;
    if (deck) {
      for (const p of state.players) {
        const before = prev.penaltyCounts[p.id] ?? 0;
        const after = now.penaltyCounts[p.id] ?? 0;
        if (after > before) {
          penalty = true;
          const seatEl = findSeatEl(p.id);
          if (seatEl) {
            audio.card();
            if (!still) triggerPenaltyFlight(deck, seatEl, flights.current);
          }
        }
      }
    }

    const discarded = Boolean(now.discard &&
      (prev.discard !== now.discard || (now.discardId && now.discardId !== prev.discardId)));
    if (discarded) {
      audio.card();
      const face = document.querySelector('.kabbo-pile--discard .kabbo-card--face');
      if (face && !still) settle(face, flights.current);
      return;
    }
    if (penalty || now.count >= prev.count || !deck) return;
    audio.card();
    if (still || !deck.animate) return;
    const face = document.querySelector('.drawn-card__face .kabbo-card--face');
    const target = face ?? findSeatEl(prev.turn)?.querySelector('.kabbo-hand__base-grid');
    if (!target) return;
    const a = deck.getBoundingClientRect();
    const b = target.getBoundingClientRect();
    const dx = b.left - a.left + (b.width - a.width) / 2;
    const dy = b.top - a.top + (b.height - a.height) / 2;
    const ghost = spawnGhost(a, a);
    const flight = ghost.animate([
      { transform: 'translate(0,0) rotate(0)' },
      { transform: `translate(${dx * .63}px,${dy * .63 - 12}px) rotate(6deg) scale(1.07)`, offset: .5 },
      { transform: `translate(${dx}px,${dy}px) rotateY(${face ? 88 : 0}deg) scale(${face ? b.width / a.width : .58})`, opacity: 0 },
    ], { duration: face ? 155 : 205, easing: 'cubic-bezier(.22,.54,.32,1)' });
    trackAnimation(flights.current, flight, () => ghost.remove());
    if (face) {
      trackAnimation(flights.current, face.animate([
        { transform: 'perspective(380px) rotateY(-84deg)', opacity: 0 },
        { transform: 'perspective(380px) rotateY(4deg)', opacity: 1, offset: .8 },
        { transform: 'none' },
      ], { delay: 105, duration: 125, easing: EASE_OUT, fill: 'backwards' }));
    }
  }, [state, live, reduced, audio]);

  // Only an accepted swap warrants a flight. A skip also clears the power.
  return (ownSlot: number) => {
    const power = state?.myPendingPower;
    if (!state || !power?.targetPlayerId || power.targetSlotIndex == null ||
        !live || document.hidden || isMotionReduced(reduced) ||
        last.current?.match !== state.matchId || last.current.room !== state.roomCode) return;
    const source = document.querySelector(`[data-testid="${CSS.escape(state.viewerId)}-${ownSlot}"]`);
    const target = document.querySelector(`[data-testid="${CSS.escape(power.targetPlayerId)}-${power.targetSlotIndex}"]`);
    if (source && target) {
      audio.card();
      triggerKingSwapArcs(source, target, flights.current);
    }
  };
}
