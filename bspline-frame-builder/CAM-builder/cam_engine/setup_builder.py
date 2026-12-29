"""Setup builder.

Creates the four Setups, each pointed at the right Manufacturing Model
via ``setupInput.models`` (the API has no explicit MM->Setup linkage,
the binding is implicit through the bodies/occurrences supplied).

  +------------------------+----------------+------------------------+
  | Setup                  | MM rule        | Stock + WCS notes      |
  +========================+================+========================+
  | Stock                  | ``stock``      | auto bbox / model orig |
  | B-spline Back          | ``bspline_set``| CAM_POSITION box / pt  |
  | B-spline Top           | ``bspline_set``| from prev / flipped pt |
  | Frame                  | ``frame``      | auto bbox / reoriented |
  +------------------------+----------------+------------------------+

Empty stubs by design: no operations are added. The user adds toolpaths
themselves in the CAM workspace once the Setups exist.

Reference: see ``CAM_API_NOTES.md`` -- "Setup creation", "WCS
programmatically", "Stock", "Empty Setups".
"""

import adsk.core
import adsk.cam
import adsk.fusion

from . import parameter_introspect as pi
from . import op_ledger
from . import hole_chain
from .cam_position import CAM_POSITION
from . import stock_dims
from cam_utils import get_design


# Default machine assigned to every Setup created by this engine.
DEFAULT_SETUP_MACHINE_URL = "cloud://Ultimate Bee 3 axis.mch"


