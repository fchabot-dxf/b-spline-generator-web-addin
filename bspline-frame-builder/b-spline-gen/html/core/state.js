import { COORD_SYSTEM } from './coords.js';
import { isDirty, markDirty, onDirtyChange } from './dirty.js';
import { dbg } from './debug.js';
import { fusDebug } from './fusion-log.js';
import { showToast } from './toast.js';
import { sessionBlobsOut, prepareSessionBlobs, sessionBlobsIn, releaseLoadedSessionBlobs, scheduleSessionBlobGc } from './blob-store.js';
import { stampTarget } from './stamp/target.js'; // a cycle by design: both only call each other at run time
import { encodeGrid, decodeGrid } from './grid-codec.js';

// Audit C4: the brick defaults' ONE source is Set 1's own declaration (library.js) -- the state
// default used to repeat it with a different grout (0.06 vs the set's 0.034, its 17% joint rule), so
// re-picking Red Brick changed the joints. Copied, never referenced (the set is frozen data).
/**
 * state.js — Application state and persistence logic.
 */

export const DEFAULT = {
    stampSmoothingRadius: 15, // px
    stampFilletPower: 2.2, // Default "In-Between" setting
    stampEdgeFilletRadius: 0, // inches
    stampDepth: 0.25,
    stampProfile: 'vbit',
    stampVBitAngle: 90,
    stampBlur: 0,
    stampTextureSuppression: 0.15,
    widthIn: 7,
    heightIn: 9,
    // STOCK DIMENSIONS' "When the size changes" (Fred 2026-12-27, core/board-scale.js): 'keep' = every piece keeps its size
    // and place in inches (what a size change always did); 'fit' = the content scales to fit, centred. A NEW board starts on
    // 'fit' (Fred 2026-12-31 "default to scale shape"; the ONE source of the default: core/board-scale.js BOARD_RESIZE_DEFAULT reads
    // it). A NEW_BOARD_ONLY_KEYS key: a board saved before has none and keeps 'keep' (MIGRATIONS 'board-resize-keep-legacy').
    // boardScaleRef = { w, h, s }: the board the content was 1:1 on and its scale now (null = 1:1 on this board).
    boardResizeMode: 'fit',
    boardScaleRef: null,
    // PLOT features (Draw on relief, Fred 2026-12-30; core/plot/plot-place.js): the layer stack's Plot rows, each a pen drawing
    // placed on the board and drawn on the relief in the 3D view and the editor, NEVER carved (no height reads it). [] = none
    // (absent on a saved board = []: it loads, lays and carves exactly as before -- tests/plot-saved-board-pin.test.js).
    plotLayers: [],
    carveZ: 1.5,
    // STOCK DIMENSIONS > Flatten above the stock top (Fred 2026-11-30, core/clip-stock-top.js): every final top height above
    // carveZ is cut to carveZ. Absent on a saved board = false = the heights exactly as before (tests/clip-stock-top.test.js).
    clipToStockTop: false,
    seed: 42,
    scale: 3.7,
    macroScale: 0.65,
    // Map Zoom (H17): a drawing-style zoom of the whole generated terrain,
    // centred on the board -- bigger value = bigger features. Implemented
    // once at terrain.js's (u,v) sampler entry so coarse shapes, fine
    // texture and detail/cluster masks all scale together; does not affect
    // stamps/sculpt/frame/edge fade/the board. 1 = today's terrain exactly.
    mapZoom: 1,
    warpIntensity: 1.0,
    symmetry: 'x',
    // Symmetry mirror-line offsets. 0 = mirror through panel center (legacy
    // behavior). Range -0.45..0.45 in normalized panel units (so ±45% of
    // the panel's width/height). Applied to both terrain folding and
    // sculpt mirroring so visual + interactive symmetry stay in sync.
    symOffsetX: 0,
    symOffsetY: 0,
    spacing: 0.05,
    // F35 item 17: opt-in adaptive DISPLAY mesh (core/preview/adaptive-mesh.js) -- `spacing` stays the
    // finest detail kept, flat areas collapse into big triangles. Preview only; Send/STEP never read it.
    adaptiveDisplay: false,
    // F35 item 16 follow-up (Fred): the single 'resolution' setting splits into Display (`spacing`,
    // above -- the live 3D preview / interactive rebuilds, unchanged) and Export (the B-spline mesh
    // actually built for Send/STEP). `sameAsDisplayResolution` defaults true so EVERY existing saved
    // session keeps today's exact behavior (Send uses whatever Display is) until Fred deliberately
    // unchecks it; `exportSpacing` only takes effect once he does. Both pick from the same
    // RESOLUTIONS list (core/state.js, below) as `spacing` always has.
    sameAsDisplayResolution: true,
    exportSpacing: 0.05,
    smoothIntensity: 0,
    smoothRadius: 1.2,
    showMesh: false,
    noiseType: 'simplex',
    // Per-filter UI tweaks: filterTweaks[filterId][paramKey] = value.
    // Session-only — defaults live in each filter's `tweaks` schema and
    // are NOT seeded here. Empty object means "use schema defaults".
    filterTweaks: {},
    // Per-filter memory of TERRAIN TEXTURE's five shared sliders (Fred 2026-12-26, "each filter dictates its slider
    // settings"; core/noise/index.js FILTER_SHARED_KEYS): filterShared[filterId] = { textureStrength, textureRelief, scale,
    // detailDensity, detailStrength } as the user left them on that filter. Written ONLY by a user pick of another filter /
    // the Edit Filter's Reset all (core/noise/tweaks-ui.js switchFilterShared / resetFilterShared); no build reads it.
    // {} = none remembered = a board saved before it (it loads as saved: a load never applies the memory).
    filterShared: {},
    // Fred 2026-11-23 ("Remove photo"): the photo's keys (photoImageDataUrl, photoEdits, photoPatternId, photoLayer,
    // photoFilterAmount, photoMirrorMode, photoOrientation, photoEdge, filterTweaks.photo) are retired -- a saved board
    // keeps them in its data and nothing reads them (main/app-init.js MIGRATIONS 'photo-removed').
    // F35 item 1: the Brick tab's own common settings (core/bricks/library.js's
    // BRICK_SETS is the declared source for defaults per set -- these are the
    // user's CURRENT overrides, shared by all three tools (Brush/Wall/Frame)).
    // grout/reliefIn start at Set 1's own declared values (library.js) so the
    // panel shows real numbers on first use, not a second, independent guess.
    brickSettings: {
      // F35 item 23: the brick SET per element (keyed by Brick tool: wall / frame / brush / raisedBrush) -- a
      // BRICK set (editor-brick-tool.js BRICK_SET_IDS); the ROCK set is never stored here, the Fieldstone pattern
      // implies it. A save from before item 23 carries one `setId` instead
      // (main/app-init.js MIGRATIONS 'brick-set-per-element' converts it).
      setIds: { wall: 1, frame: 1, brush: 1, raisedBrush: 1 },
      // brick type everywhere (Fred 2026-12-28): the Wall's type on a STONE pattern (fieldstone / coursed rubble / rough
      // ashlar), apart from setIds.wall (the bonds'); null / absent (every board saved before) = the pattern's own set
      wallStoneSetId: null,
      // Fred 2026-10-11 (per-pattern defaults: "patterns aren't all bricks"): the brick SIZE (real inches) and the
      // joint's width / depth / profile are PER ELEMENT, each null = the element's pattern's declared default
      // (core/bricks/library.js patternDefaultsOf; editor-brick-tool.js elementSize / elementGroutWidth / ...). A number
      // (a profile name) = the user's override in that element's Size & joint section. They replace the one global
      // brickLengthIn and the board-wide grout depth / profile; a saved board's own values become every element's
      // overrides on load (main/app-init.js MIGRATIONS 'brick-size-per-element'), so it lays as before.
      sizeByElement: { wall: null, frame: null, brush: null },
      grout: {},
      // advisor (Fred: rubble gets wider joints): a joint width per element; null = the pattern's default, else the set's
      groutByElement: { wall: null, frame: null, brush: null },
      groutDepthByElement: { wall: null, frame: null, brush: null },
      groutProfileByElement: { wall: null, frame: null, brush: null },
      // Fred 2026-10-11 (EDGE TAPER, core/bricks/library.js EDGE_TAPER): a shoulder width per element, in inches; null =
      // that element's set's own heightProfile.edgeRadiusIn. 3D only (the height mask); a saved board without it = null
      edgeByElement: { wall: null, frame: null, brush: null },
      // Fred 2026-10-11 (the Raised brush retired): selected bricks' own HEIGHTS, declared records re-matched to every lay --
      // [{ id, level, pick: 'points' | 'region', points | region }] (core/bricks/height-records.js). 3D only (the height mask)
      heights: [],
      // Fred 2026-10-15 (MID-COURSE BLOCKS, core/bricks/frame-blocks.js): blocks placed along the Frame's run, each a board point
      // with a stable id -- [{ id, x, y }]; the engine snaps each to the outer band's joints and lays it as a quoin
      frameBlocks: [],
      // Fred 2026-12-28 (the Remove tool; the automatic Missing bricks retired): bricks taken out by hand, declared records re-matched
      // to every lay like the heights -- [{ id, kind: 'wall' | 'frame' | 'brush', pick: 'points', points }] (core/bricks/height-records.js)
      removals: [],
      // F35 item 55: the grout's PAINT (2D + the 3D drape only; geometry, the height mask, Send and CAM never read it):
      // `color` null = none (the board shows through) or a hex; `paintInsetIn` >= 0 = each brick's painted face inset
      // from its polygon (the visible joint = joint + 2 x inset). Board-wide here; groutPaintByElement[kind] = that
      // element's own { color, paintInsetIn }, null = this one (editor-brick-tool.js groutPaintOf). A saved board
      // without the keys reads the defaults (no colour, no inset): nothing changes on load.
      groutPaint: { color: null, paintInsetIn: 0 },
      groutPaintByElement: { wall: null, frame: null, brush: null },
      // Fred 2026-10-15 (colour plan, fork 1): a NEW board opens in the Colour look (core/bricks/palette.js); a saved
      // board without the key keeps the Height look, today's view (main/app-init.js MIGRATIONS 'brick-look-mode').
      // colourByElement[kind][role] = the user's own colour, absent / null = the element's palette default.
      lookMode: 'colour',
      colourByElement: { wall: {}, frame: {}, brush: {} },
      // Brick frame redo (Fred 2026-12-26, "one kind, one height"): a NEW board lays every base brick one kind and one height
      // (no height jitter, no odd samples, no random chips -- core/bricks/library.js uniformSet); a saved board without the key
      // keeps its look (main/app-init.js MIGRATIONS 'brick-uniform-legacy' writes false)
      uniformBricks: true,
      // Brick frame redo (Fred 2026-12-26, "Share of Max Height"): raised pieces stand at Max Height (reliefIn), the rest of
      // their frame a share lower (library.js RELIEF_SHARE); a saved board keeps the +1/8 in raise (MIGRATIONS
      // 'relief-share-legacy' writes 'absolute'). brick-relief-ratio (Fred 2026-12-27, "a band no higher than 1.25x its
      // neighbour"): a NEW board lays by 'ratio' (raised / flush / recessed at 100 / 80 / 64% of Max Height, library.js
      // RELIEF_NEIGHBOUR_RATIO); a board saved on 'share' holds the key and keeps it (a load replaces brickSettings whole)
      reliefRule: 'ratio',
      // COVER (core/stamp/pass-fields.js coverOf; the card's "Over features below"): true = the bricks sit on the terrain where
      // they are laid (their joints included), hiding the features below them. Fred 2026-12-28: a NEW board's bricks start on
      // ADD -- a wall shows the drawing raised on its bricks, as before (Vector / Lattice / Pixel / Mesh stay on Cover); a saved
      // board without the key reads Add too (only === true is Cover)
      cover: false,
      reliefIn: 0.125, // the SIGNED Height: below 0 carved (bricks-ui-cleanup item 14: "Bricks are Raised | Carved" / invert went)
      // F35 item 18 (1): 'organic' = each brick's top drapes over the terrain under it (the original
      // behaviour); 'flat' = each brick is a rigid block on the least-squares plane of the terrain
      // under its footprint (core/engine/apply-stamp-layers.js). Grout stays draped in both. Fred (turn 207):
      // a NEW board starts Flat; a saved session without the key still reads as organic (only === 'flat' is
      // Flat, and the load replaces brickSettings whole), so nothing moves on load.
      // Owner 2026-12-27 ('Wall sits', core/bricks/library.js WALL_SITS): a NEW board starts Smooth -- 'flat' | 'smooth' |
      // 'organic'; a saved board keeps its own (absent = organic)
      brickTopMode: 'smooth',
      // Owner 2026-12-27 (the bricks' height model, library.js HEIGHT_MODELS): a NEW board stands its bricks and grout Height
      // above the surface, its tops rounded topRoundIn, worn wearIn (inches, never scaled by the Height); a saved board has no
      // heightModel (MIGRATIONS 'brick-height-legacy' writes 'legacy': today's maths)
      heightModel: 'stand',
      topRoundIn: 0.01,
      wearIn: 0,
      // owner 2026-12-28 (library.js SET_SHAPES): the sets' shape version -- 2 = White rocks round, Grey stone a leaning slab;
      // a saved board has none (MIGRATIONS 'set-shapes-v1' writes 1: the sets as declared)
      setShapes: 2,
      // F35 item 18 (2): the brick SURFACE STYLE, an editor/brick-surface-styles.js key ('clean' |
      // 'weathered'). Clean = the set's own declared look; a saved session without the key is Clean.
      surfaceStyle: 'clean',
      // F35 item 18: the Wear slider (0..1) of a style that declares `wear` (Weathered); 0.5 = the
      // declared default (edge wear 0.02 in, pit gain 2.5). Read by the height mask only.
      surfaceWear: 0.5,
      // F35 item 21: the fieldstone wall's share of LARGE stones, 0..1 (d3's engine option, T86 item 17).
      // A layout setting (it is in the laid key). A saved session without it reads 0.5.
      largeStones: 0.5,
      // F35 item 16 (turn 201): the RAISED BRUSH -- its strokes' Level (laid proud, default 1/16 in) and its
      // mode ('bricks' | 'grout', the Brick stroke or Grout cut tool, main/brick-panel.js BRICK_TOOLS). Brush-only: frozen per stroke.
      raisedLevelIn: 0.0625,
      raisedMode: 'bricks',
      // F35 item 16 (advisor turn 189): the Frame tool's OFFSET FROM FRAME, like the Shape Lattice's --
      // ON = the bands follow the frame's outer edge offset by `distance` (+ inward, - outward), default ON
      // at 0; OFF = free placement, the bands follow the board's own outline instead of the frame.
      // F35 item 16: LEVEL, a per-element height offset in inches (+ proud, - recessed; item 15's accent
      // level applied to a whole element), keyed by element kind (editor-brick-tool.js BRICK_KINDS). Read
      // by the height mask; in the laid key (audit v2 N6: an editor change re-lays at once, item 27). A saved
      // session without it is level 0.
      elementLevelIn: { wall: 0, frame: 0 },
      // F35 item 29 (a): RUSTIC 0..1 per element (Wall, Brush) -- how irregular a running bond is laid; read by the
      // engine once it lists 'rustic' (seat B, T86 item 22); 0 = today's clean coursing. Hidden until then.
      rusticByElement: { wall: 0, brush: 0, frame: 0 }, // + frame (Fred 2026-12-28, Uneven lengths on the Brick frame; absent = 0)
      // F35 item 15: RAISED ACCENTS on the Wall -- `preset` = an editor/brick-accents.js ACCENT_PRESETS id,
      // 'custom' (the bricks under `clicks`, wall-local board points, re-mapped after every re-lay) or
      // 'none'. 3D-only (never re-lays). A saved session without it has no accents. How far they stand: the board's ONE
      // Accent lift, accentLiftIn below (settings-overlap: an accent's own levelIn retired, MIGRATIONS 'one-accent-lift')
      accent: { preset: 'none', clicks: [] },
      // F35 item 31: the board's SAVED custom patterns ({ id, label, bond, accent, unit, level }); the browser keeps
      // its own list too (main/brick-panel.js USER_PATTERNS_KEY) -- a board's own copy wins on load
      userPatterns: [],
      // F35 item 14: the user's pick of a pattern's declared params, per pattern ({ octagon_square: { ratio: 0.58 } });
      // a pattern not listed lays with its declared defaults (library.js BRICK_PATTERNS[id].params)
      patternParams: {},
      // F35 item 13: the Wall pattern turned by this angle (WALL_ROTATIONS chips; engine rotationDeg, T86 item 29); 0 = as laid
      wallRotationDeg: 0,
      // F35 item 22 slice 2: the Area brush's width, inches (WALL_AREA_WIDTHS chips)
      wallAreaWidthIn: 1,
      // per-element accents (advisor): one per Frame band (index = the band) and the Brush element's (every stroke,
      // each on its own grid); same shape as `accent`, periodic presets + Click bricks (no custom tile)
      frameBandAccents: [],
      brushAccent: { preset: 'none', clicks: [] },
      // settings-overlap (Fred 2026-12-29, "un seul accent lift pour tout"; was the frame's frameAccentLiftIn and each accent's
      // levelIn): the ONE ACCENT LIFT, inches, signed -- how far every accent stands above its plain bricks (the frame's raised
      // pieces, a raised panel's units, the Wall's / a band's / the strokes' accent bricks). ABSENT here on purpose: absent =
      // the relief rule's own step, which follows the Height (editor-brick-tool.js accentLiftOf); the General row writes it.
      suppression: 0,
      clumping: 0.3,
      seed: 1,
      // F35 item 4: which core/bricks/library.js FRAME_PRESETS entry the
      // Frame tool bands with -- a key, not the bands array itself, so it
      // always tracks library.js's own current declaration.
      // Brick frame redo (Fred 2026-12-26): a new board starts on the picker's Plain, 1 band, Soldier. A board saved without
      // the key still lays single_soldier (editor-brick-tool.js frameBandsOf's fallback)
      frameBandPreset: 'plain_soldier_1',
      // Brick frame redo: the Frame card's "Edit bands" courses, one entry per band INDEX (frameBandPatterns' convention) --
      // a missing / 0 index = the band's own (editor-brick-tool.js frameBandRowsOf). A saved board without it: none
      frameBandRows: [],
      // Fred 2026-12-26 ("allow to change size of corner pieces"): the quoin corner stones' size, a multiple of the band
      // stack's depth; null = the preset's own (library.js FRAME_CORNER_SIZE; every quoin preset from before: 1.1 in)
      frameCornerSize: null,
      // the quoin system (Fred 2026-12-28, core/bricks/quoin-types.js): the Frame card's CORNERS pick -- null / 'none' (no corner
      // stone), a QUOIN_TYPES id, { type, ...own values } (a named type with its own size), { type: 'custom', ...params } or
      // { type: 'generated', seed, ...params } (a draw that stores its parameters: never drawn again). The engine reads it as
      // input.frame.quoin (editor-brick-tool.js frameQuoinOf). A board saved on an old quoin preset: MIGRATIONS 'quoin-picker'
      frameQuoin: null,
      // ornament-families (Fred 2026-12-31, core/bricks/ornament-families.js): the Frame card's ORNAMENTS -- one pick per stone
      // family, { blocks, curve, bands } each { motif, scale?, border? } (a motif / fill id; 'none'; Bands 'preset'); null /
      // a family absent = every piece as laid (a band's preset motif kept). The engine reads input.frame.ornaments
      frameOrnaments: null,
      // ornamental tiles (Fred 2026-12-28, core/bricks/ornaments.js): an ornament frame's style overrides -- 'rounded' / 'beveled'
      // and 'raised' / 'incised'; null (absent on a saved board) = each band's declared style, else each motif's own
      frameOrnamentProfile: null,
      frameOrnamentRelief: null,
      // Fred 2026-12-27 ("remove bottom edge of frame for a portal look"): the Brick frame's bottom edge -- false = the band ring
      // open at the board's bottom edge (editor-brick-tool.js frameBottomEdgeOf); absent (a saved board) reads true, as laid
      frameBottomEdge: true,
      // Fred 2026-12-27 ("Add sills as checkbox to portal"): a portal's sides end on a sill block (read only while the bottom
      // edge is off; editor-brick-tool.js frameSillsOf); absent reads false
      frameSills: false,
      // sill-size (Fred 2026-12-31, "the sill simply needs a slider for size, I can control that"): the Sill size, inches -- how
      // far each sill reaches up the side and across the band stack (never past the stack's depth), and the arch's sill stone's
      // height (contour-bands.js sillBlocksOf, arch-surround.js tryStack); 1.1 = the quoin unit the sill laid before
      // (contour-bands.js QUOIN_BLOCK_IN). Absent (a board saved before) = each sill's own size, as laid
      frameSillSizeIn: 1.1,
      // item 33: the Frame element's corner (editor-brick-tool.js FRAME_CORNERS id); null = the preset's own
      frameCorner: null,
      // Fred 2026-10-10: a new board's inset-window surround follows the Frame's bands + corner (editor-brick-tool.js
      // SURROUND_FOLLOW); a saved board without the key reads None (main/app-init.js 'window-surround-legacy-none')
      windowSurround: { preset: 'follow' },
      // T86 item 16e: how the Frame's corner fans end (editor-brick-tool.js FRAME_FAN_CENTRES id); null = Needle (today)
      frameFanCentre: null,
      // F35 item 7: the Wall pattern picker's own choice -- any core/bricks/library.js
      // BRICK_PATTERNS key. A key, not the pattern definition itself, same "track the current
      // declaration" convention as frameBandPreset above.
      pattern: 'stretcher',
      // F35 item 8: the per-band pattern picker's own choice, one entry per band INDEX (0 =
      // outermost, matching frameBandPreset's own declared band order) -- a missing/falsy index
      // means "use that band's own declared pattern" (frameBandPreset's own default). Keyed by
      // index rather than by preset id so an override survives switching presets where the index
      // still exists (e.g. picking band 0's pattern on three_band, then switching to
      // soldier_stretcher, keeps band 0's own override). Only course/course-alternating kinds are
      // meaningful here (main/brick-panel.js's own FRAME_BAND_PATTERN_LIST greys out the rest).
      frameBandPatterns: [],
      // Fred 2026-10-17 (seat E, via the advisor; the Greek key's tiles were too big for narrow wood frames): one
      // entry per band INDEX, same convention as frameBandPatterns above -- a missing/falsy index means "use that
      // band's own declared tileFactor" (library.js FRAME_PRESETS, 1 when absent). Only the Greek key band declares
      // one today (0.75); every other band's own tileFactor is undefined, so this array is a no-op for them. A
      // board saved before this existed has frameBandTileFactor absent entirely (a load replaces brickSettings
      // whole, never backfilled from this DEFAULT) -- app-init.js MIGRATIONS pins it to the band's own OLD size.
      frameBandTileFactor: [],
      // Fred 2026-10-17 (seat E, via the advisor, scope turn): one entry per band INDEX, same convention as
      // frameBandTileFactor above -- a missing/null index means "use that band's own declared meanderCurves"
      // (library.js FRAME_PRESETS, flat-on-arc when absent). Only the Greek key band declares one today (true). A
      // board saved before this existed has frameBandMeanderCurves absent entirely (a load replaces brickSettings
      // whole, never backfilled from this DEFAULT) -- app-init.js MIGRATIONS pins it to false, the band's own OLD
      // (flat-on-arc) behaviour.
      frameBandMeanderCurves: [],
      // F35 item 10 follow-up (Fred): the Brush tool's own settings, shown only when Brush is the
      // active tool (main/brick-panel.js). `orientation` already had real engine support
      // (core/bricks/along-path.js's own opts.orientation); `profile` ('bricks' = Stripped,
      // 'continuous') already existed as a Stripe-cycle override (editor-brick-tool.js's own
      // toBrickOpts already reads `settings.profile`) but had no direct UI control before now.
      orientation: 'stretcher',
      profile: 'bricks',
      // T86 item 7: which core/bricks/library.js BRUSH_PRESETS entry a drawn Brush stroke bands
      // with -- a key, not the bands array itself, same "track the current declaration" convention
      // as frameBandPreset above. 'stretcher_1' (a single stretcher row straddling the stroke's own
      // centreline) is the closest match to the OLD orientation-only brush's own default look, so an
      // existing saved session's brush strokes don't visibly change on load.
      brushBandPreset: 'stretcher_1',
      // Audit C6: the Stripe tool's A/B/C brick-style picks (editor-brick-tool.js BRICK_STRIPE_STYLES ids);
      // the default A/B is the old fixed cycle, so existing striped strokes look the same.
      stripeStyles: ['red_bricks', 'white_continuous', 'red_continuous'],
    },
    detailDensity: 1.0,
    // detailStrength = floor for the "empty" zones carved out by detailDensity.
    // At detailDensity = 1 it has no visible effect (no empty zones exist).
    // When detailDensity < 1 it controls how much detail residue remains inside
    // the smooth patches: 0 = fully smooth, 1 = full detail (cancels the mask).
    // Default 0.25 = subtle residue in empty zones.
    detailStrength: 0.25,
    // textureStrength (0..20, Fred 2026-11-23; up to 20x Fred 2026-11-30 -- its slider's travel, the typed field has no limit):
    // scales the whole fine texture. 1 = today's output exactly (the default; a board saved before it has no key and reads 1);
    // 0 = the same board as 'Flat (no texture)'.
    textureStrength: 1,
    // detailDensityRespectSymmetry: RETIRED into textureSymmetry (Fred 2026-12-26) -- the Detail Coverage mask follows the
    // texture's fold; the checkbox shows only on a board saved with it off (main/texture-symmetry-ui.js), which keeps it.
    detailDensityRespectSymmetry: true,
    // TERRAIN TEXTURE > Symmetry (Fred 2026-12-26, core/fold.js TEXTURE_SYMMETRY): the texture's own fold, apart from the
    // shape's P.symmetry. 'shape' = the same as the shape's (the default; absent on every board saved before reads it).
    textureSymmetry: 'shape',
    smoothRespectSymmetry: true,
    // Skeleton seed-character — shape the coarse Perlin field that drives the
    // skeleton. peakShape replaces the old hard-coded applyContrast(2.2):
    // <1 = round/blobby, =2.2 = legacy look, >2.2 = sharper peaks.
    // density (0..1) is a soft threshold gate on the coarse field; 1 = today's
    // behavior (no gating), 0 = empty plate. clustering (0..1) multiplies the
    // coarse field by a low-freq mask so peaks group into clumps; 0 = even
    // distribution, 1 = strongly clustered.
    peakShape: 2.2,
    density: 1.0,
    clustering: 0,
    // SHAPE AMOUNT (Fred 2026-12-26 / 28, with Filter Terrain: core/noise/filter-terrain.js): how much of the panel's hills
    // (the coarse field is multiplied by it, core/terrain.js Pass 2). 1 = the hills as before (absent on every board saved
    // before reads 1); 0 = no hills, the texture and its Filter Terrain alone at the valley height.
    shapeAmount: 1,
    // SEED panel — selects the underlying coarse-field generator.
    // Lives BEFORE the skeleton in the mental model: seed = raw pattern,
    // skeleton = transforms applied to it, filter = fine detail layered on top.
    // seedOffsetX/Y pan the WHOLE generated map -- coarse shapes AND fine
    // texture together, like sliding a picture under the board window (H17
    // item 2; applied at terrain.js's zu/zv sampler entry, same spot as
    // mapZoom, in "screens" = board-widths at the current zoomed size).
    // seedRotation rotates the sampling coordinates before the seed sees them.
    seedType: 'perlin',
    seedOffsetX: 0,
    seedOffsetY: 0,
    seedRotation: 0,
    // Skeleton isolation mode — when true, terrain.js bypasses the filter
    // (substitutes a flat 0.5) so the user sees only the skeleton's
    // contribution: coarse field, detail-density gate, edge fade, smoothing.
    isolateSkeleton: false,
    // TERRAIN-FLAT (Fred 2026-11-22, TERRAIN-FLAT-DESIGN.md): TERRAIN SHAPE's 'Flat (no hills)' -- no coarse layer, the board
    // a flat base at surfaceHeightIn (inches; its slider travels 0..carveZ, a typed value is kept as typed) with the texture
    // on top (core/terrain.js). Absent on a saved board = false = the hills, exactly as before (tests/terrain-flat.test.js).
    surfaceHeightIn: 0,
    shapeFlat: false,
    // TERRAIN TEXTURE > Relief (Fred 2026-11-30, core/texture-relief.js): on a Flat (no hills) board 'carved' cuts the
    // grain down from the surface height. Absent on a saved board = 'raised' = exactly as before (tests/texture-relief.test.js).
    textureRelief: 'raised',
    // TERRAIN TEXTURE > Edit Filter > Anatomy (Fred 2026-12-24, core/noise/anatomy.js): a body type shaped into any filter's
    // map, at anatomyAmount (0..2). Absent on a saved board = 'none' = the heights exactly as before (tests/anatomy.test.js).
    anatomy: 'none',
    anatomyAmount: 0.6,
    // its body sliders (Fred 2026-12-25, core/noise/anatomy.js ANATOMY_CONTROLS): Soft Tissue .. Rib Angle (the removed
    // Anatomical filter's values and ranges), Spine (Back) and the Body / Chest / Belly Offsets; absent on a saved board = these defaults = the body exactly as before
    // (MIGRATIONS 'anatomy-controls-default').
    anatomySoftTissue: 0.12,
    anatomyAbdomen: 0.10,
    anatomyRibs: 0.14,
    anatomySkinDetail: 0.06,
    anatomyRibAngle: 0,
    anatomySpine: 1,
    anatomyBodyOffset: 0,
    anatomyChestOffset: 0,
    anatomyBellyOffset: 0,
    // its "Over features below" (Fred 2026-12-27, core/noise/texture-over.js): 'cover' = the body runs over the features too,
    // 'intersect' = the features keep their clean shape and meet it where they cross. A NEW board's value only
    // (NEW_BOARD_ONLY_KEYS below; Fred 2026-12-27: new boards on it): a board saved before has no key and keeps 'cover'
    // (MIGRATIONS 'texture-over-cover' writes it)
    anatomyOver: 'intersect',
    // the PLANT panel (Fred 2026-12-26, core/noise/leaf-veins.js PLANT_TYPES / PLANT_CONTROLS; the cell rows multiply the
    // species' own levels): a board saved before has no P.plant = None, its sliders never read (MIGRATIONS 'plant-none')
    plant: 'none',
    plantAmount: 0.6,
    plantOffset: 0,
    plantMainVeinPos: 0,
    plantMainVeinAngle: 0,
    plantVeinHeight: 1,
    plantVeinWidth: 1,
    plantVeinDensity: 1,
    plantRandomness: 0.5,
    plantCellSize: 1,
    plantCellWalls: 1,
    plantFineMesh: 1,
    plantFollowFrame: false,
    plantFollowHills: false,
    plantFollowHillsAmount: 0.5,
    plantOver: 'intersect', // its "Over features below" (core/noise/texture-over.js): a NEW board's 'intersect'; saved: 'cover' (as anatomyOver)
    // TERRAIN FIT (Fred 2026-11-23, "Relief fills it"): 'fill' = the generated terrain spans 0..carveZ (core/terrain.js
    // TERRAIN_FIT_REF). A NEW board's value only (NEW_BOARD_ONLY_KEYS below): a board saved before has no key and keeps
    // 'legacy' = the old scale, which floats it about a quarter of the carve depth up (main/app-init.js MIGRATIONS 'terrain-fit-legacy').
    terrainFit: 'fill',
    // Thicken
    thickenEnabled: true,
    thickness: 0.125,
    thickenDir: 'down',
    thickenMode: 'adaptive',
    // Back: Shell / Flat (Fred 2026-11-23, the Thicken line): 'shell' = the offset shell (thickness, direction); 'flat' = the
    // body solid from the top surface down to a flat bottom at z = 0 (core/engine/build-thicken-data.js). Absent = 'shell'.
    // 'rim' (Fred 2026-12-28) = one piece: the down shell in the middle, a rimWidthIn band inside the frame outline solid down.
    backMode: 'shell',
    // Base below 0 (Fred 2026-11-24, "Extend below zero is fine"): with Back = Flat, the flat bottom at z = -flatBaseDropIn
    // (inches), a plinth under the stock bottom; the top is unchanged. Absent / 0 = the flat bottom at 0 (as before).
    flatBaseDropIn: 0,
    // Back = Rim (Fred 2026-12-28): the band inside the frame outline that drops solid to the flat bottom (inches; 3/4 in,
    // Fred's pick). Read only with Back = Rim (core/engine/build-thicken-data.js rimWidthOf): absent on every board saved
    // before = no effect on any of them.
    rimWidthIn: 0.75,
    showLeaders: true,
    includeSurface: true,
    bottomSmoothRadius: 0.3, // Hardcoded for machining consistency
    includeUnstampedSolid: false,
    thickenWireframe: false, // false → shaded solid, true → wireframe view
    flatShading: false,
    // H23 item 67: side walls (and the frame/window walls) take the artwork
    // colour wherever it reaches the board's outer edge; OFF reverts them
    // to the plain wood/heat-map look (the top surface is unaffected).
    colourEdges: true,
    // H23 item 71: "Fusion colour decal" (VIEW panel) -- on Send, an optional transparent PNG
    // of the artwork's colour layers (core/stamp/decal-png.js, item 68's own spike promoted to a
    // real module) sent alongside the payload; the add-in applies it as ONE real Fusion decal on
    // the Stamped top face, replacing any decal from a previous Send. Off by default (Fred).
    decalEnabled: false,
    // A <select> of declared choices (40/100/150), same "numeric-looking string" convention
    // `spacing` already uses -- kept a string so updateP's stringParams path (not parseFloat)
    // owns it; Number(P.decalResolution) wherever an actual numeric dpi is needed.
    decalResolution: '150',
    decalOpacity: 100, // 0..100 %
    // { [editorLayerId]: boolean } -- a layer is INCLUDED unless explicitly false (missing/true
    // both mean included, same "visible !== false" convention editor/layers.js already uses).
    // Keyed by layer id (stable across reorder/delete), not position -- see editor/layers.js.
    // Written directly (not through updateP/applyParam, like P.filterTweaks) by the per-layer
    // checkbox list; never has its own single DOM element, so the generic auto-binder skips it.
    decalLayerIds: {},
    // Sculpt state
    activeSculptLayer: null, // can be 'top', 'bot', or null
    sculptTopRadius: 2.0,
    sculptTopStrength: 0.03,  // default for draw sculpt brush
    sculptTopRespectSymmetry: true,
    sculptTopMode: 'draw',
    sculptTopNoiseScale: 10.0,
    // Sculpt Bottom (post-thicken)
    sculptBotRadius: 1.0,
    sculptBotStrength: 0.008,
    sculptBotRespectSymmetry: true,
    sculptBotMode: 'draw',
    sculptBotNoiseScale: 10.0,

    // Extra Thickness (Thin Parts)
    extraThickenThin: 0.4,
    extraThickenThinFalloff: 0.05,
    // Export Configuration
    exportOrientation: 'z-up',
    // the STL download's units (Fred 2026-11-30, core/stl-writer.js STL_UNITS: 'mm' | 'in'); a board saved before it has
    // none and reads this default, mm -- the STL is the only reader (core/engine/rebuild.js REBUILD_INERT_KEYS)
    stlUnits: 'mm',
    // Flat border (RETIRING, Fred 2026-11-25: the Flatten band replaces it; main/flatten-band-ui.js shows its slider only on a
    // board that uses it, edgeMarginIn > 0, which keeps building exactly as before -- core/terrain.js edgeFade)
    edgeMarginIn: 0,
    // the FLATTEN BAND (Fred 2026-11-25, core/flatten-band.js): a flat strip along the wood frame's outline (the board edge with
    // no frame), feathered into the terrain inside and outside. Off = absent on every board saved before = the heights bit for
    // bit as before (tests/flatten-band.test.js). bandHeightIn: the flat's height (in, from the stock bottom; the slider
    // travels 0..carveZ, a typed value is kept as typed); null = the board's fill floor until the user sets one.
    // (bandEnabled LAST: a load writes the inputs in this order, and the switch's 'change' re-syncs the band rows after.)
    bandHeightIn: null,
    bandAppliesTo: 'both',
    bandWidthIn: 0.5,
    bandInnerFeatherIn: 1,
    bandOuterFeatherIn: 0.25,
    bandStrength: 1, // 0..1: how far the band pulls toward its flat (1 = fully, as before; absent on a saved board = 1)
    bandEnabled: false,
    // FB-APP S2 (F6): the persisted frame record (core/frame-record.js).
    // null = no frame (Fred, Q2); every read goes through normalizeFrameRecord.
    frame: null,
    // Send targets (seat A 2026-10-14): this project's board in Fusion (main/send-targets.js mints it at a Send; a
    // replace targets the board component tagged with it). null = none yet; a New project / Save As copy drops it.
    boardId: null,
    // Vector Stamping (Multi-Layer Support)
    // SE4c: .svg/.mask retired from this shape — content lives only on
    // P.editorSvg / editor._layers[i]._mask now (SE4-MIRROR-RETIREMENT-
    // DESIGN.md). These are tooling only.
    stampLayers: [
        { id: 'layer0', name: 'Layer 1', depth: 0.25, profile: 'vbit', angle: 90, blur: 0, enabled: true, smoothing: 15, suppression: 0.15, edgeFilletRadius: 0, filletPower: 2.2,
          tx: 0, ty: 0, rotation: 0, scale: 1, mirrorX: false, mirrorY: false },
        { id: 'layer1', name: 'Layer 2', depth: -0.5, profile: 'ballnose', angle: 90, blur: 0, enabled: false, smoothing: 10, suppression: 0.1, edgeFilletRadius: 0, filletPower: 2.2,
          tx: 0, ty: 0, rotation: 0, scale: 1, mirrorX: false, mirrorY: false },
        { id: 'layer2', name: 'Layer 3', depth: 0.75, profile: 'flat', angle: 90, blur: 0, enabled: false, smoothing: 5, suppression: 0.05, edgeFilletRadius: 0, filletPower: 2.2,
          tx: 0, ty: 0, rotation: 0, scale: 1, mirrorX: false, mirrorY: false }
    ],
    activeLayerIdx: 0,
    thickenYellowOffset: 0.01,
    // Step 3 of the stamp-layer → editor-layer unification: the SVG
    // editor's full document. Each editor layer carries its own CNC
    // tooling (see TOOLING_DEFAULTS in editor/layers.js). Replaces the
    // old per-stamp-layer content field, retired in SE4c. Saved to
    // localStorage on every editor change so reload restores the
    // in-flight drawing.
    editorSvg: null,
    // the JOB TIMELINE (Fred 2026-10-14, core/job-timeline.js): the order the job's steps are cut / poured in (step ids)
    // and the playhead. null = not decided yet: the 'job-timeline' migration (main/app-init.js) gives the default order.
    jobTimeline: null,
    // the STL STAMPS (STL-RELIEF-DESIGN.md): one self-contained record per STL (core/stl/layer.js STL_LAYER_DEFAULTS), saved with
    // the project. [] = none = the board lays exactly as before (tests/stl-layers-absent.test.js).
    stlLayers: [],
    // Fred 2026-11-22: fit a NEWLY added Mesh's Depth to the carve depth (main/stl-panel.js addStlFromSoup). On for a NEW board
    // (Fred 2026-12-27: a fresh Mesh stood 2.08 in on a 1.5 in board); a NEW_BOARD_ONLY_KEYS key: a board saved before has none
    // and keeps off (main/app-init.js MIGRATIONS 'stl-fit-on-insert-legacy'). Never read by a build (REBUILD_INERT_KEYS).
    stlFitOnInsert: true,
    // the HEIGHT PATCHES (HEIGHT-PAINTER-DESIGN.md): one self-contained record per painted patch (core/height/layer.js
    // HEIGHT_LAYER_DEFAULTS), its raster stored encoded, saved with the project. [] = none = the board lays exactly as
    // before (tests/height-layers-absent.test.js).
    heightLayers: [],
    // the LAYER STACK's order (Fred 2026-11-23, core/stamp/order.js): null = today's stamp order (every board saved before
    // the stack, and one never reordered: the passes are not sorted at all). An array of stack keys once the user drags a
    // layer to a new place in the main panel's stack (main/layer-stack.js). A load of a board without it reads null.
    layerOrder: null,
};

