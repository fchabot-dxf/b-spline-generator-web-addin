/**
 * core/frame-labels.js -- Fred (2026-10-11): the app has two different "Frame"s and both were called Frame. ONE table names
 * them wherever a user reads it: the WOOD frame (the board's milled frame: sidebar Board > Wood frame, the editor's top
 * tab, its panel, the Clear menu, the SVG file's bottom group, the hints that point at it) and the BRICK frame (the brick
 * bands laid along it: the Brick tab's tool and section, the sidebar BRICK row, the brick element / layer names and the
 * undo labels built from them). Ids never change (the matrix, saved boards); only what is shown.
 * Static page text carries data-frame-label="wood" | "brick" and is written by applyFrameLabels; code reads the table.
 */
export const FRAME_LABELS = Object.freeze({
  wood: 'Wood frame',
  brick: 'Brick frame',
});

/**
 * UI_LABELS (Fred 2026-12-26, the layer-card redesign's vocabulary): the words the Bricks controls and the Features card show,
 * declared once -- static page text carries data-ui-label="<key>" (written by applyFrameLabels, as the frame labels), code
 * reads the table. LABELS ONLY: every id, key and stored field is what it was (a saved board lays exactly as before).
 *   brickHeight      the Bricks' height (was "Max Height (in)")       brickTop / brickTopFollow   was "Brick top" / "Organic"
 *   brickOverall     the Bricks card's Strength (was "Strength")      brickLift   its Z offset (was "Z offset")
 *   brickSoftenOutline  the card's whole-outline blur (was "Soften edges")
 *   brickSmoothGround   the card's ground blend (was "Ground under it")
 *   softenEdge       each brick's shoulder (was "Edge taper (in)")    crumble     General's amount (was "Remove bricks (fraction)")
 *   liftIn           a Wall / Brick frame's own offset (was "Level (in)")   accentLift   was "Accent level (in)"
 *   strokeLift / strokeLiftMode   the Strokes' raise and its mode (was "Raised (in, ...)" / "Raised mode")
 *   featureScope / layerScope     the card's two sections: "Feature · Bricks" over "Layer · Wall"
 *   overFeaturesBelow  the Cover row's label (Fred 2026-12-27): every feature card's, and the Anatomy / Plant panels' own
 *   surfaceFollow / surfaceTexture   a Vector / Lattice / Pixel layer's Organic <-> Flat and Texture sliders (Fred 2026-12-27)
 *   brickBoardSection / brickSeedSection   General's two Bricks sections (main/brick-tab-sections.js; advisor 2026-12-27):
 *                    was "Set & colours · every element" / "Randomness" (the leaf-veins filter's Randomness slider is its own)
 */
export const UI_LABELS = Object.freeze({
  brickHeight: 'Height (in)',
  brickTop: 'Top',
  brickTopFollow: 'Follow terrain',
  brickOverall: 'Overall %',
  brickLift: 'Lift',
  brickSoftenOutline: 'Soften outline',
  brickSmoothGround: 'Smooth ground',
  softenEdge: 'Soften edge (in)',
  crumble: 'Crumble (fraction)',
  liftIn: 'Lift (in)',
  accentLift: 'Accent lift (in)',
  strokeLift: 'Lift (in, proud of the other bricks · 0 = a plain stroke)',
  strokeLiftMode: 'Lift mode',
  featureScope: 'Feature',
  layerScope: 'Layer',
  overFeaturesBelow: 'Over features below',
  surfaceFollow: 'Organic ↔ Flat',
  surfaceTexture: 'Texture',
  surfaceSeat: 'Sits on the board', // the Easy chips that set the two sliders (seating review 2026-12-27)
  brickBoardSection: 'Set & colours · all layers',
  brickSeedSection: 'Seed',
});

/** Writes the tables' text into every [data-frame-label] / [data-ui-label] element under `root` (the page at boot). */
export function applyFrameLabels(root = typeof document !== 'undefined' ? document : null) {
  if (!root) return;
  for (const el of root.querySelectorAll('[data-frame-label]')) {
    const text = FRAME_LABELS[el.dataset.frameLabel];
    if (text) el.textContent = text;
  }
  for (const el of root.querySelectorAll('[data-ui-label]')) {
    const text = UI_LABELS[el.dataset.uiLabel];
    if (text) el.textContent = text;
  }
}
