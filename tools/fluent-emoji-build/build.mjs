/**
 * tools/fluent-emoji-build/build.mjs -- the Pixel ICON LIBRARY's data (Fred 2026-12-29: "an icon library we can add directly, with
 * a search, like the STL one"; Noto + Microsoft Fluent Emoji Flat). Two outputs, no dependency (plain Node):
 *
 *  1. out/fluent-emoji/  -- for the asset site (repo fred-assets, served at https://fchabot-assets.pages.dev/fluent-emoji/):
 *       flat/<name>.svg  every Fluent Emoji "Flat" picture, copied byte for byte (a skin-tone emoji: its Default tone), renamed
 *                        from assets/<Name>/Flat/<name>_flat.svg (or .../Default/Flat/<name>_flat_default.svg) to <name>.svg
 *       index.json       { source, commit, licence, count, items: { "<hex codepoints joined by _ , FE0F dropped>": { file, glyph,
 *                        name, keywords } } } -- from each folder's metadata.json
 *       LICENSE          the repo's MIT licence (Copyright (c) Microsoft Corporation), shipped with the pictures
 *     The SVGs are NOT committed to the app repo (*.svg is git-ignored; out/ too).
 *  2. the app's search index, bspline-frame-builder/b-spline-gen/html/data/emoji-index.json (loaded only when the picker opens,
 *     main/icon-library-sheet.js), and data/emoji-index.LICENSE.txt (the Unicode licence notice it must travel with):
 *       { v: 1, licence, items: [[emoji, name, keywords joined by '|', bits, fluentName?], ...] }
 *     one row per fully-qualified emoji of Unicode's emoji-test.txt (its order; the skin-tone variants left out), name = its CLDR
 *     short name, keywords = its CLDR annotations (annotations, then annotationsDerived), bits: 1 = Noto has its picture (the
 *     fred-assets noto-emoji folder: svg/emoji_u<hex>.svg, a flag flags/<CC>.svg), 2 = Fluent has it (fluentName = its file).
 *
 * Usage (paths to sources fetched beforehand, nothing is downloaded here):
 *   node tools/fluent-emoji-build/build.mjs --fluent <fluentui-emoji clone> --emoji-test <emoji-test.txt>
 *        --cldr <cldr-annotations-full annotations/en/annotations.json> --cldr-derived <cldr-annotations-derived-full .../annotations.json>
 *        --cldr-licence <cldr-json LICENSE> --noto <fred-assets/noto-emoji>
 * The Fluent clone only needs LICENSE, assets/<star>/metadata.json and the Flat SVGs (a sparse checkout:
 *   git clone --depth 1 --filter=blob:none --sparse https://github.com/microsoft/fluentui-emoji.git
 *   git sparse-checkout set --no-cone /LICENSE '/assets/<star>/metadata.json' '/assets/<star>/Flat/<star>.svg' '/assets/<star>/Default/Flat/<star>.svg').
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync, copyFileSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '..', '..');
const APP_DATA = path.join(REPO, 'bspline-frame-builder', 'b-spline-gen', 'html', 'data');
const OUT = path.join(HERE, 'out', 'fluent-emoji');

/** Code points as the join key: lowercase hex, at least 4 digits, FE0F dropped, joined by '_' (the Noto file rule). */
export const hexKey = (cps) => cps.filter((c) => c !== 0xfe0f).map((c) => c.toString(16).padStart(4, '0')).join('_');
const SKIN = (c) => c >= 0x1f3fb && c <= 0x1f3ff;
const BIT_NOTO = 1, BIT_FLUENT = 2;

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i];
  for (const k of ['fluent', 'emoji-test', 'cldr', 'cldr-derived', 'cldr-licence', 'noto']) if (!o[k]) throw new Error(`missing --${k} (see the header)`);
  return o;
}

/** emoji-test.txt's fully-qualified rows, in order: { cps, emoji, name }. */
export function emojiTestRows(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9A-F ]+?)\s*;\s*fully-qualified\s*#\s*(\S+)\s+E\d+\.\d+\s+(.+)$/.exec(line);
    if (!m) continue;
    const cps = m[1].trim().split(/\s+/).map((h) => parseInt(h, 16));
    out.push({ cps, emoji: String.fromCodePoint(...cps), name: m[3].trim() });
  }
  return out;
}

