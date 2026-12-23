/**
 * Audit quick fix 8 (H3): the editor header's narrow-screen overflow menu (Download SVG / Clear) is the app's one picker
 * (main/icon-select.js over a <select>, AGENTS.md rule 2), not a hand-built popover. Real DOM shape: the palette's header
 * markup (the two inline buttons inside #editorHeaderMoreMenu, the empty <select>), the real initHeaderOverflowMenu.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { initHeaderOverflowMenu, HEADER_MORE_ACTIONS } from '../bspline-frame-builder/b-spline-gen/html/editor/editor-drawer.js';

describe('editor header overflow picker', () => {
  let download, clear;
  beforeEach(() => {
    document.body.innerHTML = `<div class="editor-header-actions">
      <div id="editorHeaderMoreMenu"><button id="editorDownload">Download SVG</button><button id="editorClear">Clear</button></div>
      <select id="editorHeaderMoreSelect" aria-label="More actions"></select>
      <button id="editorCancel">Cancel</button></div>`;
    download = vi.fn(); clear = vi.fn();
    document.getElementById('editorDownload').addEventListener('click', download);
    document.getElementById('editorClear').addEventListener('click', clear);
    vi.useFakeTimers();
    initHeaderOverflowMenu();
  });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });

  it('declares the two actions and mounts the shared picker: the chip is the trigger, the grid one tile per action', () => {
    expect(HEADER_MORE_ACTIONS.map((a) => a.buttonId)).toEqual(['editorDownload', 'editorClear']);
    const pick = document.getElementById('editorHeaderMorePick');
    expect(pick.classList.contains('icon-select')).toBe(true);
    const chip = document.getElementById('editorHeaderMore');
    expect(chip.classList.contains('icon-select-button')).toBe(true);
    expect(chip.textContent).toContain('\u22EE');
    chip.click();
    const grid = pick.querySelector('.icon-select-grid');
    expect(grid.style.display).toBe('grid');
    expect([...grid.querySelectorAll('.icon-select-option')].map((t) => t.getAttribute('aria-label'))).toEqual(['Download SVG', 'Clear']);
  });

  it('a tile clicks the real header button, and the same action fires again on the next pick', () => {
    const chip = document.getElementById('editorHeaderMore');
    const tile = (v) => document.querySelector(`#editorHeaderMorePick .icon-select-option[data-value="${v}"]`);
    chip.click(); tile('download').click(); vi.runAllTimers();
    expect(download).toHaveBeenCalledTimes(1);
    expect(clear).not.toHaveBeenCalled();
    chip.click(); tile('download').click(); vi.runAllTimers();
    expect(download).toHaveBeenCalledTimes(2);
    chip.click(); tile('clear').click(); vi.runAllTimers();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(document.getElementById('editorHeaderMoreSelect').value).toBe('');
  });

  it('the action runs after the tile click has finished bubbling (the Clear menu closes on any other click)', () => {
    const chip = document.getElementById('editorHeaderMore');
    chip.click();
    document.querySelector('#editorHeaderMorePick .icon-select-option[data-value="clear"]').click();
    expect(clear).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(clear).toHaveBeenCalledTimes(1);
  });

  it('the old hand-built popover is gone', () => {
    const src = readFileSync('bspline-frame-builder/b-spline-gen/html/editor/editor-drawer.js', 'utf8');
    expect(src).not.toMatch(/function position\(\)/);
    expect(src).not.toMatch(/classList\.add\('open'\)/);
    const css = readFileSync('bspline-frame-builder/styles/editor.css', 'utf8');
    expect(css).not.toMatch(/#editorHeaderMoreMenu\.open/);
  });
});
