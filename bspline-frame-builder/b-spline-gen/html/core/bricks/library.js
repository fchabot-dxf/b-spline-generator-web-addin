import { TILE_PARAMS } from './layouts/tiles.js'; // F35 item 14: the tile patterns' declared params
/**
 * core/bricks/library.js — PORTABLE declared data (see rng.js's own header for the portability
 * rule). No logic here beyond trivial lookups -- the piece catalogue and the brick-sample sets,
 * as DATA, so the engine never hand-rolls what should be declared.
 *
 * H23 item 72: piece catalogue read directly off shots/advisor/brick_piece_catalog.png's own
 * labels (A1-A6 = 2-brick groups, B1-B9 = 3-brick groups; "shift"/"stair"/"zigzag" fractions are
 * the catalogue's own words). `offsets` is ABSOLUTE position (in brick-length fractions) of each
 * member brick relative to the piece's own anchor brick (brick 0, always offsets[0]=0) -- e.g. a
 * "zigzag 1/4" step sequence [+1/4,-1/4] becomes the absolute list [0, 1/4, 0].
 * `enabled` is a per-piece declared flag (Fred is still picking which pieces to keep; all start
 * enabled so nothing is silently excluded before he decides).
 */
export const PIECE_CATALOGUE = Object.freeze([
  // -- trivial: a piece can also be just one brick (no grouping at all) --
  { id: 'single', bricks: 1, offsets: [0], enabled: true },

  // -- A: 2-brick groups --
  { id: 'A1', bricks: 2, offsets: [0, 0], enabled: true },         // shift 0
  { id: 'A2', bricks: 2, offsets: [0, 1 / 6], enabled: true },     // shift 1/6
  { id: 'A3', bricks: 2, offsets: [0, 1 / 4], enabled: true },     // shift 1/4
  { id: 'A4', bricks: 2, offsets: [0, 1 / 3], enabled: true },     // shift 1/3
  { id: 'A5', bricks: 2, offsets: [0, 1 / 2], enabled: true },     // shift 1/2 (standard running bond)
  { id: 'A6', bricks: 2, offsets: [0, 2 / 3], enabled: true },     // shift 2/3

  // -- B: 3-brick groups --
  { id: 'B1', bricks: 3, offsets: [0, 1 / 4, 1 / 2], enabled: true },        // stair 1/4
  { id: 'B2', bricks: 3, offsets: [0, 1 / 3, 2 / 3], enabled: true },        // stair 1/3
  { id: 'B3', bricks: 3, offsets: [0, 1 / 2, 1], enabled: true },            // stair 1/2
  { id: 'B4', bricks: 3, offsets: [0, 1 / 4, 0], enabled: true },            // zigzag 1/4
  { id: 'B5', bricks: 3, offsets: [0, 1 / 3, 0], enabled: true },            // zigzag 1/3
  { id: 'B6', bricks: 3, offsets: [0, 1 / 2, 0], enabled: true },            // zigzag 1/2
  { id: 'B7', bricks: 3, offsets: [0, 1 / 2, 1 / 4], enabled: true },        // out 1/2, back 1/4
  { id: 'B8', bricks: 3, offsets: [0, 1 / 6, 1 / 2], enabled: true },        // stair 1/6 then 1/3
  { id: 'B9', bricks: 3, offsets: [0, 0, 1 / 2], enabled: true },            // pair + shifted 1/2
]);

/**
 * H23 item 74/76 (Fred via advisor): "add half bricks in voids... No arbitrary cut sizes." Where a
 * course's own run doesn't divide evenly into whole pieces (against the board outline, a frame's
 * inner contour, a window, a scissors cut, OR simply a declared corner), the FINAL piece is one of
 * these declared fractions of the set's own brickLengthIn/brickHeightIn (whichever is the pitch
 * axis) -- never an arbitrary leftover length. Descending order (along-path.js's own scheduler
 * tries the biggest fraction first, matching "mostly whole bricks, minimal small cuts"). A
 * genuinely non-square edge (an angled outline side, a curve, a tapered template) still cuts that
 * chosen-fraction piece on the DIAGONAL via the SAME mitre-line clip every corner already uses
 * ("like the corner mitres") -- the fraction controls the piece's own SIZE/position, the clip
 * controls its exact final SHAPE; the two are independent.
 *
 * H23 item 76 (advisor's own FINAL piece set, superseding item 74's own [1,2/3,1/2,1/3]):
 * "declared PIECES = whole, 3/4 bat, 1/2 bat, 1/4 bat (straight fills; DROP the thirds)..." -- these
 * 4 are the STRAIGHT (along-path, along-arc) fill fractions. The OTHER 4 approved pieces (queen
 * closer, mitred 3/4, mitred 1/2, king closer) are CORNER-specific, declared separately in
 * CORNER_PIECES below (a queen closer/king closer aren't plain length fractions -- they have their
 * own distinct shape: a queen closer is whole-length-but-half-height, a king closer is a whole
 * brick with one corner cut diagonally).
 */
export const FILL_FRACTIONS = Object.freeze([1, 3 / 4, 1 / 2, 1 / 4]);

/** The quarter-brick floor: a leftover piece smaller than this fraction of one brick (or, for fieldstone, of its
 *  smallest tier's grout-free stone) is not laid -- it reads as a slightly wider joint. ONE declaration (T86 item
 *  28, advisor): layouts/bond.js (a course's leftover top strip), layouts/fieldstone.js (the smallest stone),
 *  fill-shape.js (a wall piece cut by a brush stroke) and contour-bands.js (a band piece cut to the board) read it. */
export const MIN_PIECE_FRACTION = 0.25;
/** Fred 2026-12-27 ("Draw should cut bricks"; "it removes bricks part"): a FINE cut -- a Draw stroke's footprint through
 *  the wall, a grout cut through any brick, on a stroke drawn from now on (editor-brick-tool.js STROKE_LAY) -- keeps each
 *  cut brick's pieces down to this fraction of a brick face (the layout's own floor x FINE_CUT_FRACTION / MIN_PIECE_FRACTION;
 *  piece-floor.js fineCutAreaOf): only a fleck under it drops into the joint. Geometry cleanup, not a user rule. MEASURED on
 *  the old quarter floor: a 2-course stroke over a stretcher wall dropped every wall piece it left under a quarter brick,
 *  read as whole bricks taken out round the stroke. */
export const FINE_CUT_FRACTION = 0.05;
/** Fred 2026-12-27 ("make arced bricks, or small pieces"): a stroke of lay 2 drops only a FLECK of its own -- a piece under
 *  this fraction of a brick face, where a straight run meets an arc (MEASURED: 0.0008 sq in at 3/4 in bricks). Its own floor,
 *  lower than FINE_CUT_FRACTION: the inner course of a tight arc lays whole wedge bricks of ~4% of a face (MEASURED 0.0051 ..
 *  0.0063 sq in on Fred's S at 3/4 in, 2 courses) -- the fine floor dropped them, leaving holes in that course. */
export const STROKE_FLECK_FRACTION = 0.01;

/** T86-27 correction (seat C 02, advisor ruling, 2026-10-05): where a TILE's row 0 sits on the wall, for EVERY tile
 *  input of the bond layout -- customBond's courses and accentCuts' rows (layouts/bond.js tileRowOf). 'bottom' = the
 *  wall's bottom course (the pattern builder draws row 0 at the bottom: walls are laid up from the ground). Declared
 *  once because two matching conventions drifted: customBond counted from the top and accentCuts from the bottom,
 *  so which bond course a tile row marked flipped with the wall's course-count parity (measured: a 3.4 in wall
 *  marked the half-brick courses, a 3.8 in wall the whole ones). The built-in bonds' own stagger is NOT a tile and
 *  keeps counting from the top (every saved wall lays as before). */
export const COURSE_ROW_ORIGIN = 'bottom';

/** T86 item 22 (Fred: rustic running bond): `rustic` 0..1 (0 = today's uniform bricks) varies brick lengths within a
 *  course -- lengths in [1 - lengthSpread x rustic, 1 + lengthSpread x rustic] x the brick (0.6-1.4 at 1) -- keeping a
 *  joint at least minLap x the brick away from every joint of the course below (the bond stays staggered). Wall
 *  (layouts/bond.js, running bond) and Brush (along-path.js). LENGTHS ONLY (settings-overlap, Fred 2026-12-29: "Longueurs
 *  seulement"): it no longer lifts or sinks a brick (the +-0.02 in x rustic per brick it did is gone, every board). */
export const RUSTIC = Object.freeze({ lengthSpread: 0.4, minLap: 0.25 });

/**
 * H23 item 76 (advisor's own FINAL piece set): the 4 declared CORNER-specific pieces, used only
 * where a run meets a declared corner (never mid-run) -- a mason's own real vocabulary for turning
 * a corner while keeping the bond:
 *   'queenCloser'  — whole LENGTH, HALF height -- keeps a half-brick stagger alive across a corner
 *                    where two bonded runs meet (same role a queen closer plays in real brickwork).
 *   'kingCloser'   — a whole brick with ONE corner cut off on the diagonal (45deg from one short
 *                    end) -- fills a corner without a full mitre.
 *   'mitredThreeQuarter' / 'mitredHalf' — a 3/4- or 1/2-length piece with its OWN diagonal
 *                    (mitre) cut, for a corner run built from varied-length mitred pieces rather
 *                    than one full mitred whole brick (Fred: "more variation... different
 *                    lengths... diagonal cuts only for mitre").
 * Declared as DATA (their own fraction-of-brickLengthIn, and whether they carry a diagonal/mitre
 * cut) so a future piece can be added here without touching any engine code.
 */
export const CORNER_PIECES = Object.freeze([
  { id: 'queenCloser', lengthFraction: 1, heightFraction: 1 / 2, mitred: false },
  { id: 'kingCloser', lengthFraction: 1, heightFraction: 1, mitred: true },
  { id: 'mitredThreeQuarter', lengthFraction: 3 / 4, heightFraction: 1, mitred: true },
  { id: 'mitredHalf', lengthFraction: 1 / 2, heightFraction: 1, mitred: true },
]);

/**
 * Brick-sample SETS -- a fixed max of 3 (Fred: "no open-ended library machinery"). Each set is a
 * DIFFERENT kind of brick: its own sample photos, its own measured proportions/shape/layout/
 * joints. Set 3 is a declared empty slot for later. The piece catalogue above is shared across
 * every set (Fred, after briefly trying per-set pieces then reverting: "the piece catalogue stays
 * shared across sets").
 *
 * `samples[].id` matches a file under html/data/bricks/<id>.png (copied from shots/advisor/
 * redbricks/ for Set 1, shots/advisor/bricks/ for Set 2). `odd:true` flags a sample that should
 * only appear at `oddSampleRate` (Fred: "a few odd samples can appear at a low, declared rate") --
 * picked by MEASURING mean luminance of all 47 Set-1 crops (median 109); rw_44/45/46/47 form a
 * distinct darker cluster (83.5-92.7 vs the rest starting at 96.5) and are flagged odd.
 */
