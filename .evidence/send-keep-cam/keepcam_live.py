"""Run one keepcam_probe phase with the send-keep-cam WORKTREE's add-in code (b-spline-gen.py + CAM-builder +
fb_engine/fb_shared) swapped in for this call only: the deployed modules are set aside and put back in finally."""
import importlib.util
import os
import sys

WT = r'D:\APPS\b-spline-generator-web-addin-wt\send-keep-cam\bspline-frame-builder'
DEP = r'C:\Users\danse\AppData\Roaming\Autodesk\Autodesk Fusion 360\API\AddIns\bspline-frame-builder'
LOGF = os.path.join(globals()['KC_DIR'], 'live_bsg_log.txt')


def _root_of(m):
    f = getattr(m, '__file__', None)
    if not f:
        p = list(getattr(m, '__path__', []) or [])
        f = p[0] if p else ''
    return os.path.normcase(os.path.abspath(f)) if f else ''


_wt, _dep = os.path.normcase(WT), os.path.normcase(DEP)
_saved_mods = {n: m for n, m in list(sys.modules.items()) if _root_of(m).startswith(_dep)}
_saved_path = list(sys.path)
_saved_env = os.environ.get('BSPLINE_GEN_LOG_FILE')
LIVE = {'swapped_out': len(_saved_mods)}
try:
    for n in _saved_mods:
        del sys.modules[n]
    _fb = WT + r'\frame-builder'
    sys.path[:] = [WT + r'\CAM-builder', WT + r'\b-spline-gen'] + \
        [_fb + r'\sketches\template_%d' % i for i in range(4, 0, -1)] + [_fb, WT] + \
        [p for p in _saved_path if not os.path.normcase(os.path.abspath(p or '.')).startswith(_dep)]
    _es = importlib.util.spec_from_file_location('frame_engine_core', _fb + r'\fb_engine\frame_engine.py')
    _eng = importlib.util.module_from_spec(_es)
    sys.modules['frame_engine_core'] = _eng
    _es.loader.exec_module(_eng)
    os.environ['BSPLINE_GEN_LOG_FILE'] = LOGF
    spec = importlib.util.spec_from_file_location('claude_bsg_keep', WT + r'\b-spline-gen\b-spline-gen.py')
    BSG = importlib.util.module_from_spec(spec)
    sys.modules['claude_bsg_keep'] = BSG
    spec.loader.exec_module(BSG)
    BSG.frame_engine = _eng
    LIVE['frame_engine'] = _eng.__file__
    LIVE['engine'] = BSG.CAM_BUILDER_DIR
    LIVE['cam_engine_file'] = BSG._cam_coordinator().__file__
    exec(open(os.path.join(globals()['KC_DIR'], 'keepcam_probe.py'), encoding='utf-8').read())
finally:
    for n, m in list(sys.modules.items()):
        if n == 'claude_bsg_keep' or _root_of(m).startswith(_wt):
            del sys.modules[n]
    sys.modules.update(_saved_mods)
    sys.path[:] = _saved_path
    if _saved_env is None:
        os.environ.pop('BSPLINE_GEN_LOG_FILE', None)
    else:
        os.environ['BSPLINE_GEN_LOG_FILE'] = _saved_env
    LIVE['restored'] = len(_saved_mods)
    LIVE['deployed_cam_engine_back'] = _root_of(sys.modules.get('cam_engine')) if 'cam_engine' in sys.modules else None
    print('LIVE', LIVE)
