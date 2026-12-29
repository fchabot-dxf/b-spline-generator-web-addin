# Experiments for keepcam_probe.py (exec'd inside it: _cam, _design, _sb, _bsg, _safe, _setup_rec, _mm_rec, EXP in scope)


def _mmb():
    return _bsg()._cam_coordinator().mm_builder


def _reuse():
    cam = _cam()
    return _sb().find_reusable_build(cam, {r: _mmb()._mm_display_name(r) for r in _mmb().MM_RULES}, None)


def exp_reuse_found():
    r = _reuse()
    return None if r is None else {'mms': {k: _safe(lambda v=v: v.name) for k, v in r['mms'].items()},
                                   'setups': list(r['setups'])}


def exp_mm_refilter():
    cam = _cam()
    out = {}
    for rule in _mmb().MM_RULES:
        mm = _mmb()._existing_mm(cam, rule)
        if mm is None or rule == 'stock':
            continue
        out[rule] = {'filter': _safe(lambda: _mmb()._apply_occurrence_filter(mm, rule, None, None))}
        if rule == 'bspline_set':
            out[rule]['panel'] = _safe(lambda: _mmb()._apply_bspline_panel_filter(mm, None))
        if rule == 'frame':
            out[rule]['layout'] = _safe(lambda: _mmb()._populate_frame_geometry(mm, _design(), None))
        out[rule]['after'] = _mm_rec(mm)
    try:
        _design().rootComponent.activate() if False else None
    except Exception:
        pass
    return out


def exp_rebind():
    r = _reuse()
    if r is None:
        return {'reuse': None}
    setups = _sb().update_setups_in_place(_cam(), r, None)
    return {'setups': [_setup_rec(s) for s in setups]}


def exp_basefeatures():
    des = _design()
    out = []
    for occ in des.rootComponent.allOccurrences:
        comp = occ.component
        bfs = comp.features.baseFeatures
        rec = {'occ': occ.fullPathName, 'bodies': [b.name for b in comp.bRepBodies], 'baseFeatures': []}
        for i in range(bfs.count):
            bf = bfs.item(i)
            rec['baseFeatures'].append({'name': bf.name, 'bodies': [b.name for b in bf.bodies]})
        out.append(rec)
    return out


EXP.update({'reuse_found': exp_reuse_found, 'mm_refilter': exp_mm_refilter, 'rebind': exp_rebind,
            'basefeatures': exp_basefeatures})


def exp_inplace():
    """Swap the Stamped panel body IN PLACE (its base feature's updateBody) with geometry A's Stamped panel."""
    import tempfile
    des = _design()
    _ws('FusionSolidEnvironment')
    with open(os.path.join(D, 't5-shell-4x6-small.precut.json'), encoding='utf-8') as f:
        payload = json.load(f)
    st = next(v for v in payload['stepVariants'] if v['name'] == 'Stamped')
    p = os.path.join(tempfile.gettempdir(), 'claude_keepcam_swap.step')
    with open(p, 'w', encoding='utf-8') as f:
        f.write(st['stepText'])
    tmp = next((o for o in des.rootComponent.occurrences if o.component.name.startswith('claude-swap-tmp')), None)
    if tmp is None:
        tmp = des.rootComponent.occurrences.addNewComponent(adsk.core.Matrix3D.create())
        tmp.component.name = 'claude-swap-tmp'
        opts = app.importManager.createSTEPImportOptions(p)
        opts.isViewFit = False
        app.importManager.importToTarget(opts, tmp.component)
    new_panel = None
    for o in tmp.component.allOccurrences:
        for b in o.component.bRepBodies:
            if b.isSolid:
                new_panel = b
    stamped = next(o for o in des.rootComponent.allOccurrences if o.component.name == 'Stamped')
    old = next(b for b in stamped.component.bRepBodies if b.name == 'panel')
    vol0 = old.volume
    tok0 = old.entityToken
    bf = stamped.component.features.baseFeatures.item(0)
    try:
        tb = adsk.fusion.TemporaryBRepManager.get().copy(new_panel)
        bf.startEdit()
        inner = next(b for b in bf.bodies if b.name == 'panel')
        ok = bf.updateBody(inner, tb)
    finally:
        try:
            bf.finishEdit()
        except Exception:
            pass
        tmp.deleteMe()
    old2 = next(b for b in stamped.component.bRepBodies if b.name == 'panel')
    return {'updateBody': ok, 'vol_before_cm3': round(vol0, 3), 'vol_after_cm3': round(old2.volume, 3),
            'same_token': tok0 == old2.entityToken, 'old_valid': old.isValid}


EXP['inplace'] = exp_inplace


