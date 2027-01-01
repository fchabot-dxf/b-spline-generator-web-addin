// Brick matrix group 'sidebar-3d': the main sidebar's 3D-only settings.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import { SURFACE, click, set } from './_shared.mjs';

// owner 2026-12-27 (core/bricks/library.js HEIGHT_MODELS): a NEW board ('stand') has no Lift and no Smooth ground -- the Height is
// where its bricks stand, 'Wall sits' what they stand on (main/layer-stack.js BRICK_ROWS hidden); the rows check them hidden there,
// and their '(saved board)' twins run them on a board that keeps today's maths (heightModel 'legacy', run.mjs row `board`)
const SAVED_BOARD_ONLY = { setting: 'heightModel', satisfied: { not: 'stand' }, why: 'A new board stands its bricks Height above the surface: no Lift / Smooth ground (a saved board keeps them)' };
const SAVED_BOARD = { heightModel: 'legacy' };
export const rows = [
  { name: 'Relief: Carved', kind: 'sidebar', do: click('brickBtnReliefCarved'), expect: SURFACE },
  { name: 'Relief: Raised', kind: 'sidebar', do: click('brickBtnReliefRaised'), expect: SURFACE },
  // turn 207: each pair first moves AWAY from the new-board default (core/state.js) -- Wall sits starts Smooth since 2026-12-27
  { name: 'Brick top: Organic', kind: 'sidebar', do: click('brickBtnTopOrganic'), expect: SURFACE },
  { name: 'Brick top: Flat', kind: 'sidebar', do: click('brickBtnTopFlat'), expect: SURFACE },
  { name: 'Wall sits: Smooth', kind: 'sidebar', do: click('brickBtnTopSmooth'), expect: SURFACE, introducedBy: 'e40d7b3d' },
  // wear-general (Fred 2027-01-01): the ONE Wear shows on a New board too and wears it (no Finish first)
  { name: 'Wear 0.6 on a New board (the one Wear)', kind: 'sidebar', do: set('brickSurfaceWear', 0.6), expect: SURFACE },
  { name: 'Wear 0 on a New board', kind: 'sidebar', do: set('brickSurfaceWear', 0), expect: SURFACE },
  { name: 'Finish: Weathered, then Wear', kind: 'sidebar', do: click('brickFinish_weathered'), expect: SURFACE },
  { name: 'Wear 0.9 (Weathered)', kind: 'sidebar', do: set('brickSurfaceWear', 0.9), expect: SURFACE },
  { name: 'Finish: New, after Wear', kind: 'sidebar', do: click('brickFinish_new'), expect: SURFACE },
  { name: 'Max Height 0.2', kind: 'sidebar', do: set('brickReliefHeight', 0.2), expect: SURFACE },
  // (the joint profile + depth moved to each element's Size & joint section, 2026-10-11: groups/wall.mjs editor3d rows)
  // BRICK audit A8: the checkbox lives in the FILTER section now (a surface setting); still a 3D-only sidebar control
  { name: 'Hide filter texture', kind: 'sidebar', do: click('isolateSkeleton'), expect: SURFACE },
  // Fred 2026-11-27: the Bricks card's setting rows (main/layer-stack.js FEATURE_CARD_ROWS; the runner opens the Bricks card
  // first): each a 3D-only brick setting -- never pending, new relief. Ids: layer-stack.js cardRowId(row, 'bricks').
  // the Bricks regroup (owner 2026-12-28): the card rows sit in the feature block's More group; Overall % is retired -- no row at
  // 100 % (a new board: the old 'Card: Strength 40 %' rows would read skipped), shown on a saved board that kept another value
  // so it can go back (main/layer-stack.js BRICK_ROWS.strength hidden)
  { name: 'Card: Overall % 40 (saved board at 50 %)', kind: 'sidebar', do: set('layerCardRow_strength_bricks', 40), expect: SURFACE, board: { strength: 0.5 } },
  { name: 'Card: Overall % back to 100 (saved board)', kind: 'sidebar', do: set('layerCardRow_strength_bricks', 100), expect: SURFACE, board: { strength: 0.5 } },
  { name: 'Card: Z offset 0.1 in', kind: 'sidebar', do: set('layerCardRow_zOffset_bricks', 0.1), expect: SURFACE, requires: SAVED_BOARD_ONLY },
  { name: 'Card: Z offset 0', kind: 'sidebar', do: set('layerCardRow_zOffset_bricks', 0), expect: SURFACE, requires: SAVED_BOARD_ONLY },
  { name: 'Card: Z offset 0.1 in (saved board)', kind: 'sidebar', do: set('layerCardRow_zOffset_bricks', 0.1), expect: SURFACE, requires: SAVED_BOARD_ONLY, board: SAVED_BOARD },
  // Soften outline retired (owner 2026-12-28: it blurs the joints away): its row shows only on a saved board with a softness
  { name: 'Card: Soften outline 0.1 in (saved board at 0.2)', kind: 'sidebar', do: set('layerCardRow_soften_bricks', 0.1), expect: SURFACE, board: { softness: 0.2 } },
  { name: 'Card: Soften outline back to 0 (saved board)', kind: 'sidebar', do: set('layerCardRow_soften_bricks', 0), expect: SURFACE, board: { softness: 0.2 } },
  { name: 'Card: Ground under it 100 %', kind: 'sidebar', do: set('layerCardRow_ground_bricks', 100), expect: SURFACE, requires: SAVED_BOARD_ONLY },
  { name: 'Card: Ground under it 100 % (saved board)', kind: 'sidebar', do: set('layerCardRow_ground_bricks', 100), expect: SURFACE, requires: SAVED_BOARD_ONLY, board: SAVED_BOARD },
  // (the card's Relief row is gone with the regroup: "Bricks are" Raised | Carved is the On-the-surface panel row -- the
  // 'Relief: Carved / Raised' rows above drive it in the card)
  // (Finish: Ruin retired 2026-12-28 with Missing bricks: Finish is New | Weathered; a saved Ruin board keeps its chip)
  { name: 'Finish: Weathered', kind: 'sidebar', do: click('brickFinish_weathered'), expect: SURFACE },
  { name: 'Finish: New', kind: 'sidebar', do: click('brickFinish_new'), expect: SURFACE },
  // a NEW board's bricks start on Add (Fred 2026-12-28, ee18ac73): Cover first (a change), then Add back -- Add first was the
  // lit choice tapped again, which by design changes nothing (setBrickCover)
  { name: 'Over features below: Cover', kind: 'sidebar', do: click('brickBtnCoverCover'), expect: SURFACE },
  { name: 'Over features below: Add', kind: 'sidebar', do: click('brickBtnCoverAdd'), expect: SURFACE },
];