export const BRICK_SETS = Object.freeze([
  {
    id: 1,
    name: 'Brick 1 (red)',
    faces: 'brick', // brick type everywhere: the face's shape, read by BRICK_TYPE_FITS below
    engine: 'masonry', // Fred's own name for this engine (separate textured units + mortar joints,
    // vs P2's 'mc' = the MathieuConnery chiselled-ribbon engine) -- declared per set so the
    // adapter can route a set to the right engine without a type-sniffing guess.
    shape: 'rect',
    layout: 'bond', // P1: implemented. P2/P3 add 'grid'/'runs' to the layout table, not here.
    // H23 item 72 CORRECTION: a real architectural brick (~8in) was the first draft here -- wrong
    // scale for this app's own boards (~7x9in decorative panels; an 8in brick wouldn't even fit
    // once across a 7in-wide board). Declared at a DECORATIVE/miniature scale instead, in the
    // same ballpark as the frame band-width examples Fred gave (0.75/0.25/0.5in).
    // Set-1 source SWAPPED (advisor, turn 504+): the garden-edging b1_* photos dropped in favour
    // of Fred's own red-brick wall photos (shots/fred/photo_test_red_brick_{wall,closeup}.jpg),
    // auto-extracted to shots/advisor/redbricks/ (47 crops). Proportions MEASURED directly off
    // those 47 crops' own pixel dimensions (median w/h = 3.70:1, mean 3.67:1) -- the advisor's own
    // "≈3.3:1" was a quick eyeball estimate; the direct pixel measurement is used instead (ratio
    // rounded to a clean 3.75:1 so brickLengthIn/brickHeightIn stay tidy declared numbers).
    brickLengthIn: 0.75,
    brickHeightIn: 0.2, // 3.75:1, matches the measured 3.70:1 median within rounding
    // GROUT (advisor, Fred: "every Masonry set and layout has a GROUT parameter... ONE shared
    // declared group used by all Masonry"): widthIn is the layout's own joint gap (what every
    // layout/band/brush reads); depthIn/profile are the height-map adapter's own concern (a recess
    // below the brick face, never the raised-bead profile -- Fred didn't pick that one).
    // F35 item 7 review (advisor): the original 0.06 was measured as a fraction of brickLengthIn
    // (0.085 of the brick RUN, off a column-redness profile) -- against brickHeightIn (0.2) that's
    // 30%, much wider than a real brick's own joint:height ratio (3/8in on a 2.25in brick ≈ 17%).
    // REVISED to 0.17 x brickHeightIn (0.17 x 0.2 = 0.034, the advisor's own "~0.035in" target).
    // F35 item 16 (Fred, reversing the item 7 rule this ratio used to feed): this 0.17 ratio now
    // only ever SEEDS the one GLOBAL grout width the first time a board gets bricks -- it no longer
    // rescales with brick size afterward (scaledSet, this file, never touches grout at all).
    // depthIn is NOT measured (no depth data from a flat photo) -- a declared default, comfortably
    // inside reliefIn's own 0.125 budget.
    grout: { widthIn: 0.034, depthIn: 0.05, profile: 'recessed' },
    // H23 item 72 (Fred): brick relief height in inches, default 0.125, NEVER more than 0.25 --
    // jitter/undulation must stay inside this budget (total brick top <= reliefIn), the user's
    // own control clamped at reliefMaxIn. Replaces an earlier, unrelated `jointDepthIn` guess.
    reliefIn: 0.125,
    reliefMaxIn: 0.25,
    heightJitterIn: 0.015, // well inside the reliefIn budget
    // H23 item 73(c) (advisor, shots/advisor/brick_3d_compare.png: "rounded worn edges + slight
    // crown + chipped corners"): the 3D height PROFILE within a brick's own top face, declared
    // data read by height-profile.js's own brickTopHeight. Not measured off the photo (it's a
    // style reference, not a dimensioned one) -- declared defaults, chosen to read clearly at this
    // set's own miniature scale (brickHeightIn=0.2) while staying comfortably inside reliefIn.
    heightProfile: {
      edgeRadiusIn: 0.035, // the rounded shoulder's own reach, well under brickHeightIn/2 (0.1)
      crown: 0.12, // within the advisor's own declared 0-0.2 range
      chipRate: 0.06, // Fred's own "chipped corners" -- occasional, not universal
      chipSizeIn: 0.045,
      // F35 item 5 review (advisor, after f35item5_01_red_3d_closeup.png: "bricks read as spiky
      // bark, grout barely shows"): LOWERED from the original 0.3 -- at this set's own miniature
      // scale (brickHeightIn=0.2) the full photo-detail amplitude competed with the shoulder/crown/
      // grout shape instead of riding on top of it. 0.12 keeps the shape dominant; re-tunable again
      // once Fred sees this live.
      surfaceShare: 0.12,
    },
    oddSampleRate: 0.08, // ~1 in 12 bricks draws from the odd (darker) pool instead of the main one
    // H23 item 73(b): re-encoded from the original 47 PNG crops (~10MB total) to JPEG q85, max
    // 480px long side (textures, not pixel-art -- MEASURED visually clean at this quality/size) --
    // 0.82MB total, well under the 3MB target; `.png` -> `.jpg` is the ONLY change here, same ids.
    samples: [
      'rc_02', 'rc_03', 'rc_04', 'rc_05', 'rc_06', 'rc_07',
      'rw_01', 'rw_06', 'rw_07', 'rw_09', 'rw_10', 'rw_11', 'rw_13', 'rw_14', 'rw_15', 'rw_16',
      'rw_17', 'rw_18', 'rw_19', 'rw_20', 'rw_21', 'rw_22', 'rw_23', 'rw_24', 'rw_25', 'rw_26',
      'rw_27', 'rw_28', 'rw_29', 'rw_30', 'rw_31', 'rw_32', 'rw_33', 'rw_34', 'rw_35', 'rw_36',
      'rw_37', 'rw_38', 'rw_39', 'rw_40', 'rw_41', 'rw_42', 'rw_43',
    ].map((id) => ({ id, image: `data/bricks/${id}.jpg` })).concat(
      ['rw_44', 'rw_45', 'rw_46', 'rw_47'].map((id) => ({ id, image: `data/bricks/${id}.jpg`, odd: true })),
    ),
  },
  {
    id: 2,
    name: 'Brick 2',
    engine: 'mc', // the MathieuConnery chiselled-ribbon engine (pyramid/hip tiles) -- P2, not yet implemented
    shape: 'rect', // P2's own 'grid' squares reuse this set's samples once that layout lands
    layout: 'grid',
    brickLengthIn: 0.75,
    brickHeightIn: 0.25,
    grout: { widthIn: 0.03, depthIn: 0.04, profile: 'recessed' }, // declared default -- P2, not yet exercised
    reliefIn: 0.125,
    reliefMaxIn: 0.25,
    heightJitterIn: 0.015,
    samples: ['b2_01', 'b2_02', 'b2_03', 'b2_04', 'b2_05'].map((id) => ({ id, image: `data/bricks/${id}.png` })),
  },
  {
    id: 3,
    name: 'White rocks',
    faces: 'square', // rock-faced quoin stones, 1:1 (BRICK_TYPE_FITS)
    // H23 item 74b (advisor): "P1c: Set 2 'White rocks'" -- but BRICK_SETS id:2 is already
    // declared ('Brick 2', engine:'mc', P2's own reserved MathieuConnery slot); this item's own
    // earlier Set-3 comment already earmarked THIS slot for exactly this ashlar/stone follow-up
    // ("NOT built here: P1a (this item) ships red brick only"). Treating the dispatch note's "Set
    // 2" as loose phrasing (the second STONE kind to ship, not literally BRICK_SETS[1]) rather than
    // overwriting Set 2's own already-declared, not-yet-built P2 data -- flagged in WORK-LOG for
    // the advisor to correct if a literal id:2 swap was actually intended.
    engine: 'masonry',
    shape: 'irregular', // rock-faced quoin stones -- the layout below produces irregular polygons, not rectangles
    layout: 'fieldstone', // H23 item 74c's own new layout (Poisson-disc -> Voronoi -> shrink -> round)
    // `brickLengthIn` is reused by the 'fieldstone' layout as its own TARGET STONE SPACING (see
    // layouts/fieldstone.js's own header) -- NOT a literal rectangular brick length. Declared at a
    // bigger decorative scale than Set 1's bricks (0.75in): real quoin/fieldstone units read
    // noticeably larger than a brick in a real wall too, kept in the same decorative ballpark
    // Set 1 established. `brickHeightIn` is unused by this layout (kept for vocabulary parity).
    brickLengthIn: 1.1,
    brickHeightIn: 1.1,
    // GROUT: Fred/advisor "wider grout default" (vs Set 1's own MEASURED 0.06in). An actual pixel
    // measurement off stones_white's own dark mortar band was ATTEMPTED (a luminance scan like Set
    // 1's own) but the rough rock-face texture's own local contrast swamped the joint's signal --
    // no clean band found, unlike Set 1's smoother brick faces. Declared instead, using the
    // real-world brick:fieldstone joint-width ratio (fieldstone joints typically read ~1.5-2.5x a
    // brick's own) as a guide -- 0.12in, 2x Set 1's measured 0.06.
    // Fred (2026-10-05, via advisor, picked from a 0.034 / 0.08 / 0.14 sheet): rubble/fieldstone joints 0.08 in (Red Brick keeps
    // its 0.034). MEASURED: the app laid rocks at 0.034 regardless of this field (editor-brick-tool.js
    // resolvedSetFor replaces the set's width with the user's one Grout width, whose default is Red Brick's);
    // seat 37 makes that control start from the selected element's set default. Walls and bands alike: the
    // fieldstone layout shrinks every stone by half this joint.
    grout: { widthIn: 0.08, depthIn: 0.06, profile: 'recessed' },
    reliefIn: 0.125,
    reliefMaxIn: 0.25,
    heightJitterIn: 0.02,
    // Declared the same SHAPE as Set 1's own (shoulder+crown+chips) at proportionally bigger
    // numbers (this set's own stones are ~1.5x Set 1's bricks): not measured off a 3D reference
    // (stones_white is a flat-photo style reference, same situation Set 1's own heightProfile was
    // in) -- a reasonable declared default, re-tunable once Fred sees a live preview.
    heightProfile: {
      edgeRadiusIn: 0.05,
      crown: 0.1,
      chipRate: 0.1, // rock-faced stones read "chippier" than smooth brick -- a higher declared rate
      chipSizeIn: 0.07,
      surfaceShare: 0.35,
      wearWholeFace: true, // T86 item 23: the Wear amount wears the whole stone face at its edge (height-profile.js)
    },
    // H23 item 74b: 10 stones (shots/advisor/stones_white/stone_02..11.png -- stone_01 excluded,
    // it's a corner/context crop showing the adjacent brick coursing, not a clean stone face),
    // re-encoded PNG -> JPEG q85, max 480px long side (0.65MB -> 0.12MB).
    samples: ['stone_02', 'stone_03', 'stone_04', 'stone_05', 'stone_06', 'stone_07', 'stone_08', 'stone_09', 'stone_10', 'stone_11']
      .map((id) => ({ id, image: `data/bricks/${id}.jpg` })),
  },
  // T86 item 24 (Fred's grey photos, shots/fred/grey_set): faces cut by ~/.bspline-status/tools/extract_grey.py
  // (luminance: light faces, dark joints -- extract_bricks.py's redness test has no hue to work with). Proportions and
  // joint read off grey_brick_512.png: faces ~90 x 40 px (2.3:1), joints ~8 px (~9% of a face's length).
  {
    id: 4,
    name: 'Grey brick',
    faces: 'brick',
    engine: 'masonry',
    shape: 'rect',
    layout: 'bond',
    brickLengthIn: 0.75,
    brickHeightIn: 0.32,
    grout: { widthIn: 0.05, depthIn: 0.05, profile: 'recessed' },
    reliefIn: 0.125,
    reliefMaxIn: 0.25,
    heightJitterIn: 0.015,
    heightProfile: { edgeRadiusIn: 0.04, crown: 0.12, chipRate: 0.08, chipSizeIn: 0.05, surfaceShare: 0.15 },
    samples: Array.from({ length: 42 }, (_, i) => `gb_${String(i + 1).padStart(2, '0')}`).map((id) => ({ id, image: `data/bricks/${id}.jpg` })),
  },
  // T86 item 25: grey stone in COURSED RUBBLE (layouts/coursed-rubble.js), faces from rubble_coursed_stone_600.png
  // (gs_01..27, stones ~80 x 55 px) and grey_stone_ashlar_2048.png (gs_28..64). Dark joints like the rock set's.
  {
    id: 5,
    name: 'Grey stone',
    faces: 'block', // 1.57:1 -- a bond of them reads as a block bond (BRICK_TYPE_FITS)
    // F35 item 61: its own pieces lay a FRAME's bands (measured live: grey stones in each band; coursed rubble itself is a
    // Wall-only pattern); seat A's D4 build laid a Set 5 frame, reachable then only by code (editor-brick-tool.js frameModeOfSet)
    frameBands: 'set',
    engine: 'masonry',
    shape: 'irregular',
    layout: 'coursed_rubble',
    // advisor ruling by precedent (Fred: a stone set's bands are the stone ring, as White rocks): its frame bands are
    // fieldstone rings with these grey faces (contour-bands.js setBandPattern reads bandLayout)
    bandLayout: 'fieldstone',
    brickLengthIn: 1.1,
    brickHeightIn: 0.7,
    grout: { widthIn: 0.08, depthIn: 0.06, profile: 'recessed' },
    reliefIn: 0.125,
    reliefMaxIn: 0.25,
    heightJitterIn: 0.02,
    heightProfile: { edgeRadiusIn: 0.05, crown: 0.1, chipRate: 0.1, chipSizeIn: 0.07, surfaceShare: 0.35, wearWholeFace: true }, // T86 item 23
    samples: Array.from({ length: 64 }, (_, i) => `gs_${String(i + 1).padStart(2, '0')}`).map((id) => ({ id, image: `data/bricks/${id}.jpg` })),
  },
  // Rough ashlar (Fred picked mock E, 2026-10-10; layouts/coursed-ashlar.js): broken-course grey blocks. The Rough ashlar
  // PATTERN picks this set (editor-brick-tool.js patternSetId), as Coursed rubble picks Grey stone. brickHeightIn is the
  // base course height H every block length is declared in (COURSED_ASHLAR); L = H, so the brick size control sets H.
  // Faces: the ashlar-photo grey stones (gs_28..64, cut from grey_stone_ashlar_2048.png); no new images.
  {
    id: 6,
    name: 'Grey ashlar',
    faces: 'square',
    engine: 'masonry',
    shape: 'irregular',
    layout: 'coursed_ashlar',
    brickLengthIn: 1.0,
    brickHeightIn: 1.0,
    grout: { widthIn: 0.05, depthIn: 0.06, profile: 'recessed' },
    reliefIn: 0.125,
    reliefMaxIn: 0.25,
    heightJitterIn: 0.02,
    heightProfile: { edgeRadiusIn: 0.05, crown: 0.1, chipRate: 0.1, chipSizeIn: 0.07, surfaceShare: 0.35, wearWholeFace: true },
    samples: Array.from({ length: 37 }, (_, i) => `gs_${String(i + 28).padStart(2, '0')}`).map((id) => ({ id, image: `data/bricks/${id}.jpg` })),
  },
]);

/**
 * F35 item 7 (advisor-approved proposal, agreed with f3 by DM since f3 owns contour-bands/Frame
 * bands): ONE declared pattern table, shared by Wall (layouts/bond.js's own zones) and -- once f3's
 * own contour-bands rebuild lands -- Frame bands, so both read the SAME names/parameters instead of
 * two independent, never-unified vocabularies (the pre-item-7 state: bond.js's own BOND_KINDS vs.
 * along-path.js's bare `orientation==='soldier'` ternary). A pattern is placed in local (u,v) space
 * -- u=along a course/band, v=across it -- and each CONSUMER supplies its own (u,v) frame: Wall's
 * is the identity (u=x, v=y, layouts/bond.js below); a Frame band's is its own path-local frame
 * (arc-length + perpendicular offset) -- H23 item 77 follow-up: that frame is `contour-bands.js`'s
 * own exported `bandFrameAt(primitives)`, which returns a `(u,v) -> {x,y,tx,ty,nx,ny}` sampler (v=0
 * = the board's own true outline, increasing = inward, same convention `bricksContourBands`'
 * bands/rows already use). `bricksContourBands` itself still only consumes 'course'-kind patterns
 * directly; `bandFrameAt` is the separate, smaller hook a 'tile2d' (or any other) pattern generator
 * needs to place itself along a curved band -- it does not by itself solve tile2d-on-a-curve (a
 * tile2d CELL's own shape distorting around curvature is a separate, harder question, still open).
 *
 * `kind` tags which cell-generation family a pattern needs:
 *   'course'             — one row of UNIFORMLY-pitched bricks, the pre-item-7 model generalised
 *                          from a `rotated` boolean to explicit `pitchAxis`/`crossAxis` axes (either
 *                          'length'|'height' into brickLengthIn/brickHeightIn) + a `staggerFrac`
 *                          (0..1, a FRACTION of one column pitch, not a bare bool) applied to every
 *                          odd course. Covers stretcher/stack/soldier (the pre-item-7 three) AND
 *                          header (needs ONLY its pitch axis swapped, unlike soldier which swaps
 *                          both -- a plain `rotated` flag could never express this, see
 *                          layouts/bond.js's own header for the full reasoning).
 *   'course-alternating' — one course repeats a DECLARED sequence of differently-sized units
 *                          instead of one uniform brick (flemish: stretcher then header, period
 *                          L+J+H+J), with alternate courses offset by half that period -- the
 *                          textbook flemish-bond stagger (layouts/bond.js's own flemishRow).
 *   'tile2d'              — genuinely two-dimensional placement that cannot reduce to stacked rows
 *                          at all (herringbone's 45-degree diagonal weave, basketweave's alternating
 *                          horizontal/vertical pairs) -- same category of limitation that made
 *                          fieldstone its own layout FILE rather than a bond.js variant; each gets
 *                          its own `core/bricks/layouts/<name>.js`, dispatched by `set.layout` (NOT
 *                          zone-mixable with course-kind patterns this round -- an honest, named
 *                          scope line matching fieldstone's own precedent, not a silent gap: mixing
 *                          a tile2d pattern into one zone of an otherwise course-based Wall fill is
 *                          a bigger, separate unification not attempted here).
 *   'course-cycle'        — Wall presets (Fred 2026-12-28): a repeating CYCLE of course patterns (`cycle`:
 *                          [{ pattern, rows }], each a 'course'/'course-alternating' key), laid top -> bottom by
 *                          layouts/bond.js's own zone list (expandCycles) -- no layout of its own. Wall only (not
 *                          band-mixable: main/brick-panel.js bandCanLay reads 'course' / 'course-alternating').
 *   'none'                — F35 item 12 follow-up (Fred): the Wall picker's own OFF switch -- no
 *                          wall bricks at all (editor-brick-tool.js's own applyWallPattern reads
 *                          this `kind` and tells generateBricks to skip the Wall fill entirely,
 *                          one check in the ONE generator, not a special case per button). Not
 *                          band-mixable (same reason a tile2d pattern isn't): main/brick-panel.js's
 *                          own per-band picker disables it right alongside tile2d entries -- "no
 *                          pattern" isn't a real band, only a real top-level "fill nothing" choice.
 */
