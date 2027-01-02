"""Send targets (seat A 2026-10-14; advisor 45, Fred): one Send menu, one path.

    replace       the project's own board: the tagged board component with the project's boardId, else the LEGACY
                  untagged root board (today's Send, unchanged); clears only that board
    newComponent  a NEW board component in this design, tagged with the project's (fresh) boardId, offset beside
                  the right-most content by BOARD_SPACING_IN; clears nothing
    newDocument   a new Fusion document (the other documents are never closed or modified); a legacy-layout Send into it
    overlay       (Fred 2026-12-27, "add it at the same time as the other, to check they are exactly aligned") a NEW board
                  component, tagged with the project's (fresh) boardId, placed with EXACTLY the transform of the board it
                  is checked against (`alignWith`: that board's id; '' or a board the design lacks = the legacy root
                  board, at the origin); clears nothing, the old board is untouched. Offered by the Send's question card.

The palette mints the boardId (main/send-targets.js); a project's next replace targets the board it last created.
`locked` (the job timeline's playhead, coming): names a replace must not touch -- a locked B-Spline Set / frame is
kept, never deleted (`is_locked`).
"""

SEND_TARGET_PLAN = {
    "replace": {"where": "own", "clears_own": True},
    "newComponent": {"where": "new", "clears_own": False, "place": "beside"},
    "newDocument": {"where": "newDoc", "clears_own": False},
    "overlay": {"where": "new", "clears_own": False, "place": "alignedTo"},
}
DEFAULT_SEND_TARGET = "replace"
BOARD_SPACING_IN = 2.0  # the gap between a new board and the right-most content already in the design


def send_frame_error(frame_result):
    """The Send's frame failure for its import_success reply (`frameError`), or None: the error of a frame result that is
    not ok (fb_engine.send_frame: a refused Send, or a declared feature Fusion could not build). 2026-11-24: posted only
    as frame_result, the failure was painted over at once by the success line."""
    if not frame_result or frame_result.get("ok"):
        return None
    return frame_result.get("error") or "The frame was not built."


def frame_payload_of(data):
    """The Send's frame payload (`data['frame']`, None when the Send carries no frame) with the board's back mode on it:
    `backMode` from the Send's params (the Thicken line's Back: Shell / Flat), which picks how the frame's trim / window
    cut reaches past the panel (fb_engine/back_mode.py). A frame payload that already names one keeps it; no back mode
    in the params = none added (the frame builder reads absent as shell, as before)."""
    frame = (data or {}).get("frame")
    if not frame or "backMode" in frame:
        return frame
    back = ((data or {}).get("params") or {}).get("backMode")
    return dict(frame, backMode=back) if back is not None else frame


def send_target_of(data):
    """The payload's declared target (absent = replace, today's Send); an unknown one is refused (ValueError)."""
    target = (data or {}).get("target") or DEFAULT_SEND_TARGET
    if target not in SEND_TARGET_PLAN:
        raise ValueError(f"Unknown Send target {target!r}: one of {', '.join(SEND_TARGET_PLAN)}.")
    return target


def board_of(data):
    """The payload's board: {'id', 'name'} (id '' = a project that has none yet)."""
    b = (data or {}).get("board") or {}
    return {"id": str(b.get("id") or ""), "name": str(b.get("name") or "").strip() or "Board"}


def align_with_of(data):
    """An overlay's board to align with: its boardId ('' = the legacy root board)."""
    return str((data or {}).get("alignWith") or "")


def locked_of(data):
    """The names a replace must not touch (sketches / setups / components), as a set."""
    return {str(n) for n in ((data or {}).get("locked") or []) if n}


def is_locked(name, locked):
    return bool(locked) and str(name) in locked


def find_board_component(design, board_id, tagged_boards):
    """The component tagged with `board_id` (BOARD_ATTR's value), or None. `tagged_boards(design)` lists the tagged
    components (fb_engine.board_scope.tagged_board_components)."""
    if not board_id:
        return None
    for comp in tagged_boards(design):
        try:
            a = comp.attributes.itemByName("Bspline", "board")
            if a is not None and a.value == board_id:
                return comp
        except Exception:
            continue
    return None


