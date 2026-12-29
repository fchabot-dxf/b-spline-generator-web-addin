"""Top-level CAM-builder orchestrator.

Single entry point the UI calls when the user clicks **Generate CAM
Setups**. Responsibilities:

  1. Acquire the CAM product (else fail with a UI-visible error).
  2. Build the 3 Manufacturing Models.
  3. Build the 4 Setups bound to those MMs.
  4. Return a structured report so the palette can show pass/fail per
     row.

Mirrors the role ``solid_coordinator`` plays in ``frame-builder``: a
thin shell that sequences the engine modules and centralises error
handling. Engine modules stay UI-agnostic; everything user-facing
flows back through the report dict.
"""

import adsk.core
import adsk.fusion

from . import cam_workspace, frame_layout, mm_builder, op_ledger, setup_builder


# Names of MMs and Setups this addin creates. Used by _cleanup_previous_build
# to identify and delete the prior run's artifacts before a fresh build.
# Derived from the declarations (MM_RULES / SETUP_SPECS), so a new setup is cleaned
# up without a second list to edit.
_ADDIN_MM_NAMES = frozenset(mm_builder._mm_display_name(r) for r in mm_builder.MM_RULES)
_ADDIN_SETUP_NAMES = frozenset(spec['name'] for spec in setup_builder.SETUP_SPECS) | frame_layout.ALL_NAMES  # every Frame piece name (FRAME-SPLIT)


def _declared_template_bases():
    """The names the add-in renames its stamped operations to (setup_builder._declared_template_bases)."""
    return setup_builder._declared_template_bases()


def _design_of(cam):
    try:
        return adsk.fusion.Design.cast(cam.parentDocument.products.itemByProductType('DesignProductType'))
    except Exception:
        return None


def _model_keys(models):
    keys = set()
    for i in range(models.count):
        b = models.item(i) if hasattr(models, 'item') else models[i]
        keys.add(getattr(b, 'entityToken', None) or id(b))
    return keys


def clear_addin_build(cam, logger=None):
    """Delete the Setups and MMs this addin's BUILD made -- found by the declared names (_ADDIN_SETUP_NAMES /
    _ADDIN_MM_NAMES, from SETUP_SPECS / MM_RULES); any other setup or MM stays. Returns {'setups': [names],
    'mms': [names]} of what was removed. Used by BUILD before a fresh build when the old one cannot be reused and by
    the Send (clear_for_send) when the old build is broken.

    Only what is provably ours goes (Fred, "Send stops wiping CAM"): a named setup that holds an operation not in
    the add-in's record (op_ledger) stays, with everything in it, and a Manufacturing Model that any surviving setup
    still references stays.

    Setups must be deleted before MMs because Setups reference bodies
    inside MMs (an MM with a dangling Setup reference can leave Fusion's
    CAM tree in an inconsistent state on the next build attempt).

    Best-effort: failures log WARNING but don't abort. A later
    ``build_all_mms`` / ``build_all_setups`` will produce NEW items
    even if some old ones survive (you'll just end up with duplicates,
    same as before this cleanup existed).
    """
    removed = {'setups': [], 'mms': []}
    design = _design_of(cam)
    known = _declared_template_bases()

    # Pass 1: delete Setups with matching names. Iterate backward because
    # cam.setups is a live collection and deleteMe() mutates it.
    try:
        n = cam.setups.count
        _log(logger, f"CLEANUP: scanning {n} existing setup(s)", "DEBUG")
        for i in range(n - 1, -1, -1):
            s = cam.setups.item(i)
            try:
                if s.name in _ADDIN_SETUP_NAMES:
                    name = s.name
                    foreign = op_ledger.foreign_operations(design, s, name, known)
                    if foreign:
                        _log(logger, f"CLEANUP: keeping Setup '{name}' -- it holds {len(foreign)} operation(s) the "
                                     f"add-in did not make ({[getattr(o, 'name', '?') for o in foreign][:5]})", "INFO")
                        continue
                    _log(logger, f"CLEANUP: deleting Setup '{name}'", "DEBUG")
                    s.deleteMe()
                    removed['setups'].append(name)
            except Exception as e:
                _log(logger, f"CLEANUP: deleteMe Setup at [{i}] raised: {type(e).__name__}: {e}", "WARNING")
    except Exception as e:
        _log(logger, f"CLEANUP: setup scan raised: {type(e).__name__}: {e}", "WARNING")

    # The setups that survive (an MM any of them has a model under must stay -- by path, setup_builder.mm_in_use).
    survivors = []
    try:
        survivors = [cam.setups.item(i) for i in range(cam.setups.count)]
    except Exception:
        pass

    # Pass 2: delete MMs with matching names.
    try:
        n = cam.manufacturingModels.count
        _log(logger, f"CLEANUP: scanning {n} existing MM(s)", "DEBUG")
        for i in range(n - 1, -1, -1):
            mm = cam.manufacturingModels.item(i)
            try:
                if mm.name in _ADDIN_MM_NAMES:
                    name = mm.name
                    if setup_builder.mm_in_use(mm, survivors):
                        _log(logger, f"CLEANUP: keeping MM '{name}' -- a setup that stays still uses it", "INFO")
                        continue
                    _log(logger, f"CLEANUP: deleting MM '{name}'", "DEBUG")
                    mm.deleteMe()
                    removed['mms'].append(name)
            except Exception as e:
                _log(logger, f"CLEANUP: deleteMe MM at [{i}] raised: {type(e).__name__}: {e}", "WARNING")
    except Exception as e:
        _log(logger, f"CLEANUP: MM scan raised: {type(e).__name__}: {e}", "WARNING")

    _log(logger, f"CLEANUP: deleted {len(removed['setups'])} setup(s) and {len(removed['mms'])} MM(s) from prior build"
         + (f": setups {removed['setups']}, MMs {removed['mms']}" if removed['setups'] or removed['mms'] else ""), "INFO")
    return removed


