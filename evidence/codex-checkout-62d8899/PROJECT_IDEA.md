# Kabbo — Project Idea

## 1. Vision

Build a browser-based multiplayer adaptation of Kabbo, a card game combining memory, strategy, hidden information, risk-taking and reaction speed. The objective is to finish with the lowest total value of cards in hand. The digital game should preserve the original gameplay while making it convenient to play with friends, strangers or computer-controlled opponents.

The initial product is a responsive website playable on desktop and mobile browsers. No technology stack, programming language, framework, database, hosting provider or architecture has been selected.

## 2. Game rules

### Setup

- A minimum of two players is required. There is no intended arbitrary maximum, subject to deck capacity (see open decisions).
- Use a standard 52-card deck without Jokers.
- Deal four face-down cards to each player.
- Each player may privately inspect any two of their own four cards at the start. The cards then remain face-down; players must remember their identities and positions.
- The remaining cards form the drawing deck. When it is exhausted, shuffle the discarded cards and reuse them.
- Players cannot freely inspect their own or other players' cards during play, except when explicitly permitted by the rules.

### Scoring

| Card | Value |
| --- | ---: |
| Ace | -1 |
| 2–10 | Face value |
| Jack | 10 |
| Queen | 10 |
| King (except Hearts) | 10 |
| King of Hearts | 0 |

### Normal turn

Players take turns in sequence. The current player draws one card and privately sees it. They may:

1. Exchange it with any one of their own face-down cards. The drawn card is placed face-down and the replaced card is publicly discarded. The player must remember the new card and its location.
2. Publicly discard the drawn card without keeping it.
3. If the drawn card is a Jack, Queen or King, use its special power and discard it instead of keeping it.

A player may keep a drawn power card by exchanging it normally; they cannot both keep that card and activate its power. Other players cannot see a drawn card that is kept. A public normal discard creates a bursting opportunity.

### Special powers

- **Jack:** Privately inspect one of your own cards.
- **Queen:** Privately inspect one card belonging to any opponent.
- **King:** Privately inspect one opponent's card, then optionally exchange that same card with any of your own cards. You may select an unknown card of your own but cannot inspect it as part of the power. The opponent cannot see the card they receive.
- **King of Hearts:** Has the same power as any other King, despite its zero point value.

Cards inspected or exchanged through powers remain hidden from other players. The drawn power card is discarded when its power is used.

### Bursting

Bursting is a real-time action available to any player, regardless of whose turn it is.

- When a card is publicly discarded during a normal turn, players may attempt to burst a card with the same rank. Suit and scoring value are irrelevant: a Queen matches another Queen, not a Jack or King; the King of Hearts matches other Kings.
- Players may burst their own card or any opponent's card, regardless of how they learned its identity. Guessing is allowed.
- A successful own-card burst removes that card from the player's collection.
- A successful opponent-card burst removes the opponent's matching card, and the bursting player must give the opponent any one of their own cards, known or unknown.
- Only one successful burst is permitted per normal discard, on a first-come, first-served basis. A burst card does not create a new bursting opportunity.
- An incorrect or late burst attempt incurs exactly one additional penalty card for the attempting player, even if a late attempt selected a matching card. An incorrectly targeted opponent's card remains in place.
- A penalty card is face-down and cannot be inspected upon receipt.
- The opportunity expires when the next player draws; no additional successful burst is possible once the opportunity has been claimed.

### Calling Kabbo and ending the game

- Players may call Kabbo only during their own turn. A player may draw and complete their normal action before calling Kabbo.
- After a call, each other player receives one final turn in the usual order. The caller does not receive another normal turn. For example, if Player 3 calls in a four-player game, Players 4, 1 and 2 take their final turns.
- Normal rules, including special powers, bursting and penalties, remain active in the final round.
- At the end, reveal all remaining cards and calculate each player's total.
- The lowest score wins. If multiple players share the lowest score, they tie. The Kabbo caller has no special tie-breaking advantage and receives no additional penalty for losing.
- A player with no cards has a score of zero and does not win automatically, because other players may have negative scores. They must call Kabbo on their own turn if they wish to initiate the end of the game.