/**
 * Concentric wall (Fred approved the mock 2026-12-28, centre B): a wall pattern of RINGS -- the brick frame's contour
 * courses carried on inward, each ring offset from the wood frame's own shape, inside the frame's bands, in the WALL's set
 * and size (core/bricks/wall-rings.js layWallRings; BRICK_PATTERNS kind 'rings'). Declared per ring pattern:
 *  - ringPattern: the course pattern each ring lays (a BRICK_PATTERNS 'course' entry);
 *  - centrePattern / centreMinCourses: the rings stop where the middle still holds a panel at least this many courses
 *    wide (Fred's design: 4), laid by the wall fill in this pattern -- the fill also takes whatever the rings leave
 *    (an inward corner's bare diamond, T6);
 *  - cornerMinShare: each ring's straight runs choose their start so the pieces at both of a run's ends are at least
 *    this share of a whole brick (a layout choice: nothing is dropped) -- `shiftStep` (a share of a brick) is the step of
 *    that search, nearest the running-bond phase first (consecutive rings' head joints half a brick apart).
 */
export const WALL_RINGS = Object.freeze({
  concentric: Object.freeze({ ringPattern: 'stretcher', centrePattern: 'stretcher', centreMinCourses: 4, cornerMinShare: 0.5, shiftStep: 0.05 }),
});

export const BRICK_PATTERNS = Object.freeze({
  none: { kind: 'none' },
  stretcher: { kind: 'course', pitchAxis: 'length', crossAxis: 'height', staggerFrac: 0.5 },
  stack: { kind: 'course', pitchAxis: 'length', crossAxis: 'height', staggerFrac: 0 },
  soldier: { kind: 'course', pitchAxis: 'height', crossAxis: 'length', staggerFrac: 0 },
  // header: same pitch axis as soldier (brickHeightIn -- a near-square footprint reads right only
  // with a tight pitch), but its OWN cross/course-height axis is ALSO brickHeightIn (soldier's own
  // cross axis is brickLengthIn, since a soldier brick stands its full length upright) -- the one
  // combination a `rotated` boolean could never express. staggerFrac 0.5: real header-bond coursing
  // staggers the same as running bond, a declared convention (not measured off a photo reference).
  header: { kind: 'course', pitchAxis: 'height', crossAxis: 'height', staggerFrac: 0.5 },
  // flemish: see layouts/bond.js's own flemishRow for the exact repeat-unit/stagger construction --
  // the textbook alternating-stretcher-and-header bond, no further parameters needed here (the unit
  // sequence itself isn't user-tunable, matching how stretcher/soldier/etc. have no exposed knobs).
  // smallestFace 'header' (seat E 2026-10-14): the bond's header courses are whole pieces -- a tip's course front reads them
  // (tip-fill.js bareTips: a piece of half a WHOLE piece is a course; english / monk left a T14 tip bare when only a stretcher
  // counted). Declared on english / monk only: on header and flemish it MEASURED a different frame tip fill (T14 / T16 1.25
  // in), and a saved board re-lays as before (Fred 2026-10-14) -- they keep the stretcher rule
  flemish: { kind: 'course-alternating' },
  english: { kind: 'course-alternating', subtype: 'english', smallestFace: 'header' },
  monk: { kind: 'course-alternating', subtype: 'monk', smallestFace: 'header' },
  herringbone: { kind: 'tile2d' },
  double_herringbone: { kind: 'tile2d' },
  basketweave: { kind: 'tile2d' },
  windmill: { kind: 'tile2d' },
  // F35 item 13: Fred's sheet (shots/fred/ref_brick_pattern_sheet.jpg), layouts/sheet-patterns.js -- Wall-only
  stacked_horizontal: { kind: 'tile2d' },
  chevron: { kind: 'tile2d' },
  stacked_variation: { kind: 'tile2d' },
  basketweave_variation: { kind: 'tile2d' },
  basketweave_stacked: { kind: 'tile2d' },
  // F35 item 14: tiles / pavers (Fred's sheet 3, layouts/tiles.js) -- Wall-only. `family` groups them in the picker;
  // `params` = what the user picks (TILE_PARAMS: options + one default); `fixed` = layout params the entry pins.
  square_grid: { kind: 'tile2d', family: 'tiles' },
  square_diamond: { kind: 'tile2d', family: 'tiles', params: TILE_PARAMS.squareDiamond, fixed: { rotationDeg: 0 } },
  octagon_square: { kind: 'tile2d', family: 'tiles', params: TILE_PARAMS.octagonDot, fixed: { rotationDeg: 45 } },
  hexagon: { kind: 'tile2d', family: 'tiles' },
  lozenge: { kind: 'tile2d', family: 'tiles' },
  framed_square: { kind: 'tile2d', family: 'tiles' },
  // F35 item 12(b): fieldstone was already a real `fill-shape.js` LAYOUTS entry (f3's own item 74,
  // for the White Rocks set's own declared `layout:'fieldstone'` default) but had no BRICK_PATTERNS
  // key, so the Wall picker couldn't select it -- a Poisson-disc Voronoi tiling, not tied to any
  // one set's own sample photos (`fieldstoneLayout` only reads brickLengthIn/grout.widthIn), so it
  // works with either set exactly like herringbone/basketweave already do.
  // T86 item 20 (Fred: "a frame of fieldstone and a wall of soldier with dot raised"): `bandCapable`
  // is the declared flag contour-bands.js's own per-band dispatch reads (and 37's own picker, so the
  // option enables itself there with no separate UI-side list to keep in sync) -- herringbone/
  // basketweave stay Wall-only (no flag) since nothing asked for them as a band yet; an AREA-fill
  // pattern needs no new `kind` to become band-capable, just this one flag, since a band fill is the
  // SAME `fieldstoneLayout` call Wall already makes, just against the band's own ribbon region
  // instead of the whole interior (see contour-bands.js's own `buildAreaBandBricks`).
  // typeAspect (brick type everywhere, 2026-12-28): a Wall type picked over the pattern's own (Grey stone, Red brick...) shapes
  // the stones with its declared proportions (brickHeightIn / brickLengthIn: Grey stone's wider, flatter stones; layouts/
  // fieldstone.js stoneAspect). The pattern's own set (White rocks, 1:1), the frame's stone rings, every saved board: unchanged
  fieldstone: { kind: 'tile2d', bandCapable: true, typeAspect: true },
  // 37 (F35, grey-sets T86 item 25): Set 5's coursed rubble as a Wall pattern -- it picks that set the way Fieldstone
  // picks Set 3 (editor-brick-tool.js patternSetId: the set whose layout IS the pattern). Wall only: not band-capable.
  coursed_rubble: { kind: 'tile2d', family: 'fieldstone' },
  // Rough ashlar (Fred picked mock E, 2026-10-10): picks Set 6 (Grey ashlar) the same way. Wall only: not band-capable.
  coursed_ashlar: { kind: 'tile2d', family: 'fieldstone' },
  // Concentric (Fred 2026-12-28): rings round the wood frame's shape + a running-bond centre panel (WALL_RINGS above). Wall
  // only (not band-capable): editor-brick-tool.js applyWallPattern sends the declared spec as generateBricks' `wallRings`.
  // `iconBrickIn`: its picker icon's brick (editor-brick-tool.js _wallPatternSvg; the others lay at 0.6 in) -- at 0.6 in the
  // 1.8 x 1.2 in icon patch has no room for a ring beside a 4-course panel, and it read as Stretcher
  concentric: { kind: 'rings', rings: WALL_RINGS.concentric, iconBrickIn: 0.4 },
  // Wall presets (Fred picked B + C off the 2026-12-28 sheet). Banded running bond: running bond with a soldier course
  // every 7th course -- a 'course-cycle' (layouts/bond.js expandCycles), no layout code of its own. Wall only. The cycle
  // starts mid-run (3 stretchers, the soldier, 3 stretchers: still one soldier in every 7 courses) so the soldier course
  // shows in the picker icon's 5-6 courses (a cycle starting with 6 stretchers drew the Stretcher icon, measured).
  banded_running: { kind: 'course-cycle', cycle: Object.freeze([{ pattern: 'stretcher', rows: 3 }, { pattern: 'soldier', rows: 1 }, { pattern: 'stretcher', rows: 3 }]) },
  // European fan: fans of setts in staggered rows, each fan closed against the arcs of the fans in front of it
  // (layouts/tiles.js europeanFanLayout, FAN_LAYOUT). Wall only.
  european_fan: { kind: 'tile2d', family: 'tiles' },
});

/**
 * H23 item 72, frame refinement (Fred: "patterns of different width"): the brick-contour FRAME is
 * a declared list of BANDS, outside -> in, each its own width + pattern -- `pattern` is any
 * `BRICK_PATTERNS` key above. F35 item 8 (de): 'header'/'flemish'/'stack' are now real too, routed
 * through `editor-brick-tool.js`'s own `frameBricksFor` to `band-course.js` (never `along-path.js`'s
 * own orientation switch, which stays untouched, soldier/stretcher-only) -- `header_band` below is
 * the first preset to use one.
 * `widthIn` is SNAPPED by contour-bands.js to the nearest whole number of that pattern's own
 * brick-row width (never stretched) -- the values below are chosen to land exactly on that
 * rounding (0.75 = one soldier row at this set's own brickLengthIn, 0.2/0.6 = 1/3 stretcher rows
 * at brickHeightIn) so what ships matches what's declared, with three_band's own middle band
 * genuinely 3 courses deep (demonstrating the multi-row stacking, not just a single wide brick).
 */
/**
 * T86 item 1 (Fred's sketch, shots/fred/fred_sketch_butt_corner.jpg): `cornerStyle` on a band is
 * the per-corner TREATMENT contour-bands.js's own ribbonPieces call reads (default 'mitre' when a
 * band declares none, matching every preset above) -- 'butt' and 'lapped' are the same asymmetric
 * through/butt construction (see primitive-ribbon.js's own `buildButtJoint` header); 'lapped' flips
 * which side is through on every other BAND (advisor's own decision, turn 291) -- a single-band
 * lapped frame is identical to 'butt' by construction, so `double_course` below declares 2 bands,
 * the minimum that actually shows the alternation. 'block' inserts a solid quoin unit (from the
 * declared "White rocks" set, `BRICK_SETS[2]`, regardless of the band's own set) at the same
 * corners instead -- `quoin_corners` below.
 */
/**
 * UX refine (Fred, 2026-10-10): a preset's optional `bestSize` -- the brick size (inches, one of the Size chips:
 * 0.375 / 0.75 / 1 / 1.25 / 1.5 / 3 / 8) it reads best at. Since 2026-10-11 (Fred: per-pattern defaults) it IS the
 * preset's DEFAULT size (patternDefaultsOf below): the Brick frame lays at it unless the user overrides the frame's
 * size. Absent = BRICK_PATTERN_DEFAULTS' size. It rides on the band list as a NON-enumerable property, so every
 * reader of the bands (iteration, spread, map, JSON, the engine) sees exactly the list it always did -- read it as
 * `FRAME_PRESETS[id].bestSize`.
 */
function withBestSize(bestSize, bands) {
  return Object.defineProperty(bands, 'bestSize', { value: bestSize, enumerable: false });
}
/** 2026-10-11 (Fred approved the advisor's mock "Rowlock arch + keystone"): a preset's optional `arch` -- a blind arch
 *  inside the frame (core/bricks/arch-surround.js ARCH_SPECS id), laid with the Frame element; the wall is cut around
 *  it and fills its opening. Non-enumerable like bestSize: every reader of the bands sees the list it always did. */
function withArch(arch, bands) {
  return Object.defineProperty(bands, 'arch', { value: arch, enumerable: false });
}

/** Fred 2026-10-11: a frame PRESET bundles its bands, its CORNER (each band's `cornerStyle`) and its best size -- the
 *  separate Corners picker is retired. A look that needs another corner is a VARIANT preset, declared here: these presets
 *  each get a quoin variant `<id>_quoin` (the same bands, every corner a quoin block -- the inner bands wrap it with an L,
 *  contour-bands.js QUOIN_INNER_WRAP -- and the same best size), listed right after them. */
export const QUOIN_VARIANT_OF = Object.freeze([
  'soldier_stretcher', 'three_band', 'mixed_bands', 'recessed_panel',
  'craftsman_apron', 'double_soldier',
  'tudor_frieze', 'corbelled_cornice',
  // Brick frame redo (Fred 2026-12-26, "Build it"): the picker's Quoin preset, 1 / 2 / 3 bands -- sized corners (below)
  'plain_soldier_1', 'plain_soldier_2', 'plain_soldier_3',
]);
/** Brick frame redo + Fred 2026-12-26 ("allow to change size of corner pieces"): a quoin variant's corner stone SIZE, as a
 *  multiple of its band stack's depth (contour-bands.js: the outer corner stone is cornerScale x the laid stack deep, so it
 *  follows the brick size and the bands). The user's Corner size (brickSettings.frameCornerSize) replaces it; the Frame
 *  card's stepper runs over FRAME_CORNER_SIZE's range. A preset WITHOUT cornerScale (every quoin preset from before the
 *  redo) keeps the White rocks unit, 1.1 in, whatever the brick size -- a saved board lays as before
 *  (tests/frame-corner-size.test.js). On template_2 4x6 at 0.4-0.5 in that unit did not fit the 0.88 in neck sides, so only
 *  the two bottom corners took one; 1.25 x the stack fits all four corners there with 1, 2 and 3 bands. Non-enumerable
 *  like bestSize: every reader of the bands sees the list it always did. */
export const FRAME_CORNER_SIZE = Object.freeze({ defaultScale: 1.25, min: 1, max: 4, step: 0.25 });
const SIZED_QUOINS = Object.freeze(['plain_soldier_1', 'plain_soldier_2', 'plain_soldier_3']);
function withCornerScale(cornerScale, bands) {
  return Object.defineProperty(bands, 'cornerScale', { value: cornerScale, enumerable: false });
}
const cornered = (bands, cornerStyle, cornerScale) => {
  const v = bands.map((b) => ({ ...b, cornerStyle }));
  const sized = bands.bestSize ? withBestSize(bands.bestSize, v) : v;
  return cornerScale ? withCornerScale(cornerScale, sized) : sized;
};
const withQuoinVariants = (presets) => Object.fromEntries(Object.entries(presets).flatMap(([id, bands]) =>
  [[id, bands], ...(QUOIN_VARIANT_OF.includes(id)
    ? [[`${id}_quoin`, cornered(bands, 'block', SIZED_QUOINS.includes(id) ? FRAME_CORNER_SIZE.defaultScale : null)]] : [])]));

