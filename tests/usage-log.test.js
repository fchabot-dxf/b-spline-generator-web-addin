/**
 * Fred's usage log (main/usage-log.js): owner-only (the saved edit password), one capture listener over a declared control
 * table, capped storage, batched authed upload, the Settings > Help row. Runs on the REAL palette's Settings markup.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { createUsageLogger, USAGE_LOG, usageLogStatusText, bindUsageLogSettings, controlLabel } from '../bspline-frame-builder/b-spline-gen/html/main/usage-log.js';
import { setEditPassword, EDIT_PASSWORD } from '../bspline-frame-builder/b-spline-gen/html/main/edit-password.js';
import { SETTINGS_TABS } from '../bspline-frame-builder/b-spline-gen/html/main/settings-tabs.js';
import { summarize } from '../tools/usage-report.mjs';

const DUMMY = 'dummy-test-password';
const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');

const mkLogger = (over = {}) => createUsageLogger({ requireTrusted: false, schedule: () => 1, tier: () => 'easy', ...over });
function page() {
  document.body.innerHTML = `
    <div class="cad-sidebar"><div class="panel panel-board"><div class="panel-header">Board</div>
      <div id="w"><button id="btnA" data-ui-label="Relief"><span>inner</span></button><input id="sl" type="range"><input id="name" type="text"></div>
    </div></div>
    <div id="editPasswordSection"><input id="pw" type="password"></div>
    <div id="svgEditorModal"><button id="edBtn">Node</button></div>`;
}
const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const change = (el) => el.dispatchEvent(new Event('change', { bubbles: true }));

beforeEach(() => { localStorage.clear(); setEditPassword(null); page(); });
afterEach(() => vi.unstubAllGlobals());

describe('owner only', () => {
  it('records nothing without the saved edit password, records with it', () => {
    const lg = mkLogger(); lg.start();
    click(document.getElementById('btnA'));
    expect(lg.count()).toBe(0);
    localStorage.setItem(EDIT_PASSWORD.storageKey, DUMMY);
    click(document.getElementById('btnA'));
    expect(lg.count()).toBe(1);
    lg.stop();
  });
  it('a code-dispatched (untrusted) event is not "what he reached for" by default', () => {
    localStorage.setItem(EDIT_PASSWORD.storageKey, DUMMY);
    const lg = createUsageLogger({ schedule: () => 1 }); lg.start();
    click(document.getElementById('btnA'));
    expect(lg.count()).toBe(0);
    lg.stop();
  });
});

describe('what is recorded', () => {
  beforeEach(() => localStorage.setItem(EDIT_PASSWORD.storageKey, DUMMY));
  it('a tap: id, label, panel, tier, view, width; a click on a child counts for its button', () => {
    const lg = mkLogger(); lg.start();
    click(document.querySelector('#btnA span'));
    const [e] = lg.events();
    expect(e).toMatchObject({ kind: 'tap', id: 'btnA', label: 'Relief', panel: 'panel-board', tier: 'easy', view: 'easy-view', w: window.innerWidth });
    expect(typeof e.t).toBe('number');
    lg.stop();
  });
  it('a change on a slider / text box records THAT it changed, never a value; the editor is its own view', () => {
    const lg = mkLogger(); lg.start();
    const t = document.getElementById('name'); t.value = 'SECRET TEXT'; change(t);
    change(document.getElementById('sl'));
    click(document.getElementById('edBtn'));
    const ev = lg.events();
    expect(ev.map((e) => [e.kind, e.id, e.view])).toEqual([['change', 'name', 'easy-view'], ['change', 'sl', 'easy-view'], ['tap', 'edBtn', 'editor']]);
    expect(JSON.stringify(ev)).not.toContain('SECRET TEXT');
    lg.stop();
  });
  it('a password field and the edit-password section are never recorded', () => {
    const lg = mkLogger(); lg.start();
    const pw = document.getElementById('pw'); pw.value = 'hunter2'; change(pw); click(pw);
    expect(lg.count()).toBe(0);
    lg.stop();
  });
  it('labels are trimmed to 40 chars', () => {
    document.getElementById('btnA').removeAttribute('data-ui-label');
    document.getElementById('btnA').textContent = `  ${'x'.repeat(100)}  `;
    expect(controlLabel(document.getElementById('btnA')).length).toBe(40);
  });
});

describe('storage', () => {
  beforeEach(() => localStorage.setItem(EDIT_PASSWORD.storageKey, DUMMY));
  it('the cap drops the OLDEST events', () => {
    const lg = mkLogger(); lg.start();
    const all = Array.from({ length: USAGE_LOG.cap + 5 }, (_, i) => JSON.stringify({ n: i + 1, t: i, kind: 'tap', id: `c${i}`, label: '', panel: '', tier: 'easy', view: 'sidebar', w: 1 }));
    localStorage.setItem(USAGE_LOG.eventsKey, all.join('\n'));
    click(document.getElementById('btnA')); // one more: flush trims to the cap
    const ev = lg.events();
    expect(ev.length).toBe(USAGE_LOG.cap);
    expect(ev[0].id).toBe('c6');         // c0..c5 (6 oldest of cap+6) dropped
    expect(ev[ev.length - 1].id).toBe('btnA');
    lg.stop();
  });
  it('writes are batched: no storage write per click', () => {
    const writes = [];
    const storage = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => { writes.push(k); localStorage.setItem(k, v); } };
    const lg = mkLogger({ storage }); lg.start();
    for (let i = 0; i < 20; i++) click(document.getElementById('btnA'));
    expect(writes.filter((k) => k === USAGE_LOG.eventsKey).length).toBe(0);
    lg.flush();
    expect(writes.filter((k) => k === USAGE_LOG.eventsKey).length).toBe(1);
    expect(lg.count()).toBe(20);
    lg.stop();
  });
});

describe('upload', () => {
  beforeEach(() => localStorage.setItem(EDIT_PASSWORD.storageKey, DUMMY));
  const api = () => 'https://w.test/';
  it('PUTs the new events once, with the Bearer password, to /usage/<device>; the next call sends only newer ones', async () => {
    const f = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    const lg = mkLogger({ fetchImpl: f, apiUrl: api }); lg.start();
    click(document.getElementById('btnA')); change(document.getElementById('sl'));
    expect(await lg.upload()).toBe(true);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe(`https://w.test/usage/${lg.deviceId()}`);
    expect(init.method).toBe('PUT');
    expect(init.headers.Authorization).toBe(`Bearer ${DUMMY}`);
    const body = JSON.parse(init.body);
    expect(body.events.map((e) => e.id)).toEqual(['btnA', 'sl']);
    expect(body.label).toMatch(/^(phone|desktop) \d+$/);
    expect(await lg.upload()).toBe(false);        // nothing new
    click(document.getElementById('btnA'));
    await lg.upload();
    expect(JSON.parse(f.mock.calls[1][1].body).events.map((e) => e.n)).toEqual([3]);
    lg.stop();
  });
  it('a refused upload (401) keeps the events for next time; a public device never uploads', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 401 }));
    const lg = mkLogger({ fetchImpl: f, apiUrl: api }); lg.start();
    click(document.getElementById('btnA'));
    expect(await lg.upload()).toBe(false);
    f.mockResolvedValue(new Response('{}', { status: 200 }));
    expect(await lg.upload()).toBe(true);
    setEditPassword(null); click(document.getElementById('btnA'));
    f.mockClear();
    expect(await lg.upload()).toBe(false);
    expect(f).not.toHaveBeenCalled();
    lg.stop();
  });
});

describe('Settings > Help row', () => {
  it('is declared in the Help tab, in the real markup, and shows the count', () => {
    expect(SETTINGS_TABS.find((t) => t.id === 'help').rows).toContain('usageLogSection');
    const BODY = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '');
    document.body.innerHTML = BODY;
    expect(document.getElementById('usageLogSection')).toBeTruthy();
    localStorage.setItem(EDIT_PASSWORD.storageKey, DUMMY);
    const lg = mkLogger(); lg.start();
    bindUsageLogSettings(lg);
    expect(document.getElementById('usageLogStatus').textContent).toBe('Usage log: on (owner device) · 0 events');
    click(document.getElementById('usageLogDownload')); // its own controls are not logged
    expect(lg.count()).toBe(0);
    click(document.getElementById('btnOpenProjectManager') || document.querySelector('button:not(#usageLogDownload):not(#usageLogClear)'));
    lg.flush();
    expect(document.getElementById('usageLogStatus').textContent).toBe('Usage log: on (owner device) · 1 events');
    click(document.getElementById('usageLogClear'));
    expect(document.getElementById('usageLogStatus').textContent).toBe('Usage log: on (owner device) · 0 events');
    lg.stop();
    expect(usageLogStatusText(false, 0)).toContain('off');
  });
});

describe('tools/usage-report.mjs', () => {
  it('splits by control, panel, view, tier and phone vs desktop', () => {
    const e = (o) => ({ kind: 'tap', id: 'a', label: '', panel: 'p1', tier: 'easy', view: 'sidebar', w: 1280, ...o });
    const s = summarize([e({}), e({}), e({ id: 'b', w: 390, tier: 'full', panel: 'p2' })]);
    expect(s.controls[0]).toEqual(['a [tap]', 2]);
    expect(Object.fromEntries(s.devices)).toEqual({ desktop: 2, phone: 1 });
    expect(Object.fromEntries(s.tiers)).toEqual({ easy: 2, full: 1 });
    expect(Object.fromEntries(s.panels)).toEqual({ p1: 2, p2: 1 });
  });
});
