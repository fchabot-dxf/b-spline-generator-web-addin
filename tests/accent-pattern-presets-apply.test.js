// Bricks audit bug 1 (owner 2026-12-28, "Bug, fix them"; audit on batch-1227f: "Fieldstone accents don't apply"): a Wall
// accent tile of a pattern's OWN presets (editor/brick-accents.js PATTERN_ACCENT_PRESETS: Fieldstone, Flemish, Herringbone...)
// was refused by setAccentPreset, which only knew the general ACCENT_PRESETS list -- the tap did nothing, accent.preset
// stayed 'none'. Every tile the Wall grid shows must apply.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { renderAccentList, syncAccentControls, setAccentPreset } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';
import { PATTERN_ACCENT_PRESETS } from '../bspline-frame-builder/b-spline-gen/html/editor/brick-accents.js';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';

describe('Wall accent: every tile the pattern\'s grid shows applies (audit bug 1)', () => {
  let root;
  const mount = (pattern) => {
    P.brickSettings = { setIds: { wall: 1, frame: 1, brush: 1 }, brickLengthIn: 1, pattern, accent: { preset: 'none', levelIn: 0.0625 } };
    root.innerHTML = '<div id="brickWallAccentRow"><div id="brickAccentList"></div></div>';
    renderAccentList(document.getElementById('brickAccentList'));
    syncAccentControls();
  };
  beforeEach(() => { root = document.createElement('div'); document.body.appendChild(root); });
  afterEach(() => root.remove());

  it('Fieldstone: tapping "Prominent boulders" sets the Wall accent', () => {
    mount('fieldstone');
    const tile = document.getElementById('brickAccent_fieldstone_large');
    expect(tile).not.toBeNull();
    tile.click();
    expect(P.brickSettings.accent.preset).toBe('fieldstone_large');
    expect(tile.classList.contains('active')).toBe(true);
  });

  it('every pattern\'s own presets: each tile in its grid applies', () => {
    for (const [pattern, presets] of Object.entries(PATTERN_ACCENT_PRESETS)) {
      mount(pattern);
      for (const p of presets) {
        document.getElementById(`brickAccent_${p.id}`).click();
        expect(P.brickSettings.accent.preset, `${pattern}: ${p.id}`).toBe(p.id);
      }
    }
  });

  it('an id that is no preset at all is still refused', () => {
    mount('fieldstone');
    setAccentPreset('fieldstone_large');
    setAccentPreset('not_a_preset');
    expect(P.brickSettings.accent.preset).toBe('fieldstone_large');
  });
});
