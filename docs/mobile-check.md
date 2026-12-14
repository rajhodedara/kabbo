# Kabbo M1 — Physical Mobile Testing Checklist

## 1. Launch on Trusted LAN

Run the Vite dev server bound to your LAN interface:

```powershell
npm run dev -- --host 0.0.0.0
```

Open the displayed `http://<LAN-IP>:5173` URL on your physical phone. Stop the server (`Ctrl+C`) when finished.

## 2. Controls Available in the Prototype

- **Seat count**: `2` to `6`
- **Long names**: toggles long wrapping nicknames
- **Remove slot 1**: empties slot 1 on `p1` (verifies no compacting/shifting)
- **Forfeit seat**: marks `p2` as abandoned
- **Append penalty**: adds a penalty slot to `p1`
- **Overflow**: populates penalty strips with slots `4, 5, 6, 53`
- **Reset**: restores initial state and zeroes counters
- **Selected** (`data-testid="selection"`): last emitted `(playerId, slotIndex)`
- **Commands** (`data-testid="command-count"`): total emitted tap commands

## 3. Physical Test Protocol (30 Selections per Orientation)

Test in **Portrait** and **Landscape** orientations on a narrow phone:

1. Prompt 30 slot selections per orientation, including:
   - Edge slots (`p2-0`, `p5-3`)
   - Center-adjacent slots
   - Initially off-screen penalty slots (scroll the penalty strip first, then tap `p1-53`)
2. Verify scrolling a penalty strip does **not** increment `Commands`.
3. Record:
   - Device model & OS:
   - Browser & version:
   - Viewport / zoom:
   - Portrait accuracy (target `>= 29/30`, `0` unintended commands):
   - Landscape accuracy (target `>= 29/30`, `0` unintended commands):
   - Misses / accidental taps / clipping observations:

## 4. Physical Testing Outcome

- **Status:** Approved by owner on physical mobile device (usable in portrait and landscape).
- **Recorded measurements / selection counts:** Not recorded; owner confirmed usability directly.
- **Remaining layout limitations for M7:**
  - Landscape phone slot targets are `28×28` CSS px (below the `44×44` CSS px target) to prevent top/bottom panel clipping on short viewports (`320px` height); revisit during M7 usability checks.

## 5. Measured Automated Tap-Target Dimensions (CSS px)

- **Portrait (`320×568`, `375×667`, `390×844`)**: `44×44` px (2–4 seats), `36×36` px (5–6 seats compact)
- **Landscape (`568×320`, `667×375`, `844×390`)**: `28×28` px
- **Desktop (`1280×800`)**: `48×48` px
