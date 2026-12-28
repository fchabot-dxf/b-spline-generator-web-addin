# frame-holds-shape live check: Send a real T1 frame payload (tools/repro/frame_holds_payloads.mjs) through
# fb_engine.send_frame on a synthetic flat panel (item40_send_frame_live.py's stand-in), then change ONLY
# widthIn / heightIn in Fusion and read the shape outline back, next to what the app lays at that size.
#
# Run inside Fusion via fusion_execute, one phase per call (a Send takes a while):
#   REPO = r'<checkout whose add-in code runs>'; PAYLOADS = r'<payloads_*.json>'; OUT = r'<results.jsonl>'
#   KEY = 't1_fresh_7x9'; VARIANT = 'before' | 'after'; PHASE = 'send' | ('size', W, H) | 'close'
#   exec(open(r'<repo>\tools\repro\fusion_frame_holds_live.py').read())
# The doc it opens is kept in sys.modules['__frame_holds_live'].docs[(KEY, VARIANT)] and closed by that handle only.
import sys, os, json, types, traceback, time
import adsk.core, adsk.fusion

app = adsk.core.Application.get()
FB = os.path.join(REPO, "bspline-frame-builder", "frame-builder")
BSG_DIR = os.path.join(REPO, "bspline-frame-builder", "b-spline-gen")
REPRO_DIR = os.path.join(REPO, "tools", "repro")
CM = 2.54

HOLD = sys.modules.get('__frame_holds_live')
if HOLD is None:
    HOLD = types.ModuleType('__frame_holds_live'); HOLD.docs = {}; sys.modules['__frame_holds_live'] = HOLD
case = json.load(open(PAYLOADS, encoding='utf-8'))[KEY]


def _row(row):
    row.update({'key': KEY, 'variant': VARIANT, 'repo': REPO, 'panel': 'parametric',
                't': time.strftime('%Y-%m-%d %H:%M:%S')})
    with open(OUT, 'a', encoding='utf-8') as f:
        f.write(json.dumps(row, default=str) + '\n')
    return row


def make_synthetic_panel(des, width_in, height_in):
    root = des.rootComponent
    occ1 = root.occurrences.addNewComponent(adsk.core.Matrix3D.create()); occ1.component.name = 'B-Spline Set'
    occ2 = occ1.component.occurrences.addNewComponent(adsk.core.Matrix3D.create()); occ2.component.name = 'Clean'
    comp = occ2.component
    sk = comp.sketches.add(comp.xYConstructionPlane)
    w, h = width_in * CM, height_in * CM
    lines = sk.sketchCurves.sketchLines.addTwoPointRectangle(adsk.core.Point3D.create(-w / 2, -h / 2, 0),
                                                             adsk.core.Point3D.create(w / 2, h / 2, 0))
    # the panel follows widthIn / heightIn too (a real Send's B-spline body is re-made at the new size; a literal
    # box would leave the bars' to-face extrudes without a face once the frame outgrows it): H / V sides, centred
    # on the origin, its width and height driven by the board parameters
    gc, sd = sk.geometricConstraints, sk.sketchDimensions
    ls = [lines.item(i) for i in range(lines.count)]
    horiz = lambda l: abs(l.startSketchPoint.geometry.y - l.endSketchPoint.geometry.y) < 1e-9
    for l in ls:
        (gc.addHorizontal if horiz(l) else gc.addVertical)(l)
    diag = sk.sketchCurves.sketchLines.addByTwoPoints(ls[0].startSketchPoint, ls[2].startSketchPoint)
    diag.isConstruction = True
    gc.addMidPoint(sk.originPoint, diag)
    O = adsk.fusion.DimensionOrientations
    hl = next(l for l in ls if horiz(l)); vl = next(l for l in ls if not horiz(l))
    sd.addDistanceDimension(hl.startSketchPoint, hl.endSketchPoint, O.HorizontalDimensionOrientation,
                            adsk.core.Point3D.create(0, h, 0)).parameter.expression = 'widthIn'
    sd.addDistanceDimension(vl.startSketchPoint, vl.endSketchPoint, O.VerticalDimensionOrientation,
                            adsk.core.Point3D.create(w, 0, 0)).parameter.expression = 'heightIn'
    ext = comp.features.extrudeFeatures
    inp = ext.createInput(sk.profiles.item(0), adsk.fusion.FeatureOperations.NewBodyFeatureOperation)
    inp.setDistanceExtent(False, adsk.core.ValueInput.createByReal(-1.5))
    ext.add(inp).bodies.item(0).name = 'panel'