def new_board_offset_in(content_max_x_in, width_in, spacing_in=BOARD_SPACING_IN):
    """The X translation (inches) of a new board: its left edge `spacing_in` past the right-most content. A board's
    geometry is centred on its own origin, so the origin goes half its width further. Empty design: 0."""
    if content_max_x_in is None:
        return 0.0
    return float(content_max_x_in) + float(spacing_in) + float(width_in) / 2.0


# ---- the Send's question (Fred 2026-12-27: "re-send my file, and be asked whether to replace it") ----------------------
# The palette asks SEND_BOARD_CHECK {board: {id}} before a replace; the add-in answers SEND_BOARD_STATE
# {exists, scope, name, toolpaths, reason}. Read-only. `toolpaths` is information for the card, never a gate.
SEND_BOARD_CHECK = "send_board_check"
SEND_BOARD_STATE = "send_board_state"
# Two projects, one file (Fred 2026-12-27, "if I send 2 different boards, what happens to the first?"): a project's
# first replace lands on the legacy ROOT board, so a second project's replace would wipe the first. Every Send now
# writes its project's boardId on the B-Spline Set it builds (BSPLINE_OWNER_ATTR); the check reads it back.
BSPLINE_OWNER_ATTR = ("Bspline", "owner")


def board_owner(owner_ids, project_id):
    """Whose is the board a replace would land on? `owner_ids`: the BSPLINE_OWNER_ATTR of each of its Sets (None when
    a Set has none: built before the owner was written). 'own' (every Set is this project's), 'other' (a Set names
    another project) or 'unknown' (no Set names one)."""
    owners = [str(o) if o else None for o in owner_ids]
    if project_id and owners and all(o == project_id for o in owners):
        return "own"
    if any(o and o != project_id for o in owners):
        return "other"
    return "unknown"


def path_components(path):
    """The component names along a Manufacture-tree path ("A:1+B-Spline Set:1+Clean:1" -> ['A', 'B-Spline Set', 'Clean'])."""
    out = []
    for seg in str(path or "").split("+"):
        name = seg.rsplit(":", 1)[0] if ":" in seg else seg
        if name:
            out.append(name)
    return out


def model_on_board(path, is_whole_mm, own_name, board_names):
    """Does a setup model (by its tree `path`) machine this board? A tagged board (`own_name`): a model under it, or a
    setup bound to a whole Manufacturing Model that names no board (it holds every board). The legacy root board
    (`own_name` None): any model that sits under no tagged board."""
    named = [n for n in path_components(path) if n in board_names]
    if own_name:
        return own_name in named or (is_whole_mm and not named)
    return not named


def _items(coll):
    try:
        return [coll.item(i) for i in range(coll.count)]
    except Exception:
        try:
            return list(coll or [])
        except Exception:
            return []


def setup_on_board(setup, own_name, board_names, model_path):
    """Does one of `setup`'s models machine this board (model_on_board)? Raises when its models cannot be read."""
    return any(model_on_board(model_path(m), str(getattr(m, "objectType", "")).endswith("Occurrence"), own_name, board_names)
               for m in _items(setup.models))


def board_toolpath_count(setups, own_name, board_names, model_path):
    """How many CAM operations (toolpaths) sit in setups whose models machine this board (model_on_board).
    `model_path(model)` = CAM-builder's setup_builder.model_path. A setup's operations count once."""
    n = 0
    for s in _items(setups):
        try:
            mine = setup_on_board(s, own_name, board_names, model_path)
        except Exception:
            # MEASURED live 2026-12-28: a setup bound straight to a design body a Replace deleted RAISES on `models`
            # ('3 : input is null'); which board it machined is unknown -- skipped, the other setups still count
            continue
        if not mine:
            continue
        ops = getattr(s, "allOperations", None)
        if ops is None:
            ops = getattr(s, "operations", None)
        try:
            n += int(ops.count)
        except Exception:
            n += len(_items(ops))
    return n