## 3. Product requirements

### Platform and access

- Responsive browser-based experience for desktop and mobile.
- Guest access without mandatory registration; a guest nickname is a proposed identity mechanism.
- No native mobile application or separate offline/local-network mode is required initially.
- No ranked matchmaking, permanent accounts, leaderboards or persistent player statistics are currently required.

### Multiplayer modes

- Private rooms: create a room and invite friends using a room code.
- Public casual matchmaking: join games with other online players without a ranking requirement.
- Bot play: play against computer-controlled opponents.
- Mixed rooms: allow human players and bots in the same private room; the host can add bots.

### Lobby and match lifecycle

- Room creator acts as host and controls when the private match starts.
- Players can mark themselves ready before starting.
- Provide turn timers to prevent inactive players from indefinitely blocking the match.
- Support reconnection after a temporary connection loss and temporary bot takeover.
- Allow players to request a rematch without creating a new room.
- Support in-game social interaction through text chat and/or quick emoji reactions; exact scope is still to be decided.

### Experience and fairness

- Players must be able to distinguish their own card positions and opponents' card positions without seeing hidden identities.
- Clearly communicate whose turn it is, the public discard, available actions, special-power interactions, burst outcomes, penalties, the Kabbo call and final scores.
- Preserve the memory challenge: the interface must not permanently reveal or automatically label remembered cards.
- The digital implementation must preserve private card information and enforce game rules consistently, including simultaneous burst attempts.
- Investigate fair burst arbitration for players with different device speeds and network latency. No specific solution is selected.
- Bots should obey the same game rules and should not gain an unfair advantage from hidden card information.

## 4. Open decisions and edge cases

These are not approved rules or implementation decisions. Resolve them during project discovery and feasibility research.

- Player capacity: one 52-card deck cannot support unlimited players; 13 players would consume all cards at setup, and even smaller groups can exhaust available cards. Decide whether to cap room sizes, introduce multiple decks or use another explicit rule.
- Deck exhaustion: what happens if neither draw nor recyclable discard cards are available, including when a penalty must be dealt? Decide whether to retain the latest public discard during reshuffling.
- Burst arbitration: how to order near-simultaneous attempts, handle network delays and distinguish a late penalizable attempt from a stale action after a new turn has begun; whether an incorrect attempt leaves the opportunity open for others.
- Final timing: how to resolve a burst opportunity on the last discard of a match, since there is no next draw to expire it; when a Kabbo call can occur relative to pending burst actions; whether a call without drawing is also allowed.
- Zero cards: how a player with no cards takes a normal turn or uses a King swap; whether they can burst an opponent's card when they have no replacement card to give.
- Transfers and penalties: precise interaction timing for choosing a transferred card and assigning penalty cards.
- Lobby and matchmaking: room capacity, ready requirements, public matchmaking group size, bot availability and what happens if the host leaves.
- Timers and disconnections: turn duration, timeout behavior, reconnect grace period, bot takeover and return of control.
- Bot behavior and difficulty levels; chat versus emoji scope and moderation; rematch consent and handling departures.
- Visual style, animations, sound, accessibility and mobile interaction details.

## 5. Proposed MVP sequencing (not yet approved)

1. Build and validate the core game rules, scoring, hidden information and a complete match lifecycle.
2. Make private multiplayer rooms and the responsive game interface playable end to end, including real-time bursts.
3. Add the remaining confirmed product features: bots, public casual matchmaking, timers, reconnection, rematches and social interaction. Decide their exact release priorities during discovery.

## 6. Instructions for the project discovery agent

We are in the discovery phase, not implementation. Do not assume or prematurely select a technology stack. Challenge the requirements where needed, but do not silently change the confirmed game rules. Ask focused questions about unresolved decisions, separate the MVP from later releases, and document assumptions explicitly. Research existing games, reusable libraries and alternative technical approaches using current reliable sources. Compare approaches against the needs of a responsive, hidden-information, real-time multiplayer game, especially fair burst arbitration, bot behavior and connection recovery. Identify the riskiest assumptions and propose isolated proofs of concept before committing to an architecture. Obtain approval before starting product implementation or changing core rules.