def _assign_default_machine(setup, setup_name, logger):
    """Assign the project default machine to a freshly-created Setup.

    Heavy logging at every step so we can see exactly where this
    fails when it does. Non-fatal: any failure logs and continues
    without an attached machine.
    """
    # Step A: function entry — proves the call site executed
    _log(logger, f"SETUP MACHINE ({setup_name}): A — function entry", "DEBUG")

    # Step B: setup validity
    try:
        _log(logger, f"SETUP MACHINE ({setup_name}): B — setup type={type(setup).__name__} isValid={getattr(setup, 'isValid', '?')}", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP MACHINE ({setup_name}): B — could not introspect setup: {e}", "DEBUG")

    # Step C: machine.before — what's currently on the setup
    try:
        before = setup.machine
        if before is None:
            _log(logger, f"SETUP MACHINE ({setup_name}): C — setup.machine before = None", "DEBUG")
        else:
            _log(logger, f"SETUP MACHINE ({setup_name}): C — setup.machine before = {before.vendor!r}/{before.model!r}", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP MACHINE ({setup_name}): C — read setup.machine raised: {e}", "WARNING")

    # Step D: get CAM manager & library
    try:
        cam_mgr = adsk.cam.CAMManager.get()
        ml = cam_mgr.libraryManager.machineLibrary
        _log(logger, f"SETUP MACHINE ({setup_name}): D — got machineLibrary", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP MACHINE ({setup_name}): D — CAMManager/library access failed: {e}", "WARNING")
        return False

    # Step E: build URL
    try:
        url = adsk.core.URL.create(DEFAULT_SETUP_MACHINE_URL)
        _log(logger, f"SETUP MACHINE ({setup_name}): E — URL.create({DEFAULT_SETUP_MACHINE_URL!r}) -> {url.toString()!r}", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP MACHINE ({setup_name}): E — URL.create failed: {e}", "WARNING")
        return False

    # Step F: load machine via machineAtURL
    machine = None
    try:
        machine = ml.machineAtURL(url)
        _log(logger, f"SETUP MACHINE ({setup_name}): F — machineAtURL returned {'<None>' if machine is None else f'{machine.vendor!r}/{machine.model!r}'}", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP MACHINE ({setup_name}): F — machineAtURL raised: {e}", "WARNING")
        return False
    if machine is None:
        _log(logger, f"SETUP MACHINE ({setup_name}): F — machine is None; aborting", "WARNING")
        return False

    # Step G: try setup.machine = machine
    g_success = False
    try:
        setup.machine = machine
        g_success = True
        _log(logger, f"SETUP MACHINE ({setup_name}): G — setup.machine = machine OK (no exception)", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP MACHINE ({setup_name}): G — setup.machine = machine raised: {type(e).__name__}: {e}", "WARNING")

    # Step H: try setup.machineDefinitionURL = url (alternate path)
    h_success = False
    if not g_success:
        try:
            setup.machineDefinitionURL = DEFAULT_SETUP_MACHINE_URL
            h_success = True
            _log(logger, f"SETUP MACHINE ({setup_name}): H — setup.machineDefinitionURL = URL OK", "DEBUG")
        except Exception as e:
            _log(logger, f"SETUP MACHINE ({setup_name}): H — setup.machineDefinitionURL raised: {type(e).__name__}: {e}", "WARNING")

    # Step I: verify by reading back
    try:
        after = setup.machine
        if after is None:
            _log(logger, f"SETUP MACHINE ({setup_name}): I — setup.machine AFTER assignment is STILL None — write silently failed", "WARNING")
        else:
            _log(logger, f"SETUP MACHINE ({setup_name}): I — setup.machine AFTER = {after.vendor!r}/{after.model!r} ✓")
    except Exception as e:
        _log(logger, f"SETUP MACHINE ({setup_name}): I — read after-assignment failed: {e}", "WARNING")

    return g_success or h_success


def _design_of(cam):
    """The Design of ``cam``'s document, or None."""
    try:
        return adsk.fusion.Design.cast(cam.parentDocument.products.itemByProductType('DesignProductType'))
    except Exception:
        return None


def setup_specs(design=None):
    """SETUP_SPECS with the Frame role expanded into its pieces (frame_layout, FRAME-SPLIT). With no saved layout the
    result IS SETUP_SPECS' own entries (one 'Frame'). Every place that walks the declared setups walks this."""
    from . import frame_layout
    out = []
    for spec in SETUP_SPECS:
        if spec.get('role') == 'frame':
            names = frame_layout.design_body_names(design) if design else None
            present = frame_layout.present_sides(names) if names is not None else None
            # Bars Off (frame-builder fb_engine/frame_bars.py, 2026-11-23): a design whose frame bodies were never built
            # (the frame SHAPE only, or no frame at all) has nothing to cut in wood -- no Frame setup. Unreadable = as before.
            if present is not None and not present:
                continue
            out.extend(frame_layout.expand(spec, frame_layout.load(design), present))
        else:
            out.append(spec)
    return out


def _spec_bodies(mm, spec, logger=None):
    """The MM bodies a spec's setup binds: all of them, or -- a Frame piece ('bars') -- only its frame_<bar> bodies."""
    bodies = _collect_bodies(mm)
    bars = spec.get('bars')
    if not bars:
        return bodies
    from . import frame_layout
    picked = [b for b in bodies if frame_layout.body_matches(getattr(b, 'name', ''), bars)]
    if not picked:
        _log(logger, f"SETUP BUILD ({spec['name']}): no frame bar on side(s) {'/'.join(bars)} in the MM -- bound nothing", "WARNING")
    return picked


def _declared_template_bases():
    """The names the add-in renames its stamped operations to: every declared template leaf, sans extension."""
    return {leaf[:-len('.f3dhsm-template')] if leaf.endswith('.f3dhsm-template') else leaf
            for spec in SETUP_SPECS for leaf in (spec.get('cloud_templates') or [])}


def apply_state(cam, design, setup_name):
    """What the Toolpaths list shows for a setup's own APPLY button: None when the setup carries no declared role (nothing
    to apply), else {'enabled': bool, 'why': str}. A hand-built setup is disabled with the reason (op_ledger.hand_built)."""
    roles = bind_roles(cam)
    for spec in setup_specs(design):
        found = roles.get(spec['name'], [])
        if len(found) == 1 and found[0].name == setup_name:
            if op_ledger.hand_built(design, found[0], spec['name'], _declared_template_bases()):
                return {'enabled': False, 'why': 'built by hand -- APPLY adds nothing to it'}
            return {'enabled': True, 'why': ''}
    return None


def apply_templates_to_existing_setups(cam, logger=None, only=None):
    """Apply cloud templates to every setup whose name matches SETUP_SPECS.

    Iterates SETUP_SPECS to find each spec's declared ``cloud_templates``
    list, then finds the live setup with the matching name and calls
    ``_apply_cloud_templates`` on it. Honors per-project overrides via
    template_assignments.resolve_templates so the user's UI edits still
    take effect.

    Used by the APPLY TOOLPATHS button in the palette flow split:
    BUILD creates setups without templates, then APPLY TOOLPATHS stamps
    them in. Lets the user click Origin on Table Attach Point between
    the two phases.

    Returns the count of setups successfully processed.
    """
    if cam is None:
        return 0
    # role name -> its setup (exact name, then alias: bind_roles); ``only`` = one live setup's name (the per-setup APPLY)
    live_by_name = {n: v[0] for n, v in bind_roles(cam, logger).items() if len(v) == 1}
    if only is not None:
        live_by_name = {n: s for n, s in live_by_name.items() if s.name == only}

    n_processed = 0
    for spec in setup_specs(_design_of(cam)):
        name = spec['name']
        setup = live_by_name.get(name)
        if setup is None:
            _log(logger, f"APPLY TEMPLATES: setup '{name}' not in CAM tree, skipping", "DEBUG")
            continue
        design = None
        try:
            from . import template_assignments as _tpl_overrides
            design = adsk.fusion.Design.cast(
                cam.parentDocument.products.itemByProductType('DesignProductType'))
            cloud_templates = _tpl_overrides.resolve_templates(
                design, spec.get('tpl_key', name), spec.get('cloud_templates') or [])
        except Exception as e:
            _log(logger, f"APPLY TEMPLATES ({name}): override lookup failed ({e}); using spec defaults", "WARNING")
            cloud_templates = spec.get('cloud_templates') or []
        if op_ledger.hand_built(design, setup, name, _declared_template_bases()):
            _log(logger, f"APPLY TEMPLATES ({name}): skipped -- built by hand (no add-in record, and it holds "
                         f"operation(s) the add-in did not make); nothing is added to it", "INFO")
            continue
        if not cloud_templates:
            _log(logger, f"APPLY TEMPLATES ({name}): no templates declared, skipping", "DEBUG")
            _apply_hole_chain(cam, setup, spec, design, None, logger)
            continue
        try:
            stamped = []
            _apply_cloud_templates(setup, cloud_templates, name, logger, design=design, stamped=stamped)
            if spec.get('op_heights'):
                _apply_op_heights(setup, name, logger, only=_keys_of(stamped))
            _apply_hole_chain(cam, setup, spec, design, None, logger)
            n_processed += 1
        except Exception as e:
            _log(logger, f"APPLY TEMPLATES ({name}): raised {type(e).__name__}: {e}", "WARNING")
    _log(logger, f"APPLY TEMPLATES: processed {n_processed} setup(s)", "INFO")
    return n_processed


def log_position_diagnostics(cam, logger=None):
    """Heavy diagnostic dump of every relevant coordinate for table_0 tuning.

    Logs (in cm unless stated):
      - For each setup: WCS Matrix3D translation, stockMode, stock bbox
      - For each setup model: world-coord bbox (CAD position)
      - For the loaded Ultimate Bee sim model:
        * static_0 occurrence transform translation
        * MDF spoilboard + fence body world bboxes
        * fence inside-corner-bottom vertex world position
      - The .mch's current table_0.attach_frame.point + x_direction + z_direction

    The goal is to correlate (a) where the workpiece ends up vs (b) what
    table_0 is set to vs (c) where the sim model fence corner is — across
    several .mch table_0 values — until we know the exact mapping.

    Call after BUILD finishes, before APPLY TOOLPATHS, with logger=_logger.
    Output prefix: 'POS DIAG:' so it greps easily.
    """
    if cam is None:
        _log(logger, "POS DIAG: cam is None", "WARNING")
        return

    _log(logger, "POS DIAG: ============= START =============", "INFO")

    # 1. .mch table_0 snapshot
    try:
        import json, os
        for mch_path in [
            r"C:\Users\danse\AppData\Roaming\Autodesk\CAM360\machines\Ultimate Bee 3 axis.mch",
        ]:
            if not os.path.exists(mch_path):
                continue
            with open(mch_path, 'r', encoding='utf-8') as f:
                mch = json.load(f)
            try:
                t0 = mch['kinematics']['default']['parts'][0]['parts'][0]
                pt = t0['attach_frame']['point']
                xd = t0['attach_frame']['x_direction']
                zd = t0['attach_frame']['z_direction']
                model_urn = mch['fusion']['default']['model_urn']
                _log(logger, f"POS DIAG: .mch model_urn = {model_urn}", "INFO")
                _log(logger, f"POS DIAG: .mch table_0.attach_frame.point = {pt} (mm)", "INFO")
                _log(logger, f"POS DIAG: .mch table_0.attach_frame.x_direction = {xd}", "INFO")
                _log(logger, f"POS DIAG: .mch table_0.attach_frame.z_direction = {zd}", "INFO")
            except Exception as e:
                _log(logger, f"POS DIAG: .mch table_0 read failed: {e}", "WARNING")
    except Exception as e:
        _log(logger, f"POS DIAG: .mch read raised: {type(e).__name__}: {e}", "WARNING")

    # 2. Sim model state
    try:
        app = adsk.core.Application.get()
        sim_doc = None
        for i in range(app.documents.count):
            d = app.documents.item(i)
            if 'Ultimate Bee 3 axis' in d.name:
                sim_doc = d
                break
        if sim_doc is None:
            _log(logger, "POS DIAG: no Ultimate Bee sim doc loaded", "WARNING")
        else:
            _log(logger, f"POS DIAG: sim doc: '{sim_doc.name}'", "INFO")
            sim_design = None
            for i in range(sim_doc.products.count):
                p = sim_doc.products.item(i)
                if isinstance(p, adsk.fusion.Design):
                    sim_design = p; break
            if sim_design:
                root = sim_design.rootComponent
                for i in range(root.occurrences.count):
                    o = root.occurrences.item(i)
                    if o.component and o.component.name == 'static_0':
                        t = o.transform2.translation
                        _log(logger, f"POS DIAG: static_0 occurrence translation = ({t.x:.3f}, {t.y:.3f}, {t.z:.3f}) cm", "INFO")
                        bb = o.boundingBox
                        _log(logger, f"POS DIAG: static_0 world bbox = ({bb.minPoint.x:.3f},{bb.minPoint.y:.3f},{bb.minPoint.z:.3f}) → ({bb.maxPoint.x:.3f},{bb.maxPoint.y:.3f},{bb.maxPoint.z:.3f}) cm", "INFO")
                        break
                # Find MDF/fence body
                def find_mdf(occ):
                    if occ.component and occ.component.name == 'MDF':
                        return occ
                    for k in range(occ.childOccurrences.count):
                        r = find_mdf(occ.childOccurrences.item(k))
                        if r: return r
                    return None
                mdf = None
                for i in range(root.occurrences.count):
                    r = find_mdf(root.occurrences.item(i))
                    if r: mdf = r; break
                if mdf:
                    for k in range(mdf.bRepBodies.count):
                        b = mdf.bRepBodies.item(k)
                        bb = b.boundingBox
                        _log(logger, f"POS DIAG: MDF body '{b.name}' world bbox = ({bb.minPoint.x:.3f},{bb.minPoint.y:.3f},{bb.minPoint.z:.3f}) → ({bb.maxPoint.x:.3f},{bb.maxPoint.y:.3f},{bb.maxPoint.z:.3f}) cm", "INFO")
                        if b.name == 'fence':
                            for vi in range(b.vertices.count):
                                v = b.vertices.item(vi)
                                p = v.geometry
                                if abs(p.x) < 0.01 and abs(p.y) < 0.01 and abs(p.z) < 0.01:
                                    _log(logger, f"POS DIAG: fence inside-corner-bottom vertex at design world ({p.x:.3f}, {p.y:.3f}, {p.z:.3f}) cm", "INFO")
                                    break
    except Exception as e:
        _log(logger, f"POS DIAG: sim model probe raised: {type(e).__name__}: {e}", "WARNING")

    # 2b. Full machine kinematic chain
    try:
        app = adsk.core.Application.get()
        camMgr = adsk.cam.CAMManager.get()
        lib = camMgr.libraryManager.machineLibrary
        cloud_url = adsk.core.URL.create("cloud://Ultimate Bee 3 axis.mch")
        machine = lib.machineAtURL(cloud_url)
        if machine:
            _log(logger, f"POS DIAG: machine resolved: {machine.vendor}/{machine.model}", "INFO")
            _log(logger, f"POS DIAG: machine id: {machine.id}", "INFO")
            kin = machine.kinematics
            def walk_kin(part, depth=0):
                indent = "  " * depth
                _log(logger, f"POS DIAG: kin {indent}part id='{part.id}'", "INFO")
                for a in ('axis', 'spindle', 'toolStation', 'partType'):
                    if hasattr(part, a):
                        try:
                            v = getattr(part, a)
                            if v is not None and not callable(v):
                                _log(logger, f"POS DIAG: kin {indent}  {a} = {v}", "INFO")
                        except Exception: pass
                # Children
                try:
                    for k in range(part.children.count):
                        walk_kin(part.children.item(k), depth+1)
                except Exception:
                    pass
            for k in range(kin.parts.count):
                walk_kin(kin.parts.item(k))
    except Exception as e:
        _log(logger, f"POS DIAG: kinematic walk raised: {type(e).__name__}: {e}", "WARNING")

    # 3. Per-setup state — WCS + stock + model bboxes
    for i in range(cam.setups.count):
        s = cam.setups.item(i)
        _log(logger, f"POS DIAG: --- Setup '{s.name}' ---", "INFO")
        try:
            wcs = s.workCoordinateSystem
            t = wcs.translation
            _log(logger, f"POS DIAG: {s.name} WCS translation = ({t.x:.3f}, {t.y:.3f}, {t.z:.3f}) mm", "INFO")   # the WCS reads in mm (item 82)
            # Full Matrix3D — extract axis vectors
            try:
                arr = wcs.asArray()
                # Standard 4x4: rows are [x_axis | y_axis | z_axis | translation]
                _log(logger, f"POS DIAG: {s.name} WCS Matrix3D asArray = {[f'{v:.4f}' for v in arr]}", "INFO")
            except Exception as e:
                _log(logger, f"POS DIAG: {s.name} Matrix3D.asArray failed: {e}", "WARNING")
            # Origin + axes via accessors
            try:
                ox = wcs.getCell(0, 3)
                oy = wcs.getCell(1, 3)
                oz = wcs.getCell(2, 3)
                _log(logger, f"POS DIAG: {s.name} WCS getCell origin = ({ox:.3f}, {oy:.3f}, {oz:.3f})", "INFO")
                # X axis = col 0
                xa = (wcs.getCell(0,0), wcs.getCell(1,0), wcs.getCell(2,0))
                ya = (wcs.getCell(0,1), wcs.getCell(1,1), wcs.getCell(2,1))
                za = (wcs.getCell(0,2), wcs.getCell(1,2), wcs.getCell(2,2))
                _log(logger, f"POS DIAG: {s.name} WCS xAxis = {xa}", "INFO")
                _log(logger, f"POS DIAG: {s.name} WCS yAxis = {ya}", "INFO")
                _log(logger, f"POS DIAG: {s.name} WCS zAxis = {za}", "INFO")
            except Exception as e:
                _log(logger, f"POS DIAG: {s.name} getCell failed: {e}", "WARNING")
        except Exception as e:
            _log(logger, f"POS DIAG: {s.name} WCS read raised: {e}", "WARNING")
        # Stock dims
        for pn in ['stockXLow','stockXHigh','stockYLow','stockYHigh','stockZLow','stockZHigh','stockMode']:
            try:
                pp = s.parameters.itemByName(pn)
                if pp:
                    _log(logger, f"POS DIAG: {s.name} {pn} = {pp.expression}", "INFO")
            except Exception:
                pass
        # job_positionAttach state
        try:
            p = s.parameters.itemByName('job_positionAttach')
            if p:
                n = p.value.value.size()
                _log(logger, f"POS DIAG: {s.name} job_positionAttach entities = {n}", "INFO")
                if n > 0:
                    ent = p.value.value[0]
                    if hasattr(ent, 'geometry'):
                        g = ent.geometry
                        _log(logger, f"POS DIAG: {s.name} attach entity type={type(ent).__name__} at ({g.x:.3f}, {g.y:.3f}, {g.z:.3f}) cm", "INFO")
        except Exception as e:
            _log(logger, f"POS DIAG: {s.name} job_positionAttach raised: {e}", "WARNING")
        # Models in setup
        try:
            for mi in range(s.models.count):
                m = s.models.item(mi)
                bb = m.boundingBox
                _log(logger, f"POS DIAG: {s.name} model[{mi}] world bbox = ({bb.minPoint.x:.3f},{bb.minPoint.y:.3f},{bb.minPoint.z:.3f}) → ({bb.maxPoint.x:.3f},{bb.maxPoint.y:.3f},{bb.maxPoint.z:.3f}) cm", "INFO")
        except Exception as e:
            _log(logger, f"POS DIAG: {s.name} models read raised: {e}", "WARNING")

        # Derived: where Fusion is REALLY placing the stock 'bottom 1'
        # corner in design world. This IS the fixture point location for
        # this setup. We compute it from the WCS translation + WCS axes +
        # stock dims (since 'top 1' is at WCS origin and stock extends
        # from top to bottom along setup-Z = WCS-Z direction).
        try:
            wcs = s.workCoordinateSystem
            o = wcs.translation
            # Get WCS Z direction (col 2)
            zx, zy, zz = wcs.getCell(0,2), wcs.getCell(1,2), wcs.getCell(2,2)
            sxLow = s.parameters.itemByName('stockXLow').value.value
            sxHigh = s.parameters.itemByName('stockXHigh').value.value
            syLow = s.parameters.itemByName('stockYLow').value.value
            syHigh = s.parameters.itemByName('stockYHigh').value.value
            szLow = s.parameters.itemByName('stockZLow').value.value
            szHigh = s.parameters.itemByName('stockZHigh').value.value
            # Units (H23 item 91): the stock params AND the WCS translation both read in MM (measured, item 82: x
            # -95.25 for a -3.75 in WCS), so the span is subtracted in mm and every line below says mm. (This used to
            # divide the span by 10 and print 'cm': mixed units, mislabelled.)
            stock_zspan_mm = szHigh - szLow  # 76.2 for stock
            # 'top 1' = WCS translation. 'bottom 1' = WCS - stock_zspan in WCS Z direction
            bx = o.x - zx * stock_zspan_mm
            by = o.y - zy * stock_zspan_mm
            bz = o.z - zz * stock_zspan_mm
            _log(logger, f"POS DIAG: {s.name} derived stock 'bottom 1' (fixture point) at design world = ({bx:.3f}, {by:.3f}, {bz:.3f}) mm", "INFO")
            _log(logger, f"POS DIAG: {s.name} offset from fence corner (0,0,0) = ({bx:.3f}, {by:.3f}, {bz:.3f}) mm", "INFO")
            # If we want bottom 1 to be at fence corner = (0,0,0), table_0
            # would need to shift by -(bx, by, bz) in DESIGN coords.
            # In .mch coords that becomes... unknown until we test.
            _log(logger, f"POS DIAG: {s.name} TO MOVE TO FENCE: shift design coords by ({-bx:.3f}, {-by:.3f}, {-bz:.3f}) mm", "INFO")
        except Exception as e:
            _log(logger, f"POS DIAG: {s.name} derived bottom 1 failed: {type(e).__name__}: {e}", "WARNING")

    _log(logger, "POS DIAG: ============= END =============", "INFO")


def force_all_tool_numbers_to_one(cam, logger=None):
    """Set every operation's ``tool_number`` parameter to 1 across all setups.

    Per the user's workflow: single-tool change, every op uses T1. The
    templates have their own baked-in tool numbers (e.g. Morphed Spiral
    comes in at T2), which this helper overrides on every build to keep
    the G-code single-toolchange.

    Call AFTER all templates have been applied (so the templates' tools
    exist on the operations), and BEFORE toolpath generation (so the
    generated G-code uses the corrected numbers).

    Best-effort: failures per-op log WARNING and continue.
    """
    if cam is None:
        return 0
    n_op_changed = 0
    n_tool_changed = 0
    n_total = 0
    for i in range(cam.setups.count):
        s = cam.setups.item(i)
        for j in range(s.operations.count):
            op = s.operations.item(j)
            n_total += 1
            # Operation's tool_number override (controls G-code T-line)
            try:
                tn = op.parameters.itemByName('tool_number')
                if tn is not None and tn.expression != '1':
                    tn.expression = '1'
                    n_op_changed += 1
                    _log(logger, f"TOOL RENUMBER OP ({s.name} / {op.name}): op.tool_number -> T1", "DEBUG")
            except Exception as e:
                _log(logger, f"TOOL RENUMBER OP ({s.name} / {op.name}): failed {type(e).__name__}: {e}", "WARNING")
            # Tool definition's own number (controls what shows in CAM tree
            # under Tools — the visible 'T2' label that confused us).
            try:
                if op.tool is not None:
                    ttn = op.tool.parameters.itemByName('tool_number')
                    if ttn is not None and ttn.expression != '1':
                        ttn.expression = '1'
                        n_tool_changed += 1
                        _log(logger, f"TOOL RENUMBER TOOL ({s.name} / {op.name}): tool.tool_number -> T1", "DEBUG")
            except Exception as e:
                _log(logger, f"TOOL RENUMBER TOOL ({s.name} / {op.name}): failed {type(e).__name__}: {e}", "WARNING")
    _log(logger, f"TOOL RENUMBER: ops_changed={n_op_changed} tool_defs_changed={n_tool_changed} of {n_total} operations", "INFO")
    return n_op_changed


# ---------------------------------------------------------------------------
# Part Position propagation
# ---------------------------------------------------------------------------
#
# job_positionAttach (Table Attach Point in the Setup dialog) requires
# entities from the CAM-side proxy chain ``Machines:1+...`` — these
# proxies aren't reachable from any documented entry point in the public
# API. The ONLY way to obtain one is either:
#   1. User clicks via ui.selectEntity once in the CAM environment, OR
#   2. Walk .assemblyContext on an entity already bound on some setup.
#
# Therefore: the addin auto-PROPAGATES existing bindings. If at least one
# setup has its Part Position configured (via user manual edit or the
# SELECT ATTACH POINT palette button), the propagation pass takes that
# entity and writes it to every other setup, plus sets the part-side
# reference fields (stockPoint + 'bottom 1' corner). After the user's
# one-time click per project, every future BUILD on the saved document
# auto-propagates with no manual step.
#
# See CAM_BUILDER_CONTEXT.md "Part Position propagation" for the full
# history and the API limitation that forced this design.


# Part-side reference defaults. The stock's bottom-back corner ('bottom 1')
# is the corner that lands ON the fence, so workpiece registration in
# simulation matches the physical setup on the table. Per-spec override
# via spec['part_position_corner'] is supported by build_setup.
DEFAULT_PART_POSITION_CORNER = 'bottom 1'


# ---------------------------------------------------------------------------
# Position attach offsets — cancel the machine's static_0 placement
# ---------------------------------------------------------------------------
#
# When Fusion renders the project workpiece inside the Ultimate Bee
# machine simulation, it places the workpiece relative to the machine's
# ``static_0`` occurrence in the sim doc. In this project, that
# occurrence is *deliberately translated* so the fence inside-corner
# lands on the sim doc's design origin (0, 0, 0) — see
# CAM_BUILDER_CONTEXT.md "Fence-anchored WCS".
#
# That deliberate translation shifts the workpiece away from the fence
# corner by exactly the same amount, so we cancel it via the three
# ``job_position{X,Y,Z}Offset`` parameters. The cancellation is the
# same for every setup (it's a property of the machine doc, not of any
# setup's WCS), with one Y/Z axis swap because Fusion design coords use
# Y as vertical but CNC convention uses Z as vertical:
#
#   offset.x = static_0.translation.x      # machine X
#   offset.y = static_0.translation.z      # design Z → machine Y
#   offset.z = static_0.translation.y      # design Y → machine Z (vertical)
#
# The offsets STACK additively with the ``job_positionAttach`` entity.
# When attach is bound to the fence vertex (the Sync Table Attach
# workflow), both attach and offset target the same fence corner, so
# the workpiece lands there. When attach is NOT bound (fresh build),
# the offsets alone bring it home — no manual click required for the
# part to render at the right spot in the simulation.
#
# wcs_origin_point binds g-code zero independently to the fence corner,
# unaffected by either mechanism.


def _read_machine_static_offset_cm(logger):
    """Read the Ultimate Bee machine's ``static_0`` occurrence
    translation from the loaded sim doc.

    Returns ``(x, y, z)`` in centimetres — already in design-world
    coords. Returns ``None`` if the sim doc isn't loaded or
    ``static_0`` can't be found, so the caller can fall back to a
    no-op write.

    The translation reflects the user's deliberate placement of the
    machine model so the fence inside-corner sits at design origin;
    cancelling it via job_position{X,Y,Z}Offset is what lands the
    workpiece on the fence corner in machine simulation.
    """
    try:
        import adsk.core, adsk.fusion
        app = adsk.core.Application.get()
        sim_doc = None
        for i in range(app.documents.count):
            d = app.documents.item(i)
            if d.name and 'Ultimate Bee' in d.name:
                sim_doc = d
                break
        if sim_doc is None:
            _log(logger,
                 "PART POS: Ultimate Bee sim doc not loaded — cannot derive "
                 "static_0 offset; will write 0/0/0 to position params",
                 "INFO")
            return None
        sim_design = None
        for i in range(sim_doc.products.count):
            p = sim_doc.products.item(i)
            if isinstance(p, adsk.fusion.Design):
                sim_design = p
                break
        if sim_design is None:
            _log(logger,
                 "PART POS: sim doc has no Design product — cannot find static_0",
                 "WARNING")
            return None
        root = sim_design.rootComponent
        for i in range(root.occurrences.count):
            o = root.occurrences.item(i)
            if o.component and o.component.name == 'static_0':
                t = o.transform2.translation
                return (t.x, t.y, t.z)
        _log(logger,
             "PART POS: 'static_0' occurrence not found in sim doc",
             "WARNING")
        return None
    except Exception as e:
        _log(logger,
             f"PART POS: static_0 lookup raised: {type(e).__name__}: {e}",
             "WARNING")
        return None


def _apply_part_position_offsets(setup, static_offset_cm, logger):
    """Write the three job_position{X,Y,Z}Offset params on one Setup
    so the workpiece lands on the fence inside-corner in the machine
    simulation, regardless of whether ``job_positionAttach`` is bound.

    ``static_offset_cm`` is the ``static_0`` occurrence translation
    in cm (from :func:`_read_machine_static_offset_cm`). The axis
    swap (design Y↔Z → machine Z↔Y) is applied here. Pass ``None``
    to fall back to writing ``0 mm`` on every axis (sim doc not loaded).

    Returns the count of params successfully written (0-3).
    """
    name = getattr(setup, 'name', '<?>')

    if static_offset_cm is None:
        # Fallback: no sim doc loaded yet, write zeros so any prior
        # values get cleared. The Sync Table Attach workflow will still
        # position the part correctly via the attach entity.
        n_ok = 0
        for pname in ('job_positionXOffset',
                      'job_positionYOffset',
                      'job_positionZOffset'):
            if _set_expr_param(setup.parameters, pname, '0 mm', name, logger):
                n_ok += 1
        _log(logger,
             f"PART POS ({name}): position offsets zeroed ({n_ok}/3 written) "
             f"— static_0 unavailable, attach entity must drive positioning",
             "INFO")
        return n_ok

    # Apply axis swap: machine X = design X, machine Y = design Z,
    # machine Z = design Y. Values stay in cm here, convert to mm
    # for the expression string.
    sx, sy, sz = static_offset_cm
    ox_mm = sx * 10.0
    oy_mm = sz * 10.0      # design Z → machine Y
    oz_mm = sy * 10.0      # design Y → machine Z (vertical)

    n_ok = 0
    for pname, expr in (
        ('job_positionXOffset', f'{ox_mm:.4f} mm'),
        ('job_positionYOffset', f'{oy_mm:.4f} mm'),
        ('job_positionZOffset', f'{oz_mm:.4f} mm'),
    ):
        if _set_expr_param(setup.parameters, pname, expr, name, logger):
            n_ok += 1
    _log(logger,
         f"PART POS ({name}): position offsets "
         f"X={ox_mm:.3f}mm Y={oy_mm:.3f}mm Z={oz_mm:.3f}mm "
         f"(from static_0 cancellation, {n_ok}/3 written)",
         "INFO")
    return n_ok


def _find_existing_part_attach_entity(setups, logger):
    """Scan ``setups`` for any existing ``job_positionAttach`` binding.

    Returns the first usable entity found, or ``None`` if no setup has
    one yet. The returned entity carries the CAM-side proxy chain
    (``Machines:1+...``) needed for writes to succeed on other setups
    — that proxy is what makes propagation work where direct
    machine-doc references fail.
    """
    for setup in setups:
        try:
            p = setup.parameters.itemByName('job_positionAttach')
            if p is None:
                continue
            vec = p.value.value
            n = vec.size() if hasattr(vec, 'size') else 0
            if n > 0:
                ent = vec[0]
                _log(logger,
                     f"PART POS: found existing binding on setup '{setup.name}' "
                     f"({type(ent).__name__})",
                     "DEBUG")
                return ent
        except Exception as e:
            _log(logger,
                 f"PART POS: scan '{getattr(setup,'name','?')}' raised: {e}",
                 "DEBUG")
    return None


def _bind_part_position(setup, attach_entity, corner, logger):
    """Configure one Setup's Part Position panel.

    Writes:
      - ``job_positionReference_origin_mode`` → ``'stockPoint'``
      - ``job_positionReference_origin_boxPoint`` → ``corner``
      - ``job_positionAttach.value.value`` → ``[attach_entity]``

    Skips the write if the entity has changed length=0 on read-back
    (silent reject — usually means the entity isn't a CAM-side proxy).
    Returns True on success.
    """
    name = getattr(setup, 'name', '<?>')

    # Part Attach Point side: stock bounding box, specific corner
    try:
        pi.set_choice(setup.parameters, 'job_positionReference_origin_mode',
                      ['stockPoint'], logger)
    except Exception as e:
        _log(logger,
             f"PART POS ({name}): origin_mode set failed: {e}",
             "WARNING")
    try:
        pi.set_choice(setup.parameters, 'job_positionReference_origin_boxPoint',
                      [corner, corner.replace(' ', ''), corner.replace(' ', '_')], logger)
    except Exception as e:
        _log(logger,
             f"PART POS ({name}): boxPoint set failed: {e}",
             "WARNING")

    # Table Attach Point binding
    try:
        p = setup.parameters.itemByName('job_positionAttach')
        before = p.value.value.size() if hasattr(p.value.value, 'size') else 0
        p.value.value = [attach_entity]
        after = p.value.value.size()
        if after == 0:
            _log(logger,
                 f"PART POS ({name}): job_positionAttach silently rejected "
                 f"(was {before}, after write 0) — entity may not be a CAM proxy",
                 "WARNING")
            return False
        if before > 0 and after > 0:
            _log(logger,
                 f"PART POS ({name}): job_positionAttach already bound, kept",
                 "DEBUG")
        else:
            _log(logger,
                 f"PART POS ({name}): job_positionAttach bound (count {before}→{after})",
                 "DEBUG")
        return True
    except Exception as e:
        _log(logger,
             f"PART POS ({name}): job_positionAttach write raised: {e}",
             "WARNING")
        return False


def _propagate_part_position_pass(setups, logger, cam=None):
    """Pass-2 helper: auto-propagate Part Position to every Setup.

    1. Scan ``setups`` for any setup with an existing
       ``job_positionAttach`` binding (manual UI config, or a prior
       SELECT ATTACH POINT button click).
    2. If found: write that entity + the part-side reference fields
       to every setup that doesn't already have a binding.
    3. If none found: log INFO so the palette can surface a prompt.

    When ``cam`` is supplied, the function also runs
    :func:`log_position_diagnostics` so the BUILD log captures every
    relevant coordinate (attach-entity world position, stock bbox, WCS
    translation, fence vertex). The diagnostic runs unconditionally,
    even when no manual attach seed exists yet.

    Returns a tuple ``(n_bound, source_setup_name)`` where ``n_bound``
    is the count of setups newly bound this pass, and source is the
    setup whose binding seeded the propagation (or empty if none).
    """
    if not setups:
        return 0, ''

    # Apply position offsets unconditionally. These are independent of
    # the attach-entity propagation below: they cancel the machine's
    # static_0 placement in the sim doc so the workpiece lands on the
    # fence inside-corner with or without an attach seed. Same value
    # for every setup — it's a property of the machine doc, not of the
    # setup's WCS. Read once, write to all.
    static_offset_cm = _read_machine_static_offset_cm(logger)
    if static_offset_cm is not None:
        _log(logger,
             f"PART POS: static_0 translation = "
             f"({static_offset_cm[0]:.3f}, {static_offset_cm[1]:.3f}, "
             f"{static_offset_cm[2]:.3f}) cm — applying to all setups",
             "INFO")
    for setup in setups:
        _apply_part_position_offsets(setup, static_offset_cm, logger)

    # Position diagnostics — runs whether or not an attach seed exists,
    # so a fresh project (no manual attach yet) still gets the POS DIAG
    # block in the BUILD log. Placed BEFORE the seed early-return so it
    # always fires when cam is supplied.
    if cam is not None:
        try:
            log_position_diagnostics(cam, logger=logger)
        except Exception as e:
            _log(logger,
                 f"PART POS: log_position_diagnostics raised: {type(e).__name__}: {e}",
                 "WARNING")

    seed = _find_existing_part_attach_entity(setups, logger)
    if seed is None:
        _log(logger,
             f"PART POS: no setup has a Part Position binding yet — "
             f"click SELECT ATTACH POINT in the palette once to seed",
             "INFO")
        return 0, ''
    src = ''
    for setup in setups:
        try:
            p = setup.parameters.itemByName('job_positionAttach')
            existing = p.value.value.size() if (p and hasattr(p.value.value, 'size')) else 0
            if existing > 0:
                if not src:
                    src = setup.name
                continue  # already bound, skip
        except Exception:
            pass
    n_bound = 0
    for setup in setups:
        try:
            p = setup.parameters.itemByName('job_positionAttach')
            if p is None:
                continue
            existing = p.value.value.size() if hasattr(p.value.value, 'size') else 0
            if existing > 0:
                continue  # don't overwrite — user may have customized
        except Exception:
            continue
        # Resolve corner override per-setup if spec stores one (best-effort)
        corner = DEFAULT_PART_POSITION_CORNER
        if _bind_part_position(setup, seed, corner, logger):
            n_bound += 1
    _log(logger,
         f"PART POS: propagated to {n_bound} setup(s) "
         f"(seeded from '{src}')",
         "INFO")

    return n_bound, src


# ---------------------------------------------------------------------------
# Setup spec table -- declarative, easy to tweak without touching the
# imperative builder.
# ---------------------------------------------------------------------------

SETUP_SPECS = [
    {
        'name':         'Stock',
        'role':         'stock',
        'aliases':      [],        # other names a hand-built file calls this role (bind_roles): exact name first, then these
        'mm_rule':      'stock',
        'stock_intent': 'auto_bbox',
        # Orientation mirrors the B-spline Top setup so the stock blank
        # sits in the same WCS frame the user will look at when they
        # author top-side toolpaths. Same corner ('top 1'), same axesXY
        # orient mode, same flipY=True.
        'wcs_origin':   'box_point',
        'wcs_orient':   'select_x_y',
        'box_point':    'top 1',
        'flip_y':       True,
        # 1in of stock above the model body's top → setup dialog shows
        # Stock Height (Z) = body 2in + top offset 1in = 3in. Verified
        # against 2026-04-28 audit (job_stockOffsetTop = '1in').
        'stock_offset_top':    '1 in',
        # Sides + bottom MUST be explicitly zeroed: Fusion's default for
        # job_stockOffsetSides is 1mm (= 0.0394 in), which silently bloats
        # Stock Width(X)/Depth(Y) by 2mm (1mm per side). Without these
        # writes the dialog reports 10.0787 / 8.0787 instead of 10.0 / 8.0.
        'stock_offset_sides':  '0 in',
        'stock_offset_bottom': '0 in',
    },
    # H23 item 82: the two B-spline panel setups machine ONE part, so they share CAM_POSITION
    # (cam_position.py): one fixed stock box ('stock_box') and stock-relative heights on their 3D operations
    # ('op_heights'). Their WCS origin is Fusion's own STOCK BOX POINT 'top 1' ('wcs_origin' / 'box_point'): on the one shared
    # box it lands exactly where the old helper sketch points did (measured 0.0000 mm, Back and flipped), follows the box
    # when the model changes, and needs no sketch (Fred 2026-10-20).
    {
        'name':         'B-spline Back',
        'role':         'back',
        'aliases':      [],        # other names a hand-built file calls this role (bind_roles): exact name first, then these
        'mm_rule':      'bspline_set',
        # Fixed-box stock = CAM_POSITION['stock'] (the box the MM-Stock placeholder is built from),
        # dims WRITTEN (an unwritten FixedBoxStock defaults to 13 x 10 in X/Y -- measured).
        'stock_intent': 'fixed_box',
        'stock_box':    'stock',             # a CAM_POSITION box
        'op_heights':   True,
        'wcs_origin':   'box_point',          # corner of stock bbox
        'wcs_orient':   'select_x_y',         # axesXY -- pick X & Y axes from model
        'box_point':    'top 1',              # verified from audit JSON
        'flip_y':       False,
        # Cloud toolpath templates dropped into this setup at build time so
        # the user doesn't have to wire up "Pocket back" and "Morphed Spiral"
        # by hand every project. Each entry is the leaf filename of a
        # CAMTemplate in the user's cloud library (cloud:// URL space).
        # See `_apply_cloud_templates` below.
        'cloud_templates': [
            'Pocket back.f3dhsm-template',
            'Morphed Spiral.f3dhsm-template',
        ],
        # The node-hole operations (hole_chain.HOLE_CHAINS): two 3D pockets on every hole circle, a larger tool first,
        # then a smaller one with rest machining from the previous operations. Stamped after the templates.
        'hole_chain': 'node_holes',
    },
    {
        'name':         'B-spline Top',
        'role':         'top',
        'aliases':      ['B-spline to pp )'],        # other names a hand-built file calls this role (bind_roles): exact name first, then these
        'mm_rule':      'bspline_set',       # same MM as Back: PreviousSetupStock carries no warning
        # 'from_prev_setup' tells Fusion to inherit the stock state from
        # the previous setup's IPV (in-process view) — i.e. the material
        # left behind after B-spline Back has cut its pocket. Combined
        # with continue_machining=True below, this gives the user
        # automatic rest machining: Top only cuts what Back didn't reach.
        # Resolves to adsk.cam.SetupStockModes.PreviousSetupStock at build.
        'stock_intent': 'from_prev_setup',
        'wcs_origin':   'box_point',          # corner of stock bbox (flipY handles second side)
        'wcs_orient':   'select_x_y',         # axesXY -- same axes as Back, flipped Y
        'box_point':    'top 1',              # verified from audit JSON -- same corner
        'flip_y':       True,
        # Rest machining: Fusion subtracts the prior setup's removed
        # material so Top's toolpaths skip already-machined regions.
        'continue_machining': True,
        'op_heights':   True,
        # B-spline Top default templates. "Front" in the cloud library's
        # naming maps to the panel's top-side (the face that becomes the
        # visible/top after the flipY between Back and Top setups), so
        # 'Pocket front FRED' is the top-side analogue of 'Pocket back'.
        # 'Pocket front deloge FRED' runs LAST as a finishing/cleanup
        # pass that dislodges remaining stock the earlier ops left
        # behind — must come after both the main pocket and the morphed
        # spiral so the IPV it sees is the fully-roughed-out state.
        'cloud_templates': [
            'Pocket front FRED.f3dhsm-template',
            'Morphed Spiral.f3dhsm-template',
            'Pocket front deloge FRED.f3dhsm-template',
        ],
    },
    {
        'name':         'Frame',
        'role':         'frame',
        'aliases':      [],        # other names a hand-built file calls this role (bind_roles): exact name first, then these
        'mm_rule':      'frame',
        'stock_intent': 'fixed_box',
        'stock_box':    'frame_stock',       # H23 item 82b: dims written (was Fusion's 13 x 10 default)
        'wcs_origin':   'box_point',
        'wcs_orient':   'select_x_y',         # axesXY -- same axes swap as Stock/Back/Top
        'box_point':    'top 1',
        'flip_y':       True,                 # Z up to match Stock and B-spline Top
        # Frame template ('cadre' = French for frame): ONE cloud template holding
        # Fred's three tuned passes - rough pocket, morphed spiral finish, final
        # rough (rest machining from previous ops). Stored 2026-10-24 from the
        # hand-tuned Frame setup of '6x9 12oct'; retuning = re-store the
        # template in Fusion, no code change. Replaces the two untuned presets
        # 'cadre Pocket 4' / 'cadre Morphed Spiral 3'.
        'cloud_templates': [
            'cadre Frame 3-pass.f3dhsm-template',
        ],
    },
]


def build_all_setups(cam, mms, logger=None, skip_templates=False, skip_machine=False, adopted=None):
    """Build all four Setups. Returns ``[Setup, Setup, Setup, Setup]``.

    Resolves the Ultimate Bee Fence component once before the loop so
    every Setup binds its WCS origin to the same physical reference
    point (the fence inside corner) and gets the fence body as a
    fixture for CAM simulation collision-checking.

    Parameters
    ----------
    cam : adsk.cam.CAM
    mms : dict[str, ManufacturingModel]
        Output of :func:`cam_engine.mm_builder.build_all_mms`. If a
        required rule is missing we skip that Setup with a WARNING --
        the rest of the pipeline can still run.
    skip_templates : bool
        When True, build setups WITHOUT applying their declared cloud
        templates. Use this for the BUILD phase of the split flow.
    skip_machine : bool
        When True, build setups WITHOUT assigning the default machine.
        Use this when the user wants to attach a machine separately
        via the ADD MACHINE button (or skip it entirely).
    """
    # Pass 1: build every Setup with its spec-derived WCS. Each
    # build_setup calls _assign_default_machine, which is what triggers
    # Fusion to load the Ultimate Bee machine sim doc. On a cold start
    # the sim doc isn't loaded yet when build_all_setups is entered,
    # which is why we don't attempt fence resolution here.
    setups = []
    adopted = adopted or {}
    for spec in setup_specs(_design_of(cam)):
        if spec['name'] in adopted:                    # a hand-built setup already holds this role: never a second one
            setups.append(adopted[spec['name']])
            continue
        setup = build_setup(cam, mms, spec, logger,
                            skip_templates=skip_templates,
                            skip_machine=skip_machine)
        if setup:
            setups.append(setup)

    # Pass 2: now that every Setup has a machine attached, propagate
    # the Part Position binding (Table Attach Point + reference fields)
    # from any setup the user has manually configured. On first BUILD
    # in a fresh project this is a no-op (no binding exists yet); user
    # configures one setup via Fusion's Edit Setup dialog, then a
    # subsequent BUILD picks it up and propagates to every other setup.
    # See CAM_BUILDER_CONTEXT.md "Part Position propagation".
    # Pass cam so position diagnostics also run as part of BUILD
    # (raw material for verifying the per-setup fence offsets).
    _propagate_part_position_pass(setups, logger, cam=cam)

    return setups


def build_setup(cam, mms, spec, logger=None, skip_templates=False, skip_machine=False):
    """Build one Setup from a spec. Returns the Setup or ``None``.

    When ``skip_templates`` is True, the setup is created but its
    declared cloud templates are NOT applied.
    When ``skip_machine`` is True, the default machine is NOT attached
    (user can attach via the ADD MACHINE button later, or skip).

    WCS is configured from the spec only (stock-derived).
    ``job_positionAttach`` (Part Position → Table Attach Point) is NOT
    written here. It's auto-propagated in pass 2 by
    :func:`_propagate_part_position_pass` if the user has configured
    one setup manually. See module docstring on Part Position
    propagation.
    """
    mm = mms.get(spec['mm_rule'])
    if mm is None:
        _log(logger,
             f"SETUP BUILD ({spec['name']}): MM rule {spec['mm_rule']!r} not built; skipping",
             "WARNING")
        return None

    try:
        setup_input = cam.setups.createInput(adsk.cam.OperationTypes.MillingOperation)
    except Exception as e:
        _log(logger, f"SETUP BUILD ({spec['name']}): createInput raised: {e}", "ERROR")
        return None

    if setup_input is None:
        _log(logger, f"SETUP BUILD ({spec['name']}): createInput returned None", "ERROR")
        return None

    # Bind to the MM via the bodies inside its occurrence. If the MM
    # was built from a stripped-empty component (Stock rule), the body
    # list is empty -- the API still accepts that and the Setup just
    # carries no model bodies, only stock.
    try:
        bodies = _spec_bodies(mm, spec, logger)
        if bodies:
            setup_input.models = bodies
        _log(logger, f"SETUP BUILD ({spec['name']}): bound {len(bodies)} bodies", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP BUILD ({spec['name']}): models bind failed: {e}", "WARNING")

    # The fence-anchored WCS binding doesn't happen here — it's done
    # in a second pass after every Setup has had a machine attached,
    # because that's the event that triggers Fusion to load the
    # machine sim doc (where the fence body lives).

    # Add the setup FIRST. Choice parameters on a SetupInput don't expose
    # their `choices` enum until the Setup is materialised in the CAM tree
    # -- so any `set_choice` against `setup_input.parameters` reads
    # choices=[] and falls back to the placeholder '<UNSPECIFIED>' value,
    # which fails on write with "Invalid enumeration value". We therefore
    # do all parameter writes against the LIVE `setup.parameters` below.
    try:
        setup = cam.setups.add(setup_input)
    except Exception as e:
        _log(logger, f"SETUP BUILD ({spec['name']}): setups.add raised: {e}", "ERROR")
        return None

    if setup is None:
        _log(logger, f"SETUP BUILD ({spec['name']}): setups.add returned None", "ERROR")
        return None

    try:
        setup.name = spec['name']
    except Exception as e:
        _log(logger, f"SETUP BUILD ({spec['name']}): name set failed: {e}", "WARNING")

    # Assign default machine — SKIPPED when skip_machine=True. The user
    # then attaches it via the ADD MACHINE button in the palette.
    if not skip_machine:
        _assign_default_machine(setup, spec['name'], logger)
    else:
        _log(logger, f"SETUP BUILD ({spec['name']}): skip_machine=True, machine deferred", "DEBUG")

    _configure_setup(setup, mm, spec, logger, stock_in=_saved_stock_dims(cam))

    try:
        mm_name = mm.name
    except Exception:
        mm_name = '<unknown>'
    _log(logger, f"SETUP BUILD ({spec['name']}): created -> MM '{mm_name}'")

    # Apply cloud toolpath templates — SKIPPED when skip_templates=True
    # (BUILD phase of the split flow; APPLY TOOLPATHS handles templates
    # later via apply_templates_to_existing_setups()).
    if not skip_templates:
        design = None
        try:
            from . import template_assignments as _tpl_overrides
            design = adsk.fusion.Design.cast(cam.parentDocument.products.itemByProductType('DesignProductType'))
            cloud_templates = _tpl_overrides.resolve_templates(
                design, spec.get('tpl_key', spec['name']), spec.get('cloud_templates') or [])
        except Exception as e:
            _log(logger,
                 f"SETUP BUILD ({spec['name']}): override lookup failed ({e}); using spec defaults",
                 "WARNING")
            cloud_templates = spec.get('cloud_templates') or []
        if cloud_templates:
            stamped = []
            _apply_cloud_templates(setup, cloud_templates, spec['name'], logger, design=design, stamped=stamped)
            if spec.get('op_heights'):
                _apply_op_heights(setup, spec['name'], logger, only=_keys_of(stamped))
        _apply_hole_chain(cam, setup, spec, design, mm, logger)
    else:
        _log(logger, f"SETUP BUILD ({spec['name']}): skip_templates=True, templates deferred", "DEBUG")

    return setup


# ---------------------------------------------------------------------------
# Internals
# ---------------------------------------------------------------------------


def _configure_setup(setup, mm, spec, logger, stock_in=None):
    """Every spec-driven write on a LIVE setup: stock mode, WCS (modes, axes, flipY, the stock box point), the stock box
    (declared, or ``stock_in`` -- the Stock card's box), rest machining, stock offsets, then the readback log.
    Run ONLY on a setup BUILD has just CREATED (Fred 2026-10-20: a rebuild leaves a hand-set stock, box point and origin
    alone): build_setup calls it, update_setups_in_place does not. Templates / operations are not touched."""
    # Stock mode via the TYPED enum (Autodesk sample
    # `CreateSetupsFromHoleRecognition` uses this idiom:
    # `setup.stockMode = adsk.cam.SetupStockModes.RelativeBoxStock`).
    # The job_stockMode parameter-dictionary path is empirically gated --
    # certain enum strings ('relativebox' etc.) are rejected even on the
    # live setup. The typed enum sidesteps the whole string-resolution
    # problem. We fall back to the parameter dict path only if the typed
    # enum write raises (older builds, unexpected modes).
    try:
        _set_stock_mode(setup, spec['stock_intent'], spec['name'], logger)
    except Exception as e:
        _log(logger, f"SETUP BUILD ({spec['name']}): stockMode set raised: {e}", "WARNING")

    # WCS write order matters. Fusion evaluates wcs_origin_boxPoint
    # against the CURRENT orientation frame (axes + flips). If we set
    # the corner BEFORE the axes/flipY are established, "top 1" picks
    # a corner in the half-resolved frame; afterwards Fusion may
    # re-resolve and the geom.origin lands somewhere unexpected (this
    # is exactly the divergence between Back and Top we saw in audit_4).
    #
    # Final order: origin_mode → orientation_mode → axes → flipY → boxPoint
    # so the corner is picked LAST, in the fully-resolved post-flip frame.

    # 1. origin/orientation MODES (which kind of WCS, not which corner yet).
    try:
        pi.set_choice(setup.parameters, 'wcs_origin_mode',
                      pi.WCS_ORIGIN_MODE_CANDIDATES[spec['wcs_origin']], logger)
        pi.set_choice(setup.parameters, 'wcs_orientation_mode',
                      pi.WCS_ORIENTATION_CANDIDATES[spec['wcs_orient']], logger)
    except Exception as e:
        _log(logger, f"SETUP BUILD ({spec['name']}): WCS parameter set raised: {e}", "WARNING")

    # 2. Axes for axesXY orientation -- bind X/Y to the root component's
    # construction axes so the WCS aligns with the model origin without
    # the user having to pick faces interactively. The flipY toggle (below)
    # handles the second-side flip for B-spline Top.
    #
    # NOTE: Fusion's WCS axis pickers expect the *direction reference* for
    # each WCS axis, and empirically the X/Y pickers get bound to the
    # opposite origin axis vs. naive expectation. We pass yAxis to axisX
    # and xAxis to axisY -- verified by inspecting the runtime result;
    # the previous straight mapping produced an X-points-along-origin-Y
    # setup, swapped from intent.
    if spec['wcs_orient'] == 'select_x_y':
        x_axis, y_axis = _get_origin_axes(logger)
        if y_axis is not None:
            _set_entity_param(setup.parameters, 'wcs_orientation_axisX',
                              y_axis, spec['name'], logger)
        if x_axis is not None:
            _set_entity_param(setup.parameters, 'wcs_orientation_axisY',
                              x_axis, spec['name'], logger)

    # 3. Flip Y -- second-side machining of the b-spline panel uses the same
    # axesXY orientation as the first side, but with the Y axis flipped so
    # the cutter approaches from the opposite face. The audit shows this is
    # the ONLY parameter that differs between Setup 2 (Back) and Setup 3
    # (Top) -- everything else is identical.
    if spec.get('flip_y'):
        _set_bool_param(setup.parameters, 'wcs_orientation_flipY', True,
                        spec['name'], logger)

    # 4. Box-point corner LAST. Only meaningful when wcs_origin_mode ==
    # 'stockPoint' (i.e. spec['wcs_origin'] == 'box_point'). With the
    # axes + flipY already in place, "top 1" is interpreted in the final
    # post-flip frame instead of the unflipped frame, so the physical
    # corner that the WCS lands on matches what the spec asked for.
    # set_choice will try a couple of casings since older Fusion builds
    # use 'top1' (no space).
    #
    # Written even when the fence path will override origin_mode below
    # — keeps the boxPoint value sensible for any debugging that flips
    # mode back to stockPoint, and avoids a half-set state if the fence
    # bind itself fails.
    if spec.get('box_point'):
        pt = spec['box_point']
        pi.set_choice(setup.parameters, 'wcs_origin_boxPoint',
                      [pt, pt.replace(' ', ''), pt.replace(' ', '_')], logger)

    # 5. The shared fixed stock box, written AFTER the WCS (its dims live in the WCS frame): the declared box, or the box
    # Fred typed in the Stock card (stock_dims, model-axes inches).
    if spec.get('stock_box'):
        _apply_stock_box(setup, spec['name'], logger, spec['stock_box'], dims_in=stock_in,
                         z_in=spec.get('thickness_in'))

    # NOTE: the fence is bound separately via ``job_positionAttach`` in
    # :func:`_propagate_part_position_pass` after the build pass.

    # Continue rest machining — when True, the setup only cuts material
    # left over by the previous setup instead of re-cutting solved volume.
    # B-spline Top opts in (it's the second side of the panel; the Back
    # roughing pass already removed most of the stock).
    if spec.get('continue_machining') is not None:
        _set_bool_param(setup.parameters, 'job_continueMachining',
                        bool(spec['continue_machining']),
                        spec['name'], logger)

    # Stock offsets — real-valued parameters carrying expression strings
    # (e.g. '1 in'). Optional per-spec; only written if the spec opts in.
    # The Stock setup uses stock_offset_top='1 in' so the dialog reports
    # Stock Height (Z) = body 2in + 1in top offset = 3in (matches audit).
    if spec.get('stock_offset_top') is not None:
        _set_expr_param(setup.parameters, 'job_stockOffsetTop',
                        spec['stock_offset_top'], spec['name'], logger)
    if spec.get('stock_offset_sides') is not None:
        _set_expr_param(setup.parameters, 'job_stockOffsetSides',
                        spec['stock_offset_sides'], spec['name'], logger)
    if spec.get('stock_offset_bottom') is not None:
        _set_expr_param(setup.parameters, 'job_stockOffsetBottom',
                        spec['stock_offset_bottom'], spec['name'], logger)

    # Part Position binding is now handled inline by the fence-fixture
    # flow (above): the fence is attached as a CAM fixture on the
    # SetupInput, and the WCS origin binds to the fence's inside-corner
    # ConstructionPoint. No deferred Table-Attach-Point machinery is
    # needed — see CAM_BUILDER_CONTEXT.md "Fence-anchored WCS" and the
    # historical context in MACHINE_POSITION_CONTEXT.md.

    # Read-back log: dump what Fusion actually has on the live setup AFTER
    # all writes. Catches the silent-reject case where set_choice falls
    # back to a default without raising. If the WCS dialog later shows a
    # different corner than the spec asked for, this log is the smoking
    # gun — it tells us exactly which parameter Fusion didn't honour.
    _log_wcs_readback(setup, spec, logger)



def _rename_created_operations(results, base_name, setup_name, logger):
    """Rename every Operation in ``results`` to ``base_name`` (or
    ``base_name (N)`` if Fusion balks at a duplicate). Folders and
    patterns are left alone — their rename behaviour is inconsistent
    across builds and the user usually wants those as containers anyway.

    Returns the count successfully renamed.

    Why per-op rather than per-template: a template can stamp out more
    than one operation in one shot. Each gets the same base name with
    an incrementing suffix so they stay grouped visually in the tree.
    """
    if not results:
        return 0
    # Lazy import to avoid a circular at module-load (adsk.cam touches
    # heavy types). adsk is already in scope at the module level via the
    # earlier `import adsk.cam`, but the isinstance check needs the type.
    OperationType = getattr(adsk.cam, 'Operation', None)
    renamed = 0
    used_suffix = 0
    for entry in results:
        if OperationType is None or not isinstance(entry, OperationType):
            continue
        # Fusion is picky: assigning a name that already exists in the
        # setup throws "Name conflict". Walk up suffixes until we land
        # one that doesn't collide.
        candidate = base_name if used_suffix == 0 else f'{base_name} ({used_suffix})'
        while True:
            try:
                entry.name = candidate
                renamed += 1
                used_suffix += 1
                break
            except Exception as e:
                # Most likely a name collision; bump suffix and retry. Cap at
                # 50 attempts so a Fusion-side bug can't loop forever.
                used_suffix += 1
                candidate = f'{base_name} ({used_suffix})'
                if used_suffix > 50:
                    _log(logger,
                         f"SETUP BUILD ({setup_name}): rename gave up after 50 attempts "
                         f"for {base_name!r}: {e}",
                         "WARNING")
                    break
    return renamed


def _apply_hole_chain(cam, setup, spec, design, mm, logger):
    """The spec's declared hole chain (spec['hole_chain'] -> hole_chain.HOLE_CHAINS), made once, re-bound when stale.
    ``mm`` is the setup's Manufacturing Model, looked up by its declared name when the caller has none. Never raises."""
    key = spec.get('hole_chain')
    if not key:
        return None
    try:
        if mm is None:
            from . import mm_builder
            want = mm_builder._mm_display_name(spec['mm_rule'])
            mm = next((cam.manufacturingModels.item(i) for i in range(cam.manufacturingModels.count)
                       if cam.manufacturingModels.item(i).name == want), None)
        if mm is None:
            _log(logger, f"HOLE CHAIN ({spec['name']}): its Manufacturing Model is not in the CAM tree -- skipped", "WARNING")
            return None
        if design is None:
            design = adsk.fusion.Design.cast(cam.parentDocument.products.itemByProductType('DesignProductType'))
        return hole_chain.build_hole_chain(setup, mm, design, key, logger)
    except Exception as e:
        _log(logger, f"HOLE CHAIN ({spec['name']}): raised {type(e).__name__}: {e}", "WARNING")
        return None


def _keys_of(ops):
    """The op_ledger keys of the operations a template stamp just made (folders / patterns carry no key and are skipped)."""
    return {op_ledger.op_key(o) or getattr(o, 'name', None) for o in ops if getattr(o, 'name', None) is not None}


def _apply_cloud_templates(setup, template_leaf_names, setup_name, logger, design=None, stamped=None):
    """Pull each named template from the user's cloud CAM library and stamp
    its operations into ``setup`` via Setup.createFromCAMTemplate.

    ``template_leaf_names`` is a list of leaf filenames as they appear in
    Fusion's CAM cloud library (the ``cloud://`` URL space — same names
    the user sees in the Templates dropdown of the CAM workspace). Each
    must end in ``.f3dhsm-template``; we don't add it automatically so
    typos surface as missing-template warnings rather than silent skips.
    Missing templates log WARNING and are skipped; the rest still apply.

    A template whose operations the setup still holds is NOT stamped again (op_ledger: by the recorded operation keys;
    by operation name for a setup with no record) -- a second APPLY used to double every operation.

    Returns the count of templates successfully applied."""
    if not template_leaf_names:
        return 0
    try:
        cam_mgr = adsk.cam.CAMManager.get()
        tpl_lib = cam_mgr.libraryManager.templateLibrary
        cloud_root = tpl_lib.urlByLocation(adsk.cam.LibraryLocations.CloudLibraryLocation)
    except Exception as e:
        _log(logger,
             f"SETUP BUILD ({setup_name}): cloud library unavailable ({e}); "
             f"skipping {len(template_leaf_names)} template(s)",
             "WARNING")
        return 0
    if not cloud_root:
        _log(logger,
             f"SETUP BUILD ({setup_name}): no cloud library configured; "
             f"skipping {len(template_leaf_names)} template(s)",
             "WARNING")
        return 0

    # Index the cloud library's child assets by leaf name once so we don't
    # walk the URL list per-template.
    try:
        cloud_assets = {url.leafName: url for url in tpl_lib.childAssetURLs(cloud_root)}
    except Exception as e:
        _log(logger, f"SETUP BUILD ({setup_name}): childAssetURLs failed: {e}", "WARNING")
        return 0

    applied = 0
    for leaf in template_leaf_names:
        url = cloud_assets.get(leaf)
        if not url:
            _log(logger,
                 f"SETUP BUILD ({setup_name}): cloud template {leaf!r} not found "
                 f"(available: {sorted(cloud_assets.keys())[:5]}...) — skipping",
                 "WARNING")
            continue
        base_name = leaf[:-len('.f3dhsm-template')] if leaf.endswith('.f3dhsm-template') else leaf
        has_record = op_ledger.load(design, setup_name) is not None
        if (op_ledger.holds_template(design, setup, setup_name, leaf) if has_record
                else op_ledger.named_like(setup, base_name)):
            _log(logger, f"SETUP BUILD ({setup_name}): {leaf!r} already stamped -- skipped", "INFO")
            continue
        try:
            tpl = tpl_lib.templateAtURL(url)
            results = setup.createFromCAMTemplate(tpl)
            if stamped is not None:
                stamped.extend(results)           # the operations this stamp just made (APPLY sets their heights, nothing else's)
            op_ledger.record(design, setup_name, leaf, results)
            # Fusion names each created Operation from whatever the template
            # author saved it with — usually lowercase boilerplate like
            # "pocket back" or auto-suffixed re-uses like "Morphed Spiral2 (2)".
            # Rename to the template's leaf filename (sans .f3dhsm-template)
            # so the user immediately sees which template created the op
            # and the names stay consistent across projects. If a folder
            # / pattern slips through it just keeps its Fusion-given name
            # (rename API isn't reliable on those types).
            base_name = leaf[:-len('.f3dhsm-template')] if leaf.endswith('.f3dhsm-template') else leaf
            renamed = _rename_created_operations(results, base_name, setup_name, logger)
            _log(logger,
                 f"SETUP BUILD ({setup_name}): applied {leaf!r} -> "
                 f"{len(results)} item(s); renamed {renamed} -> {base_name!r}")
            applied += 1
            _log(logger, f"APPLY TEMPLATES CKPT: post-apply, continuing loop ({setup_name})", "DEBUG")
        except Exception as e:
            _log(logger,
                 f"SETUP BUILD ({setup_name}): createFromCAMTemplate({leaf!r}) failed: {e}",
                 "WARNING")
    _log(logger, f"APPLY TEMPLATES CKPT: function returning applied={applied} ({setup_name})", "DEBUG")
    return applied




# Intent -> typed enum on `adsk.cam.SetupStockModes`. Prefer this over the
# `job_stockMode` parameter dictionary because the parameter strings are
# build-dependent and several modes ('relativebox' especially) are rejected
# at write time even though they appear in older docs. Verified by the
# `CreateSetupsFromHoleRecognition` Autodesk sample which uses this exact
# typed-enum form.
#
# Every value must be a member of adsk.cam.SetupStockModes (measured live
# 2026-10-05: FixedBoxStock, FixedCylinderStock, FixedTubeStock,
# PreviousSetupStock, RelativeBoxStock, RelativeCylinderStock,
# RelativeTubeStock, SolidStock). 'FromSolidStock' / 'FromPreviousSetup' do
# not exist: those intents used to fall through to the string fallback.
# Guarded by test_stock_mode_enum_names.py.
_STOCK_MODE_ENUM_NAMES = {
    'auto_bbox':       'RelativeBoxStock',
    'fixed_box':       'FixedBoxStock',
    'fixed_size':      'FixedBoxStock',    # alias used by profile extractor
    'from_solid':      'SolidStock',
    'from_prev_setup': 'PreviousSetupStock',
}

# Integer box-point (1-9) that the profile stores → Fusion expression string.
# Layout: row(top/center/bottom) × col(left/centre/right).
_INT_TO_BOX_POINT = {
    1: 'top 1', 2: 'top 2', 3: 'top 3',
    4: 'center 1', 5: 'center 2', 6: 'center 3',
    7: 'bottom 1', 8: 'bottom 2', 9: 'bottom 3',
}


def _set_fixed_stock_dims(setup, stock_dims, setup_name, logger):
    """Set FixedBox stock X/Y/Z dimensions.

    Explicit per-axis dims (mm) from the profile win; any axis left unset
    falls back to the model's bounding-box span for that axis (so a
    Fixed-size stock comes out model-sized by default, matching Fusion's
    interactive pre-fill). Dims live in the setup's current WCS frame, so
    call this AFTER the WCS orientation is written. Best-effort, non-fatal.

    ``stock_dims`` is an optional dict ``{'x': mm, 'y': mm, 'z': mm}`` (any
    subset). Fusion params are cm, so mm values are divided by 10.
    """
    try:
        p = setup.parameters

        def _g(n):
            try:
                return p.itemByName(n).value.value
            except Exception:
                return None

        model = {
            'x': (_g('surfaceXHigh'), _g('surfaceXLow')),
            'y': (_g('surfaceYHigh'), _g('surfaceYLow')),
            'z': (_g('surfaceZHigh'), _g('surfaceZLow')),
        }
        sd = stock_dims or {}
        targets = {
            'job_stockFixedX': ('x', sd.get('x')),
            'job_stockFixedY': ('y', sd.get('y')),
            'job_stockFixedZ': ('z', sd.get('z')),
        }
        for name, (axis, explicit_mm) in targets.items():
            if explicit_mm is not None:
                try:
                    val_cm = float(explicit_mm) / 10.0    # mm → cm
                except (TypeError, ValueError):
                    continue
            else:
                hi, lo = model[axis]
                if hi is None or lo is None:
                    continue
                val_cm = hi - lo
            try:
                p.itemByName(name).value.value = val_cm
            except Exception as e:
                _log(logger, f"SETUP BUILD GENERIC ({setup_name}): set {name} "
                             f"failed: {e}", "DEBUG")
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): fixed stock dims set "
                     f"({'explicit' if stock_dims else 'model bbox'})", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): fixed-stock dims "
                     f"raised: {e}", "WARNING")


def _set_stock_mode(setup, intent, setup_name, logger):
    """Set ``setup.stockMode`` via the typed enum, with a parameter-dict
    fallback for older builds or unmapped intents.

    Returns True if either path succeeded.
    """
    enum_name = _STOCK_MODE_ENUM_NAMES.get(intent)
    if enum_name and hasattr(adsk.cam, 'SetupStockModes'):
        enum_val = getattr(adsk.cam.SetupStockModes, enum_name, None)
        if enum_val is not None:
            try:
                setup.stockMode = enum_val
                _log(logger,
                     f"SETUP BUILD ({setup_name}): stockMode <- {enum_name}",
                     "DEBUG")
                return True
            except Exception as e:
                _log(logger,
                     f"SETUP BUILD ({setup_name}): typed stockMode={enum_name} failed: {e}; "
                     f"falling back to job_stockMode parameter",
                     "WARNING")

    # Fallback: parameter-dict path
    try:
        result = pi.set_choice(setup.parameters, 'job_stockMode',
                               pi.STOCK_MODE_CANDIDATES.get(intent, []), logger)
        return result is not None
    except Exception as e:
        _log(logger,
             f"SETUP BUILD ({setup_name}): job_stockMode fallback raised: {e}",
             "WARNING")
        return False


# ---------------------------------------------------------------------------
# H23 item 82 -- CAM_POSITION writers (one stock, one WCS, stock-relative heights)
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# H23 item 86 -- re-BUILD in place: reuse the existing MMs + setups
# ---------------------------------------------------------------------------
# MEASURED (item 85): a re-BUILD on an unchanged board cost ~47 s (MM snapshots + Fusion's first setup on the dense
# panel), while re-applying stock / WCS on the existing setups took ~1.3 s; and after their models change a setup's
# orientation axes and declared box must be RE-APPLIED (stock X read 7.5 instead of 9.5 after a re-bind).
#
# Identity, declared: a setup is found by its SETUP_SPECS name, an MM by its declared display name -- the same names
# _cleanup_previous_build already deletes by. A build is reused only when every MM_RULES MM and every SETUP_SPECS setup
# is present ONCE and valid; anything missing / invalid / duplicated -> the full recreate.
# H23 item 91 (MEASURED, 4/4 boards): item 86 first tagged each fresh setup with an attribute during BUILD, and the
# FIRST APPLY after that BUILD generated 3/7 ops ('B-spline Back' "Invalidated: Generation failed" in 0.4 s). The same
# BUILD with the tag write patched out generated 7/7. So BUILD writes NO attribute on a setup.


def bind_roles(cam, logger=None):
    """{spec name: [setups]} -- each declared role's existing setups, matched by EXACT name first, then by a declared alias
    (SETUP_SPECS 'aliases'), nothing else (Fred: never guess). A setup that matches no role is never touched. A role with
    one match is ADOPTED: BUILD does not create a second setup for it."""
    live = []
    for i in range(cam.setups.count):
        live.append(cam.setups.item(i))
    out = {}
    for spec in setup_specs(_design_of(cam)):
        exact = [s for s in live if s.name == spec['name']]
        out[spec['name']] = exact or [s for s in live if s.name in (spec.get('aliases') or [])]
    return out


def adopted_setups(cam, logger=None):
    """{spec name: setup} for the roles that have exactly one valid setup (exact name or alias)."""
    return {n: v[0] for n, v in bind_roles(cam, logger).items() if len(v) == 1 and v[0].isValid}


def warn_unadopted_roles(cam, adopted, logger=None):
    """A visible WARNING for every role BUILD has to create because no setup carries its name or an alias, naming the setups
    that matched no role (so a mis-named setup shows up instead of silently duplicating)."""
    matched = {s.name for v in bind_roles(cam).values() for s in v}
    stray = [cam.setups.item(i).name for i in range(cam.setups.count) if cam.setups.item(i).name not in matched]
    for spec in setup_specs(_design_of(cam)):
        if spec['name'] not in adopted:
            _log(logger, f"ROLES: {spec['role'].capitalize()}: no setup named {spec['name']!r} or an alias "
                         f"({spec.get('aliases') or []}); created {spec['name']!r}; "
                         + (f"{', '.join(repr(n) for n in stray)} not adopted, not touched" if stray else "no other setup to adopt"),
                 "WARNING")


def find_reusable_build(cam, mm_names_by_rule, logger=None):
    """{'mms': {rule: mm}, 'setups': {spec name: setup}} when the whole declared build exists and is valid, else
    None (the caller then does today's full recreate). Setups by their role (bind_roles: SETUP_SPECS name, then
    alias), MMs by `mm_names_by_rule`."""
    mms = {}
    by_name = {}
    for j in range(cam.manufacturingModels.count):
        m = cam.manufacturingModels.item(j)
        by_name[m.name] = m
    for rule, name in mm_names_by_rule.items():
        m = by_name.get(name)
        if m is None or not m.isValid:
            _log(logger, f"REUSE: MM {name!r} missing or invalid -> full recreate", "INFO")
            return None
        mms[rule] = m
    roles = bind_roles(cam, logger)
    setups = {}
    for spec in setup_specs(_design_of(cam)):
        found = roles.get(spec['name'], [])
        if len(found) != 1 or not found[0].isValid:
            _log(logger, f"REUSE: setup {spec['name']!r} missing, duplicated or invalid -> full recreate", "INFO")
            return None
        setups[spec['name']] = found[0]
    return {'mms': mms, 'setups': setups}


def model_path(model):
    """The Manufacture-tree path a setup's model sits under: an MM occurrence's own fullPathName, a body proxy's
    assemblyContext.fullPathName; None when it has neither."""
    try:
        if str(getattr(model, 'objectType', '')).endswith('Occurrence'):
            return model.fullPathName
        ctx = model.assemblyContext
        return ctx.fullPathName if ctx is not None else None
    except Exception:
        return None


def mm_in_use(mm, setups):
    """True when any of ``setups`` has a model under this MM: its path equals the MM occurrence's path or continues it
    ('+'). Measured on Fred's file: a setup bound to the WHOLE MM holds an Occurrence, one bound to bodies holds body proxies
    whose tokens differ from the MM's own bodies', so token equality (the old check) called a used MM unused."""
    try:
        base = mm.occurrence.fullPathName
    except Exception:
        base = None
    own = {getattr(b, 'entityToken', None) or id(b) for b in _collect_bodies(mm)}   # the old check, kept as one more way to match
    for s in setups:
        try:
            models = [s.models.item(i) for i in range(s.models.count)]
        except Exception:
            continue
        for m in models:
            p = model_path(m)
            if base and p and (p == base or p.startswith(base + '+')):
                return True
            if (getattr(m, 'entityToken', None) or id(m)) in own:
                return True
    return False


def _rebind_models(setup, mm, setup_name, logger, spec=None):
    """Point the setup at its MM's CURRENT bodies (a Send replaces them; the MM snapshot follows the design)."""
    try:
        held = [setup.models.item(i) for i in range(setup.models.count)]
    except Exception:
        held = []
    if any(str(getattr(m, 'objectType', '')).endswith('Occurrence') for m in held):
        _log(logger, f"REUSE ({setup_name}): bound to the whole Manufacturing Model (an occurrence) -- models left as they are", "INFO")
        return 0                                       # the add-in only ever binds bodies: this one is the user's
    bodies = _spec_bodies(mm, spec or {'name': setup_name}, logger)
    if not bodies:
        return 0
    coll = adsk.core.ObjectCollection.create()
    for b in bodies:
        coll.add(b)
    setup.models = coll
    _log(logger, f"REUSE ({setup_name}): models re-bound ({len(bodies)} body/bodies)", "DEBUG")
    return len(bodies)


def update_setups_in_place(cam, reuse, logger=None):
    """A re-BUILD on the EXISTING setups (models re-bound; nothing else), Fred 2026-10-20: "a rebuild must leave a hand-set
    stock and origin alone". Stock, box point, origin, orientation and the operations' heights stay exactly as they are;
    only the model re-bind runs (a Send replaces the bodies, the MM snapshot follows the design). ONE exception, by Fred's
    explicit intent: when the Stock card holds a box (stock_dims), it is written to the B-spline setups that declare a shared
    stock box -- the box only, never the origin. Operations, templates and generated toolpaths stay (Fusion marks changed
    ones out of date). Returns the setups."""
    out = []
    typed = _saved_stock_dims(cam)
    for spec in setup_specs(_design_of(cam)):
        setup = reuse['setups'][spec['name']]
        _update_one_in_place(setup, reuse['mms'][spec['mm_rule']], spec, typed, logger)
        out.append(setup)
    _propagate_part_position_pass(out, logger, cam=cam)   # same pass 2 as build_all_setups
    return out


def _update_one_in_place(setup, mm, spec, typed, logger):
    """One declared setup re-bound in place (update_setups_in_place's body, shared with update_roles_in_place)."""
    _rebind_models(setup, mm, spec['name'], logger, spec=spec)
    card = typed is not None and spec.get('stock_box') == 'stock'      # the B-spline setups' shared box only, never the Frame's
    if card:
        _apply_stock_box(setup, spec['name'], logger, spec['stock_box'], dims_in=typed)
    elif spec.get('thickness_in'):     # a Frame piece's typed thickness (FRAME-SPLIT): explicit intent, like the card
        _apply_stock_box(setup, spec['name'], logger, spec['stock_box'], z_in=spec['thickness_in'])
    _log(logger, f"REUSE ({spec['name']}): models re-bound; stock / origin left as they are"
         + (" (Stock card box written)" if card else "")
         + (f" (piece thickness {spec['thickness_in']} in written)" if not card and spec.get('thickness_in') else ""))


def update_roles_in_place(cam, mms, logger=None):
    """send-keep-cam: update_setups_in_place for the roles that EXIST -- each adopted declared setup (bind_roles: its
    name, then an alias) re-bound to its declared MM in `mms` ({rule: MM}). A role with no setup, or whose MM is gone,
    is skipped and logged; nothing is created. MEASURED (2026-12-28): a BUILD on a tagged board makes no Stock setup, so
    find_reusable_build (whole build or nothing) returns None there; per role, Back / Top / Frame re-bound to valid MM
    proxies of the new bodies and regenerated. Returns the setups re-bound."""
    adopted = adopted_setups(cam, logger)
    typed = _saved_stock_dims(cam)
    out = []
    for spec in setup_specs(_design_of(cam)):
        setup, mm = adopted.get(spec['name']), mms.get(spec['mm_rule'])
        if setup is None or mm is None:
            _log(logger, f"KEEP ({spec['name']}): " + ("no setup for this role" if setup is None
                                                         else f"its MM ({spec['mm_rule']}) is gone") + " -- skipped", "INFO")
            continue
        _update_one_in_place(setup, mm, spec, typed, logger)
        out.append(setup)
    _propagate_part_position_pass(out, logger, cam=cam)
    return out


def declared_setup_names(cam, logger=None):
    """The names of the setups a declared role adopts (bind_roles), i.e. the ones update_roles_in_place re-binds."""
    return {s.name for v in bind_roles(cam, logger).values() for s in v}


def record_models(cam, skip=(), logger=None):
    """{setup name: [(model path, body name)]} for every setup NOT in `skip` whose models are bodies -- read BEFORE a
    replace-Send deletes the board. MEASURED (2026-12-28): after the Send such a setup's models read EMPTY (and
    job_model 'false'), so what it machined can only be known from this record. A setup bound to a whole MM occurrence
    is not recorded (it follows its MM); a name held by two setups is not recorded (which one is which is unknown)."""
    names = [cam.setups.item(i).name for i in range(cam.setups.count)]
    out = {}
    for i in range(cam.setups.count):
        s = cam.setups.item(i)
        if s.name in skip or names.count(s.name) != 1:
            continue
        try:
            models = [s.models.item(j) for j in range(s.models.count)]
        except Exception as e:
            _log(logger, f"KEEP RECORD ({s.name}): models not readable ({e}) -- not recorded", "INFO")
            continue
        refs = []
        for m in models:
            if str(getattr(m, 'objectType', '')).endswith('Occurrence'):
                refs = []
                break
            p = model_path(m)
            if p:
                refs.append((p, getattr(m, 'name', '')))
        if refs:
            out[s.name] = refs
    return out


def _model_candidates(design, cam):
    """[(path, body name, body)] -- every body a setup can be bound to: the design's (each occurrence's root-context
    proxies, path = its occurrence's fullPathName) and each MM's (path = the MM occurrence's path + the occurrence's
    path inside it; the native bodies, as _collect_bodies binds them)."""
    out = []
    try:
        for occ in design.rootComponent.allOccurrences:
            for b in occ.bRepBodies:
                out.append((occ.fullPathName, b.name, b))
    except Exception:
        pass
    try:
        for i in range(cam.manufacturingModels.count):
            mm = cam.manufacturingModels.item(i)
            base = mm.occurrence.fullPathName
            comp = mm.occurrence.component
            for b in comp.bRepBodies:
                out.append((base, b.name, b))
            for occ in comp.allOccurrences:
                for b in occ.component.bRepBodies:
                    out.append((base + '+' + occ.fullPathName, b.name, b))
    except Exception:
        pass
    return out


def resolve_model_ref(path, name, candidates):
    """The body now at a recorded (path, body name): the same path, else the longest candidate path the recorded one
    ENDS with ('+' boundary) -- a setup sees a design body under its own CAM context, measured
    'CAM Component:1+(Unsaved):1+<board>:1+B-Spline Set:1+Stamped:1' for the design's '<board>:1+B-Spline Set:1+Stamped:1'.
    None when no body of that name sits there."""
    best, best_len = None, -1
    for cp, cn, body in candidates:
        if cn != name or not cp:
            continue
        if (path == cp or path.endswith('+' + cp)) and len(cp) > best_len:
            best, best_len = body, len(cp)
    return best


def rebind_recorded(cam, design, recorded, logger=None):
    """Each recorded setup (record_models) whose models are now empty, re-bound to the bodies at its recorded paths.
    MEASURED (2026-12-28, tagged board): a setup bound straight to the design's Stamped panel, re-bound this way after
    the Send, regenerated valid. A reference with no body there any more is left out and logged (the setup keeps the
    rest; with none found it is left as it is). Returns {setup name: bodies bound}."""
    out = {}
    if not recorded:
        return out
    candidates = _model_candidates(design, cam)
    for i in range(cam.setups.count):
        s = cam.setups.item(i)
        refs = recorded.get(s.name)
        if not refs:
            continue
        try:
            if s.models.count:
                _log(logger, f"KEEP ({s.name}): its models are still there -- left as they are", "INFO")
                continue
        except Exception:
            pass
        bodies, missing = [], []
        for path, name in refs:
            b = resolve_model_ref(path, name, candidates)
            (bodies if b is not None else missing).append(b if b is not None else f'{path} / {name}')
        if missing:
            _log(logger, f"KEEP ({s.name}): no body at {missing} any more -- pick its model again", "WARNING")
        if not bodies:
            continue
        coll = adsk.core.ObjectCollection.create()
        for b in bodies:
            coll.add(b)
        s.models = coll
        out[s.name] = len(bodies)
        _log(logger, f"KEEP ({s.name}): re-bound {len(bodies)} body/bodies at their recorded paths", "INFO")
    return out


def _model_axis_of(v):
    """0 / 1 / 2 = the model axis (X / Y / Z) a unit direction ``v`` (.x .y .z) points along (its largest component)."""
    comps = (abs(v.x), abs(v.y), abs(v.z))
    return comps.index(max(comps))


def _apply_stock_box(setup, setup_name, logger, box_key='stock', dims_in=None, z_in=None):
    """Write a fixed stock box on a live setup: the declared one (CAM_POSITION[box_key]), or -- ``dims_in`` (x, y, z) inches in
    the MODEL's axes, the Stock card's box -- exactly that size.

    Declared: X/Y = the model's extent in the setup's own frame + the declared margin, centred; Z = the declared thickness
    from the model's WORLD bottom (Clean and Stamped share bottom + outline). Expressions are evaluated by Fusion in the
    setup frame, so the axes swap of 'select_x_y' needs no handling here, but the Z mode does: 'bottom' means the frame's
    -Z side, and B-spline Back's frame Z points DOWN (measured: 'bottom' there put the box on the panel's world top).
    Typed: each setup-frame axis takes the typed size of the MODEL axis it points along (the Back frame's X is the model's
    Y), centred in X/Y, Z mode as above. Call after the WCS is written.
    ``z_in``: a typed thickness (a Frame piece's, FRAME-SPLIT) replacing the declared Z; X/Y stay declared.
    """
    st = CAM_POSITION[box_key]
    m = st['margin_xy_in']
    z_expr = f"{st['z_in']} in" if 'z_in' in st else st['z_expr']
    if z_in:
        z_expr = f"{z_in} in"
    _origin, x_ax, y_ax, z_ax = setup.workCoordinateSystem.getAsCoordinateSystem()
    z_mode = 'bottom' if z_ax.z > 0 else 'top'
    if dims_in is not None and box_key == 'stock':
        size = {0: dims_in[0], 1: dims_in[1], 2: dims_in[2]}
        x_expr = f"{size[_model_axis_of(x_ax)]} in"
        y_expr = f"{size[_model_axis_of(y_ax)]} in"
        z_expr = f"{size[_model_axis_of(z_ax)]} in"
    else:
        x_expr = f"(surfaceXHigh - surfaceXLow) + {m} in"
        y_expr = f"(surfaceYHigh - surfaceYLow) + {m} in"
    _set_stock_mode(setup, 'fixed_box', setup_name, logger)
    n_ok = 0
    for name, expr in (
        ('job_stockFixedX', x_expr),
        ('job_stockFixedY', y_expr),
        ('job_stockFixedZ', z_expr),
        ('job_stockFixedXMode', f"'{st['xy_mode']}'"),
        ('job_stockFixedYMode', f"'{st['xy_mode']}'"),
        ('job_stockFixedZMode', f"'{z_mode}'"),
        ('job_stockFixedXOffset', '0 in'),
        ('job_stockFixedYOffset', '0 in'),
        ('job_stockFixedZOffset', '0 in'),
    ):
        if _set_expr_param(setup.parameters, name, expr, setup_name, logger):
            n_ok += 1
    _log(logger, f"SETUP BUILD ({setup_name}): CAM_POSITION[{box_key!r}] stock box written ({n_ok}/9)"
         + (f" from the Stock card {tuple(dims_in)} in" if dims_in is not None else ""), "INFO")
    return n_ok


def _apply_op_heights(setup, setup_name, logger, only=None):
    """Top = Stock top, Bottom = Stock bottom + the declared offset, on the 3D operations the add-in JUST STAMPED.

    ``only`` = the stamped operations' keys (op_ledger.op_key); every other operation -- one Fred made or edited -- keeps
    its heights (Fred 2026-10-20). ``only=None`` (a fresh setup, tests) means every operation of the setup. Only
    CAM_POSITION['op_heights']['strategies'] are touched: a 2D pocket's bottom is its design depth, 'stock bottom' there
    would cut through, so it keeps its template heights. Every op is logged with its strategy either way. Returns the
    number of operations written.
    """
    oh = CAM_POSITION['op_heights']
    n = 0
    for i in range(setup.operations.count):
        op = setup.operations.item(i)
        if only is not None and (op_ledger.op_key(op) or op.name) not in only:
            continue
        strategy = getattr(op, 'strategy', '?')
        if strategy not in oh['strategies']:
            _log(logger, f"OP HEIGHTS ({setup_name}): '{op.name}' strategy={strategy} kept (not 3D)", "INFO")
            continue
        ok = 0
        for pname, expr in (('topHeight_mode', oh['top']), ('bottomHeight_mode', oh['bottom']),
                            ('bottomHeight_offset', oh['bottom_offset'])):
            if _set_expr_param(op.parameters, pname, expr, setup_name, logger):
                ok += 1
        _log(logger, f"OP HEIGHTS ({setup_name}): '{op.name}' strategy={strategy} stock top/bottom ({ok}/3)", "INFO")
        n += 1
    return n


def _saved_stock_dims(cam):
    """The Stock card's saved box (x, y, z inches, model axes), or None = default (stock_dims.py). Never raises."""
    try:
        design = adsk.fusion.Design.cast(cam.parentDocument.products.itemByProductType('DesignProductType'))
        return stock_dims.load(design)
    except Exception:
        return None


def _collect_bodies(mm):
    """Pull every BRepBody under the MM's occurrence into a flat list,
    including bodies nested in sub-occurrences. The B-spline panel body
    lives two levels deep (B-Spline Set > Terrain - Clean Solid > Body1),
    so a top-level-only walk misses it.
    """
    bodies = []
    try:
        comp = mm.occurrence.component
    except Exception:
        return bodies

    try:
        for b in comp.bRepBodies:
            bodies.append(b)
    except Exception:
        pass

    try:
        for occ in comp.allOccurrences:
            try:
                for b in occ.component.bRepBodies:
                    bodies.append(b)
            except Exception:
                continue
    except Exception:
        pass

    return bodies


def _get_origin_axes(logger):
    """Return ``(xAxis, yAxis)`` from the root component's origin folder.

    These are ``ConstructionAxis`` entities that exist on every Fusion
    document at the world origin. Returning them lets us bind the WCS
    X/Y selection to the model origin without interactive picking.
    """
    try:
        design = get_design(logger=logger)
        if design is None:
            _log(logger, "SETUP BUILD: no Design to source origin axes from", "WARNING")
            return (None, None)
        root = design.rootComponent
        return (root.xConstructionAxis, root.yConstructionAxis)
    except Exception as e:
        _log(logger, f"SETUP BUILD: _get_origin_axes raised: {e}", "WARNING")
        return (None, None)


def _set_entity_param(params, name, entity, setup_name, logger):
    """Set a CAM 'selection' parameter (e.g. ``wcs_orientation_axisX``)
    to a single entity reference.

    These parameters carry an array of entity references (Fusion calls it
    a "CadObject" parameter). The exact API surface differs between Fusion
    builds, so we try a few shapes in order of preference and stop at the
    first one that doesn't raise.
    """
    if params is None or entity is None:
        return False
    try:
        param = params.itemByName(name)
    except Exception as e:
        _log(logger, f"SETUP BUILD ({setup_name}): itemByName({name}) failed: {e}", "WARNING")
        return False
    if not param:
        _log(logger, f"SETUP BUILD ({setup_name}): '{name}' not present", "WARNING")
        return False

    # Path 1: param.value.value = [entity]   (most modern builds)
    try:
        param.value.value = [entity]
        return True
    except Exception:
        pass
    # Path 2: param.value.value = entity     (single-entity shape)
    try:
        param.value.value = entity
        return True
    except Exception:
        pass
    # Path 3: param.value.addReference(entity) / addEntity(entity)
    for meth in ('addReference', 'addEntity', 'add'):
        try:
            getattr(param.value, meth)(entity)
            return True
        except Exception:
            continue

    _log(logger,
         f"SETUP BUILD ({setup_name}): could not assign entity to {name} -- "
         f"value type {type(getattr(param, 'value', None)).__name__}",
         "WARNING")
    return False


def _set_bool_param(params, name, value, setup_name, logger):
    """Set a boolean CAM parameter (e.g. ``wcs_orientation_flipY``).

    CAM bool parameters use string expressions ``'true'`` / ``'false'``,
    not Python booleans. We try the expression form first, then fall back
    to the value form for older builds.
    """
    if params is None:
        return False
    try:
        param = params.itemByName(name)
    except Exception as e:
        _log(logger, f"SETUP BUILD ({setup_name}): itemByName({name}) failed: {e}", "WARNING")
        return False
    if not param:
        _log(logger, f"SETUP BUILD ({setup_name}): '{name}' not present", "WARNING")
        return False
    expr = 'true' if value else 'false'
    try:
        param.expression = expr
        return True
    except Exception:
        pass
    try:
        param.value.value = bool(value)
        return True
    except Exception as e:
        _log(logger, f"SETUP BUILD ({setup_name}): set {name}={value!r} failed: {e}", "WARNING")
        return False


def _log_wcs_readback(setup, spec, logger):
    """Read the WCS-relevant params off the LIVE setup and log them, so
    the log shows what Fusion accepted vs. what the spec asked for.

    Why this matters: ``pi.set_choice`` and the entity/bool/expr setters
    all log on failure but go silent on success. When Fusion silently
    rejects a value (e.g. an unknown ``wcs_origin_boxPoint`` casing) and
    falls back to a default, the build looks fine in the log but the
    Setup dialog shows the wrong corner. This dump catches that.

    Format chosen for grep-ability: one line per param, ``WCS READBACK
    (<setup_name>) <param>=<value>  spec=<expected>``.
    """
    setup_name = spec.get('name', '<unnamed>')
    if setup is None:
        _log(logger, f"WCS READBACK ({setup_name}): setup is None; skipping", "WARNING")
        return
    try:
        params = setup.parameters
    except Exception as e:
        _log(logger, f"WCS READBACK ({setup_name}): setup.parameters raised: {e}", "WARNING")
        return

    # (param_name, spec_key) pairs. spec_key=None means "no expectation,
    # just dump the value". For axisX/axisY entity params, we report
    # whether ANY entity is bound rather than the entity itself (the
    # repr of a ConstructionAxis isn't useful in a log).
    fields = [
        ('wcs_origin_mode',         'wcs_origin'),
        ('wcs_orientation_mode',    'wcs_orient'),
        ('wcs_origin_boxPoint',     'box_point'),
        ('wcs_orientation_flipY',   'flip_y'),
        ('wcs_orientation_flipX',   None),
        ('wcs_orientation_flipZ',   None),
        ('job_stockMode',           'stock_intent'),
        ('job_stockOffsetTop',      'stock_offset_top'),
        ('job_stockOffsetSides',    'stock_offset_sides'),
        ('job_stockOffsetBottom',   'stock_offset_bottom'),
        ('job_continueMachining',   'continue_machining'),
    ]

    for pname, spec_key in fields:
        try:
            p = params.itemByName(pname)
        except Exception as e:
            _log(logger, f"WCS READBACK ({setup_name}): itemByName({pname}) raised: {e}", "DEBUG")
            continue
        if not p:
            # Param not present on this setup type — silent skip
            continue
        # Try expression first (most informative), fall back to value
        try:
            actual = p.expression
        except Exception:
            try:
                actual = str(p.value.value) if hasattr(p, 'value') else '<no value>'
            except Exception:
                actual = '<unreadable>'
        expected = repr(spec.get(spec_key)) if spec_key else '—'
        _log(logger,
             f"WCS READBACK ({setup_name}): {pname}={actual!r}  spec[{spec_key}]={expected}",
             "DEBUG")

    # Entity bindings: report "bound" / "not bound" rather than the repr,
    # which is a SWIG proxy string and useless for diagnostics.
    for ename in ('wcs_orientation_axisX', 'wcs_orientation_axisY'):
        try:
            p = params.itemByName(ename)
        except Exception:
            continue
        if not p:
            continue
        bound = '<unknown>'
        try:
            v = p.value.value
            if v is None:
                bound = 'not bound'
            elif hasattr(v, '__len__'):
                bound = f'bound ({len(v)} entity)' if len(v) else 'not bound'
            else:
                bound = 'bound (single)'
        except Exception as e:
            bound = f'<readback failed: {e}>'
        _log(logger,
             f"WCS READBACK ({setup_name}): {ename}={bound}",
             "DEBUG")

    # GEOMETRIC WCS — the ground truth that drives the on-screen triad.
    # Read straight from setup.workCoordinateSystem (a Matrix3D), which is
    # independent of the string-valued parameters above. If the JSON audit
    # exporter only walks `setup.parameters`, it can MISS this — and when
    # Fusion silently re-resolves a parameter the matrix is the only place
    # the truth shows up. Logging origin + axes in cm (Fusion's internal
    # units) so the values can be sanity-checked against the stock bbox
    # and matched up with the dialog's "Stock Width(X)/Depth(Y)/Height(Z)"
    # row directly.
    try:
        wcs = setup.workCoordinateSystem  # adsk.core.Matrix3D
    except Exception as e:
        _log(logger, f"WCS READBACK ({setup_name}): setup.workCoordinateSystem raised: {e}", "DEBUG")
        return
    if wcs is None:
        _log(logger, f"WCS READBACK ({setup_name}): workCoordinateSystem is None", "DEBUG")
        return
    try:
        origin, xAxis, yAxis, zAxis = wcs.getAsCoordinateSystem()
    except Exception as e:
        _log(logger, f"WCS READBACK ({setup_name}): getAsCoordinateSystem raised: {e}", "DEBUG")
        return

    def _vfmt(v):
        try:
            return f"({v.x:+.4f}, {v.y:+.4f}, {v.z:+.4f})"
        except Exception:
            return "<unreadable>"

    _log(logger, f"WCS READBACK ({setup_name}): geom.origin (cm)= {_vfmt(origin)}", "DEBUG")
    _log(logger, f"WCS READBACK ({setup_name}): geom.xAxis      = {_vfmt(xAxis)}", "DEBUG")
    _log(logger, f"WCS READBACK ({setup_name}): geom.yAxis      = {_vfmt(yAxis)}", "DEBUG")
    _log(logger, f"WCS READBACK ({setup_name}): geom.zAxis      = {_vfmt(zAxis)}", "DEBUG")


def _set_expr_param(params, name, expr, setup_name, logger):
    """Set a real-valued CAM parameter (e.g. ``job_stockOffsetTop``) to a
    Fusion expression string like ``'1 in'`` / ``'5 mm'`` / ``'0.25 in'``.

    These are unit-aware numeric parameters, distinct from choice/enum
    parameters (``set_choice``), entity-selection parameters
    (``_set_entity_param``), and booleans (``_set_bool_param``). The
    expression form is preferred over numeric ``.value`` so the user
    sees the typed expression in the dialog and units round-trip cleanly.
    """
    if params is None:
        return False
    try:
        param = params.itemByName(name)
    except Exception as e:
        _log(logger, f"SETUP BUILD ({setup_name}): itemByName({name}) failed: {e}", "WARNING")
        return False
    if not param:
        _log(logger, f"SETUP BUILD ({setup_name}): '{name}' not present", "WARNING")
        return False
    try:
        param.expression = str(expr)
        _log(logger, f"SETUP BUILD ({setup_name}): {name} <- {expr!r}", "DEBUG")
        return True
    except Exception as e:
        _log(logger, f"SETUP BUILD ({setup_name}): set {name}={expr!r} failed: {e}", "WARNING")
        return False


# ---------------------------------------------------------------------------
# Generic mode — N-sided indexed machining workflow
# ---------------------------------------------------------------------------
#
# An "indexed" job machines one component from multiple orientations by
# physically rotating the part on the table between Setups. Each side
# carries an axis (X/Y/Z) and an angle in degrees; the dispatcher fans
# out one Setup per (MM × side) and applies the rotation to the WCS.
#
# Side A at 0° is the default; missing/empty 'sides' falls back to a
# single-side run that's behaviourally identical to the pre-refactor
# one-Setup-per-MM flow.
#
# Rotation support, by axis:
#   • Z (vertical, around the table)  — fully supported, any angle.
#       Implemented by creating two perpendicular sketch lines at the
#       desired angle in a hidden rotation sketch, then binding them
#       as wcs_orientation_axisX / axisY. The most common case for
#       indexed work on a 3-axis machine (Ultimate Bee + fixturing).
#   • X / Y axis, 180°                — supported via flipX/flipY/flipZ
#       combos on the WCS orientation. Useful for "flip the part over".
#   • X / Y axis, arbitrary angle     — not yet expressible via the
#       parameter-driven WCS alone. The Setup is still created (with
#       no rotation) and a WARNING is logged; the user can then re-
#       orient that Setup interactively in the CAM dialog.
# ---------------------------------------------------------------------------

# Default sides list when the profile omits 'sides' entirely. One side at
# 0° = behaviourally identical to the pre-refactor one-Setup-per-MM flow.
_DEFAULT_SIDES = [{'name': 'A', 'axis': 'Z', 'angleDeg': 0.0}]


def build_setups_generic(cam, mms_dict, logger=None, profile=None):
    """Generic mode: for each MM, build one Setup per side.

    Indexed machining workflow — a single component can be machined from
    multiple orientations by physically rotating the part on the table.
    Each side in the profile produces one Setup bound to the (shared) MM
    of that component.

    Profile keys
    ------------
    stockMode        : str   — 'auto_bbox' / 'fixed_size' / etc. Applied
                                to the FIRST side only; subsequent sides
                                auto-cascade to 'from_prev_setup'.
    boxPoint         : int   — 1-9 stock-box corner (see _INT_TO_BOX_POINT)
    flipY            : bool  — applied to every side (independent of rotation)
    clearanceHeight  : float — mm, applied as clearanceHeight_offset
    retractHeight    : float — mm, applied as retractHeight_offset
    sides            : list  — [{name, axis, angleDeg, ...}, ...]; defaults
                                to a single Side A at 0° when absent/empty.
                                Each side may also carry optional overrides:
                                  'stockMode'         (str) — pin this side's
                                                              stock intent
                                  'continueMachining' (bool) — override the
                                                              rest-machining
                                                              auto-cascade
    operations       : list  — stored for reference; toolpaths still
                                added manually by the user.

    Stock auto-cascade
    ------------------
    Indexed jobs want each successive orientation to pick up where the
    previous one stopped — only cutting the material the prior setup
    left behind. The dispatcher auto-applies that pattern:

        Side index 0      → stockMode  = profile.stockMode
                            continueMachining = False
        Side index ≥ 1    → stockMode  = 'from_prev_setup'
                            continueMachining = True

    Either field can be overridden per-side via the side dict's
    'stockMode' / 'continueMachining' keys.

    Returns
    -------
    list[tuple[str, adsk.cam.Setup]]
        ``[(comp_name, Setup), ...]`` — one entry per built Setup. A
        component with N sides appears N times. ``comp_name`` is the
        bare component name (NOT the formatted Setup name with the
        side suffix) so the coordinator's per-component success check
        (``name in built_names``) keeps working unchanged. The Setup's
        actual display name lives on ``setup.name`` and is built by
        :func:`_format_setup_name`.
    """
    p = profile or {}

    stock_intent = p.get('stockMode') or 'auto_bbox'

    box_int = p.get('boxPoint')
    box_point = _INT_TO_BOX_POINT.get(int(box_int), 'top 1') if box_int else 'top 1'

    flip_y = bool(p.get('flipY', False))

    # Machine assignment is OPTIONAL and OFF by default. Only attach the
    # Ultimate Bee machine (and trigger the sim-doc load + fence-anchored WCS)
    # when the profile explicitly opts in via 'assignMachine'.
    assign_machine = bool(p.get('assignMachine', False))

    # Rotary indexing mode. When ON, the WCS origin sits on the X centerline
    # (the rotary axis) instead of a stock corner, so indexing about X keeps
    # the part zero on the axis. Centerline source is user-selectable:
    #   'model_origin' → component origin (exact if modelled on-axis)
    #   'stock_end'    → X-end-face centre of the stock: Y/Z centred, X at the
    #                    -X end. Empirically that's boxPoint 'middle side 4'.
    #   'pick'         → interactive pick (not yet wired → model origin)
    rotary = bool(p.get('rotary', False))
    rotary_centerline = (p.get('rotaryCenterline') or 'model_origin')
    if rotary:
        if rotary_centerline == 'stock_end':
            # X-end-face centre of the stock ('middle side 4'). NOTE: a stock
            # box point is re-evaluated in the (rotated) WCS frame, so it walks
            # OFF the axis once sides are rotated — only consistent for a single
            # orientation. Verified: model_origin keeps the origin at (0,0,0) at
            # every index, stock_end does not. So stock_end is offered but warned.
            wcs_origin_kind = 'box_point'
            box_point = 'middle side 4'
            if any((s or {}).get('angleDeg') for s in (p.get('sides') or [])):
                _log(logger, "SETUP BUILD GENERIC: rotaryCenterline='stock_end' "
                             "moves off-axis under rotation; the origin won't be "
                             "consistent across indexed sides. Prefer "
                             "'model_origin' for true rotary.", "WARNING")
        else:  # 'model_origin' (default) and 'pick' (until interactively wired)
            wcs_origin_kind = 'model_origin'
            if rotary_centerline == 'pick':
                _log(logger, "SETUP BUILD GENERIC: rotaryCenterline='pick' not yet "
                             "wired; using model origin", "WARNING")
    else:
        wcs_origin_kind = 'box_point'

    clearance_mm = p.get('clearanceHeight')  # float or None
    retract_mm   = p.get('retractHeight')    # float or None

    # Optional explicit fixed-stock dimensions (mm) from the palette inputs:
    # {'x': mm, 'y': mm, 'z': mm}. None / missing axes fall back to the model
    # bounding box. Only consumed when the stock mode is fixed_size.
    stock_dims = p.get('stockDims')

    sides_raw = p.get('sides') or _DEFAULT_SIDES
    sides = [_normalise_side(s, i) for i, s in enumerate(sides_raw)]

    _log(logger,
         f"SETUP BUILD GENERIC: profile → stock={stock_intent!r}  "
         f"box={box_point!r}  flipY={flip_y}  "
         f"clearance={clearance_mm} mm  retract={retract_mm} mm  "
         f"sides={len(sides)} "
         f"({', '.join(_side_label(s) for s in sides)})",
         "INFO")

    # Pass 1 (loop below) builds each Setup with its spec-derived WCS.
    # Part Position propagation happens in pass 2 after the loop — see
    # _propagate_part_position_pass for why a separate pass is needed.

    results = []
    for comp_name, mm in mms_dict.items():
        for side_idx, side in enumerate(sides):
            setup_name = _format_setup_name(comp_name, side, len(sides))

            # Auto-cascade stock for indexed runs:
            #   Side 0 (first)    → profile.stockMode  (start from the raw
            #                       blank, fixed_size or auto_bbox etc.)
            #   Side ≥1 (others)  → from_prev_setup + continueMachining=True
            #                       (each side picks up where the previous
            #                       one left off and only cuts the rest of
            #                       the material).
            # A side dict can override either field with its own
            # 'stockMode' / 'continueMachining' for the rare case where
            # auto-cascade doesn't fit.
            side_stock_override = side.get('stockMode')
            if side_stock_override:
                side_stock_intent = side_stock_override
            elif side_idx == 0:
                side_stock_intent = stock_intent
            else:
                side_stock_intent = 'from_prev_setup'

            side_rest_override = side.get('continueMachining')
            if side_rest_override is None:
                # Default: every side after the first does rest machining.
                side_continue_machining = (side_idx > 0)
            else:
                side_continue_machining = bool(side_rest_override)

            spec = {
                'name':               setup_name,
                'comp_name':          comp_name,
                'side':               side,
                'side_idx':           side_idx,
                'stock_intent':       side_stock_intent,
                'continue_machining': side_continue_machining,
                'wcs_origin':         wcs_origin_kind,
                'wcs_orient':         'select_x_y',
                'box_point':          box_point,
                'flip_y':             flip_y,
                'assign_machine':     assign_machine,
                'stock_dims':         stock_dims,
            }
            if clearance_mm is not None:
                spec['clearance_mm'] = float(clearance_mm)
            if retract_mm is not None:
                spec['retract_mm'] = float(retract_mm)

            setup = _build_setup_for_mm(cam, mm, spec, logger)
            if setup:
                # Return comp_name (NOT setup_name) so the coordinator's
                # per-component success check `name in built_names` still
                # works for multi-side runs. The displayed Setup name
                # lives on setup.name (set inside _build_setup_for_mm).
                results.append((comp_name, setup))
            else:
                _log(logger,
                     f"SETUP BUILD GENERIC ({setup_name}): build returned None",
                     "WARNING")

    # Pass 2: propagate Part Position binding to all setups. No-op
    # until the user has configured one setup's Part Position via the
    # Edit Setup dialog. See CAM_BUILDER_CONTEXT.md.
    # Pass cam so position diagnostics also run as part of BUILD
    # (raw material for verifying the per-setup fence offsets).
    _propagate_part_position_pass([s for _, s in results], logger, cam=cam)

    return results


def _normalise_side(side, index):
    """Coerce a side dict from the palette/profile into canonical form
    ``{'name': str, 'axis': 'X'|'Y'|'Z', 'angleDeg': float}``.

    Fills in safe defaults so a malformed entry doesn't blow up the
    dispatch loop:
      * missing name → 'A' / 'B' / 'C' by index (A=0, B=1, …)
      * missing or unrecognised axis → 'Z'
      * non-numeric angle → 0.0
    """
    if not isinstance(side, dict):
        side = {}
    name = str(side.get('name') or chr(ord('A') + (index % 26)))
    axis_raw = str(side.get('axis') or 'Z').upper()
    axis = axis_raw if axis_raw in ('X', 'Y', 'Z') else 'Z'
    try:
        angle = float(side.get('angleDeg', 0.0))
    except (TypeError, ValueError):
        angle = 0.0
    return {'name': name, 'axis': axis, 'angleDeg': angle}


def _side_label(side):
    """Compact label for logging: ``'A'`` (no rotation) or ``'B@30°Z'``."""
    angle = side.get('angleDeg', 0.0)
    if angle == 0.0:
        return side['name']
    return f"{side['name']}@{angle:g}°{side['axis']}"


def _format_setup_name(comp_name, side, total_sides):
    """Format the Setup name shown in the CAM tree.

    Single-side runs preserve the bare component name (back-compat with
    the pre-refactor one-Setup-per-MM flow). Multi-side runs encode the
    side name and any non-zero rotation::

        BPanel               (1 side, 0°)
        BPanel · A           (multi-side, 0°)
        BPanel · B 30°Z      (multi-side, rotated)
    """
    if total_sides <= 1 and side.get('angleDeg', 0.0) == 0.0:
        return comp_name
    name = side['name']
    angle = side.get('angleDeg', 0.0)
    if angle == 0.0:
        return f"{comp_name} · {name}"
    axis = side.get('axis', 'Z')
    return f"{comp_name} · {name} {angle:g}°{axis}"


def _build_setup_for_mm(cam, mm, spec, logger=None):
    """Build one milling Setup bound to a specific MM, for one side.

    The MM is shared across all sides of the same component — every side
    binds to the same body list, the same parametric updates, the same
    stock. What varies is the WCS orientation: the side's rotation is
    applied via ``_resolve_side_axes`` (axis bindings) and
    ``_apply_side_axis_flips`` (180° flips for X/Y indexing).

    WCS is configured from the spec only (stock-derived). Part Position
    auto-propagation happens in pass 2 via
    :func:`_propagate_part_position_pass`.
    """
    setup_name = spec.get('name', '<unnamed>')
    side = spec.get('side') or dict(_DEFAULT_SIDES[0])

    try:
        setup_input = cam.setups.createInput(adsk.cam.OperationTypes.MillingOperation)
    except Exception as e:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): createInput raised: {e}", "ERROR")
        return None

    if setup_input is None:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): createInput returned None", "ERROR")
        return None

    try:
        bodies = _collect_bodies(mm)
        if bodies:
            setup_input.models = bodies
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): bound {len(bodies)} bodies", "DEBUG")
    except Exception as e:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): models bind failed: {e}", "WARNING")

    # Note: machine-doc fence body can't be a fixture (cross-doc). WCS
    # binding via the fence vertex (after add) is what anchors the WCS.

    try:
        setup = cam.setups.add(setup_input)
    except Exception as e:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): setups.add raised: {e}", "ERROR")
        return None

    if setup is None:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): setups.add returned None", "ERROR")
        return None

    try:
        setup.name = setup_name
    except Exception as e:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): name set failed: {e}", "WARNING")

    # Assign default machine for this project (Ultimate Bee 3 axis) — only
    # when the profile opts in. Machine assignment is OPTIONAL: it auto-loads
    # the machine sim doc and anchors the WCS to the fence, which the user
    # doesn't always want. Default is OFF; the palette's "Assign machine"
    # toggle (profile key 'assignMachine') turns it on. Without a machine the
    # WCS falls back to the stock-derived origin (see CAM_BUILDER_CONTEXT).
    if spec.get('assign_machine'):
        _assign_default_machine(setup, setup_name, logger)
    else:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): machine assignment "
                     f"skipped (assignMachine off)", "DEBUG")

    try:
        _set_stock_mode(setup, spec['stock_intent'], setup_name, logger)
    except Exception as e:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): stockMode raised: {e}", "WARNING")

    # WCS write order (same as build_setup): mode → orientation → axes
    # → flipY → boxPoint. The per-side rotation slots in BETWEEN axes
    # and box-point — the axes bind to rotated sketch lines (Z-axis
    # rotation) and the flips happen via _apply_side_axis_flips
    # (180° about X or Y).
    try:
        pi.set_choice(setup.parameters, 'wcs_origin_mode',
                      pi.WCS_ORIGIN_MODE_CANDIDATES[spec['wcs_origin']], logger)
        pi.set_choice(setup.parameters, 'wcs_orientation_mode',
                      pi.WCS_ORIENTATION_CANDIDATES[spec['wcs_orient']], logger)
    except Exception as e:
        _log(logger, f"SETUP BUILD GENERIC ({setup_name}): WCS mode set raised: {e}", "WARNING")

    # Bind X/Y axes — rotated for Z-axis indexing, default origin axes
    # otherwise. The X/Y param swap (yAxis → axisX, xAxis → axisY)
    # matches the Fusion-quirk binding used by the hardcoded path.
    if spec.get('wcs_orient') == 'select_x_y':
        x_axis, y_axis = _resolve_side_axes(side, setup_name, logger)
        if y_axis is not None:
            _set_entity_param(setup.parameters, 'wcs_orientation_axisX',
                              y_axis, setup_name, logger)
        if x_axis is not None:
            _set_entity_param(setup.parameters, 'wcs_orientation_axisY',
                              x_axis, setup_name, logger)

    # Profile-level flipY — applied to every side equally (independent
    # of the per-side rotation). Lets the user say "I always want Z
    # pointing down for this job" without baking it into each side.
    if spec.get('flip_y'):
        _set_bool_param(setup.parameters, 'wcs_orientation_flipY', True,
                        setup_name, logger)

    # Side-specific 180° rotations that can't be encoded in axis
    # bindings alone (flipX/flipZ combos for X/Y indexing). Z-axis
    # rotation is fully handled by the rotated axis bindings above
    # and is a no-op here.
    _apply_side_axis_flips(setup, side, setup_name, logger)

    if spec.get('box_point'):
        pt = spec['box_point']
        pi.set_choice(setup.parameters, 'wcs_origin_boxPoint',
                      [pt, pt.replace(' ', ''), pt.replace(' ', '_')], logger)

    # Part Position propagation runs in pass 2 via
    # :func:`_propagate_part_position_pass` after all setups in this
    # generic batch are built. WCS stays stock-derived per spec.

    # Continue rest machining — when True, the setup only cuts material
    # left over by the previous setup instead of re-cutting solved volume.
    # In indexed mode this is auto-enabled for every side after the first
    # (see build_setups_generic auto-cascade) so each rotated orientation
    # picks up exactly where the previous one left off.
    if spec.get('continue_machining') is not None:
        _set_bool_param(setup.parameters, 'job_continueMachining',
                        bool(spec['continue_machining']),
                        setup_name, logger)

    # Part Position binding is now handled inline by the fence-fixture
    # flow above. No deferred Table-Attach-Point machinery needed.

    # Clearance / retract heights from profile (mm → Fusion expression
    # string). Written last so WCS is fully resolved first. Parameter
    # names are operation-level in some Fusion builds; try setup-level
    # first and fall back silently.
    if spec.get('clearance_mm') is not None:
        cl_expr = f"{spec['clearance_mm']} mm"
        for pname in ('clearanceHeight_offset', 'job_clearanceHeight'):
            if _set_expr_param(setup.parameters, pname, cl_expr, setup_name, logger):
                break

    if spec.get('retract_mm') is not None:
        rt_expr = f"{spec['retract_mm']} mm"
        for pname in ('retractHeight_offset', 'job_retractHeight'):
            if _set_expr_param(setup.parameters, pname, rt_expr, setup_name, logger):
                break

    # Fixed-box stock dimensions. Done LAST — after the WCS orientation is
    # fully written — because the stock dims live in the WCS frame, and the
    # 'select_x_y' axis swap (and any rotation) changes which model extent
    # maps to X/Y/Z. Explicit per-axis dims from the profile win; otherwise
    # default to the model bounding box (mirrors Fusion's interactive
    # Fixed-size pre-fill). Reading surface{X,Y,Z} now gives the model
    # extents in the FINAL frame, so stock and model stay aligned.
    if spec.get('stock_intent') in ('fixed_size', 'fixed_box'):
        _set_fixed_stock_dims(setup, spec.get('stock_dims'), setup_name, logger)

    try:
        mm_name = mm.name
    except Exception:
        mm_name = '<unknown>'
    _log(logger,
         f"SETUP BUILD GENERIC ({setup_name}): created -> MM '{mm_name}' "
         f"side={_side_label(side)} "
         f"stock={spec['stock_intent']} "
         f"rest={bool(spec.get('continue_machining'))}")
    return setup


