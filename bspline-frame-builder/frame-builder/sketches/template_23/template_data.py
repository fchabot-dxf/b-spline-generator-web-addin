import os

from template_loader import TemplateLoader
from fb_engine.frame_definition import frame_features
from fb_engine.seed_basis import seed_sketch
from fb_engine.goblet_geometry import CUP_RIM_WIDTH, CUP_STEM_TOP, CUP_STEM_WIDTH, CUP_BOWL_BULGE
from fb_engine.goblet_phases import frame_regions, seed_map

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

TEMPLATE_NAME = "Template 23 - Goblet"
TEMPLATE_DESCRIPTION = ("A goblet: a rim arc, a round bowl, a straight stem flaring to an arched base; each bend mitred or "
                        "joined by the split rule (6 or 4 bars) - Inches Unified")

SKETCH_1_LABEL = "Bounding Box"
SKETCH_1_PARAMETERS = [
    # ReadOnly - owned by b-spline add-in, displayed but not editable.
    {"Name": "widthIn",           "Label": "Width (Model)",  "Category": "Frame Spec", "Val": 9.0, "Unit": "in", "Min": 1.0, "Max": 48.0, "ReadOnly": True},
    {"Name": "heightIn",          "Label": "Height (Model)", "Category": "Frame Spec", "Val": 12.0, "Unit": "in", "Min": 1.0, "Max": 48.0, "ReadOnly": True},
    {"Name": "boundingboxoffset", "Label": "BBox Border",    "Category": "Frame Spec", "Val": 0.25, "Unit": "in", "Min": 0.0, "Expose": True},
]

SKETCH_2_LABEL = "Shape Outline"
SKETCH_2_PARAMETERS = [
    # No shape parameter (Fred's rule: no new parameters): the outline is the seeds' (the app's solved outline on
    # every Send); the literal seeds are its default at 9x12 (fb_engine/goblet_phases.py loop_block).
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
# T23 GOBLET (owner 2026-12-27, the cup-frame v3 design sheet): contour only -- ONE carving area, 8 bars following
# the outline (rim, bowl, stem, flare a side, base), the inner edge the constant offset, every joint a corner mitre.
# NEW: the declared SPLIT RULE (regions["splitRule"], fb_engine/goblet_geometry.py SPLIT_TURN_DEG / STOCK_WIDTHS_IN),
# carried by this template only: a bend is cut when it turns more than 50 deg or the joined piece would not fit the
# widest stock board; otherwise its two bars are one piece (every joint is declared joinable; the app sends the joined
# set as `joinedMiters`, fb_engine/joined_miters.py merges them). The goblet default gives 6 pieces, a tulip 4.
# ---------------------------------------------------------------------------
FRAME_SILHOUETTE_PRESET = "goblet"   # the app's editor-shape-lattice-generator preset (frame-only: no Shape Lattice button)
FRAME_REGIONS = frame_regions()
FRAME_BARS = [dict(b) for b in FRAME_REGIONS["bars"]]
# FB-APP F9: the frame shape HANDLES, all seeded (no Fusion parameter): no template param sets the outline (the phases
# leave it to the seeds), so moving the seeds IS setting it. Fractions (goblet_geometry.py): the rim corners' and the
# stem's half widths (x the effective half width), where the bowl meets the stem (x hh, + = below the middle), the
# bowl arc's outward sagitta (x the effective half width). `generateRange`: [Generate] draws within it (a goblet).
FRAME_HANDLES = [
    {"key": "cupRimWidth", "label": "Rim width", "basis": "hw", "binding": "seeded",
     "generateRange": {"min": 0.88, "max": 1.0}},
    {"key": "cupStemTop", "label": "Bowl depth", "basis": "hh", "binding": "seeded",
     "generateRange": {"min": 0.0, "max": 0.15}},
    {"key": "cupStemWidth", "label": "Stem width", "basis": "hw", "binding": "seeded",
     "generateRange": {"min": 0.36, "max": 0.46}},
    {"key": "cupBowlBulge", "label": "Bowl curve", "basis": "hw", "binding": "seeded",
     "generateRange": {"min": 0.15, "max": 0.24}},
]
# T23 is new: no record was ever saved before, so nothing to migrate.
FRAME_HANDLE_MIGRATIONS = {}
# FB-APP F11 (option B): the seeds come from the app's own solved outline, primitive `prim` = the piece's loop index.
FRAME_SEED_MAP = seed_map()
# N-BAR: the common features (bars + trim) with this template's 8 bar names (fb_engine/joined_miters.py shortens the
# bars feature's bodyNames to the joined set on Send).
FRAME_FEATURES = frame_features([b["name"] for b in FRAME_BARS])
# F8: the app shape MODEL. Fitted from recorded goldens by the `goblet` extractor once they exist (a live Fusion
# session, tools/repro/record_frame_parity.py); until then a PROVISIONAL model of its own: the designer's goblet.
FRAME_SHAPE_EXTRACTOR = "goblet"
FRAME_PROVISIONAL_SHAPE = {"cupRimWidthOfHw": CUP_RIM_WIDTH, "cupStemTopOfHh": CUP_STEM_TOP,
                           "cupStemWidthOfHw": CUP_STEM_WIDTH, "cupBowlBulgeOfHw": CUP_BOWL_BULGE}


def get_template_logic(ui_data=None):
    """
    Returns the parametric logic for Template 23 (Goblet). Standardized to Inches at the schema level (see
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
