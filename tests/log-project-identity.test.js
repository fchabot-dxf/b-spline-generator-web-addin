/**
 * Settings > Save log names the open project (Fred 2026-12-30): in diagnostics.fields ("project" line, so the text dump
 * has it too) and as a top-level `project` object -- name, where it is saved (the app's only save target is the cloud
 * Projects store), the dirty flag and the worker record URL; and Settings > "Copy project link" copies that URL.
 * Never a password, key or file id.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { markDirty, markClean, isDirty } from '../bspline-frame-builder/b-spline-gen/html/core/dirty.js';

const H = '../bspline-frame-builder/b-spline-gen/html';
const URL1 = 'https://w.example/projects/Kitchen%2FOak%20sign';
let _open = 'Kitchen/Oak sign';
let _saveOk = true;
const saves = [];
const picks = [];
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/cloud-project-manager.js', async (orig) => {
  const real = await orig();
  const dirty = await import('../bspline-frame-builder/b-spline-gen/html/core/dirty.js');
  return {
    ...real,
    currentProjectInfo: () => ({ name: _open, location: _open ? 'cloud Projects' : 'unsaved', dirty: dirty.isDirty(), url: _open ? URL1 : null, urlNote: 'n' }),
    quickSave: async () => { saves.push(1); if (_saveOk) dirty.markClean(); },
  };
});
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/confirm-dialog.js', () => ({ choiceDialog: async () => picks.shift() }));
const toasts = [];
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/toast.js', () => ({ showToast: (t) => toasts.push(t) }));

describe('Save log: which project is open', () => {
  it('the log JSON carries the project name, location, dirty flag and record URL, in fields and top-level', async () => {
    const pm = await import(H + '/main/cloud-project-manager.js');
    (await import(H + '/main/copy-diagnostics.js')).setProjectInfoSource(pm.currentProjectInfo); // the mocked one
    document.body.innerHTML = '<span id="build-badge">v1</span>';
    const { diagnosticsData } = await import(H + '/main/copy-diagnostics.js');
    const { logReport } = await import(H + '/core/action-log.js');
    _open = 'Kitchen/Oak sign'; markDirty();
    const log = JSON.parse(logReport(null, undefined, diagnosticsData()));
    expect(log.project).toMatchObject({ name: 'Kitchen/Oak sign', location: 'cloud Projects', dirty: true, url: URL1 });
    expect(log.diagnostics.fields.project).toContain(`"Kitchen/Oak sign" (cloud Projects), unsaved changes, record ${URL1}`);
    expect(log.diagnostics.text).toContain('project: "Kitchen/Oak sign"');
    _open = null; markClean();
    const log2 = JSON.parse(logReport(null, undefined, diagnosticsData()));
    expect(log2.project).toMatchObject({ name: null, location: 'unsaved', dirty: false, url: null });
    expect(log2.diagnostics.fields.project).toBe('no name (unsaved), no unsaved changes');
  });
});

describe('Settings > Copy project link', () => {
  let copied;
  beforeEach(() => {
    copied = [];
    toasts.length = 0; saves.length = 0; picks.length = 0; _saveOk = true; _open = 'Kitchen/Oak sign'; markClean();
    Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText: async (t) => { copied.push(t); } }, configurable: true });
    document.body.innerHTML = '<button id="btnCopyProjectLink" disabled title="Save to cloud Projects first"></button>';
  });

  it('disabled with no cloud project, enabled with one', async () => {
    const { syncProjectLinkButton, copyProjectLink } = await import(H + '/main/copy-log.js');
    _open = null; syncProjectLinkButton();
    const b = document.getElementById('btnCopyProjectLink');
    expect(b.disabled).toBe(true); expect(b.title).toBe('Save to cloud Projects first');
    expect(await copyProjectLink()).toBe(false); expect(copied).toEqual([]);
    _open = 'Kitchen/Oak sign'; syncProjectLinkButton();
    expect(b.disabled).toBe(false);
  });

  it('a saved project copies the record URL with a Copied toast, no question', async () => {
    const { copyProjectLink } = await import(H + '/main/copy-log.js');
    expect(await copyProjectLink()).toBe(true);
    expect(copied).toEqual([URL1]); expect(toasts).toEqual(['Copied']); expect(saves.length).toBe(0);
  });

  it('unsaved changes: "Copy last saved" copies without saving, and says so', async () => {
    const { copyProjectLink } = await import(H + '/main/copy-log.js');
    markDirty(); picks.push('last');
    await copyProjectLink();
    expect(copied).toEqual([URL1]); expect(saves.length).toBe(0); expect(isDirty()).toBe(true);
    expect(toasts).toEqual(['Link shows the last saved version']);
  });

  it('unsaved changes: "Save & copy" runs the normal Save, then copies; Cancel does neither', async () => {
    const { copyProjectLink } = await import(H + '/main/copy-log.js');
    markDirty(); picks.push('cancel');
    await copyProjectLink();
    expect(copied).toEqual([]); expect(saves.length).toBe(0);
    picks.push('save');
    await copyProjectLink();
    expect(saves.length).toBe(1); expect(copied).toEqual([URL1]); expect(isDirty()).toBe(false);
  });

  it('unsaved changes: a Save that did not finish copies nothing', async () => {
    const { copyProjectLink } = await import(H + '/main/copy-log.js');
    markDirty(); _saveOk = false; picks.push('save');
    expect(await copyProjectLink()).toBe(false);
    expect(copied).toEqual([]);
  });
});
