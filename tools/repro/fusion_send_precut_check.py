"""
Send to Fusion, pre-cut vs the add-in's own cut (Fred 2026-12-26: "better to cut before"; "Just single it out").

Runs the DEPLOYED add-in's real Send (b-spline-gen PaletteHTMLEventHandler._handle_generate: the STEP import, then the
frame) on sample payloads, the old path (uncut STEPs, no flag: the add-in cuts) and the pre-cut path (STEPs cut to the
frame, `bodiesPreCut`: the add-in skips its trim / window cut), in ONE scratch document that also holds a body "Fred
imported himself" (foreign.step, shown, overlapping every panel and its trim region). Reports, per run: time and
Fusion private memory (PrivateUsage = .NET PrivateMemorySize64) before / after every Send stage, every frame step
(sketch build, solid build) and every frame extrude (each bar, the TRIM_CUT / WINDOW_CUT "CUT THROUGH"), the frame
result, and every body (B-Spline Set, the frame, the foreign one): isSolid, shown, volume, faces, bbox.
`report` then compares old vs pre-cut per case (each body's volume / faces / bbox) and proves the foreign body is
untouched (volume and face count as imported) on BOTH paths.

0. Deploy THIS branch's add-in first (its fb_engine has frame_pre_cut.py + cut_scope.py; a pre-cut run is refused
   without them -- an old add-in would cut the cut body again). Make the samples (no Fusion):
       node tools/repro/fusion_send_precut_samples.mjs <dir>     [--cases=a,b] [--owner-grid=369x551]
   Cases: owner-t5-shell-4x6 (template_5, 4 x 6, 369 x 551: two ~40 MB STEPs, Fred's shop case), t5-shell-4x6-small,
   t1-lip-window-4x6 (lip + inset window), t20-flat-barsoff-4x6 (Back flat, Bars off), t14-up-4x6 (Thicken up).
1. In fusion_execute (one call per phase; never in parallel; the shared Fusion lock held):
       PRECUT_DIR = r'<dir>'; PHASE = 'open';  exec(open(r'<repo>\\tools\\repro\\fusion_send_precut_check.py').read())
       PHASE = 'run'; CASE = 't5-shell-4x6-small'; SEND_PATH = 'precut'; exec(...)   (then SEND_PATH = 'old')
       PHASE = 'small'; exec(...)      every small case, pre-cut then old (several minutes in one call)
       PHASE = 'report'; exec(...)     the comparison table (also written to <dir>\\report.json)
       PHASE = 'close'; exec(...)      closes ONLY the scratch document this script opened (its own handle)
   Run the owner case alone, SEND_PATH 'precut' first; its 'old' path took >4.5 min at ~47 GB on the shop PC -- every run
   is refused when Fusion's private memory is already over MEM_STOP_GB (default 10, set it before exec to change).
   Results append to <dir>\\results.jsonl (one line per run); `result` holds the last run / the report.
Both paths run on the deployed (this branch's) add-in, the foreign body shown: 'old' is its old-payload path (the add-in
cuts, scoped to the Send's own bodies by fb_engine/cut_scope.py), 'precut' skips the cut. Expected: the shown panel
(Stamped) matches; the hidden Clean panel and the surfaces arrive cut on 'precut' (the old automated cut skipped hidden
bodies); the foreign body untouched on both.
"""
import importlib
import json
import os
import sys
import time
import types

import adsk.core
import adsk.fusion

CM_PER_IN = 2.54
D = globals().get('PRECUT_DIR')
assert D, 'set PRECUT_DIR to the samples folder (tools/repro/fusion_send_precut_samples.mjs)'
PHASE = globals().get('PHASE', 'report')
MEM_STOP_GB = float(globals().get('MEM_STOP_GB', 10))
RESULTS = os.path.join(D, 'results.jsonl')
SMALL = ('t5-shell-4x6-small', 't1-lip-window-4x6', 't20-flat-barsoff-4x6', 't14-up-4x6')
FOREIGN_NAME = 'Fred import'
app = adsk.core.Application.get()
h = sys.modules.get('claude_precut_check')
if h is None:
    h = types.ModuleType('claude_precut_check')
    h.doc = None
    sys.modules['claude_precut_check'] = h