def _attr(e):
    a = e.attributes.itemByName('FrameBuilder', 'ID')
    return a.value if a else None


def measure(des):
    """Every frame sketch's arcs (world centre / radius, inches) + the bars + timeline health."""
    if REPRO_DIR not in sys.path:
        sys.path.insert(0, REPRO_DIR)
    import timeline_health as th
    comps = [des.rootComponent] + [o.component for o in des.rootComponent.allOccurrences]
    sketches, outline = {}, {}
    for c in comps:
        for sk in c.sketches:
            arcs = []
            for a in sk.sketchCurves.sketchArcs:
                g = a.worldGeometry
                arcs.append({'id': _attr(a), 'r': round(a.radius / CM, 5), 'cx': round(g.center.x / CM, 5),
                             'cy': round(g.center.y / CM, 5), 'sweep': round(abs(a.geometry.endAngle - a.geometry.startAngle) * 57.29578, 2),
                             'construction': a.isConstruction})
            sketches[sk.name] = {'arcs': len(arcs), 'min_r': min([x['r'] for x in arcs], default=None),
                                 'max_sweep': max([x['sweep'] for x in arcs], default=None),
                                 'fully_constrained': sk.isFullyConstrained}
            if '2_shape_outline' in sk.name:
                outline = {x['id']: x for x in arcs if x['id'] and x['id'].startswith('arc_')}
                dims = {}
                for d in sk.sketchDimensions:
                    try:
                        dims[d.parameter.name] = round(d.parameter.value / CM, 5)
                    except Exception:
                        pass
                sketches[sk.name]['dims'] = dims
    bars = {b.name: round(b.volume / CM ** 3, 4) for o in des.rootComponent.allOccurrences for b in o.bRepBodies
            if b.name.startswith('frame_')}
    up = des.userParameters
    params = {n: round(up.itemByName(n).value / CM, 5) for n in ('widthIn', 'heightIn', 'boundingboxoffset') if up.itemByName(n)}
    return {'params': params, 'outline': outline, 'sketches': sketches, 'bars': bars,
            'timeline_healthy': th.is_timeline_healthy(des.timeline),
            'timeline_unhealthy': [] if th.is_timeline_healthy(des.timeline) else th.unhealthy_names(des.timeline)}


def vs_app(m, W, H):
    """The outline's arcs next to what the app lays at W x H (same primitive -> id map as FRAME_SEED_MAP)."""
    lays = case['lays'].get('%gx%g' % (W, H))
    if not lays:
        return None
    PRIM = {'arc_shoulder_R': 1, 'arc_waist_R': 2, 'arc_hip_R': 3, 'arc_hip_L': 7, 'arc_waist_L': 8, 'arc_shoulder_L': 9}
    out, worst = {}, 0.0
    for aid, i in PRIM.items():
        p = next(q for q in lays if q['i'] == i); f = m['outline'].get(aid)
        if not f:
            out[aid] = 'missing'; worst = float('inf'); continue
        d = {'dr': round(f['r'] - p['r'], 5), 'dcx': round(f['cx'] - p['cx'], 5), 'dcy': round(f['cy'] - p['cy'], 5),
             'app_r': round(p['r'], 5), 'fusion_r': f['r']}
        worst = max(worst, abs(d['dr']), abs(d['dcx']), abs(d['dcy']))
        out[aid] = d
    return {'arcs': out, 'worst_in': round(worst, 5)}


mod_keys = lambda: [m for m in list(sys.modules) if m in ('fb_engine', 'fb_shared', 'fb_utils', 'template_loader')
                    or m.startswith(('fb_engine.', 'fb_shared.', 'fb_utils.', 'sketches', 'template_'))]
