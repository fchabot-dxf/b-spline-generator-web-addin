import os

from template_loader import TemplateLoader
from fb_engine.frame_definition import frame_features
from fb_engine.seed_basis import seed_sketch
from fb_engine.card_suit_geometry import SPADE_FOOT_NECK
from fb_engine.card_suit_phases import frame_regions, seed_map

# Per-template loader instance. State (caches, folder path) lives on the
# instance so two templates can never share caches or step on each
# other's sys.modules entries. ``reload_all`` drops caches so edited
# phase files take effect without restarting Fusion.
_loader = TemplateLoader(os.path.dirname(os.path.realpath(__file__)))
load_all_sketches = _loader.load_all_sketches
reload_all = _loader.reload_all

reload_all()


# ---------------------------------------------------------------------------
# UI metadata - declared at module load time. ``get_template_logic`` simply
# stamps these onto the auto-discovered sketch dicts.
# ---------------------------------------------------------------------------

TEMPLATE_NAME = "Template 21 - Spade"
TEMPLATE_DESCRIPTION = ("A card spade: a pointed top, two round lobes, a fat foot flaring to a flat base (7 mitred bars) - Inches Unified")

SKETCH_1_LABEL = "Bounding Box"
SKETCH_1_PARAMETERS = [
    # ReadOnly - owned by b-spline add-in, displayed but not editable.
    {"Name": "widthIn",           "Label": "Width (Model)",  "Category": "Frame Spec", "Val": 7.0, "Unit": "in", "Min": 1.0, "Max": 48.0, "ReadOnly": True},
    {"Name": "heightIn",          "Label": "Height (Model)", "Category": "Frame Spec", "Val": 9.0, "Unit": "in", "Min": 1.0, "Max": 48.0, "ReadOnly": True},
    {"Name": "boundingboxoffset", "Label": "BBox Border",    "Category": "Frame Spec", "Val": 0.25, "Unit": "in", "Min": 0.0, "Expose": True},
]

SKETCH_2_LABEL = "Shape Outline"
SKETCH_2_PARAMETERS = [
    # No shape parameter (Fred's rule: no new parameters): the outline is the seeds' (the app's solved outline on
    # every Send); the literal seeds are its default at 7x9 (fb_engine/card_suit_phases.py loop_block).
]

SKETCH_3_LABEL = "Frame Enclosure"
SKETCH_3_PARAMETERS = [
    {
        # Static cap as every other template: p03_03 finds the inner corners by computed position.
        "Name": "frame_thickness",
        "Label": "Frame thickness",
        "Category": "Frame Spec",
        "Val": 0.75,
        "Unit": "in",
        "Min": 0.25,
        "Max": 1.5,
        "Expose": True,
    },
]


# ---------------------------------------------------------------------------
# FB-APP S1: this template's frame declaration (frame-defs.json for the app, the extruder from S6).
# T21 SPADE (Fred 2026-12-26, approved silhouette A2 "Tige plus epaisse", .evidence/frames/spade4.png): contour only -- ONE carving area, 7 bars
# following the outline, every joint a real angle and MITRED (Fred: "always miter"). The phases, the bars, the
# miters and the seed map all come from fb_engine/card_suit_phases.py's ONE declared table (CARD_SUITS["spade"]),
# shared with Template 22 (Diamond); the outline itself from fb_engine/card_suit_geometry.py (the app's
# spadeConstruction is its JS port).
# ---------------------------------------------------------------------------
FRAME_SILHOUETTE_PRESET = "spade"   # the app's editor-shape-lattice-generator preset (frame-only: no Shape Lattice button)
# 7 bars, one per piece (upper_R, lobe_R, foot_R, base, foot_L, lobe_L, upper_L), each mitred at both ends.
# Explicit (every arc is mitred at BOTH ends, as Templates 16/17), named by the BAR NAMING rule.
FRAME_BARS = [dict(b) for b in frame_regions("spade")["bars"]]
FRAME_REGIONS = frame_regions("spade")
# FB-APP F9: the frame shape HANDLE. Seeded (no Fusion parameter): no template param sets the outline (the phases
# leave it to the seeds), so moving the seeds IS setting it.
#   footNeck: the foot's top half width (where it meets the lobes), a fraction of hw -- Fred's mockups A1 / A2 / A3 = 0.35 / 0.46 (approved) / 0.57; default 0.6
#     (card_suit_geometry.SPADE_FOOT_NECK: the neck mitre stays buildable at the 0.75 in bar).
#     `generateRange`: [Generate] draws within it; a drag reaches the app's declared travel.
FRAME_HANDLES = [
    {"key": "footNeck", "label": "Neck width", "basis": "hw", "binding": "seeded",
     "generateRange": {"min": 0.54, "max": 0.66}},
]
# T21 is new: no record was ever saved before, so nothing to migrate.
FRAME_HANDLE_MIGRATIONS = {}
# FB-APP F11 (option B): the seeds come from the app's own solved outline, primitive `prim` = the piece's loop
# index (the app's spade order is the Fusion loop order: nothing reversed).
FRAME_SEED_MAP = seed_map("spade")
# N-BAR: the common features (bars + trim) with this template's 7 bar names.
FRAME_FEATURES = frame_features([b["name"] for b in FRAME_BARS])
# F8: the app shape MODEL. Fitted from recorded goldens by the `spade` extractor once they exist (a live Fusion
# session, tools/repro/record_frame_parity.py); until then a PROVISIONAL model of its own: the approved neck.
FRAME_SHAPE_EXTRACTOR = "spade"
FRAME_PROVISIONAL_SHAPE = {"spadeFootNeckOfHw": SPADE_FOOT_NECK}


def get_template_logic(ui_data=None):
    """
    Returns the parametric logic for Template 21 (Spade). Standardized to Inches at the schema level (see
    Template 1). Sketches and their phases are discovered by ``TemplateLoader``; UI metadata is stamped onto each
    sketch dict here.
    """
    sketches = load_all_sketches(ui_data)
    s1, s2, s3 = sketches[0], sketches[1], sketches[2]

    s1["Label"] = SKETCH_1_LABEL
    s1["Parameters"] = SKETCH_1_PARAMETERS

    s2["Label"] = SKETCH_2_LABEL
    s2["Parameters"] = SKETCH_2_PARAMETERS
    seed_sketch(s2)  # F14 (S8): the seeds follow the safe zone (fb_engine/seed_basis.py)

    s3["Label"] = SKETCH_3_LABEL
    s3["Parameters"] = SKETCH_3_PARAMETERS

    return {
        "Name": TEMPLATE_NAME,
        "Description": TEMPLATE_DESCRIPTION,
        "Sketches": [s1, s2, s3],
        "Frame": {
            "silhouettePreset": FRAME_SILHOUETTE_PRESET,
            "regions": FRAME_REGIONS,
            "features": [dict(f) for f in FRAME_FEATURES],
            "handles": [dict(h) for h in FRAME_HANDLES],
            "handleMigrations": {k: list(v) for k, v in FRAME_HANDLE_MIGRATIONS.items()},
            "seedMap": [dict(e) for e in FRAME_SEED_MAP],
            "shapeExtractor": FRAME_SHAPE_EXTRACTOR,
            "provisionalShape": dict(FRAME_PROVISIONAL_SHAPE),
        },
    }
