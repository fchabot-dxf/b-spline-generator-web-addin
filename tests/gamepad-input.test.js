/**
 * Fred 2026-12-19: game-controller input for the ROG Ally (its pad = the W3C "standard" Gamepad mapping), every action
 * reassignable (core/gamepad-map.js, the one input map + one stored override), opt-in (Settings > Game controller,
 * default OFF: main/gamepad-switch.js imports main/gamepad-input.js only when on). The D-pad is console-style menu
 * navigation (Fred, "D-pad for menus"). navigator.getGamepads is mocked with standard-mapping pads; the frame poll runs
 * through a queued requestAnimationFrame the test drives frame by frame.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const HTML_DIR = 'bspline-frame-builder/b-spline-gen/html';
const HTML = readFileSync(`${HTML_DIR}/bspline_gen_palette.html`, 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body'), HTML.lastIndexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
const loadBody = () => { document.body.innerHTML = BODY.replace(/^<body[^>]*>/, '').replace(/<\/body>$/, ''); };

// a standard-mapping pad as Chrome reports one: 17 buttons ({ pressed, touched, value }), 4 axes
let _pad = null;
const makePad = ({ buttons = {}, axes = [0, 0, 0, 0] } = {}) => ({
  id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [...axes],
  buttons: Array.from({ length: 17 }, (_, i) => { const v = buttons[i] ?? 0; return { pressed: v > 0.5, touched: v > 0, value: v }; }),
  vibrationActuator: { type: 'dual-rumble', playEffect: vi.fn(() => Promise.resolve('complete')) },
});
const setPad = (opts) => { _pad = opts === null ? null : makePad(opts); };

// the frame poll: requestAnimationFrame queues; frame(t) runs what is queued
let _rafQueue = [];
let _rafCalls = 0;
let _t = 0;
const frame = (dtMs = 16) => { _t += dtMs; const q = _rafQueue; _rafQueue = []; for (const cb of q) cb(_t); };
/** One press of standard button `i`: a frame with it up (primes), one with it down, one with it up again. */
const press = (i) => { setPad({}); frame(); setPad({ buttons: { [i]: 1 } }); frame(); setPad({}); frame(); };

let G = null; // main/gamepad-input.js
// the controller module pulls in the editor + panels it routes to (already loaded in the app): load them ONCE, before any
// test's clock starts (a cold transform on a busy machine passed the per-test timeout, and a timed-out test kept running)
beforeAll(async () => {
  await import('../bspline-frame-builder/b-spline-gen/html/main/gamepad-input.js');
  await import('../bspline-frame-builder/b-spline-gen/html/main/global-events.js');
}, 240000);
beforeEach(async () => {
  localStorage.clear();
  _rafQueue = []; _rafCalls = 0; _t = 0;
  window.requestAnimationFrame = (cb) => { _rafCalls++; _rafQueue.push(cb); return _rafCalls; };
  window.cancelAnimationFrame = () => { _rafQueue = []; };
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [_pad, null, null, null] });
  setPad({});
});
afterEach(() => {
  if (G) G.stopGamepad();
  vi.restoreAllMocks();
});
const start = async (opts = {}) => {
  G = await import('../bspline-frame-builder/b-spline-gen/html/main/gamepad-input.js');
  G.startGamepad({ container: document.getElementById('gamepadSettings'), ...opts });
  frame(); // the priming frame
  return G;
};

