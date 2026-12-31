// @vitest-environment node
/**
 * Weekly boards: the Mesh content's model (Fred 2026-12-30, option B): picked from the app's own libraries (STL_LIBRARIES, the
 * catalog's Shape filter / the live search) with the week seed, CC0 / public domain only, downloaded in Node with the tool's
 * own user agent (never a browser's), cached under the run's folder, and handed to the page through CDP request interception.
 * No network here: every fetch is a mock.
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { MESH_USER_AGENT, nodeFetch, pickMeshModel, cachedGet, meshFulfil, resolveMeshModels } from '../tools/weekly-boards/mesh-pick.js';
import { describeRecipe } from '../tools/weekly-boards/recipes.js';
import { SMITHSONIAN_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smithsonian.js';
import { SMK_SOURCE } from '../bspline-frame-builder/b-spline-gen/html/core/stl/smk.js';

const noNetwork = () => { throw new Error('no network in tests'); };
const PDM = SMK_SOURCE.publicDomain[0];
const smkItem = (n, rights) => ({ object_number: `KAS${n}`, rights, titles: [{ title: `Cast ${n}`, language: 'engelsk' }],
  files_3D: [{ url: `https://api.smk.dk/3d/KAS${n}_small.stl`, mime_type: 'model/stl', file_size: 1000 }] });
const smkFetch = (items, calls = []) => async (url, init) => {
  calls.push({ url, init });
  return { ok: true, status: 200, json: async () => ({ found: items.length, items }) };
};

describe('weekly boards Mesh: the model pick', () => {
  it('downloads with the tool\'s own user agent, never a browser\'s', async () => {
    const seen = [];
    await nodeFetch('https://example.org/x', { headers: { Range: 'bytes=0-1' } }, async (url, init) => { seen.push(init.headers); return {}; });
    expect(seen[0]['User-Agent']).toBe(MESH_USER_AGENT);
    expect(seen[0].Range).toBe('bytes=0-1');
    expect(MESH_USER_AGENT).toMatch(/^bspline-weekly-boards\//);
    expect(MESH_USER_AGENT).not.toMatch(/Mozilla|Chrome|Safari|Gecko/);
    // privacy (2026-12-30): the tool's name only -- no account, no URL
    expect(MESH_USER_AGENT).toBe('bspline-weekly-boards/1');
    expect(MESH_USER_AGENT).not.toMatch(/github|fchabot|https?:|\+/i);
  });

  it('the Smithsonian pick comes from its shipped catalog (the Shape filter): seeded, open-licensed, no request', async () => {
    const a = await pickMeshModel(12345, { libraries: [SMITHSONIAN_SOURCE], fetchImpl: noNetwork });
    const b = await pickMeshModel(12345, { libraries: [SMITHSONIAN_SOURCE], fetchImpl: noNetwork });
    expect(b.id).toBe(a.id);
    expect(a.source).toBe('smithsonian');
    expect(a.licence).toMatch(/CC0/);
    expect(a.url).toMatch(/^https:\/\//);
    expect(a.title.trim()).not.toBe('');
    const ids = new Set();
    for (let s = 1; s <= 12; s++) ids.add((await pickMeshModel(s, { libraries: [SMITHSONIAN_SOURCE], fetchImpl: noNetwork })).id);
    expect(ids.size).toBeGreaterThan(6);
  });

  it('skips any library whose licence is not CC0 / public domain', async () => {
    const closed = { ...SMITHSONIAN_SOURCE, id: 'smithsonian', licence: 'CC BY-NC 4.0' };
    await expect(pickMeshModel(7, { libraries: [closed], fetchImpl: noNetwork })).rejects.toThrow(/no CC0 \/ public-domain model/);
  });

  it('a live-search library (SMK): only its public-domain items, a page picked by the seed, the tool user agent', async () => {
    const calls = [];
    const items = [smkItem(1, 'https://creativecommons.org/licenses/by/4.0/'), smkItem(2, PDM), smkItem(3, 'copyright'), smkItem(4, PDM)];
    const picks = new Set();
    for (let s = 1; s <= 10; s++) {
      const m = await pickMeshModel(s, { libraries: [SMK_SOURCE], fetchImpl: (u, i) => nodeFetch(u, i, smkFetch(items, calls)) });
      expect(['KAS2', 'KAS4']).toContain(m.id);
      expect(m.licence).toMatch(/PDM/);
      picks.add(m.id);
    }
    expect(picks.size).toBe(2);
    expect(calls[0].url).toMatch(/^https:\/\/api\.smk\.dk\//);
    expect(calls[0].init.headers['User-Agent']).toBe(MESH_USER_AGENT);
  });

  it('a library that cannot be reached is passed over (named in tried) and not asked again in the run', async () => {
    let smkCalls = 0;
    const down = async (url) => { if (/smk/.test(url)) { smkCalls++; throw new Error('connect timeout'); } throw new Error('unexpected'); };
    const recipes = Array.from({ length: 6 }, (_, i) => ({ name: `b${i}`, description: '', content: [{ content: 'mesh-library', model: null, modelSeed: i + 1, at: [0, 0], sizeIn: 1 }] }));
    const out = await resolveMeshModels(recipes, { fetchImpl: down });
    for (const r of out) { expect(r.content[0].model.source).toBe('smithsonian'); expect(r.content[0].model.licence).toMatch(/CC0/); }
    expect(smkCalls).toBeLessThanOrEqual(1);
    expect(out.some((r) => r.content[0].model.tried.some((t) => t.library === 'smk'))).toBe(true);
  });

  it('no model twice in one week: a title already picked is passed over (Ally 2026-12-30: two Capra hircus)', async () => {
    const items = [{ ...smkItem(1, PDM), titles: [{ title: 'Goat', language: 'engelsk' }] }, { ...smkItem(2, PDM), titles: [{ title: 'Goat', language: 'engelsk' }] },
      { ...smkItem(3, PDM), titles: [{ title: 'Owl', language: 'engelsk' }] }];
    for (let s = 1; s <= 12; s++) {
      const week = [s, s + 100].map((seed, i) => ({ name: `b${i}`, description: '', content: [{ content: 'mesh-library', model: null, modelSeed: seed, at: [0, 0], sizeIn: 1 }] }));
      const out = await resolveMeshModels(week, { fetchImpl: smkFetch(items), libraries: [SMK_SOURCE] });
      expect(out.map((r) => r.content[0].model.title).sort(), `seeds ${s}`).toEqual(['Goat', 'Owl']);
    }
  });

  it('a model no library can give drops the item (named in contentDropped); a generated caption names the picked model', async () => {
    const r = { name: 'b', board: { widthIn: 6, heightIn: 9 }, frame: 'template_1', params: { noiseType: 'stone' }, bricks: null,
      content: [{ content: 'mesh-library', model: null, modelSeed: 3, at: [0, 0], sizeIn: 1 }] };
    r.description = describeRecipe(r);
    const [ok] = await resolveMeshModels([r], { fetchImpl: noNetwork, describe: describeRecipe });
    expect(ok.description).toContain(`the model "${ok.content[0].model.title}" in Mesh`);
    const [gone] = await resolveMeshModels([r], { fetchImpl: noNetwork, describe: describeRecipe, libraries: [] });
    expect(gone.content.length + (gone.contentDropped || []).length).toBe(1);
  });
});

describe('weekly boards Mesh: the download cache and the page hand-off', () => {
  it('a 200 is cached under the run folder and served from it next time; a refusal is passed through, never cached', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'mesh-cache-'));
    try {
      let n = 0;
      const ok = async () => { n++; return { status: 200, statusText: 'OK', headers: { get: () => 'model/gltf-binary' }, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer }; };
      const a = await cachedGet('https://3d-api.si.edu/m.glb', dir, ok), b = await cachedGet('https://3d-api.si.edu/m.glb', dir, ok);
      expect([a.cached, b.cached, n]).toEqual([false, true, 1]);
      expect([...b.body]).toEqual([1, 2, 3]);
      expect(b.contentType).toBe('model/gltf-binary');
      let m = 0;
      const refuse = async () => { m++; return { status: 403, statusText: 'Forbidden', headers: { get: () => 'text/html' }, arrayBuffer: async () => new TextEncoder().encode('no bots').buffer }; };
      const r1 = await cachedGet('https://api.smk.dk/x.stl', dir, refuse), r2 = await cachedGet('https://api.smk.dk/x.stl', dir, refuse);
      expect([r1.status, r2.status, m, r2.cached]).toEqual([403, 403, 2, false]);
      expect(readdirSync(dir).length).toBe(2); // the one 200: <sha1>.bin + .json
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('the CDP fulfil: a preflight answered with CORS, a GET served base64 with its status and the CORS headers', async () => {
    const pre = await meshFulfil('r1', { method: 'OPTIONS', url: 'https://3d-api.si.edu/m.glb' }, noNetwork);
    expect(pre.params.responseCode).toBe(204);
    expect(pre.params.responseHeaders).toContainEqual({ name: 'Access-Control-Allow-Origin', value: '*' });
    const get = await meshFulfil('r2', { method: 'GET', url: 'https://3d-api.si.edu/m.glb' },
      async () => ({ status: 200, statusText: 'OK', contentType: 'model/gltf-binary', body: Buffer.from([9, 8]), cached: true }));
    expect(get.params).toMatchObject({ requestId: 'r2', responseCode: 200, body: Buffer.from([9, 8]).toString('base64') });
    expect(get.params.responseHeaders).toContainEqual({ name: 'Access-Control-Allow-Origin', value: '*' });
    expect(get.served).toEqual({ url: 'https://3d-api.si.edu/m.glb', status: 200, bytes: 2, cached: true });
  });
});
