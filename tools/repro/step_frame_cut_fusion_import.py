"""
The STEP download's frame cut: does each sample file import into Fusion as ONE closed solid?

Make the files first (no Fusion needed):
    node tools/repro/step_frame_cut_samples.mjs <dir>        (default dir: %TEMP%\\step-frame-cut-samples)
It writes 4 STEP files (the owner's 4 x 6 board: uncut, a rect template, a curved template, a lip + an inset window)
and manifest.json (each file's structural-check verdict: faces, genus, bounding box in inches).

Then run THIS inside Fusion (fusion_execute: exec this file's text; set SAMPLES_DIR below or leave it to the default).
It opens ONE new scratch design document, imports each STEP into its root component (importManager.importToTarget,
as b-spline-gen.py's Send does), reads every body it brought in, and closes ONLY that document's own handle (never by
name or count). Nothing else is touched. Per file it reports:
    bodies       how many B-rep bodies the import made (want 1)
    isSolid      each body's isSolid (want True)
    faces        each body's face count (want the manifest's `faces`)
    shells/lumps each body's shell / lump count (want 1 / 1)
    bbox_in      each body's edges' box in inches, sampled (want the manifest's x / y within 0.002 in)
    volume_in3   each body's volume
    ok           all of the above as wanted
Prints one JSON line per file and sets `result` (the list) for fusion_execute.
"""
import json
import os
import tempfile

import adsk.core
import adsk.fusion

SAMPLES_DIR = os.path.join(tempfile.gettempdir(), 'step-frame-cut-samples')
CM_PER_IN = 2.54


def _edge_bbox_in(body):
    """The box of the body's edges, each sampled along its own geometry (the manifest's bboxIn is the same): Fusion's
    BRepBody.boundingBox may be the untrimmed surfaces' box, not the cut body's."""
    lo, hi = [float('inf')] * 3, [float('-inf')] * 3
    for e in body.edges:
        ev = e.evaluator
        ok, t0, t1 = ev.getParameterExtents()
        if not ok:
            continue
        ok, pts = ev.getPointsAtParameters([t0 + (t1 - t0) * k / 64.0 for k in range(65)])
        for p in (pts if ok else []):
            for i, v in enumerate((p.x, p.y, p.z)):
                lo[i], hi[i] = min(lo[i], v / CM_PER_IN), max(hi[i], v / CM_PER_IN)
    return {'lo': [round(v, 4) for v in lo], 'hi': [round(v, 4) for v in hi]}


def _bodies_under(comp):
    out = list(comp.bRepBodies)
    for occ in comp.allOccurrences:
        out.extend(list(occ.bRepBodies))
    return out


def _check(samples_dir=SAMPLES_DIR):
    app = adsk.core.Application.get()
    with open(os.path.join(samples_dir, 'manifest.json'), 'r', encoding='utf-8') as f:
        manifest = json.load(f)
    doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)   # our ONE scratch handle
    report = []
    try:
        design = adsk.fusion.Design.cast(app.activeProduct)
        design.designType = adsk.fusion.DesignTypes.DirectDesignType               # no timeline: plain imports
        root = design.rootComponent
        im = app.importManager
        for want in manifest['files']:
            path = os.path.join(samples_dir, want['file'])
            target = root.occurrences.addNewComponent(adsk.core.Matrix3D.create()).component
            target.name = want['file'][:-5]
            entry = {'file': want['file']}
            try:
                opts = im.createSTEPImportOptions(path)
                opts.isViewFit = False
                entry['imported'] = bool(im.importToTarget(opts, target))
            except Exception as e:  # noqa: BLE001 -- reported, the next file still runs
                entry['imported'] = False
                entry['error'] = str(e)
            bodies = _bodies_under(target)
            entry['bodies'] = len(bodies)
            entry['each'] = []
            for b in bodies:
                bb = b.boundingBox
                entry['each'].append({
                    'name': b.name, 'isSolid': b.isSolid, 'faces': b.faces.count, 'shells': b.shells.count,
                    'lumps': b.lumps.count,
                    'bbox_in': _edge_bbox_in(b),
                    'fusion_bbox_in': {'lo': [round(v / CM_PER_IN, 4) for v in (bb.minPoint.x, bb.minPoint.y, bb.minPoint.z)],
                                       'hi': [round(v / CM_PER_IN, 4) for v in (bb.maxPoint.x, bb.maxPoint.y, bb.maxPoint.z)]},
                    'volume_in3': round(b.volume / CM_PER_IN ** 3, 4),
                })
            one = entry['each'][0] if len(entry['each']) == 1 else None
            xy_ok = one is not None and all(
                abs(one['bbox_in'][k][i] - want['bboxIn'][k][i]) < 0.002 for k in ('lo', 'hi') for i in (0, 1))
            entry['want'] = {'faces': want['faces'], 'bboxIn': want['bboxIn'], 'genus': want['genus']}
            entry['ok'] = bool(entry.get('imported') and one is not None and one['isSolid'] and one['faces'] == want['faces']
                               and one['shells'] == 1 and one['lumps'] == 1 and xy_ok)
            report.append(entry)
            print(json.dumps(entry))
    finally:
        doc.close(False)                                                            # only our own handle
    return report


result = _check()