# ---------------------------------------------------------------- measurement helpers
def private_gb():
    """Fusion's private memory in GB (the add-in's own reader when loaded, else the same PrivateUsage call)."""
    try:
        return round(importlib.import_module('fb_shared.fusion_memory').private_gb(), 3)
    except Exception:
        pass
    import ctypes
    from ctypes import wintypes

    class PMC(ctypes.Structure):
        _fields_ = [('cb', wintypes.DWORD), ('PageFaultCount', wintypes.DWORD), ('PeakWorkingSetSize', ctypes.c_size_t),
                    ('WorkingSetSize', ctypes.c_size_t), ('QuotaPeakPagedPoolUsage', ctypes.c_size_t),
                    ('QuotaPagedPoolUsage', ctypes.c_size_t), ('QuotaPeakNonPagedPoolUsage', ctypes.c_size_t),
                    ('QuotaNonPagedPoolUsage', ctypes.c_size_t), ('PagefileUsage', ctypes.c_size_t),
                    ('PeakPagefileUsage', ctypes.c_size_t), ('PrivateUsage', ctypes.c_size_t)]
    c = PMC()
    c.cb = ctypes.sizeof(PMC)
    k = ctypes.WinDLL('kernel32')
    k.GetCurrentProcess.restype = wintypes.HANDLE
    ctypes.WinDLL('psapi').GetProcessMemoryInfo(k.GetCurrentProcess(), ctypes.byref(c), c.cb)
    return round(c.PrivateUsage / 2 ** 30, 3)


def _edge_bbox_in(body):
    """The box of the body's edges, each sampled (Fusion's boundingBox can be the untrimmed surfaces' box)."""
    lo, hi = [float('inf')] * 3, [float('-inf')] * 3
    for e in body.edges:
        ev = e.evaluator
        ok, t0, t1 = ev.getParameterExtents()
        if not ok:
            continue
        try:  # a degenerate / seam edge can refuse the sampled parameters (RuntimeError 3): use its own box then
            ok, pts = ev.getPointsAtParameters([t0 + (t1 - t0) * k / 48.0 for k in range(49)])
        except RuntimeError:
            bb = e.boundingBox
            ok, pts = True, [bb.minPoint, bb.maxPoint]
        for p in (pts if ok else []):
            for i, v in enumerate((p.x, p.y, p.z)):
                lo[i], hi[i] = min(lo[i], v / CM_PER_IN), max(hi[i], v / CM_PER_IN)
    return {'lo': [round(v, 4) for v in lo], 'hi': [round(v, 4) for v in hi]}


def _body_rec(group, body):
    occ = body.assemblyContext
    try:  # a surface body (or a body the kernel can't integrate) raises InternalValidationError: record it, don't stop
        vol = round(body.volume / CM_PER_IN ** 3, 5)
    except RuntimeError as e:
        vol = f'error: {str(e)[:60]}'
    return {'group': group, 'path': occ.fullPathName if occ else '', 'name': body.name, 'isSolid': body.isSolid,
            'shown': bool(body.isVisible), 'faces': body.faces.count, 'volume_in3': vol,
            'bbox_in': _edge_bbox_in(body)}


def _occ_bodies(occ):
    out = list(occ.bRepBodies)
    for c in occ.childOccurrences:
        out.extend(_occ_bodies(c))
    return out


def measure(design):
    """Every body of the Send's B-Spline Set, of the frame(s), and the foreign import, plus the frame's cut features."""
    root = design.rootComponent
    recs, cuts, sketches = [], [], 0
    for occ in root.occurrences:
        name = occ.component.name
        if name.startswith('B-Spline Set'):
            recs.extend(_body_rec('send', b) for b in _occ_bodies(occ))
        elif name == FOREIGN_NAME:
            recs.extend(_body_rec('foreign', b) for b in _occ_bodies(occ))
    for a in design.findAttributes('FrameBuilder', 'ComponentType') or []:
        if a.value == 'Frame' and a.parent is not None:
            comp = a.parent
            sketches += comp.sketches.count
            for occ in root.allOccurrencesByComponent(comp):
                recs.extend(_body_rec('frame', b) for b in occ.bRepBodies)
    for a in design.findAttributes('FrameBuilder', 'FrameComponent') or []:
        f = a.parent
        if f is not None and any(t in (f.name or '') for t in ('TRIM_CUT', 'WINDOW_CUT')):
            cuts.append({'feature': f.name, 'in': f.parentComponent.name, 'health': str(getattr(f, 'healthState', ''))})
    return {'bodies': recs, 'cut_features': cuts, 'frame_sketches': sketches}


