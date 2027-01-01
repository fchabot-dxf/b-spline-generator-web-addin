/**
 * The website shows the real build: html/version.json (written by the merge gate) -> splash + Settings > Version.
 * Real palette markup; the add-in's build_info still wins inside Fusion.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { paintBuildInfo, loadSiteVersion } from '../bspline-frame-builder/b-spline-gen/html/main/build-badge.js';

const PALETTE = readFileSync('bspline-frame-builder/b-spline-gen/html/bspline_gen_palette.html', 'utf8');
const grab = (id) => PALETTE.match(new RegExp(`<span id="${id}"[^>]*>[^<]*</span>`))[0];
const INFO = { version: '2027.01.01-3', sha: '62819623', built_at: '2027-01-01T18:40:27Z' };
const okFetch = (body) => vi.fn(async () => ({ ok: true, json: async () => body }));
const splash = () => document.getElementById('app-splash-version');
const badge = () => document.getElementById('build-badge');

beforeEach(() => {
    document.body.innerHTML = `<button id="settings-btn"></button>${grab('app-splash-version')}${grab('build-badge')}`;
});

describe('site version from version.json', () => {
    it('ships a version.json the local server can serve', () => {
        const j = JSON.parse(readFileSync('bspline-frame-builder/b-spline-gen/html/version.json', 'utf8'));
        expect(Object.keys(j).sort()).toEqual(['built_at', 'sha', 'version']);
    });

    it('no stale v1.1.0 literal is left in the palette', () => {
        expect(PALETTE).not.toContain('v1.1.0');
    });

    it('paints the splash and the badge, fetching with no-store', async () => {
        const f = okFetch(INFO);
        await loadSiteVersion(f);
        expect(f).toHaveBeenCalledWith('version.json', { cache: 'no-store' });
        expect(splash().textContent).toBe('v2027.01.01-3');
        expect(badge().textContent).toBe('2027.01.01-3 \u00b7 62819623');
        expect(badge().title).toBe('2027-01-01T18:40:27Z');
    });

    it('shows "dev" for the checked-in placeholder', async () => {
        await loadSiteVersion(okFetch({ version: 'dev', sha: '', built_at: '' }));
        expect(splash().textContent).toBe('dev');
        expect(badge().textContent).toBe('dev');
    });

    it('keeps the fallback on a network error, a 404 or bad JSON', async () => {
        const before = [splash().textContent, badge().textContent];
        await loadSiteVersion(vi.fn(async () => { throw new Error('offline'); }));
        await loadSiteVersion(vi.fn(async () => ({ ok: false })));
        await loadSiteVersion(vi.fn(async () => ({ ok: true, json: async () => { throw new SyntaxError('bad'); } })));
        await loadSiteVersion(okFetch({}));
        expect([splash().textContent, badge().textContent]).toEqual(before);
        expect(before[0]).toBe('v\u2014');
    });

    it('a build_info painted after version.json wins the badge', async () => {
        await loadSiteVersion(okFetch(INFO));
        paintBuildInfo({ status: 'ok', sha: '45d93aa', version: '2026.10.06-12' });
        expect(badge().textContent).toContain('2026.10.06-12');
        expect(badge().textContent).toContain('45d93aa');
    });

    it('version.json arriving after a known build_info does not overwrite the badge', async () => {
        paintBuildInfo({ status: 'ok', sha: '45d93aa', version: '2026.10.06-12' });
        const painted = badge().textContent;
        await loadSiteVersion(okFetch(INFO));
        expect(badge().textContent).toBe(painted);
        expect(splash().textContent).toBe('v2027.01.01-3');
    });

    it('an unknown build_info does not block the web version', async () => {
        paintBuildInfo({ status: 'unknown', sha: 'unknown' });
        await loadSiteVersion(okFetch(INFO));
        expect(badge().textContent).toBe('2027.01.01-3 \u00b7 62819623');
    });
});