# ---------------------------------------------------------------------------
# Side rotation primitives
# ---------------------------------------------------------------------------

def _resolve_side_axes(side, setup_name, logger):
    """Return ``(xAxis, yAxis)`` reference entities for this side's WCS.

    For a side with angle 0° or with axis ∈ {X, Y} (those use 180°
    flips, see :func:`_apply_side_axis_flips`), returns the root
    component's default origin xAxis / yAxis (ConstructionAxis).

    For a Z-axis rotation of ``angleDeg``, finds-or-creates a hidden
    sketch ``__cam_idx_rot_{angle}Z`` in the root component holding two
    perpendicular sketch lines at the rotated angles. Returns those
    SketchLines for the WCS axesXY orientation to bind to, which
    physically rotates the WCS about Z by the desired angle.

    Sketch geometry is preferred over rotated ConstructionAxis here
    because ``ConstructionAxisInput.setByTwoPoints`` expects anchored
    point entities (Vertex / SketchPoint / ConstructionPoint), not
    bare ``Point3D`` instances — sketch lines side-step that whole
    plumbing.
    """
    angle = float(side.get('angleDeg', 0.0))
    axis_kind = str(side.get('axis', 'Z')).upper()

    # No rotation → default origin axes.
    if angle == 0.0:
        return _get_origin_axes(logger)

    try:
        design = get_design(logger=logger)
        if design is None:
            _log(logger,
                 f"SETUP BUILD GENERIC ({setup_name}): no Design for side "
                 f"rotation; falling back to origin axes",
                 "WARNING")
            return _get_origin_axes(logger)
        root = design.rootComponent

        if axis_kind == 'Z':
            # Z-axis indexing: two perpendicular lines in a flat hidden
            # sketch on the XY plane.
            x_line, y_line = _find_or_create_rotation_sketch(
                root, angle, setup_name, logger)
        else:
            # X / Y rotary indexing at ANY angle: a tilted construction
            # plane carrying the rotated reference lines. (Construction
            # AXES can't be added from the Manufacture environment, but
            # construction PLANES and sketches can — verified.)
            x_line, y_line = _make_tilted_rotation_axes(
                root, axis_kind, angle, setup_name, logger)

        if x_line is None or y_line is None:
            _log(logger,
                 f"SETUP BUILD GENERIC ({setup_name}): rotation geometry "
                 f"creation failed; falling back to origin axes",
                 "WARNING")
            return _get_origin_axes(logger)
        return (x_line, y_line)
    except Exception as e:
        _log(logger,
             f"SETUP BUILD GENERIC ({setup_name}): _resolve_side_axes "
             f"raised: {e}; falling back to origin axes",
             "WARNING")
        return _get_origin_axes(logger)


