/**
 * core/stamp/target.js -- WHAT the Stamp settings edit (DRAW-STAMP worker U, advisor 2026-11-22). Every stamp control
 * (the editor's Draw > Stamp branch: main/stamp/*, and the generic applyParam path for the P.stamp* keys,
 * core/state.js) reads and writes through stampTarget(), and the sidebar's one-line summary is computed through it.
 *
 * Today the target is the SELECTED layer: editor._layers[P.activeLayerIdx] (main/stamp/layer.js keeps that index in
 * step with the editor's active layer), or -- before the editor has a roster -- the legacy P.stampLayers entry (the
 * tooling-only fallback object). The coming per-stroke step swaps the target here, in this one place.
 *
 * `set` keeps the exact write the two old paths made: the target record's field, then -- when it is an editor layer --
 * the editor's 'tooling' change (serialize + persist; core/state.js layerToolingChanged).
 */
import { P, layerToolingChanged } from '../state.js';
import { getProfile } from './profiles/index.js';

/** The editor's live layer roster, or null (no editor yet, or an empty roster). */
function _editorLayers() {
  try {
    const ed = typeof window !== 'undefined' ? window.svgEditor : null;
    const layers = ed && Array.isArray(ed._layers) ? ed._layers : null;
    return layers && layers.length ? layers : null;
  } catch (_) { return null; }
}

/** A target over one layer record. `editorLayer` = the same record when it is an editor layer (it then reaches the
 *  saved drawing), else null. Exported so a caller holding its own layer accessors keeps the one write rule. */
export function layerStampTarget(layer, editorLayer = null) {
  return {
    kind: 'layer',
    layer: layer || null,
    editorLayer: editorLayer || null,
    get: (key) => (layer ? layer[key] : undefined),
    set(key, value) {
      if (layer) layer[key] = value;
      if (editorLayer) { if (editorLayer !== layer) editorLayer[key] = value; layerToolingChanged(); }
    },
  };
}

/** The Stamp settings' target: the selected layer (or layer index `idx`, for the per-row summary). A generated Lattice's
 *  kind layer: its lattice's stamp group (latticeStampTarget, Fred 2026-12-25 regions). */
export function stampTarget(idx = P.activeLayerIdx) {
  const layers = _editorLayers();
  const editorLayer = layers ? (layers[idx] || null) : null;
  const layer = editorLayer || (P.stampLayers ? P.stampLayers[idx] : null) || null;
  const group = editorLayer ? latticeStampGroup(layers, editorLayer) : null;
  if (group) return latticeStampTarget(group, editorLayer, latticeStampScope());
  return layerStampTarget(layer, editorLayer);
}

// ── A LATTICE'S STAMP (Fred 2026-12-25, regions: "Stamp on the Lattice row acts on the whole lattice; a region can keep its
//    own"): one lattice = its kind layers (the owner's pattern.layers, kind -> id: rails / ties / nodes / contour). Each still
//    carries its OWN stamp fields (what the carve reads -- a saved board lays exactly as before); what changes is only which
//    of them a write reaches:
//      the Lattice row selected ('lattice' scope)   every kind layer that follows the lattice
//      a region row whose layer follows the lattice every kind layer that follows the lattice (they are the lattice's values)
//      a region row with its OWN setting            that layer only
//    Follows the lattice unless `stampOwn` is true (its own setting, set only by the region's "Own setting"); ABSENT (every
//    lattice made before this) follows -- nothing is written on load, and the kind layers keep their own saved values (what
//    the carve reads) until the user writes a Stamp value from the Lattice row or a following region. ──
/** The per-layer stamp fields a lattice shares (core/state.js's layer-specific P.stamp* keys). */
export const LATTICE_STAMP_FIELDS = Object.freeze(['depth', 'profile', 'angle', 'blur', 'smoothing', 'suppression', 'edgeFilletRadius', 'filletPower',
  'surfaceFlat', 'surfaceTexture']); // Organic <-> Flat + Texture (core/stamp/pass-fields.js; absent on a saved layer)
