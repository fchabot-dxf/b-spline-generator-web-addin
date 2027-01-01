import { clampedKnots } from './bspline-math.js';
import { COORD_SYSTEM } from './coords.js';
import { frameCutLoops, topSurfaceAsWritten, backSurfaceAsWritten, knotsAndMults, STEP_CUT_KNOT_DECIMALS, STEP_CUT_POINT_DECIMALS } from './step-frame-cut.js';

class StepBuilder {
  constructor() {
    this._id = 0;
    this._lines = [];
  }
  nextId() { return ++this._id; }
  write(id, text) {
    this._lines.push(`#${id}=${text}`);
    return id;
  }
  lines() { return this._lines; }
}

function fmt(n) {
  if (n === 0) return '0.';
  const s = n.toPrecision(5).replace(/\.?0+$/, '');
  return s.includes('.') ? s : s + '.';
}
function ids(arr) { return `(${arr.map(i => `#${i}`).join(',')})`; }
function ids2(arr2) { return `(${arr2.map(row => ids(row)).join(',')})`; }
function nums(arr) { return `(${arr.map(fmt).join(',')})`; }
function ints(arr) { return `(${arr.join(',')})`; }

// B-spline knot logic now imported from bspline-math.js

/**
 * SINGLE-STEP EXPORT (surface only)
 * -----------------------------------
 * Generates one AP214 STEP file containing a single B-spline surface body.
 * Used by: executeExport() for the "Clean Surface" / "Stamped Surface" variants.
 * Python receiver: _handle_generate() → single-stepText path.
 *
 * For multi-body / solid exports see: generateThickenedStep()
 */
export function generateStep(heights, params) {
  const { widthIn, heightIn, nx, nz, orientation = 'z-up', name = 'Terrain Surface' } = params;
  const mapPt = (x, y, z) => COORD_SYSTEM.transformPoint(x, y, z, orientation);
  const b = new StepBuilder();
  const W = widthIn, H = heightIn;

  const idMilliMetre = b.nextId(); b.write(idMilliMetre, '(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))');
  const idLenDim = b.nextId(); b.write(idLenDim, 'DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)');
  const idLenMeasure = b.nextId(); b.write(idLenMeasure, `LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),#${idMilliMetre})`);
  const idInch = b.nextId(); b.write(idInch, `(CONVERSION_BASED_UNIT('inch',#${idLenMeasure}) LENGTH_UNIT() NAMED_UNIT(#${idLenDim}))`);
  const idAngleUnit = b.nextId(); b.write(idAngleUnit, '(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))');
  const idSolidAngleUnit = b.nextId(); b.write(idSolidAngleUnit, '(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
  const idUncertainty = b.nextId(); b.write(idUncertainty, `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),#${idInch},'DISTANCE_ACCURACY_VALUE','')`);
  const idGeomCtx = b.nextId(); b.write(idGeomCtx, `(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${idUncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${idInch},#${idAngleUnit},#${idSolidAngleUnit})) REPRESENTATION_CONTEXT('','3D'))`);
  const idAppCtx = b.nextId(); b.write(idAppCtx, `APPLICATION_CONTEXT('Core Data for Automotive Mechanical Design Process')`);
  const idAppProtocol = b.nextId(); b.write(idAppProtocol, `APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2009,#${idAppCtx})`);
  const idProdCtx = b.nextId(); b.write(idProdCtx, `PRODUCT_CONTEXT('part definition',#${idAppCtx},'mechanical')`);
  const idProduct = b.nextId(); b.write(idProduct, `PRODUCT('${name}','${name}',$,(#${idProdCtx}))`);
  const idPDF = b.nextId(); b.write(idPDF, `PRODUCT_DEFINITION_FORMATION('',$,#${idProduct})`);
  const idPDCtx = b.nextId(); b.write(idPDCtx, `PRODUCT_DEFINITION_CONTEXT('part definition',#${idAppCtx},'design')`);
  const idPD = b.nextId(); b.write(idPD, `PRODUCT_DEFINITION('${name}','',#${idPDF},#${idPDCtx})`);
  const idPDS = b.nextId(); b.write(idPDS, `PRODUCT_DEFINITION_SHAPE('',$,#${idPD})`);

  const ptId = [];
  for (let i = 0; i < nx; i++) {
    ptId.push([]);
    for (let j = 0; j < nz; j++) {
      const [ex, ey, ez] = mapPt(-W/2 + i*W/(nx-1), -H/2 + j*H/(nz-1), heights[j*nx + i]);
      const id = b.nextId();
      b.write(id, `CARTESIAN_POINT('',(${fmt(ex)},${fmt(ey)},${fmt(ez)}))`);
      ptId[i].push(id);
    }
  }

  const ukn = clampedKnots(nx, 3), vkn = clampedKnots(nz, 3);
  const idSurf = b.nextId();
  b.write(idSurf, `B_SPLINE_SURFACE_WITH_KNOTS('',3,3,${ids2(ptId)},.UNSPECIFIED.,.F.,.F.,.F.,${ints(ukn.mults)},${ints(vkn.mults)},${nums(ukn.knots)},${nums(vkn.knots)},.CONTINUOUS.)`);

  function bspCurve(controlIds, label) {
    const kn = clampedKnots(controlIds.length, 3);
    const id = b.nextId();
    b.write(id, `B_SPLINE_CURVE_WITH_KNOTS('${label}',3,${ids(controlIds)},.UNSPECIFIED.,.F.,.F.,${ints(kn.mults)},${nums(kn.knots)},.UNSPECIFIED.)`);
    return id;
  }
  const idCF = bspCurve(Array.from({length: nx}, (_, i) => ptId[i][0]), 'back');
  const idCR = bspCurve(Array.from({length: nz}, (_, j) => ptId[nx-1][j]), 'right');
  const idCB = bspCurve(Array.from({length: nx}, (_, i) => ptId[i][nz-1]), 'front');
  const idCL = bspCurve(Array.from({length: nz}, (_, j) => ptId[0][j]), 'left');

  const idVFL = b.nextId(); b.write(idVFL, `VERTEX_POINT('FL',#${ptId[0][0]})`);
  const idVFR = b.nextId(); b.write(idVFR, `VERTEX_POINT('FR',#${ptId[nx-1][0]})`);
  const idVBL = b.nextId(); b.write(idVBL, `VERTEX_POINT('BL',#${ptId[0][nz-1]})`);
  const idVBR = b.nextId(); b.write(idVBR, `VERTEX_POINT('BR',#${ptId[nx-1][nz-1]})`);

  const idEF = b.nextId(); b.write(idEF, `EDGE_CURVE('front',#${idVFL},#${idVFR},#${idCF},.T.)`);
  const idER = b.nextId(); b.write(idER, `EDGE_CURVE('right',#${idVFR},#${idVBR},#${idCR},.T.)`);
  const idEB = b.nextId(); b.write(idEB, `EDGE_CURVE('back',#${idVBL},#${idVBR},#${idCB},.T.)`);
  const idEL = b.nextId(); b.write(idEL, `EDGE_CURVE('left',#${idVFL},#${idVBL},#${idCL},.T.)`);

  const idOF = b.nextId(); b.write(idOF, `ORIENTED_EDGE('',*,*,#${idEF},.T.)`);
  const idOR = b.nextId(); b.write(idOR, `ORIENTED_EDGE('',*,*,#${idER},.T.)`);
  const idOB = b.nextId(); b.write(idOB, `ORIENTED_EDGE('',*,*,#${idEB},.F.)`);
  const idOL = b.nextId(); b.write(idOL, `ORIENTED_EDGE('',*,*,#${idEL},.F.)`);

  const idLoop = b.nextId(); b.write(idLoop, `EDGE_LOOP('',(#${idOF},#${idOR},#${idOB},#${idOL}))`);
  const idBound = b.nextId(); b.write(idBound, `FACE_OUTER_BOUND('',#${idLoop},.T.)`);
  const idFace = b.nextId(); b.write(idFace, `ADVANCED_FACE('',(#${idBound}),#${idSurf},.T.)`);
  const idShell = b.nextId(); b.write(idShell, `OPEN_SHELL('',(#${idFace}))`);
  const idModel = b.nextId(); b.write(idModel, `SHELL_BASED_SURFACE_MODEL('${name}',(#${idShell}))`);
  const idSR = b.nextId(); b.write(idSR, `SHAPE_REPRESENTATION('',(#${idModel}),#${idGeomCtx})`);
  const idSDR = b.nextId(); b.write(idSDR, `SHAPE_DEFINITION_REPRESENTATION(#${idPDS},#${idSR})`);

  const idCol = b.nextId(); b.write(idCol, `COLOUR_RGB('Terrain',.95,.90,.75)`);
  const idFill = b.nextId(); b.write(idFill, `FILL_AREA_STYLE_COLOUR('Terrain',#${idCol})`);
  const idStyle = b.nextId(); b.write(idStyle, `FILL_AREA_STYLE('Terrain',(#${idFill}))`);
  const idSurfFill = b.nextId(); b.write(idSurfFill, `SURFACE_STYLE_FILL_AREA(#${idStyle})`);
  const idSurfSide = b.nextId(); b.write(idSurfSide, `SURFACE_SIDE_STYLE('',(#${idSurfFill}))`);
  const idSurfUsage = b.nextId(); b.write(idSurfUsage, `SURFACE_STYLE_USAGE(.BOTH.,#${idSurfSide})`);
  const idPres = b.nextId(); b.write(idPres, `PRESENTATION_STYLE_ASSIGNMENT((#${idSurfUsage}))`);
  b.write(b.nextId(), `STYLED_ITEM('',(#${idPres}),#${idFace})`);

  const idVisual = b.nextId(); b.write(idVisual, `MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#${b._id}),#${idGeomCtx})`);

  return assembleFile(b, name);
}

/**
 * MULTI-EXPORT — THICKENED / MULTI-BODY STEP GENERATOR
 * ------------------------------------------------------
 * Generates one AP214 STEP file that can contain multiple bodies in a single file:
 *   - Stamped Solid  (green)  — top surface with stamp + thickened underside
 *   - Clean Solid    (red)    — un-stamped surface + thickened underside
 *   - Stamped Surface (blue)  — stamped top surface only (shell)
 *   - Clean Surface  (yellow) — un-stamped top surface only (shell)
 * Which bodies are included is controlled by params.options (stamped/clean/stampedSurf/cleanSurf).
 *
 * Called by:
 *   • executeExport() → "Clean Solid" and "Stamped Solid" variants in the stepVariants array
 *
 * Python receiver: _handle_generate() → multi-variant path (stepVariants) OR single-stepText path.
 * Each body is registered as its own PRODUCT in the STEP assembly so Fusion imports them separately.
 *
 * params.frameCut (main/export-flow.js: the download's stepDownloadTexts, and the Send's fusionSendParts): the frame's 3D
 * spec (main/frame-panel.js currentFrameSolidSpec). Given, every body is cut to the loop the STL and the 3D view trim to
 * (the lip, else the outline), the inset window cut out, the bars left out (core/step-frame-cut.js; writeCutBody below).
 * Absent / null: the file is exactly what it was before the cut existed. A Send that passes it marks its frame payload
 * `bodiesPreCut`, and the Fusion add-in then skips its own cut (fb_engine/frame_pre_cut.py) -- never cut twice.
 */
/**
 * The Clean bodies' top on the ONE shared back (Fred via advisor 2027-01-01). Both solids share `offsetPts` -- the back built
 * from the Stamped top: the frame bars extrude to the Clean panel's underside and CAM machines the Stamped body, so the two
 * undersides must stay one. Where a stamp RAISES the surface (bricks standing above the terrain) by more than the thickness,
 * the terrain (the Clean top) lay under that back: a self-crossing Clean solid. Here the Clean top is lifted, only there, to
 * `thickness` past the back, and never past the Stamped top (the Stamped body, the back, the carving and the preview are not
 * touched). The back's side is read per point (below the Stamped top: Thicken down, Flat, Rim; above it: Thicken up). No back
 * or nothing to lift: `clean` itself (the file of before, byte for byte).
 */
export function cleanTopOnBack(clean, stamped, offsetPts, thickness) {
  if (!clean || !stamped || !offsetPts || clean === stamped || offsetPts.length < clean.length * 3) return clean;
  const t = Number(thickness) > 0 ? Number(thickness) : 0;
  let out = null;
  for (let k = 0, n = clean.length; k < n; k++) {
    const c = clean[k], s = stamped[k], b = offsetPts[k * 3 + 2];
    const v = b <= s ? Math.max(c, Math.min(s, b + t)) : Math.min(c, Math.max(s, b - t));
    if (v !== c && v === v) { // eslint-disable-line no-self-compare
      if (!out) out = Float32Array.from(clean);
      out[k] = v;
    }
  }
  return out || clean;
}

export function generateThickenedStep(heights, offsetPts, params, unstampedHeights) {
  const b = new StepBuilder();
  const { widthIn, heightIn, nx, nz, orientation = 'z-up', name = 'Terrain', options = {} } = params;
  const W = widthIn, Ht = heightIn;

  const mapPt = (x, y, z) => COORD_SYSTEM.transformPoint(x, y, z, orientation);
  const fmt = (v) => v.toFixed(6);

  // 1. Units, Header & Contexts
  const idMilliMetre = b.nextId(); b.write(idMilliMetre, '(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))');
  const idLenDim = b.nextId(); b.write(idLenDim, 'DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)');
  const idLenMeasure = b.nextId(); b.write(idLenMeasure, `LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),#${idMilliMetre})`);
  const idInch = b.nextId(); b.write(idInch, `(CONVERSION_BASED_UNIT('inch',#${idLenMeasure}) LENGTH_UNIT() NAMED_UNIT(#${idLenDim}))`);
  const idAngleUnit = b.nextId(); b.write(idAngleUnit, '(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))');
  const idSolidAngleUnit = b.nextId(); b.write(idSolidAngleUnit, '(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())');
  const idUncertainty = b.nextId(); b.write(idUncertainty, `UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-06),#${idInch},'DISTANCE_ACCURACY_VALUE','')`);
  const idGeomCtx = b.nextId(); b.write(idGeomCtx, `(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${idUncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${idInch},#${idAngleUnit},#${idSolidAngleUnit})) REPRESENTATION_CONTEXT('','3D'))`);
  const idAppCtx = b.nextId(); b.write(idAppCtx, `APPLICATION_CONTEXT('Core Data for Automotive Mechanical Design Process')`);
  const idAppProtocol = b.nextId(); b.write(idAppProtocol, `APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2009,#${idAppCtx})`);
  const idProdCtx = b.nextId(); b.write(idProdCtx, `PRODUCT_CONTEXT('part definition',#${idAppCtx},'mechanical')`);
  const idPDCtx = b.nextId(); b.write(idPDCtx, `PRODUCT_DEFINITION_CONTEXT('part definition',#${idAppCtx},'design')`);

  // Note: Root product is now handled per-body in the loop below to support multibody export.

  const COLORS = {
    GREEN:  [0.2, 0.8, 0.2], // Stamped
    RED:    [0.8, 0.2, 0.2], // Clean
    BLUE:   [0.2, 0.4, 0.8], // Stamped Surf
    YELLOW: [0.9, 0.8, 0.2]  // Clean Surf
  };  const bodies = [];
  // Use a local copy to avoid any side-effect issues
  const currentStamped = heights;
  const currentClean   = cleanTopOnBack(unstampedHeights || heights, heights, offsetPts, params.thickness); // never under the shared back

  // Body 'label' is the FUSION BODY NAME ('panel' or 'surface') -- it is
  // baked into MANIFOLD_SOLID_BREP / SHELL_BASED_SURFACE_MODEL names below.
  // 'base' is the FUSION COMPONENT NAME ('Clean' or 'Stamped'); bodies with
  // the same base are grouped under one PRODUCT in the product-assembly
  // pass at the bottom of this function. Result on import: two components
  // ('Clean', 'Stamped') each owning a 'panel' body and a 'surface' body.
  if (options.stamped && currentStamped) {
    bodies.push({ data: currentStamped, label: 'panel',   base: 'Stamped', rgb: COLORS.GREEN,  isSolid: true,  offsetPts: offsetPts });
  }
  if (options.clean && currentClean) {
    bodies.push({ data: currentClean,   label: 'panel',   base: 'Clean',   rgb: COLORS.RED,    isSolid: true,  offsetPts: offsetPts });
  }
  if (options.cleanSurf && currentClean) {
    bodies.push({ data: currentClean,   label: 'surface', base: 'Clean',   rgb: COLORS.YELLOW, isSolid: false });
  }
  if (options.stampedSurf && currentStamped) {
    bodies.push({ data: currentStamped, label: 'surface', base: 'Stamped', rgb: COLORS.BLUE,   isSolid: false });
  }
  // Analytical: Export thick (teal/blue) regions as a separate surface if present
  if (params.clampMap && params.thickness) {
    const thickMask = [];
    for (let k = 0; k < params.clampMap.length; k++) {
      if (params.clampMap[k] > params.thickness + 1e-4) thickMask.push(k);
    }
    if (thickMask.length > 0) {
      // Create a surface with only thick points (set others to NaN)
      const thickSurf = new Float32Array(params.clampMap.length);
      for (let k = 0; k < params.clampMap.length; k++) {
        thickSurf[k] = thickMask.includes(k) ? heights[k] : NaN;
      }
      bodies.push({ data: thickSurf, label: 'thick_regions', base: 'Analytical', rgb: [0.0, 0.8, 1.0], isSolid: false });
    }
  }

  // Fallback ONLY if absolutely nothing selected (typically preview mode)
  if (bodies.length === 0) {
    bodies.push({ data: currentStamped, label: 'panel', base: 'Preview', rgb: COLORS.GREEN, isSolid: true, offsetPts: offsetPts });
  }

  // Optional per-base filter. When set, only bodies whose `base` matches
  // are kept -- producing a STEP file with exactly ONE PRODUCT. This is
  // how the multi-STEP architecture avoids Fusion's multi-PRODUCT auto-
  // wrapper: caller (main.js) calls this function once per base
  // ('Stamped', 'Clean'), each call yields a single-PRODUCT STEP, and
  // each file imports as one component directly under the import target
  // group with no intermediate wrapper. Returns '' if no bodies match
  // (caller must drop the variant rather than send an empty STEP).
  if (params.baseFilter) {
    const filtered = bodies.filter(body => body.base === params.baseFilter);
    bodies.length = 0;
    bodies.push(...filtered);
    if (bodies.length === 0) return '';
  }

  const resultIds = [];
  const styledItemIds = [];

  for (const body of bodies) {
    const bNx = nx, bNz = nz;
    const ukn = clampedKnots(bNx, 3), vkn = clampedKnots(bNz, 3);

    function getStyleId(rgb) {
      const idCol = b.nextId(); b.write(idCol, `COLOUR_RGB('',${fmt(rgb[0])},${fmt(rgb[1])},${fmt(rgb[2])})`);
      const idFill = b.nextId(); b.write(idFill, `FILL_AREA_STYLE_COLOUR('',#${idCol})`);
      const idStyle = b.nextId(); b.write(idStyle, `FILL_AREA_STYLE('',(#${idFill}))`);
      const idSurfFill = b.nextId(); b.write(idSurfFill, `SURFACE_STYLE_FILL_AREA(#${idStyle})`);
      const idSurfSide = b.nextId(); b.write(idSurfSide, `SURFACE_SIDE_STYLE('',(#${idSurfFill}))`);
      const idSurfUsage = b.nextId(); b.write(idSurfUsage, `SURFACE_STYLE_USAGE(.BOTH.,#${idSurfSide})`);
      const idPres = b.nextId(); b.write(idPres, `PRESENTATION_STYLE_ASSIGNMENT((#${idSurfUsage}))`);
      return idPres;
    }

    if (params.frameCut && body.label !== 'thick_regions') {
      const cut = writeCutBody(b, body, { spec: params.frameCut, W, H: Ht, nx: bNx, nz: bNz, mapPt, fmt });
      resultIds.push(cut.id);
      const styleId = getStyleId(body.rgb);
      for (const fid of cut.faces) styledItemIds.push(b.write(b.nextId(), `STYLED_ITEM('',(#${styleId}),#${fid})`));
      continue;
    }

    if (body.isSolid && body.offsetPts) {
      const ptBotId = [];
      for (let i = 0; i < bNx; i++) {
        ptBotId.push([]);
        for (let j = 0; j < bNz; j++) {
          const bIdx = (j * bNx + i) * 3;
          const [ex, ey, ez] = mapPt(body.offsetPts[bIdx], body.offsetPts[bIdx+1], body.offsetPts[bIdx+2]);
          ptBotId[i].push(b.write(b.nextId(), `CARTESIAN_POINT('',(${fmt(ex)},${fmt(ey)},${fmt(ez)}))`));
        }
      }
      const idBotSurf = b.write(b.nextId(), `B_SPLINE_SURFACE_WITH_KNOTS('${body.label} Bottom',3,3,${ids2(ptBotId)},.UNSPECIFIED.,.F.,.F.,.F.,${ints(ukn.mults)},${ints(vkn.mults)},${nums(ukn.knots)},${nums(vkn.knots)},.CONTINUOUS.)`);

      const ptTopId = [];
      for (let i = 0; i < bNx; i++) {
        ptTopId.push([]);
        for (let j = 0; j < bNz; j++) {
          const [ex, ey, ez] = mapPt(-W/2 + i*W/(bNx-1), -Ht/2 + j*Ht/(bNz-1), body.data[j*bNx + i]);
          ptTopId[i].push(b.write(b.nextId(), `CARTESIAN_POINT('',(${fmt(ex)},${fmt(ey)},${fmt(ez)}))`));
        }
      }
      const idTopSurf = b.write(b.nextId(), `B_SPLINE_SURFACE_WITH_KNOTS('${body.label} Top',3,3,${ids2(ptTopId)},.UNSPECIFIED.,.F.,.F.,.F.,${ints(ukn.mults)},${ints(vkn.mults)},${nums(ukn.knots)},${nums(vkn.knots)},.CONTINUOUS.)`);

      const vB = [b.nextId(), b.nextId(), b.nextId(), b.nextId()];
      b.write(vB[0], `VERTEX_POINT('',#${ptBotId[0][0]})`);
      b.write(vB[1], `VERTEX_POINT('',#${ptBotId[bNx-1][0]})`);
      b.write(vB[2], `VERTEX_POINT('',#${ptBotId[bNx-1][bNz-1]})`);
      b.write(vB[3], `VERTEX_POINT('',#${ptBotId[0][bNz-1]})`);

      const vT = [b.nextId(), b.nextId(), b.nextId(), b.nextId()];
      b.write(vT[0], `VERTEX_POINT('',#${ptTopId[0][0]})`);
      b.write(vT[1], `VERTEX_POINT('',#${ptTopId[bNx-1][0]})`);
      b.write(vT[2], `VERTEX_POINT('',#${ptTopId[bNx-1][bNz-1]})`);
      b.write(vT[3], `VERTEX_POINT('',#${ptTopId[0][bNz-1]})`);

      const cB = buildEdgeCurves(b, ptBotId, vB[0], vB[1], vB[2], vB[3], body.label+'_B');
      const cT = buildEdgeCurves(b, ptTopId, vT[0], vT[1], vT[2], vT[3], body.label+'_T');
      const cP = [
        pillar(b, 'Pil0', vT[0], vB[0], ptTopId[0][0], ptBotId[0][0]),
        pillar(b, 'Pil1', vT[1], vB[1], ptTopId[bNx-1][0], ptBotId[bNx-1][0]),
        pillar(b, 'Pil2', vT[2], vB[2], ptTopId[bNx-1][bNz-1], ptBotId[bNx-1][bNz-1]),
        pillar(b, 'Pil3', vT[3], vB[3], ptTopId[0][bNz-1], ptBotId[0][bNz-1])
      ];

      const wF = wallSurf(b, 'WF', Array.from({length: bNx}, (_, u) => ptTopId[bNx-1-u][0]), Array.from({length: bNx}, (_, u) => ptBotId[bNx-1-u][0]));
      const wR = wallSurf(b, 'WR', Array.from({length: bNz}, (_, u) => ptTopId[bNx-1][bNz-1-u]), Array.from({length: bNz}, (_, u) => ptBotId[bNx-1][bNz-1-u]));
      const wB = wallSurf(b, 'WB', Array.from({length: bNx}, (_, u) => ptTopId[u][bNz-1]), Array.from({length: bNx}, (_, u) => ptBotId[u][bNz-1]));
      const wL = wallSurf(b, 'WL', Array.from({length: bNz}, (_, u) => ptTopId[0][u]), Array.from({length: bNz}, (_, u) => ptBotId[0][u]));

      const faces = [
        face(b, idTopSurf, true, oe(b, cT[0], true), oe(b, cT[1], true), oe(b, cT[2], false), oe(b, cT[3], false)),
        face(b, idBotSurf, false, oe(b, cB[3], true), oe(b, cB[2], true), oe(b, cB[1], false), oe(b, cB[0], false)),
        face(b, wF, true, oe(b, cT[0], false), oe(b, cP[0], true), oe(b, cB[0], true), oe(b, cP[1], false)),
        face(b, wR, true, oe(b, cT[1], false), oe(b, cP[1], true), oe(b, cB[1], true), oe(b, cP[2], false)),
        face(b, wB, true, oe(b, cT[2], true),  oe(b, cP[2], true), oe(b, cB[2], false), oe(b, cP[3], false)),
        face(b, wL, true, oe(b, cT[3], true),  oe(b, cP[3], true), oe(b, cB[3], false), oe(b, cP[0], false))
      ];

      const idShell = b.write(b.nextId(), `CLOSED_SHELL('${body.label}',(#${faces.join(',#')}))`);
      const idSolid = b.write(b.nextId(), `MANIFOLD_SOLID_BREP('${body.label}',#${idShell})`);
      resultIds.push(idSolid);

      const styleId = getStyleId(body.rgb);
      for (const fid of faces) {
        styledItemIds.push(b.write(b.nextId(), `STYLED_ITEM('',(#${styleId}),#${fid})`));
      }
    } else {
      const ptId = [];
      for (let i = 0; i < bNx; i++) {
        ptId.push([]);
        for (let j = 0; j < bNz; j++) {
          const [ex, ey, ez] = mapPt(-W/2 + i*W/(bNx-1), -Ht/2 + j*Ht/(bNz-1), body.data[j*bNx + i]);
          ptId[i].push(b.write(b.nextId(), `CARTESIAN_POINT('',(${fmt(ex)},${fmt(ey)},${fmt(ez)}))`));
        }
      }
      const idSurf = b.write(b.nextId(), `B_SPLINE_SURFACE_WITH_KNOTS('${body.label}',3,3,${ids2(ptId)},.UNSPECIFIED.,.F.,.F.,.F.,${ints(ukn.mults)},${ints(vkn.mults)},${nums(ukn.knots)},${nums(vkn.knots)},.CONTINUOUS.)`);
      const vT = [b.nextId(), b.nextId(), b.nextId(), b.nextId()];
      b.write(vT[0], `VERTEX_POINT('',#${ptId[0][0]})`);
      b.write(vT[1], `VERTEX_POINT('',#${ptId[bNx-1][0]})`);
      b.write(vT[2], `VERTEX_POINT('',#${ptId[bNx-1][bNz-1]})`);
      b.write(vT[3], `VERTEX_POINT('',#${ptId[0][bNz-1]})`);
      const curves = buildEdgeCurves(b, ptId, vT[0], vT[1], vT[2], vT[3], body.label);
      const idFace = face(b, idSurf, true, oe(b, curves[0], true), oe(b, curves[1], true), oe(b, curves[2], false), oe(b, curves[3], false));
      const idShell = b.write(b.nextId(), `OPEN_SHELL('${body.label}',(#${idFace}))`);
      const idModel = b.write(b.nextId(), `SHELL_BASED_SURFACE_MODEL('${body.label}',(#${idShell}))`);
      resultIds.push(idModel);

      const styleId = getStyleId(body.rgb);
      styledItemIds.push(b.write(b.nextId(), `STYLED_ITEM('',(#${styleId}),#${idFace})`));
    }
  }

  // 3. Assemble bodies grouped by base into PRODUCTs.
  //
  //    One PRODUCT per base ('Clean', 'Stamped') owning all the bodies
  //    tagged with that base. Fusion imports each PRODUCT as a component
  //    and the bodies inside become children of that component, named per
  //    each body's label. Net result on import:
  //
  //      B-Spline Set
  //        Clean    [panel, surface]
  //        Stamped  [panel, surface]
  //
  //    No cross-component body merging is required on the Python side.
  const byBase = {};
  for (let i = 0; i < bodies.length; i++) {
    const base = bodies[i].base || name;
    if (!byBase[base]) byBase[base] = [];
    byBase[base].push({ rid: resultIds[i], body: bodies[i] });
  }

  for (const baseName of Object.keys(byBase)) {
    const items = byBase[baseName];
    if (!items || items.length === 0) continue;

    const idProd = b.nextId(); b.write(idProd, `PRODUCT('${baseName}','${baseName}',$,(#${idProdCtx}))`);
    const idPDF  = b.nextId(); b.write(idPDF,  `PRODUCT_DEFINITION_FORMATION('',$,#${idProd})`);
    const idPD   = b.nextId(); b.write(idPD,   `PRODUCT_DEFINITION('part','',#${idPDF},#${idPDCtx})`);
    const idPDS  = b.nextId(); b.write(idPDS,  `PRODUCT_DEFINITION_SHAPE('',$,#${idPD})`);

    // Multi-rep: one SHAPE_REPRESENTATION per body, each linked to the
    // SAME PRODUCT_DEFINITION_SHAPE via its own SHAPE_DEFINITION_REPRESENTATION.
    //
    // Crucially: use the RIGHT REP TYPE per body class --
    //   - ADVANCED_BREP_SHAPE_REPRESENTATION    for solids (MANIFOLD_SOLID_BREP)
    //   - MANIFOLD_SURFACE_SHAPE_REPRESENTATION for surfaces (SHELL_BASED_SURFACE_MODEL)
    //
    // When multiple items sit in a SINGLE generic SHAPE_REPRESENTATION,
    // Fusion's STEP importer treats them as loose geometry, wraps them
    // in an "Unstitched" feature, and discards the original body labels
    // (giving them auto-names like Body1, Body2). Splitting per-body
    // with the type-specific reps gets each body imported as a first-
    // class body inside the component, named from the SR's label.
    for (const it of items) {
      const repType = it.body.isSolid
        ? 'ADVANCED_BREP_SHAPE_REPRESENTATION'
        : 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION';
      const idSR = b.nextId();
      b.write(idSR, `${repType}('${it.body.label}',(#${it.rid}),#${idGeomCtx})`);
      b.write(b.nextId(), `SHAPE_DEFINITION_REPRESENTATION(#${idPDS},#${idSR})`);
    }
  }

  // Presentation Styles (applied globally to the faces/items already created)
  if (styledItemIds.length > 0) {
    const idVisual = b.nextId();
    b.write(idVisual, `MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(#${styledItemIds.join(',#')}),#${idGeomCtx})`);
  }

  return assembleFile(b, name);
}

// ─── The frame cut (download only) ────────────────────────────────────────────

/** A knot as the file writes it (nums() -> fmt): what the importer reads, so what the cut evaluates. */
const knotAsWritten = (k) => Number(fmt(k));
/** The cut's own curve knots, at STEP_CUT_KNOT_DECIMALS (core/step-frame-cut.js solves its control points on them). */
function cutKnotText(k) {
  if (k === 0) return '0.';
  if (k === 1) return '1.';
  return k.toFixed(STEP_CUT_KNOT_DECIMALS).replace(/0+$/, '');
}

/**
 * One body cut to the frame (generateThickenedStep's params.frameCut): its top surface (and, solid, its Thicken back)
 * written exactly as the uncut body's, each trimmed by the cut's loops (core/step-frame-cut.js frameCutLoops: the panel
 * loop, then the window's hole); a solid gets one ruled wall per cut edge between its top and back curves and a pillar
 * at every vertex -- ONE closed shell, every edge used by two faces in opposite senses, faces facing out (a back above
 * the top -- Thicken up -- turns every face and loop round). A surface body is the trimmed top alone (an open shell).
 * Returns { id (the MANIFOLD_SOLID_BREP / SHELL_BASED_SURFACE_MODEL), faces }.
 */
function writeCutBody(b, body, { spec, W, H, nx, nz, mapPt, fmt: f6 }) {
  const coord = (v) => Number(f6(v));
  const point = (x, y, z) => { const [ex, ey, ez] = mapPt(x, y, z); return b.write(b.nextId(), `CARTESIAN_POINT('',(${f6(ex)},${f6(ey)},${f6(ez)}))`); };
  // the cut's own vertices and curve control points: finer than the grid's 6 decimals, so an edge stays on its surface
  // to the solve's precision rather than to the file's rounding (the surfaces themselves are evaluated as written)
  const fc = (v) => v.toFixed(STEP_CUT_POINT_DECIMALS);
  const cutPoint = (x, y, z) => { const [ex, ey, ez] = mapPt(x, y, z); return b.write(b.nextId(), `CARTESIAN_POINT('',(${fc(ex)},${fc(ey)},${fc(ez)}))`); };
  const solid = !!(body.isSolid && body.offsetPts);
  const ukn = clampedKnots(nx, 3), vkn = clampedKnots(nz, 3);
  const gridSurface = (label, at) => {
    const ptId = [];
    for (let i = 0; i < nx; i++) { ptId.push([]); for (let j = 0; j < nz; j++) ptId[i].push(point(...at(i, j))); }
    return b.write(b.nextId(), `B_SPLINE_SURFACE_WITH_KNOTS('${label}',3,3,${ids2(ptId)},.UNSPECIFIED.,.F.,.F.,.F.,${ints(ukn.mults)},${ints(vkn.mults)},${nums(ukn.knots)},${nums(vkn.knots)},.CONTINUOUS.)`);
  };
  const topAt = (i, j) => [-W / 2 + i * W / (nx - 1), -H / 2 + j * H / (nz - 1), body.data[j * nx + i]];
  const idBotSurf = solid ? gridSurface(`${body.label} Bottom`, (i, j) => { const k = (j * nx + i) * 3; return [body.offsetPts[k], body.offsetPts[k + 1], body.offsetPts[k + 2]]; }) : null;
  const idTopSurf = gridSurface(solid ? `${body.label} Top` : body.label, topAt);

  const top = topSurfaceAsWritten(body.data, nx, nz, W, H, coord, knotAsWritten);
  const back = solid ? backSurfaceAsWritten(body.offsetPts, nx, nz, coord, knotAsWritten) : null;
  const { loops } = frameCutLoops({ top, back, spec, grid: { W, H, nx, nz } });

  // Thicken up (the back above the top): the solid lies between them the other way up
  let flip = false;
  if (solid) {
    let zt = 0, zb = 0;
    for (let k = 0; k < nx * nz; k++) { zt += body.data[k]; zb += body.offsetPts[k * 3 + 2]; }
    flip = zb > zt;
  }
  const curve = (label, U, ctrlIds) => {
    const { knots, mults } = knotsAndMults(U);
    return b.write(b.nextId(), `B_SPLINE_CURVE_WITH_KNOTS('${label}',3,${ids(ctrlIds)},.UNSPECIFIED.,.F.,.F.,${ints(mults)},(${knots.map(cutKnotText).join(',')}),.UNSPECIFIED.)`);
  };
  const faceOf = (surfId, sameSense, loopsOe) => {
    const bounds = loopsOe.map((oes, k) => {
      const loopId = b.write(b.nextId(), `EDGE_LOOP('',${ids(oes)})`);
      return b.write(b.nextId(), `${k === 0 ? 'FACE_OUTER_BOUND' : 'FACE_BOUND'}('',#${loopId},${flip ? '.F.' : '.T.'})`);
    });
    return b.write(b.nextId(), `ADVANCED_FACE('',${ids(bounds)},#${surfId},${(sameSense !== flip) ? '.T.' : '.F.'})`);
  };

  const faces = [], topLoops = [], botLoops = [];
  loops.forEach((edges, li) => {
    const m = edges.length, tag = `${body.label}_${li === 0 ? 'cut' : 'window'}`;
    const ptT = edges.map((e) => cutPoint(...e.top.ctrl[0]));
    const vT = ptT.map((p) => b.write(b.nextId(), `VERTEX_POINT('',#${p})`));
    const ptB = solid ? edges.map((e) => cutPoint(...e.back.ctrl[0])) : null;
    const vB = solid ? ptB.map((p) => b.write(b.nextId(), `VERTEX_POINT('',#${p})`)) : null;
    const pil = solid ? vT.map((v, g) => pillar(b, `${tag}-P${g}`, v, vB[g], ptT[g], ptB[g])) : null;
    const eT = [], eB = [];
    edges.forEach((e, g) => {
      const h = (g + 1) % m, inner = (c) => c.slice(1, -1).map((q) => cutPoint(...q));
      const topCtrl = [ptT[g], ...inner(e.top.ctrl), ptT[h]];
      eT.push(b.write(b.nextId(), `EDGE_CURVE('',#${vT[g]},#${vT[h]},#${curve(`${tag}-T${g}`, e.top.U, topCtrl)},.T.)`));
      if (!solid) return;
      const botCtrl = [ptB[g], ...inner(e.back.ctrl), ptB[h]];
      eB.push(b.write(b.nextId(), `EDGE_CURVE('',#${vB[g]},#${vB[h]},#${curve(`${tag}-B${g}`, e.back.U, botCtrl)},.T.)`));
      // the wall: ruled between the edge's top curve (v = 0) and its back curve (v = 1), the same knots
      const { knots, mults } = knotsAndMults(e.top.U);
      const rows = topCtrl.map((t, k) => [t, botCtrl[k]]);
      const wall = b.write(b.nextId(), `B_SPLINE_SURFACE_WITH_KNOTS('${tag}-W${g}',3,1,${ids2(rows)},.UNSPECIFIED.,.F.,.F.,.F.,${ints(mults)},(2,2),(${knots.map(cutKnotText).join(',')}),(0.,1.),.CONTINUOUS.)`);
      // seen from outside: along the back edge, up the far pillar, back along the top edge, down the near pillar
      faces.push(faceOf(wall, false, [[oe(b, eB[g], true), oe(b, pil[h], false), oe(b, eT[g], false), oe(b, pil[g], true)]]));
    });
    topLoops.push(eT.map((e) => oe(b, e, true)));
    if (solid) botLoops.push(eB.slice().reverse().map((e) => oe(b, e, false)));
  });
  faces.unshift(faceOf(idTopSurf, true, topLoops));
  if (!solid) {
    const idShell = b.write(b.nextId(), `OPEN_SHELL('${body.label}',(#${faces[0]}))`);
    return { id: b.write(b.nextId(), `SHELL_BASED_SURFACE_MODEL('${body.label}',(#${idShell}))`), faces };
  }
  faces.splice(1, 0, faceOf(idBotSurf, false, botLoops));
  const idShell = b.write(b.nextId(), `CLOSED_SHELL('${body.label}',(#${faces.join(',#')}))`);
  return { id: b.write(b.nextId(), `MANIFOLD_SOLID_BREP('${body.label}',#${idShell})`), faces };
}

// ─── Internal Implementation Helpers ──────────────────────────────────────────

function buildEdgeCurves(b, ptGrid, vFL, vFR, vBR, vBL, prefix) {
  const nx = ptGrid.length, nz = ptGrid[0].length;
  const cF = bspCurve(b, prefix+'-F', Array.from({length: nx}, (_, i) => ptGrid[i][0]));
  const cR = bspCurve(b, prefix+'-R', Array.from({length: nz}, (_, j) => ptGrid[nx-1][j]));
  const cB = bspCurve(b, prefix+'-B', Array.from({length: nx}, (_, i) => ptGrid[i][nz-1]));
  const cL = bspCurve(b, prefix+'-L', Array.from({length: nz}, (_, j) => ptGrid[0][j]));
  
  const eF = b.nextId(); b.write(eF, `EDGE_CURVE('',#${vFL},#${vFR},#${cF},.T.)`);
  const eR = b.nextId(); b.write(eR, `EDGE_CURVE('',#${vFR},#${vBR},#${cR},.T.)`);
  const eB = b.nextId(); b.write(eB, `EDGE_CURVE('',#${vBL},#${vBR},#${cB},.T.)`);
  const eL = b.nextId(); b.write(eL, `EDGE_CURVE('',#${vFL},#${vBL},#${cL},.T.)`);
  return [eF, eR, eB, eL];
}
function bspCurve(b, label, ptIds) {
  const kn = clampedKnots(ptIds.length, 3);
  const id = b.nextId();
  b.write(id, `B_SPLINE_CURVE_WITH_KNOTS('${label}',3,${ids(ptIds)},.UNSPECIFIED.,.F.,.F.,${ints(kn.mults)},${nums(kn.knots)},.UNSPECIFIED.)`);
  return id;
}
function pillar(b, label, vtop, vbot, ptop, pbot) {
  const kn = clampedKnots(2, 1);
  const id = b.nextId(); b.write(id, `B_SPLINE_CURVE_WITH_KNOTS('${label}',1,(#${ptop},#${pbot}),.UNSPECIFIED.,.F.,.F.,${ints(kn.mults)},${nums(kn.knots)},.UNSPECIFIED.)`);
  const eid = b.nextId(); b.write(eid, `EDGE_CURVE('${label}',#${vtop},#${vbot},#${id},.T.)`);
  return eid;
}
function wallSurf(b, label, rowTop, rowBot) {
  const nu = rowTop.length;
  const ukw = clampedKnots(nu, 3);
  const ptWall = Array.from({length: nu}, (_, u) => [rowTop[u], rowBot[u]]);
  const id = b.nextId();
  b.write(id, `B_SPLINE_SURFACE_WITH_KNOTS('${label}',3,1,${ids2(ptWall)},.UNSPECIFIED.,.F.,.F.,.F.,${ints(ukw.mults)},(2,2),${nums(ukw.knots)},(0.,1.),.CONTINUOUS.)`);
  return id;
}
function oe(b, edgeId, forward) {
  const id = b.nextId();
  b.write(id, `ORIENTED_EDGE('',*,*,#${edgeId},${forward ? '.T.' : '.F.'})`);
  return id;
}
function face(b, surfId, sameSense, ...orientedEdgeIds) {
  const loopId = b.nextId(); b.write(loopId, `EDGE_LOOP('',(${orientedEdgeIds.map(id => `#${id}`).join(',')}))`);
  const boundId = b.nextId(); b.write(boundId, `FACE_OUTER_BOUND('',#${loopId},.T.)`);
  const faceId = b.nextId(); b.write(faceId, `ADVANCED_FACE('',(#${boundId}),#${surfId},${sameSense ? '.T.' : '.F.'})`);
  return faceId;
}

function assembleFile(b, name) {
  const timestamp = new Date().toISOString().replace(/\.\d+Z$/, '');
  const header = [
    'ISO-10303-21;', 'HEADER;',
    `FILE_DESCRIPTION(('${name} — generated by Step Generator'), '2;1');`,
    `FILE_NAME('${name}.step', '${timestamp}', (''), (''), 'Step Generator', 'Step Generator', '');`,
    `FILE_SCHEMA (('AUTOMOTIVE_DESIGN { 1 0 10303 214 3 1 1 }'));`,
    'ENDSEC;', '', 'DATA;'
  ].join('\n');
  const footer = ['ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  return [header, b.lines().join('\n'), footer].join('\n') + '\n';
}
