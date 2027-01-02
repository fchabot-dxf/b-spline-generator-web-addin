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
 *   brickSmoothGround   the card's ground blend (was "Ground under it")
 *   (crumble / wallLift / softenEdge / brickSoftenOutline's rows: gone, bricks-ui-cleanup 2027-01-01)
 *   liftIn           the Brick frame's own offset (was "Level (in)"; the Wall's retired 2026-12-28)   accentLift   was "Accent level (in)"
 *   strokeLift / strokeStripes    the Brick stroke's raise (was "Raised (in, ...)", then "Lift (in, ...)") and its parallel courses
 *   unevenLengths    the Wall's / a stroke's varied brick lengths (was "Rustic")   pickAccentBricks   was "Pick bricks"
 *   featureScope / layerScope     the card's two sections: "Feature · Bricks" over "Layer · Wall"
 *   overFeaturesBelow  the Cover row's label (Fred 2026-12-27): every feature card's, and the Anatomy / Plant panels' own
 *   surfaceFollow / surfaceTexture   a Vector / Lattice / Pixel layer's Organic <-> Flat and Texture sliders (Fred 2026-12-27)
 *   brickBoardSection / brickSeedSection   General's two Bricks sections (main/brick-tab-sections.js; advisor 2026-12-27):
 *                    was "Set & colours · every element" / "Randomness" (the leaf-veins filter's Randomness slider is its own)
 *   frameBottomEdge / frameBottomEdgeOn / frameBottomEdgeOff   the Brick frame's Bottom edge row (Fred 2026-12-27, portal look)
 *   frameSillSize   its Sill size row (Fred 2026-12-31, "the sill simply needs a slider for size"); 0 = no sill (bricks-ui-cleanup
 *                    item 13, 2027-01-01: the Sills box merged in)
 *   stockBoardUnit / stockTooWide / framePieces / framePiecesBoard   T23 Goblet (the split rule): each piece's stock
 *                    board on the 2D wood frame ("3 in", "too wide") and the Frame panel's piece line ("6 pieces")
 */
export const UI_LABELS = Object.freeze({
  brickHeight: 'Height (in)',
  brickTop: 'Bricks sit', // owner 2026-12-31 renamed from 'Wall sits' (it lays the frame too); 2026-12-27: Flat tiles | Smooth | Follow terrain (core/bricks/library.js WALL_SITS)
  brickTopFlat: 'Flat tiles',
  brickTopSmooth: 'Smooth',
  brickTopFollow: 'Follow terrain',
  brickTopRound: 'Top rounding (in)', // a 'stand' board's top rounding (library.js HEIGHT_MODELS)
  brickWear: 'Wear', // the board's ONE Wear (Fred 2027-01-01: a general feature slider; editor/brick-surface-styles.js boardWearOf)
  brickOverall: 'Overall %',
  brickLift: 'Lift',
  brickSoftenOutline: 'Soften outline', // retired 2026-12-28: shown only on a saved board that has a softness
  brickSmoothGround: 'Smooth ground',
  liftIn: 'Frame lift (in)', // owner 2026-12-28 (naming): was 'Lift (in)' -- the Brick frame's own (the Wall's retired)
  accentLift: 'Accent lift (in)', // settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"): the ONE row, General
  strokeLift: 'Stroke lift (in)', // owner 2026-12-28 (naming): was 'Lift (in, proud of the other bricks · 0 = a plain stroke)'
  strokeLiftHint: '0 = a plain stroke', // under Stroke lift
  // owner 2026-12-28 (naming; was 'Rustic'): the Wall's and the stroke's brick LENGTHS varied within a course (0.6-1.4x at 1,
  // the bond kept staggered; core/bricks/library.js RUSTIC) -- lengths only since settings-overlap (Fred 2026-12-29: no height jitter)
  unevenLengths: 'Uneven lengths',
  pickAccentBricks: 'Pick accent bricks', // owner 2026-12-28 (naming; was 'Pick bricks'): the Wall tool and an Accent row's button
  strokeStripes: 'Stripes',
  featureScope: 'Feature',
  // Fred 2026-12-27 ("remove bottom edge of frame for a portal look"): the Brick frame's Bottom edge row and its two choices
  frameBottomEdge: 'Bottom edge',
  frameBottomEdgeOn: 'On',
  frameBottomEdgeOff: 'Off · portal',
  frameSillSize: 'Sill size (in)',
  // ornament-families (Fred 2026-12-31, the approved mockup; core/bricks/ornament-families.js ORNAMENT_FAMILIES / ORNAMENT_ROLES
  // name these keys): the Brick frame's Ornaments section -- one line per stone family, shown only when the frame lays it
  ornaments: 'Ornaments',
  ornamentsHint: 'A line shows only when the frame has that kind of stone.',
  ornamentBlocks: 'Blocks',
  ornamentCurve: 'Curve stones',
  ornamentBands: 'Bands',
  ornamentNone: 'None',
  ornamentFromPreset: 'From preset',
  ornamentGroupMotifs: 'Motifs',
  ornamentGroupFills: 'Fills',
  ornamentRoleCorner: 'corner stones',
  ornamentRoleChain: 'chain stones',
  ornamentRoleSpringer: 'springers',
  ornamentRoleSill: 'sills',
  ornamentRoleBlock: 'blocks',
  ornamentRoleCurveEnd: 'curve-end stones',
  ornamentRoleKeystone: 'keystone',
  ornamentRoleArchStone: 'arch stones',
  ornamentRoleBand: 'band pieces',
  ornamentRoleArchCourse: 'arch courses',
  fillScale: 'Fill scale (x)', // the unit in the label (sliderPairRow's one rule, 2027-01-01)
  fillScaleTitle: 'The fill\'s pattern size (1 = as drawn)',
  fillBorder: 'Fill border (in)',
  fillBorderTitle: 'The plain margin between the edge and the fill (0 = to the edge; empty = auto)',
  layerScope: 'Layer',
  unevenLengths: 'Uneven lengths', // Fred 2026-12-28 (was 'Rustic'); general-size 2027-01-01: General's one row (brickSettings.unevenLengths)
  layerOnly: 'this layer only', // the layer block's grey note (owner 2026-12-28, option A: next to the feature's "applies to all ...")
  overFeaturesBelow: 'Over features below',
  surfaceFollow: 'Organic ↔ Flat',
  surfaceTexture: 'Texture',
  surfaceSeat: 'Sits on the board', // the Easy chips that set the two sliders (seating review 2026-12-27)
  // the Bricks regroup (owner 2026-12-28, the audit mock's five sections; main/brick-tab-sections.js): the rows' words there
  brickSurface: 'Surface',
  brickSetRow: 'Brick type', // the set row (was the section title 'Bricks' over it)
  // the feature block's all-layer pickers (main/brick-panel.js BRICK_QUICK_SETTINGS; the regroup keeps the feature / layer split,
  // owner 2026-12-28): said so, next to each layer's own Brick type / colours / grout
  brickSetAll: 'Brick type · all layers',
  brickColourAll: 'Brick colour · all layers',
  groutColourAll: 'Grout colour · all layers',
  accentPattern: 'Raised pattern', // the Wall's accent presets (was 'Accent', under an 'Accent relief' section)
  groutWidth: 'Grout width (in)', // was 'Joint width (in)': the section is Grout
  groutDepth: 'Joint depth (in)', // owner 2026-12-28: the one joint setting (the Recessed / Flush pair retired); was 'Grout depth (in)'
  groutDepthHint: '0 = flush (for paint)', // under Joint depth: 0 = no groove, the joints shown by the grout colour
  brickBoardSection: 'Set & colours · all layers',
  brickSeedSection: 'Seed',
  stockBoardUnit: 'in',
  stockTooWide: 'too wide',
  framePieces: 'pieces',
  framePiecesBoard: 'in board',
  // PLOT features (Draw on relief, Fred 2026-12-30; main/layer-stack.js FEATURE_TYPES.plot, main/plot-controller.js): a pen
  // plot drawing on the relief, one layer per pen, never carved
  plotType: 'Plot',
  plotAddTip: 'Import a drawing (SVG) or a picture to trace: a new Plot, one layer per pen',
  plotScope: 'applies to all its pens',
  plotPreview: 'Preview',
  plotPreviewHelp: 'Draw this Plot on the relief in the 3D view and on the 2D board, each pen at its real width. It is never carved.',
  plotEditorTitle: 'Plot',
  plotFit: 'Fit to board',
  plotEditorHint: 'Drag the drawing to move it; the round knob turns it (Shift: 15° steps); a corner resizes it (fills keep their spacing in mm).',
  // a Plot's PEN settings (Fred 2026-12-30, "B: full settings"; main/plot-pen-panel.js PLOT_PEN_SETTINGS): the pen plotter's
  // own words for the toolpaths (Sketch Studio apps/penplotter active-layer-panel.js: Draw outline, Style, Pattern, None)
  plotPenGroup: 'Pen',
  plotPenColour: 'Colour',
  plotPenColourHelp: 'The ink colour: drawn in this colour in the 3D view and on the 2D board.',
  plotPenWidthHelp: 'The line width drawn in the previews. Resizing the Plot never changes it.',
  plotShowWidth: 'Show line width',
  plotShowWidthOn: 'Line width shown: tap for a hairline (thin lines, to see the paths themselves)', // the pen row's toggle
  plotShowWidthOff: 'Hairline: tap to draw the lines at their width',
  plotShapesFrom: 'Shapes from',
  plotShapesOwn: 'Its own lines',
  plotShapesFromHelp: 'The shapes this pen outlines and fills: its own lines, or another pen\'s (a fill in a second colour inside the first pen\'s shapes).',
  plotOutlineGroup: 'Outline',
  plotOutlineStyle: 'Style',
  plotFillGroup: 'Fill',
  plotFillPattern: 'Pattern',
  plotFillHelp: 'Fills the closed shapes. Made again at the Plot\'s size, so the spacing stays in mm when you resize it.',
  plotFillsLoading: 'Loading the fills…',
  plotPenPick: 'Pick one of its pen rows to set that pen.',
  // the Plot's TRACING WIDGET (Fred 2026-12-31; main/plot-trace-widget.js, its controls: core/plot/trace-pens.js TRACE_CONTROLS):
  // a picture picked in '+ Add feature' > Plot is traced into coloured shapes, one pen per colour
  plotTraceTitle: 'Trace a picture',
  plotTraceMode: 'Trace as',
  plotTraceColour: 'Colour',
  plotTraceBw: 'Black & white',
  plotTraceLine: 'Line drawing',
  plotTracePens: 'Layers',
  plotTraceTip: 'Line width (mm)',
  plotTraceFrom: 'Colours',
  plotTraceFound: 'From the picture',
  plotTraceMine: 'My pens',
  plotTraceMineNote: 'The pens you own, for every project, each with its line width. The best ones for this picture are used, up to the number of layers; the thinner ones draw the details.',
  plotTraceMineNone: 'Add the pens you own. Until then the colours come from the picture.',
  plotTraceMineAdd: 'Add a pen',
  plotTraceMineRemove: 'Remove this pen',
  plotTraceBright: 'Brightness',
  plotTraceContrast: 'Contrast',
  plotTraceMergeHint: 'Tap a colour dot to change it. Drag it onto another to merge them. The bin gives its area to the closest colours.',
  plotTraceDrop: 'Delete this colour: its area goes to the closest colours left',
  plotTraceDropped: 'Deleted, tap to bring back:',
  plotTraceUndrop: 'Bring this colour back',
  plotTraceMerged: 'merged',
  plotTraceSeparate: 'Separate',
  plotTraceFills: 'Fills',
  plotTraceTone: 'Tone',
  plotTraceDotsHead: 'Tone pens',
  plotTraceWayOff: 'Off',
  plotTraceWayDots: 'Stippling',
  plotTraceWayBenday: 'Ben-Day',
  plotTraceWayLines: 'Cross-hatching',
  plotTraceWayRounds: 'Rounds',
  plotTraceWayStrokes: 'Brush strokes',
  plotTraceWayBlotches: 'Blotches',
  plotTraceWayVeins: 'Veins',
  plotTraceRoundGap: 'Round spacing (mm)',
  plotTraceStrokeGap: 'Stroke spacing (mm)',
  plotTracePatch: 'Patch size (mm)',
  plotTraceDotGap: 'Dot spacing (mm)',
  plotTraceLineGap: 'Tightest line spacing (mm)',
  plotTraceDotAuto: 'Pick for me',
  plotTraceDotNote: 'Adds only what the fills left out. Drawn last: let the fills dry first. Tap a pen to use it or not.',
  plotTraceThreshold: 'Black from (threshold)',
  plotTraceSpecks: 'Drop small specks',
  plotTraceBits: 'Drop short bits',
  plotTraceSmooth: 'Smooth the edges',
  plotTraceSoften: 'Soften the picture first',
  plotTracePensHead: 'Layers to draw',
  plotTracePaper: 'paper',
  plotTraceNote: 'Each fill, and each tone colour, becomes one layer. The paper colour is left bare. The drawing is fitted to the board.',
  plotTraceLineNote: 'One line down the middle of each stroke: a single layer of lines, no fill. The drawing is fitted to the board.',
  plotTracePicture: 'Picture',
  plotTraceTraced: 'Traced',
  plotTraceCancel: 'Cancel',
  plotTraceAdd: 'Add to board',
  plotRetrace: 'Re-trace…',
  plotLayerGroup: 'Layer',
  plotLayerType: 'Draws',
  plotLayerNew: '+ New layer',
  plotLayerShapes: 'Shapes',
  plotLayerChange: 'Change shapes',
  plotLayerDuplicate: 'Duplicate',
  plotPickNew: 'New layer: choose its shapes',
  plotPickFor: 'Choose the shapes of',
  plotPickHint: 'Tap a shape on the board to add or remove it. A shape can be in several layers.',
  plotPickDone: 'Done',
  plotPickCancel: 'Cancel',
  plotRetraceTip: 'Open the trace window again on this Plot\'s picture, with the settings it was traced with',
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