# ---------------------------------------------------------------- instrumentation (restored after every run)
class _Probe:
    def __init__(self):
        self.t0 = time.time()
        self.steps, self.stages, self.extrudes, self.frame_result, self._undo = [], [], [], None, []

    def _rec(self, into, label, fn, *a, **k):
        m0, t = private_gb(), time.time()
        try:
            out = fn(*a, **k)
            return out
        finally:
            into.append({'step': label, 's': round(time.time() - t, 2), 'mem_before_gb': m0, 'mem_after_gb': private_gb()})

    def patch(self, obj, name, make):
        orig = getattr(obj, name)
        setattr(obj, name, make(orig))
        self._undo.append((obj, name, orig))

    def install(self, ui):
        probe = self

        def timed(orig):
            def w(step, fn, *a, **k):
                out = probe._rec(probe.steps, step, orig, step, fn, *a, **k)
                if step == 'frame':
                    probe.frame_result = out
                return out
            return w

        def staged(orig):
            def w(stage_id, is_preview=False):
                probe.stages.append({'stage': stage_id, 't_s': round(time.time() - probe.t0, 2), 'mem_gb': private_gb()})
                return orig(stage_id, is_preview)
            return w
        self.patch(ui, '_send_timed', timed)
        self.patch(ui, '_send_stage', staged)
        fe = getattr(ui, 'frame_engine', None)
        if fe is not None and hasattr(fe, 'build_sketch_logic_v3'):
            self.patch(fe, 'build_sketch_logic_v3', lambda o: lambda *a, **k: probe._rec(probe.steps, 'frame: sketch build', o, *a, **k))
        sc = sys.modules.get('fb_engine.solid_coordinator')
        if sc is not None:
            self.patch(sc, 'build_solid_logic_v3', lambda o: lambda *a, **k: probe._rec(probe.steps, 'frame: solid build', o, *a, **k))
        ee = sys.modules.get('fb_engine.extrusion_engine')
        if ee is not None:
            def one(o):
                def w(self_, extrudes, prof, plan, i, *a, **k):
                    label = f"extrude {plan.get('kind')} {plan.get('order')} {plan.get('name') or ''}".strip()
                    return probe._rec(probe.extrudes, label, o, self_, extrudes, prof, plan, i, *a, **k)
                return w
            self.patch(ee.ExtrusionEngine, '_extrude_one_profile', one)

    def uninstall(self):
        for obj, name, orig in reversed(self._undo):
            setattr(obj, name, orig)
        self._undo = []


# ---------------------------------------------------------------- phases
def _addin_has_precut():
    ui = sys.modules.get('bspline_ui')
    if ui is None:
        return None
    fb = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(ui.__file__))), 'frame-builder', 'fb_engine')
    return all(os.path.exists(os.path.join(fb, f)) for f in ('frame_pre_cut.py', 'cut_scope.py'))


def _design():
    if h.doc is None or not h.doc.isValid:
        raise RuntimeError("no scratch document: run PHASE = 'open' first")
    if app.activeDocument != h.doc:
        h.doc.activate()
    return adsk.fusion.Design.cast(h.doc.products.itemByProductType('DesignProductType'))


def phase_open():
    if h.doc is not None and h.doc.isValid:
        return {'open': 'already', 'foreign': h.foreign}
    h.doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)  # our ONE scratch handle
    h.doc.attributes.add('claude', 'scratch', 'fusion-send-precut-check')
    des = adsk.fusion.Design.cast(h.doc.products.itemByProductType('DesignProductType'))
    target = des.rootComponent.occurrences.addNewComponent(adsk.core.Matrix3D.create())
    target.component.name = FOREIGN_NAME
    opts = app.importManager.createSTEPImportOptions(os.path.join(D, 'foreign.step'))
    opts.isViewFit = False
    app.importManager.importToTarget(opts, target.component)
    h.foreign = [r for r in measure(des)['bodies'] if r['group'] == 'foreign']
    with open(os.path.join(D, 'foreign_baseline.json'), 'w', encoding='utf-8') as f:
        json.dump(h.foreign, f)
    return {'open': 'new', 'foreign': h.foreign, 'addin_has_precut': _addin_has_precut(), 'mem_gb': private_gb()}


def phase_run(case, path):
    des = _design()
    rec = {'case': case, 'path': path, 'addin_has_precut': _addin_has_precut()}
    if path == 'precut' and not rec['addin_has_precut']:
        rec['refused'] = 'the deployed add-in has no fb_engine/frame_pre_cut.py: deploy this branch first'
        return rec
    m = private_gb()
    if m > MEM_STOP_GB:
        rec['refused'] = f'Fusion private memory {m} GB > MEM_STOP_GB {MEM_STOP_GB}: restart Fusion first'
        return rec
    with open(os.path.join(D, f'{case}.{path}.json'), 'r', encoding='utf-8') as f:
        payload = json.load(f)
    rec['bodiesPreCut'] = bool((payload.get('frame') or {}).get('bodiesPreCut'))
    ui = sys.modules['bspline_ui']
    probe = _Probe()
    probe.install(ui)
    rec['mem_before_gb'] = private_gb()
    t = time.time()
    try:
        ui.PaletteHTMLEventHandler()._handle_generate(payload)
    except Exception as e:  # noqa: BLE001 -- reported
        rec['error'] = f'{type(e).__name__}: {e}'
    finally:
        probe.uninstall()
    rec['total_s'] = round(time.time() - t, 2)
    rec['mem_after_gb'] = private_gb()
    rec['stages'], rec['steps'], rec['extrudes'] = probe.stages, probe.steps, probe.extrudes
    fr = probe.frame_result or {}
    rec['frame_result'] = {k: fr.get(k) for k in ('ok', 'error', 'frame', 'failed')}
    rec.update(measure(des))
    with open(RESULTS, 'a', encoding='utf-8') as f:
        f.write(json.dumps(rec) + '\n')
    return rec


