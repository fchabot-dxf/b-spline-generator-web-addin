"""
frame_definition.py — FB-APP S1: the ONE declaration of a frame that both
the web app (JS preview, via the generated frame-defs.json) and fb_engine
(Python build) read.

Pure: no ``adsk`` import, so ``tools/gen_frame_defs.py`` can serialize it
in plain Python.

What lives where:
  * Per template (``sketches/template_N/template_data.py``): its phase
    blocks (unchanged), its parameters, and a ``"Frame"`` key in the spec
    ``get_template_logic`` returns: the app silhouette preset, the named
    regions (outline / inner / miters / surround ids), and the features.
  * Here: what is common to every frame. That is the features (bars +
    trim), the solid-extrusion settings (what the Extrude Frame palette
    sets), the one appearance list, and the "no frame" default.
  * ``build_frame_defs()`` assembles both into the dict
    ``frame-defs.json`` is serialized from.
"""
import re
from fb_engine.parameter_schema import PANEL_LIP_PARAM  # F22: the panel lip setting names its (frame-owned) parameter

FRAME_DEFS_VERSION = 1

# Fred (Q2): the app starts with NO frame; a frame is optional and added by
# the user. A board sent with no frame behaves exactly as today.
DEFAULT_TEMPLATE = None

# Fred (Q4): ONE appearance list, the Extrude Frame palette's own woods
# (ui/html/solid_builder_palette.html, guarded by a test to stay equal).
# Read by appearance_manager.APPEARANCE_PRESETS, the palette's Python
# fallback (solid_builder_ui) and the app.
#
# F12: every name is a REAL Fusion library appearance (validated against the
# recorded library listing tests/fixtures/fusion-appearance-library.json by
# test_frame_defs.py). MEASURED (F11/F12, Fusion 2705): there is no
# "3D Cherry - Unfinished" nor "3D Maple - Unfinished"; the closest real ones
# are "Cherry" (the only cherry) and "3D Maple - Painted" (the only maple).
# F14 (Fred: "keep only 3D grain ones", "yes oak"): only "3D ..." appearances.
# Cherry (a flat, non-3D appearance) is removed; a saved Cherry frame gets the
# default, by the record gate's own rule for an unlisted wood. Oak is added.
APPEARANCE_OPTIONS = (
    "3D Ash - Unfinished",
    "3D Mahogany - Unfinished",
    "3D Pine - Unfinished",
    "3D Maple - Painted",
    "3D Oak - Painted",
)
# F12: names saved before the fix -> their real appearance, so a saved project
# keeps its wood (applied by the app's record gate, normalizeFrameRecord).
APPEARANCE_RENAMED = {
    "3D Maple - Unfinished": "3D Maple - Painted",
}
DEFAULT_APPEARANCE = APPEARANCE_OPTIONS[0]
# F7: the colour the app's 3D preview paints each wood with (a preview tint,
# not Fusion's material). Declared beside the list so a new wood cannot ship
# without one (test_frame_defs checks the keys match).
APPEARANCE_PREVIEW_COLORS = {
    "3D Ash - Unfinished": "#d9c9a3",
    "3D Mahogany - Unfinished": "#7a3b2e",
    "3D Pine - Unfinished": "#e3c07a",
    "3D Maple - Painted": "#ead7ad",
    "3D Oak - Painted": "#b88a55",
}

# Fred (Q3, "it's a position, not a value"): frame_height_offset is the Z of
# the frame's bottom relative to the frame sketch plane (negative = below).
# MEASURED (F2): every bar's bottom lies at exactly that z; the top meets the
# core's underside.
FRAME_BOTTOM_PARAM = "frame_height_offset"
DEFAULT_FRAME_BOTTOM_EXPR = "-1 in"

