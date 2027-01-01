/**
 * Fred 2027-01-01 ("i think its stupid"): the resolution notices ("Joints this thin need a finer resolution ...",
 * "Bricks this small need a finer resolution ...", with their "Use X in" buttons) are gone. The resolution controls stay.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { P } from '../bspline-frame-builder/b-spline-gen/html/core/state.js';
import { initBrickPanel } from '../bspline-frame-builder/b-spline-gen/html/main/brick-panel.js';

const PALETTE = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const HOSTS = ['spacingGroutHint', 'exportSpacingGroutHint', 'brickGroutSpacingHint', 'brickSizeSpacingHint'];

describe('the resolution notices are removed', () => {
  it('the palette markup has none of the four notice hosts, and keeps the resolution controls', () => {
    for (const id of HOSTS) expect(PALETTE, id).not.toContain(`id="${id}"`);
    expect(PALETTE).toContain('id="spacing"');
    expect(PALETTE).toContain('id="exportSpacing"');
  });

  describe('a brick board with fine grout and a coarse resolution', () => {
    let root;
    beforeEach(() => {
      root = document.createElement('div');
      root.innerHTML = PALETTE.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1].replace(/<script[\s\S]*?<\/script>/gi, '') || '';
      document.body.appendChild(root);
      P.spacing = 0.5; P.exportSpacing = 0.5; P.sameAsDisplayResolution = true;
      P.brickSettings.grout.widthIn = 0.035;
      P.brickSettings.sizeByElement = { wall: 0.375, frame: 0.375, brush: 0.375 };
    });
    afterEach(() => { root.remove(); });

    it('no element in the sidebar says it needs a finer resolution', () => {
      initBrickPanel();
      const b = document.createElement('div');
      b.setAttribute('data-brick-gen', '1'); b.setAttribute('data-brick', 'wall');
      root.appendChild(b);
      document.dispatchEvent(new CustomEvent('bricksGenerated', { detail: { groutWidthIn: 0.035 } }));
      expect(root.textContent).not.toContain('need a finer resolution');
      expect(root.querySelector('.grout-spacing-use')).toBeNull();
      expect(P.spacing).toBe(0.5); // never writes a resolution
    });
  });
});