/** The round-2 arch types' picker tiles: [entry id, label, FRAME_PRESETS id]. */
const ARCH_TYPE_TILES = Object.freeze([['arch_alt', 'Alternating arch', 'arch_alt'], ['arch_gauged', 'Gauged arch', 'arch_gauged'],
  ['arch_banded', 'Banded arch', 'arch_banded'], ['arch_stepped', 'Stepped arch', 'arch_stepped'], ['arch_bead', 'Bead arch', 'arch_bead']]);
/** Fred 2026-12-29 (all-around frames, "Keep arches, add new" -- all seven): the arches that get an ALL-AROUND version, declared
 *  once -- [picker entry id, label, FRAME_PRESETS id, ARCH_SPECS id]. Each lays the preset `<preset>_all` (its own picker tile
 *  `<entry>_all`, "<label> all around") with the arch `<spec>_all`: the same ARCH_SPECS entry plus surround 'all_around'
 *  (arch-surround.js SURROUND_MODES, which builds those specs from this list). The arches themselves stay as they were. */
export const ALL_AROUND_ARCHES = Object.freeze([['arch', 'Arch', 'arch_keystone', 'rowlock_keystone'], ['arch_head', 'Arch head', 'arch_head', 'arch_head'],
  ...ARCH_TYPE_TILES.map(([id, label, preset]) => [id, label, preset, preset])].map((r) => Object.freeze(r)));
export const FRAME_PRESETS = Object.freeze(withQuoinVariants({
  // F35 item 12 follow-up (Fred): the Frame band preset's own OFF switch -- an EMPTY band list,
  // not a special case anywhere downstream: zero bands means `bricksContourBands` has nothing to
  // shrink by, so its own `innerPath` comes back as the frame contour unchanged -- Wall fills
  // right up to the frame's own true outer contour, with no decorative band drawn along it. (T86
  // item 14: engine.js's own generateBricks used to collapse this all the way to the plain
  // rectangular `boardOutline` instead -- fixed to gate on `frame.primitives` existing at all, not
  // on `frame.bands.length`, so this preset's own true contour survives.)
  none: [],
  single_soldier: [{ widthIn: 0.75, pattern: 'soldier' }],
  soldier_stretcher: [
    { widthIn: 0.75, pattern: 'soldier' },
    { widthIn: 0.2, pattern: 'stretcher' },
  ],
  three_band: [
    { widthIn: 0.75, pattern: 'soldier' },
    { widthIn: 0.6, pattern: 'stretcher' },
    { widthIn: 0.75, pattern: 'soldier' },
  ],
  butt_frame: [{ widthIn: 0.75, pattern: 'soldier', cornerStyle: 'butt' }],
  quoin_corners: [{ widthIn: 0.75, pattern: 'soldier', cornerStyle: 'block' }],
  double_course: [
    { widthIn: 0.75, pattern: 'soldier', cornerStyle: 'lapped' },
    { widthIn: 0.75, pattern: 'soldier', cornerStyle: 'lapped' },
  ],
  // F35 item 8 (de) + T86 item 1: "header pattern + king-closer mitres" needs no cornerStyle
  // override at all -- the mitre corner machinery every pattern already shares (true analytic
  // offset + clip, `primitive-ribbon.js`'s own `buildButtJoint`/ordinary-mitre path) naturally
  // produces whole-brick (king-closer-fraction) corner pieces for header's own small pitch, the same
  // way single_soldier's own default mitre corners do. T86 item 2: `bricksContourBands` now builds
  // 'header' directly (declared piece-length sequences, see contour-bands.js's own header) -- the
  // de-measured "1.2-1.5in before band-course.js degrades" caution no longer applies to THIS path at
  // all (confirmed: no bending/oversampling possible, every piece comes from the same exact clip
  // math soldier/stretcher always used). `editor-brick-tool.js`'s own `frameBricksFor` special-case
  // (de's) is RETIRED (F35 item 8 round 4) -- the live app now always routes header/flemish/stack
  // through this same `bricksContourBands` path, so the caution above no longer applies anywhere.
  header_band: [{ widthIn: 0.6, pattern: 'header' }],
  // T86 item 2: the dispatch's own preview combination -- header (outer, a tight decorative band),
  // flemish (middle, the alternating stretcher/header look), soldier (inner) -- in ONE frame,
  // demonstrating 3 different pattern kinds (course/course-alternating/course) stacking cleanly.
  // UX refine (2026-10-10): `bestSize` (withBestSize, above) -- its two outer bands are ONE course each,
  // the shallowest of any preset (0.2 of a brick length), so they read best a size up from the 1 1/4 in default.
  mixed_bands: withBestSize(1.5, [
    { widthIn: 0.2, pattern: 'header' }, // one course, brickHeightIn deep (courseHeightFor: header too)
    { widthIn: 0.2, pattern: 'flemish' }, // one flemish COURSE is also brickHeightIn deep -- the
    // [L,H] along-run ALTERNATION is a separate axis from the row's own cross-depth (bond.js's own
    // `courseHeightFor`: 'course-alternating' always resolves to H, confirmed, not re-derived).
    { widthIn: 0.75, pattern: 'soldier' },
  ]),
  // Frame motifs phase 1 (BAND_MOTIFS above): `rows` = the band's declared course count at every brick size (a plain band
  // without it snaps widthIn to rows, which changes with the size); widthIn = that depth at Set 1's own size (the icons).
  // Every joint is a mitre. Recommended brick size: withBestSize (the UI hint reads it); FRAME_PRESET_SIZES lists the six.
  dentil_corbel: withBestSize(1, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'dentil' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher', motif: 'corbel_table' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  // the border, two plain courses before the ring, the raised ring; the wall inside it recessed (`insideRelief`). The ring's
  // notched corners are NOT laid (phase 2: they need a path off the contour, not a band motif)
  recessed_panel: withBestSize(1.25, [
    { widthIn: 0.4, rows: 2, pattern: 'stretcher' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'raised', insideRelief: 'recessed' },
  ]),
  zigzag_band: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.8, rows: 4, pattern: 'header', motif: 'zigzag' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  // an outer plain course (the mockup had none): a stack of two obeys the fit rule (contour-bands.js fitBandStack: the lattice
  // loses rows on a narrow board); a lone 5-course band was narrowed to ONE deep row instead (narrowSingleBand -- MEASURED on
  // T6 / T11 / T14 / T15 / T16 / T17: the lattice gone, bare patches up to 0.13 of a brick face)
  diaper_lattice: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 1, rows: 5, pattern: 'header', motif: 'diaper' },
  ]),
  soldier_string: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier', motif: 'raised' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  dentil_cornice: withBestSize(1, [
    { widthIn: 0.4, rows: 2, pattern: 'stretcher', motif: 'raised' },
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'cornice_dentil' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  // 2026-10-11 (Fred, the mock's board 1; then "the large blocks should touch the edge of the frame directly"): no band of
  // its own -- the arch (withArch) is the frame, its hood and rings the outermost rows, its stones from the frame's edge
  arch_keystone: withBestSize(1, withArch('rowlock_keystone', [])),
  // Fred 2026-12-28 ("C Arch head"): the same arch over the head only, one plain course down the jambs and along the sill,
  // the rings ending on stone springers that stand on the jambs (arch-surround.js ARCH_SPECS arch_head); best at 1 in
  arch_head: withBestSize(1, withArch('arch_head', [])),
  // Fred 2026-12-28 (arch types round 2, "all of them"): C's variants -- only the rows over the head change (ARCH_SPECS
  // arch_alt / arch_gauged / arch_banded / arch_stepped); best at 1 in, as C
  arch_alt: withBestSize(1, withArch('arch_alt', [])),
  arch_gauged: withBestSize(1, withArch('arch_gauged', [])),
  arch_banded: withBestSize(1, withArch('arch_banded', [])),
  arch_stepped: withBestSize(1, withArch('arch_stepped', [])),
  arch_bead: withBestSize(1, withArch('arch_bead', [])), // Bead arch (ARCH_SPECS arch_bead): C with a bullnose bead for its hood
  // Fred 2026-12-29 (all-around frames): each arch's all-around version, `<preset>_all` (ALL_AROUND_ARCHES; ARCH_SPECS
  // `<spec>_all`: the same arch, arch-surround.js SURROUND_MODES.all_around); best at 1 in, as the arches
  ...Object.fromEntries(ALL_AROUND_ARCHES.map(([, , preset, spec]) => [`${preset}_all`, withBestSize(1, withArch(`${spec}_all`, []))])),
  // 2026-10-11 (Fred, ref5): a mosaic -- ONE band of 12 square-tile rows (BAND_MOTIFS.greek_key), every tile the same size
  // (one brick height); widthIn = 12 rows at Set 1's own size. Best at the 0.75 in chip (Fred 2026-10-11 picked it): a 0.2
  // in tile pitch (0.166 in tiles), the band 2.4 in deep (at 0.375 in the 0.066 in tiles were a third grout)
  // Fred 2026-10-17 (seat E, via the advisor; MEASURED, tests/_scratch -- the full depth tiles a gable's own narrow
  // top collapses several primitives into one corner, overlapping neighbouring rows, and a few other templates ran
  // the band off the board entirely): tileFactor 0.75 -- same 12-row meander, each tile (and the band's own depth,
  // naturalWidth x 12) 0.75 of the size above. 36 of 38 templates x board-size lays clean at 0.75 (27 at 1.0); the
  // two still bad (T16 / T17 7x9) are recorded as known in tests/bricks-tip-fill-fans.test.js's own PATCH_KNOWN.
  // A board saved before this (frameBandTileFactor absent) keeps the OLD 1.0 via app-init.js MIGRATIONS.
  // Fred 2026-10-17 (via the advisor, scope turn): meanderCurves -- an arc (waist / arched head) lays the motif's own
  // curvePattern instead of going flat/flush there (the fresh-pick default). A board saved before this (frameBandMeanderCurves absent) keeps the OLD flat-on-arc via
  // app-init.js MIGRATIONS, same pattern as tileFactor.
  greek_key_mosaic: withBestSize(0.75, [
    { widthIn: 2.4, rows: 12, pattern: 'header', motif: 'greek_key', tileFactor: 0.75, meanderCurves: true },
  ]),
  craftsman_apron: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'header' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher' },
  ]),
  double_soldier: withBestSize(1.25, [
    { widthIn: 0.75, rows: 1, pattern: 'soldier' },
    { widthIn: 0.2, rows: 1, pattern: 'header' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier' },
  ]),
  english_frame: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'header' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher' },
    { widthIn: 0.2, rows: 1, pattern: 'header' },
  ]),
  stepped_fret: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher', motif: 'raised' },
    { widthIn: 0.2, rows: 1, pattern: 'header' },
  ]),
  tudor_frieze: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.8, rows: 4, pattern: 'header', motif: 'diaper' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier', motif: 'raised', insideRelief: 'recessed' },
  ]),
  corbelled_cornice: withBestSize(1, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher', motif: 'corbel_table' },
    { widthIn: 0.2, rows: 1, pattern: 'header', insideRelief: 'recessed' },
  ]),
  flemish_architrave: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'header' },
    { widthIn: 0.4, rows: 2, pattern: 'flemish' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier', insideRelief: 'recessed' },
  ]),
  chicago_dentil: withBestSize(1.25, [
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'dentil' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier', motif: 'raised', insideRelief: 'recessed' },
  ]),
  crenellated_battlement: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'dentil' },
    { widthIn: 0.2, rows: 1, pattern: 'header' },
  ]),
  art_deco_stepped: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'header' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher', motif: 'raised' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier' },
  ]),
  florentine_architrave: withBestSize(1.25, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.2, rows: 1, pattern: 'header' },
    { widthIn: 0.75, rows: 1, pattern: 'soldier', motif: 'raised' },
  ]),
  venetian_dentil: withBestSize(1, [
    { widthIn: 0.4, rows: 2, pattern: 'stretcher' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'dentil' },
    { widthIn: 0.2, rows: 1, pattern: 'header' },
  ]),
  // Fred 2026-10-14 ("some that are NARROWER ... 2 or 3 runners"): slim border runners, 0.2-0.4 in deep at their best size --
  // the narrowest preset before them is 1 in (header_band at 1.25 in). Every joint a mitre (tests/bricks-narrow-runners.test.js)
  slim_runner: withBestSize(0.75, [ // one raised course of small stretchers
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'raised' },
  ]),
  checker_tile_runner: withBestSize(0.75, [ // two rows of square tiles (header cells), raised checkerboard, solid corner squares
    { widthIn: 0.4, rows: 2, pattern: 'header', motif: 'checker' },
  ]),
  twin_runner: withBestSize(0.375, [ // two very thin courses, the outer raised
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'raised' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  // Fred 2026-10-14 ("3 more brick frames that use smaller bricks but not tiles, over 3 bands" -> six, more varied): three
  // courses of SHORT bricks (BAND_MOTIFS half_ / third_: the course's height, 1/2 or 1/3 of the brick length), best at
  // 1 in (Fred 2026-10-15: three bands survive on more narrow boards than at 1 1/4). `bond` (motif units, from the board's corner line): equal = joints stacked across bands. Every joint a mitre
  // (tests/bricks-short-brick-bands.test.js)
  half_running_bond: withBestSize(1, [ // half bricks in running bond, the middle course raised
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course', bond: 0 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course_raised', bond: 1 / 4 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course', bond: 0 },
  ]),
  // half bricks, joints stacked through all three courses, the outer course raised (halves, not thirds: stacked thirds are
  // nearly square and read as a tile grid -- shots/advisor/frames, first render)
  half_stack_bond: withBestSize(1, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course_raised', bond: 0 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course', bond: 0 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course', bond: 0 },
  ]),
  third_stepped_bond: withBestSize(1, [ // third bricks, each course a third of a brick on (the joints step), the inner raised
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'third_course', bond: 0 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'third_course', bond: 1 / 9 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'third_course_raised', bond: 2 / 9 },
  ]),
  half_slim_third: withBestSize(1, [ // raised half-brick courses either side of a slim course of thirds
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course_raised', bond: 0 },
    { widthIn: 0.12, rows: 1, pattern: 'stretcher', motif: 'slim_third_course', bond: 1 / 6 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course_raised', bond: 1 / 4 },
  ]),
  short_alternating: withBestSize(1, [ // every brick alternates raised / flush: thirds, halves, thirds a brick on (a checker)
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'third_course_alternating', bond: 0 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'half_course_alternating', bond: 1 / 4 },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'third_course_alternating', bond: 1 / 3 },
  ]),
  half_soldier_course: withBestSize(1, [ // half bricks standing as raised soldiers between two courses of thirds
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'third_course', bond: 0 },
    { widthIn: 0.375, rows: 1, pattern: 'stretcher', motif: 'half_soldier_raised' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'third_course', bond: 1 / 6 },
  ]),
  // frame-bands-abc (owner 2026-12-28, the frame mock sheet's "B Chequer band"): a stretcher course either side of two rows of
  // square tiles, raised and flush alternating (BAND_MOTIFS.checker, the legacy checker_tile_runner's own motif; its corner
  // squares solid raised). 1 in deep at its best size; every joint a mitre. A new preset: no saved board lays it.
  chequer_band: withBestSize(1, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.4, rows: 2, pattern: 'header', motif: 'checker' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  // Brick frame redo (Fred 2026-12-26, "Build it", BRICK-FRAME-SPEC.md section 5): the picker's Plain preset -- Bands 1 / 2 / 3
  // x Style Stretcher / Soldier / Header (FRAME_PICKER below). Every band ONE declared course (`rows`), so the band count and
  // depth never change with the brick size; every joint a mitre; best at 0.5 in (small boards: 4x6 reads at 0.4-0.5 in).
  plain_stretcher_1: withBestSize(0.5, [{ widthIn: 0.2, rows: 1, pattern: 'stretcher' }]),
  plain_stretcher_2: withBestSize(0.5, [{ widthIn: 0.2, rows: 1, pattern: 'stretcher' }, { widthIn: 0.2, rows: 1, pattern: 'stretcher' }]),
  plain_stretcher_3: withBestSize(0.5, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' }, { widthIn: 0.2, rows: 1, pattern: 'stretcher' }, { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  plain_soldier_1: withBestSize(0.5, [{ widthIn: 0.75, rows: 1, pattern: 'soldier' }]),
  plain_soldier_2: withBestSize(0.5, [{ widthIn: 0.75, rows: 1, pattern: 'soldier' }, { widthIn: 0.2, rows: 1, pattern: 'stretcher' }]),
  plain_soldier_3: withBestSize(0.5, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' }, { widthIn: 0.75, rows: 1, pattern: 'soldier' }, { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
  ]),
  plain_header_1: withBestSize(0.5, [{ widthIn: 0.2, rows: 1, pattern: 'header' }]),
  plain_header_2: withBestSize(0.5, [{ widthIn: 0.2, rows: 1, pattern: 'header' }, { widthIn: 0.2, rows: 1, pattern: 'stretcher' }]),
  plain_header_3: withBestSize(0.5, [
    { widthIn: 0.2, rows: 1, pattern: 'header' }, { widthIn: 0.2, rows: 1, pattern: 'stretcher' }, { widthIn: 0.2, rows: 1, pattern: 'header' },
  ]),
  // ORNAMENTAL BAND (Fred 2026-12-28, "Build: frame + corners first"; ornament-mock-evidence/NOTES.md): a strip, a course of
  // square ornament tiles, a strip -- every motif an ORNAMENT_MOTIFS entry (core/bricks/ornaments.js) cut DOWN from a flat
  // face (height-profile.js); the corners mitred (a corner ornament is the Corners picker's Rosette). `ornamentProfile` = the
  // band's declared profile (absent = each motif's own); the user's override (brickSettings.frameOrnamentProfile) wins.
  // photo 1's band: flower strips, Oak leaf cross / Rosette / plain tiles (the Rosette clean from 0.875 in: 1 in bricks)
  ornamental_band: withBestSize(1, [
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'orn_strip_flower' },
    { widthIn: 0.75, rows: 1, pattern: 'stretcher', motif: 'orn_tiles_photo' },
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'orn_strip_flower' },
  ]),
  // the bold motifs (clean at 0.625 in rounded) between a sawtooth strip and an egg-and-dart strip -- the egg-and-dart chip
  // carved (NOTES.md: its strip is 0.47 in at 1.25 in bricks, under its 0.625 in rounded minimum; Beveled carves it clean)
  ornamental_band_bold: withBestSize(1.25, [
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'orn_strip_sawtooth' },
    { widthIn: 0.75, rows: 1, pattern: 'stretcher', motif: 'orn_tiles_bold' },
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'orn_strip_egg', ornamentProfile: 'beveled' },
  ]),
  // the same, chip-carved (Beveled): it carves clean from 0.375 in, so it suits smaller bricks
  ornamental_band_beveled: withBestSize(1, [
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'orn_strip_sawtooth', ornamentProfile: 'beveled' },
    { widthIn: 0.75, rows: 1, pattern: 'stretcher', motif: 'orn_tiles_bold', ornamentProfile: 'beveled' },
    { widthIn: 0.3, rows: 1, pattern: 'stretcher', motif: 'orn_strip_egg', ornamentProfile: 'beveled' },
  ]),
  // brick-turned-units (owner 2026-12-28, approved from the drawn mocks frame_E_v2 / frame_candidates D): two courses of turned
  // units between stretcher borders, a plain quoin (QUOIN_TYPES.plain) in each corner square of the unit band; the borders
  // mitre. The wall inside sits one step down with the borders (insideRelief), the arrises at Max Height (the ratio rule).
  dogtooth_band: withBestSize(1, [
    { widthIn: 0.2, rows: 1, pattern: 'stretcher' },
    { widthIn: 0.4, rows: 2, pattern: 'stretcher', motif: 'dogtooth', corner: 'plain' },
    { widthIn: 0.2, rows: 1, pattern: 'stretcher', insideRelief: 'recessed' },
  ]),
  // one course of bullnose bricks mitred at every corner like a picture-frame moulding, the wall one step below it
  bullnose_band: withBestSize(1, [{ widthIn: 0.2, rows: 1, pattern: 'stretcher', motif: 'bullnose', insideRelief: 'recessed' }]),
}));

