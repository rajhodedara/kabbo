# Kabbo table-led redesign

The owner rejected the first M7 layout on 20 December 2026. This revision replaces its screen composition and active stylesheet. The earlier completion report describes the preceding design.

## Design decisions

- A quiet room header contains identity, help and exit. Gameplay instructions are on the felt.
- The deck itself is the Draw button.
- Authorized inspections appear inside their actual slots and disappear using the existing expiry filtering.
- A decision dock below the local hand contains the drawn card, power choices and turn actions.
- Ivory borders and larger portrait cards distinguish hands from the felt. Stable slot controls and scroll guards remain in place.
- Home has a new illustrated entry composition. On phones the illustration is removed to bring the join form into reach.
- Lobby uses six spatial seats around a shared table. Results show actual card artwork beside ordered scores.

The new client/src/styles/room.css is the active stylesheet. The previous table.css is retained as existing work and is no longer imported.

## References reviewed

[Trickster Cards](https://www.trickstercards.com/) supplied the useful relationship between peripheral hands and central play. [Board Game Arena](https://boardgamearena.com/) supplied a reference for a direct entry into play. Their assets were not copied. Chess.com was blocked by browser verification and supplied no visual guidance. Reference and implementation captures are under evidence/m7/.

## Verification

Production build and typecheck pass. All 92 unit/integration tests pass. Final browser verification results are recorded below once the run completes. Existing screenshot baselines belong to the rejected design and have deliberately not been overwritten. The redesign needs the owner's visual review before its appearance is accepted.

Chromium passes the live match and results flow, hands-off timeout, actor-only power inspection, delayed inspection expiry, and all three accessibility scans. The layout run passed 18 cases across Chromium and WebKit with two failures at 667×375. Both failures pass after the final landscape correction in evidence/m7/redesign-landscape-retest. Other earlier failed runs are retained as diagnostic evidence. The complete remaining E2E suite has not been certified for this redesign.

Penalty strips now scroll beside the base hand, toward the center on side seats. This avoids clipping additional cards below the table and keeps base slot positions unchanged.

Real-device touch accuracy, assistive technology, and full cross-browser approval remain outstanding. Compact landscape targets still require that device review.

## Visual baseline approval

The owner approved the current home and six-seat table captures during Milestone 8. The six approved Chromium and WebKit snapshots are now the Windows visual baselines. [Review captures](evidence/m8/visual-candidate).
