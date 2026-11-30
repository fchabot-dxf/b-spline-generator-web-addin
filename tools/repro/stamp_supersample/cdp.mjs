// STAMP SUPERSAMPLE probes (Fred 2026-11-30, core/stamp/supersample.js). Serve a checkout (cd bspline-frame-builder &&
// python ../tools/brick-matrix/serve.py <port>), start a hidden headless Chrome with --remote-debugging-port=<cdp>, then:
//   board:   node cdp.mjs <cdp> nav <app url>   (+ '?realCloud=1' for Fred's board: READ-ONLY, writes are refused below)
//            node cdp.mjs <cdp> eval load-hourglass.js            -- or: eval -e "window.__probeBoard='flat'" ; eval make-board.js
//   fixture: node cdp.mjs <cdp> eval capture.js --out <dir>/cap-<board>.json   (x4 boards) ; node make-fixture.cjs <dir> <json>
//   shots:   node cdp.mjs <cdp> eval -e "window.__cam={ex,ez,r,tz,at:[bx,by]}" ; eval cam.js ; shotclip <png>
//   timing:  node cdp.mjs <cdp> eval timing.js   (through tools/heavy-run.ps1)
//   harness.mjs: the analytic-shape measurements (node)
// Tiny CDP driver for an already-running headless Chrome: node cdp.mjs <port> <cmd> [args...]
//   nav <url> [waitMs]        clear storage of the origin, seed Math.random, navigate, wait
//   eval <file.js|-e expr>    evaluate (awaitPromise) in the page; prints the value
//   shot <file.png>           screenshot
//   size <w> <h>              device metrics
import { readFileSync, writeFileSync } from 'node:fs';
const [PORT, CMD, ...ARGS] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = list.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
  if (msg.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: ++id, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  if (msg.method === 'Runtime.exceptionThrown') errors.push((msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text).split('\n')[0]);
});
const send = (method, params = {}, ms = 600000) => new Promise((r) => {
  const i = ++id; const t = setTimeout(() => { pending.delete(i); r({ error: `timeout ${method}` }); }, ms);
  pending.set(i, (msg) => { clearTimeout(t); r(msg); }); ws.send(JSON.stringify({ id: i, method, params }));
});
await send('Runtime.enable'); await send('Page.enable');
if (CMD === 'nav') {
  const url = ARGS[0];
  // leave the page first: its unload handler saves the session, which a clear BEFORE leaving would not catch
  await send('Page.navigate', { url: 'about:blank' }); await sleep(1500);
  await send('Storage.clearDataForOrigin', { origin: new URL(url).origin, storageTypes: 'all' });
  await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true }); await send('Network.clearBrowserCache');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: '(()=>{ let s=12345; Math.random=()=>{ s=(s*16807)%2147483647; return (s-1)/2147483646; }; })();' });
  // READ-ONLY cloud: any non-GET request to the projects worker is refused in the page (never reaches Fred's projects)
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{ const real = window.fetch.bind(window); window.__blockedWrites = [];
    window.fetch = (input, init = {}) => { const url = typeof input === 'string' ? input : input.url; const m = String(init.method || (input && input.method) || 'GET').toUpperCase();
      if (/workers\\.dev/.test(url) && m !== 'GET') { window.__blockedWrites.push(m + ' ' + url); return Promise.resolve(new Response('{"error":"read-only probe"}', { status: 403 })); }
      return real(input, init); };
    const so = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { if (/workers\\.dev/.test(u) && String(m).toUpperCase() !== 'GET') { window.__blockedWrites.push('XHR ' + m + ' ' + u); u = 'http://127.0.0.1:9/blocked'; } return so.call(this, m, u, ...r); };
    if (navigator.sendBeacon) { const sb = navigator.sendBeacon.bind(navigator); navigator.sendBeacon = (u, d) => (/workers\\.dev/.test(u) ? (window.__blockedWrites.push('beacon ' + u), false) : sb(u, d)); } })();` });
  await send('Page.navigate', { url }); await sleep(Number(ARGS[1] || 9000));
  console.log('navigated', url);
} else if (CMD === 'eval') {
  const expr = ARGS[0] === '-e' ? ARGS[1] : readFileSync(ARGS[0], 'utf8');
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.error || r.result?.exceptionDetails) console.log('EVAL ERROR', JSON.stringify(r.error || r.result.exceptionDetails).slice(0, 800));
  else { const v = r.result?.result?.value; const oi = ARGS.indexOf('--out'); if (oi >= 0) { writeFileSync(ARGS[oi + 1], typeof v === 'string' ? v : JSON.stringify(v)); console.log('wrote', ARGS[oi + 1]); } else console.log(typeof v === 'string' ? v : JSON.stringify(v)); }
} else if (CMD === 'shot') {
  const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(ARGS[0], Buffer.from(r.result.data, 'base64')); console.log('shot', ARGS[0]);
} else if (CMD === 'shotclip') {
  const c = await send('Runtime.evaluate', { expression: 'JSON.stringify(window.__clip)', returnByValue: true });
  const clip = JSON.parse(c.result.result.value);
  const r = await send('Page.captureScreenshot', { format: 'png', clip }); writeFileSync(ARGS[0], Buffer.from(r.result.data, 'base64')); console.log('shot', ARGS[0]);
} else if (CMD === 'size') {
  await send('Emulation.setDeviceMetricsOverride', { width: Number(ARGS[0]), height: Number(ARGS[1]), deviceScaleFactor: 1, mobile: false });
  console.log('size', ARGS[0], ARGS[1]);
}
await sleep(300);
if (errors.length) console.log('page exceptions:', JSON.stringify(errors));
ws.close(); process.exit(0);