# The solid-extrusion settings, i.e. exactly what the Extrude Frame palette
# sets today (inventoried: solid_builder_palette.html #solid-offset,
# #solid-appearance, the face pick; SolidCoordinator.offset_expr for the
# end offset). The app's sidebar FRAME section shows the "ui" ones.
EXTRUSION_SETTINGS = (
    {"key": "frameBottomZ", "param": FRAME_BOTTOM_PARAM, "unit": "in", "default": -1.0,
     "label": "Frame bottom (z)", "ui": True, "owner": "frame",
     "meaning": "z position of the frame bottom relative to the frame sketch plane "
                "(negative = below); a position, not a length"},
    # F22 (Fred: "for the panel I sometimes want a small offset outward ... so I can flush trim at the end"):
    # the panel is trimmed this far OUTSIDE the frame outline. A plain value in the trim sketch, never a user
    # parameter. It can not exceed the board-to-frame gap (the Trim offset): a declared range.
    {"key": "panelLip", "param": PANEL_LIP_PARAM, "unit": "in", "default": 0.0, "min": 0.0, "max": "boundingboxoffset",
     "label": "Panel lip (in)", "ui": True, "owner": "frame",
     "meaning": "the panel is trimmed this far outside the frame outline (a flush-trim allowance); 0 = on the outline"},
    {"key": "appearance", "label": "Wood", "ui": True, "default": DEFAULT_APPEARANCE,
     "options": "appearance"},
    {"key": "endOffset", "unit": "in", "default": 0.0, "label": "End offset", "ui": False,
     "meaning": "offset of the bar top from the target face; a fixed literal today "
                "(SolidCoordinator.offset_expr = '0 in', flush fit)"},
    {"key": "toFace", "value": "core.underside", "ui": False,
     "meaning": "the Clean panel's dominant downward-facing face (area-weighted "
                "mean normal n.z ~ -1, H23 item 37; MEASURED F2; every face of a Send panel is NURBS)"},
)

# BAR NAMING (Fred 2026-10-24: "if names differ that's a problem upstream"; numbered names are fine). Every frame bar
# body is named by its POSITION, the same vocabulary in every template:
#   frame_top / frame_bottom / frame_right / frame_left       a side that is ONE bar
#   frame_<side>_1, frame_<side>_2, ...                         a side made of several bars: right / left numbered TOP
#                                                               to BOTTOM (left mirrors right's numbers), top / bottom
#                                                               numbered LEFT to RIGHT
#   frame_window_top / _right / _bottom / _left                 the inset window's bars (fb_engine/inset_window.py)
# A side with no bar (a peaked roof has no top) simply has no name. Consumers (the CAM lay-flat, FRAME-SPLIT) rely on it:
# the classic 4-bar layout is exactly {top, right, bottom, left}; anything else is N-bar. Checked for every template by
# test_bar_names.py.
BAR_NAME_RULE = re.compile(r"^frame_(?:window_(?:top|right|bottom|left)|(?:top|bottom|right|left)(?:_[1-9][0-9]*)?)$")


# A CUT THROUGH THE PANEL (the trim, the inset window's hole) declares CUT_THROUGH_EXTENT; HOW it cuts is read from
# CUT_THROUGH_BY_BACK_MODE by the board's Back mode (the Thicken line's Back: Shell / Flat, P.backMode; stamped on the
# frame component by fb_engine/back_mode.py), in the one extruder path (fb_engine/extrusion_engine.py).
#   shell (and a board with no back mode): through all on BOTH sides of the sketch plane -- the rule every board was
#           built with; MEASURED 2026-11-24 bit-identical to it (volume, area, every face).
#   flat (and rim, 2026-12-28: its bottom is flat at the outline too):
#           a symmetric FIXED distance about the sketch plane, each side reaching the farthest bounding-box corner of
#           every body (along the plane normal) + marginIn. MEASURED live 2026-11-24: through all on both sides refused
#           a flat-bottom panel ("Cannot complete extrusion" / "Cannot extend extrusion to object" / a no-op; Bars On
#           and Off; base 0 and 0.25 in below) while the fixed distance cut it exactly. On a shell it is NOT bit-identical
#           around an inset window's hole (~0.0005 in on its edge; to-object / to-face extents refuse the ring profile),
#           hence the table rather than one rule for every board (advisor, saved boards unchanged).
CUT_THROUGH_EXTENT = "cutThroughPanel"
CUT_THROUGH_MARGIN_IN = 1.0
DEFAULT_BACK_MODE = "shell"
CUT_THROUGH_BY_BACK_MODE = {
    "shell": {"extent": "throughAllBothSides"},
    "flat": {"extent": "symmetricPastBodies", "marginIn": CUT_THROUGH_MARGIN_IN},
    # rim (Fred 2026-12-28, Back = Rim): the panel's bottom is flat at z 0 (or below) all round its outline, like a flat
    # back's -- the flat rule (NOT measured live yet: the advisor's Fusion check)
    "rim": {"extent": "symmetricPastBodies", "marginIn": CUT_THROUGH_MARGIN_IN},
}