/** Keys whose DEFAULT is a NEW board's value only (AGENTS.md rule 3): a saved board that lacks one never takes it -- its
 *  loaders (loadLastSession below, main/snapshot-manager.js applySnapshot 'load') leave the key ABSENT and main/app-init.js
 *  MIGRATIONS writes the board's legacy value; a New project (main/cloud-project-manager.js newProject) takes DEFAULT's. */
export const NEW_BOARD_ONLY_KEYS = Object.freeze(['terrainFit', 'anatomyOver', 'plantOver', 'stlFitOnInsert', 'boardResizeMode']); // + the textures' Over (Fred 2026-12-27: new boards on Intersect) + a new Mesh fits the carve depth (mesh-ux)

// DEEP copy of DEFAULT's object / array values (all JSON-safe: filterTweaks, filterShared, brickSettings, decalLayerIds, the
// layer lists): a shallow spread made P.brickSettings the SAME object as DEFAULT.brickSettings, so an edit of the fresh board
// wrote through into DEFAULT (panel Reset "reset" to the edited value; a loaded older board's missing key took it).
export let P = Object.fromEntries(Object.entries(DEFAULT).map(([k, v]) => [k, v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v]));

// For params whose <input> element id differs from the param name itself.
// (`thickness` lives in `thickenOffset` after the Apr 2026 UI rename.)
// Both bindControls and syncUItoParam consult this map before falling back
// to `getElementById(paramName)`.
export const INPUT_PAIRS = {
    thickness: 'thickenOffset',
    // F15: the "Strength / Hardness" inputs were renamed by the CAD restyle (5842d90) and left unbound since.
    sculptTopStrength: 'sculptTopHardness',
    sculptBotStrength: 'sculptBotHardness',
};