/**
 * Brick frame redo (Fred 2026-12-26, "Build it": None + 5 presets, each with 2-3 options): the Brick frame PICKER, declared
 * once. The card keeps ONE saved key, brickSettings.frameBandPreset (a FRAME_PRESETS id); the picker entry and the option
 * shown are LOOKED UP from it (framePickOf), never stored. Each entry's `axes` generate its segmented option rows (main/
 * brick-panel.js); each `options` row is one combination of axis values -> the FRAME_PRESETS id it lays. `start` = the
 * option a pick of the entry lands on (an axis the current option shares, e.g. Bands, carries over). An id no option names
 * is LEGACY: kept declared and laying exactly as before, hidden from the picker, shown as "Older preset" while a board uses it.
 */
const BANDS_AXIS = Object.freeze({ key: 'bands', label: 'Bands', values: Object.freeze([1, 2, 3]), labels: Object.freeze(['1', '2', '3']) });
/** A picker tile that is one look: no option axes, one option -> one FRAME_PRESETS id. */
const lookEntry = (id, label, preset) => Object.freeze({ id, label, axes: Object.freeze([]), start: Object.freeze({}), options: Object.freeze([Object.freeze({ preset })]) });
export const FRAME_PICKER = Object.freeze([
  Object.freeze({ id: 'none', label: 'None', axes: Object.freeze([]), start: Object.freeze({}), options: Object.freeze([Object.freeze({ preset: 'none' })]) }),
  Object.freeze({ id: 'plain', label: 'Plain', start: Object.freeze({ bands: 1, style: 'soldier' }),
    axes: Object.freeze([BANDS_AXIS, Object.freeze({ key: 'style', label: 'Style', values: Object.freeze(['stretcher', 'soldier', 'header']), labels: Object.freeze(['Stretcher', 'Soldier', 'Header']) })]),
    options: Object.freeze(['stretcher', 'soldier', 'header'].flatMap((style) => [1, 2, 3].map((bands) => Object.freeze({ bands, style, preset: `plain_${style}_${bands}` })))) }),
  // Fred 2026-12-28 ("put back these in the picker"): a LOOK is its own tile (axes [] like None), not a Look row under one entry
  ...[['apron', 'Apron', 'craftsman_apron'], ['twin', 'Twin soldier', 'double_soldier'], ['english', 'English', 'english_frame']].map(([id, label, preset]) => lookEntry(id, label, preset)),
  // the Quoin tile LEFT the picker (Fred 2026-12-28, the quoin system): a quoin is the Corners picker's (core/bricks/quoin-types.js),
  // any brick frame takes one; the frames lay bands only. Its plain_soldier_<n>_quoin presets are legacy ids (QUOIN_LEGACY)
  // the only entries that raise bricks (by choice): the 1.25x step rule, RELIEF_NEIGHBOUR_RATIO below
  ...[['dentil', 'Dentil', 'crenellated_battlement'], ['zigzag', 'Zigzag', 'zigzag_band'], ['diaper', 'Diaper', 'diaper_lattice']].map(([id, label, preset]) => lookEntry(id, label, preset)),
  // frame-bands-abc (owner 2026-12-28): the Chequer band, a raised look too
  lookEntry('chequer', 'Chequer', 'chequer_band'),
  // brick-turned-units (owner 2026-12-28): the turned-brick and bullnose looks (TOP_PROFILES), each its own tile
  ...[['dogtooth', 'Dogtooth', 'dogtooth_band'], ['bullnose', 'Bullnose', 'bullnose_band']].map(([id, label, preset]) => lookEntry(id, label, preset)),
  // lays only where the arch fits (detection: the option says why where it cannot -- arch-surround.js archTooNarrow)
  lookEntry('arch', 'Arch', 'arch_keystone'),
  // Fred 2026-12-28 ("C Arch head"): the arch over the head only, one plain course down the sides; lays where the frame has
  // straight jambs and the arch fits (detection: the option says why -- arch-surround.js archNoJambs / archTooNarrow). Its
  // own tile, one look (no Look row: the frame-looks-tiles rule, as the Arch)
  lookEntry('arch_head', 'Arch head', 'arch_head'),
  // Fred 2026-12-28 (arch types round 2): C's variants, each its own tile (one look, no option row); they lay where C lays
  ...ARCH_TYPE_TILES.map(([id, label, preset]) => lookEntry(id, label, preset)),
  // Fred 2026-12-29 (all-around frames): each arch's all-around version, its own tile after the arches (ALL_AROUND_ARCHES)
  ...ALL_AROUND_ARCHES.map(([id, label, preset]) => lookEntry(`${id}_all`, `${label} all around`, `${preset}_all`)),
  // ornamental tiles (Fred 2026-12-28): the Ornamental band family, one tile per look
  // (the "Ornamental beveled" tile left 2027-01-01, bricks-ui-cleanup: it was Ornamental bold + Ornament profile Beveled,
  // 0 cells apart -- one look, one way to pick it. Its preset stays declared for a saved board: FRAME_PICK_FOLDS below)
  ...[['ornamental', 'Ornamental', 'ornamental_band'], ['ornamental_bold', 'Ornamental bold', 'ornamental_band_bold']].map(([id, label, preset]) => lookEntry(id, label, preset)),
]);
/** Fred 2026-12-28 (Uneven lengths on the Brick frame -- RUSTIC above, the Wall's running-bond rule): which bands and presets
 *  take it, declared ONCE (read by the engine, contour-bands.js, per band; by the app, editor-brick-tool.js _layInput and
 *  main/brick-panel.js syncRusticRows, per preset). A band takes it when it is a plain COURSE (BRICK_PATTERNS kind 'course':
 *  stretcher / stack / soldier / header -- not an alternating bond, whose L / H rhythm is the look, nor an area band), with
 *  no motif of fixed geometry (a seq / grid motif -- dentil, corbel table, zigzag, diaper, Greek key, the short-brick
 *  courses -- keeps its lattice; a whole-band `fill` relief such as `raised` leaves the lengths free) and no quoin corner
 *  block. A preset takes it when it has bands, every band takes it, and it lays no arch (its voussoirs are fixed): Fred
 *  2026-12-28, the row is HIDDEN on any other preset (and the app sends nothing there), as the Wall's is off a running bond. */
export function bandTakesUnevenLengths(band) {
  if (!band || (BRICK_PATTERNS[band.pattern] || {}).kind !== 'course' || band.cornerStyle === 'block') return false;
  const motif = band.motif ? BAND_MOTIFS[band.motif] : null;
  return !band.motif || (!!motif && !!motif.fill && !motif.rows && !motif.grid);
}
export const frameTakesUnevenLengths = (bands, arch = null) => !arch && Array.isArray(bands) && bands.length > 0 && bands.every(bandTakesUnevenLengths);

/** The quoin system (Fred 2026-12-28): every quoin preset from before the Corners picker -> the plain bands it lays its stones
 *  on. A board saved on one loads as those bands + the Corners pick { type: 'plain', size, wrap: 'L' } (main/app-init.js
 *  MIGRATIONS 'quoin-picker'), laying exactly as before (tests/frame-preset-saved-boards-pin.test.js); the ids stay declared. */
export const QUOIN_LEGACY = Object.freeze({
  ...Object.fromEntries(QUOIN_VARIANT_OF.map((id) => [`${id}_quoin`, id])),
  quoin_corners: 'single_soldier',
});
/** The quoin system: a frame preset may SUGGEST a Corners pick (a quoin-types.js QUOIN_TYPES id) -- applied when the preset is
 *  picked (main/brick-panel.js setFrameBandPreset), never on load. Non-enumerable like bestSize (e.g. the Dogtooth band: Plain). */
export function withDefaultQuoin(typeId, bands) {
  return Object.defineProperty(bands, 'defaultQuoin', { value: typeId, enumerable: false });
}
/** A preset whose tile left the picker because another tile + a style row lays the same look: preset -> the tile's preset it
 *  reads as (bricks-ui-cleanup 2027-01-01). Read only: a saved board keeps its preset (it lays exactly as before, declared
 *  above) and shows as that tile, its style row showing the look (the Ornament profile row votes its bands' own profile:
 *  Beveled). Nothing is rewritten. */
export const FRAME_PICK_FOLDS = Object.freeze({
  ornamental_band_beveled: 'ornamental_band_bold', // = Ornamental bold + Ornament profile Beveled (0 cells apart)
});
/** The picker entry + option a FRAME_PRESETS id is, or { entry: null, option: null, legacy: true } for an id no option names. */
export function framePickOf(presetId) {
  if (FRAME_PICK_FOLDS[presetId]) return { ...framePickOf(FRAME_PICK_FOLDS[presetId]), folded: presetId };
  for (const entry of FRAME_PICKER) {
    const option = entry.options.find((o) => o.preset === presetId);
    if (option) return { entry, option, legacy: false };
  }
  return { entry: null, option: null, legacy: !!FRAME_PRESETS[presetId] };
}
/** The FRAME_PRESETS id a pick lands on: entry `entryId` with axis values `want` (each axis the entry has takes want's value
 *  when one of its options has it, else the entry's `start`). */
export function framePickPreset(entryId, want = {}) {
  const entry = FRAME_PICKER.find((e) => e.id === entryId);
  if (!entry) return null;
  const pick = {};
  for (const axis of entry.axes) pick[axis.key] = axis.values.includes(want[axis.key]) ? want[axis.key] : entry.start[axis.key];
  const option = entry.options.find((o) => entry.axes.every((a) => o[a.key] === pick[a.key]))
    || entry.options.find((o) => entry.axes.every((a) => o[a.key] === entry.start[a.key])) || entry.options[0];
  return option.preset;
}