def cut_through_rule(back_mode):
    """The CUT_THROUGH_BY_BACK_MODE row for `back_mode`; absent / unknown = DEFAULT_BACK_MODE (every board before)."""
    return CUT_THROUGH_BY_BACK_MODE.get(back_mode) or CUT_THROUGH_BY_BACK_MODE[DEFAULT_BACK_MODE]

# The features every current template builds from sketch 3. The extruder
# reads these (F14 S6: fb_engine/declared_profiles.py); the regions named here
# are each template's own FRAME_REGIONS. `bodyNames` follow the `miters` order
# (each miter starts a bar).
COMMON_FRAME_FEATURES = (
    {"id": "bars", "op": "newBody", "region": "outline-minus-inner", "splitBy": "miters",
     "start": FRAME_BOTTOM_PARAM, "extent": {"toFace": "core.underside", "offset": "0 in"},
     "taper": "0 deg",
     "bodyNames": ["frame_top", "frame_right", "frame_bottom", "frame_left"]},
    # 2026-10-09 (seat A, measured live: Fred's "edge not good"): the thickened panel's underside dips BELOW the
    # sketch plane (z 0) -- a one-sided through-all left every bit of panel under it outside the outline (a deck over
    # the waist notch, a lip over the frame, claude_10's sawtooth). Both sides: nothing outside survives. 2026-11-24:
    # how far each side reaches is the back mode's (CUT_THROUGH_BY_BACK_MODE above).
    {"id": "trim", "op": "cut", "region": "surround-minus-outline", "start": "0 in",
     "extent": CUT_THROUGH_EXTENT, "taper": "0 deg"},
)

# T82 item 6: the inset window's own bars + hole cut (fb_engine/inset_window.py). Appended UNCONDITIONALLY
# to every build's declared features by solid_coordinator._declared_frame -- a harmless no-op on a
# window-less build, since declared_profiles.classify() only ever produces these ids when inset_window
# actually added window curves to THIS build's sketch (never part of a template's own frame-defs.json, so
# no A/B diff on any existing template). Same Z rule as the main bars (frame_height_offset -> core.underside).
WINDOW_BARS_FEATURE = {
    "id": "window_bars", "op": "newBody", "region": "window-outline-minus-inner", "splitBy": "window-miters",
    "start": FRAME_BOTTOM_PARAM, "extent": {"toFace": "core.underside", "offset": "0 in"}, "taper": "0 deg",
    "bodyNames": ["frame_window_top", "frame_window_right", "frame_window_bottom", "frame_window_left"],
}
WINDOW_CUT_FEATURE = {
    "id": "window_cut", "op": "cut", "region": "window-hole", "start": "0 in",
    "extent": CUT_THROUGH_EXTENT, "taper": "0 deg",  # the same rule as the trim: a hole THROUGH the panel
}


def frame_features(body_names=None):
    """N-BAR: the common features with the bars' `bodyNames` set to a template's own bar list (in its `miters`
    order; a template that declares `regions["bars"]` passes their names). None = COMMON_FRAME_FEATURES as is,
    the 4-bar default every template before Template 6 uses."""
    out = [dict(f) for f in COMMON_FRAME_FEATURES]
    if body_names is not None:
        for f in out:
            if f["id"] == "bars":
                f["bodyNames"] = list(body_names)
    return tuple(out)


# FB-FIX (F4): "board too small for this frame". Measured on the S4 goldens:
# at 5.51 x 1.97 in the safe zone is 1.97 - 2*0.25 = 1.47 in < 2*0.75 in, the
# inner offset collapses, and the build gives 0 bars with no error. Declared
# once; the app evaluates `rule` (it is in frame-defs.json) and fb_engine calls
# frame_fit() before building. The hourglass waist can be stricter than this
# bounding-box rule; that is a known gap, not covered here.
FRAME_FIT = {
    "rule": "2 * frame_thickness < min(widthIn, heightIn) - 2 * boundingboxoffset",
    "message": ("Board too small for this frame: the safe zone is {safe:.2f} in "
                "but the frame needs more than {need:.2f} in (2 x frame thickness). "
                "Use a bigger board or a thinner frame."),
}