def clear_for_send(cam, logger=None):
    """What a Send does to the CAM before it replaces the bodies: NOTHING when the declared build is whole and valid
    (the next BUILD reuses it in place and re-binds the setups' models -- Fred's operations, his edits and his own
    setups stay), else the safe clear_addin_build for a broken / partial build. Returns what was removed, or None."""
    reuse = setup_builder.find_reusable_build(
        cam, {r: mm_builder._mm_display_name(r) for r in mm_builder.MM_RULES}, logger)
    if reuse is not None:
        _log(logger, "SEND: the CAM build is whole -- left in place (kept and re-pointed after the Send)", "INFO")
        return None
    _log(logger, "SEND: the CAM build is broken or partial (the REUSE line above says what is missing) -- keeping it "
                 "whole is impossible, so the add-in's own unused part is cleared; setups holding operations of the "
                 "user's own stay and are re-pointed after the Send", "WARNING")
    return clear_addin_build(cam, logger)


def record_for_send(cam, logger=None):
    """send-keep-cam, BEFORE a replace-Send deletes the board: what each setup of the user's own (no declared role) is
    bound to (setup_builder.record_models). The declared setups need no record: they re-bind to their declared MM."""
    return setup_builder.record_models(cam, skip=setup_builder.declared_setup_names(cam, logger), logger=logger)


def keep_after_send(cam, design, recorded=None, app=None, logger=None):
    """send-keep-cam (Fred, "If there, yes keep"): AFTER a replace-Send rebuilt the board, the CAM that was there is
    kept and pointed at the new bodies -- every setup, MM and operation stays (the user's own included):
      1. the Manufacture workspace first (Fusion rebuilds the MMs from the new board when it activates -- item 100);
      2. each declared MM's own rule applied again in place (mm_builder.refilter_in_place);
      3. each declared setup re-bound to its MM (setup_builder.update_roles_in_place, per role);
      4. each recorded setup of the user's own re-bound at its recorded paths (setup_builder.rebind_recorded).
    The toolpaths are NOT regenerated: Fusion itself marks them out of date (measured: hasToolpath True,
    isToolpathValid False, operationState 1) and the user generates them from the Toolpaths list, as after APPLY.
    MEASURED live 2026-12-28 (2 geometries x legacy root / tagged board): steps 2-4 then a plain generate -> every
    operation valid again. Returns {'mms', 'setups', 'own', 'ops', 'outdated'}."""
    cam_workspace.activate_manufacture_workspace(app=app, logger=logger)
    mms = mm_builder.refilter_in_place(cam, design, logger)
    setups = setup_builder.update_roles_in_place(cam, mms, logger)
    own = setup_builder.rebind_recorded(cam, design, recorded or {}, logger)
    ops = outdated = 0
    for i in range(cam.setups.count):
        s = cam.setups.item(i)
        try:
            for j in range(s.allOperations.count):
                op = s.allOperations.item(j)
                ops += 1
                if op.hasToolpath and not op.isToolpathValid:
                    outdated += 1
        except Exception:
            continue
    report = {'mms': sorted(mms), 'setups': [s.name for s in setups], 'own': own, 'ops': ops, 'outdated': outdated}
    _log(logger, f"KEEP: CAM kept and re-pointed at the new board: MMs {report['mms']}, setups {report['setups']}, "
                 f"own setups {own}; {ops} operation(s) kept, {outdated} out of date (generate them again)", "INFO")
    return report


def _cleanup_previous_build(cam, logger):
    """BUILD's own call: clear_addin_build (kept under this name for the build path and its tests)."""
    return clear_addin_build(cam, logger)


