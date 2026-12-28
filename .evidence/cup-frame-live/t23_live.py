# T23 Goblet live check (run inside Fusion via fusion_execute, one case per call):
#   CASE='goblet'; exec(open(r'<this file>').read())
# Builds the real Send path (fb_engine.send_frame with the deployed add-in's build_sketch / build_solid) on a declared
# 9x12x0.75 core box in ONE new scratch doc, measures every frame body, saves shots, closes the doc by its own handle.
import json, math, os, sys, time
import adsk.core, adsk.fusion

EV = r'D:\APPS\b-spline-generator-web-addin-wt\cup-frame\.evidence\cup-frame-live'
CM = 2.54
W, H, CORE_T = 9.0, 12.0, 0.75
payloads = json.load(open(os.path.join(EV, 'payloads.json'), encoding='utf-8'))
case = payloads[CASE]
payload = case['payload']
app = adsk.core.Application.get()


class Log:
    def __init__(self, inner):
        self.inner, self.lines = inner, []

    def log(self, msg, level='INFO'):
        self.lines.append(f'{level}: {msg}')
        try:
            self.inner.log(msg, level)
        except Exception:
            pass

    def __getattr__(self, k):
        return getattr(self.inner, k)


def hull(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts
    def cr(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def min_width(pts):
    h = hull(pts)
    best = float('inf')
    for i in range(len(h)):
        a, b = h[i], h[(i + 1) % len(h)]
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        if L < 1e-12:
            continue
        w = max(abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / L for p in h)
        best = min(best, w)
    return best


def body_xy(body):
    pts = []
    for e in body.edges:
        ev = e.evaluator
        ok, s, t = ev.getParameterExtents()
        for k in range(17):
            try:
                ok, p = ev.getPointAtParameter(s + (t - s) * min(max(k / 16, 1e-9), 1 - 1e-9))
            except Exception:
                continue
            if ok:
                pts.append((round(p.x / CM, 5), round(p.y / CM, 5)))
    for v in body.vertices:
        pts.append((round(v.geometry.x / CM, 5), round(v.geometry.y / CM, 5)))
    return pts


fe = sys.modules['frame_engine_core']
from fb_engine import send_frame as fb_send, solid_coordinator  # noqa: E402
from fb_engine.template_resolver import resolve_template  # noqa: E402
from fb_utils.fb_logger import DebugLogger  # noqa: E402

doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
res = {'case': CASE, 'joinedMitersSent': payload['joinedMiters'], 'appPieces': case['pieces']}
try:
    d = adsk.fusion.Design.cast(doc.products.itemByProductType('DesignProductType'))
    d.attributes.add('claude', 'scratch', 'cup-frame-live-' + CASE)
    d.designType = adsk.fusion.DesignTypes.ParametricDesignType
    up = d.userParameters
    up.add('widthIn', adsk.core.ValueInput.createByString(f'{W} in'), 'in', 'T23 live')
    up.add('heightIn', adsk.core.ValueInput.createByString(f'{H} in'), 'in', 'T23 live')
    root = d.rootComponent
    bs = root.occurrences.addNewComponent(adsk.core.Matrix3D.create())
    bs.component.name = 'B-Spline Set'
    cl = bs.component.occurrences.addNewComponent(adsk.core.Matrix3D.create())
    cl.component.name = 'Clean'
    obb = adsk.core.OrientedBoundingBox3D.create(adsk.core.Point3D.create(0, 0, CORE_T * CM / 2),
        adsk.core.Vector3D.create(1, 0, 0), adsk.core.Vector3D.create(0, 1, 0), W * CM, H * CM, CORE_T * CM)
    box = adsk.fusion.TemporaryBRepManager.get().createBox(obb)
    bf = cl.component.features.baseFeatures.add()
    bf.startEdit()
    cl.component.bRepBodies.add(box, bf)
    bf.finishEdit()
    cl.component.bRepBodies.item(0).name = 'panel'

    def core():
        b = [o for o in d.rootComponent.occurrences if o.component.name == 'B-Spline Set'][0]
        c = [o for o in b.childOccurrences if o.component.name == 'Clean'][0]
        return c.bRepBodies.item(0)

    lg = Log(DebugLogger(os.path.dirname(os.path.dirname(fe.__file__))))
    t0 = time.time()
    out = fb_send.send_frame(d, payload, core, lg, resolve_template=resolve_template,
                             build_sketch=fe.build_sketch_logic_v3, build_solid=solid_coordinator.build_solid_logic_v3)
    res['seconds'] = round(time.time() - t0, 1)
    res['ok'], res['error'], res['failed'] = out.get('ok'), out.get('error'), out.get('failed')
    frames = [o for o in d.rootComponent.allOccurrences if o.component.name.startswith('Frame_')]
    bodies = []
    for occ in frames:
        for b in occ.bRepBodies:
            if not b.name.startswith('frame_'):
                continue
            xy = body_xy(b)
            bodies.append({'name': b.name, 'solid': b.isSolid, 'faces': b.faces.count,
                           'volIn3': round(b.volume / CM ** 3, 3), 'minWidthIn': round(min_width(xy), 3)})
    res['bodies'] = bodies
    res['bodyCount'] = len(bodies)
    # the miter lines: built (cut) vs construction (joined)
    mit = {'cut': 0, 'construction': 0}
    for occ in frames:
        for sk in occ.component.sketches:
            if '3_frame_enclosure' in sk.name:
                for ln in sk.sketchCurves.sketchLines:
                    try:
                        a = ln.attributes.itemByName('FrameBuilder', 'id') or ln.attributes.itemByName('fb', 'id')
                    except Exception:
                        a = None
                res['enclosureSketch'] = sk.name
    res['warnings'] = [l for l in lg.lines if any(w in l.upper() for w in ('MITER MISS', 'WARN', 'ERROR', 'FAIL', 'FALLBACK'))][:40]
    res['corners'] = [l for l in lg.lines if 'CORNER ' in l and 'ATTR TAG' not in l]
    res['miterLines'] = [l for l in lg.lines if 'MITER' in l.upper() and 'ATTR TAG' not in l][:30]
    res['innerCornerLines'] = res['corners']
    res['logCount'] = len(lg.lines)
    tl = d.timeline
    res['timelineErrors'] = [tl.item(i).name for i in range(tl.count) if not tl.item(i).isGroup and tl.item(i).healthState not in (0,)]
    # shots: top, then iso from below
    vp = app.activeViewport
    cam = vp.camera
    cam.viewOrientation = adsk.core.ViewOrientations.TopViewOrientation
    cam.isFitView = True
    vp.camera = cam
    vp.refresh()
    vp.saveAsImageFile(os.path.join(EV, f'{CASE}_top.png'), 1400, 1000)
    # hide the core so the bars show from above, then iso
    core().isLightBulbOn = False
    cam = vp.camera
    cam.viewOrientation = adsk.core.ViewOrientations.IsoTopRightViewOrientation
    cam.isFitView = True
    vp.camera = cam
    vp.refresh()
    vp.saveAsImageFile(os.path.join(EV, f'{CASE}_bars_iso.png'), 1400, 1000)
    cam = vp.camera
    cam.viewOrientation = adsk.core.ViewOrientations.TopViewOrientation
    cam.isFitView = True
    vp.camera = cam
    vp.refresh()
    vp.saveAsImageFile(os.path.join(EV, f'{CASE}_bars_top.png'), 1400, 1000)
except Exception:
    import traceback
    res['crash'] = traceback.format_exc()
finally:
    doc.close(False)
    res['docsAfter'] = [x.name for x in app.documents]
json.dump(res, open(os.path.join(EV, f'{CASE}_result.json'), 'w'), indent=1)
print(json.dumps({k: v for k, v in res.items() if k not in ('innerCornerLines', 'appPieces', 'miterLines')}, indent=0)[:6000])
