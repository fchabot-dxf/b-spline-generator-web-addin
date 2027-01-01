"""
frame_pre_cut.py -- the Send's bodies arrive already CUT to the frame (Fred 2026-12-26, "better to cut before").

Measured on the shop PC (4 x 6 board, stamp grid 369 x 551, Clean + Stamped): the frame step took 102 s of a 232 s Send,
and in another Send its "CUT THROUGH (shell)" trim ran over 4.5 min at ~47 GB private memory. The web app now writes
the Send's STEP bodies cut to the frame (main/export-flow.js fusionSendParts: the STEP download's own cut -- the lip,
else the outline, with the inset window's hole) and says so on the frame payload: `bodiesPreCut: true`
(main/frame-panel.js FRAME_PRE_CUT_KEY, the same literal as PRE_CUT_KEY below).

[Send frame] then builds the frame as always -- the sketches (the Pull from Fusion reads them back; CAM picks nothing
from them), the bars and the window bars (wood bodies the STEP does not carry; CAM's Frame setup binds them by name) --
but NOT the trim cut and NOT the window hole cut: the panel already has that shape. Every other piece of the frame
step is unchanged; the back mode is still stamped (it only chooses how a cut reaches, and there is none).

The choice travels as a frame-component attribute stamped by [Send frame] (the Bars Off / Back mode pattern,
fb_engine/frame_bars.py, fb_engine/back_mode.py), so a palette rebuild of the same frame skips the cut too. An absent
flag (every payload and every frame before this) = the add-in cuts, exactly as before. The palette that sends the flag
ships inside the add-in (b-spline-gen _palette_url: the local html), so the flag and this reader deploy together; a new
add-in with an older palette gets no flag and cuts as before. (An old add-in handed the flag would ignore it and run its
trim on an already-cut body -- not measured; tools/repro/fusion_send_precut_check.py can run that case.)

Pure: no adsk.
"""

PRE_CUT_KEY = "bodiesPreCut"  # the frame payload's key (main/frame-panel.js FRAME_PRE_CUT_KEY)
PRE_CUT_ATTR = ("FrameBuilder", "BodiesPreCut")  # the frame component's attribute group/name; value PRE_CUT_ON
PRE_CUT_ON = "1"


def pre_cut_of(payload):
    """True only when the payload says `bodiesPreCut: true` literally; anything else = the add-in cuts (as before)."""
    return isinstance(payload, dict) and payload.get(PRE_CUT_KEY) is True


def stamp_pre_cut(comp, pre_cut, log=None):
    """Tag the frame component PRE_CUT_ON when `pre_cut` is True; nothing at all otherwise (an old frame is untagged).
    True when stamped."""
    if pre_cut is not True or comp is None:
        return False
    try:
        comp.attributes.add(PRE_CUT_ATTR[0], PRE_CUT_ATTR[1], PRE_CUT_ON)
        return True
    except Exception as e:  # a component that refuses attributes is cut by the add-in, as before
        if log:
            log(f"Could not tag component '{getattr(comp, 'name', '?')}' with the BodiesPreCut attribute: {e}", "WARNING")
        return False


def pre_cut_on_comp(comp):
    """True when the frame component carries PRE_CUT_ON, else False (untagged / unreadable = the add-in cuts)."""
    try:
        a = comp.attributes.itemByName(*PRE_CUT_ATTR)
    except Exception:
        return False
    return bool(a) and getattr(a, "value", None) == PRE_CUT_ON


# A bar's "to face" extent (the panel's underside): what Fusion does where the bar's profile leaves that face
# (ToEntityExtentDefinition isChained). Keyed by pre-cut:
#   False (the add-in cuts): chained, as every frame before -- the bars lie well inside the uncut panel.
#   True  (the STEP arrived cut): NOT chained = Fusion extends the underside face. The cut panel's edge IS the bar's
#         outer edge, to ~0.002 mm (the STEP's cut is a fitted curve, the sketch's an arc). MEASURED live 2027-01-01
#         (main 11d9bcdd, T1 hourglass 7 x 9 with bricks): chained, frame_right / frame_left were refused
#         (EXTRUDE_CREATION_FAIL_ERROR "The extrusion profile falls outside the boundary of the selected body", ~10 s
#         each); not chained both built in 0.6 s, and frame_top / frame_bottom were identical either way.
TO_FACE_CHAINED_BY_PRE_CUT = {False: True, True: False}


def to_face_chained(pre_cut):
    """The TO_FACE_CHAINED_BY_PRE_CUT row: isChained for a bar's to-face extent."""
    return TO_FACE_CHAINED_BY_PRE_CUT[bool(pre_cut)]


def drop_cut_plans(to_process):
    """The extrude list without its cut plans (the SURROUND trim and the window hole cut): the bars and the window
    bars stay. `to_process` = [(profile, plan, index)] (extrusion_engine's own list)."""
    return [c for c in to_process if c[1].get("kind") != "SURROUND"]
