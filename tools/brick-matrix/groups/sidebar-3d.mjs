// Brick matrix group 'sidebar-3d': the main sidebar's 3D-only settings.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import { SURFACE, click, set } from './_shared.mjs';

export const rows = [
  // bricks-ui-cleanup item 14 (2027-01-01): the Raised | Carved toggle went -- a Height below 0 carves, above 0 raises
  { name: 'Height -0.125 (carved)', kind: 'sidebar', do: set('brickReliefHeight', -0.125), expect: SURFACE },
  { name: 'Height 0.125 (raised)', kind: 'sidebar', do: set('brickReliefHeight', 0.125), expect: SURFACE },
  // turn 207: each pair first moves AWAY from the new-board default (core/state.js) -- Wall sits starts Smooth since 2026-12-27
  { name: 'Brick top: Organic', kind: 'sidebar', do: click('brickBtnTopOrganic'), expect: SURFACE },
  { name: 'Brick top: Flat', kind: 'sidebar', do: click('brickBtnTopFlat'), expect: SURFACE },
  { name: 'Wall sits: Smooth', kind: 'sidebar', do: click('brickBtnTopSmooth'), expect: SURFACE, introducedBy: 'e40d7b3d' },
  // wear-general (Fred 2027-01-01): the ONE Wear shows on a New board too and wears it (no Finish first)
  { name: 'Wear 0.6 on a New board (the one Wear)', kind: 'sidebar', do: set('brickSurfaceWear', 0.6), expect: SURFACE },
  { name: 'Wear 0 on a New board', kind: 'sidebar', do: set('brickSurfaceWear', 0), expect: SURFACE },
  { name: 'Wear 0.9', kind: 'sidebar', do: set('brickSurfaceWear', 0.9), expect: SURFACE },
  { name: 'Wear 0 again', kind: 'sidebar', do: set('brickSurfaceWear', 0), expect: SURFACE },
  { name: 'Max Height 0.2', kind: 'sidebar', do: set('brickReliefHeight', 0.2), expect: SURFACE },
  // (the joint profile + depth moved to each element's Size & joint section, 2026-10-11: groups/wall.mjs editor3d rows)
  // BRICK audit A8: the checkbox lives in the FILTER section now (a surface setting); still a 3D-only sidebar control
  { name: 'Hide filter texture', kind: 'sidebar', do: click('isolateSkeleton'), expect: SURFACE },
  // (the Bricks card's setting rows went with Bricks UI cleanup item 10, 996ba965: Overall %, Lift, Soften outline and Smooth
  // ground are no longer shown, even on a saved board that kept a value -- the board still loads and lays with it, nothing
  // edits it; pinned by tests/bricks-kept-rows, layer-card-rows, easy-mode-brick-cards. Their rows here read MISSING.)
  // (the card's Relief row is gone with the regroup: "Bricks are" Raised | Carved is the On-the-surface panel row -- the
  // 'Relief: Carved / Raised' rows above drive it in the card)
  // (the Finish rows went with the Finish row, 2027-01-01: ONE Wear slider -- the Wear rows above)
  // a NEW board's bricks start on Add (Fred 2026-12-28, ee18ac73): Cover first (a change), then Add back -- Add first was the
  // lit choice tapped again, which by design changes nothing (setBrickCover)
  { name: 'Over features below: Cover', kind: 'sidebar', do: click('brickBtnCoverCover'), expect: SURFACE },
  { name: 'Over features below: Add', kind: 'sidebar', do: click('brickBtnCoverAdd'), expect: SURFACE },
];