/**
 * BRICK TYPES PER PATTERN (Fred 2026-12-28: "every wall and frame pattern that can do it should allow choosing brick types";
 * his picks: "Keep the look" -- a type is offered where it lays the pattern's look). The ONE table: each layer's row keyed by
 * its pattern CLASS (the Wall: wallPatternClassOf, read off BRICK_PATTERNS' own kind / family) or its picker entry (the
 * Brick frame: FRAME_PICKER ids -- a picker entry folding into another is a one-row change here). A row names the set
 * traits it takes, never set ids, so a new set lands by its own declaration (item 29: "appears by itself"):
 *   faces  -- BRICK_SETS `faces`: 'brick' (Red / Grey brick), 'block' (Grey stone, 1.57:1: reads as a block bond), 'square'
 *             (White rocks, Grey ashlar, 1:1: a bond or a weave of them is a square grid -- not its look). A set without
 *             `faces` (Brick 2, the parked 'mc' engine: lays nothing) is never offered.
 *   rings  -- false: only a set that lays a frame as COURSES (a stone RING, laysFrameRings, drops a Mixed / Raised / Quoin
 *             look: the mix, the motif, the quoins -- MEASURED: a Quoin in stone rings lays no quoin, piece for piece Plain's).
 *   legacy -- a Brick frame preset no picker option names: the sets it offered before (a bond set, or a set laying rings).
 *   anyOf  -- a list of rows: a set fits when it fits one of them (a row two trait sets make).
 *   maxScale -- the set fits only while the board's ONE Brick size (general-size, editor-brick-tool.js brickSizeOf: the size the
 *             lay uses) is at most this many times the set's own brickLengthIn -- MEASURED per row (a size-bound lay, e.g. an
 *             arch head's jamb stack that no longer fits); absent = any size.
 * Read by brickTypesFor only (editor-brick-tool.js elementSetId, main/brick-panel.js's Brick type row); null = no type (None).
 */
const ALL_FACES = Object.freeze(['brick', 'block', 'square']);
const KEEPS_A_BOND = Object.freeze({ faces: Object.freeze(['brick', 'block']) });
const ANY_TYPE = Object.freeze({ faces: ALL_FACES });
const BRICK_COURSES = Object.freeze({ faces: Object.freeze(['brick']) });
// batch-1228c (advisor 2026-12-29: "a type that never lays an arch on a tile must not be offered there"): the Arch head tiles,
// MEASURED per type on template_10 7x10, template_1 7x9 and 9x12, each at the type's own brick size, half and 1.5x
// (tests/arch-tiles-every-type.test.js) -- a brick face and White rocks (a stone RING set: its arch is laid in brick) lay the
// head everywhere a brick does; Grey stone (block faces) never lays one (archTooNarrow: tryHeadStack's no-overlap / wall-depth
// rules); Grey ashlar (square faces, courses) lays the Alternating / Banded / Bead heads at its own size on 7x10 and 9x12,
// the Head / Gauged / Stepped never at its own size (the Head only at half of it).
// general-size (2027-01-01): the frame lays at the board's ONE Brick size (1 1/4 in on a new board, was the preset's bestSize
// 1 in) -- MEASURED on the same boards: Grey ashlar's Alternating / Banded / Bead heads lay at its own 1 in and at none from
// 1.1-1.25 in up (archTooNarrow: its 1:1 blocks make the jamb stack too deep), so it is offered there up to its own size only
const WHITE_ROCKS_RING = Object.freeze({ faces: Object.freeze(['square']), rings: true }); // a stone RING set: its arch is laid in brick
const ARCH_HEAD_TYPES = Object.freeze({ anyOf: Object.freeze([BRICK_COURSES, WHITE_ROCKS_RING]) });
const ARCH_HEAD_SQUARE = Object.freeze({ anyOf: Object.freeze([BRICK_COURSES, WHITE_ROCKS_RING,
  Object.freeze({ faces: Object.freeze(['square']), rings: false, maxScale: 1 })]) });
export const BRICK_TYPE_FITS = Object.freeze({
  wall: Object.freeze({ none: null, bond: KEEPS_A_BOND, weave: KEEPS_A_BOND, tiles: ANY_TYPE, stone: ANY_TYPE }),
  frame: Object.freeze({
    none: null, plain: ANY_TYPE, arch: ANY_TYPE, mixed: BRICK_COURSES, raised: BRICK_COURSES,
    quoin: Object.freeze({ faces: ALL_FACES, rings: false }), // Grey ashlar lays courses with its quoins
    // batch-1228c: the picker's own tiles since each look became its own (FRAME_PICKER): Mixed's looks and Raised's take
    // their entry's row; the later motif bands (Chequer, Dogtooth, Bullnose) the Raised looks' (a fixed brick motif); the
    // Arch head tiles the types MEASURED to lay their head (ARCH_HEAD_TYPES / ARCH_HEAD_SQUARE above)
    apron: BRICK_COURSES, twin: BRICK_COURSES, english: BRICK_COURSES,
    dentil: BRICK_COURSES, zigzag: BRICK_COURSES, diaper: BRICK_COURSES,
    chequer: BRICK_COURSES, dogtooth: BRICK_COURSES, bullnose: BRICK_COURSES,
    arch_head: ARCH_HEAD_TYPES, arch_alt: ARCH_HEAD_SQUARE, arch_gauged: ARCH_HEAD_TYPES, arch_banded: ARCH_HEAD_SQUARE,
    arch_stepped: ARCH_HEAD_TYPES, arch_bead: ARCH_HEAD_SQUARE, // (the Keystone, the 'arch' entry: every type lays it, ANY_TYPE)
    // batch-1228d: the all-around tiles (arch-frame-rule, ALL_AROUND_ARCHES `<entry>_all`), MEASURED per type on the same
    // boards and sizes (tests/arch-tiles-every-type.test.js): every type lays each one's arch -- the Keystone's on all three
    // boards; the six head ones on template_10 7x10 (Grey stone and Grey ashlar too: the all-around band is not the head's
    // jamb stack), none of them on template_1 at any type or size (archTooNarrow, as on arch-frame-rule's own tip) -- so ANY_TYPE
    arch_all: ANY_TYPE, arch_head_all: ANY_TYPE, arch_alt_all: ANY_TYPE, arch_gauged_all: ANY_TYPE,
    arch_banded_all: ANY_TYPE, arch_stepped_all: ANY_TYPE, arch_bead_all: ANY_TYPE,
    // the Ornamental band family (ornament-tiles): a fixed motif course between strips -- the Raised looks' row
    ornamental: BRICK_COURSES, ornamental_bold: BRICK_COURSES,
    legacy: Object.freeze({ legacy: true }),
  }),
  brush: Object.freeze({ strokes: KEEPS_A_BOND }), // an open stroke lays courses (never a ring): a bond's rule
});
/** A set lays a closed frame's bands as stone RINGS: its band layout (`bandLayout`, else its own) is a band-capable pattern
 *  (White rocks, Grey stone) -- contour-bands.js setBandPattern's own rule. */
export function laysFrameRings(set) {
  const name = set && (set.bandLayout || set.layout);
  return !!(name && BRICK_PATTERNS[name] && BRICK_PATTERNS[name].bandCapable);
}
function typeFits(row, set, sizeIn) {
  if (!row) return false;
  if (row.anyOf) return row.anyOf.some((r) => typeFits(r, set, sizeIn));
  if (row.legacy) return set.layout === 'bond' || laysFrameRings(set);
  if (row.maxScale && sizeIn > 0 && set.brickLengthIn > 0 && sizeIn / set.brickLengthIn > row.maxScale + 1e-9) return false;
  return !!set.faces && row.faces.includes(set.faces) && (row.rings === undefined || laysFrameRings(set) === row.rings);
}
/** A Wall pattern's row in BRICK_TYPE_FITS.wall, from its declaration: none | stone (the fieldstone family) | tiles | bond (a
 *  course pattern) | weave (every other 2D pattern). */
export function wallPatternClassOf(patternId) {
  const def = BRICK_PATTERNS[patternId];
  if (!def) return 'bond'; // (an unknown id lays the default stretcher zone)
  if (def.kind === 'none') return 'none';
  if (patternId === 'fieldstone' || def.family === 'fieldstone') return 'stone';
  if (def.family === 'tiles') return 'tiles';
  return def.kind === 'course' || def.kind === 'course-alternating' ? 'bond' : 'weave';
}
/** The table row layer `kind` (wall | frame | brush; raisedBrush = brush) reads with these settings. */
export function brickTypeRowOf(kind, settings) {
  const s = settings || {};
  if (kind === 'wall') return BRICK_TYPE_FITS.wall[wallPatternClassOf(s.pattern)];
  if (kind === 'frame') {
    // (a quoin preset from before the Corners picker -- QUOIN_LEGACY: no tile of its own since, a loaded board is moved to Plain
    // + a Corners pick by MIGRATIONS 'quoin-picker' -- reads the Quoin row it was offered with)
    if (Object.prototype.hasOwnProperty.call(QUOIN_LEGACY, s.frameBandPreset)) return BRICK_TYPE_FITS.frame.quoin;
    const pick = framePickOf(s.frameBandPreset); // (an absent preset lays single_soldier: legacy)
    return pick.entry && pick.entry.id in BRICK_TYPE_FITS.frame ? BRICK_TYPE_FITS.frame[pick.entry.id] : BRICK_TYPE_FITS.frame.legacy;
  }
  return BRICK_TYPE_FITS.brush.strokes;
}
/** Every type some layer can take (one Brick type button each), declaration order. */
export function brickTypesAnywhere(sets = BRICK_SETS) {
  const rows = Object.values(BRICK_TYPE_FITS).flatMap((r) => Object.values(r));
  return sets.filter((set) => rows.some((row) => typeFits(row, set))).map((set) => set.id);
}
/** The brick types (BRICK_SETS ids, declaration order) layer `kind` offers with these settings; [] = none (None). `sizeIn`: the
 *  board's one Brick size the lay uses (a row's maxScale reads it; editor-brick-tool.js brickTypesFor passes brickSizeOf). */
export function brickTypesFor(kind, settings, sets = BRICK_SETS, sizeIn = null) {
  const row = brickTypeRowOf(kind, settings);
  return sets.filter((set) => typeFits(row, set, sizeIn)).map((set) => set.id);
}

/** A Wall course pattern (Stretcher, the weaves...) lays type `set` as a bond of its own faces when the table lists the type
 *  for those patterns (Grey stone); every other set keeps laying its own layout there, as before (a brick set's is 'bond' already;
 *  the parked Brick 2's 'grid', a saved board's: byte-identical). */
export const laysWallBond = (set) => !!set && typeFits(BRICK_TYPE_FITS.wall.bond, set);
/** Frame motifs phase 1: each motif preset's RECOMMENDED brick size (in) -- the biggest that still shows its structure,
 *  read off the approved mockups (shots/advisor/frames/mock_ref1-3.png). */
export const FRAME_PRESET_SIZES = Object.freeze(Object.fromEntries(
  ['dentil_corbel', 'recessed_panel', 'zigzag_band', 'diaper_lattice', 'soldier_string', 'dentil_cornice', 'greek_key_mosaic'].map((id) => [id, FRAME_PRESETS[id].bestSize])));

/**
 * Frame motifs phase 1 (2026-10-10, Fred's approved mockups shots/advisor/frames/mock_ref1-3.png, lighter = raised): every
 * laid piece of a motif band carries a RELIEF tag and the height map lifts or sinks it by the declared amount (added to its
 * heightOffset, so the app's height mask and engine.js sampleHeight read it with no further change; sampleHeight still clamps
 * the top to [0, reliefMaxIn]).
 */
// Fred 2026-10-11 (the motifs did not read in 3D: their 2D look is a tint, 3D has only this): raised 1/8 in -- a raised top
// reaches reliefIn + 1/8 = reliefMaxIn (the clamp keeps its crown at the cap); recessed -1/8 (Fred: "allow it, it's my
// responsibility" -- a recessed top sits AT the ground, level with the joints; he declined the guard that kept it above).
export const RELIEF_LEVELS = Object.freeze({ raised: 0.125, flush: 0, recessed: -0.125 });
/** Brick frame redo (Fred 2026-12-26, "Share of Max Height"): on a board whose brickSettings.reliefRule is 'share' (new
 *  boards 2026-12-26 .. 2026-12-27; since then 'ratio', below) a relief level is a SHARE of the board's Max Height (reliefIn), never inches: a raised piece
 *  stands AT Max Height and every other piece of a frame that raises anything sits RELIEF_SHARE x Max Height lower (raised
 *  = Max Height, flush = (1 - share) x Max Height, recessed = (1 - 2 x share) -- at the ground for the declared 0.5), so a
 *  raised brick never stands above Max Height (it was +1/8 in: 0.065 + 0.125 = 0.19 in on Pascal 4x6). A wall's
 *  insideRelief takes the same share of Max Height, the wall itself not lowered. A board saved before has no reliefRule:
 *  main/app-init.js MIGRATIONS 'relief-share-legacy' writes 'absolute', RELIEF_LEVELS as before (band-motif.js
 *  shareRelief, applied once in engine.js generateBricks). */
export const RELIEF_SHARE = 0.5;
export const RELIEF_SHARE_LEVELS = Object.freeze({ raised: RELIEF_SHARE, flush: 0, recessed: -RELIEF_SHARE });
/** brick-relief-ratio (Fred 2026-12-27, on Claude 64: "a band shouldn't be higher than 1.25x its direct neighbour"): on a
 *  board whose brickSettings.reliefRule is 'ratio' (a new board, core/state.js DEFAULT) the relief levels are STEPS of one
 *  ratio below Max Height: a frame that raises anything stands its raised pieces at Max Height, its flush (untagged) pieces
 *  one step lower and its recessed ones two (100% / 80% / 64% of Max Height); a frame that raises nothing keeps its plain
 *  pieces at Max Height and its recessed ones one step down (a wall's insideRelief too, the wall itself not lowered).
 *  Neighbouring levels are never more than the ratio apart. A board saved on 'share' / 'absolute' keeps its rule (a load
 *  replaces brickSettings whole; absent = 'absolute', MIGRATIONS 'relief-share-legacy'). band-motif.js ratioRelief applies it,
 *  once, in engine.js generateBricks. */
export const RELIEF_NEIGHBOUR_RATIO = 1.25;
export const RELIEF_STEPS = Object.freeze({ raised: 0, flush: 1, recessed: 2 });
/** A relief level's top as a share of Max Height, RELIEF_STEPS[level] ratio steps down (raised 1, flush 0.8, recessed 0.64). */
export const reliefRatioShare = (steps) => RELIEF_NEIGHBOUR_RATIO ** -Math.max(0, steps);
export const RELIEF_RULES = Object.freeze(['absolute', 'share', 'ratio']);
/** frame-accent-lift (Fred 2026-12-29, on papa Hourglass: "the preset still have hardcoded height mixed in"; then "Tout seuls
 *  a l'ouverture" + "Oui, tout appliquer", seen on .evidence/frame-accent-lift/papa_new_heights_sheet.png): the NEW-board height
 *  set every board opens with -- the relief rule (no fixed +1/8 in on raised pieces), one kind (no +-0.015 in jitter per brick,
 *  no odd samples), the stand model (every brick stands exactly Height over the surface, its joints the real Grout depth below
 *  the tops; a legacy board's feature Lift no longer adds) -- each key at core/state.js DEFAULT.brickSettings, and the keys
 *  cleared back to absent (the frame's Accent lift: absent = the new rule's own step). main/app-init.js MIGRATIONS
 *  'new-brick-heights' writes it at load (the owner's override of AGENTS.md rule 3 for this one change). */