def exp_own_design_setup():
    """A setup of Fred's own bound straight to the DESIGN's Stamped panel (no MM), with a Face op."""
    cam = _cam()
    des = _design()
    body = None
    for o in des.rootComponent.allOccurrences:
        if o.component.name == 'Stamped':
            for b in o.bRepBodies:      # root-context proxy
                if b.name == 'panel' and b.isSolid:
                    body = b
    inp = cam.setups.createInput(adsk.cam.OperationTypes.MillingOperation)
    inp.models = [body]
    s = cam.setups.add(inp)
    s.name = 'claude own setup (design body)'
    lib = adsk.cam.CAMManager.get().libraryManager.toolLibraries
    tools = lib.toolLibraryAtURL(adsk.core.URL.create('systemlibraryroot://Samples/Milling Tools (Inch).json'))
    flat = next(tools.item(i) for i in range(tools.count) if tools.item(i).parameters.itemByName('tool_type').value.value == 'flat end mill')
    oi = s.operations.createInput('face')
    oi.tool = flat
    oi.displayName = 'claude own face (design setup)'
    s.operations.add(oi)
    return _setup_rec(s)


def exp_read_dead_setup():
    """What is still readable on a setup whose design-body model was deleted."""
    cam = _cam()
    s = next(cam.setups.item(i) for i in range(cam.setups.count) if cam.setups.item(i).name.startswith('claude own setup'))
    out = {'rec': _setup_rec(s)}
    try:
        p = s.parameters.itemByName('job_model')
        out['job_model'] = _safe(lambda: p.expression) if p else None
    except Exception as e:  # noqa: BLE001
        out['job_model'] = f'ERR {e}'
    return out


def exp_rebind_dead_setup():
    """Re-point the dead design-body setup at the new design Stamped panel (same path + name as before)."""
    cam = _cam()
    des = _design()
    s = next(cam.setups.item(i) for i in range(cam.setups.count) if cam.setups.item(i).name.startswith('claude own setup'))
    body = None
    for o in des.rootComponent.allOccurrences:
        if o.component.name == 'Stamped':
            for b in o.bRepBodies:
                if b.name == 'panel' and b.isSolid:
                    body = b
    coll = adsk.core.ObjectCollection.create()
    coll.add(body)
    s.models = coll
    return _setup_rec(s)


EXP.update({'own_design_setup': exp_own_design_setup, 'read_dead_setup': exp_read_dead_setup,
            'rebind_dead_setup': exp_rebind_dead_setup})


def exp_rebind_roles():
    """Role-based re-point (no whole-build requirement): every adopted declared setup -> its declared MM's bodies."""
    cam = _cam()
    adopted = _sb().adopted_setups(cam, None)
    out = []
    for spec in _sb().setup_specs(_design()):
        s = adopted.get(spec['name'])
        mm = _mmb()._existing_mm(cam, spec['mm_rule'])
        if s is None or mm is None:
            out.append({'spec': spec['name'], 'skipped': 'no setup' if s is None else 'no MM'})
            continue
        n = _sb()._rebind_models(s, mm, spec['name'], None, spec=spec)
        out.append({'spec': spec['name'], 'bound': n, 'rec': _setup_rec(s)})
    return out


def exp_clear_memory_lists():
    m = sys.modules['bspline_ui']
    m.last_imported_occurrences = []
    m.current_import_group = None
    return 'cleared'


EXP.update({'rebind_roles': exp_rebind_roles, 'clear_memory_lists': exp_clear_memory_lists})


def exp_own_mm_setup():
    """A setup of Fred's own bound to a body of the B-spline set MM (not one BUILD declared), with a Face op."""
    cam = _cam()
    mm = next(cam.manufacturingModels.item(i) for i in range(cam.manufacturingModels.count)
              if 'B-spline' in cam.manufacturingModels.item(i).name)
    body = next(b for b in _sb()._collect_bodies(mm) if b.isSolid)
    inp = cam.setups.createInput(adsk.cam.OperationTypes.MillingOperation)
    inp.models = [body]
    s = cam.setups.add(inp)
    s.name = 'claude own setup (MM body)'
    lib = adsk.cam.CAMManager.get().libraryManager.toolLibraries
    tools = lib.toolLibraryAtURL(adsk.core.URL.create('systemlibraryroot://Samples/Milling Tools (Inch).json'))
    flat = next(tools.item(i) for i in range(tools.count) if tools.item(i).parameters.itemByName('tool_type').value.value == 'flat end mill')
    oi = s.operations.createInput('face')
    oi.tool = flat
    oi.displayName = 'claude own face (MM setup)'
    s.operations.add(oi)
    return _setup_rec(s)


def exp_to_design():
    """Switch to the Design workspace (the next snap switches back: the Design -> Manufacture round trip)."""
    _ws('FusionSolidEnvironment')
    return {'workspace': app.userInterface.activeWorkspace.id}


def exp_select_ops():
    """Select every op so the browser expands to show them (for the screenshot)."""
    _ws('CAMEnvironment')
    cam = _cam()
    sel = app.userInterface.activeSelections
    sel.clear()
    n = 0
    for i in range(cam.setups.count):
        s = cam.setups.item(i)
        for j in range(s.allOperations.count):
            try:
                sel.add(s.allOperations.item(j))
                n += 1
            except Exception:
                pass
    return {'selected': n}


EXP.update({'own_mm_setup': exp_own_mm_setup, 'to_design': exp_to_design, 'select_ops': exp_select_ops})
