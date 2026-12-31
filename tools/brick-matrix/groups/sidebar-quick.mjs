// Brick matrix group 'sidebar-quick': the main sidebar's quick settings and the buttons that open the editor.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

import { E, AUTO, click, set } from './_shared.mjs';

// the frame's size, declared (2026-10-11: the size is per element and the quick Size row sets the WALL's, Fred) -- the
// 3-band row needs a frame its three bands fit (T1 7x9 at 3/4 in, as when the one global size reached the frame)
export const setup = [{ brickSizes: { frame: 0.75 }, why: 'Quick frame bands: 3-band fits at 3/4 in (the Wall card size sets the Wall)' }];

export const rows = [
  // ---- main sidebar
  // (item 23: the quick Set row lists the brick sets only -- one choice today, nothing to change)
  // Fred 2026-12-25 ("keep one with steppers"): the size is the stepper's box only (the dropdown retired). Brick regions
  // (Fred 2026-12-25): the quick card is gone -- the Wall's size is the Size & joint stepper in the Wall card (the editor's
  // Wall panel, mirrored), the same control the quick Size row was
  { name: 'Wall card size: 1-1/2', kind: 'sidebar', region: 'wall', do: set('brickSize', 1.5), expect: AUTO },
  { name: 'Wall card size: 3/4', kind: 'sidebar', region: 'wall', do: set('brickSize', 0.75), expect: AUTO },
  { name: 'Wall card size typed: 1.3', kind: 'sidebar', region: 'wall', do: set('brickSize', 1.3), expect: AUTO }, // Fred 2026-10-14: any typed size
  // brick regions (Fred 2026-12-25): the Wall pattern and the Frame bands left the quick rows -- each lives in its region's
  // card in the main app (the editor's panels, mirrored): the region row picked, then the same control as the editor's
  { name: 'Wall card pattern: Herringbone', kind: 'sidebar', region: 'wall', do: click('brickPattern_herringbone'), expect: AUTO },
  { name: 'Frame card bands: Bands 3', kind: 'sidebar', region: 'frame', do: set('brickFrameBandCount', 3), expect: AUTO }, // the Bands count (Fred 2026-12-31; Plain's Bands option retired)
  // the Bricks regroup (Fred 2026-12-28, B): Brick type / Brick colour / Grout colour only in each layer's block (the
  // board-wide quick pickers retired) -- the Wall row picked, then its own controls; a colour swatch opens the app's mosaic
  { name: 'Wall card brick type: Grey brick', kind: 'sidebar', region: 'wall', do: click('brickSet_4'), expect: AUTO },
  { name: 'Wall card brick colour (paint only)', kind: 'sidebar', region: 'wall', do: click('brickColour_field', { then: '.color-mosaic-cell:nth-child(5)' }), expect: E(false, false, false), introducedBy: 'b8d15162' },
  { name: 'Wall card grout colour (paint only)', kind: 'sidebar', region: 'wall', do: click('brickGroutColorSwatch', { then: '.color-mosaic-cell:nth-child(9)' }), expect: E(false, true, false), introducedBy: '3a10b65' }, // F35 item 55
  // turn 207 (Fred): the BRICK section's "Brick editor" button opens the editor on the Brick tab
  // the Brick panel's 'Brick editor' retired (Fred 2026-11-23): the layer stack's Brick card door opens the Brick tab
  // brick regions (Fred 2026-12-25, "no 'Edit in editor' links in the main app"): the Bricks card has no door -- row retired
  // F35 item 25: the viewport's [2D] opens the editor on the last-used tab (Brick: the row above left it there),
  // the editor's [3D] closes it again (Apply, or just close when nothing changed)
  { name: 'Viewport 2D / 3D pill', kind: 'opens', do: click('viewMode_2d'), expect: { tab: 'brick' }, closeWith: 'viewMode_3d_editor', introducedBy: '3447e95' },
];
