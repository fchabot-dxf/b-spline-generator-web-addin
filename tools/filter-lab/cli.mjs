// Filter Lab CLI helpers (dev tool, never shipped): grid.mjs's pure parts -- the argument parsing, the lab URL it builds,
// the cell count, and the --score plumbing (the advisor's local DINOv2 scorer: its command, its output parser, the ranked
// table). No side effects on import, so tests/filter-lab.test.js drives them directly.
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import * as lab from './lab-core.js';

export const BOOL_FLAGS = ['page', 'lock', 'all-modes', 'all-frames'];
const GLOBAL_KEYS = Object.keys(lab.GLOBALS);
const NAMED_KEYS = ['anatomy', 'plant', 'frame'];
export const ALL_WRAP = 6; // --all-modes / --all-frames alone: this many tiles to a row (unless --wrap)

/** argv (after the script) -> { opt } or { error }. --set is repeatable; the BOOL_FLAGS take no value. */
export function parseArgs(argv) {
  const opt = { set: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) return { error: `unexpected argument ${a}` };
    const k = a.slice(2);
    if (BOOL_FLAGS.includes(k)) { opt[k] = true; continue; }
    const v = argv[++i];
    if (v === undefined) return { error: `--${k} needs a value` };
    if (k === 'set') opt.set.push(v); else opt[k] = v;
  }
  return { opt };
}

/** The lab page's query for the options -> { query (URLSearchParams), notes: [] } or { error }. The grid's axes, in order:
 *  --all-modes (mode=*), --all-frames (frame=*), --vary, --vary2 (two at most). --all-frames turns Follow Frame on (the
 *  frame outline only reaches the heights through it) unless --set plantFollowFrame=... says otherwise. */
export function buildQuery(opt) {
  const q = new URLSearchParams();
  const notes = [];
  q.set('mode', opt.mode || 'mycelium');
  for (const k of ['size', 'res', 'view', 'sym', 'exag', 'cell', 'seeds', 'anatomy', 'plant', 'frame']) if (opt[k]) q.set(k, opt[k]);
  const axes = [];
  if (opt['all-modes']) axes.push('mode:*');
  if (opt['all-frames']) axes.push('frame:*');
  if (opt.vary) axes.push(opt.vary);
  if (opt.vary2) axes.push(opt.vary2);
  if (axes.length > 2) return { error: 'at most two grid axes (--all-modes, --all-frames, --vary, --vary2)' };
  if (axes[0]) q.set('vary', axes[0]);
  if (axes[1]) q.set('vary2', axes[1]);
  if (opt.wrap) q.set('wrap', opt.wrap);
  else if (axes.length === 1 && (opt['all-modes'] || opt['all-frames'])) q.set('wrap', String(ALL_WRAP));
  for (const kv of opt.set || []) {
    const m = kv.match(/^([A-Za-z0-9_]+)=(.+)$/);
    if (!m) return { error: `--set ${kv}: want key=value` };
    const [, k, v] = m;
    q.set(GLOBAL_KEYS.includes(k) || NAMED_KEYS.includes(k) || k === 'shared' ? k : lab.isLayerKey(k) ? `L.${k}` : `t.${k}`, v);
  }
  if (opt['all-frames']) {
    if (!q.has('L.plantFollowFrame')) q.set('L.plantFollowFrame', '1');
    if (!opt.plant || opt.plant === 'none') notes.push('--all-frames: no --plant picked, so no frame outline reaches the heights (Follow Frame is a Plant setting)');
  }
  return { query: q, notes };
}

/** The number of tiles the query renders (lab-core gridCells, the page's own layout). */
export function cellCount(query) {
  const { state, view } = lab.stateFromQuery(query);
  return lab.gridCells(state, view).cells.length;
}

// ── --score: the advisor's local DINOv2 scorer (never installed or shipped by the lab) ───────────────────────────────
const TOOLS = path.join(os.homedir(), '.bspline-tools');
/** The scorer's interpreter + script: FILTER_LAB_SCORER (the script) / FILTER_LAB_SCORER_PYTHON (its venv's python). */
export function scorerCommand(env = process.env) {
  const script = env.FILTER_LAB_SCORER || path.join(TOOLS, 'dino_score.py');
  const python = env.FILTER_LAB_SCORER_PYTHON || path.join(TOOLS, 'dinov2-venv', 'Scripts', process.platform === 'win32' ? 'python.exe' : 'python');
  const missing = [script, python].filter((p) => !existsSync(p));
  return { python, script, missing };
}

/** dino_score.py's output (one `print(f'{score:.4f}  {path}')` line per image) -> [{ score, file }]; other lines ignored. */
export function parseScoreOutput(text) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.match(/^\s*(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s{2}(\S.*?)\s*$/);
    if (m) out.push({ score: Number(m[1]), file: m[2] });
  }
  return out;
}

const normPath = (p) => path.resolve(String(p)).replace(/\\/g, '/').toLowerCase();

/** tiles [{ label, file }] + the parsed scores -> the ranked table [{ rank, label, score, file }] (best first); a tile the
 *  scorer printed no line for is left out (and listed in `unscored`). */
export function rankScores(tiles, parsed) {
  const by = new Map(parsed.map((s) => [normPath(s.file), s.score]));
  const rows = [], unscored = [];
  for (const t of tiles) {
    const s = by.get(normPath(t.file));
    if (s === undefined) unscored.push(t.label); else rows.push({ label: t.label, score: s, file: t.file });
  }
  rows.sort((a, b) => b.score - a.score);
  return { rows: rows.map((r, k) => ({ rank: k + 1, ...r })), unscored };
}

/** The ranked table as text (rank, cosine score, tile label). */
export function formatScoreTable(rows) {
  const w = Math.max(5, ...rows.map((r) => r.label.length));
  return [`rank  score   ${'tile'.padEnd(w)}`, ...rows.map((r) => `${String(r.rank).padStart(4)}  ${r.score.toFixed(4)}  ${r.label}`)].join('\n');
}

/** Where the score JSON goes: next to the PNG, <name>.scores.json. */
export const scoreJsonPath = (outPng) => outPng.replace(/\.png$/i, '') + '.scores.json';
