"""
seed_geometry.py — FB-APP F11, option B (Fred: "simply seed it in position").

The app's seeded frame shape reaches Fusion as SEED GEOMETRY: the template's
own shape-outline seeds (the literal points its phases already declare, and
the temporary seed radius dims they set then delete) are moved to the app's
solved outline. The sketch's own constraints (coincidence, tangency, the pin
welds) then solve from there. No user parameter is added.

frame-holds-shape (MEASURED live 2026-12-20): seeds alone leave the shape free
-- a later widthIn change in Fusion bent T1's radii -- so a template may also
declare HOLDS (template_data FRAME_HOLDS -> Frame["holds"]): one dimension per
free shape value, sent as {id: {"expression": "<Fusion expression>"}} (the
app's rule for that value at any board size, frame-handles.js frameHoldSeeds).
Each becomes a dimension step named `id`, in a "Holds" block appended to its
sketch (after the template's own blocks: the welds and symmetry are in). The
model parameters are the dimensions' own; still no user parameter.

`seed_geometry` (built by the app from template_data FRAME_SEED_MAP, see
editor/frame-handles.js frameSeedGeometry): {id: {"points": [[x, y], ...]}}
for a Line / Arc3Point block (Fusion sketch coordinates, inches), or
{id: {"radius": r}} for a seed Radius dim (inches), or {id: {"expression": e}}
for a declared hold.

Pure: returns a changed COPY of the resolved template.
"""
import copy


class SeedGeometryError(ValueError):
    """A seed names nothing in the template, or has the wrong shape."""


def _in(v):
    return f"{float(v)} in"


def _hold_blocks(out, pending):
    """Pop the declared holds out of `pending`; {sketch name: [dimension step]} in declared order."""
    steps = {}
    for hold in (out.get("Frame") or {}).get("holds") or []:
        if hold["id"] not in pending:
            continue
        seed = pending.pop(hold["id"])
        expr = seed.get("expression") if isinstance(seed, dict) else None
        if not isinstance(expr, str) or not expr.strip():
            raise SeedGeometryError(f"seed {hold['id']!r}: a hold needs an 'expression'")
        steps.setdefault(hold["sketch"], []).append(dict(copy.deepcopy(hold["dim"]), Name=hold["id"], Expression=expr))
    return steps


def apply_seed_geometry(template, seed_geometry):
    out = copy.deepcopy(template)
    pending = dict(seed_geometry or {})
    holds = _hold_blocks(out, pending)
    for sketch in out.get("Sketches", []):
        for block in sketch.get("Blocks", []):
            for step in block.get("BuildSequence", []) or []:
                key = step.get("ID") if step.get("Type") in ("Line", "Arc3Point") else (
                    step.get("Name") if step.get("Type") == "Radius" else None)
                if key not in pending:
                    continue
                seed = pending.pop(key)
                if step["Type"] == "Radius":
                    if "radius" not in seed:
                        raise SeedGeometryError(f"seed {key!r}: a Radius seed needs 'radius'")
                    step["Expression"] = _in(seed["radius"])
                else:
                    pts = seed.get("points")
                    if not isinstance(pts, list) or len(pts) != len(step.get("Points", [])):
                        raise SeedGeometryError(f"seed {key!r}: {len(step.get('Points', []))} points expected")
                    step["Points"] = [[_in(x), _in(y)] for x, y in pts]
    if pending:
        raise SeedGeometryError(f"seed(s) not in the template: {sorted(pending)}")
    for sketch in out.get("Sketches", []):
        steps = holds.pop(sketch.get("Name"), None)
        if steps:
            sketch.setdefault("Blocks", []).append(
                {"Name": "Holds", "PhaseID": f"{sketch['Name']}_holds", "BuildSequence": steps})
    if holds:
        raise SeedGeometryError(f"hold(s) for a sketch not in the template: {sorted(holds)}")
    # 'UnseededOnly' steps (H23 item 63, T10 taper): a constraint the LITERAL (unseeded) construction needs to
    # hold its default shape -- e.g. T10's top horns' Vertical -- but that would override sent geometry (a
    # tapered horn). A seeded build drops them; the unseeded path (Sketch Builder, goldens) keeps them.
    if seed_geometry:
        for sketch in out.get("Sketches", []):
            for block in sketch.get("Blocks", []):
                seq = block.get("BuildSequence")
                if seq:
                    block["BuildSequence"] = [st for st in seq if not st.get("UnseededOnly")]
    return out