export const SLIDER_PAIRS = {
    scale: 'scaleSlider',
    // H16 item 5: back after H15 removed it with the whole Seed panel --
    // the control returns (now in Filter's "Map" group), the P key never left.
    macroScale: 'macroSlider',
    // H17 item 1: new -- Filter's "Map" group.
    mapZoom: 'mapZoomSlider',
    carveZ: 'carveZSlider',
    smoothIntensity: 'smoothIntensitySlider',
    smoothRadius: 'smoothRadiusSlider',
    detailDensity: 'detailDensitySlider',
    detailStrength: 'detailStrengthSlider',
    anatomyAmount: 'anatomyAmountSlider', // TERRAIN TEXTURE > Edit Filter > Anatomy's Amount
    // its body sliders: rows main/anatomy-ui.js builds from core/noise/anatomy.js ANATOMY_CONTROLS (tests/anatomy-ui.test.js: one pair each)
    anatomySoftTissue: 'anatomySoftTissueSlider',
    anatomyAbdomen: 'anatomyAbdomenSlider',
    anatomyRibs: 'anatomyRibsSlider',
    anatomySkinDetail: 'anatomySkinDetailSlider',
    anatomyRibAngle: 'anatomyRibAngleSlider',
    anatomySpine: 'anatomySpineSlider',
    anatomyBodyOffset: 'anatomyBodyOffsetSlider',
    anatomyChestOffset: 'anatomyChestOffsetSlider',
    anatomyBellyOffset: 'anatomyBellyOffsetSlider',
    // the plant styles' sliders (core/noise/leaf-veins.js PLANT_CONTROLS; the two toggles are checkboxes: no pair)
    plantOffset: 'plantOffsetSlider',
    plantMainVeinPos: 'plantMainVeinPosSlider',
    plantMainVeinAngle: 'plantMainVeinAngleSlider',
    plantVeinHeight: 'plantVeinHeightSlider',
    plantVeinWidth: 'plantVeinWidthSlider',
    plantVeinDensity: 'plantVeinDensitySlider',
    plantRandomness: 'plantRandomnessSlider',
    plantCellSize: 'plantCellSizeSlider',
    plantCellWalls: 'plantCellWallsSlider',
    plantFineMesh: 'plantFineMeshSlider',
    plantAmount: 'plantAmountSlider',
    plantFollowHillsAmount: 'plantFollowHillsAmountSlider',
    textureStrength: 'textureStrengthSlider',
    peakShape: 'peakShapeSlider',
    density: 'densitySlider',
    clustering: 'clusteringSlider',
    shapeAmount: 'shapeAmountSlider',
    surfaceHeightIn: 'surfaceHeightInSlider', // TERRAIN-FLAT: TERRAIN SHAPE's surface height (travel 0..carveZ, main/terrain-shape-flat.js)
    // H19 item 1: seedOffsetX/Y are plain steppers now (no slider to pair
    // with) -- picked up automatically by the generic Object.keys(P)
    // binder above, same as widthIn/heightIn.
    symOffsetX: 'symOffsetXSlider',
    symOffsetY: 'symOffsetYSlider',
    thickness: 'thickenOffsetSlider',
    flatBaseDropIn: 'flatBaseDropInSlider', // Back = Flat: Base below 0 (in)
    rimWidthIn: 'rimWidthInSlider', // Back = Rim: Rim width (in)
    warpIntensity: 'warpIntensitySlider',
    sculptTopRadius: 'sculptTopRadiusSlider',
    sculptTopStrength: 'sculptTopHardnessSlider',
    sculptBotRadius: 'sculptBotRadiusSlider',
    sculptBotStrength: 'sculptBotHardnessSlider',
    sculptTopNoiseScale: 'sculptTopNoiseScaleSlider',
    sculptBotNoiseScale: 'sculptBotNoiseScaleSlider',
    edgeMarginIn: 'edgeMarginInSlider',
    bandHeightIn: 'bandHeightInSlider', // FLATTEN BAND (main/flatten-band-ui.js: the height's travel 0..carveZ)
    bandWidthIn: 'bandWidthInSlider',
    bandInnerFeatherIn: 'bandInnerFeatherInSlider',
    bandOuterFeatherIn: 'bandOuterFeatherInSlider',
    bandStrength: 'bandStrengthSlider',
    extraThickenThin: 'extraThickenThinSlider',
    extraThickenThinFalloff: 'extraThickenThinFalloffSlider',
    thickenYellowOffset: 'thickenYellowOffsetSlider',
    stampDepth: 'stampDepthSlider',
    stampBlur: 'stampBlurSlider',
    stampSmoothingRadius: 'stampSmoothingRadiusSlider',
    stampEdgeFilletRadius: 'stampEdgeFilletRadiusSlider',
    stampFilletPower: 'stampFilletPowerSlider',
};

