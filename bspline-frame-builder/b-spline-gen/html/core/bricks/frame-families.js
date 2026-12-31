/**
 * core/bricks/frame-families.js — Wood frame family classification and brick frame tailoring.
 *
 * 2-Layer Architecture:
 * 1. Engine layer: Segment types (straight, waist_curve, neck_curve, arched, pointy_apex, stepped_tab)
 *    and corner configurations (square_90, miter, butt, quoin, apex, fillet).
 * 2. Wood frame family layer: Curated brick frame presets adapted per wood frame family.
 *
 * Adapted one family at a time:
 * - Family 1: Straight top/bottom, Hourglass & Narrow Neck sides (Templates 1, 2, 3, 4, 12, 13).
 */

/** Brick frame redo (Fred 2026-12-26): the picker's Plain presets (library.js FRAME_PICKER) are plain mitred courses -- they
 *  conform to every family (each family lists them first; their Quoin variants follow by the _quoin rule below). Fred
 *  2026-12-31: the ones that were another at a different band count are gone (library.js FRAME_PRESET_ALIASES). */
const PLAIN_FRAME_IDS = Object.freeze(['plain_stretcher_1', 'plain_soldier_1', 'plain_soldier_2', 'plain_soldier_3', 'plain_header_1', 'plain_header_2']);

export const WOOD_FRAME_FAMILIES = Object.freeze({
  family_1_hourglass_neck: Object.freeze({
    id: 'family_1_hourglass_neck',
    label: 'Straight Top/Bottom & Hourglass / Neck Sides',
    templates: Object.freeze([
      'template_1',
      'template_2',
      'template_3',
      'template_4',
      'template_12',
      'template_13',
      // T20 TRAPEZOID: a straight top and bottom over straight tapered sides -- Templates 12 / 13's own taper class
      // (their corners aren't square either). Suggests only: every preset stays listed (Fred 2026-10-14).
      'template_20',
    ]),
    segmentTypes: Object.freeze({
      top: 'straight',
      bottom: 'straight',
      corners: 'square_90',
      sides: 'hourglass_or_neck',
    }),
    conformingPresetIds: Object.freeze([ ...PLAIN_FRAME_IDS,
      'none',
      'single_soldier',
      'soldier_stretcher',
      'three_band',
      'butt_frame',
      'quoin_corners',
      'double_course',
      'craftsman_apron',
      'double_soldier',
      'english_frame',
      'dentil_cornice',
      'flemish_architrave',
      'header_band',
      'mixed_bands',
      'zigzag_band',
      'art_deco_stepped',
      'tudor_frieze',
      'slim_runner',
      'checker_tile_runner',
      'twin_runner',
      'half_running_bond',
      'half_stack_bond',
      'third_stepped_bond',
      'half_slim_third',
      'short_alternating',
      'half_soldier_course',
    ]),
    defaultPreset: 'soldier_stretcher',
  }),
  family_2_arched: Object.freeze({
    id: 'family_2_arched',
    label: 'Arched Head & Vaulted Frames',
    templates: Object.freeze([
      'template_10',
      'template_16',
      'template_18',
      'template_19',
    ]),
    segmentTypes: Object.freeze({
      top: 'arched',
      bottom: 'straight',
      corners: 'arch_shoulders_and_square_base',
      sides: 'flank_or_hourglass',
    }),
    conformingPresetIds: Object.freeze([ ...PLAIN_FRAME_IDS,
      'none',
      'arch_keystone',
      'quoin_corners',
      'single_soldier',
      'soldier_stretcher',
      'three_band',
      'double_soldier',
      'header_band',
      'mixed_bands',
      'craftsman_apron',
      'corbelled_cornice',
      'zigzag_band',
      'florentine_architrave',
      'venetian_dentil',
      'slim_runner',
      'twin_runner',
      'half_running_bond',
      'half_stack_bond',
      'third_stepped_bond',
      'half_slim_third',
      'short_alternating',
      'half_soldier_course',
    ]),
    defaultPreset: 'arch_keystone',
  }),
  family_3_gables: Object.freeze({
    id: 'family_3_gables',
    label: 'Pointed & Dipped Gables',
    templates: Object.freeze([
      'template_5',
      'template_7',
      'template_8',
      'template_11',
      'template_14',
      // T21 SPADE / T22 DIAMOND: a pointed top over curved sides and a flat base -- Templates 7 / 11's own pointed-
      // apex class. Suggests only: every preset stays listed (Fred 2026-10-14).
      'template_21',
      'template_22',
    ]),
    segmentTypes: Object.freeze({
      top: 'peaked_or_dipped',
      bottom: 'straight_or_inverted_peak',
      corners: 'ridge_apex_and_eaves',
      sides: 'hourglass_or_flank',
    }),
    conformingPresetIds: Object.freeze([ ...PLAIN_FRAME_IDS,
      'none',
      'single_soldier',
      'soldier_stretcher',
      'three_band',
      'double_soldier',
      'header_band',
      'mixed_bands',
      'craftsman_apron',
      'corbelled_cornice',
      'zigzag_band',
      'venetian_dentil',
      'english_frame',
      'slim_runner',
      'checker_tile_runner',
      'twin_runner',
      'half_running_bond',
      'half_stack_bond',
      'third_stepped_bond',
      'half_slim_third',
      'short_alternating',
      'half_soldier_course',
    ]),
    defaultPreset: 'soldier_stretcher',
  }),
  family_4_stepped_tabs: Object.freeze({
    id: 'family_4_stepped_tabs',
    label: 'Stepped & Tabbed Profiles',
    templates: Object.freeze([
      'template_6',
      'template_9',
    ]),
    segmentTypes: Object.freeze({
      top: 'stepped_tab',
      bottom: 'straight_or_stepped_tab',
      corners: 'stepped_90_and_reflex',
      sides: 'flank_or_waist',
    }),
    conformingPresetIds: Object.freeze([ ...PLAIN_FRAME_IDS,
      'none',
      'single_soldier',
      'soldier_stretcher',
      'three_band',
      'double_soldier',
      'header_band',
      'mixed_bands',
      'stepped_fret',
      'zigzag_band',
      'crenellated_battlement',
      'art_deco_stepped',
      'dentil_cornice',
      'soldier_string',
      'slim_runner',
      'checker_tile_runner',
      'twin_runner',
      'half_running_bond',
      'half_stack_bond',
      'third_stepped_bond',
      'half_slim_third',
      'short_alternating',
      'half_soldier_course',
    ]),
    defaultPreset: 'soldier_stretcher',
  }),
  family_5_shouldered_flared: Object.freeze({
    id: 'family_5_shouldered_flared',
    label: 'Shouldered Neck & Flared Profiles',
    templates: Object.freeze([
      'template_15',
      'template_17',
      // T23 GOBLET: a wide top over a narrow stem and a flared foot -- the flask / tulip's own shouldered-flared class.
      // Suggests only: every preset stays listed (Fred 2026-10-14).
      'template_23',
    ]),
    segmentTypes: Object.freeze({
      top: 'neck_or_flared_lip',
      bottom: 'straight',
      corners: 'curved_shoulders_and_square_base',
      sides: 'bottle_or_tulip_curves',
    }),
    conformingPresetIds: Object.freeze([ ...PLAIN_FRAME_IDS,
      'none',
      'single_soldier',
      'soldier_stretcher',
      'three_band',
      'double_soldier',
      'header_band',
      'mixed_bands',
      'craftsman_apron',
      'corbelled_cornice',
      'zigzag_band',
      'florentine_architrave',
      'venetian_dentil',
      'tudor_frieze',
      'soldier_string',
      'slim_runner',
      'twin_runner',
      'half_running_bond',
      'half_stack_bond',
      'third_stepped_bond',
      'half_slim_third',
      'short_alternating',
      'half_soldier_course',
    ]),
    defaultPreset: 'soldier_stretcher',
  }),
});

