"""
cut_scope.py -- a frame's cut touches ONLY the bodies the Send brought in (Fred 2026-12-26: "Just single it out").

MEASURED on the shop PC: the trim cut (extrusion_engine, SURROUND, isParticipantsAutomated = True, through all on both
sides) also cut a 40 MB STEP Fred had imported himself into the same design -- "CUT THROUGH (shell)" then ran for more
than 12 min at ~45 GB. Fusion's automated participants are every SHOWN body the cut's volume meets (hidden bodies are
skipped: memory "hidden bodies break trim", measured F14), whoever made them.

The rule, declared here and read by the solid build (solid_coordinator) for the old-payload path (a pre-cut Send has no
cut at all, fb_engine/frame_pre_cut.py):
  own bodies     the bodies under the Send's B-Spline Set occurrence (Clean / Stamped, panel + surface), found from the
                 core body the bars extrude to (its occurrence's parent), in root context.
  foreign        every other SHOWN body in the design, except this frame's own bars (its component).
  no foreign     the cut keeps isParticipantsAutomated = True, exactly as every board was built (the scope is already
                 right: the only shown bodies it can meet are the Send's own). participants None.
  foreign shown  explicit participants: the Send's own SHOWN bodies -- exactly what the automated cut chose, minus
                 everything foreign. The extruder then builds the cut from the ROOT with the profile in the frame's root
                 context (the board path's MEASURED way, board_scope.cut_context): explicit participants from a sibling
                 component's features is what "regressed reliability" (SWIG / proxies) in the extruder's own note.
  the reach      a flat back's symmetric cut distance (extrusion_engine._cut_reach_cm) is measured over the own bodies
                 (all of them, hidden too) instead of every body in the design: a foreign body no longer stretches it.
An unresolvable core body (no B-Spline Set above it: a palette rebuild on a hand-made body) = None everywhere: as before.

Pure: no adsk (duck-typed on the Fusion objects).
"""


def body_key(body):
    """A root-context body's identity: its occurrence path + its name (proxies of one body in one context agree)."""
    occ = getattr(body, "assemblyContext", None)
    return (getattr(occ, "fullPathName", "") if occ is not None else "", getattr(body, "name", ""))


def _shown(body):
    """The body's EFFECTIVE visibility (root-context proxy: the occurrence's bulb included); unreadable = shown."""
    try:
        return bool(body.isVisible)
    except Exception:
        return True


def _occ_bodies(occ):
    out = list(getattr(occ, "bRepBodies", None) or [])
    for child in list(getattr(occ, "childOccurrences", None) or []):
        out.extend(_occ_bodies(child))
    return out


def send_bodies(core_body):
    """Every body under the core body's B-Spline Set occurrence (its occurrence's parent), root context; None when the
    core body has no such parent."""
    try:
        bset = core_body.assemblyContext.assemblyContext
    except Exception:
        return None
    if bset is None:
        return None
    return _occ_bodies(bset)


def design_bodies(design):
    """Every body in the design, root context (root's own + each occurrence's proxies)."""
    root = design.rootComponent
    out = list(root.bRepBodies)
    for occ in root.allOccurrences:
        out.extend(list(occ.bRepBodies))
    return out


def plan_cut_scope(design, core_body, frame_comp):
    """{"own": [bodies] | None, "participants": [bodies] | None, "foreign": [body keys]} -- see the module docstring."""
    own = send_bodies(core_body) if core_body is not None else None
    if not own:
        return {"own": None, "participants": None, "foreign": []}
    own_keys = {body_key(b) for b in own}
    frame_name = getattr(frame_comp, "name", None)
    foreign = [b for b in design_bodies(design)
               if _shown(b) and body_key(b) not in own_keys
               and getattr(getattr(b, "parentComponent", None), "name", None) != frame_name]
    participants = [b for b in own if _shown(b)] if foreign else None
    return {"own": own, "participants": participants, "foreign": [body_key(b) for b in foreign]}
