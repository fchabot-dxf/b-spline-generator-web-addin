"""
send-keep-cam (Fred, "If there, yes keep"): a replace-Send KEEPS the CAM of the board it replaces and points it at the
new bodies. MEASURED live 2026-12-28 (.evidence/send-keep-cam/): the Send itself left setups / MMs / ops in place but
every setup's models EMPTY and the MMs unfiltered once Manufacture activated. So: what the user's own setups machine is
recorded before the deletes (fusionClearCam), and after the frame is built the CAM-builder re-points everything
(fusionKeepCam, cam_coordinator.keep_after_send), then the Design workspace is active again. No CAM: nothing changes.
"""
import os
import sys
import types

_HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, _HERE)

from test_svg_layer_import_plan import _bspline_gen as bsg  # noqa: E402  (same adsk stubs + loader)


def _body():
    src = open(os.path.join(_HERE, 'b-spline-gen.py'), encoding='utf-8').read()
    return src[src.index('    def _handle_generate('):]


def _doc(cam):
    def by_type(t):
        if t != 'CAMProductType':
            return None
        if cam == 'raise':
            raise RuntimeError('3 : failed to find product')   # live: a never-CAM document raises
        return cam
    return types.SimpleNamespace(parentDocument=types.SimpleNamespace(products=types.SimpleNamespace(itemByProductType=by_type)))


def _patch(monkeypatch, coordinator):
    logged, ws = [], []
    monkeypatch.setattr(bsg, '_log', lambda msg: logged.append(msg))
    monkeypatch.setattr(bsg, '_cam_coordinator', lambda: coordinator)
    monkeypatch.setattr(bsg, '_ensure_design_workspace', lambda: ws.append('design') or True)
    monkeypatch.setattr(bsg.adsk, 'cam', types.SimpleNamespace(CAM=types.SimpleNamespace(cast=lambda p: p)), raising=False)
    return logged, ws


class _Coord:
    def __init__(self, record=None, report=None, boom=None):
        self.record, self.report, self.boom, self.calls = record, report, boom, []

    def record_for_send(self, cam, logger=None):
        self.calls.append(('record', cam))
        if self.boom == 'record':
            raise RuntimeError('engine missing')
        return self.record

    def keep_after_send(self, cam, design, recorded, app=None, logger=None):
        self.calls.append(('keep', cam, design, recorded))
        if self.boom == 'keep':
            raise RuntimeError('MM gone')
        return self.report


# ---- the Send's order ----

def test_the_record_is_taken_at_the_cam_check_before_anything_is_deleted():
    body = _body()
    i_stage = body.index("_send_stage('fusionClearCam')")
    i_rec = body.index('keep_record = _record_cam_for_keep(des)')
    i_frames = body.index('_delete_frames(des, scope)')
    assert i_stage < i_rec < i_frames
    assert body.rindex("if target == 'replace':", 0, i_rec) > body.rindex('if not is_preview and not is_append:', 0, i_rec)


def test_the_keep_runs_after_the_frame_is_built_and_before_the_send_finishes():
    body = _body()
    i_frame = body.index('frame_result = self._handle_send_frame(frame_payload, scope)')
    i_guard = body.index('if keep_record is not None:')
    i_stage = body.index("_send_stage('fusionKeepCam')")
    i_keep = body.index('_keep_cam_after_replace(des, keep_record)')
    i_final = body.index("_send_stage('fusionFinalize', is_preview)")
    assert i_frame < i_guard < i_stage < i_keep < i_final
    assert body.index('keep_record = None') < body.index('if not is_preview and not is_append:')   # every path defines it


def test_the_keep_is_a_declared_stage_right_after_the_frame():
    ids = bsg._fusion_send_stage_ids()
    assert ids.index('fusionKeepCam') == ids.index('fusionFrame') + 1
    assert ids.index('fusionFinalize') == ids.index('fusionKeepCam') + 1


# ---- the record ----

def test_a_document_without_cam_records_none_so_nothing_is_kept_or_changed(monkeypatch):
    for cam in (None, 'raise'):
        coord = _Coord(record={'x': []})
        logged, _ = _patch(monkeypatch, coord)
        assert bsg._record_cam_for_keep(_doc(cam)) is None
        assert coord.calls == [] and any('nothing to keep' in m for m in logged)


def test_a_document_with_cam_records_the_users_own_setups(monkeypatch):
    cam = types.SimpleNamespace()
    coord = _Coord(record={'My setup': [('Rose:1+B-Spline Set:1+Stamped:1', 'panel')]})
    _patch(monkeypatch, coord)
    assert bsg._record_cam_for_keep(_doc(cam)) == {'My setup': [('Rose:1+B-Spline Set:1+Stamped:1', 'panel')]}
    assert coord.calls == [('record', cam)]


def test_a_failing_record_still_keeps_the_declared_setups(monkeypatch):
    coord = _Coord(boom='record')
    logged, _ = _patch(monkeypatch, coord)
    assert bsg._record_cam_for_keep(_doc(types.SimpleNamespace())) == {}     # not None: the keep still runs
    assert any('record failed' in m for m in logged)


# ---- the keep ----

def test_the_keep_hands_the_record_to_the_cam_builder_then_the_design_workspace_is_back(monkeypatch):
    cam, rec = types.SimpleNamespace(), {'My setup': [('p', 'panel')]}
    report = {'mms': ['bspline_set', 'frame'], 'setups': ['B-spline Back'], 'own': {'My setup': 1}, 'ops': 3, 'outdated': 3}
    coord = _Coord(report=report)
    logged, ws = _patch(monkeypatch, coord)
    des = _doc(cam)
    assert bsg._keep_cam_after_replace(des, rec) == report
    assert coord.calls == [('keep', cam, des, rec)]
    assert ws == ['design']
    assert any(m.startswith('[CAM KEEP] done') and "'outdated': 3" in m for m in logged)


def test_a_failing_keep_is_logged_the_send_goes_on_and_the_design_workspace_is_back(monkeypatch):
    coord = _Coord(boom='keep')
    logged, ws = _patch(monkeypatch, coord)
    assert bsg._keep_cam_after_replace(_doc(types.SimpleNamespace()), {}) is None
    assert ws == ['design'] and any('[CAM KEEP] failed: RuntimeError: MM gone' in m for m in logged)
