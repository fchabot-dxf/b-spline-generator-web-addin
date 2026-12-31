// @vitest-environment node
/**
 * Weekly boards: the Pixel PHOTO content (Fred 2026-12-30: "Pixel also has image search"): the app's own Openverse photo search
 * (core/icon-library.js, through the live app's worker), picked by the item's seed for the hills' subject, placed as the icon
 * sheet places a card (iconPlacement: the full picture, its credit on the layer), and the same subject's Noto emoji in Pixel
 * when the search fails. No network here: every fetch is a mock.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { pickPhoto, resolvePhotos, appCloudUrl } from '../tools/weekly-boards/photo-pick.js';
import { MESH_USER_AGENT } from '../tools/weekly-boards/mesh-pick.js';
import { randomRecipes, recipeProblems, describeRecipe, normalizeRules, emojiName, contentById, DEFAULT_RULES } from '../tools/weekly-boards/recipes.js';
import { _resetOnlineForTests } from '../bspline-frame-builder/b-spline-gen/html/core/icon-library.js';

const CLOUD = 'https://worker.example';
const result = (n, over = {}) => ({ id: `ov${n}`, title: `Owl ${n}`, url: `https://upload.wikimedia.org/owl${n}.jpg`, thumbnail: `https://api.openverse.org/thumb/ov${n}`,
  filetype: 'jpg', category: 'photograph', license: 'by', license_version: '2.0', creator: `Ann ${n}`, foreign_landing_url: `https://commons.wikimedia.org/ov${n}`, mature: false, ...over });
const RESULTS = [result(1), result(2, { license: 'by-nd' }), result(3, { filetype: 'svg', url: 'https://x.org/owl3.svg' }), result(4, { license: 'cc0' }), result(5, { license: 'pdm' })];
const worker = (results, calls = [], status = 200, body = null) => async (url, init) => {
  calls.push({ url, init });
  return { ok: status === 200, status, json: async () => body || { results } };
};
const toolUa = (inner) => (url, init = {}) => inner(url, { ...init, headers: { ...(init.headers || {}), 'User-Agent': MESH_USER_AGENT } });

beforeEach(() => _resetOnlineForTests());

describe('weekly boards Pixel photo: the pick', () => {
  it('asks the app\'s Openverse search through the live worker (Photos, the app\'s licences) and gives back the sheet\'s placement', async () => {
    const calls = [];
    const ph = await pickPhoto(42, 'owl', { fetchImpl: toolUa(worker(RESULTS, calls)), cloud: CLOUD });
    const u = new URL(calls[0].url);
    expect(`${u.origin}${u.pathname}`).toBe(`${CLOUD}/openverse/images`);
    expect(u.searchParams.get('q')).toBe('owl');
    expect(u.searchParams.get('category')).toBe('photograph');
    expect(u.searchParams.get('license')).toBe('cc0,pdm,by,by-sa,by-nc,by-nc-sa');
    expect(calls[0].init.headers['User-Agent']).toBe(MESH_USER_AGENT);
    // the app drops ND; an SVG is not a photo: only 1, 4, 5 can come back
    expect(['ov1', 'ov4', 'ov5']).toContain(ph.id);
    expect(ph.placement).toMatchObject({ url: ph.url, raster: true, source: { library: 'openverse', id: ph.id, url: ph.url } });
    expect(ph.placement.url).not.toMatch(/thumb/); // the full picture, never the thumbnail
    expect(ph.placement.source.credit).toMatchObject({ creator: expect.stringMatching(/^Ann /), sourceUrl: expect.stringMatching(/^https:\/\/commons/) });
    expect(ph.licence).toMatch(/^(CC BY 2\.0|CC0|Public domain)$/);
    expect('BSPLINE_PRESETS_API_URL' in globalThis).toBe(false); // set for the call only
  });

  it('seeded: the same seed gives the same photo, other seeds spread over the answer', async () => {
    const f = worker(RESULTS);
    const a = await pickPhoto(7, 'owl', { fetchImpl: f, cloud: CLOUD }), b = await pickPhoto(7, 'owl', { fetchImpl: f, cloud: CLOUD });
    expect(b.id).toBe(a.id);
    const ids = new Set();
    for (let s = 1; s <= 12; s++) ids.add((await pickPhoto(s, 'owl', { fetchImpl: f, cloud: CLOUD })).id);
    expect(ids.size).toBe(3);
  });

  it('the worker is the one the live app names (its page\'s REAL_CLOUD)', () => {
    expect(appCloudUrl()).toMatch(/^https:\/\/[a-z0-9.-]+\.workers\.dev$/);
  });

  it('a throttled search (429) falls back to the same subject\'s emoji in Pixel, says why, and asks once', async () => {
    const calls = [];
    const limited = worker([], calls, 429, { detail: 'Request was throttled. Expected available in 50633 seconds.' });
    const mk = (i) => ({ name: `b${i}`, frame: 'template_1', board: { widthIn: 6, heightIn: 9 }, params: { noiseType: 'stone' }, bricks: null,
      content: [{ content: 'pixel-photo', emoji: '🦉', query: 'owl', photo: null, photoSeed: i + 1, at: [0, 0], sizeIn: 1.5, seat: 'smooth' }] });
    const rs = [mk(0), mk(1)].map((r) => ({ ...r, description: describeRecipe(r) }));
    expect(rs[0].description).toContain('an owl photo in Pixel');
    const out = await resolvePhotos(rs, { fetchImpl: limited, cloud: CLOUD, describe: describeRecipe });
    for (const r of out) {
      expect(r.content[0]).toMatchObject({ content: 'pixel-emoji', emoji: '🦉', at: [0, 0], sizeIn: 1.5, seat: 'smooth' });
      expect(r.content[0].photoFallback).toMatch(/owl.*limit/);
      expect(r.description).toContain('an owl emoji in Pixel');
      expect(recipeProblems(r).filter((p) => /content|emoji|photo/.test(p))).toEqual([]);
    }
    expect(calls).toHaveLength(1);
  });
});

describe('weekly boards Pixel photo: in the weekly picks', () => {
  it('a declared Pixel row, on by default: picked items carry the hills\' subject as the search word and a seed', () => {
    const row = contentById('pixel-photo');
    expect(row).toMatchObject({ kind: 'pixel', apply: 'pixelPhoto', on: true });
    const rules = normalizeRules({ ...DEFAULT_RULES, content: { needOneOf: ['pixel'], combinations: true, noneChance: 'never', on: {} } });
    const items = Array.from({ length: 6 }, (_, w) => randomRecipes(12, 777 + w, { rules })).flat().flatMap((r) => r.content).filter((it) => it.content === 'pixel-photo');
    expect(items.length).toBeGreaterThan(5);
    for (const it of items) {
      expect(it.query).toBe(emojiName(it.emoji));
      expect(it.photo).toBeNull();
      expect(Number.isFinite(it.photoSeed)).toBe(true);
    }
  });

  it('recipeProblems: an unresolved photo is fine; a resolved one needs its picture and a licence the app allows', async () => {
    const it0 = { content: 'pixel-photo', emoji: '🦉', query: 'owl', photo: null, photoSeed: 3, at: [0, 0], sizeIn: 1.2 };
    const r = { name: 'x', frame: 'template_1', board: { widthIn: 6, heightIn: 9 }, params: { noiseType: 'stone', carveZ: 1 }, bricks: null, content: [it0] };
    expect(recipeProblems(r).filter((p) => /photo|content/.test(p))).toEqual([]);
    const ph = await pickPhoto(1, 'owl', { fetchImpl: worker(RESULTS), cloud: CLOUD });
    expect(recipeProblems({ ...r, content: [{ ...it0, photo: ph }] }).filter((p) => /photo/.test(p))).toEqual([]);
    expect(recipeProblems({ ...r, content: [{ ...it0, photo: { ...ph, credit: { ...ph.credit, licence: 'by-nd' } } }] }).join()).toMatch(/photo licence "by-nd"/);
    expect(recipeProblems({ ...r, content: [{ ...it0, photo: { ...ph, placement: { ...ph.placement, url: 'https://thumb' } } }] }).join()).toMatch(/full picture url/);
  });
});