// Masonry/Masonry max (F35 item 16 follow-up): from the measured resolution x brick-size grid
// (shots/seatC/resolution_scale_grid.png) -- 0.015in and 0.011in, fine enough to carve grout
// joints cleanly for bricks <= 1.5in (see main/brick-panel.js's updateSpacingHint), at a real,
// measured rebuild cost (3.8s / 8.2s on the app's own default 7x9 board) too slow for the live
// Display preview to default to, but fine for an Export-only build the user explicitly opts into.
export const RESOLUTIONS = [
    { name: 'Coarse', val: 1.0 },
    { name: 'Standard', val: 0.6 },
    { name: 'Fine', val: 0.4 },
    { name: 'Detail', val: 0.25 },
    { name: 'Ultra', val: 0.15 },
    { name: 'Super Ultra', val: 0.1 },
    { name: 'Mega Ultra', val: 0.05 },
    { name: 'Ultimate', val: 0.03 },
    { name: 'Extreme', val: 0.02 },
    { name: 'Masonry', val: 0.015 },
    { name: 'Masonry max', val: 0.011 },
    { name: 'Masonry ultra', val: 0.008 },
];

/** The ONE place Display vs Export resolution is resolved -- `P.spacing`/`P.exportSpacing` are
 *  both stored as strings (updateP's own stringParams coercion), so this always returns a real
 *  Number, safe for both arithmetic and strict equality against RESOLUTIONS' own numeric `val`s. */