def frame_fit(width_in, height_in, frame_thickness_in, bbox_offset_in):
    """Evaluate FRAME_FIT. Returns {"ok", "safeZoneIn", "requiredIn", "message"}."""
    safe = min(width_in, height_in) - 2 * bbox_offset_in
    need = 2 * frame_thickness_in
    ok = need < safe
    return {
        "ok": ok,
        "safeZoneIn": round(safe, 4),
        "requiredIn": round(need, 4),
        "message": None if ok else FRAME_FIT["message"].format(safe=safe, need=need),
    }


def _param_entry(p_info):
    from fb_engine.parameter_schema import ParameterSchema
    name = p_info["Name"]
    entry = {
        "name": name,
        "label": p_info.get("Label", name),
        "unit": ParameterSchema.default_unit(name, p_info),
        "default": p_info.get("Val"),
        "owner": "board" if ParameterSchema.is_board_owned(name) else "frame",
    }
    for src, dst in (("Min", "min"), ("Max", "max"), ("ReadOnly", "readOnly"),
                     ("Expose", "expose"), ("Category", "category")):
        if src in p_info:
            entry[dst] = p_info[src]
    return entry


def template_shape_model(template_id, frame, goldens_dir):
    """F8: one template's app shape model, fitted from its recorded goldens by its extractor (the Frame's
    optional `shapeExtractor`, T3; else its silhouette preset's own).

    T3 TAPERED HOURGLASS: a template with too few goldens that declares a `provisionalShape`
    ({"from": <template id>, "topInsetOfDepth": k}) gets a PROVISIONAL model built from that template's fitted
    one (frame_shape_fit.provisional_shape_model), so the app never gets a null shapeModel for it. Recording
    its goldens and re-running tools/gen_frame_defs.py replaces it with the real fit.
    T4 OFFSET HOURGLASS: {"from": <template id>, "waistOffsetOfHh": k} instead builds
    frame_shape_fit.provisional_offset_waist_model (the two pinches k x hh apart from the middle, each way).
    T5 HOURGLASS DIPPED TOP: {"from": <template id>, "topDipDepthOfHh": d, "topDipHalfWidthOfHw": w} builds
    frame_shape_fit.provisional_dipped_top_model (the base model plus a top dip d x hh deep, w x hw half wide).
    T6 TAB TOP: {"tabHalfWidthOfHw": w, "tabHeightOfHh": h} (no `from`: nothing to derive it from) builds
    frame_shape_fit.provisional_tab_top_model.
    T8 DIPPED TOP + LEFT-ONLY WAVE: {"waveReachOfHw": ..., "waveHeightOfHh": ..., "topDipHalfWidthOfHw": ...,
    "topDipDepthOfHh": ..., "topDipPositionOfHw": ...} (no `from` either: like T6, no earlier template's fitted
    features describe a plain straight side or an off-centre dip) builds
    frame_shape_fit.provisional_dipped_left_wave_model.
    T9 I SHAPE: {"stemHalfWidthOfHw": w, "flangeHeightOfHh": h} (no `from`: like T6, nothing to derive it from)
    builds frame_shape_fit.provisional_i_shape_model.
    T10 ARCHED HOURGLASS (H23 item 78b, Fred's own reconstruction, replaces the old "from"-based model below):
    {"waistReachOfHw": w, "cornerRadiusTopOfHw": ct, "cornerRadiusBottomOfHw": cb, "waistCenterYOfHh": cy,
    "waistRadiusOfHw": wr, "topInsetOfHw": ti, "archRiseOfHw": ar} (no `from`: same reasoning as T11 below --
    a narrow head + arch over a split-corner pinch, nothing earlier fits all of it at once) builds
    frame_shape_fit.provisional_narrow_head_arched_top_model (T11's own split-corner pinch builder, reused,
    plus topInset + archRise). CHECKED BEFORE T11 below: this dict is a superset of T11's own 5 keys.
    The OLD T10 model -- {"from": <template id>, "archRiseOfHw": r} building provisional_arched_top_model (the
    base model's own sides/base unchanged, plus a top arc r x hw tall) -- is kept below for any other template
    that might still use the plain "from" + archRiseOfHw shape (none does today; T10 itself no longer does).
    T7 DIAMOND-TOP HOURGLASS: {"neckWidthOfHw": w, "neckHeightOfHh": h, "bodyFlareOfHh": f} (no `from`: like T6,
    a gable roof and an S-curve side, nothing to derive it from) builds
    frame_shape_fit.provisional_diamond_top_hourglass_model.
    T11 HOURGLASS ROOF: {"waistReachOfHw": w, "cornerRadiusTopOfHw": ct, "cornerRadiusBottomOfHw": cb,
    "waistCenterYOfHh": cy, "waistRadiusOfHw": wr} (no `from`: a gable roof over Template 1's own pinch side,
    nothing earlier fits both parts at once) builds frame_shape_fit.provisional_diamond_top_hourglass_pinch_model.
    T84 item 3, T17 TULIP: {"topWidthFracOfHw": w, "archRiseFracOfHw": r, "waistWidthFracOfHw": ww,
    "waistHeightFracOfH": wh, "bulgeFracOfHw": b, "upperCurveFracOfHw": u} (no `from`: a one-piece arch over
    an all-miter outline, nothing earlier fits it) builds frame_shape_fit.provisional_tulip_model -- CHECKED
    BEFORE T16 below, since its own dict is a strict superset of T16's (the same 5 keys plus this one).
    T84 item 3, T16 ARCHED FUNNEL: Tulip's own 5 keys minus "upperCurveFracOfHw" (straight, not concave,
    upper sides) builds frame_shape_fit.provisional_arched_funnel_model.
    T84 item 5, T14 SAND TIMER: {"topWidthFracOfHw": w, "pinchReachFracOfHw": r, "bulgeFracOfHw": b,
    "pinchHeightFracOfH": h} (no `from`: a flat top/base over an all-miter outline, nothing earlier fits it)
    builds frame_shape_fit.provisional_sand_timer_model -- CHECKED BEFORE T16 above, since its own dict ALSO
    carries the shared "topWidthFracOfHw" key (T84 item 4's convention).
    F30 item 3 (the taper copies, Template 12/13): {"from": <template id>, "taperAngleDeg": d} builds
    frame_shape_fit.provisional_taper_model (every one of the base model's own features KEPT, plus a new
    scale-invariant `taperAngle` -- unlike every other provisional model above, nothing about the base shape
    itself changes). `taperAngle` is then unconditionally re-applied at the end of this function whenever
    `provisionalShape.taperAngleDeg` is declared, whether `model` ended up being this provisional one OR a real
    fit from `fit_shape_model` -- the generic hourglass/bottle extractors have no notion of taper at all, so a
    real fit (once goldens exist) would otherwise drop the feature silently rather than getting it wrong."""
    from fb_engine.frame_shape_fit import (fit_shape_model, provisional_shape_model, provisional_offset_waist_model,
                                           provisional_dipped_top_model, provisional_taper_model)
    from fb_engine.template_resolver import resolve_template
    model = fit_shape_model(template_id, frame.get("shapeExtractor") or frame.get("silhouettePreset"), goldens_dir)
    prov = frame.get("provisionalShape")
    if model is None and prov and "from" not in prov:
        if "tabHalfWidthOfHw" in prov:
            # T6 TAB TOP: a shape of its own (no base template): {"tabHalfWidthOfHw": w, "tabHeightOfHh": h}
            from fb_engine.frame_shape_fit import provisional_tab_top_model
            return provisional_tab_top_model(prov["tabHalfWidthOfHw"], prov["tabHeightOfHh"])
        if "stemHalfWidthOfHw" in prov:
            # T9 I SHAPE: also a shape of its own: {"stemHalfWidthOfHw": w, "flangeHeightOfHh": h}
            from fb_engine.frame_shape_fit import provisional_i_shape_model
            return provisional_i_shape_model(prov["stemHalfWidthOfHw"], prov["flangeHeightOfHh"])
        if "leftInsetOfHw" in prov:
            # T20 TRAPEZOID: also a shape of its own: {"leftInsetOfHw": l, "rightInsetOfHw": r}
            from fb_engine.frame_shape_fit import provisional_trapezoid_model
            return provisional_trapezoid_model(prov["leftInsetOfHw"], prov["rightInsetOfHw"])
        if "spadeFootNeckOfHw" in prov or "diamondFootNeckOfHw" in prov:
            # T21 SPADE / T22 DIAMOND: a shape of their own: {"<suit>FootNeckOfHw": n} (the foot's top half width)
            from fb_engine.frame_shape_fit import provisional_card_suit_model
            return provisional_card_suit_model(prov.get("spadeFootNeckOfHw", prov.get("diamondFootNeckOfHw")))
        if "cupRimWidthOfHw" in prov:
            # T23 GOBLET: a shape of its own: the four handle fractions (fb_engine/goblet_geometry.py)
            from fb_engine.frame_shape_fit import provisional_goblet_model
            return provisional_goblet_model(prov["cupRimWidthOfHw"], prov["cupStemTopOfHh"], prov["cupStemWidthOfHw"],
                                            prov["cupBowlBulgeOfHw"])
        if "neckWidthOfHw" in prov:
            # T7 DIAMOND-TOP HOURGLASS: also a shape of its own: {"neckWidthOfHw": w,
            # "neckHeightOfHh": h, "bodyFlareOfHh": f}.
            from fb_engine.frame_shape_fit import provisional_diamond_top_hourglass_model
            return provisional_diamond_top_hourglass_model(prov["neckWidthOfHw"], prov["neckHeightOfHh"],
                                                            prov["bodyFlareOfHh"])
        if "archRiseOfHw" in prov and "topInsetOfHw" in prov:
            # H23 item 78b, T10 ARCHED HOURGLASS (NEW shape, Fred's own reconstruction): also a shape of
            # its own (no base template -- a narrow vertical head topped by an arch over Template 1's own
            # 3-arc pinch side, reusing T11's own split-corner-radius provisional builder for the pinch,
            # same "nothing earlier fits both parts at once" reasoning T11 itself uses):
            # {"waistReachOfHw": w, "cornerRadiusTopOfHw": ct, "cornerRadiusBottomOfHw": cb,
            # "waistCenterYOfHh": cy, "waistRadiusOfHw": wr, "topInsetOfHw": ti, "archRiseOfHw": ar}.
            # Checked BEFORE "waistReachOfHw" below (T11's own plain 5-key dict): this one is a superset
            # (+topInsetOfHw +archRiseOfHw), same "more specific dict wins first" rule T17/T14/T15 use.
            # H23 item 78c (Template 18 only): an OPTIONAL extra key, "waistOpeningFrameThicknessIn" --
            # when a template's own provisionalShape declares it, it's forwarded so the size-aware
            # waist-opening clamp (editor-shape-lattice-generator.js's own paramsFromShapeModel) is armed;
            # every other caller of this dict (T10 itself) simply omits the key, so `.get()` returns None
            # and the clamp stays off for them, unchanged.
            from fb_engine.frame_shape_fit import provisional_narrow_head_arched_top_model
            return provisional_narrow_head_arched_top_model(
                prov["waistReachOfHw"], prov["cornerRadiusTopOfHw"], prov["cornerRadiusBottomOfHw"],
                prov["waistCenterYOfHh"], prov["waistRadiusOfHw"], prov["topInsetOfHw"], prov["archRiseOfHw"],
                waist_opening_frame_thickness_in=prov.get("waistOpeningFrameThicknessIn"))
        if "waistReachOfHw" in prov:
            # T11 HOURGLASS ROOF: also a shape of its own (no base template -- a gable roof over
            # Template 1's own shoulder/waist/hip pinch, nothing earlier fits both parts at once):
            # {"waistReachOfHw": w, "cornerRadiusTopOfHw": ct, "cornerRadiusBottomOfHw": cb,
            # "waistCenterYOfHh": cy, "waistRadiusOfHw": wr}.
            from fb_engine.frame_shape_fit import provisional_diamond_top_hourglass_pinch_model
            return provisional_diamond_top_hourglass_pinch_model(
                prov["waistReachOfHw"], prov["cornerRadiusTopOfHw"], prov["cornerRadiusBottomOfHw"],
                prov["waistCenterYOfHh"], prov["waistRadiusOfHw"])
        if "upperCurveFracOfHw" in prov:
            # T17 TULIP: also a shape of its own (no base template -- a one-piece arch over an
            # all-miter outline with concave upper sides). CHECKED BEFORE "topWidthFracOfHw" below:
            # tulip's own provisionalShape dict is a SUPERSET of archedFunnel's (the same 5 keys
            # plus this one), so the more specific key must win first or every tulip record would
            # silently build an archedFunnel model instead (dropping upperCurveFrac entirely).
            from fb_engine.frame_shape_fit import provisional_tulip_model
            return provisional_tulip_model(
                prov["topWidthFracOfHw"], prov["archRiseFracOfHw"], prov["waistWidthFracOfHw"],
                prov["waistHeightFracOfH"], prov["bulgeFracOfHw"], prov["upperCurveFracOfHw"])
        if "pinchReachFracOfHw" in prov:
            # T84 item 5, T14 SAND TIMER: also a shape of its own (no base template -- a flat top/
            # base over an all-miter outline with two outward bulges per side). CHECKED BEFORE
            # "topWidthFracOfHw" below: Sand Timer's own dict ALSO carries "topWidthFracOfHw" (the
            # shared T84 item 4 key), so the more specific "pinchReachFracOfHw" must win first or
            # every Sand Timer record would silently build an archedFunnel model instead (and crash
            # on the missing archRiseFracOfHw/waistWidthFracOfHw/waistHeightFracOfH keys).
            from fb_engine.frame_shape_fit import provisional_sand_timer_model
            return provisional_sand_timer_model(
                prov["topWidthFracOfHw"], prov["pinchReachFracOfHw"], prov["bulgeFracOfHw"],
                prov["pinchHeightFracOfH"])
        if "domeFullnessFracOfHw" in prov:
            # F31 item 2b, T15 FLASK: also a shape of its own (no base template -- a straight neck
            # meeting an outward-bulging dome over an all-miter outline). CHECKED BEFORE
            # "topWidthFracOfHw" below: Flask's own dict ALSO carries "topWidthFracOfHw" (the shared
            # T84 item 4 key), so the more specific "domeFullnessFracOfHw" must win first or every
            # Flask record would silently build an archedFunnel model instead (and crash on the
            # missing archRiseFracOfHw/waistWidthFracOfHw/waistHeightFracOfH keys).
            from fb_engine.frame_shape_fit import provisional_flask_model
            return provisional_flask_model(
                prov["topWidthFracOfHw"], prov["neckHeightFracOfH"], prov["domeFullnessFracOfHw"])
        if "topWidthFracOfHw" in prov:
            # T16 ARCHED FUNNEL: also a shape of its own: {"topWidthFracOfHw": w, "archRiseFracOfHw": r,
            # "waistWidthFracOfHw": ww, "waistHeightFracOfH": wh, "bulgeFracOfHw": b}.
            from fb_engine.frame_shape_fit import provisional_arched_funnel_model
            return provisional_arched_funnel_model(
                prov["topWidthFracOfHw"], prov["archRiseFracOfHw"], prov["waistWidthFracOfHw"],
                prov["waistHeightFracOfH"], prov["bulgeFracOfHw"])
        # T8 DIPPED TOP + LEFT-ONLY WAVE: also a shape of its own (see this function's own doc comment).
        from fb_engine.frame_shape_fit import provisional_dipped_left_wave_model
        return provisional_dipped_left_wave_model(prov["waveReachOfHw"], prov["waveHeightOfHh"],
                                                  prov["topDipHalfWidthOfHw"], prov["topDipDepthOfHh"],
                                                  prov["topDipPositionOfHw"])
    if model is None and prov:
        base_frame = resolve_template(prov["from"])[0].get("Frame") or {}
        base = template_shape_model(prov["from"], base_frame, goldens_dir)
        if base is not None:
            if "waistOffsetOfHh" in prov:
                model = provisional_offset_waist_model(base, prov["waistOffsetOfHh"])
            elif "topDipDepthOfHh" in prov:
                model = provisional_dipped_top_model(base, prov["topDipDepthOfHh"], prov["topDipHalfWidthOfHw"])
            elif "archRiseOfHw" in prov:
                # T10 ARCHED HOURGLASS: {"from": <template id>, "archRiseOfHw": r} builds
                # frame_shape_fit.provisional_arched_top_model (the base model plus a top arc r x hw tall).
                from fb_engine.frame_shape_fit import provisional_arched_top_model
                model = provisional_arched_top_model(base, prov["archRiseOfHw"])
            elif "taperAngleDeg" in prov:
                # F30 item 3: Template 12/13, every base feature kept (see provisional_taper_model's own doc).
                model = provisional_taper_model(base, prov["taperAngleDeg"])
            else:
                model = provisional_shape_model(base, prov["topInsetOfDepth"])
    # F30 item 3: taperAngle is declared (provisionalShape.taperAngleDeg), not measured -- the generic
    # hourglass/bottle extractors have no idea the shape is tapered at all, so a REAL fit (once goldens exist)
    # drops the feature entirely rather than getting it wrong. MEASURED on Template 12/13's own first recorded
    # goldens (2026-10-01, all at the declared 8 deg default): Template 13's generic `_bottle` extractor never
    # looks at the tapered side at all, so its real fit succeeds -- and silently loses taperAngle; Template 12's
    # `_hourglass` extractor DOES check the shoulder's own tangent point against the untapered hw, so every
    # tapered golden fails that check and the provisional model (which already carries it) is kept by accident.
    # Re-apply it here unconditionally (true for either source model) so the feature survives regardless of
    # which path produced `model`, rather than relying on which one happens to fail its own validity check.
    if model is not None and prov and "taperAngleDeg" in prov:
        model = dict(model, features={**model["features"], "taperAngle": {"hw": 0.0, "hh": 0.0, "const": prov["taperAngleDeg"]}})
    return model