describe('(a) the one input map: defaults + one stored override', () => {
  it('the override wins for its action, the rest keep the default; reset restores; a wrong-shaped entry is ignored', async () => {
    const M = await import('../bspline-frame-builder/b-spline-gen/html/core/gamepad-map.js');
    expect(M.resolveGamepadMap()).toEqual(M.DEFAULT_GAMEPAD_MAP);
    expect(M.DEFAULT_GAMEPAD_MAP.undo).toEqual({ button: 2 }); // X
    expect(M.DEFAULT_GAMEPAD_MAP.pan).toEqual({ stick: 0 });
    expect(M.DEFAULT_GAMEPAD_MAP.zoom).toEqual({ axis: 3 });
    M.saveGamepadBinding('undo', { button: 7 });
    expect(JSON.parse(localStorage.getItem(M.GAMEPAD_MAP_KEY))).toEqual({ undo: { button: 7 } });
    const map = M.resolveGamepadMap();
    expect(map.undo).toEqual({ button: 7 });
    expect(map.redo).toEqual({ button: 3 });
    M.saveGamepadBinding('zoom', { button: 4 }); // an axis action given a button: not its field
    expect(M.resolveGamepadMap().zoom).toEqual({ axis: 3 });
    M.resetGamepadBinding('undo');
    expect(M.resolveGamepadMap().undo).toEqual({ button: 2 });
    M.saveGamepadBinding('redo', { button: 0 });
    M.resetGamepadMap();
    expect(localStorage.getItem(M.GAMEPAD_MAP_KEY)).toBe(null);
    expect(M.resolveGamepadMap()).toEqual(M.DEFAULT_GAMEPAD_MAP);
  });

  it('Settings > Assign takes the next button pressed, the loop uses it, Default puts it back', async () => {
    loadBody();
    await start();
    const M = await import('../bspline-frame-builder/b-spline-gen/html/core/gamepad-map.js');
    expect(document.getElementById('gamepadBinding_undo').textContent).toBe('X');
    document.getElementById('gamepadAssign_undo').click();
    expect(document.getElementById('gamepadBinding_undo').textContent).toBe('Press a button…');
    frame(); // the baseline
    setPad({ buttons: { 5: 1 } }); frame(); // RB
    expect(M.resolveGamepadMap().undo).toEqual({ button: 5 });
    expect(document.getElementById('gamepadBinding_undo').textContent).toBe('RB');
    document.getElementById('gamepadReset_undo').click();
    expect(M.resolveGamepadMap().undo).toEqual({ button: 2 });
    expect(document.getElementById('gamepadBinding_undo').textContent).toBe('X');
  });
});

describe('(b) a button runs the real app command', () => {
  const openEditor = async (tab = 'artwork') => {
    const { setEditorTab } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    document.getElementById('svgEditorModal').style.display = 'block';
    setEditorTab(tab);
  };

  it('X reaches the editor undo path (the Ctrl+Z route, global-events.js routedUndo -> editor.undo); Y redo', async () => {
    loadBody();
    const { wireGlobalEvents } = await import('../bspline-frame-builder/b-spline-gen/html/main/global-events.js');
    wireGlobalEvents({});
    await openEditor('artwork');
    const art = [];
    window.svgEditor = { _undoStack: ['a'], _redoStack: ['b'], undo: () => art.push('undo'), redo: () => art.push('redo') };
    await start();
    press(2);
    expect(art).toEqual(['undo']);
    expect(_pad).toBeTruthy();
    press(3);
    expect(art).toEqual(['undo', 'redo']);
  });

  it('RB clicks the NEXT declared tool of the tab (Vector: Select -> Cut); LB the previous (wraps to the last)', async () => {
    loadBody();
    await openEditor('artwork');
    const { EDITOR_TABS } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    const tools = EDITOR_TABS.find((t) => t.id === 'artwork').tools;
    expect(document.getElementById('toolSelect').classList.contains('active')).toBe(true);
    const clicks = [];
    for (const id of tools) document.getElementById(id).addEventListener('click', () => clicks.push(id));
    await start();
    press(5);
    expect(clicks).toEqual([tools[1]]);
    expect(tools[1]).toBe('toolCut');
    press(4);
    expect(clicks).toEqual([tools[1], tools[tools.length - 1]]);
  });

  it('A with nothing focused in the editor clicks Apply; the rumble plays only with Haptic feedback on', async () => {
    loadBody();
    await openEditor('artwork');
    let applied = 0;
    document.getElementById('editorApply').addEventListener('click', () => applied++);
    localStorage.setItem('bspline.editor.hapticEnabled', '0');
    const H = await import('../bspline-frame-builder/b-spline-gen/html/core/haptics.js');
    H.setHapticEnabled(false);
    await start();
    press(0);
    expect(applied).toBe(1);
    expect(_pad.vibrationActuator.playEffect).not.toHaveBeenCalled();
    H.setHapticEnabled(true);
    setPad({}); frame(); setPad({ buttons: { 0: 1 } }); const p = _pad; frame();
    expect(applied).toBe(2);
    expect(p.vibrationActuator.playEffect).toHaveBeenCalledWith('dual-rumble', expect.objectContaining({ duration: expect.any(Number) }));
  });

  it('holding L3 makes the pointer events read Alt (the Pixel brush flips Raise <-> Lower); R3 Shift', async () => {
    loadBody();
    await start();
    const seen = [];
    document.body.addEventListener('pointerdown', (e) => seen.push([e.altKey, e.shiftKey]));
    setPad({ buttons: { 10: 1 } }); frame();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    setPad({ buttons: { 11: 1 } }); frame();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    setPad({}); frame();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(seen).toEqual([[true, false], [false, true], [false, false]]);
  });
});

