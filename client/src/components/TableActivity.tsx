import { useEffect, useState } from 'react';
import { Zap } from 'lucide-react';
import type { TableMove, ProjectedGameState } from '@kabbo/shared';

export function moveLabel(move: TableMove, state: ProjectedGameState): string {
  const name = (id: string) => state.players.find(p => p.id === id)?.nickname ?? 'Player';
  const actor = name(move.actor);
  switch (move.kind) {
    case 'kingSwap': {
      const other = move.other === state.viewerId ? 'your' : name(move.other) + '’s';
      return `King · ${actor} swapped card ${move.slot + 1} with ${other} card ${move.otherSlot + 1}`;
    }
    case 'kingSkip': return `King · ${actor} looked but chose not to swap`;
    case 'jack': return `Jack · ${actor} peeked at one of their own cards`;
    case 'queen': return `Queen · ${actor} peeked at an opponent’s card`;
    case 'exchange': return `${actor} replaced card ${move.slot + 1} with their draw`;
    case 'discard': return `${actor} discarded their draw`;
    case 'call': return `${actor} called Kabbo`;
    case 'burst': return `${actor} matched the discard and burst a card`;
    case 'miss': return `${actor} missed a burst`;
    case 'transfer': return `${actor} handed over a card after a burst`;
  }
}

const powerNames = { JACK: 'Jack', QUEEN: 'Queen', KING: 'King' };

export function TableActivity({ state, move }: { state: ProjectedGameState; move: TableMove | null }) {
  // Keep one live signal through rapid target selection, never a list of actions.
  const [cue, setCue] = useState(state.powerCue);
  useEffect(() => {
    if (state.powerCue) setCue(state.powerCue);
    else if (move) setCue(undefined);
  }, [state.powerCue, move]);
  useEffect(() => {
    if (!cue) return;
    const timer = window.setTimeout(() => setCue(undefined), 1800);
    return () => window.clearTimeout(timer);
  }, [cue]);

  const actor = cue && state.players.find(p => p.id === cue.actor);
  return (
    <div className="table-activity" role="status" aria-atomic="true" data-testid="table-activity">
      {cue && actor && !move ? (
        <strong className="power-cue" data-testid="power-cue">
          <Zap aria-hidden="true" size={17} fill="currentColor" />
          {actor.nickname} used {powerNames[cue.power]}
        </strong>
      ) : move && <span className={move.kind === 'burst' ? 'burst-flash' : undefined}>{moveLabel(move, state)}</span>}
    </div>
  );
}