def build_frame_defs(source_hash, goldens_dir=None):
    """The dict frame-defs.json is serialized from. Templates come from
    template_resolver's own folder discovery, not a hand-kept list."""
    from fb_engine.template_resolver import get_available_templates, resolve_template
    templates = []
    for t in get_available_templates():
        spec, prefix = resolve_template(t["value"])
        frame = spec.get("Frame") or {}
        params = [_param_entry(p) for sk in spec["Sketches"] for p in sk.get("Parameters", [])]
        templates.append({
            "id": t["value"],
            "name": spec["Name"],
            "prefix": prefix,
            "silhouettePreset": frame.get("silhouettePreset"),
            # F8: fitted from the recorded Fusion goldens (frame_shape_fit.py)
            "shapeModel": template_shape_model(t["value"], frame, goldens_dir) if goldens_dir else None,
            "params": params,
            "regions": frame.get("regions"),
            "features": frame.get("features"),
            "handles": frame.get("handles") or [],  # F9: the shape handle binding table
            "handleMigrations": frame.get("handleMigrations") or {},  # F20: old seed key -> the keys it became
            "seedMap": frame.get("seedMap") or [],   # F11: where each outline seed comes from (option B)
            "holds": frame.get("holds") or [],  # frame-holds-shape: the dimensions that keep the seeded shape (seed_geometry.py)
            # F29 item 1: a template can be hidden from the picker (its own shape isn't ready yet) while a
            # saved record that already uses it keeps loading and drawing normally -- every lookup here is
            # still by id over the FULL templates list; only the app's own dropdown reads this flag.
            "hidden": frame.get("hidden", False),
            "sketches": spec["Sketches"],
        })
    return {
        "frameDefsVersion": FRAME_DEFS_VERSION,
        "sourceHash": source_hash,
        "units": "in",
        "defaultTemplate": DEFAULT_TEMPLATE,
        "appearance": {"default": DEFAULT_APPEARANCE, "options": list(APPEARANCE_OPTIONS),
                       "previewColors": dict(APPEARANCE_PREVIEW_COLORS),
                       "renamed": dict(APPEARANCE_RENAMED)},
        "extrusion": [dict(s) for s in EXTRUSION_SETTINGS],
        "fit": dict(FRAME_FIT),
        "templates": templates,
    }