/** The stamp group of `layer` in `layers`: { owner, members } (its lattice's kind layers), or null (not a lattice layer). */
export function latticeStampGroup(layers, layer) {
  if (!layer || !Array.isArray(layers)) return null;
  const owner = layer.pattern && layer.pattern.layers ? layer
    : layer.patternOwner != null ? layers.find((l) => l && String(l.id) === String(layer.patternOwner)) : null;
  const ids = owner && owner.pattern && owner.pattern.layers;
  if (!ids) return null;
  const members = Object.values(ids).map((id) => layers.find((l) => l && String(l.id) === String(id))).filter(Boolean);
  return members.includes(layer) ? { owner, members } : null;
}
/** Kind layer `layer` follows its lattice's stamp (see above). */
export function stampFollowsLattice(layer, group) { // (group: kept in the signature, every caller has it)
  return !!layer && layer.stampOwn !== true;
}
/** What a lattice's Stamp edits right now: 'lattice' (its Lattice row selected: the whole lattice) or 'region' (a region
 *  row). Set by the layer lists' selection (main/layer-stack.js); the editor carries it (core never imports main/). */
export function latticeStampScope() {
  try { const ed = typeof window !== 'undefined' ? window.svgEditor : null; return ed && ed._latticeStampScope === 'lattice' ? 'lattice' : 'region'; } catch (_) { return 'region'; }
}
/** The layers a write from `layer` (in `scope`) reaches -- decided before any of them changes. */
export function latticeStampWriteSet(group, layer, scope) {
  const following = group.members.filter((l) => stampFollowsLattice(l, group));
  if (scope === 'lattice') return following.length ? following : [layer];
  return stampFollowsLattice(layer, group) ? [...new Set([layer, ...following])] : [layer];
}
/** The lattice's stamp target: reads the layer the write set starts with, writes every layer of it (ONE tooling change). */
export function latticeStampTarget(group, editorLayer, scope = 'region') {
  const reads = latticeStampWriteSet(group, editorLayer, scope)[0] || editorLayer;
  return {
    kind: 'layer',
    layer: reads,
    editorLayer: reads,
    lattice: { group, scope },
    get: (key) => reads[key],
    set(key, value) {
      for (const l of latticeStampWriteSet(group, editorLayer, scope)) l[key] = value;
      layerToolingChanged();
    },
  };
}
/** A region's "Same as lattice / Own setting": `own` false copies the lattice's values in (from a layer that follows it,
 *  else the owner) and marks it following; true marks it its own (its values stay, now apart). */
export function setLatticeStampOwn(group, layer, own) {
  if (!group || !layer) return;
  if (!own) {
    const ref = group.members.find((l) => l !== layer && stampFollowsLattice(l, group)) || group.owner;
    if (ref && ref !== layer) for (const k of LATTICE_STAMP_FIELDS) { if (ref[k] === undefined) delete layer[k]; else layer[k] = ref[k]; }
  }
  layer.stampOwn = !!own;
  layerToolingChanged();
}

/** A height for the summary: up to 3 decimals, no trailing zeros ("0.25", "0.1", "0.125"). */
const _inches = (v) => String(Number(Math.abs(v).toFixed(3)));

/** The sidebar's one-line, read-only summary of a target: "Raised 0.25 in · V-bit 90°" / "Carved 0.1 in · Ballnose";
 *  a zero height reads "Flat". The tool's word comes from its profile's declared `summary`; the angle shows only for a
 *  profile that declares the angle field (its `uiParams`, the same rule the V-Bit Angle row follows). */
export function stampSummaryText(target) {
  const depth = Number(target.get('depth')) || 0;
  if (depth === 0) return 'Flat';
  const profile = getProfile(target.get('profile'));
  const angle = (profile.uiParams || []).includes('stampVBitAngle') && Number.isFinite(Number(target.get('angle')))
    ? ` ${Number(target.get('angle'))}°` : '';
  return `${depth < 0 ? 'Carved' : 'Raised'} ${_inches(depth)} in · ${profile.summary || profile.label}${angle}`;
}