describe('(c) the D-pad: menus, sliders, tabs', () => {
  it('right / left on a focused real sidebar slider step it by its step and fire input + change; down / up move the focus', async () => {
    loadBody();
    const slider = [...document.querySelectorAll('.cad-sidebar input[type="range"]')].find((s) => !s.disabled && Number(s.step) > 0);
    expect(slider).toBeTruthy();
    const step = Number(slider.step);
    const before = Math.round((Number(slider.min) + step * Math.round((Number(slider.max) - Number(slider.min)) / step / 2)) * 1e6) / 1e6;
    slider.value = String(before); // on its step grid, mid-range
    const events = [];
    slider.addEventListener('input', () => events.push('input'));
    slider.addEventListener('change', () => events.push('change'));
    slider.focus();
    await start();
    press(15); // right
    expect(Number(slider.value)).toBeCloseTo(before + step, 9);
    expect(events).toEqual(['input', 'change']);
    press(14); // left
    expect(Number(slider.value)).toBeCloseTo(before, 9);
    expect(events).toEqual(['input', 'change', 'input', 'change']);
    press(13); // down: the next control, with the ring
    const next = document.activeElement;
    expect(next).not.toBe(slider);
    expect(next.classList.contains(G.GAMEPAD_FOCUS_CLASS)).toBe(true);
    expect(document.querySelector('.cad-sidebar').contains(next)).toBe(true);
    press(12); // up: back to the slider
    expect(document.activeElement).toBe(slider);
    expect(next.classList.contains(G.GAMEPAD_FOCUS_CLASS)).toBe(false);
  });

  it('down moves through the real Download menu\'s items, A picks one (its own action runs), focus goes back to the button', async () => {
    loadBody();
    const { bindDownloadMenu } = await import('../bspline-frame-builder/b-spline-gen/html/main/header-controls.js');
    const { DOWNLOAD_FORMATS, downloadItemId, DOWNLOAD_MENU_ID } = await import('../bspline-frame-builder/b-spline-gen/html/main/download-menu.js');
    const picked = [];
    bindDownloadMenu(Object.fromEntries(DOWNLOAD_FORMATS.map((f) => [f.id, () => picked.push(f.id)])));
    const btn = document.getElementById('btnDownload'), menu = document.getElementById(DOWNLOAD_MENU_ID);
    btn.focus();
    await start();
    press(13); press(12); // down + up: the D-pad's focus is on the Download button
    expect(document.activeElement).toBe(btn);
    press(0); // A opens the menu
    expect(menu.hidden).toBe(false);
    press(13);
    expect(document.activeElement.id).toBe(downloadItemId(DOWNLOAD_FORMATS[0].id));
    press(13);
    expect(document.activeElement.id).toBe(downloadItemId(DOWNLOAD_FORMATS[1].id));
    press(0); // A picks it
    expect(picked).toEqual([DOWNLOAD_FORMATS[1].id]);
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(btn);
    // B closes an open menu (one level back) without picking
    press(0); press(13);
    expect(menu.hidden).toBe(false);
    press(1);
    expect(menu.hidden).toBe(true);
    expect(picked).toEqual([DOWNLOAD_FORMATS[1].id]);
    expect(document.activeElement).toBe(btn);
  });

  it('left / right switch the editor tabs (the tab buttons\' own click)', async () => {
    loadBody();
    const { setEditorTab, getEditorTab } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    document.getElementById('svgEditorModal').style.display = 'block';
    setEditorTab('artwork');
    const clicked = [];
    for (const b of document.querySelectorAll('[data-editor-tab]')) b.addEventListener('click', () => { clicked.push(b.dataset.editorTab); setEditorTab(b.dataset.editorTab); });
    await start();
    press(15);
    expect(clicked).toEqual(['lattice']);
    expect(getEditorTab()).toBe('lattice');
    press(14);
    expect(getEditorTab()).toBe('artwork');
  });
});