/** Find the declared wood frame family for a template ID. */
export function familyForTemplate(templateId) {
  if (!templateId) return null;
  for (const family of Object.values(WOOD_FRAME_FAMILIES)) {
    if (family.templates.includes(templateId)) return family;
  }
  return null;
}

/** Check if a preset is conforming for a given template ID. */
export function isPresetConforming(templateId, presetId) {
  if (!templateId || !presetId) return true;
  const family = familyForTemplate(templateId);
  if (!family || !family.conformingPresetIds) return true;
  const baseId = presetId.replace(/_quoin$/, '');
  return family.conformingPresetIds.includes(presetId) || family.conformingPresetIds.includes(baseId);
}

/**
 * Fred 2026-10-14 ("suggest, don't hide"): a family SUGGESTS presets, it never hides one. Every preset of the list, the
 * template's family's first (in the list's own order), then the rest; each a copy carrying `fits` (true = in its family;
 * false = not; null = the template has no declared family, nothing suggested). Every preset stays pickable everywhere.
 */
export function framePresetsForTemplate(templateId, allPresetsList) {
  if (!allPresetsList || !allPresetsList.length) return [];
  const family = familyForTemplate(templateId);
  if (!family || !family.conformingPresetIds) return allPresetsList.map((p) => ({ ...p, fits: null }));
  const marked = allPresetsList.map((p) => ({ ...p, fits: isPresetConforming(templateId, p.id) }));
  return [...marked.filter((p) => p.fits), ...marked.filter((p) => !p.fits)];
}
/** The words a suggested preset's tooltip carries (the popover's divider says the same) */
export const FITS_FRAME_LABEL = 'fits this frame';
