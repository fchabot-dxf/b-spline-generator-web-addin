"""send-keep-cam STEP 1 probe: what a replace-Send does to a CAM build, and which API path keeps it.
One phase per fusion_execute call (strictly serial). Globals set before exec: KC_DIR, PHASE, and per phase:
  open                                   -> a new scratch document (our ONE handle, kept in sys.modules['claude_keepcam'])
  send   CASE, TARGET, BOARD_ID          -> the deployed add-in's real _handle_generate on <KC_DIR>/<CASE>.precut.json
  cam                                    -> CAM-builder BUILD (no templates, no machine) + two ops of "Fred's own"
  gen                                    -> generate every op (async futures kept on the holder)
  snap   LABEL [MANUFACTURE=True]        -> setups / ops / MMs / models, written to probe.jsonl
  exp    EXP                             -> the re-point experiments
  close                                  -> close our own handle only
"""
import json
import os
import sys
import time
import types
import traceback

import adsk.core
import adsk.fusion
import adsk.cam

app = adsk.core.Application.get()
D = globals()['KC_DIR']
PHASE = globals()['PHASE']
RES = os.path.join(D, 'probe.jsonl')
h = sys.modules.get('claude_keepcam')
if h is None:
    h = types.ModuleType('claude_keepcam')
    h.doc, h.futures, h.tag = None, [], ''
    sys.modules['claude_keepcam'] = h


def _w(rec):
    rec['t'] = time.strftime('%H:%M:%S')
    with open(RES, 'a', encoding='utf-8') as f:
        f.write(json.dumps(rec, default=str) + '\n')
    return rec


def _doc():
    if h.doc is None or not h.doc.isValid:
        raise RuntimeError('no scratch doc: PHASE open first')
    if app.activeDocument != h.doc:
        h.doc.activate()
    return h.doc


def _design():
    return adsk.fusion.Design.cast(_doc().products.itemByProductType('DesignProductType'))


def _cam():
    try:
        p = _doc().products.itemByProductType('CAMProductType')
    except Exception:
        return None
    return adsk.cam.CAM.cast(p) if p else None


def _ws(id_):
    ws = app.userInterface.workspaces.itemById(id_)
    if ws and not ws.isActive:
        ws.activate()


def _bsg():
    return globals().get('BSG') or sys.modules['bspline_ui']


def _sb():
    return _bsg()._cam_coordinator().setup_builder


def _safe(fn, default=None):
    try:
        return fn()
    except Exception as e:  # noqa: BLE001
        return f'ERR {type(e).__name__}: {str(e)[:120]}'


def _model_rec(m):
    return {'type': _safe(lambda: m.objectType.split('::')[-1]), 'name': _safe(lambda: m.name),
            'valid': _safe(lambda: m.isValid), 'path': _safe(lambda: _sb().model_path(m)),
            'tok': _safe(lambda: m.entityToken[-16:])}


def _op_rec(op):
    return {'name': _safe(lambda: op.name), 'valid': _safe(lambda: op.isValid), 'strategy': _safe(lambda: op.strategy),
            'hasTP': _safe(lambda: op.hasToolpath), 'tpValid': _safe(lambda: op.isToolpathValid),
            'state': _safe(lambda: op.operationState), 'err': _safe(lambda: op.hasError), 'warn': _safe(lambda: op.hasWarning),
            'outdated': _safe(lambda: op.isOutdated) if hasattr(op, 'isOutdated') else None,
            'gen': _safe(lambda: op.isGenerating)}


def _setup_rec(s):
    try:
        models = [_model_rec(s.models.item(i)) for i in range(s.models.count)]
    except Exception as e:  # noqa: BLE001
        models = f'ERR {type(e).__name__}: {str(e)[:120]}'
    ops = []
    try:
        for i in range(s.allOperations.count):
            ops.append(_op_rec(s.allOperations.item(i)))
    except Exception as e:  # noqa: BLE001
        ops = f'ERR {e}'
    return {'name': _safe(lambda: s.name), 'valid': _safe(lambda: s.isValid), 'models': models, 'ops': ops,
            'stockMode': _safe(lambda: s.stockMode)}


def _occ_tree(comp, depth=0, out=None):
    out = [] if out is None else out
    for o in comp.occurrences:
        out.append('  ' * depth + f"{o.name} [{','.join(b.name + ('' if b.isSolid else '(s)') for b in o.component.bRepBodies)}]")
        if depth < 4:
            _occ_tree(o.component, depth + 1, out)
    return out


def _mm_rec(mm):
    rec = {'name': _safe(lambda: mm.name), 'valid': _safe(lambda: mm.isValid)}
    rec['tree'] = _safe(lambda: _occ_tree(mm.occurrence.component))
    rec['bodies'] = _safe(lambda: [(b.name, _sb().model_path(b) if b.assemblyContext else None, b.isSolid)
                                   for b in _sb()._collect_bodies(mm)])
    try:
        tl = mm.occurrence.component.parentDesign.timeline
        rec['mm_timeline'] = [(tl.item(i).name, _safe(lambda i=i: tl.item(i).healthState),
                               _safe(lambda i=i: tl.item(i).errorOrWarningMessage)) for i in range(tl.count)]
    except Exception as e:  # noqa: BLE001
        rec['mm_timeline'] = f'ERR {e}'
    return rec