export function effectiveExportSpacing() {
    return Number(P.sameAsDisplayResolution ? P.spacing : P.exportSpacing);
}

export let preDelta = null;
export let postDelta = null;
export let lastResult = null;
export let isFusionMode = false;
export let lastNx = 0, lastNz = 0;
export let suppressionMask = null;
export let extraThickenThinMask = null;

/**
 * Pre-stroke cache used to fast-path rebuild() during sculpt drags.
 * null when no stroke is in progress.  When non-null:
 *   {
 *     layer: 'top' | 'bot',
 *     baseStamped: Float32Array,   // heights with all stamps applied but WITHOUT preDelta
 *     baseHeights: Float32Array,   // pure B-spline heights (no preDelta, no stamps)
 *     thickenData:  object | null, // frozen thicken result reused for the duration of the stroke
 *     nx, nz:       number,
 *   }
 */
export let strokeCache = null;

export function setPreDelta(val) { preDelta = val; }
export function setPostDelta(val) { postDelta = val; }
/** A completed 3D rebuild's count (setLastResult): the brick matrix waits on it instead of a time window (advisor: under
 *  a loaded --parallel gate the rebuild can start after any fixed window). Read-only for everyone else. */
export let lastResultGeneration = 0;
/** Item 69 (seat E, measured: blur 4 -> 0, V-bit 120 -> 90 after a reload): a sidebar write to an editor layer's
 *  tooling field goes through the editor's own change pipeline ('tooling' = serialize + persist, app-init.js
 *  CHANGE_PIPELINE) so the saved drawing's layer roster holds it -- the layer is the one store (the mask reads it);
 *  P.stamp* stays its mirror (still read as a fallback: stamp-mask-manager.js, rebuild.js). Coalesced per frame by
 *  the editor's _notifyChange. */
