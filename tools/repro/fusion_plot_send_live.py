# The Plot send's LIVE check in Fusion, without deploying the add-in (fb_engine/plot_curves.py; tests: fb_engine/test_plot_curves.py).
# RUN 2026-12-31 on a fresh Fusion, z-up and y-up alike: 4 pen sketches (126 fitted splines + 3 lines, 4,502 points, none refused,
# built in 2.0 s); ray cast: 800 rays, 0 misses, max 0.0133 mm, p99 0.0087 mm, mean 0.0016 mm; at 1,543 fit points max 0.00017 mm;
# the back-left acceptance cross centred at (-W/2 + 5 mm, +H/2 - 5 mm). NOT covered here: the palette-to-add-in wiring (send_plot
# reaching _handle_send_plot, the Stamped lookup in a real B-Spline Set, the chunked route, the status line).
# Use: take the shared Fusion lock, paste into fusion_execute. It opens a NEW scratch document, imports live/stamped-<o>.step (a
# 4 x 6 in board, 0.05 in grid: generateHeightmap + a stamped disc + joints, written by core/stepWriter.js generateThickenedStep,
# Stamped solid + surface), builds the pen sketches from live/payload-<o>.json (tests/fixtures/trace-3colour-mm.svg + 5 crosses,
# core/plot/plot-send.js plotCurvesPayload) and prints the check. The two fixtures are NOT in git (4 MB): they sit in the
# worktree's .evidence/plot-fusion-send/live/. Close the scratch document by its own handle afterwards: doc.close(False).
# SKETCH GROUPS, RUN 2027-01-01 (Fusion 2707.1.23; a 10 x 10 x 1.27 cm box in a child component of a scratch document, 3 rows:
# "Red fill" + "Blue fill" (group Fill), "Red outline" (no group), then remove_plot_sketches + build again, twice): the browser
# shows Plot > Fill (2 sketches) / Outline (1) in the body's own component; the re-send kept the three groups (same
# entityTokens) and replaced the sketches; a send with no Outline row left Outline empty; 600 rays, 0 misses, max 4e-11 mm;
# a grouped curve's entityToken resolves (design.findEntityByToken). NOT run: a CAM chain on a grouped curve.
# plot_curves.py is loaded BY FILE PATH under its own name: the deployed add-in already owns 'fb_engine' in sys.modules, so
# 'from fb_engine import plot_curves' finds the deployed package, which has no such module before this branch is deployed.
import adsk.core, adsk.fusion, json, sys, time, importlib
WT = r'D:\APPS\b-spline-generator-web-addin-wt\plot-fusion-send'  # the worktree holding the fixtures; the groups were run from plot-layers
O = 'z-up'  # then 'y-up'
import importlib.util  # the deployed add-in already owns 'fb_engine' in sys.modules: load this worktree's file under its own name
spec = importlib.util.spec_from_file_location('claude_plot_curves_wt', WT + r'\bspline-frame-builder\frame-builder\fb_engine\plot_curves.py')
plot_curves = importlib.util.module_from_spec(spec); spec.loader.exec_module(plot_curves)
app = adsk.core.Application.get()
doc = app.documents.add(adsk.core.DocumentTypes.FusionDesignDocumentType)
des = adsk.fusion.Design.cast(app.activeProduct)
root = des.rootComponent
im = app.importManager
im.importToTarget(im.createSTEPImportOptions(WT + r'\.evidence\plot-fusion-send\live\stamped-%s.step' % O), root)
carved = next(o.component for o in root.allOccurrences if 'stamped' in o.component.name.lower() and o.component.bRepBodies.count)
payload = json.load(open(WT + r'\.evidence\plot-fusion-send\live\payload-%s.json' % O))
t0 = time.time()
built = plot_curves.build_plot_sketches(carved, plot_curves.plot_rows(payload), adsk.core, print)
t1 = time.time()
check = plot_curves.check_on_body(carved, built, adsk.core, adsk.fusion, plot_curves.up_vector(O))
print('doc', doc.name, 'build s', round(t1 - t0, 2), 'check s', round(time.time() - t1, 2))
print([(b['name'], b['group'], b['splines'], b['lines'], b['failed']) for b in built])
def tree(g, d=0):  # the browser's sketch groups: Plot > Fill / Outline > the sketches
    for i in range(g.count):
        print('  ' * d + g.item(i).name)
        if isinstance(g.item(i), adsk.fusion.SketchGroup):
            tree(g.item(i), d + 1)
tree(carved.sketchGroups)
print(json.dumps({k: check[k] for k in ('samples', 'misses', 'maxMm', 'p99Mm', 'meanMm', 'worst', 'pens')}, indent=1))
# expected: misses 0; between fit points |dz| <= 0.05 mm (DESIGN.md); the back-left cross starts at x -1.92126 in, y 2.80315 in
# STILL TO RUN (2027-01-01, plot-layers: Fusion stood at 9.8 GB private, the probes' 10 GB ceiling, with Fred at the machine):
#   1. this file with the payload of the layers build (one Fill + outline layer = two rows, '<name> fill' in Fill and
#      '<name> outline' in Outline; made by core/plot/plot-send.js plotCurvesPayload on a flat 4 x 5 in board);
#   2. CAM on a grouped curve: in Manufacture, a Trace operation whose curve selection holds one curve of a sketch that sits in
#      Plot > Outline, and ui.activeSelections.add(curve) in Design. Only the curve's entityToken lookup was run so far.
