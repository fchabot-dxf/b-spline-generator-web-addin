/**
 * The Send's question (Fred 2026-12-27: "re-send my file, and be asked whether to replace it" -- EVERY time the board is
 * already in the open Fusion design). The real onFusionApply builds and sends the payload; the add-in is a fake bridge
 * that answers 'send_board_check' with a 'send_board_state' reply of the real shape (b-spline-gen.py
 * _handle_send_board_state, pinned in b-spline-gen/test_send_ask.py); only the transfer is captured.
 *   same board (owner 'own')      Replace / Add on top (aligned) / Cancel
 *   another board ('other'/'unknown')  Add beside (new board) / Replace the other board / Cancel
 *   absent / explicit menu targets / no reply / the website: no card, the Send as before.
 * FAIL-BEFORE: onFusionApply sent at once (no check, no card); main/send-ask.js did not exist.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const sent = [];
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/fusion-bridge.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    sendFusionPayloadChunked: vi.fn(async (payload) => { sent.push(payload); }),
    startFusionPolling: vi.fn(), stopFusionPolling: vi.fn(), setFusionActionState: vi.fn(),
    fusionActionButton: () => null, setFusionStatus: vi.fn(),
  };
});

import { P, setIsFusionMode } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { rebuild, _forgetHeights } from '../bspline-frame-builder/b-spline-gen/html/core/engine/rebuild.js';
import { onFusionApply } from '../bspline-frame-builder/b-spline-gen/html/main/export-flow.js';
import { SEND_ASK, SEND_ASK_CARDS, onSendBoardState, resetSendAsk, sendAskCard }
  from '../bspline-frame-builder/b-spline-gen/html/main/send-ask.js';
import { SEND_TARGETS } from '../bspline-frame-builder/b-spline-gen/html/main/send-targets.js';
import { LOADING_STAGES } from '../bspline-frame-builder/b-spline-gen/html/core/loading-signal.js';
import * as bridge from '../bspline-frame-builder/b-spline-gen/html/core/fusion-bridge.js';

const KEYS = ['widthIn', 'heightIn', 'spacing', 'stlLayers', 'heightLayers', 'thickenEnabled', 'jobTimeline', 'sameAsDisplayResolution',
  'exportOrientation', 'layerOrder', 'frame', 'decalEnabled', 'boardId'];
const saved = {};
let asks; // the board checks the palette sent
let reply; // what the fake add-in answers (null = never answers)

beforeEach(async () => {
  for (const k of KEYS) saved[k] = P[k];
  Object.assign(P, { widthIn: 2, heightIn: 2, spacing: 0.2, stlLayers: [], heightLayers: [], thickenEnabled: false, jobTimeline: null,
    sameAsDisplayResolution: true, exportOrientation: 'z-up', layerOrder: null, frame: null, decalEnabled: false, boardId: 'bRose123' });
  sent.length = 0;
  asks = [];
  reply = null;
  resetSendAsk();
  window.svgEditor = null;
  globalThis.adsk = {
    fusionSendData: vi.fn((action, data) => {
      if (action !== SEND_ASK.request) return;
      asks.push(JSON.parse(data));
      if (reply) setTimeout(() => onSendBoardState(JSON.stringify(reply)), 5); // the add-in answers on a later turn
    }),
  };
  setIsFusionMode(true);
  _forgetHeights();
  await rebuild(null, () => {}, () => {});
});
afterEach(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete P[k]; else P[k] = saved[k]; }
  setIsFusionMode(false);
  delete globalThis.adsk;
  delete window.svgEditor;
  _forgetHeights();
  document.body.innerHTML = '';
});

const state = (o) => ({ exists: true, scope: 'board', owner: 'own', name: 'Rose', toolpaths: 0, reason: null, ...o });
const card = () => document.querySelector('.send-ask-card');
const buttons = () => [...card().querySelectorAll('.pm-prompt-btn')].map((b) => b.textContent);
const press = (label) => [...card().querySelectorAll('.pm-prompt-btn')].find((b) => b.textContent === label).click();
const waitCard = () => vi.waitFor(() => { if (!card()) throw new Error('no card yet'); }, { timeout: 5000, interval: 10 });
const waitSent = () => vi.waitFor(() => { if (sent.length !== 1) throw new Error('not sent yet'); }, { timeout: 30000, interval: 20 });

describe('the same board is already in the design', () => {
  it('the card asks Replace / Add on top (aligned) / Cancel, with the board name, and asks for THIS project\'s board', async () => {
    reply = state({ toolpaths: 0 });
    const run = onFusionApply(null);
    await waitCard();
    expect(asks).toEqual([{ board: { id: 'bRose123' } }]);
    expect(buttons()).toEqual(['Replace', 'Add on top (aligned)', 'Cancel']);
    expect(card().textContent).toContain('This board is already in the open Fusion design ("Rose").');
    expect(card().querySelector('.pm-prompt-note')).toBeNull(); // no toolpaths: no line
    expect(sent).toHaveLength(0); // nothing leaves before the answer
    press('Cancel');
    await run;
  });

  it('Replace sends the replace target, keeping the project\'s board id', async () => {
    reply = state();
    const run = onFusionApply(null);
    await waitCard();
    press('Replace');
    await waitSent(); await run;
    const p = JSON.parse(sent[0]);
    expect(p.target).toBe('replace');
    expect(p.board.id).toBe('bRose123');
    expect(p.alignWith).toBeUndefined();
  }, 60000);

  it('Add on top (aligned) sends an overlay aligned on the old board; the project adopts the NEW board id', async () => {
    reply = state();
    const run = onFusionApply(null);
    await waitCard();
    press('Add on top (aligned)');
    await waitSent(); await run;
    const p = JSON.parse(sent[0]);
    expect(p.target).toBe('overlay');
    expect(p.alignWith).toBe('bRose123');
    expect(p.board.id).not.toBe('bRose123');
    expect(P.boardId).toBe(p.board.id); // its next Replace targets the new version
  }, 60000);

  it('Cancel sends nothing and releases the Send button', async () => {
    reply = state();
    const run = onFusionApply(null);
    await waitCard();
    press('Cancel');
    await run;
    await new Promise((r) => setTimeout(r, 50));
    expect(sent).toHaveLength(0);
    expect(card()).toBeNull();
    expect(bridge.setFusionActionState).toHaveBeenLastCalledWith(bridge.FUSION_IDLE_LABEL, false);
  });

  it('toolpaths: one line says how many, and that Replace keeps them and points them at the new board (send-keep-cam)', async () => {
    reply = state({ toolpaths: 7 });
    const run = onFusionApply(null);
    await waitCard();
    expect(card().querySelector('.pm-prompt-note').textContent)
      .toBe('This board has 7 toolpaths in Fusion; Replace keeps them and points them at the new board (generate them again after).');
    press('Cancel'); await run;
  });

  it('the menu\'s "Send (replace)" asks too', async () => {
    reply = state();
    const run = onFusionApply(null, { sendTarget: 'replace' });
    await waitCard();
    expect(buttons()[0]).toBe('Replace');
    press('Cancel'); await run;
  });
});

describe('another project\'s board is where the replace would land (two projects, one file)', () => {
  it.each([
    ['other', ['Add beside (new board)', 'Replace the other board', 'Cancel'], 'That board has 2 toolpaths in Fusion.'],
    // a board sent before the owner was written (every board in Fred's files today): it may be his own, so the aligned check too
    ['unknown', ['Add beside (new board)', 'Add on top (aligned)', 'Replace it', 'Cancel'],
      'That board has 2 toolpaths in Fusion; Replace keeps them and points them at the new board (generate them again after).'],
  ])('owner %s: safest first, the safe one focused, nothing sent before a pick', async (owner, labels, note) => {
    reply = state({ scope: 'root', owner, name: null, toolpaths: 2 });
    const run = onFusionApply(null);
    await waitCard();
    expect(buttons()).toEqual(labels);
    expect(card().textContent).toContain(SEND_ASK_CARDS[owner].message());
    expect(card().querySelector('.pm-prompt-note').textContent).toBe(note);
    await new Promise((r) => setTimeout(r, 10));
    expect(document.activeElement.textContent).toBe('Add beside (new board)'); // the safe one takes the focus
    expect(sent).toHaveLength(0);
    press('Cancel'); await run;
    expect(sent).toHaveLength(0);
  });

  it('unknown owner: Add on top (aligned) aligns on the board already there (the legacy root board)', async () => {
    P.boardId = null; // a project saved before board ids, re-sent onto its own pre-owner root board
    reply = state({ scope: 'root', owner: 'unknown', name: null });
    const run = onFusionApply(null);
    await waitCard();
    press('Add on top (aligned)');
    await waitSent(); await run;
    const p = JSON.parse(sent[0]);
    expect([p.target, p.alignWith]).toEqual(['overlay', '']);
    expect(p.board.id).toMatch(/^[a-z]/);
  }, 60000);

  it('Add beside sends a new component with a new board id; the other board is never replaced', async () => {
    reply = state({ scope: 'root', owner: 'other', name: null });
    const run = onFusionApply(null);
    await waitCard();
    press('Add beside (new board)');
    await waitSent(); await run;
    const p = JSON.parse(sent[0]);
    expect(p.target).toBe('newComponent');
    expect(p.board.id).not.toBe('bRose123');
  }, 60000);

  it('Replace the other board is today\'s replace', async () => {
    reply = state({ scope: 'root', owner: 'other', name: null });
    const run = onFusionApply(null);
    await waitCard();
    press('Replace the other board');
    await waitSent(); await run;
    expect(JSON.parse(sent[0]).target).toBe('replace');
  }, 60000);
});

describe('no question', () => {
  it('the board is absent: the Send goes at once', async () => {
    reply = { exists: false, scope: 'root', owner: null, name: null, toolpaths: 0, reason: null };
    const run = onFusionApply(null);
    await waitSent(); await run;
    expect(asks).toHaveLength(1);
    expect(card()).toBeNull();
    expect(JSON.parse(sent[0]).target).toBe('replace');
  }, 60000);

  it.each(['newComponent', 'newDocument'])('an explicit %s pick never asks', async (t) => {
    reply = state();
    const run = onFusionApply(null, { sendTarget: t });
    await waitSent(); await run;
    expect(asks).toHaveLength(0);
    expect(card()).toBeNull();
    expect(JSON.parse(sent[0]).target).toBe(t);
  }, 60000);

  it('no reply within the timeout: the Send goes as before, and it is logged', async () => {
    reply = null; // an older add-in: never answers
    const t0 = Date.now();
    const run = onFusionApply(null);
    await waitSent(); await run;
    expect(Date.now() - t0).toBeGreaterThanOrEqual(SEND_ASK.timeoutMs - 50);
    expect(asks).toHaveLength(1);
    expect(card()).toBeNull();
    expect(JSON.parse(sent[0]).target).toBe('replace');
    expect(globalThis.adsk.fusionSendData.mock.calls.some(([a, d]) => a === 'log' && /no board check reply/.test(d))).toBe(true);
  }, 60000);
});

describe('declared once', () => {
  it('the card for a reply; the overlay target; the loading stage', () => {
    expect(sendAskCard({ exists: false })).toBeNull();
    expect(sendAskCard(state()).key).toBe('same');
    expect(sendAskCard(state({ owner: 'other' })).key).toBe('other');
    expect(sendAskCard(state({ owner: undefined })).key).toBe('unknown'); // not provably this project's
    expect(SEND_TARGETS.find((t) => t.id === 'overlay')).toMatchObject({ ready: true, inMenu: false });
    expect(LOADING_STAGES.sendAsk).toMatchObject({ group: 'waiting', surface: 'card' });
  });
});