/** The Fluent repo's pictures: hexKey -> { src, file, glyph, name, keywords }. */
function fluentItems(root) {
  const items = new Map();
  const names = new Set();
  for (const dir of readdirSync(path.join(root, 'assets'))) {
    const base = path.join(root, 'assets', dir);
    const metaPath = path.join(base, 'metadata.json');
    if (!existsSync(metaPath)) continue;
    const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
    const flat = [path.join(base, 'Flat'), path.join(base, 'Default', 'Flat')].find((d) => existsSync(d));
    if (!flat) continue;
    const svg = readdirSync(flat).find((n) => n.endsWith('.svg'));
    if (!svg) continue;
    // a URL-safe name: the few with other characters ('o_button_(blood_type)', a keycap's '#' / '*') get them as '_'
    const file = svg.replace(/_flat(_default)?\.svg$/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
    if (!file) throw new Error(`unexpected Fluent file name ${svg}`);
    if (names.has(file)) throw new Error(`two Fluent pictures named ${file}`);
    names.add(file);
    const cps = String(meta.unicode).trim().split(/\s+/).map((h) => parseInt(h, 16));
    items.set(hexKey(cps), { src: path.join(flat, svg), file, glyph: meta.glyph, name: meta.cldr || meta.tts || dir.toLowerCase(), keywords: meta.keywords || [] });
  }
  return items;
}

function main() {
  const o = args(process.argv.slice(2));
  const rows = emojiTestRows(readFileSync(o['emoji-test'], 'utf8'));
  const ann = JSON.parse(readFileSync(o.cldr, 'utf8')).annotations.annotations;
  const der = JSON.parse(readFileSync(o['cldr-derived'], 'utf8')).annotationsDerived.annotations;
  const fluent = fluentItems(o.fluent);
  const notoSvg = new Set(readdirSync(path.join(o.noto, 'svg')));
  const notoFlags = new Set(readdirSync(path.join(o.noto, 'flags')));
  let commit = '';
  try { commit = execFileSync('git', ['-C', o.fluent, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (_) { /* not a clone */ }

  // 1. the asset-site tree
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(path.join(OUT, 'flat'), { recursive: true });
  const index = {};
  for (const [key, f] of [...fluent].sort((a, b) => a[1].file.localeCompare(b[1].file))) {
    copyFileSync(f.src, path.join(OUT, 'flat', `${f.file}.svg`));
    index[key] = { file: `${f.file}.svg`, glyph: f.glyph, name: f.name, keywords: f.keywords };
  }
  writeFileSync(path.join(OUT, 'index.json'), `${JSON.stringify({ source: 'https://github.com/microsoft/fluentui-emoji (assets/*/Flat)', commit, licence: 'MIT, see LICENSE (Copyright (c) Microsoft Corporation)', count: fluent.size, items: index })}\n`);
  copyFileSync(path.join(o.fluent, 'LICENSE'), path.join(OUT, 'LICENSE'));

  // 2. the app's search index
  const items = [];
  const seenFluent = new Set();
  let noto = 0, both = 0;
  for (const r of rows) {
    if (r.cps.some(SKIN)) continue; // one picture per emoji: the default tone
    const key = hexKey(r.cps);
    const plain = String.fromCodePoint(...r.cps.filter((c) => c !== 0xfe0f));
    const a = ann[plain] || ann[r.emoji] || der[plain] || der[r.emoji] || null;
    const name = (a && a.tts && a.tts[0]) || r.name;
    const kw = (a && a.default ? a.default : []).filter((k) => k.toLowerCase() !== name.toLowerCase());
    const isFlag = r.cps.length === 2 && r.cps.every((c) => c >= 0x1f1e6 && c <= 0x1f1ff);
    const hasNoto = isFlag ? notoFlags.has(`${r.cps.map((c) => String.fromCharCode(65 + c - 0x1f1e6)).join('')}.svg`) : notoSvg.has(`emoji_u${key}.svg`);
    const fl = fluent.get(key);
    const bits = (hasNoto ? BIT_NOTO : 0) | (fl ? BIT_FLUENT : 0);
    if (!bits) continue;
    if (hasNoto) noto++;
    if (fl) { seenFluent.add(key); if (hasNoto) both++; }
    const row = [r.emoji, name, kw.join('|'), bits];
    if (fl) row.push(fl.file);
    items.push(row);
  }
  const unmatched = [...fluent.keys()].filter((k) => !seenFluent.has(k));
  const appIndex = { v: 1, licence: 'Names and keywords: Unicode CLDR 49 annotations + emoji-test.txt (Unicode License v3, see emoji-index.LICENSE.txt)', items };
  writeFileSync(path.join(APP_DATA, 'emoji-index.json'), `${JSON.stringify(appIndex)}\n`);
  writeFileSync(path.join(APP_DATA, 'emoji-index.LICENSE.txt'),
    `data/emoji-index.json: emoji names and keywords from the Unicode CLDR annotations (cldr-json 49, cldr-annotations-full and\ncldr-annotations-derived-full, en) and Unicode emoji-test.txt (Emoji 18.0). Built by tools/fluent-emoji-build/build.mjs.\n\n${readFileSync(o['cldr-licence'], 'utf8')}`);
  const bytes = statSync(path.join(APP_DATA, 'emoji-index.json')).size;
  console.log(JSON.stringify({ fluentPictures: fluent.size, fluentUnmatched: unmatched, indexRows: items.length, noto, fluentInIndex: seenFluent.size, both, indexBytes: bytes, out: OUT, commit }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