describe('(d) the right trigger reaches the Pixel brush\'s pressure', () => {
  it('RT held: the brush reads its value (over a pen\'s); released: the pen / 1 again', async () => {
    const { pressureOf } = await import('../bspline-frame-builder/b-spline-gen/html/main/height-panel.js');
    expect(pressureOf({ pointerType: 'touch' })).toBe(1);
    loadBody();
    await start();
    setPad({ buttons: { 7: 0.6 } }); frame();
    expect(pressureOf({ pointerType: 'touch' })).toBe(0.6);
    expect(pressureOf({ pointerType: 'pen', pressure: 0.3 })).toBe(0.6);
    setPad({ buttons: { 7: 0.25 } }); frame();
    expect(pressureOf({ pointerType: 'mouse' })).toBe(0.25);
    setPad({}); frame();
    expect(pressureOf({ pointerType: 'touch' })).toBe(1);
    expect(pressureOf({ pointerType: 'pen', pressure: 0.3 })).toBe(0.3);
  });

  it('LT held + right stick up steps the Vector stroke width up (its + button); without LT the stick zooms instead', async () => {
    loadBody();
    const { setEditorTab } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    document.getElementById('svgEditorModal').style.display = 'block';
    setEditorTab('artwork');
    const clicks = [];
    document.getElementById('editorStrokeWidthPlus').addEventListener('click', () => clicks.push('+'));
    document.getElementById('editorStrokeWidthMinus').addEventListener('click', () => clicks.push('-'));
    await start();
    setPad({ buttons: { 6: 1 }, axes: [0, 0, 0, -1] }); frame();
    expect(clicks).toEqual(['+']);
    setPad({ buttons: { 6: 1 }, axes: [0, 0, 0, 1] }); frame(200);
    expect(clicks).toEqual(['+', '-']);
    setPad({ axes: [0, 0, 0, -1] }); frame(200);
    expect(clicks).toEqual(['+', '-']);
  });
});

describe('(e) switch off: nothing is imported, listened to or polled', () => {
  const settings = () => { document.body.innerHTML = '<input type="checkbox" id="gamepadEnabled"><div id="gamepadSettings" hidden></div>'; };

  it('off (the default): the controller module is not loaded, no gamepad listener, no frame poll', async () => {
    settings();
    const { bindGamepadSwitch } = await import('../bspline-frame-builder/b-spline-gen/html/main/gamepad-switch.js');
    const load = vi.fn(() => import('../bspline-frame-builder/b-spline-gen/html/main/gamepad-input.js'));
    const added = vi.spyOn(window, 'addEventListener');
    bindGamepadSwitch(null, { load });
    expect(document.getElementById('gamepadEnabled').checked).toBe(false);
    expect(load).not.toHaveBeenCalled();
    expect(added.mock.calls.filter(([t]) => /gamepad/.test(t))).toEqual([]);
    expect(_rafCalls).toBe(0);
    // on: loaded, started (a pad is connected: the poll runs); off again: stopped, the listeners gone
    const cb = document.getElementById('gamepadEnabled');
    cb.checked = true; cb.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(document.getElementById('gamepadSettings').hidden).toBe(false));
    expect(load).toHaveBeenCalledTimes(1);
    expect(added.mock.calls.filter(([t]) => t === 'gamepadconnected').length).toBe(1);
    expect(_rafCalls).toBeGreaterThan(0);
    const removed = vi.spyOn(window, 'removeEventListener');
    cb.checked = false; cb.dispatchEvent(new Event('change'));
    expect(removed.mock.calls.filter(([t]) => t === 'gamepadconnected').length).toBe(1);
    expect(document.getElementById('gamepadSettings').hidden).toBe(true);
    const calls = _rafCalls;
    frame(); frame();
    expect(_rafCalls).toBe(calls);
    expect(localStorage.getItem('bspline.gamepad.enabled')).toBe('0');
  });

  it('the switch and the header import no controller module statically (only the lazy import())', () => {
    const sw = readFileSync(`${HTML_DIR}/main/gamepad-switch.js`, 'utf8');
    const staticImports = [...sw.matchAll(/^import .* from '([^']+)'/gm)].map((m) => m[1]);
    expect(staticImports).toEqual(['../core/gamepad-enabled.js']);
    expect(sw).toMatch(/import\('\.\/gamepad-input\.js'\)/);
    const hc = readFileSync(`${HTML_DIR}/main/header-controls.js`, 'utf8');
    expect(hc).not.toMatch(/gamepad-input|gamepad-map/);
  });
});