def _key(r):
    """('send', 'Clean' / 'Stamped', body) / ('frame', '', bar) / ('foreign', '', body): stable across re-Sends."""
    comp = r['path'].split('+')[-1].split(':')[0] if r['group'] == 'send' else ''
    return (r['group'], comp, r['name'])


def phase_report():
    runs = {}
    for line in open(RESULTS, encoding='utf-8'):
        if line.strip():
            r = json.loads(line)
            if 'refused' not in r:
                runs[(r['case'], r['path'])] = r  # the last run of each wins
    with open(os.path.join(D, 'foreign_baseline.json'), encoding='utf-8') as f:
        foreign0 = {r['name']: r for r in json.load(f)}  # as imported, before any Send
    out = []
    for case in sorted({c for c, _ in runs}):
        row = {'case': case}
        for path in ('old', 'precut'):
            r = runs.get((case, path))
            if not r:
                continue
            frame_s = next((s['s'] for s in r['steps'] if s['step'] == 'frame'), None)
            cut_s = sum(e['s'] for e in r['extrudes'] if 'SURROUND' in e['step'])
            peak = max([r['mem_after_gb']] + [s['mem_after_gb'] for s in r['steps'] + r['extrudes']])
            fg = [b for b in r['bodies'] if b['group'] == 'foreign']
            row[path] = {'total_s': r['total_s'], 'frame_s': frame_s, 'cut_through_s': round(cut_s, 2), 'peak_mem_gb': peak,
                         'frame_ok': r['frame_result'].get('ok'), 'frame_error': r['frame_result'].get('error'),
                         'cut_features': [c['feature'] for c in r['cut_features']], 'frame_sketches': r['frame_sketches'],
                         'foreign_untouched': bool(fg) and all(
                             b['name'] in foreign0 and isinstance(b['volume_in3'], (int, float)) and abs(b['volume_in3'] - foreign0[b['name']]['volume_in3']) < 1e-4
                             and b['faces'] == foreign0[b['name']]['faces'] for b in fg)}
        if 'old' in row and 'precut' in row:
            old = {_key(b): b for b in runs[(case, 'old')]['bodies']}
            new = {_key(b): b for b in runs[(case, 'precut')]['bodies']}
            diffs = []
            for k in sorted(set(old) | set(new)):
                a, b = old.get(k), new.get(k)
                if a is None or b is None:
                    diffs.append({'body': '/'.join(k), 'only_in': 'old' if b is None else 'precut'})
                    continue
                num = all(isinstance(x['volume_in3'], (int, float)) for x in (a, b))
                dv = round(b['volume_in3'] - a['volume_in3'], 5) if num else None
                db = max(abs(b['bbox_in'][s][i] - a['bbox_in'][s][i]) for s in ('lo', 'hi') for i in range(3))
                diffs.append({'body': '/'.join(k), 'shown': [a['shown'], b['shown']], 'isSolid': [a['isSolid'], b['isSolid']],
                              'volume_in3': [a['volume_in3'], b['volume_in3']], 'dV': dv,
                              'dV_pct': round(100 * dv / a['volume_in3'], 4) if num and a['volume_in3'] else None,
                              'faces': [a['faces'], b['faces']], 'bbox_max_delta_in': round(db, 4)})
            row['bodies_old_vs_precut'] = diffs
        out.append(row)
    with open(os.path.join(D, 'report.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=1)
    return out


def phase_close():
    if h.doc is not None and h.doc.isValid:
        h.doc.close(False)  # only our own handle, never by name or count
    h.doc = None
    sys.modules.pop('claude_precut_check', None)
    return {'closed': True}


if PHASE == 'open':
    result = phase_open()
elif PHASE == 'run':
    result = phase_run(globals()['CASE'], globals().get('SEND_PATH', 'precut'))
elif PHASE == 'small':
    result = []
    for _case in SMALL:
        for _path in ('precut', 'old'):
            _r = phase_run(_case, _path)
            result.append({k: _r.get(k) for k in ('case', 'path', 'total_s', 'refused', 'error', 'frame_result')})
elif PHASE == 'report':
    result = phase_report()
elif PHASE == 'close':
    result = phase_close()
else:
    raise ValueError(f'unknown PHASE {PHASE!r}')
print(json.dumps(result, default=str)[:20000])