export function layerToolingChanged() {
    const ed = typeof window !== 'undefined' ? window.svgEditor : null;
    if (ed && typeof ed._notifyChange === 'function') ed._notifyChange('tooling');
}
export function setLastResult(val) { lastResult = val; lastResultGeneration++; }
/** Item 37: the page-load restore's declared end -- the boot build owner's (app-init.js bootBuildOwner) build has
 *  landed. `generation` is lastResultGeneration at that moment. Probes and the brick matrix wait on `complete` after a
 *  reload instead of a quiet window (a quiet window read the old boot build's unmasked surface as final). */
export const bootRestore = { complete: false, generation: null };
export function markBootRestoreComplete() { bootRestore.complete = true; bootRestore.generation = lastResultGeneration; }
export function setIsFusionMode(val) { isFusionMode = val; }
export function setLastGridSize(nx, nz) { lastNx = nx; lastNz = nz; }
export function setStrokeCache(val) { strokeCache = val; }

export function setStampLayerEnabled(idx, enabled) {
    if (P.stampLayers[idx]) {
        P.stampLayers[idx].enabled = !!enabled;
    }
}

export function setSuppressionMask(val) { suppressionMask = val; }

export function setExtraThickenThinMask(val) { 
    extraThickenThinMask = val;
    window.extraThickenThinMask = val;
}

