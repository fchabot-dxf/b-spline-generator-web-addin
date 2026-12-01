"""What the palette shows when a Send fails (Fred 2026-11-30, in Fusion: "can't dismiss the error, also what is the
error?"). The palette used to get one fixed line -- "The Send failed in Fusion -- see the message there (and the
add-in log)" -- whatever went wrong; the real reason was only in the add-in's log.

Fusion's own errors read "<code> : <message>" (a RuntimeError); the first line of that message, without the code,
is the short reason the palette shows. One cause gets its own words: a design with its history turned off (Direct
modeling) has no user parameters and no timeline, so every Send fails ("3 : this is not a parametric design"). The
add-in never switches the design type itself (that edits the user's document) -- the message says how.
"""
import re

DIRECT_MODELING_MSG = ('This Fusion document has design history turned off (Direct modeling). Turn it on: '
                       'right-click the top component in the Browser > Capture Design History, then Send again.')

# Fusion's text for a parametric-only call on a Direct-modeling design (measured: Fred's log, 2026-11-30)
NOT_PARAMETRIC_TEXT = 'not a parametric design'

SEND_FAILED_PREFIX = 'The Send failed in Fusion'
SEND_FAILED_DETAILS = '(details: Copy log)'
REASON_MAX_CHARS = 200

_FUSION_CODE = re.compile(r'^\s*\d+\s*:\s*')


def is_not_parametric_error(exc):
    """True when `exc` is Fusion refusing a parametric-only call because the design is Direct modeling."""
    return NOT_PARAMETRIC_TEXT in str(exc).lower()


def is_direct_design(design, adsk_module):
    """True when `design` is a Direct-modeling design (no history). Detection only: anything unreadable -> False,
    so a design this cannot read is sent as before."""
    try:
        parametric = adsk_module.fusion.DesignTypes.ParametricDesignType
        return design.designType != parametric
    except Exception:
        return False


def short_reason(exc):
    """The first non-empty line of the exception's message, Fusion's "<code> : " prefix off; the exception's type
    when it has no message."""
    for line in str(exc).splitlines():
        line = _FUSION_CODE.sub('', line).strip()
        if line:
            return line if len(line) <= REASON_MAX_CHARS else line[:REASON_MAX_CHARS - 1] + '…'
    return type(exc).__name__


def send_failure_message(exc):
    """The palette's line for a Send that raised `exc`."""
    if is_not_parametric_error(exc):
        return DIRECT_MODELING_MSG
    return f'{SEND_FAILED_PREFIX}: {short_reason(exc)} {SEND_FAILED_DETAILS}'
