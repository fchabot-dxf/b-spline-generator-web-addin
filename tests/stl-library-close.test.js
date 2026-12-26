/**
 * Owner 2026-12-26 (iPad Chrome, landscape): "There's no way to exit the library without choosing a mesh". The sheet window was
 * built with an inline `height:100vh` inside the 100dvh overlay (editor.css). On the iPad 100vh = 768 and 100dvh = 682, so the
 * centred window ran 43 px past the top and the header with the close button was off screen. The window is sized by CSS to the
 * VISIBLE viewport (100dvh, 100vh only as the fallback), like the other full-screen modals. Stubbed fetch, NO network.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { openStlLibrarySheet } from '../bspline-frame-builder/b-spline-gen/html/main/stl-library-sheet.js';
import { SMITHSONIAN_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smithsonian.js';

const CSS = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8').replace(/\r\n/g, '\n');
const fetchImpl = vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
beforeEach(() => { document.body.innerHTML = ''; });
afterEach(() => { for (const o of document.querySelectorAll('.cad-modal-overlay')) o.remove(); });

describe('library sheet: the close button stays reachable', () => {
  it('the window is not sized inline by 100vh (the large viewport)', () => {
    openStlLibrarySheet({ source: SMITHSONIAN_SOURCE, fetchImpl, onPick: vi.fn() });
    const win = document.querySelector('.stl-lib-window');
    expect(win.getAttribute('style') || '').not.toMatch(/100vh/);
  });
  it('its stylesheet rule sizes it to the visible viewport: 100dvh, with 100vh only as the fallback before it', () => {
    const rule = (CSS.match(/\.stl-lib-window \{[^}]*\}/) || [''])[0];
    expect(rule).toMatch(/height: 100vh !important;\s*height: 100dvh !important;/);
    expect(rule).toMatch(/max-height: 100dvh !important/);
  });
  it('the lightbox picture is bounded by the visible viewport too', () => {
    const rule = (CSS.match(/\.stl-lib-lightbox-img \{[^}]*\}/) || [''])[0];
    expect(rule).toMatch(/max-height: 100dvh/);
  });
  it('Escape closes the sheet; the close button is a touch target of 28 px or more', () => {
    openStlLibrarySheet({ source: SMITHSONIAN_SOURCE, fetchImpl, onPick: vi.fn() });
    expect(CSS).toMatch(/\.stl-lib-close \{[^}]*min-width: 32px; min-height: 32px/);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.getElementById('stlLibraryOverlay')).toBeNull();
  });
});