def _log(logger, msg, level="INFO"):
    if logger is None:
        return
    try:
        logger.log(msg, level)
    except Exception:
        pass


def run(classifier, app=None, logger=None, mode='bspline', component_names=None, profile=None, skip_templates=False, skip_machine=False,
        on_stage=None):
    """Run the full pipeline in one call: run_steps() drained, on_stage(id) called at each declared step. Returns the
    report (see run_steps)."""
    steps = run_steps(classifier, app=app, logger=logger, mode=mode, component_names=component_names, profile=profile,
                      skip_templates=skip_templates, skip_machine=skip_machine)
    while True:
        try:
            stage_id = next(steps)
        except StopIteration as done:
            return done.value
        if on_stage:
            on_stage(stage_id)


def run_steps(classifier, app=None, logger=None, mode='bspline', component_names=None, profile=None, skip_templates=False,
              skip_machine=False):
    """The pipeline as a GENERATOR: it yields each declared step id (CAM-builder/ui/html/cam-stages.js) where the work
    may pause, and returns the report (StopIteration.value). F35 item 70, measured live (seat A, 2026-10-06): run from
    the palette's HTML handler in one go, the CAM palette never got the step messages posted after the Manufacture
    workspace switch, nor the one after the Manufacturing Models were built -- Fusion held them until the handler
    returned. The add-in (cam-builder.py) therefore advances this one step per deferred CustomEvent, so every handler
    has returned before the next step starts and the palette takes each message live.

    Parameters
    ----------
    classifier : callable
        Body-classifier function ``(BRepBody) -> str``. Used only in
        B-spline mode; ignored in generic mode.
    mode : str
        ``'bspline'`` (default) — declared (MM_RULES / SETUP_SPECS) B-spline
        pipeline. ``'generic'`` — one MM + Setup per component name in
        ``component_names``.
    component_names : list[str] or None
        Required when ``mode='generic'``. Top-level component names to
        build MMs for (from the palette's SCAN result).

    Returns
    -------
    dict
        ::

            {
              'ok': bool,
              'mode': str,
              'cam_acquired': bool,
              'mms': {name: bool, ...},
              'setups': [{'name': str, 'ok': bool}, ...],
              # Indexed-mode extras (generic mode only):
              'setups_built': int,      # total Setups created (= comps × sides)
              'setups_expected': int,   # total Setups expected to be created
              'errors': [str, ...],
            }
    """
    report = {
        'ok': False,
        'mode': mode,
        'cam_acquired': False,
        'mms': {},
        'setups': [],
        'errors': [],
    }

    app = app or adsk.core.Application.get()

    # H23 item 100: BUILD always runs in the Manufacture workspace. Measured live (seat A, 2026-10-06, 3/3): a BUILD
    # started from the Design workspace -- where a re-Send leaves the user once the doc already has CAM -- made MMs
    # whose occurrence filter Fusion UNDID when the workspace later switched to Manufacture (the B-spline MM held the
    # whole design again) and every setup lost its models: APPLY 0/7, "Model has one or more missing selections".
    # The same re-Send + BUILD started from Manufacture: 7/7, toolpaths identical. (The first BUILD on a fresh doc
    # worked only because acquire_cam failed there, which switched the workspace below.)
    cam_workspace.activate_manufacture_workspace(app=app, logger=logger)

    # First try a cheap acquire — if Manufacture is already active (or the
    # document already has a CAM product cached) this is a no-op fast path.
    cam = cam_workspace.acquire_cam(app=app, logger=logger)

    # If not, switch to the Manufacture workspace and retry. Switching the
    # workspace causes Fusion to materialize the CAM product on demand, so
    # the second acquire usually succeeds. We only error if BOTH the switch
    # and the retry fail (e.g. no Manufacture license, no active document).
    if not cam:
        try:
            logger and logger.log("CAM: not active — auto-switching to Manufacture", "INFO")
        except Exception:
            pass
        if cam_workspace.activate_manufacture_workspace(app=app, logger=logger):
            cam = cam_workspace.acquire_cam(app=app, logger=logger)

    if not cam:
        report['errors'].append(
            "Could not acquire a CAM product. The Manufacture workspace may "
            "not be available (license/install) or no document is open."
        )
        return report
    report['cam_acquired'] = True
    if mode != 'generic':
        yield 'camWcs'  # a pause right after a possible workspace switch (it holds the palette's messages)

    # When the user is in the Manufacture workspace, ``app.activeProduct``
    # returns the CAMProduct -- NOT the Design. We need the Design product
    # explicitly, walked from the active document's products collection.
    design = None
    try:
        doc = app.activeDocument
        if doc:
            ds = doc.products.itemByProductType('DesignProductType')
            if ds:
                design = adsk.fusion.Design.cast(ds)
    except Exception as e:
        try:
            logger and logger.log(f"CAM coordinator: Design lookup failed: {e}", "ERROR")
        except Exception:
            pass
        design = None

    if not design:
        report['errors'].append(
            "Could not find a Design product in the active document. "
            "Open a design document and try again."
        )
        return report

    if mode == 'generic':
        # ── Generic: one MM + Setup per selected component ──────────────────
        if not component_names:
            report['errors'].append(
                "Generic mode requires component_names. "
                "Use SCAN in the palette to discover components first."
            )
            return report

        mms = mm_builder.build_mms_from_components(cam, design, component_names, logger)
        for name in component_names:
            report['mms'][name] = (name in mms)
            if name not in mms:
                report['errors'].append(f"MM for '{name}' was not built.")

        setup_results = setup_builder.build_setups_generic(cam, mms, logger, profile=profile)
        # build_setups_generic returns one (comp_name, Setup) tuple per side
        # per component, so a multi-side run will have N×M entries. We
        # collapse to a per-component set for the row-status check and
        # count setups separately so the report stays meaningful.
        built_comps = {n for n, _ in setup_results}
        for name in component_names:
            report['setups'].append({
                'name': name,
                'ok':   name in built_comps,
            })
            if name not in built_comps:
                report['errors'].append(f"Setup for '{name}' was not built.")

        # Track per-side counts for transparency in the UI / logs. The
        # number of sides comes from the profile (defaults to 1 when
        # absent), so the expected total is comps × sides.
        sides = (profile or {}).get('sides') or [{'name': 'A', 'axis': 'Z', 'angleDeg': 0}]
        expected_setups = len(component_names) * max(1, len(sides))
        report['setups_built']    = len(setup_results)
        report['setups_expected'] = expected_setups

        report['ok'] = (
            len(mms) == len(component_names)
            and built_comps == set(component_names)
            and len(setup_results) == expected_setups
        )

    else:
        # ── B-spline: the declared MM_RULES / SETUP_SPECS pipeline ─────────────

        # H23 item 86: a re-BUILD REUSES the existing build (every declared MM + setup, by its declared name,
        # present and valid) and re-applies the declared configuration in place (~1 s,
        # measured); otherwise today's full recreate (cleanup, then MMs, then setups).
        adopted = {}
        reuse = setup_builder.find_reusable_build(
            cam, {r: mm_builder._mm_display_name(r) for r in mm_builder.MM_RULES}, logger)
        report['reused'] = reuse is not None
        if reuse is not None:
            _log(logger, "COORDINATOR: reusing the existing build in place", "INFO")
            mms = reuse['mms']
        else:
            # Auto-cleanup: delete any prior build's Setups and MMs with our
            # known names so a re-run REPLACES instead of DOUBLING.
            _log(logger, "COORDINATOR: entering bspline branch, about to run cleanup", "INFO")
            yield 'camCleanup'
            try:
                _cleanup_previous_build(cam, logger)
                _log(logger, "COORDINATOR: cleanup returned normally", "DEBUG")
            except Exception as e:
                import traceback as _tb
                _log(logger, f"COORDINATOR: cleanup raised {type(e).__name__}: {e}\n{_tb.format_exc()}", "WARNING")
            yield 'camModels'
            mms = mm_builder.build_all_mms(cam, design, classifier, logger)
            # What a kept (hand-built) setup holds is ADOPTED, never duplicated: only the roles with no setup are built.
            try:
                adopted = setup_builder.adopted_setups(cam, logger)
                if adopted:
                    setup_builder.warn_unadopted_roles(cam, adopted, logger)
            except Exception as e:
                _log(logger, f"COORDINATOR: role adoption raised {type(e).__name__}: {e}", "WARNING")
                adopted = {}

        for rule in mm_builder.MM_RULES:
            report['mms'][rule] = (rule in mms)
            if rule not in mms:
                report['errors'].append(f"MM '{rule}' was not built.")

        yield 'camSetups'  # a pause after the MMs are built (building them held the palette's messages too)
        if reuse is not None:
            setups = setup_builder.update_setups_in_place(cam, reuse, logger)
        else:
            setups = setup_builder.build_all_setups(cam, mms, logger,
                                                    skip_templates=skip_templates,
                                                    skip_machine=skip_machine,
                                                    adopted=adopted)
        built_names = {s.name for s in setups}
        specs = setup_builder.setup_specs(design)        # the Frame expanded into its pieces (FRAME-SPLIT)
        for spec in specs:
            report['setups'].append({
                'name': spec['name'],
                'ok':   spec['name'] in built_names,
            })

        report['ok'] = (
            len(mms) == len(mm_builder.MM_RULES)
            and len(setups) == len(specs)
        )

    return report
