// Brick matrix group 'wall': the Wall tool's editor rows (+ its Generate re-lay row).
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import { E, RED_SET, AT_ONCE, LAYOUT, LEVEL, SURFACE, click, set } from './_shared.mjs';

const WORN = { surfaceWear: 0.5 }; // the seed rows' Wear (below): the board's one Wear (wear-general, Fred 2027-01-01)
export const rows = [
  // ---- editor, Wall tool
  // (item 23: the Set row lists the brick sets only -- today just Red Brick -- so it has no row to change;
  // rocks come from the Fieldstone pattern, checked by `sets` below)
  { name: 'Wall pattern: Herringbone', kind: 'editor', tool: 'wall', do: click('brickPattern_herringbone'), expect: LAYOUT },
  { name: 'Wall pattern: Basketweave', kind: 'editor', tool: 'wall', do: click('brickPattern_basketweave'), expect: LAYOUT },
  // T86 item 13 (37, fb-app f85c8d1): Fred's sheet patterns, layouts/sheet-patterns.js
  ...[['stacked_horizontal', 'Stacked horizontal'], ['chevron', 'Chevron'], ['stacked_variation', 'Stacked variation'],
    ['basketweave_variation', 'Basketweave variation'], ['basketweave_stacked', 'Basketweave + stacked']]
    .map(([id, name]) => ({ name: `Wall pattern: ${name}`, kind: 'editor', tool: 'wall', do: click(`brickPattern_${id}`), expect: LAYOUT, introducedBy: 'f85c8d1' })),
  // T86 item 14 (37, fb-app 59550fe): the tiles (Fred's sheet 3); octagon + square last, its ratio chips right after
  ...[['square_grid', 'Square grid'], ['square_diamond', 'Square + diamond'], ['hexagon', 'Hexagon'], ['lozenge', 'Lozenge'],
    ['framed_square', 'Framed square'], ['octagon_square', 'Octagon + square']]
    .map(([id, name]) => ({ name: `Wall pattern: ${name}`, kind: 'editor', tool: 'wall', do: click(`brickPattern_${id}`), expect: LAYOUT, introducedBy: '59550fe' })),
  { name: 'Octagon + square: ratio S', kind: 'editor', tool: 'wall', do: click('brickPatternParam_ratio_0'), expect: LAYOUT, introducedBy: '59550fe' },
  { name: 'Octagon + square: ratio L', kind: 'editor', tool: 'wall', do: click('brickPatternParam_ratio_2'), expect: LAYOUT, introducedBy: '59550fe' },
  // Wall presets (Fred picked B + C off the 2026-12-28 sheet): the European fan (a tile) and the Banded running bond
  { name: 'Wall pattern: European fan', kind: 'editor', tool: 'wall', do: click('brickPattern_european_fan'), expect: LAYOUT },
  { name: 'Wall pattern: Banded running bond', kind: 'editor', tool: 'wall', do: click('brickPattern_banded_running'), expect: LAYOUT },
  // preset-layout-only (be5728d3, Fred 2026-12-31 "joint size either": the joint is not part of the brick type): the Fieldstone
  // pick makes the wall rock (Set 3) but KEEPS the joint it had (Red Brick's), never the rock set's own wider one
  { name: 'Wall pattern: Fieldstone', kind: 'editor', tool: 'wall', do: click('brickPattern_fieldstone'), expect: { ...LAYOUT, sets: { wall: 3 }, reads: { brickGroutWidth: RED_SET.grout.widthIn } } },
  // per-element joint: the Frame tool shows the frame's own (Red Brick) joint while the wall is rock
  { name: 'Frame tool shows its own joint', kind: 'editor', tool: 'wall', do: click('region:frame'), expect: { ...E(false, false, false), commit: 'at once', reads: { brickGroutWidth: RED_SET.grout.widthIn } }, introducedBy: '1404b72' },
  // the wall's own joint again: the one it kept through the Fieldstone pick (be5728d3), not the rock set's
  { name: 'Back to the Wall tool', kind: 'editor', tool: 'wall', do: click('region:wall'), expect: { ...E(false, false, false), commit: 'at once', reads: { brickGroutWidth: RED_SET.grout.widthIn } }, introducedBy: '1404b72' },
  // shown only for a fieldstone wall (White Rocks or the Fieldstone pattern) -- hence right after the row above
  { name: 'Large stones 0.6 (Fieldstone)', kind: 'editor', tool: 'wall', do: set('brickLargeStones', 0.6), expect: LAYOUT, introducedBy: '88c7616' },
  // brick type everywhere (advisor 2026-12-28: White rocks and Grey stone carved pixel-identical): Grey stone re-lays the
  // Fieldstone wall in its own wider, flatter stones -- the canvas AND the 3D change, the pattern stays
  { name: 'Wall Brick type: Grey stone on Fieldstone', kind: 'editor', tool: 'wall', do: click('brickSet_5'), expect: { ...LAYOUT, sets: { wall: 5 } }, introducedBy: 'brick-type-everywhere' },
  // T86 item 25 + 37's a30a605: Coursed rubble picks Set 5 (Grey stone) the way Fieldstone picks Set 3 (after the
  // fieldstone rows: rows run in sequence, and Large stones needs the Fieldstone wall)
  { name: 'Wall pattern: Coursed rubble', kind: 'editor', tool: 'wall', do: click('brickPattern_coursed_rubble'), expect: { ...LAYOUT, sets: { wall: 5 } }, introducedBy: 'a30a605' },
  // brick type everywhere (Fred 2026-12-28, "keep the look"): a stone pattern takes every type and keeps its pattern
  { name: 'Wall Brick type: Grey ashlar on Coursed rubble', kind: 'editor', tool: 'wall', do: click('brickSet_6'), expect: { ...LAYOUT, sets: { wall: 6 } }, introducedBy: 'brick-type-everywhere' },
  // Concentric (Fred approved the mock, centre B): rings round the frame contour + a running-bond panel
  { name: 'Wall pattern: Concentric', kind: 'editor', tool: 'wall', do: click('brickPattern_concentric'), expect: LAYOUT, introducedBy: '8a3a95e' },
  { name: 'Wall pattern: None', kind: 'editor', tool: 'wall', do: click('brickPattern_none'), expect: LAYOUT },
  { name: 'Wall pattern: Stretcher', kind: 'editor', tool: 'wall', do: click('brickPattern_stretcher'), expect: LAYOUT },
  // ...and a bond takes Grey stone (a block bond: courses of its faces), then Red brick back for the rows below
  { name: 'Wall Brick type: Grey stone on Stretcher', kind: 'editor', tool: 'wall', do: click('brickSet_5'), expect: { ...LAYOUT, sets: { wall: 5 } }, introducedBy: 'brick-type-everywhere' },
  { name: 'Wall Brick type: Red brick again', kind: 'editor', tool: 'wall', do: click('brickSet_1'), expect: { ...LAYOUT, sets: { wall: 1 } }, introducedBy: 'brick-type-everywhere' },
  // T86 item 29 + F35 item 13 (37, fb-app 8d8d3f1): the wall rotation chips; 45 then back to 0 -- `backTo`: this row's
  // canvas and 3D must equal the named row's BEFORE-state (the same lay as before the turn)
  { name: 'Wall rotation 45', kind: 'editor', tool: 'wall', do: click('brickWallRotation_45'), expect: LAYOUT, introducedBy: '8d8d3f1' },
  { name: 'Wall rotation 0 (back)', kind: 'editor', tool: 'wall', do: click('brickWallRotation_0'), expect: { ...LAYOUT, backTo: 'Wall rotation 45' }, introducedBy: '8d8d3f1' },
  // Level (audit v2 N6; item 27): an editor Level change re-lays at once like every editor setting (LEVEL profile: no pending
  // dot, relief changes; the 2D canvas is not checked). The Wall's retired 2026-12-28 (it does what Height does): its row shows
  // only on a saved board whose Wall lift is not 0 -- the rows run on one
  { name: 'Wall lift +1/8 (saved board at 1/16)', kind: 'editor', tool: 'wall', do: set('brickLevel_wall', 0.125), expect: LEVEL, introducedBy: '90a1483', board: { elementLevelIn: { wall: 0.0625, frame: 0 } } },
  { name: 'Wall lift back to 0 (saved board at 1/16)', kind: 'editor', tool: 'wall', do: set('brickLevel_wall', 0), expect: LEVEL, introducedBy: '90a1483', board: { elementLevelIn: { wall: 0.0625, frame: 0 } } },
  // F35 item 15 (seat 37): raised accents on the Wall -- 3D-only (never pending); the 2D shows an outline only
  // 0b04ee2: a pattern offers its OWN presets (Stretcher has no Course bands -- the row was skipped as "not in this build"
  // and the two rows after it saw no accent): Checkerboard is Stretcher's, the same legacy preset a saved board keeps
  { name: 'Raised accents: Checkerboard', kind: 'editor3d', tool: 'wall', do: click('brickAccent_checker'), expect: SURFACE, introducedBy: '82f3755' },
  // settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): the Wall's own level row is gone -- General's ONE Accent lift
  // lifts its accent bricks (a frame's raised pieces too: it re-lays at once, like a Lift)
  { name: 'Accent lift -1/16 (General)', kind: 'editor3d', tool: 'wall', do: set('brickAccentLift', -0.0625), expect: LEVEL },
  // Wall presets (accent E, 2026-12-28): the Zigzag band, then its declared height option (a re-mask: 3D only)
  { name: 'Raised accents: Zigzag band', kind: 'editor3d', tool: 'wall', do: click('brickAccent_zigzagBand'), expect: SURFACE },
  { name: 'Zigzag band height: Low', kind: 'editor3d', tool: 'wall', do: click('brickAccentOption_zoneFrom_0'), expect: SURFACE },
  { name: 'Raised accents: None', kind: 'editor3d', tool: 'wall', do: click('brickAccent_none'), expect: SURFACE, introducedBy: '82f3755' },
  // Fred 2026-10-11 (per-pattern defaults): the joint profile + depth are the Wall's own now (its Size & joint section;
  // were the sidebar's board-wide 3D rows) -- 3D-only, a re-mask
  // owner 2026-12-28 ("make the joint depth the single setting"): the Recessed / Flush pair retired -- Joint depth 0 = flush
  { name: 'Joint depth 0 (Wall: flush)', kind: 'editor3d', tool: 'wall', do: set('brickGroutDepth', 0), expect: SURFACE },
  { name: 'Joint depth 0.05 (Wall: recessed again)', kind: 'editor3d', tool: 'wall', do: set('brickGroutDepth', 0.05), expect: SURFACE },
  { name: 'Joint depth 0.1 (Wall)', kind: 'editor3d', tool: 'wall', do: set('brickGroutDepth', 0.1), expect: SURFACE },
  // F35 items 31b + 31e (seat C 02): the pattern builder -- open it (nothing laid yet: an empty tile), Checker's tile at
  // unit 1 (3D only), switch to 1/2 (the engine CUTS the bricks at the tile's cells: a re-lay), base Custom (a blank
  // custom bond: every cell its own half-brick piece), offset course 1 (the marks travel with it), then back to the
  // plain Stretcher (it drops the custom tile and closes the builder: the size rows below start from a plain wall)
  { name: 'Pattern builder: open (Custom...)', kind: 'editor3d', tool: 'wall', do: click('brickAccentCustomOpen'), expect: E(false, null, null), introducedBy: '3c93a36' },
  // a preset's tile, not one tapped cell: at unit 1 a cell maps to bricks by absolute board column, and on this group's
  // baseline (a wall inside a Soldier frame, T1's narrow waist) tile cell (0, 1) lands on no brick at all (measured)
  { name: 'Pattern builder: start from Checker (unit 1)', kind: 'editor3d', tool: 'wall', do: set('brickBuilderStartFrom', 'checker'), expect: SURFACE, introducedBy: '3c93a36' },
  { name: 'Pattern builder unit 1/2 (cuts at the cell)', kind: 'editor', tool: 'wall', do: click('brickBuilderUnit_half'), expect: LAYOUT, introducedBy: 'ff7d6ba' },
  // 3D not checked, by construction: Checker at 1/2 already cut every brick into its two cells, and the blank custom
  // bond IS those cells -- the same surface (measured); the canvas re-lays (new pieces), the offset row checks the 3D
  { name: 'Pattern builder base Custom (blank grid)', kind: 'editor', tool: 'wall', do: click('brickBuilderBase_custom'), expect: { ...LAYOUT, threeD: null }, introducedBy: '1f7e9d3' },
  { name: 'Pattern builder: offset course 1', kind: 'editor', tool: 'wall', do: click('brickBuilderOffset_0_right'), expect: LAYOUT, introducedBy: '1f7e9d3' },
  { name: 'Wall pattern: Stretcher (drops the custom bond)', kind: 'editor', tool: 'wall', do: click('brickPattern_stretcher'), expect: LAYOUT, introducedBy: '1f7e9d3' },
  // Fred 2026-12-25 ("keep one with steppers"): the size dropdown and the log slider retired -- the stepper's box only
  { name: 'Brick size 1-1/2', kind: 'editor', tool: 'wall', do: set('brickSize', 1.5), expect: LAYOUT },
  { name: 'Brick size stepper 1.0', kind: 'editor', tool: 'wall', do: set('brickSize', 1), expect: LAYOUT },
  { name: 'Brick size 2.0', kind: 'editor', tool: 'wall', do: set('brickSize', 2), expect: LAYOUT },
  { name: 'Brick size 3/4', kind: 'editor', tool: 'wall', do: set('brickSize', 0.75), expect: LAYOUT },
  // Fred 2026-12-27: joint width 0 is allowed -- the bricks touch, no grout (it froze the page: tip-fill.js's scan stepped J / 4)
  { name: 'Joint width 0: the bricks touch', kind: 'editor', tool: 'wall', do: set('brickGroutWidth', 0, 'input'), expect: LAYOUT },
  { name: 'Grout width 0.08', kind: 'editor', tool: 'wall', do: set('brickGroutWidth', 0.08, 'input'), expect: LAYOUT },
  // F35 item 55 (seat E): the grout PAINT -- the canvas changes (the grout node's d / fill), the 3D heights must NOT (paint only)
  { name: 'Grout edge 0.03 (paint only)', kind: 'editor', tool: 'wall', do: set('brickGroutEdge', 0.03), expect: { ...E(false, true, false), ...AT_ONCE }, introducedBy: '3a10b65' },
  // seat D (measured): the baseline's Generate re-rolls the brick seed (F35 item 39), and on some seeds the top bias
  // (0.8 x course height vs 0.2 x noise, core/bricks/suppression.js) removes the same top pieces whatever the noise
  // scale -- Clumping is then a genuine no-op and its row failed at random (same canvas as the row before). A declared
  // seed makes Suppression + Clumping test the controls, not the dice.
  // owner 2026-12-27 (a new board, uniform bricks: one height, no chips; Wear 0 = the set's shape only, no grain): a seed re-picks
  // each brick's photo sample, whose grain is the Wear -- the seed rows run worn (run.mjs `board`) and still need a new carve
  { name: 'Brick seed 7919', kind: 'editor', tool: 'wall', do: set('brickSeed', 7919, 'input'), expect: LAYOUT, board: WORN },
  // (Missing bricks / Clumping / Crumble top bias retired 2026-12-28, owner: "Remove missing bricks and its other settings" --
  // a new board has none of their rows; a saved crumbling board shows them and lays as before: tests/bricks-kept-rows.test.js)
  { name: 'Seed 77', kind: 'editor', tool: 'wall', do: set('brickSeed', 77, 'input'), expect: LAYOUT, board: WORN },
  { name: 'Random seed', kind: 'editor', tool: 'wall', do: click('brickBtnRandomSeed'), expect: LAYOUT, board: WORN },
  // F35 item 39 (Fred: a restored board "isn't refreshable by a simple Generate"): Generate rolls a NEW brick seed --
  // the removed brick comes back (same count) in a new layout; before item 39 it put back the identical layout
  { name: 'Generate re-lays now, a new seed (wall)', kind: 'relay', tool: 'wall', do: click('brickGenerate'), expect: { restores: true, newSeed: true }, introducedBy: '9eb45d2' },
];