def _find_or_create_rotation_sketch(root, angle_deg, setup_name, logger):
    """Find (or create) a hidden sketch on the XY plane carrying two
    perpendicular reference lines for a Z-axis indexed rotation.

    The sketch is named ``__cam_idx_rot_{angle}Z`` (idempotent — repeat
    runs of the CAM Builder reuse it). It contains:

      * Line 1: from (0,0) at angle ``angle_deg`` from +X (length 10 cm)
      * Line 2: from (0,0) at angle ``angle_deg + 90°`` (length 10 cm)

    Both lines are returned as ``(xLine, yLine)``. They serve as the
    rotated-X and rotated-Y direction references for the WCS axesXY
    orientation. Sketch visibility is toggled off where supported so
    the rotation references don't clutter the design view.
    """
    import math
    sketch_name = f"__cam_idx_rot_{angle_deg:g}Z"

    # Look for an existing rotation sketch
    target = None
    try:
        for s in root.sketches:
            if s.name == sketch_name:
                target = s
                break
    except Exception:
        pass

    if target is not None:
        # Reuse: assume the first two sketchLines are our X' and Y'.
        # This is safe because the sketch is __cam_-prefixed and we own it.
        try:
            lines = list(target.sketchCurves.sketchLines)
            if len(lines) >= 2:
                return (lines[0], lines[1])
        except Exception as e:
            _log(logger,
                 f"SETUP BUILD GENERIC ({setup_name}): reuse rotation "
                 f"sketch '{sketch_name}' failed: {e}",
                 "WARNING")
        # If the existing sketch is malformed, fall through and try
        # creating a fresh one (with a slightly different name to
        # avoid Fusion's duplicate-name rejection).
        sketch_name = f"{sketch_name}_v2"

    try:
        sk = root.sketches.add(root.xYConstructionPlane)
        try:
            sk.name = sketch_name
        except Exception:
            pass

        theta = math.radians(angle_deg)
        origin = adsk.core.Point3D.create(0.0, 0.0, 0.0)
        # 10cm length — long enough that Fusion clearly resolves the
        # direction; short enough to stay out of the way visually
        # (sketch is hidden anyway, but defensive).
        x_end = adsk.core.Point3D.create(math.cos(theta) * 10.0,
                                          math.sin(theta) * 10.0, 0.0)
        y_end = adsk.core.Point3D.create(-math.sin(theta) * 10.0,
                                          math.cos(theta) * 10.0, 0.0)
        x_line = sk.sketchCurves.sketchLines.addByTwoPoints(origin, x_end)
        y_line = sk.sketchCurves.sketchLines.addByTwoPoints(origin, y_end)
        try:
            sk.isVisible = False
        except Exception:
            pass

        _log(logger,
             f"SETUP BUILD GENERIC ({setup_name}): created rotation sketch "
             f"'{sketch_name}' @ {angle_deg:g}°Z",
             "DEBUG")
        return (x_line, y_line)
    except Exception as e:
        _log(logger,
             f"SETUP BUILD GENERIC ({setup_name}): rotation sketch create "
             f"raised: {e}",
             "WARNING")
        return (None, None)


