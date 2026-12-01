"""Copy log, inside Fusion (Fred 2026-11-30: "can't copy logs"). Fusion's palette web view refuses the page's clipboard
(navigator.clipboard) and drops a page download, and the error the Send names lives in the ADD-IN's log
(b_spline_gen_log.txt), which the palette cannot read at all. So in the palette, Copy log asks the add-in
('copy_log'): the add-in puts the end of its own log + the palette's log on the Windows clipboard and saves the same
text next to its log, then tells the palette ('log_copied': copied?, where it saved).
"""
import os
import sys
import time

COPY_FILE_NAME = 'bspline-log-copy.txt'
DEFAULT_TAIL_BYTES = 64 * 1024


def log_tail(path, max_bytes=DEFAULT_TAIL_BYTES):
    """The last `max_bytes` of the log at `path`, from the first whole line; '' when there is none."""
    try:
        size = os.path.getsize(path)
        with open(path, 'rb') as f:
            if size > max_bytes:
                f.seek(size - max_bytes)
                raw = f.read()
                cut = raw.find(b'\n')
                raw = raw[cut + 1:] if cut >= 0 else raw
            else:
                raw = f.read()
        return raw.decode('utf-8', errors='replace').replace('\r\n', '\n')  # _log writes text mode: CRLF on Windows
    except Exception:
        return ''


def compose_log_text(addin_tail, log_path, report=None, report_kb=None):
    """The text Copy log hands over: the add-in's log end, then the palette's log (JSON) when it came along."""
    parts = [f'=== b-spline add-in log (end of {log_path}) ===', addin_tail.rstrip('\n') or '(empty)']
    if report:
        parts += ['', '=== palette log (JSON) ===', report]
    elif report_kb:
        parts += ['', f'=== palette log: {report_kb} KB, too large to pass to the add-in -- it opened in the palette ===']
    return '\n'.join(parts) + '\n'


def save_log_copy(text, folder):
    """Write `text` to <folder>/bspline-log-copy.txt (replaced each time). Returns the path, or None."""
    try:
        path = os.path.join(folder, COPY_FILE_NAME)
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            f.write(text)
        return path
    except Exception:
        return None


def copy_to_windows_clipboard(text, attempts=5):
    """Put `text` on the Windows clipboard (CF_UNICODETEXT). Returns True on success; False off Windows or when the
    clipboard stays busy."""
    if sys.platform != 'win32':
        return False
    try:
        import ctypes
        from ctypes import wintypes
        user32 = ctypes.WinDLL('user32', use_last_error=True)  # own instances: argtypes never leak to other callers
        kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)
        kernel32.GlobalAlloc.argtypes = [wintypes.UINT, ctypes.c_size_t]
        kernel32.GlobalAlloc.restype = wintypes.HGLOBAL
        kernel32.GlobalLock.argtypes = [wintypes.HGLOBAL]
        kernel32.GlobalLock.restype = wintypes.LPVOID
        kernel32.GlobalUnlock.argtypes = [wintypes.HGLOBAL]
        kernel32.GlobalFree.argtypes = [wintypes.HGLOBAL]
        kernel32.GlobalFree.restype = wintypes.HGLOBAL
        user32.OpenClipboard.argtypes = [wintypes.HWND]
        user32.OpenClipboard.restype = wintypes.BOOL
        user32.EmptyClipboard.restype = wintypes.BOOL
        user32.SetClipboardData.argtypes = [wintypes.UINT, wintypes.HANDLE]
        user32.SetClipboardData.restype = wintypes.HANDLE
        user32.CloseClipboard.restype = wintypes.BOOL
        GMEM_MOVEABLE, CF_UNICODETEXT = 0x0002, 13

        data = text.encode('utf-16-le') + b'\x00\x00'
        opened = False
        for _ in range(attempts):  # another app may hold the clipboard for a moment
            if user32.OpenClipboard(None):
                opened = True
                break
            time.sleep(0.05)
        if not opened:
            return False
        try:
            h = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
            if not h:
                return False
            p = kernel32.GlobalLock(h)
            if not p:
                kernel32.GlobalFree(h)
                return False
            ctypes.memmove(p, data, len(data))
            kernel32.GlobalUnlock(h)
            user32.EmptyClipboard()
            if not user32.SetClipboardData(CF_UNICODETEXT, h):
                kernel32.GlobalFree(h)  # still ours: the clipboard did not take it
                return False
            return True  # the clipboard owns h now
        finally:
            user32.CloseClipboard()
    except Exception:
        return False


def copy_log(log_path, report=None, report_kb=None, tail_bytes=DEFAULT_TAIL_BYTES):
    """The 'copy_log' action: compose, save next to the log, copy. Returns the 'log_copied' reply."""
    text = compose_log_text(log_tail(log_path, tail_bytes), log_path, report, report_kb)
    saved = save_log_copy(text, os.path.dirname(log_path) or '.')
    copied = bool(copy_to_windows_clipboard(text))
    return {'copied': copied, 'path': saved, 'kb': max(1, round(len(text.encode('utf-8')) / 1024))}
