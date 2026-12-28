# Kabbo UI refinement

Branch `ui-ux-spec-conformance`. The interrupted refinement already had a larger local hand, a state-driven action dock and in-place private card reveals. This pass carries that work forward with a new art direction and a different wide-table layout.

- Plum felt, apricot details, warm paper surfaces and original diamond-patterned card backs carry through the room, lobby and results.
- Home introduces the game with the deck artwork. On phones the entry form comes first.
- On wide screens, three to five opponents sit in rails on either side of the table, clearing the center for the piles and the current decision. Smaller screens use a compact opponent row and a prominent local hand.
- The live 320 px layout puts the instruction beside compact piles so a drawn card and its controls can fit below. The deck count sits beside the actual Draw control, and the rules panel can be scrolled with a keyboard.

The reference review in [UI_REFINEMENT_PLAN.md](UI_REFINEMENT_PLAN.md) informed the hand and action hierarchy. The deck artwork is drawn in CSS. This pass is confined to presentation and visual verification.

## Preview

- [Home](http://127.0.0.1:5173/)
- [Six-player fixture](http://127.0.0.1:5173/?fixture=1)
- [Desktop table](evidence/ui-refinement/plum-table/fixture-6p-1440x900.png)
- [Live mobile turn](evidence/ui-refinement/plum-live/drawn-6p-320x568.png)
- [Mobile results](evidence/ui-refinement/plum-live/results-6p-390x844.png)

## Verification

Production build and 92 unit/integration tests pass. The fixture geometry audit covers 35 combinations across 2–6 seats. The new visual baselines were checked in Chromium and WebKit, with keyboard navigation and reduced motion included in the visual suite. The earlier broad regression run caught 40 px desktop opponent controls, which were enlarged to 44 px and passed the focused test on both engines. Live six-player screenshots caught a separate 320 px overlap that was corrected and recaptured.

Remaining review is on physical devices and assistive technology. Browser emulation and axe do not measure actual touch accuracy or screen reader usability.