if PHASE == 'send':
    saved_mods = {m: sys.modules[m] for m in mod_keys()}
    saved_path = list(sys.path)
    doc = None
    try:
        for m in list(saved_mods):
            del sys.modules[m]
        sys.path.insert(0, FB); sys.path.insert(0, os.path.dirname(FB)); sys.path.insert(0, BSG_DIR)
        import importlib.util
        spec = importlib.util.spec_from_file_location('bsg_frame_holds_live', os.path.join(BSG_DIR, 'b-spline-gen.py'))
        bsg = importlib.util.module_from_spec(spec); sys.modules['bsg_frame_holds_live'] = bsg
        spec.loader.exec_module(bsg)
        from fb_engine import frame_engine as fe, send_frame as fb_send, solid_coordinator
        from fb_engine.template_resolver import resolve_template
        from fb_utils.fb_logger import DebugLogger
        import fb_engine
        assert os.path.normcase(fb_engine.__file__).startswith(os.path.normcase(FB)), fb_engine.__file__
        W, H = case['W'], case['H']
        doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
        HOLD.docs[(KEY, VARIANT)] = doc
        des = adsk.fusion.Design.cast(app.activeProduct)
        des.userParameters.add('claude_frame_holds_fp', adsk.core.ValueInput.createByReal(1.0), '', 'claude frame-holds live ' + KEY)
        for name, val in (('widthIn', W), ('heightIn', H)):
            des.userParameters.add(name, adsk.core.ValueInput.createByString('%s in' % val), 'in', 'board size (frame-holds live)')
        make_synthetic_panel(des, W, H)
        t0 = time.time()
        res = fb_send.send_frame(des, case['payload'], lambda: bsg._find_bspline_core_body(des, None),
                                 DebugLogger(bsg._frame_builder_dir()), resolve_template=resolve_template,
                                 build_sketch=fe.build_sketch_logic_v3, build_solid=solid_coordinator.build_solid_logic_v3)
        m = measure(des)
        print(json.dumps(_row({'phase': 'send', 'board': [W, H], 'ok': res.get('ok'), 'error': res.get('error'),
                               'seeds': res.get('seeds'), 'send_s': round(time.time() - t0, 1), 'm': m,
                               'vs_app': vs_app(m, W, H)}), default=str)[:1500])
    except Exception:
        _row({'phase': 'send', 'CRASH': traceback.format_exc()[-2500:]})
        print('CRASH', traceback.format_exc()[-2500:])
    finally:
        for m_ in mod_keys():
            del sys.modules[m_]
        sys.modules.update(saved_mods)
        sys.path[:] = saved_path
elif PHASE == 'close':
    doc = HOLD.docs.pop((KEY, VARIANT), None)
    if doc and doc.isValid:
        des = adsk.fusion.Design.cast(doc.products.itemByProductType('DesignProductType'))
        assert des.userParameters.itemByName('claude_frame_holds_fp') is not None, 'not my doc'
        doc.close(False)
        print('closed', KEY, VARIANT)
    else:
        print('no doc', KEY, VARIANT)
else:
    _, W, H = PHASE
    doc = HOLD.docs[(KEY, VARIANT)]
    doc.activate()
    des = adsk.fusion.Design.cast(doc.products.itemByProductType('DesignProductType'))
    up = des.userParameters
    t0 = time.time()
    if abs(up.itemByName('widthIn').value / CM - W) > 1e-9:
        up.itemByName('widthIn').expression = '%s in' % W
    if abs(up.itemByName('heightIn').value / CM - H) > 1e-9:
        up.itemByName('heightIn').expression = '%s in' % H
    m = measure(des)
    shot = None
    if globals().get('SHOTS'):
        vp = app.activeViewport; cam = vp.camera
        cam.viewOrientation = adsk.core.ViewOrientations.BottomViewOrientation; cam.isFitView = True
        vp.camera = cam; vp.refresh()
        shot = os.path.join(SHOTS, '%s_%s_%gx%g.png' % (KEY, VARIANT, W, H))
        vp.saveAsImageFile(shot, 1400, 1000)
    print(json.dumps(_row({'phase': 'size', 'shot': shot, 'board': [W, H], 'edit_s': round(time.time() - t0, 1), 'm': m,
                           'vs_app': vs_app(m, W, H)}), default=str)[:2500])
