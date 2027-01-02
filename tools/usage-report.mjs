#!/usr/bin/env node
// Fred's usage log (main/usage-log.js): what he reaches for. Prints the top controls and the splits by panel, view, tier
// (easy / full) and device (phone / desktop).
//   node tools/usage-report.mjs                    fetch every device's log from the worker (needs BSPLINE_EDIT_PASSWORD in
//                                                  .env.local or the environment, and BSPLINE_PRESETS_API_URL or --api <url>)
//   node tools/usage-report.mjs file.json [...]    read downloaded Settings > Help > Download files
// The password is read at runtime and only ever sent as a Bearer header; it is never printed.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const PHONE_MAX_W = 600;
const TOP = 25;

export function summarize(events) {
  const by = (keyFn) => { const m = new Map(); for (const e of events) { const k = keyFn(e); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
  return {
    total: events.length,
    controls: by((e) => `${e.id || '(no id)'}${e.label ? ` "${e.label}"` : ''} [${e.kind}]`),
    panels: by((e) => e.panel || '(none)'),
    views: by((e) => e.view || '(none)'),
    tiers: by((e) => e.tier || '(none)'),
    devices: by((e) => ((e.w || 0) < PHONE_MAX_W ? 'phone' : 'desktop')),
  };
}

export function render(s) {
  const block = (title, rows, n = Infinity) => `\n${title}\n${rows.slice(0, n).map(([k, c]) => `  ${String(c).padStart(6)}  ${((100 * c) / s.total).toFixed(1).padStart(5)}%  ${k}`).join('\n')}`;
  return [`${s.total} events`, block(`Top ${TOP} controls`, s.controls, TOP), block('By panel', s.panels), block('By view', s.views), block('Easy vs full', s.tiers), block('Phone vs desktop', s.devices)].join('\n');
}

function readEnvLocal() {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  for (const p of [join(root, '.env.local'), 'D:/APPS/b-spline-generator-web-addin/.env.local']) {
    if (!existsSync(p)) continue;
    const m = readFileSync(p, 'utf8').match(/^\s*BSPLINE_EDIT_PASSWORD\s*=\s*(.*)$/m);
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return null;
}

async function main(argv) {
  const files = argv.filter((a) => a.endsWith('.json'));
  let events = [];
  if (files.length) {
    for (const f of files) events.push(...(JSON.parse(readFileSync(f, 'utf8')).events || []));
  } else {
    const ai = argv.indexOf('--api');
    const api = (ai >= 0 ? argv[ai + 1] : process.env.BSPLINE_PRESETS_API_URL || '').replace(/\/+$/, '');
    const pw = process.env.BSPLINE_EDIT_PASSWORD || readEnvLocal();
    if (!api || !pw) { console.error('Need --api <worker url> (or BSPLINE_PRESETS_API_URL) and the edit password (.env.local / BSPLINE_EDIT_PASSWORD), or pass downloaded .json files.'); process.exit(2); }
    const get = async (p) => { const r = await fetch(api + p, { headers: { Authorization: `Bearer ${pw}` } }); if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`); return r.json(); };
    for (const d of (await get('/usage')).devices) events.push(...(await get(`/usage/${d.deviceId}`)).events);
  }
  if (!events.length) { console.log('no events yet'); return; }
  console.log(render(summarize(events)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
