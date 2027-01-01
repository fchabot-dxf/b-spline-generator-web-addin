/**
 * Send targets (seat A 2026-10-14; advisor 45, Fred): ONE Send menu, one path. SEND_TARGETS is read by the header's
 * Send ▾ menu and by the payload; what each target does in Fusion is the add-in's SEND_TARGET_PLAN
 * (b-spline-gen/send_targets.py):
 *   replace       this project's board: its tagged board component in the open design, else the legacy root board
 *   newComponent  a NEW board component beside the others in the open design (the project adopts its new boardId)
 *   newDocument   a new Fusion document; the documents already open are never touched
 *   overlay       (Fred 2026-12-27, "add it at the same time as the other, to check they are exactly aligned") a NEW
 *                 board component placed with EXACTLY the transform of this project's board (`alignWith` = its id), on
 *                 top of it; the old board is untouched. The project adopts the NEW board's id (its next Replace
 *                 targets the new version; the old one, with its toolpaths, stays as it is). Offered by the Send's
 *                 question card (main/send-ask.js), not the menu (`inMenu: false`).
 * `ready: false` = declared, not offered yet. (newComponent was, until S2's per-board params landed: two boards in one
 * design shared widthIn / heightIn and resized each other; each board's names are its own since, 2026-10-15.)
 * The board identity is P.boardId (saved with the project; a New project / a Save As copy starts without one).
 */
import { P } from '../core/state.js';

export const SEND_TARGETS = Object.freeze([
  Object.freeze({ id: 'replace', label: 'Send (replace)', title: "Replace this project's board in the open Fusion design", ready: true }),
  Object.freeze({ id: 'newComponent', label: 'Send as new component', title: 'A new board beside the others in the open Fusion design', ready: true }), // S2 merged: per-board params
  Object.freeze({ id: 'newDocument', label: 'Send as new document', title: 'A new Fusion document (the open ones are untouched)', ready: true }),
  Object.freeze({ id: 'overlay', label: 'Add on top (aligned)', title: "A new board on top of this project's board, same position, to check they line up (the old one is kept)", ready: true, inMenu: false }),
]);
export const DEFAULT_SEND_TARGET = 'replace';
/** The Send ▾ menu's entries that are NOT a Send of the board (they build nothing of it, clear nothing): listed after the
 *  targets, each run by the handler main.js names for its id (main/header-controls.js bindSendTargetMenu `actions`).
 *   plotLines  (Fred 2026-12-31) every visible Plot pen's lines, draped on the relief, as sketch curves in the carving body's
 *              component of this project's board (main/plot-send.js sendPlotsToFusion; the add-in's 'send_plot') */
export const SEND_MENU_ACTIONS = Object.freeze([
  Object.freeze({ id: 'plotLines', label: 'Send Plot lines', title: "The Plots' pen lines as curves on the carved board already in Fusion, one sketch per pen, for a CAM Trace" }),
]);
export const BOARD_ID_LENGTH = 8;

/** A fresh board id: BOARD_ID_LENGTH lowercase letters / digits, starting with a letter (it becomes a Fusion
 *  parameter-name prefix in the next slice, and a name may not start with a digit). */
export function mintBoardId(random = Math.random) {
  const letters = 'abcdefghijklmnopqrstuvwxyz', chars = letters + '0123456789';
  let id = letters[Math.floor(random() * letters.length) % letters.length];
  while (id.length < BOARD_ID_LENGTH) id += chars[Math.floor(random() * chars.length) % chars.length];
  return id;
}

/** The targets the menu offers (declared order, ready only). */
export function offeredSendTargets() {
  return SEND_TARGETS.filter((t) => t.ready && t.inMenu !== false);
}

/** The payload's target / board / locked fields. A new component or an overlay always gets a NEW board id (the
 *  project adopts it, so its next replace targets that board); any target mints one for a project that has none yet.
 *  An overlay also names the board it aligns with (`alignWith`: the project's board before the new id; '' = the
 *  legacy root board). */
export function sendTargetPayload(targetId, { name = null, locked = [] } = {}) {
  const target = SEND_TARGETS.some((t) => t.id === targetId) ? targetId : DEFAULT_SEND_TARGET;
  const alignWith = target === 'overlay' ? (P.boardId || '') : null;
  if (target === 'newComponent' || target === 'overlay' || !P.boardId) P.boardId = mintBoardId();
  return {
    target, board: { id: P.boardId, name: (name && String(name).trim()) || 'Board' }, locked: [...locked],
    ...(alignWith !== null ? { alignWith } : {}),
  };
}
