/**
 * The Send's question (Fred 2026-12-27: "if I want to add to a carving after I've started cutting, I'd like to re-send my
 * file, and be asked whether to replace it" -- asked EVERY time the board is already in the open Fusion design).
 *
 * Before a replace (the Send button, or the menu's "Send (replace)"), the palette asks the add-in SEND_ASK.request
 * {board: {id}}; the add-in (b-spline-gen.py _handle_send_board_state) answers SEND_ASK.reply
 * {exists, scope, owner, name, toolpaths, reason}, resolved exactly like a replace. Then:
 *   - the board is absent: the Send goes on at once, as before;
 *   - it is this project's board (owner 'own'): the 'same' card -- Replace / Add on top (aligned) / Cancel;
 *   - the replace would land on ANOTHER project's board (owner 'other': the legacy root board another project built):
 *     the 'other' card, safest first -- Add beside (new board) / Replace the other board / Cancel. Another project's
 *     board is never replaced without the user's pick;
 *   - the owner is unknown (owner 'unknown': a board sent before the add-in wrote the owner -- every board already in
 *     Fred's files today, his own included): the 'unknown' card -- Add beside (new board) / Add on top (aligned) /
 *     Replace it / Cancel (it may be this project's, so the aligned check is offered too).
 * The toolpath count is a line on the card, never a gate. No reply within SEND_ASK.timeoutMs (an older add-in): the
 * Send goes on as before, logged. Outside Fusion (the website) nothing here runs. Explicit "Send as new component" /
 * "Send as new document" picks never ask. Cards, labels and texts are declared here (SEND_ASK_CARDS); the box is
 * core/confirm-dialog.js choiceDialog.
 */
import { P, isFusionMode } from '../core/state.js';
import { choiceDialog } from '../core/confirm-dialog.js';
import { withLoadingStage } from '../core/loading-signal.js';
import { fusLog } from '../core/fusion-log.js';
import { DEFAULT_SEND_TARGET } from './send-targets.js';

export const SEND_ASK = Object.freeze({
  request: 'send_board_check', // send_targets.py SEND_BOARD_CHECK
  reply: 'send_board_state', //   send_targets.py SEND_BOARD_STATE
  timeoutMs: 3000,
  asksFor: Object.freeze(['replace']),
  cancel: 'cancel',
});

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const CANCEL = Object.freeze({ id: SEND_ASK.cancel, label: 'Cancel', className: 'pm-prompt-cancel' });
const BESIDE_CHOICES = Object.freeze([
  Object.freeze({ id: 'newComponent', label: 'Add beside (new board)', className: 'pm-prompt-ok', title: 'A new board beside it; the board already there is not touched' }),
  Object.freeze({ id: 'replace', label: 'Replace the other board', title: 'Delete the board already there and build this one in its place' }),
  CANCEL,
]);

/** One card per owner case: its message, its toolpath line, its buttons (screen order; the first takes the focus). */
export const SEND_ASK_CARDS = Object.freeze({
  same: Object.freeze({
    message: (s) => `This board is already in the open Fusion design${s.name ? ` ("${s.name}")` : ''}.`,
    toolpaths: (n) => `This board has ${plural(n, 'toolpath')} in Fusion; Replace keeps them and points them at the new board (generate them again after).`,
    choices: Object.freeze([
      Object.freeze({ id: 'replace', label: 'Replace', className: 'pm-prompt-ok', title: "Replace this project's board with what you send now" }),
      Object.freeze({ id: 'overlay', label: 'Add on top (aligned)', title: 'A new board at exactly the same position, on top of the old one, to check they line up; the old one is kept' }),
      CANCEL,
    ]),
  }),
  other: Object.freeze({
    message: () => 'Another board is already in the open Fusion design: a Send (replace) would delete it.',
    toolpaths: (n) => `That board has ${plural(n, 'toolpath')} in Fusion.`,
    choices: BESIDE_CHOICES,
  }),
  unknown: Object.freeze({
    message: () => 'A board is already in the open Fusion design, sent before the add-in recorded which project it '
      + 'belongs to: it may be this project\'s or another one\'s. A Send (replace) would delete it.',
    toolpaths: (n) => `That board has ${plural(n, 'toolpath')} in Fusion; Replace keeps them and points them at the new board (generate them again after).`,
    choices: Object.freeze([
      BESIDE_CHOICES[0],
      Object.freeze({ id: 'overlay', label: 'Add on top (aligned)', title: 'A new board at exactly the same position, on top of the one already there, to check they line up; that one is kept' }),
      Object.freeze({ id: 'replace', label: 'Replace it', title: 'Delete the board already there and build this one in its place' }),
      CANCEL,
    ]),
  }),
});

/** The card for an add-in reply, or null (the board is absent: no question). */
export function sendAskCard(state) {
  if (!state || state.exists !== true) return null;
  const key = state.owner === 'own' ? 'same' : state.owner === 'other' ? 'other' : 'unknown';
  return { key, ...SEND_ASK_CARDS[key] };
}

let pending = null; // { resolve, timer }

/** The add-in's SEND_ASK.reply. */
export function onSendBoardState(raw) {
  if (!pending) return;
  let d = null;
  try { d = JSON.parse(raw || '{}'); } catch (e) { d = null; }
  const p = pending;
  pending = null;
  clearTimeout(p.timer);
  p.resolve(d && typeof d.exists === 'boolean' ? d : null);
}

/** Asks the add-in; resolves its reply, or null after `timeoutMs` (or when the bridge is missing). */
export function askBoardState(timeoutMs = SEND_ASK.timeoutMs) {
  if (typeof adsk === 'undefined' || !adsk.fusionSendData) return Promise.resolve(null);
  if (pending) { clearTimeout(pending.timer); pending.resolve(null); pending = null; }
  return new Promise((resolve) => {
    const timer = setTimeout(() => { if (pending && pending.timer === timer) { pending = null; resolve(null); } }, timeoutMs);
    pending = { resolve, timer };
    try {
      adsk.fusionSendData(SEND_ASK.request, JSON.stringify({ board: { id: P.boardId || '' } }));
    } catch (e) {
      pending = null; clearTimeout(timer); resolve(null);
    }
  });
}

/** The Send's target after the question: the picked target id, or null (Cancel: send nothing). Outside Fusion, for a
 *  target that does not ask, an absent board or no reply, it is the target unchanged. */
export async function chooseSendTarget(sendTarget, { timeoutMs = SEND_ASK.timeoutMs } = {}) {
  const target = sendTarget || DEFAULT_SEND_TARGET;
  if (!isFusionMode || !SEND_ASK.asksFor.includes(target)) return target;
  const state = await withLoadingStage('sendAsk', () => askBoardState(timeoutMs));
  if (!state) {
    fusLog(`[send-ask] no board check reply from the add-in within ${timeoutMs} ms -- sending as before (${target})`);
    return target;
  }
  const card = sendAskCard(state);
  if (!card) return target;
  const n = Number(state.toolpaths) || 0;
  const pick = await choiceDialog(card.message(state), {
    choices: card.choices, cancelId: SEND_ASK.cancel, lines: n > 0 ? [card.toolpaths(n)] : [], className: 'send-ask-card',
  });
  fusLog(`[send-ask] ${card.key} card (owner ${state.owner}, ${n} toolpaths): ${pick}`);
  return pick === SEND_ASK.cancel ? null : pick;
}

/** Test seam. */
export function resetSendAsk() {
  if (pending) { clearTimeout(pending.timer); pending = null; }
}
