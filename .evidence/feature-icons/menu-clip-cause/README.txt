The + menu's "clipped" first row (advisor follow-up 2026-12-24) -- what it was

owner-shot-crop.png is a crop of the owner's annotated image; headless-after-editor-add-menu-crop.png is the same region of
after/phone-390x844/editor-add-menu.png scaled to the same width (924 px, 2.369 px per CSS px).

The owner's image IS that headless shot: same synthetic board (the probe's fixtures/full.json, "H 1.503"), same rows, no
Android status bar; the menu's top at 1165 px = 491.7 CSS px in both, Brick's label at 510.7 CSS px in both. The Brick row
is not moved or cut by the page: the lower stroke of the red circle drawn over the menu's top covers the top half of the
Brick row in the annotated copy.

The live page, measured (feature-menu probe, real taps, before and after): every row fully inside the menu's visible box and
the screen, scrollTop 0, a tap at the first row's centre lands on it -- at 390x844, the drawer raised / lowered / low / at
its lowest, and the URL-bar model 390x788 (100vh = 844). No fixed containing block above the menu; it sits in the drawer's
stacking context (fixed, z 60) at z 10001. With text scaled 1.3x the rows still show inside their boxes.

Found on the way, NOT changed (not asked): on a coarse pointer the menu rows are 28 px tall, not the 44 px the menu's own
rule declares -- editor.css's touch floor `.cad-btn { min-height: var(--touch-target-min) !important }` (28 px) beats
`.icon-grid-menu > .layer-add-option { min-height: 44px }` (no !important), and base.css `.cad-btn { height: 24px }` holds
the row's height. 28 px meets AGENTS.md's >= 28 px.