def _make_tilted_rotation_axes(root, axis_kind, angle_deg, setup_name, logger):
    """Build two perpendicular reference lines for an X- or Y-axis indexed
    rotation of ``angle_deg``, returned as ``(xLine, yLine)`` for the WCS
    axesXY orientation to bind. Generalises the Z-axis rotation trick to
    true rotary (about X) and tilt (about Y) indexing at ANY angle.

    Why a construction plane and not a construction axis: from the
    Manufacture environment ``constructionAxes.add`` raises
    "Environment is not supported", but construction PLANES and sketches
    add fine (verified empirically via the bridge). So we tilt the XY plane
    about the chosen origin axis by ``angle_deg`` — the plane that contains
    the rotated X' and Y' — sketch on it, and draw lines along the
    analytically-correct rotated directions, projected onto the sketch's
    own basis so the in-plane orientation is exact (not whatever Fusion
    happens to pick for the tilted sketch's local axes).

    Frames (right-hand rule, angle θ):
      * about X → X'=(1,0,0),         Y'=(0, cosθ,  sinθ)
      * about Y → X'=(cosθ, 0, -sinθ), Y'=(0, 1, 0)

    Idempotent: reuses a sketch named ``__cam_idx_rot_{angle}{axis}``.
    Returns ``(None, None)`` on failure so the caller falls back to the
    unrotated origin axes.
    """
    import math
    angle_deg = float(angle_deg)
    axis_kind = str(axis_kind).upper()
    th = math.radians(angle_deg)
    c, s = math.cos(th), math.sin(th)

    if axis_kind == 'X':
        x_dir = (1.0, 0.0, 0.0)
        y_dir = (0.0, c, s)
        origin_axis = root.xConstructionAxis
    elif axis_kind == 'Y':
        x_dir = (c, 0.0, -s)
        y_dir = (0.0, 1.0, 0.0)
        origin_axis = root.yConstructionAxis
    else:
        return (None, None)

    sketch_name = f"__cam_idx_rot_{angle_deg:g}{axis_kind}"

    # Reuse an existing rotation sketch (idempotent across re-builds).
    try:
        for sk in root.sketches:
            if sk.name == sketch_name:
                lines = list(sk.sketchCurves.sketchLines)
                if len(lines) >= 2:
                    return (lines[0], lines[1])
    except Exception:
        pass

    try:
        plane_input = root.constructionPlanes.createInput()
        plane_input.setByAngle(origin_axis,
                               adsk.core.ValueInput.createByReal(th),
                               root.xYConstructionPlane)
        plane = root.constructionPlanes.add(plane_input)
        try:
            plane.name = f"__cam_idx_pl_{angle_deg:g}{axis_kind}"
        except Exception:
            pass

        sk = root.sketches.add(plane)
        try:
            sk.name = sketch_name
        except Exception:
            pass

        # Project the desired WORLD directions onto the sketch's own basis
        # so the lines land exactly along X' / Y' regardless of how Fusion
        # oriented the sketch's local axes on the tilted plane.
        xd = sk.xDirection
        yd = sk.yDirection

        def _proj(d):
            v = adsk.core.Vector3D.create(d[0], d[1], d[2])
            return adsk.core.Point3D.create(v.dotProduct(xd) * 10.0,
                                            v.dotProduct(yd) * 10.0, 0.0)

        o = adsk.core.Point3D.create(0.0, 0.0, 0.0)
        x_line = sk.sketchCurves.sketchLines.addByTwoPoints(o, _proj(x_dir))
        y_line = sk.sketchCurves.sketchLines.addByTwoPoints(o, _proj(y_dir))
        try:
            sk.isVisible = False
        except Exception:
            pass

        _log(logger,
             f"SETUP BUILD GENERIC ({setup_name}): created tilted rotation "
             f"axes '{sketch_name}' @ {angle_deg:g}°{axis_kind}",
             "DEBUG")
        return (x_line, y_line)
    except Exception as e:
        _log(logger,
             f"SETUP BUILD GENERIC ({setup_name}): tilted rotation axes "
             f"create raised: {e}",
             "WARNING")
        return (None, None)


def _apply_side_axis_flips(setup, side, setup_name, logger):
    """Deprecated no-op, retained for call-site compatibility.

    X / Y / Z rotations at ANY angle are now fully encoded by the rotated
    axis references from :func:`_resolve_side_axes` (Z via a flat XY-plane
    sketch; X / Y via :func:`_make_tilted_rotation_axes`) and bound to
    ``wcs_orientation_axisX/Y`` in :func:`_build_setup_for_mm`. The old
    180°-only flipX/flipY/flipZ path would now double-apply on top of the
    rotated axes, so it has been removed.
    """
    return


def _log(logger, msg, level="INFO"):
    if logger is None:
        return
    try:
        logger.log(msg, level)
    except Exception:
        pass