/** P as it must be persisted or snapshotted. SE4c: stampLayers no longer carries a mask
 *  (Float32Array content lives only on editor._layers[i]._mask now), so this is identity on
 *  layers — kept as the one declared serializer so saveLastSession, history.takeSnapshot and
 *  the Project Manager still all go through here, in case a future field needs stripping again. */
export function persistableP(p = P) {
    return { ...p, stampLayers: (p.stampLayers || []).map((L) => ({ ...L })) };
}

/** SESSION_SAVE (seat A 2026-10-11, advisor's pick; matrix blind row "Surface: photo layer Filter shows through drag",
 *  58 ms frozen: updateP saved the WHOLE session -- the photo's data URL, the sculpt deltas, a JSON.stringify and a
 *  localStorage write -- on every slider input tick). A per-input write asks for a save (scheduleSessionSave): ONE
 *  trailing save after `trailingMs` of quiet. saveLastSession() still writes at once (a discrete action) and takes a
 *  pending save with it; flushSessionSave() writes a pending one now -- leaving or hiding the page, and before Save,
 *  Send, a project load / New, so a reload never misses the last edit. */
export const SESSION_SAVE = Object.freeze({ trailingMs: 250 });
let _sessionSaveTimer = null;
export function scheduleSessionSave() {
    if (_sessionSaveTimer) clearTimeout(_sessionSaveTimer);
    _sessionSaveTimer = setTimeout(() => { _sessionSaveTimer = null; saveLastSession(); }, SESSION_SAVE.trailingMs);
}
export function flushSessionSave() { if (_sessionSaveTimer) saveLastSession(); }
export const sessionSavePending = () => _sessionSaveTimer !== null;

/** MESH-SAVE-IDB: what the user sees, ONCE a page, when the browser copy could not be written (detection only, nothing blocks). */
export const SESSION_TOO_BIG_MESSAGE = "This board is too big to keep in the browser. Save it to Projects or download it so you don't lose changes.";
let _tooBigShown = false;
/** Tests only: a fresh page (the message may show again). */
export function _resetSessionTooBigForTests() { _tooBigShown = false; _unreadShown = false; _holdStoredCopy = false; }
/** MESH-SAVE-IDB boot time limit: the saved copy refers to blobs the browser's storage could not give back (detection only). */
export const SESSION_UNREAD_MESSAGE = "Some saved Meshes or Pixel images could not be read from the browser's storage. Reload to try again, or open the project from Projects.";
let _unreadShown = false;
let _sessionRestoring = false; // the boot restore is reading the session's blobs back: a save now would write the default board over it
// IndexedDB did not answer (or failed) for blobs the stored copy refers to: that copy is kept as it is for the rest of this page
// (no save writes over it), so a reload can still read them back. Blobs that IndexedDB answered are simply absent don't hold it.
let _holdStoredCopy = false;
const SESSION_KEY = 'splineGenLastSession';
const _readStoredSessionP = () => { try { const raw = localStorage.getItem(SESSION_KEY); return raw ? (JSON.parse(raw) || {}).P : null; } catch (_) { return null; } };

export function saveLastSession() {
    if (_sessionSaveTimer) { clearTimeout(_sessionSaveTimer); _sessionSaveTimer = null; }
    if (_sessionRestoring || _holdStoredCopy) return;
    let waiting = false;
    try {
        // Convert all geometry points in P to physical units if present
        const P_physical = { ...P };
        if (P_physical.points && Array.isArray(P_physical.points)) {
            P_physical.points = P_physical.points.map(pt => {
                const phys = COORD_SYSTEM.toPhysical(pt[0], pt[1]);
                return [phys.x, phys.y];
            });
        }
        // SE4c: stampLayers no longer carries a mask Float32Array to strip
        // (content lives on editor._layers[i]._mask, never serialized here).
        // persistableP() is kept as the one declared serializer regardless.
        const P_persistable = persistableP(P_physical);
        // MESH-SAVE-IDB: each stored Mesh / height raster IndexedDB holds is a `{ ref: h }` here (core/blob-store.js); one
        // not written yet stays inline and its write lands a save again (then as a ref)
        const out = sessionBlobsOut(P_persistable, scheduleSessionSave);
        waiting = out.waiting;
        const session = {
            P: out.p,
            preDelta: encodeGrid(preDelta), // core/grid-codec.js: the one stored form of a big Float32 grid
            postDelta: encodeGrid(postDelta),
            extraThickenThinMask: encodeGrid(extraThickenThinMask),
        };
        // Save audit #4: whether the session had unsaved changes survives a reload with it
        session.dirty = isDirty();
        // too big for the browser's storage: setItem throws and the PREVIOUS copy stays (item 74a, advisor: removing
        // it turned one failed save into a reload that lost the whole board) -- a reload restores the last one that fit
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        // The session JSON in the Fusion log is debug-level (H23 item 93: ~290 KB a save rotated the log twice a load)
        fusDebug(JSON.stringify(session));
        scheduleSessionBlobGc(_readStoredSessionP, () => persistableP());
    } catch (e) {
        console.warn('saveLastSession failed:', e);
        // a blob write in flight saves again when it lands (then smaller): only a save nothing will retry is reported
        if (!waiting && !_tooBigShown) { _tooBigShown = true; showToast(SESSION_TOO_BIG_MESSAGE, 'warn'); }
    }
}