export const NEW_BRICK_HEIGHTS = Object.freeze({ keys: Object.freeze(['reliefRule', 'uniformBricks', 'heightModel']), clears: Object.freeze(['frameAccentLiftIn']) });
/** The relief rule a board's settings lay with: 'share' / 'ratio' only when it says so; absent (a saved board) = 'absolute'. */
export const reliefRuleOf = (settings) => (settings && (settings.reliefRule === 'share' || settings.reliefRule === 'ratio') ? settings.reliefRule : 'absolute');
/** Bricks' HEIGHT MODEL (owner 2026-12-27: "height should move grout too, and grout depth is grout depth"; "That doesn't make
 *  sense to link height and wear, what if there no wear"). 'stand' (a NEW board, core/state.js DEFAULT): the Height
 *  (reliefIn) = how far the bricks AND their grout stand above the surface; the joints sit Grout depth below the brick tops
 *  (Flush: at them); each top rounds over brickSettings.topRoundIn, keeps its set's own crown and wears (photo detail) by
 *  the board's ONE Wear (brickSettings.surfaceWear, its depth WEAR_DEPTH_PER_WEAR in per unit: editor/brick-surface-styles.js boardWearLook), never scaled by the Height (editor/editor-brick-height-mask.js standSet); each brick pass is SET over the surface, never added onto
 *  the bricks before it (core/engine/apply-stamp-layers.js), so it replaces the bricks' Lift. 'legacy' (a saved board:
 *  main/app-init.js MIGRATIONS 'brick-height-legacy'): the whole top shape scales with the Height over the terrain, joints
 *  recess below the terrain -- today's maths exactly. */
export const HEIGHT_MODELS = Object.freeze(['legacy', 'stand']);
export const heightModelOf = (settings) => (settings && settings.heightModel === 'stand' ? 'stand' : 'legacy');
/** settings-overlap (the advisor, applying Fred's "everything follows Height", 2026-12-29): the Height (reliefIn) at which a
 *  quoin's declared face / edge cut depths (height-profile.js QUOIN_FACE, the chamfer / bevel / round edges) and an ornament's
 *  ground depth (ornaments.js ORNAMENT_DEPTH_IN, a motif's own depthIn) are the inches they declare -- the new-board Height
 *  (core/state.js DEFAULT reliefIn) they were drawn and tuned at. On a 'stand' board every such depth is x Height / this
 *  (editor/editor-brick-height-mask.js), so a low board's corner stones and ornaments no longer cut below its surface; on a
 *  'legacy' board the whole top shape already scaled with the Height. */
export const FACE_CUT_REF_HEIGHT_IN = 0.125;
/** The sets' SHAPES, by version (owner 2026-12-28: "Grey and white yes diff", picked C off
 *  .evidence/brick-set-shapes/sheet_pairs_wear0.png): heightProfile values over a set's own declared ones, per set id
 *  (core/bricks/height-profile.js reads them). brickSettings.setShapes names the version a board carves with: a NEW board 2
 *  (core/state.js DEFAULT), a saved one 1 = every set as declared (main/app-init.js MIGRATIONS 'set-shapes-v1').
 *    2: White rocks (3) round river rocks -- a round dome (crownRound), no ridges, crown 0.35, soft 0.08 in shoulder;
 *       Grey stone (5) a level split slab -- crown 0.08 risen within a 0.04 in rim, crisp 0.02 in shoulder, each stone
 *       leaning its own seeded way (tiltIn 0.05 in). */
export const SET_SHAPES = Object.freeze({
  1: Object.freeze({}),
  2: Object.freeze({
    3: Object.freeze({ crown: 0.35, edgeRadiusIn: 0.08, crownRound: true }),
    5: Object.freeze({ crown: 0.08, edgeRadiusIn: 0.02, crownReachIn: 0.04, tiltIn: 0.05 }),
  }),
});
/** The shape version a board's settings carve with: absent (a saved board, before its migration) = 1. */
export const setShapesOf = (settings) => (settings && SET_SHAPES[settings.setShapes] ? settings.setShapes : 1);
/** `set` in the shape version `version` (the one resolver: the height mask, the shoulder a board starts from). The set
 *  itself when that version declares nothing for it. */
export function shapedSet(set, version) {
  const over = set && (SET_SHAPES[version] || {})[set.id];
  return over ? { ...set, heightProfile: { ...(set.heightProfile || {}), ...over } } : set;
}
/** 'Wall sits' (owner 2026-12-27, replaces Top Follow / Flat and the card's Smooth ground): what the bricks stand on, one
 *  choice -- `id` is the value brickSettings.brickTopMode stores (absent = 'organic', a saved board's Follow terrain).
 *  `smoothIn`: the surface under the bricks is the terrain smoothed with this Gaussian sigma (inches) -- 0.5 in: about one
 *  brick, so each brick stands level-ish while the wall still follows the board's hills. Labels: core/frame-labels.js. */
export const WALL_SITS = Object.freeze([
  Object.freeze({ id: 'flat', labelKey: 'brickTopFlat', smoothIn: 0 }), // each brick a flat tile on the plane under it
  Object.freeze({ id: 'smooth', labelKey: 'brickTopSmooth', smoothIn: 0.5 }),
  Object.freeze({ id: 'organic', labelKey: 'brickTopFollow', smoothIn: 0 }), // every point follows the terrain
]);
export const wallSitsOf = (settings) => WALL_SITS.find((w) => w.id === (settings && settings.brickTopMode)) || WALL_SITS[2];
/** Brick frame redo (Fred 2026-12-26, "one kind, one height"): a set laid with brickSettings.uniformBricks on -- every base
 *  brick one kind and one height: no height jitter, no odd samples, no random chips (a copy; the declared set is frozen).
 *  The crown, the edge and the photo detail stay: they are the same rule on every brick. Read by the ONE set resolution of
 *  a lay (editor-brick-tool.js resolvedSetFor) and of the height mask (opts.uniform). */
export function uniformSet(set) {
  if (!set) return set;
  // (the odd samples leave the pool too: a band piece picks from every sample, piece-plan.js pickSample, not at oddSampleRate)
  const samples = Array.isArray(set.samples) && set.samples.some((x) => !x.odd) ? set.samples.filter((x) => !x.odd) : set.samples;
  return { ...set, samples, heightJitterIn: 0, oddSampleRate: 0, heightProfile: { ...(set.heightProfile || {}), chipRate: 0 } };
}
/** brick-turned-units (owner 2026-12-28, approved from drawn mocks: "brick is turn simply"): a piece's TOP PROFILE -- the
 *  shape of its top across one line on the board (its AXIS), alongside today's plain and flat (topFlat) tops. A piece
 *  carrying `top` = { profile, axis } rises from the JOINT FLOOR at its edges to its top (Max Height for a raised piece)
 *  on the axis; `section` names the rise (height-profile.js topProfileShare):
 *    ridge -- a plain brick turned 45 deg in plan: two sloped faces meeting at an ARRIS on the axis (not a pyramid)
 *    round -- a half-round top (a bullnose), highest on the axis
 *  Who lays it says where the axis runs: a band motif's `top` + `topAxis` ('across' the band through each piece, or
 *  'along' the row's centre line), a Wall accent's units (the arris up the course). */
export const TOP_PROFILES = Object.freeze({
  // ridgeAngle (Fred 2026-12-28, "Can't it be 90?" -> a slider): the RIDGE ANGLE, 90 = a real turned brick (the arris a right
  // angle, 45 deg faces: the valleys half a unit's width below the arris, ~0.29 in on a 1 in brick), lower = flatter (each
  // face rises at half the angle; 20 = the first build's ~10 deg faces). The slope runs from the arris (at Max Height) down
  // to the valley, below the joint floor and, deep enough, below the bricks' base: no clamp (the board's thin / through
  // spot badge detects it). Per element: a Dogtooth band's frameBandRidgeAngle[i], a panel's accent.params.ridgeAngle.
  turned: Object.freeze({ section: 'ridge', ridgeAngle: Object.freeze({ default: 90, min: 10, max: 90, step: 5, label: 'Ridge angle (°)',
    title: '90° = a real turned brick (45° faces); lower = flatter' }) }),
  bullnose: Object.freeze({ section: 'round' }),
});
/** The turned unit's pitch along a course, as a share of a wall brick's pitch (brick + joint): MEASURED on the owner's
 *  photo (shots: presets-mock-evidence wall_F_v2), 63-65 px units against a ~105 px local brick pitch. */
export const TURNED_UNIT_PITCH = 0.6;
/** A turned top's ridge angle (deg): the element's own when a number, else the declared default (TOP_PROFILES.turned). */
export const ridgeAngleOf = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : TOP_PROFILES.turned.ridgeAngle.default);
/** brick-turned-units (owner 2026-12-28, "use a plain quoin on each corner, we'll get quoin types later"): the CORNER
 *  TYPES a band can declare (`corner` on a FRAME_PRESETS band): its corner square is ONE block filling the band's depth
 *  (contour-bands.js: row 0 lays it, the band's other rows stop square one joint off it; the bands outside and inside
 *  keep their mitres). Each type is data: `relief` = the block's level (RELIEF_LEVELS), `top` = a TOP_PROFILES id or
 *  null (a plain brick top). A new quoin type is one more entry here. */
export const QUOIN_TYPES = Object.freeze({
  // accent-lift-only (Fred 2027-01-01): a corner block is a stone, so an ACCENT (was 'flush', at the borders' height): it
  // stands the board's one Accent lift from the plain bricks, as every Corners pick's stone (quoin-types.js QUOIN_RELIEF)
  plain: Object.freeze({ relief: 'raised', top: null }), // a flat square block
});
/** A motif tile's cell characters (BAND_MOTIFS grid tiles). */
export const RELIEF_CHARS = Object.freeze({ R: 'raised', '.': 'flush', S: 'recessed' });

/**
 * The band MOTIF: a repeating sequence (or 2D on/off pattern) of RAISED / FLUSH / RECESSED pieces along a band's run -- one
 * shared mechanism (core/bricks/band-motif.js), each motif pure data. A FRAME_PRESETS band names one as `motif`.
 *   fill            -- every piece of the band (all rows, corner pieces included) takes this relief; the band's own pattern
 *                      lays the pieces as before.
 *   unit            -- 'L' or 'H': the module lengths below are in brick lengths or brick heights (of the scaled set).
 *   rowDepth        -- one row's depth, in brick heights (default 1 = a course).
 *   rows            -- 1D runs, one entry per row (outer -> inner): `seq` = the cycled [modules, relief] slots, `offset` = the
 *                      phase of the seq (modules) from the band's corner line, so rows of one band line up (the corbel's
 *                      header sits centred under its stretcher). A MODULE includes one joint: a slot of m modules lays a
 *                      piece m x unit - joint long, so the lattice is exact. Each run's first and last piece (the mitred
 *                      corner pieces, and a run's end closer) take `ends`.
 *   grid            -- 2D on/off on square cells (unit 'H', one cell per module per row): `tile` rows (outer -> inner) of
 *                      RELIEF_CHARS, repeated along the run from its start corner; `corner` = an R x R tile for the cells of
 *                      the corner square (column < R from either end of a run, R = the band's rows), e.g. a diamond.
 * The lattice is anchored at the band's corner line at a right-angle mitre (each deeper row starts one row-depth further
 * along). On a curve (an arc run) a 1D sequence still runs along the arc; a grid cannot (its columns do not line up row to
 * row on a curve) and is laid FLUSH there, as are a corner's fan slices and a quoin.
 */
