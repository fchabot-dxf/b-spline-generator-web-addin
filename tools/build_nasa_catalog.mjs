#!/usr/bin/env node
/**
 * tools/build_nasa_catalog.mjs -- NASA 3D Resources as a library source (core/stl/nasa.js). The repo nasa/NASA-3D-Resources has no
 * usable live index (the GitHub tree API allows 60 calls an hour), so its catalog is BAKED into the app:
 * bspline-frame-builder/b-spline-gen/html/data/stl-catalog-nasa.json (= NASA_SOURCE.catalogPath).
 *
 * Input: the repo's GitHub tree, recursive:  curl -s https://api.github.com/repos/nasa/NASA-3D-Resources/git/trees/master?recursive=1 > tree.json
 * Layout read: '3D Models/<Folder>/<File>.glb' and '3D Printing/<Folder>/<File>.stl' (+ a .png picture per folder). 'Images and
 * Textures' is not a model. A folder whose files are only BLEND / 3DS / FBX / LWO / 7z has nothing the app can read and is dropped.
 *
 * Output (one entry per loadable .stl / .glb FILE; a folder with several files lists each):
 *   { v: 1, source: 'nasa', built: 'YYYY-MM-DD', base: '<raw file host prefix>',
 *     models: [{ id: '<repo path of the file>', t: title, s: 'model' | 'printable', k: 'stl' | 'glb', b: bytes,
 *                p: '<picture file name in the folder>' | '', c: '<thumbnail slug on assets.science.nasa.gov>' | '' }] }
 * c is only set for a thumbnail VERIFIED to answer 200 (--check-thumbs: one request per picture, sequential, polite); without it
 * (or when the CDN does not know the picture) the tile shows the repo's own PNG instead.
 *
 * Usage:  node tools/build_nasa_catalog.mjs <tree.json> [--out file.json] [--check-thumbs] [--built YYYY-MM-DD]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const NASA_BASE = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/';
export const NASA_CDN = 'https://assets.science.nasa.gov/dynamicimage/assets/science/cds/3d/resources/';
const SECTIONS = Object.freeze({ '3D Models': 'model', '3D Printing': 'printable' });
const DEFAULT_OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'bspline-frame-builder', 'b-spline-gen', 'html', 'data', 'stl-catalog-nasa.json');

/** The CDN's folder slug: lower case, every other run of characters one hyphen, parentheses kept ('aqua-(a)'). */
export const slugOf = (folder) => folder.toLowerCase().replace(/[^a-z0-9()]+/g, '-').replace(/^-|-$/g, '');
const stemOf = (f) => f.replace(/\.[^.]+$/, '');

/** The picture of one file: the PNG named like the file, else like its folder, else the folder's first one ('' = none). */
function pictureOf(file, folder, pngs) {
  const want = [stemOf(file), folder].map((s) => s.toLowerCase());
  for (const w of want) { const hit = pngs.find((p) => stemOf(p).toLowerCase() === w); if (hit) return hit; }
  return pngs[0] || '';
}

/** A file's title: the folder's when it is the folder's only model (or named like it), else 'Folder: part' ('Eclipse 2017: Alabama'). */
function titleOf(folder, file, count) {
  const stem = stemOf(file);
  if (count === 1) return folder;
  if (stem.toLowerCase().includes(folder.toLowerCase()) || folder.toLowerCase().includes(stem.toLowerCase())) return stem.length >= folder.length ? stem : folder;
  return `${folder}: ${stem}`;
}

/** The GitHub tree (its JSON) -> the catalog's models (no thumbnail check). */
export function modelsFromTree(tree) {
  const folders = new Map();
  for (const e of (tree && Array.isArray(tree.tree) ? tree.tree : [])) {
    if (e.type !== 'blob') continue;
    const [top, folder, ...rest] = e.path.split('/');
    if (!SECTIONS[top] || !folder || !rest.length) continue;
    const key = `${top}/${folder}`;
    if (!folders.has(key)) folders.set(key, { section: SECTIONS[top], folder, files: [] });
    folders.get(key).files.push({ name: rest.join('/'), size: e.size, path: e.path });
  }
  const models = [];
  for (const { section, folder, files } of folders.values()) {
    const loadable = files.filter((f) => /\.(stl|glb)$/i.test(f.name) && !f.name.includes('/'));
    const pngs = files.filter((f) => /\.png$/i.test(f.name) && !f.name.includes('/')).map((f) => f.name);
    for (const f of loadable) {
      models.push({ id: f.path, t: titleOf(folder, f.name, loadable.length), s: section, k: /\.stl$/i.test(f.name) ? 'stl' : 'glb', b: Number(f.size) || 0, p: pictureOf(f.name, folder, pngs), c: '' });
    }
  }
  return models.sort((a, b) => a.t.localeCompare(b.t, 'en') || a.id.localeCompare(b.id, 'en'));
}

/** The CDN thumbnail URL of model `m` (when c is set), as core/stl/nasa.js builds it. */
export const cdnThumb = (m, size = 300) => `${NASA_CDN}${m.s}/${m.c}/${encodeURIComponent(m.p)}?w=${size}&h=${size}&fit=clip`;

/** Set c (the folder's slug) on every model whose CDN thumbnail answers 200: one request per distinct picture, sequential. */
async function checkThumbs(models, fetchImpl = fetch, pauseMs = 120) {
  const verdict = new Map();
  for (const m of models) {
    if (!m.p) continue;
    const folder = m.id.split('/')[1];
    const key = `${m.s}/${folder}/${m.p}`;
    if (!verdict.has(key)) {
      const probe = { ...m, c: slugOf(folder) };
      let ok = false;
      try { const r = await fetchImpl(cdnThumb(probe)); await r.arrayBuffer(); ok = r.status === 200; } catch (_) { ok = false; }
      verdict.set(key, ok ? probe.c : '');
      await new Promise((r) => setTimeout(r, pauseMs));
    }
    m.c = verdict.get(key);
  }
}

export async function buildCatalog(tree, { check = false, built = new Date().toISOString().slice(0, 10), fetchImpl = fetch } = {}) {
  const models = modelsFromTree(tree);
  if (check) await checkThumbs(models, fetchImpl);
  return { v: 1, source: 'nasa', built, base: NASA_BASE, models };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2);
  const arg = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
  const input = args.find((a) => !a.startsWith('--') && a !== arg('--out') && a !== arg('--built'));
  if (!input) { console.error('usage: node tools/build_nasa_catalog.mjs <tree.json> [--out file.json] [--check-thumbs] [--built YYYY-MM-DD]'); process.exit(2); }
  const cat = await buildCatalog(JSON.parse(readFileSync(input, 'utf8')), { check: args.includes('--check-thumbs'), built: arg('--built') || undefined });
  const out = arg('--out') || DEFAULT_OUT;
  writeFileSync(out, JSON.stringify(cat));
  const sizeOf = (k) => cat.models.filter((m) => m.k === k).length;
  console.log(`${cat.models.length} models (${sizeOf('stl')} stl, ${sizeOf('glb')} glb), ${cat.models.filter((m) => m.c).length} CDN thumbnails -> ${out}`);
}
