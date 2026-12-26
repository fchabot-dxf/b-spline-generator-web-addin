/** Easy mode's top bar wears the category tabs' card style (owner 2026-12-26, "in easy mode make the header match the ui style"). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const CSS = readFileSync('bspline-frame-builder/styles/layout-app.css', 'utf8').replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim().replace(/\s+/g, ' '), body: m[2] }));
const decl = (body, prop) => (body.match(new RegExp(`(?:^|[;\\s])${prop}:\\s*([^;]+);`)) || [])[1]?.trim();
const tab = rules.find((r) => r.sel === '.easy-tab');

describe('Easy top bar = the tabs\' card style', () => {
  it('the tabs take border, radius, shadow and weight from the shared --easy-card-* tokens', () => {
    expect(decl(tab.body, 'border')).toBe('var(--easy-card-border)');
    expect(decl(tab.body, 'border-radius')).toBe('var(--easy-card-radius)');
    expect(decl(tab.body, 'box-shadow')).toBe('var(--easy-card-shadow)');
  });
  it('in Easy only (body[data-ui-tier="easy"]) the header buttons, primaries and the mode switch use the same tokens', () => {
    const r = rules.find((x) => /^body\[data-ui-tier="easy"\] \.cad-navbar :is\(/.test(x.sel));
    expect(r, 'an Easy-scoped header rule').toBeTruthy();
    for (const c of ['.cad-nav-btn', '.cad-btn-primary', '.ui-tier-toggle']) expect(r.sel).toContain(c);
    for (const p of ['border', 'border-radius', 'box-shadow']) expect(decl(r.body, p)).toBe(decl(tab.body, p));
  });
  it('every rule that restyles the header buttons is scoped to Easy (Full keeps its bar)', () => {
    const touching = rules.filter((x) => x.sel.includes('--easy-card') === false && /--easy-card/.test(x.body) && /\.cad-navbar/.test(x.sel));
    expect(touching.length).toBeGreaterThan(0);
    for (const r of touching) expect(r.sel.startsWith('body[data-ui-tier="easy"] ')).toBe(true);
  });
});