export const BAND_MOTIFS = Object.freeze({
  raised: { fill: 'raised' },
  // dentil course: header ends (half a brick) raised, spaced half a brick apart (Ref 1)
  dentil: { unit: 'L', rows: [{ seq: [[0.5, 'raised'], [0.5, 'flush']] }], ends: 'raised' },
  // corbel table: inverted T -- a raised stretcher (outer row) over a raised header centred under it (inner row) (Ref 1)
  corbel_table: { unit: 'L', rows: [
    { seq: [[1, 'raised'], [0.75, 'flush']] },
    { offset: 0.25, seq: [[0.5, 'raised'], [1.25, 'flush']] },
  ], ends: 'raised' },
  // the cornice's dentils: half-brick dentils a course and a half deep (Ref 3). accent-lift-only (Fred 2027-01-01, "only keep
  // the accent lift slider"): the gaps between them are plain (were recessed) -- one accent level, the dentils, which the
  // board's one Accent lift raises or sinks; a recessed gap would have risen with them and hidden the dentils
  cornice_dentil: { unit: 'L', rowDepth: 1.5, rows: [{ seq: [[0.5, 'raised'], [0.25, 'flush']] }], ends: 'raised' },
  // header grid, raised zigzag 2 squares thick through 4 courses; diamond corner blocks (Ref 2). Fred 2026-10-11 ("looks
  // like scattered light squares"): the period-4 tile read as noise even drawn by relief alone -- now a SYMMETRIC V, period 6
  // (down 3 courses, up 3), its arms 2 cells thick, each course's cells overlapping the next course's (one continuous
  // figure); compared in shots/seatE/relief (before / a lopsided 6 / this)
  // raisedTop / joinRaised (Fred 2026-10-11, the 3D read): its raised pieces are flat-topped plateaus and the joints between
  // two raised neighbours are filled up to them -- a V arm reads as ONE ridge (band-motif.js tagMotifRow; the height mask)
  zigzag: { unit: 'H', raisedTop: 'flat', joinRaised: true, grid: { tile: ['RR...R', '.RR.RR', '..RRR.', '...R..'], corner: ['.RR.', 'RRRR', 'RRRR', '.RR.'] } },
  // header grid, raised diamond lattice through 5 courses; diamond corners (Ref 2). 2026-10-11 (the zigzag's fault: lines
  // of single cells met only at corners) -- period 6, hollow diamonds 2 cells thick, touching side to side
  diaper: { unit: 'H', raisedTop: 'flat', joinRaised: true, grid: { tile: ['..RR..', '.RRRR.', 'RR..RR', '.RRRR.', '..RR..'], corner: ['..R..', '.RRR.', 'RRRRR', '.RRR.', '..R..'] } },
  // Greek key MOSAIC (Fred 2026-10-11, shots/advisor/frames/ref5_greek_key_mosaic.jpg: "one more frame with this spiral
  // mosaic", "so much smaller tiles"): square tiles, green = raised, white = flush. Rows 3-8 are the photo's meander read
  // cell by cell (period 6: a top bar, a spiral hook hanging from it, a full-height stem, the solid baseline); a white /
  // green / white strip either side of it. Corner: the strips turn as an L; the key's corner is a concentric square (ring +
  // 2x2 centre), symmetric about the diagonal (both runs read it). Flat raised tops with the joints between raised neighbours
  // filled (as the zigzag / diaper): the key reads as continuous strokes, not a scatter of green tiles.
  // curvePattern (Fred 2026-10-18, via the advisor): the key does NOT go round a curve (its columns do not line up row to
  // row there); a band with meanderCurves on lays this plain pattern along each arc row instead (band-motif.js
  // CURVE_PATTERNS: rings | along | plain). Flush on an arc when the band's meanderCurves is off (a saved board).
  greek_key: { unit: 'H', raisedTop: 'flat', joinRaised: true, curvePattern: 'meander', shortPattern: 'rings', fanStartPattern: 'rings', grid: {
    tile: ['......', 'RRRRRR', '......', 'RRRR.R', '...R.R', '.R.R.R', '.RRR.R', '.....R', 'RRRRRR', '......', 'RRRRRR', '......'],
    corner: [
      '............',
      '.RRRRRRRRRRR',
      '.R..........',
      '.R.RRRRRRRRR',
      '.R.R....R...',
      '.R.R.RR.R...',
      '.R.R.RR.R...',
      '.R.R....R...',
      '.R.RRRRRRRRR',
      '.R.R....R...',
      '.R.R....R.RR',
      '.R.R....R.R.',
    ] } },
  // 2026-10-14 (the narrow runners): a two-row checkerboard of square tiles; each corner square solid raised
  checker: { unit: 'H', grid: { tile: ['R.', '.R'], corner: ['RR', 'RR'] } },
  // 2026-10-14 (Fred: "smaller bricks but not tiles ... small as in not as long"): SHORT bricks, the course's own height and
  // 1/2 or 1/3 of the brick length -- the seq length (unit 'L') IS that length factor. Bond across bands: the band's `bond`
  // (FRAME_PRESETS, band-motif.js motifRowPlan). maxPieceFactor 1.5 (Fred 2026-10-15): no end closer or merged piece longer
  // than 1.5 x the motif's own brick (band-motif.js motifRowPlan)
  half_course: { unit: 'L', maxPieceFactor: 1.5, rows: [{ seq: [[1 / 2, 'flush']] }] },
  half_course_raised: { unit: 'L', maxPieceFactor: 1.5, rows: [{ seq: [[1 / 2, 'raised']] }], ends: 'raised' },
  half_course_alternating: { unit: 'L', maxPieceFactor: 1.5, rows: [{ seq: [[1 / 2, 'raised'], [1 / 2, 'flush']] }] },
  third_course: { unit: 'L', maxPieceFactor: 1.5, rows: [{ seq: [[1 / 3, 'flush']] }] },
  third_course_raised: { unit: 'L', maxPieceFactor: 1.5, rows: [{ seq: [[1 / 3, 'raised']] }], ends: 'raised' },
  third_course_alternating: { unit: 'L', maxPieceFactor: 1.5, rows: [{ seq: [[1 / 3, 'raised'], [1 / 3, 'flush']] }] },
  // a slim course, 0.6 of a course deep (the thinner middle band)
  slim_third_course: { unit: 'L', maxPieceFactor: 1.5, rowDepth: 0.6, rows: [{ seq: [[1 / 3, 'flush']] }] },
  // half bricks standing as soldiers across the band: one course height along, half a Set 1 brick length deep (0.375 / 0.2)
  half_soldier_raised: { unit: 'H', maxPieceFactor: 1.5, rowDepth: 1.875, rows: [{ seq: [[1, 'raised']] }], ends: 'raised' },
  // ORNAMENTAL TILES (Fred 2026-12-28): a slot's optional THIRD entry names its ornament (core/bricks/ornaments.js
  // ORNAMENT_MOTIFS; null = a plain tile); band-motif.js tagMotifRow puts it on the run's inner pieces (a corner / closer piece
  // stays plain). Tiles are a brick length square (3.75 H = L - the joint); strips cut 3 cells long.
  orn_strip_flower: { unit: 'H', rowDepth: 1.5, rows: [{ seq: [[4.5, 'flush', 'five_petal']] }] },
  orn_strip_sawtooth: { unit: 'H', rowDepth: 1.5, rows: [{ seq: [[3.15, 'flush', 'sawtooth']] }] },
  orn_strip_egg: { unit: 'H', rowDepth: 1.5, rows: [{ seq: [[3.825, 'flush', 'egg_dart']] }] },
  orn_strip_bead: { unit: 'H', rowDepth: 1.5, rows: [{ seq: [[4.05, 'flush', 'bead']] }] },
  orn_strip_bead_reel: { unit: 'H', rowDepth: 1.5, rows: [{ seq: [[4.95, 'flush', 'bead_reel']] }] },
  orn_tiles_photo: { unit: 'H', rowDepth: 3.75, rows: [{ seq: [[3.75, 'flush', 'leaf_cross'], [3.75, 'flush', 'rosette'], [3.75, 'flush', null]] }] },
  orn_tiles_bold: { unit: 'H', rowDepth: 3.75, rows: [{ seq: [[3.75, 'flush', 'bold_rosette'], [3.75, 'flush', 'tudor_rose'], [3.75, 'flush', null]] }] },
  // brick-turned-units (owner 2026-12-28): two courses of TURNED units (TOP_PROFILES.turned, the arris across the band), the
  // second offset half a unit. `fit: 'run'` (band-motif.js motifRowPlan): each straight run between two square ends lays a
  // whole number of units, their pitch shared out from TURNED_UNIT_PITCH so the run comes out exact -- the first course
  // whole units, the offset course a half unit (one face, its arris on the run's end) at each end; joints stay the joint
  // (the joint rule). The slot length is the unit's pitch in brick lengths.
  dogtooth: { unit: 'L', fit: 'run', top: 'turned', topAxis: 'across', rows: [{ seq: [[TURNED_UNIT_PITCH, 'raised']] }, { seq: [[TURNED_UNIT_PITCH, 'raised']] }], ends: 'raised' },
  // a bullnose course: every piece raised with a half-round top along the row's centre line, so a mitred corner piece
  // reads the same section as the run beside it (a moulding's mitre)
  bullnose: { fill: 'raised', top: 'bullnose', topAxis: 'along' },
});

/**
 * Board size "Scale to fit" (Fred 2026-12-27; core/board-scale.js): the factor the inches a preset DECLARES are laid at --
 * a band's widthIn (FRAME_PRESETS / BRUSH_PRESETS) and an arch's stones (arch-surround.js ARCH_SPECS, archSpecAt). ONE
 * stored value, brickSettings.presetScale; absent (every board saved before it existed) = 1, the lay byte-identical
 * (tests/board-scale-preset-scale-pin.test.js). Scale to fit multiplies it by the step's s, as it does every brick size.
 */
export const PRESET_SCALE_DEFAULT = 1;
export function presetScaleOf(settings) {
  const v = settings && Number(settings.presetScale);
  return Number.isFinite(v) && v > 0 ? v : PRESET_SCALE_DEFAULT;
}
/** A preset's band list at factor `k`: each band's widthIn times k (a new list; its non-enumerable riders -- arch,
 *  bestSize, cornerScale -- carried over as they were). k = 1 = the list itself. */
export function bandsAtPresetScale(bands, k = PRESET_SCALE_DEFAULT) {
  if (!Array.isArray(bands) || !(k > 0) || k === PRESET_SCALE_DEFAULT) return bands;
  const out = bands.map((b) => (b && Number.isFinite(b.widthIn) ? { ...b, widthIn: b.widthIn * k } : b));
  for (const key of Object.getOwnPropertyNames(bands)) {
    if (key === 'length' || /^\d+$/.test(key)) continue;
    Object.defineProperty(out, key, Object.getOwnPropertyDescriptor(bands, key));
  }
  return out;
}

/**
 * T86 item 7 (Fred: "add brick orientation and patterns for brush", refined by the advisor: "a
 * brush line can have a few brick patterns, maybe 2 and 3 bricks wide" -- "the brush = the SAME
 * band list as the frame ... laid along an OPEN path instead of a closed contour, rows offset
 * either side of the stroke centreline"). The SAME declared shape as `FRAME_PRESETS` above (so
 * `bricksContourBands` consumes either identically) -- `contour-bands.js`'s own `opts.closed:false,
 * opts.centered:true` is what makes a brush stroke's own bands straddle its centreline instead of
 * nesting inward from an outer edge; these presets never need to know that themselves. A
 * deliberately SMALL, named set (not all 7 FRAME_PRESETS) -- a thin stroke reads differently from a
 * wide frame band, so only the combinations Fred actually asked for are declared.
 */
export const BRUSH_PRESETS = Object.freeze({
  stretcher_1: [{ widthIn: 0.2, pattern: 'stretcher' }],
  stretcher_2_running: [{ widthIn: 0.4, pattern: 'stretcher' }], // 2 rows, one band -- running bond's own staggerFrac (0.5) already alternates row-to-row, no second band needed
  flemish_soldier_flemish_3: [
    { widthIn: 0.2, pattern: 'flemish' },
    { widthIn: 0.75, pattern: 'soldier' },
    { widthIn: 0.2, pattern: 'flemish' },
  ],
});

/**
 * PATTERN DEFAULTS (Fred 2026-10-11: "patterns aren't all bricks" -- pavers, blocks, mosaics): every pattern declares its
 * default SIZE (in, the absolute size the element lays at: scaleFor = size / its set's own length) and GROUT (joint width,
 * depth, profile). GENERAL SIZE (Fred 2027-01-01): the size and the joint are the board's ONE each (brickSettings.brickSizeIn /
 * groutWidthIn / groutDepthIn, editor-brick-tool.js BOARD_LOOKS), their default BRICK_PATTERN_DEFAULTS' -- a pattern's own size /
 * joint rows no longer reach them (a frame preset's bestSize stays a hint). BRICK_PATTERN_DEFAULTS is the fallback every pattern starts from; each table
 * below lists only what a pattern changes. groutWidthIn null = the element's brick set's own declared joint.
 */
// size: Fred 2026-10-05's new-board 1 1/4 in; the joint depth is Set 1's own declared one (audit C4: never a second guess);
// a new board's joints are Recessed (Fred, turn 207)
export const BRICK_PATTERN_DEFAULTS = Object.freeze({ sizeIn: 1.25, groutWidthIn: null, groutDepthIn: BRICK_SETS.find((x) => x.id === 1).grout.depthIn, groutProfile: 'recessed' });
/** the Wall's patterns (BRICK_PATTERNS ids): none differs yet (non-brick defaults come as rows, Fred 2026-10-11) */
export const WALL_PATTERN_DEFAULTS = Object.freeze({});
/** the Brick frame's presets: their size is the preset's bestSize (withBestSize, above); other values per preset here */
export const FRAME_PRESET_DEFAULTS = Object.freeze({
  // Fred's colour plan (2026-10-14): the Greek key's green / white are its motif / field (core/bricks/palette.js paletteOf)
  greek_key_mosaic: Object.freeze({ colours: Object.freeze({ motif: '#3f8f72', field: '#f2efe6' }) }),
});
/** the Brush's presets (BRUSH_PRESETS ids): none differs yet */
export const BRUSH_PRESET_DEFAULTS = Object.freeze({});
/** Which pattern registry an element reads, and which brickSettings key holds its pick (raisedBrush paints the Brush's). */
export const ELEMENT_PATTERN = Object.freeze({
  wall: Object.freeze({ key: 'pattern', table: WALL_PATTERN_DEFAULTS }),
  frame: Object.freeze({ key: 'frameBandPreset', table: FRAME_PRESET_DEFAULTS }),
  brush: Object.freeze({ key: 'brushBandPreset', table: BRUSH_PRESET_DEFAULTS }),
});
/** A pattern's defaults: the fallback, its bestSize (a frame preset), then its own table row. `kind` wall | frame | brush. */
export function patternDefaultsOf(kind, id) {
  const spec = ELEMENT_PATTERN[kind];
  const best = kind === 'frame' && FRAME_PRESETS[id] && FRAME_PRESETS[id].bestSize;
  return { ...BRICK_PATTERN_DEFAULTS, ...(best ? { sizeIn: best } : {}), ...((spec && spec.table[id]) || {}) };
}

export function brickSetById(id) {
  return BRICK_SETS.find((s) => s.id === id) || null;
}

/** Fred 2026-12-27 (joint width 0 is allowed: the bricks touch, no grout). A rule MEASURED IN JOINTS -- a scan step, a
 *  corner's arm, a pocket cap (tip-fill.js, layouts/fieldstone.js) -- reads this yardstick, never the joint itself: a
 *  joint > 0 is its own yardstick (every lay with a joint byte-identical); a zero joint reads the set's own declared
 *  joint, else NO_JOINT_YARDSTICK_SHARE of the brick's height. A step of joint / 4 = 0 never advanced (the page froze). */
export const NO_JOINT_YARDSTICK_SHARE = 0.17; // Set 1's declared joint over its brick height (0.034 / 0.2)
export function jointYardstickIn(set) {
  const J = set && set.grout && set.grout.widthIn;
  if (J > 0) return J;
  const declared = set && brickSetById(set.id), dJ = declared && declared.grout && declared.grout.widthIn;
  if (dJ > 0) return dJ;
  return NO_JOINT_YARDSTICK_SHARE * ((set && (set.brickHeightIn || set.brickLengthIn)) || 1);
}

/** Fred 2026-10-11 (EDGE TAPER: "the current ones seem particularly tapered, fine, but I want to control it"): the
 *  per-element override of a set's heightProfile.edgeRadiusIn (the shoulder's reach), 0 = a sharp edge up to
 *  `maxFactor` x the widest set default. Untouched = the element's set's own (P.brickSettings.edgeByElement null). */
export const EDGE_TAPER = Object.freeze((() => {
  const maxFactor = 2, stepIn = 0.005;
  const widest = Math.max(...BRICK_SETS.map((s) => (s.heightProfile && s.heightProfile.edgeRadiusIn) || 0));
  return { minIn: 0, maxIn: Math.ceil((maxFactor * widest) / stepIn) * stepIn, stepIn, maxFactor };
})());

export function enabledPieces(catalogue = PIECE_CATALOGUE) {
  return catalogue.filter((p) => p.enabled !== false);
}

/**
 * A scaled COPY of `set` -- never mutates the declared original -- with `brickLengthIn`/
 * `brickHeightIn` multiplied and every other field (relief, samples, engine, ...) carried over
 * untouched. `scale` omitted or 1 returns `set` itself (no allocation) so the common, unscaled path
 * stays cheap.
 *
 * F35 item 16 (Fred, REVERSING F35 item 7's own revision below): grout width is ONE GLOBAL value
 * in inches (`P.brickSettings.grout.widthIn`, main/brick-panel.js) that does NOT move when brick
 * size changes -- the set's own declared grout:brickHeightIn ratio (e.g. Set 1's 0.17) only ever
 * SEEDS that global value once, the first time a board gets bricks; after that the user's own
 * grout width is independent of brick size, same as a real mason doesn't re-measure the joint
 * every time the brick supplier changes. `scaledSet` itself never touches `grout` at all now --
 * item 7's own "scale it WITH the brick" rule is exactly what this reverses; the caller
 * (toBrickOpts) is the one place that still overrides `grout.widthIn`, from the global value
 * directly, regardless of `scale`.
 */
export function scaledSet(set, scale) {
  if (!scale || scale === 1) return set;
  return {
    ...set,
    brickLengthIn: set.brickLengthIn * scale,
    brickHeightIn: set.brickHeightIn * scale,
  };
}
