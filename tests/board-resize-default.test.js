/**
 * Fred 2026-12-31 ("default to scale shape please"): a NEW board's "When the size changes" is Scale to fit (P.boardResizeMode
 * 'fit'). A saved board must not change (AGENTS.md rule 3): one saved with the key keeps it; one saved before the key existed
 * (2026-12-27) loads on 'keep' through MIGRATIONS 'board-resize-keep-legacy'. Real state.js + snapshot-manager.js + app-init.js
 * migrations (heavy siblings mocked as tests/default-not-aliased.test.js does).
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('../bspline-frame-builder/b-spline-gen/html/main/stamp-mask-manager.js', () => ({
  updateStampMasks: vi.fn(async () => true),
  refreshAllStampMasks: vi.fn(async () => {}),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/engine.js', () => ({ scheduleRebuild: vi.fn(), rebuild: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/sculpt-interaction.js', () => ({ updatePreviewSculptMode: vi.fn(), sculptClear: vi.fn() }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/core/terrain.js', () => ({ resolveGrid: vi.fn(() => ({ nx: 10, nz: 10 })) }));
vi.mock('../bspline-frame-builder/b-spline-gen/html/main/app-init.js', async (importOriginal) => ({
  ...(await importOriginal()),
  refreshDrape: vi.fn(async () => {}),
  announceBrickSettingsRestored: vi.fn(),
}));
vi.mock('../bspline-frame-builder/b-spline-gen/html/editor/layers.js', async (importOriginal) => ({ ...(await importOriginal()), renderLayersPanel: vi.fn() }));

import { P, DEFAULT } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { resizeModeOf } from '../bspline-frame-builder/b-spline-gen/html/core/board-scale.js';
import { applySnapshot } from '../bspline-frame-builder/b-spline-gen/html/main/snapshot-manager.js';
import { syncBoardScaleUI } from '../bspline-frame-builder/b-spline-gen/html/main/board-scale.js';

const HTML = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');

describe('a NEW board starts on Scale to fit', () => {
  it('a fresh P and DEFAULT read fit', () => {
    expect(DEFAULT.boardResizeMode).toBe('fit');
    expect(P.boardResizeMode).toBe('fit');
    expect(resizeModeOf(P)).toBe('fit');
  });

  it('the size control shows Scale to fit pressed', () => {
    const body = HTML.slice(HTML.indexOf('<body'), HTML.indexOf('</body>') + 7).replace(/<script[\s\S]*?<\/script>/g, '')
      .replace(/^<body[^>]*>/, '').replace(/<\/body>$/, '');
    document.body.innerHTML = body;
    syncBoardScaleUI();
    const g = document.querySelector('#boardResizeModeGroup');
    expect(g.querySelector('[data-value="fit"]').getAttribute('aria-pressed')).toBe('true');
    expect(g.querySelector('[data-value="keep"]').getAttribute('aria-pressed')).toBe('false');
    document.body.innerHTML = '';
  });
});

describe('a saved board does not change', () => {
  it('a project saved before the choice existed loads on Keep sizes', async () => {
    P.boardResizeMode = 'fit';
    await applySnapshot({ P: { widthIn: 10, heightIn: 12 } }, null, { source: 'load' });
    expect(P.boardResizeMode).toBe('keep');
    expect(resizeModeOf(P)).toBe('keep');
  });

  it('a project saved on Keep sizes keeps it', async () => {
    P.boardResizeMode = 'fit';
    await applySnapshot({ P: { widthIn: 10, boardResizeMode: 'keep' } }, null, { source: 'load' });
    expect(P.boardResizeMode).toBe('keep');
  });

  it('a project saved on Scale to fit keeps it', async () => {
    P.boardResizeMode = 'keep';
    await applySnapshot({ P: { widthIn: 10, boardResizeMode: 'fit' } }, null, { source: 'load' });
    expect(P.boardResizeMode).toBe('fit');
  });
});