/** MESH-SAVE-IDB: boot, BEFORE loadLastSession -- read back the blobs the stored session refers to (IndexedDB is async; the
 *  restore itself stays synchronous). Resolves at once for a session without refs (an old inline one, or no Mesh). */
export async function prepareLastSession() {
    let raw = null;
    try { raw = localStorage.getItem(SESSION_KEY); } catch (_) { return; }
    if (!raw || raw.indexOf('"ref":') < 0) return;
    let sess = null;
    try { sess = JSON.parse(raw); } catch (_) { return; }
    if (!sess || !sess.P) return;
    _sessionRestoring = true;
    let r = null;
    try { r = await prepareSessionBlobs(sess.P); } catch (e) { console.warn('prepareLastSession failed:', e); } finally { _sessionRestoring = false; }
    if (r && r.unreadable) _holdStoredCopy = true;
    if (r && r.missing && !_unreadShown) { _unreadShown = true; showToast(SESSION_UNREAD_MESSAGE, 'warn'); }
}

// A completed save/load (markClean) must leave the STORED session reading clean too, or a reload (or the browser dropping
// the tab) revives "unsaved changes" that were already saved. Rewrites only the stored dirty flag, never the board.
let _wasDirty = false;
onDirtyChange((d) => {
    if (_wasDirty && !d) {
        try {
            const raw = localStorage.getItem('splineGenLastSession');
            if (raw) { const sess = JSON.parse(raw); if (sess && sess.dirty) { sess.dirty = false; localStorage.setItem('splineGenLastSession', JSON.stringify(sess)); } }
        } catch (e) { console.warn('session clean flag failed:', e); }
    }
    _wasDirty = d;
});

export function loadLastSession() {
    try {
        const raw = localStorage.getItem('splineGenLastSession');
        if (!raw) return false;
        const sess = JSON.parse(raw);
        if (!sess || !sess.P) return false;
        sess.P = sessionBlobsIn(sess.P); // MESH-SAVE-IDB: each `{ ref }` back to the blob prepareLastSession read
        releaseLoadedSessionBlobs();

        Object.keys(sess.P).forEach(k => {
            if (k in P && k !== 'showMesh' && k !== 'activeSculptLayer') { // Fred: Sculpt never active on open
                let val = sess.P[k];
                // Convert points from physical to UI units if present
                if (k === 'points' && Array.isArray(val)) {
                    val = val.map(pt => {
                        const ui = COORD_SYSTEM.toUI(pt[0], pt[1]);
                        dbg('COORD_STD', `loadLastSession: Physical (${pt[0]},${pt[1]}) -> UI (${ui.x},${ui.y})`);
                        return [ui.x, ui.y];
                    });
                }
                if (typeof val === 'number' && isNaN(val)) return;
                if (val === null || val === undefined) return;
                P[k] = val;
            }
        });
        // a session saved before a new-board-only key: absent, never the new board's default (MIGRATIONS writes its value)
        for (const k of NEW_BOARD_ONLY_KEYS) if (!(k in sess.P)) delete P[k];

        // Safeguard critical dimensions
        if (isNaN(P.widthIn) || P.widthIn <= 0) P.widthIn = DEFAULT.widthIn;
        if (isNaN(P.heightIn) || P.heightIn <= 0) P.heightIn = DEFAULT.heightIn;
        if (isNaN(P.spacing) || P.spacing <= 0) P.spacing = DEFAULT.spacing;
        if (isNaN(P.exportSpacing) || P.exportSpacing <= 0) P.exportSpacing = DEFAULT.exportSpacing;

        // decoded first: a stored grid this build cannot read leaves the live board untouched (the catch below)
        const dPre = decodeGrid(sess.preDelta), dPost = decodeGrid(sess.postDelta), dMask = decodeGrid(sess.extraThickenThinMask);
        if (dPre) preDelta = dPre;
        if (dPost) postDelta = dPost;
        if (dMask) {
            extraThickenThinMask = dMask;
            window.extraThickenThinMask = extraThickenThinMask;
        }
        if (sess.dirty) markDirty();
        return true;
    } catch (e) {
        console.warn('loadLastSession failed:', e);
        return false;
    }
}

export function updateP(key, value) {
    if (typeof value === 'number' && isNaN(value)) return;

    const stringParams = ['terrainFit', 'backMode', 'bandAppliesTo', 'textureRelief', 'anatomy', 'plant', 'anatomyOver', 'plantOver', 'symmetry', 'textureSymmetry', 'thickenDir', 'thickenMode', 'spacing', 'exportSpacing', 'exportOrientation', 'stlUnits', 'noiseType', 'seedType', 'stampProfile', 'sculptTopMode', 'sculptBotMode', 'activeSculptLayer', 'decalResolution', 'boardResizeMode'];
    const boolParams = [
        'showMesh', 'thickenEnabled', 'showLeaders', 'includeSurface',
        'sculptTopRespectSymmetry', 'sculptBotRespectSymmetry',
        'detailDensityRespectSymmetry', 'smoothRespectSymmetry',
        'isolateSkeleton', 'shapeFlat', 'bandEnabled', 'clipToStockTop',
        'includeUnstampedSolid', 'thickenWireframe', 'flatShading', 'colourEdges', 'decalEnabled', 'adaptiveDisplay',
        'sameAsDisplayResolution', 'plantFollowFrame', 'plantFollowHills',
    ];

    if (key === 'widthIn' || key === 'heightIn') {
        value = Math.max(0.1, parseFloat(value));
    }
    
    // Safety Floor: Prevent critical parameters from becoming 0
    if (key === 'carveZ' || key === 'macroScale' || key === 'scale' || key === 'mapZoom') {
        value = Math.max(0.001, parseFloat(value));
    }
    if (key === 'peakShape') {
        // applyContrast does pow(|x|, 1/strength); strength→0 = divide-by-zero.
        value = Math.max(0.1, parseFloat(value));
    }
    if (key === 'stampVBitAngle') {
        // vSlope = 1/tan(angle/2). Angle→0 → Infinity, angle→180 → 0.
        // Clamp to a sane working range so the rasterizer can't divide by
        // zero or produce a zero-slope (invisible) profile.
        value = Math.max(10, Math.min(170, parseFloat(value) || 90));
    }

    if (value === null && DEFAULT[key] === null) {
        // a number whose default is "not set" (null: e.g. the Flatten band's bandHeightIn = the board's fill floor) can be
        // put back to not set (main/panel-reset.js) -- parseFloat(null) would store NaN. A string param whose default is null
        // (activeSculptLayer) too: String(null) = 'null' is truthy, so Sculpt could never be turned off (owner 2026-12-26)
        P[key] = null;
    } else if (stringParams.includes(key)) {
        P[key] = String(value);
    } else if (boolParams.includes(key)) {
        P[key] = !!value;
    } else {
        P[key] = parseFloat(value);
    }

    // v38: Sync global 'active' param back into its layer-specific config
    const layerSpecific = {
        'stampDepth': 'depth',
        'stampProfile': 'profile',
        'stampVBitAngle': 'angle',
        'stampBlur': 'blur',
        'stampSmoothingRadius': 'smoothing',
        'stampTextureSuppression': 'suppression',
        'stampEdgeFilletRadius': 'edgeFilletRadius',
        'stampFilletPower': 'filletPower'
    };
    // SE5a: editor._layers is the single tooling store now — write it
    // unconditionally, no P.stampLayers gate. Matches bindLayerOnlyNumber's
    // already-correct pattern (main/stamp/_dom-binders.js), which never had
    // this gate and already writes past layer 3. Position-based mapping
    // until each stamp pass formally points at an editor layer id.
    // DRAW-STAMP U: through the ONE stamp target (core/stamp/target.js) -- the selected editor layer, as before
    if (layerSpecific[key]) {
        try {
            const target = stampTarget();
            if (target.editorLayer) target.set(layerSpecific[key], P[key]);
        } catch (_) { /* defensive: state.js must not crash on editor access */ }
    }

    scheduleSessionSave(); // a slider drag writes P on every tick: one trailing session save (SESSION_SAVE)
}