def phase_open():
    if h.doc is not None and h.doc.isValid:
        return {'open': 'already'}
    h.doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
    h.doc.attributes.add('claude', 'scratch', 'send-keep-cam probe ' + h.tag)
    return _w({'phase': 'open', 'doc': h.doc.name, 'tag': h.tag})


def phase_send(case, target, board_id):
    _doc()
    with open(os.path.join(D, f'{case}.precut.json'), encoding='utf-8') as f:
        payload = json.load(f)
    payload['target'] = target
    if board_id:
        payload['board'] = {'id': board_id, 'name': 'claude-keep-' + board_id}
    t = time.time()
    err = None
    try:
        _bsg().PaletteHTMLEventHandler()._handle_generate(payload)
    except Exception as e:  # noqa: BLE001
        err = f'{type(e).__name__}: {e}'
    des = _design()
    return _w({'phase': 'send', 'case': case, 'target': target, 'board': board_id, 's': round(time.time() - t, 1),
               'err': err, 'tree': _occ_tree(des.rootComponent)})


def phase_cam():
    _doc()
    coord = _bsg()._cam_coordinator()
    t = time.time()
    rep = coord.run(classifier=lambda b: 'unknown', logger=None, mode='bspline', skip_templates=True, skip_machine=True)
    cam = _cam()
    # "Fred's own" operations with a sample-library tool: a Face in B-spline Top, a 3D Parallel in B-spline Back
    lib = adsk.cam.CAMManager.get().libraryManager.toolLibraries
    url = adsk.core.URL.create('systemlibraryroot://Samples/Milling Tools (Inch).json')
    tools = lib.toolLibraryAtURL(url)
    flat = None
    for i in range(tools.count):
        tl = tools.item(i)
        if tl.parameters.itemByName('tool_type').value.value == 'flat end mill':
            flat = tl
            break
    made = []
    for sname, strategy, oname in (('B-spline Top', 'face', 'claude own face'), ('B-spline Back', 'parallel', 'claude own parallel')):
        s = next(cam.setups.item(i) for i in range(cam.setups.count) if cam.setups.item(i).name == sname)
        inp = s.operations.createInput(strategy)
        inp.tool = flat
        inp.displayName = oname
        op = s.operations.add(inp)
        made.append(_safe(lambda: op.name))
    return _w({'phase': 'cam', 's': round(time.time() - t, 1), 'report_ok': rep.get('ok'), 'reused': rep.get('reused'),
               'errors': rep.get('errors'), 'own_ops': made, 'tool': _safe(lambda: flat.description)})


def phase_gen():
    cam = _cam()
    h.futures = []
    for i in range(cam.setups.count):
        s = cam.setups.item(i)
        if s.allOperations.count:
            h.futures.append((s.name, cam.generateToolpath(s)))
    return _w({'phase': 'gen', 'started': [n for n, _ in h.futures]})


def phase_poll():
    return {'done': [(n, _safe(lambda f=f: f.isGenerationCompleted)) for n, f in h.futures]}


def phase_snap(label, manufacture=True):
    if manufacture:
        _ws('CAMEnvironment')
    cam = _cam()
    des = _design()
    rec = {'phase': 'snap', 'label': label, 'workspace': app.userInterface.activeWorkspace.id,
           'tree': _occ_tree(des.rootComponent)}
    if cam is None:
        rec['cam'] = None
    else:
        rec['setups'] = [_setup_rec(cam.setups.item(i)) for i in range(cam.setups.count)]
        rec['mms'] = [_mm_rec(cam.manufacturingModels.item(i)) for i in range(cam.manufacturingModels.count)]
    return _w(rec)


EXP = {}


def phase_exp(name):
    t = time.time()
    try:
        out = EXP[name]()
    except Exception as e:  # noqa: BLE001
        out = {'raised': f'{type(e).__name__}: {e}', 'tb': traceback.format_exc()[-800:]}
    return _w({'phase': 'exp', 'exp': name, 's': round(time.time() - t, 1), 'out': out})


def phase_close():
    if h.doc is not None and h.doc.isValid:
        _ws('FusionSolidEnvironment')
        name = h.doc.name
        ok = h.doc.attributes.itemByName('claude', 'scratch') is not None
        if not ok:
            return {'refused': 'the held doc has no claude scratch attribute'}
        h.doc.close(False)
        h.doc = None
        return _w({'phase': 'close', 'closed': name})
    return {'closed': None}


extra = globals().get('KC_EXTRA')
if extra:
    exec(open(extra, encoding='utf-8').read())   # experiments file: fills EXP

if PHASE == 'open':
    h.tag = globals().get('TAG', '')
    result = phase_open()
elif PHASE == 'send':
    result = phase_send(CASE, TARGET, globals().get('BOARD_ID', ''))
elif PHASE == 'cam':
    result = phase_cam()
elif PHASE == 'gen':
    result = phase_gen()
elif PHASE == 'poll':
    result = phase_poll()
elif PHASE == 'snap':
    result = phase_snap(LABEL, globals().get('MANUFACTURE', True))
elif PHASE == 'exp':
    result = phase_exp(EXP_NAME)
elif PHASE == 'close':
    result = phase_close()
print(json.dumps(result, default=str)[:6000])
