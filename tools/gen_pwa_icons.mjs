// The installed app's icons (PWA manifest + the iOS home-screen icon), every size rendered from ONE source SVG by
// headless Chrome. Swapping the app icon = change ICON_SOURCE and re-run:
//     node tools/gen_pwa_icons.mjs                      # (re)write every PNG in ICONS
//     node tools/gen_pwa_icons.mjs --sheet <out.png>    # the options sheet (each option at 512 / 48 px + phone masks)
// The source SVGs (tools/pwa-icons/option-*.svg) draw a full-bleed <rect id="bg"> and the art in <g id="art">; the
// maskable icon is the same SVG shrunk into the 80 % safe circle on its own bg colour (Android crops it to its mask).
// The manifest (b-spline-gen/html/manifest.webmanifest) lists these files; tests/pwa-manifest.test.js reads the PNG
// headers against it.
import { spawn, execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ICON_SOURCE = 'tools/pwa-icons/option-a.svg';   // the wired option (Fred 2026-12-05: A = the add-in's art)
export const ICON_OPTIONS = { A: 'tools/pwa-icons/option-a.svg', B: 'tools/pwa-icons/option-b.svg', C: 'tools/pwa-icons/option-c.svg' };
export const OUT_DIR = 'bspline-frame-builder/b-spline-gen/html/assets/pwa';
/** inset = the art's share of the icon's width (maskable: inside the 80 % safe circle; 0.74 leaves the corners out) */
export const ICONS = [
  { file: 'icon-192.png', size: 192, inset: 1 },
  { file: 'icon-512.png', size: 512, inset: 1 },
  { file: 'icon-maskable-512.png', size: 512, inset: 0.74 },
  { file: 'apple-touch-icon-180.png', size: 180, inset: 1 },
];
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function svgBg(svg) {
  const m = svg.match(/<rect[^>]*id="bg"[^>]*fill="(#[0-9A-Fa-f]{3,8})"/);
  if (!m) throw new Error('icon SVG has no <rect id="bg" fill="#..."> (the maskable icon needs its bg colour)');
  return m[1];
}
const dataUrl = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

async function withChrome(fn) {
  const profile = mkdtempSync(path.join(os.tmpdir(), 'pwa-icons-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run',
    '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  try {
    let port = null;
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(100);
      const f = path.join(profile, 'DevToolsActivePort');
      if (existsSync(f)) port = readFileSync(f, 'utf8').split('\n')[0].trim() || null;
    }
    if (!port) throw new Error('no Chrome DevTools port');
    let wsUrl = null;
    for (let i = 0; i < 50 && !wsUrl; i++) {
      try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {}
      if (!wsUrl) await sleep(100);
    }
    const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
    let id = 0; const pending = new Map();
    ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
    const send = (method, params = {}) => new Promise((res, rej) => {
      const i = ++id; pending.set(i, (m) => (m.error ? rej(new Error(`${method}: ${m.error.message}`)) : res(m.result)));
      ws.send(JSON.stringify({ id: i, method, params }));
    });
    await send('Page.enable');
    const shoot = async (html, width, height) => {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await send('Page.navigate', { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
      const { result } = await send('Runtime.evaluate', { expression: `new Promise((r) => { const go = () => Promise.all([...document.images].map((i) => i.decode().then(() => 0, () => (i.complete && i.naturalWidth > 0 ? 0 : 1)))).then((bad) => requestAnimationFrame(() => r(bad.reduce((a, b) => a + b, 0)))); document.readyState === 'complete' ? go() : addEventListener('load', go); })`, awaitPromise: true, timeout: 15000 });
      if (result?.value !== 0) throw new Error(`icon page: ${result?.value ?? '?'} image(s) failed to decode`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width, height, scale: 1 } });
      return Buffer.from(data, 'base64');
    };
    const out = await fn(shoot);
    ws.close();
    return out;
  } finally {
    try { execFileSync('taskkill', ['/PID', String(chrome.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch {}
    await sleep(300);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

/** One icon: the SVG at `inset` of the width, centred, on its own bg colour (full bleed, opaque). */
function iconHtml(svg, size, inset) {
  const w = size * inset, o = (size - w) / 2;
  return `<!doctype html><html><body style="margin:0;width:${size}px;height:${size}px;overflow:hidden;background:${svgBg(svg)}">`
    + `<img src="${dataUrl(svg)}" style="position:absolute;left:${o}px;top:${o}px;width:${w}px;height:${w}px"></body></html>`;
}

function sheetHtml() {
  const col = Object.entries(ICON_OPTIONS).map(([k, p]) => {
    const svg = readFileSync(path.join(ROOT, p), 'utf8'), bg = svgBg(svg), u = dataUrl(svg);
    const masked = (r) => `<div style="width:192px;height:192px;border-radius:${r};overflow:hidden;background:${bg};position:relative">`
      + `<img src="${u}" style="position:absolute;left:${192 * 0.13}px;top:${192 * 0.13}px;width:${192 * 0.74}px;height:${192 * 0.74}px"></div>`;
    const ios = `<div style="width:180px;height:180px;border-radius:22.37%;overflow:hidden"><img src="${u}" style="width:180px;height:180px;display:block"></div>`;
    return `<div class="c"><h1>${k}${p === ICON_SOURCE ? ' <small>(wired)</small>' : ''}</h1>`
      + `<img src="${u}" width="512" height="512" style="display:block">`
      + `<div class="row"><figure><img src="${u}" width="48" height="48"><figcaption>48 px</figcaption></figure>`
      + `<figure>${masked('50%')}<figcaption>Android (round mask)</figcaption></figure>`
      + `<figure>${ios}<figcaption>iOS (rounded square)</figcaption></figure></div></div>`;
  }).join('');
  return `<!doctype html><html><head><style>body{margin:0;padding:24px;background:#e9ecef;font:16px system-ui,sans-serif;display:flex;gap:32px}`
    + `h1{margin:0 0 12px;font-size:28px}small{font-size:14px;color:#0a7}.row{display:flex;gap:20px;align-items:flex-end;margin-top:16px}`
    + `figure{margin:0;display:flex;flex-direction:column;align-items:center;gap:6px}figcaption{font-size:12px;color:#444}</style></head>`
    + `<body>${col}</body></html>`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const sheetAt = process.argv.indexOf('--sheet');
  if (sheetAt > 0) {
    const out = process.argv[sheetAt + 1];
    const png = await withChrome((shoot) => shoot(sheetHtml(), 3 * 512 + 2 * 32 + 48, 512 + 330));
    writeFileSync(out, png); console.log(`pwa icons: sheet -> ${out}`);
  } else {
    const svg = readFileSync(path.join(ROOT, ICON_SOURCE), 'utf8');
    await withChrome(async (shoot) => {
      for (const ic of ICONS) {
        writeFileSync(path.join(ROOT, OUT_DIR, ic.file), await shoot(iconHtml(svg, ic.size, ic.inset), ic.size, ic.size));
        console.log(`pwa icons: ${OUT_DIR}/${ic.file} (${ic.size} px) from ${ICON_SOURCE}`);
      }
    });
  }
}