describe('(f) dead zone', () => {
  it('a stick inside the dead zone turns / zooms nothing; past it, the view turns', async () => {
    loadBody();
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const wheels = [];
    canvas.addEventListener('wheel', (e) => wheels.push(e.deltaY));
    const preview = { _canvas: canvas, orbitBy: vi.fn() }; // core/preview/index.js: _canvas + orbitBy(dx, dy)
    const M = await import('../bspline-frame-builder/b-spline-gen/html/core/gamepad-map.js');
    const dz = M.GAMEPAD_TUNING.stickDeadzone;
    await start({ preview });
    setPad({ axes: [dz * 0.6, dz * 0.6, 0, M.GAMEPAD_TUNING.axisDeadzone * 0.9] }); frame(); frame();
    expect(preview.orbitBy).not.toHaveBeenCalled();
    expect(wheels).toEqual([]);
    setPad({ axes: [0.9, 0, 0, -0.9] }); frame();
    expect(preview.orbitBy).toHaveBeenCalledTimes(1);
    expect(preview.orbitBy.mock.calls[0][0]).toBeGreaterThan(0);
    expect(wheels.length).toBe(1);
    expect(wheels[0]).toBeLessThan(0); // stick up = zoom in (the wheel's negative deltaY)
  });
});

describe('(g) right stick sideways pans (Fred 2026-12-20)', () => {
  it('outside the editor: the 3D view pans sideways (panBy), it does not turn or zoom', async () => {
    loadBody();
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const wheels = [];
    canvas.addEventListener('wheel', (e) => wheels.push(e.deltaY));
    const preview = { _canvas: canvas, orbitBy: vi.fn(), panBy: vi.fn() };
    await start({ preview });
    setPad({ axes: [0, 0, 0.9, 0] }); frame(); frame();
    expect(preview.panBy).toHaveBeenCalled();
    const [dx, dy] = preview.panBy.mock.calls.at(-1);
    expect(dx).toBeGreaterThan(0);
    expect(dy).toBe(0);
    expect(preview.orbitBy).not.toHaveBeenCalled();
    expect(wheels).toEqual([]);
  });

  it('is one declared, reassignable action on the right stick X by default', async () => {
    const M = await import('../bspline-frame-builder/b-spline-gen/html/core/gamepad-map.js');
    const a = M.GAMEPAD_ACTIONS.find((x) => x.id === 'panSide');
    expect(a && a.kind).toBe('axis');
    expect(M.DEFAULT_GAMEPAD_MAP.panSide).toEqual({ axis: 2 });
    expect(M.resolveGamepadMap({ panSide: { axis: 0 } }).panSide).toEqual({ axis: 0 });
  });

  it('in the 2D editor: right stick right drags the canvas sideways (view cx moves, cy untouched)', async () => {
    loadBody();
    const { setEditorTab } = await import('../bspline-frame-builder/b-spline-gen/html/main/editor-tabs.js');
    document.getElementById('svgEditorModal').style.display = 'block';
    setEditorTab('artwork');
    const viewbox = vi.fn();
    window.svgEditor = { _draw: { viewbox, node: document.createElement('div') }, _view: { cx: 50, cy: 40, zoom: 1 }, _mW: 100, _mH: 80 };
    await start();
    setPad({ axes: [0, 0, 0.9, 0] }); frame(); frame();
    expect(viewbox).toHaveBeenCalled();
    expect(window.svgEditor._view.cx).toBeLessThan(50); // the panViewBy of a rightward drag moves the view centre left
    expect(window.svgEditor._view.cy).toBe(40);
    delete window.svgEditor;
  });

  it('Settings > Assign lists it, and a saved override without panSide still gets the default', async () => {
    loadBody();
    const M = await import('../bspline-frame-builder/b-spline-gen/html/core/gamepad-map.js');
    localStorage.setItem(M.GAMEPAD_MAP_KEY, JSON.stringify({ undo: { button: 7 } }));
    await start();
    expect(document.getElementById('gamepadAssign_panSide')).not.toBeNull();
    expect(M.resolveGamepadMap().panSide).toEqual({ axis: 2 });
    expect(M.resolveGamepadMap().undo).toEqual({ button: 7 });
  });
});
