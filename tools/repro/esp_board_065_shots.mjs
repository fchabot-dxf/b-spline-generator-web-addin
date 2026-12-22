// ESP board Palette 0.65 evidence (esp-board-065): the REAL app in headless Chrome, a FAKE board (the page's WebSocket
// answers like the device, its state kept in sessionStorage so it outlives a page reload as the real board's RAM does;
// the client's "is the board on?" look answered in the page; nothing goes to esp32-lab.local or the cloud):
//   1  the Preview page's layout as the app sends it (the model item, the zoom row) for a 0.64 board (no 'xsmall' in its
//      hello) and a 0.65 one (hello sizes with 'xsmall'): layout_hello_without_xsmall.json / layout_hello_with_xsmall.json
//   2  kept pieces: page 1 links, the board has nothing, the piece goes (keyed); the page RELOADS (Page.reload, the
//      session restarts and links by itself), the board says what it kept, the app asks with the same key, the board
//      has it: no mesh data. kept_piece_log.json = every mesh message app -> board and board -> app, page by page
//   3  the colour sent (the model widget's color, link.set and the layout) for the default terrain and for a brick wall
//      (the Brick layer's Wall tool, Generate, Apply: the editor's own buttons): colour.json, and the board's drawing of
//      the piece in that colour (Mesh3D's math, as tools/repro/esp_board_model_shots.mjs) colour_terrain.png /
//      colour_brick_wall.png
//   node tools/repro/esp_board_065_shots.mjs [outdir] [httpPort] [cdpPort]
// Serves bspline-frame-builder/ with tools/brick-matrix/serve.py; Chrome headless + hidden. Only the pids it starts are killed.
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] || path.join(REPO, '.evidence/esp-board-065'));
const HP = Number(process.argv[3] || 8875), CDP = Number(process.argv[4] || 9475);
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn('python', [path.join(REPO, 'tools/brick-matrix/serve.py'), String(HP)], { cwd: path.join(REPO, 'bspline-frame-builder'), stdio: 'ignore', windowsHide: true });
const profile = path.join(process.env.TEMP || OUT, `esp-board-065-chrome-${CDP}`);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`,
  `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1400,900', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'ignore', windowsHide: true });
console.log('server pid', server.pid, 'chrome pid', chrome.pid);
const kill = (p) => { try { execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* gone */ } };
process.on('exit', () => { kill(chrome); kill(server); });

let wsUrl;
for (let i = 0; i < 60 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json()).find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ } if (!wsUrl) await sleep(250); }
const ws = new WebSocket(wsUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const pageErrors = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) console.log('EVAL-EXC', r.result.exceptionDetails.exception?.description?.split('\n')[0]); return r.result?.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
// before any page script: storage cleared unless the probe keeps it (a reload), a seeded Math.random, the fake board
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
  const SS = sessionStorage;
  if (!SS.getItem('__fbKeep')) { try { localStorage.clear(); } catch (e) {} }
  let s = 12345; Math.random = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const realFetch = window.fetch;
  window.fetch = (input, init) => { const u = typeof input === 'string' ? input : input && input.url; return /esp32-lab[.]local/.test(String(u)) ? Promise.resolve(new Response('', { status: 200 })) : realFetch(input, init); };
  const J = (k, d) => { try { return JSON.parse(SS.getItem(k) || d); } catch (e) { return JSON.parse(d); } };
  const log = (m) => { const L = J('__fbLog', '[]'); L.push({ page: SS.getItem('__fbPage') || '?', at: Math.round(performance.now()), ...m }); SS.setItem('__fbLog', JSON.stringify(L)); };
  window.__espBoard = { layouts: [], sets: [] };
  class FakeWS {
    constructor(url) { this.url = url; setTimeout(() => this.onopen && this.onopen(), 0); }
    reply(m) { if (m.t !== 'pong') log({ dir: 'board->app', ...m }); setTimeout(() => this.onmessage && this.onmessage({ data: JSON.stringify(m) }), 0); }
    send(d) {
      if (typeof d !== 'string') return;
      for (const line of d.split('\\n')) {
        if (!line) continue;
        const m = JSON.parse(line);
        if (m.t === 'layout') { window.__espBoard.layouts.push(m); if (window.__espBoard.layouts.length > 8) window.__espBoard.layouts.shift(); }
        if (m.t === 'set') window.__espBoard.sets.push(m);
        if (m.t === 'ping') this.reply({ t: 'pong', n: m.n });
        if (m.t === 'hello') {
          const cfg = J('__fbCfg', '{}');
          this.reply({ t: 'hello', v: 1, role: 'device', device: { name: 'ESP Panel (fake)', fw: cfg.fw || '0.65' }, screen: { w: 240, h: 320 }, icon: { size: 32, format: 'a4' }, ...(cfg.sizes ? { sizes: cfg.sizes } : {}), max: 65536 });
          if (cfg.keeps) this.reply({ t: 'kept', models: J('__fbKept', '{}') });
        }
        if (m.t === 'mesh') {
          log({ dir: 'app->board', t: 'mesh', id: m.id, ...(m.key ? { key: m.key } : {}), ...(m.use ? { use: true } : {}), ...(m.level ? { level: m.level } : {}), ...(m.nv !== undefined ? { nv: m.nv, nt: m.nt } : {}), ...(m.more ? { more: true } : {}), ...(m.data ? { dataChars: m.data.length } : {}) });
          if (m.use) { const k = J('__fbKept', '{}'); const have = k[m.id] === m.key; this.reply({ t: 'meshed', id: m.id, key: m.key, have, ...(have ? { level: 'full', nv: J('__fbKeptNv', '{}')[m.id]?.[0], nt: J('__fbKeptNv', '{}')[m.id]?.[1] } : {}) }); }
          else if (m.data) {
            if (m.nv !== undefined) this.level = { key: m.key, nv: m.nv, nt: m.nt };
            if (!m.more) {
              if (m.level === 'full' && this.level.key && J('__fbCfg', '{}').keeps) {
                const k = J('__fbKept', '{}'); k[m.id] = this.level.key; SS.setItem('__fbKept', JSON.stringify(k));
                const n = J('__fbKeptNv', '{}'); n[m.id] = [this.level.nv, this.level.nt]; SS.setItem('__fbKeptNv', JSON.stringify(n));
              }
              this.reply({ t: 'meshed', id: m.id, level: m.level, nv: this.level.nv, nt: this.level.nt });
            }
          }
        }
      }
    }
    close() { setTimeout(() => this.onclose && this.onclose({ code: 1000, reason: '' }), 0); }
  }
  window.WebSocket = FakeWS;
})();` });

const URL = `http://127.0.0.1:${HP}/b-spline-gen/html/bspline_gen_palette.html`;
const SESSION = `(await import('/b-spline-gen/html/main/esp-panel.js')).espPanelSession()`;
const ST = `await import('/b-spline-gen/html/core/state.js')`;
const ready = async () => {
  for (let i = 0; i < 120 && !(await ev('!!window.__preview && !!window.__preview._mesh')); i++) await sleep(500);
  for (let i = 0; i < 120; i++) { const d = await ev(`import('/b-spline-gen/html/core/state.js').then((m) => (m.bootRestore ? m.bootRestore.complete : true))`); if (d) break; await sleep(500); }
  for (let i = 0; i < 90; i++) {
    const a = await ev(`(async()=>(${ST}).lastResultGeneration)()`); await sleep(1200);
    const b = await ev(`(async()=>(${ST}).lastResultGeneration)()`);
    if (a === b && i > 0) return;
  }
};
/** A page load with the fake board set up as `cfg`, as page `page`; `keep`: a reload (storage and the board's RAM kept). */
async function load(page, cfg, { keep = false } = {}) {
  if (!keep) { await send('Page.navigate', { url: URL }); await sleep(800); }
  await ev(`(() => { ${keep ? '' : 'sessionStorage.clear();'} sessionStorage.setItem('__fbCfg', ${JSON.stringify(JSON.stringify(cfg))}); sessionStorage.setItem('__fbPage', ${JSON.stringify(page)});
    ${keep ? "sessionStorage.setItem('__fbKeep', '1');" : "sessionStorage.removeItem('__fbKeep');"} return 1; })()`);
  await send('Page.reload'); await sleep(1500);
  await ready();
}
/** ESP on with the Preview role (stored as Settings stores it), linked to the fake board. */
const espOnLinked = () => ev(`(async () => {
  localStorage.setItem('bspline.espPanel.role', 'preview');
  const cb = document.getElementById('espPanelEnabled'); cb.checked = true; cb.dispatchEvent(new Event('change'));
  for (let i = 0; i < 50 && !${SESSION}; i++) await new Promise((r) => setTimeout(r, 100));
  const s = ${SESSION}; if (s.status.state !== 'linked') s.connectWifi();
  for (let i = 0; i < 100 && s.status.state !== 'linked'; i++) await new Promise((r) => setTimeout(r, 50));
  return s.status.state; })()`);
/** Wait until this page's piece is settled on the board: a meshed 'full' or a have answer, then a quiet second. */
async function pieceSettled(page) {
  for (let i = 0; i < 120; i++) {
    const done = await ev(`JSON.parse(sessionStorage.getItem('__fbLog') || '[]').some((m) => m.page === ${JSON.stringify(page)} && m.dir === 'board->app' && m.t === 'meshed' && (m.level === 'full' || m.have === true))`);
    if (done) break;
    await sleep(500);
  }
  await sleep(1500);
}
/** The Preview page as the app sent it last, the model item's colour and the colour sets. */
const PREVIEW_NOW = `(async () => {
  const L = window.__espBoard.layouts.at(-1), page = L && L.pages.find((p) => p.id === 'esp.preview');
  const E = await import('/b-spline-gen/html/main/esp-panel.js');
  return { layoutRev: L && L.rev, page,
    colourSets: window.__espBoard.sets.filter((m) => m.values && m.values.piece && 'color' in m.values.piece).map((m) => m.values.piece.color),
    previewRoom: E.PREVIEW_ROOM, zoomSizes: E.PREVIEW_ZOOM_SIZES };
})()`;
// the board's drawing of the piece in the colour sent (Mesh3D's math: turned by yaw about y, then pitch about x; ortho)
const DRAW = (colour) => `(async()=>{
  const C = await import('/b-spline-gen/html/main/esp-panel-vendor/espPanel.js');
  const E = await import('/b-spline-gen/html/main/esp-panel.js');
  const B = await import('/b-spline-gen/html/core/preview/board-mesh.js');
  const pv = window.__preview, T = window.THREE, m = pv.boardMesh(), L = C.meshLevel(m.positions, m.indices, 25000), k = 1 / 16000;
  const W = 232, H = 249, pose = E.BOARD_START_POSE, D = Math.PI / 180, s = Math.min(W / 1.44, H / 2) * 0.96 * pose.zoom;
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(Float32Array.from(L.v, (v) => v * k), 3));
  geo.setIndex(new T.BufferAttribute(Uint32Array.from(L.t), 1)); geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ color: ${JSON.stringify(colour)}, flatShading: true, side: m.closed ? T.FrontSide : T.DoubleSide }));
  mesh.rotation.set(pose.pitch * D, pose.yaw * D, 0, 'XYZ');
  const scene = new T.Scene(); scene.add(mesh); scene.add(new T.AmbientLight(0xffffff, 0.45));
  const sun = new T.DirectionalLight(0xffffff, 0.7); sun.position.set(0.3, 0.6, 1); scene.add(sun);
  const cam = new T.OrthographicCamera(-W / 2 / s, W / 2 / s, H / 2 / s, -H / 2 / s, -10, 10); cam.position.set(0, 0, 5); cam.lookAt(0, 0, 0);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const r = new T.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); r.setClearColor(0x303540, 1); r.render(scene, cam);
  const out = document.createElement('canvas'); out.width = W; out.height = H + 22; const g = out.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height); g.drawImage(cv, 0, 22);
  g.fillStyle = ${JSON.stringify(colour)}; g.fillRect(2, 4, 14, 14); g.fillStyle = '#000'; g.font = '12px sans-serif'; g.fillText('color ' + ${JSON.stringify(colour)} + ' (model widget)', 20, 15);
  r.dispose();
  return { png: out.toDataURL('image/png').split(',')[1], boardColour: pv.boardColour(), key: B.boardMeshKey(m.positions, m.indices), triangles: m.triangles };
})()`;
const png = (name, b64) => writeFileSync(path.join(OUT, name), Buffer.from(b64, 'base64'));

// 1a. a 0.64 board: no 'xsmall' in its hello
await load('old-board', { fw: '0.64', sizes: ['small', 'normal', 'large'] });
console.log('old board link', await espOnLinked());
await pieceSettled('old-board');
const oldLayout = await ev(PREVIEW_NOW);
writeFileSync(path.join(OUT, 'layout_hello_without_xsmall.json'), JSON.stringify({ board: { fw: '0.64', sizes: ['small', 'normal', 'large'] }, ...oldLayout }, null, 1));

// 1b + 2 + 3. a 0.65 board that keeps pieces: page 1
const SIZES65 = ['xxsmall', 'xsmall', 'small', 'normal', 'large'];
await load('page-1', { fw: '0.65', sizes: SIZES65, keeps: true });
console.log('page-1 link', await espOnLinked());
await pieceSettled('page-1');
const newLayout = await ev(PREVIEW_NOW);
writeFileSync(path.join(OUT, 'layout_hello_with_xsmall.json'), JSON.stringify({ board: { fw: '0.65', sizes: SIZES65 }, ...newLayout }, null, 1));
const terrain = await ev(DRAW(newLayout.colourSets.at(-1) || '#000000'));
png('colour_terrain.png', terrain.png);

// 2. the reload: storage and the board's RAM kept; the session starts at boot and links by itself
await load('page-2-after-reload', { fw: '0.65', sizes: SIZES65, keeps: true }, { keep: true });
const relinked = await ev(`(async () => { for (let i = 0; i < 100; i++) { const s = ${SESSION}; if (s && s.status.state === 'linked') return 'linked'; await new Promise((r) => setTimeout(r, 100)); } const s = ${SESSION}; return s ? s.status.state : 'no session'; })()`);
console.log('page-2 link (by itself)', relinked);
await pieceSettled('page-2-after-reload');
const afterReload = await ev(PREVIEW_NOW);
const keyAfterReload = (await ev(DRAW('#000000'))).key;

// 3. a brick wall (the editor's own buttons), back in 3D: its colour
const click = (elId, wait = 1200) => ev(`(async()=>{ const b=document.getElementById(${JSON.stringify(elId)}); if(!b) return 'MISSING'; if(b.disabled) return 'DISABLED'; b.click(); await new Promise(r=>setTimeout(r,${wait})); return 'ok'; })()`);
const steps = [];
steps.push(await click('viewMode_2d', 3000));
for (let i = 0; i < 30 && !(await ev('!!window.svgEditor?._sketchLayer')); i++) await sleep(1000);
await ev(`sessionStorage.setItem('__fbPage', 'page-2-brick-wall')`);
steps.push(await click('editorLayerStackAddBtn', 600));
steps.push(await click('editorLayerStackAdd_brick', 2500));
steps.push(await click('brickTool_wall', 900));
steps.push(await click('brickGenerate', 4000));
steps.push(await click('editorApply', 4000));
steps.push(await click('viewMode_3d', 3000));
await ready();
await pieceSettled('page-2-brick-wall');
const brick = await ev(PREVIEW_NOW);
const brickDraw = await ev(DRAW(brick.colourSets.at(-1) || '#000000'));
png('colour_brick_wall.png', brickDraw.png);
const shot = await send('Page.captureScreenshot', { format: 'png' });
png('app_brick_wall_3d.png', shot.result.data);

const log = await ev(`JSON.parse(sessionStorage.getItem('__fbLog') || '[]')`);
const meshOf = (page) => log.filter((m) => m.page === page);
const dataParts = (page) => meshOf(page).filter((m) => m.dir === 'app->board' && m.dataChars).length;
writeFileSync(path.join(OUT, 'kept_piece_log.json'), JSON.stringify({
  summary: {
    'page-1': { meshDataParts: dataParts('page-1'), key: meshOf('page-1').find((m) => m.key)?.key },
    'page-2-after-reload': { linkedByItself: relinked, meshDataParts: dataParts('page-2-after-reload'), key: meshOf('page-2-after-reload').find((m) => m.key)?.key, keyOfThePieceNow: keyAfterReload,
      boardSaidKept: meshOf('page-2-after-reload').find((m) => m.t === 'kept')?.models },
    'page-2-brick-wall': { meshDataParts: dataParts('page-2-brick-wall'), key: meshOf('page-2-brick-wall').find((m) => m.key)?.key },
  },
  log,
}, null, 1));
const colour = {
  rule: 'core/preview/board-mesh.js boardPieceColour: the colour covering the most of the drawn top (area on the drape, at each drawn triangle), the drape paint where opaque, else the terrain material base colour (terrain-mesh.js TERRAIN_BASE_COLOUR)',
  defaultTerrain: { setsSent: newLayout.colourSets, layoutModelColor: newLayout.page?.items?.[0]?.color ?? null, boardColourNow: terrain.boardColour, triangles: terrain.triangles },
  afterReload: { setsSent: afterReload.colourSets, layoutModelColor: afterReload.page?.items?.[0]?.color ?? null },
  brickWall: { steps, setsSent: brick.colourSets, layoutModelColor: brick.page?.items?.[0]?.color ?? null, boardColourNow: brickDraw.boardColour, triangles: brickDraw.triangles,
    lookMode: await ev(`(async()=>{ const S = ${ST}; return S.P.brickSettings && S.P.brickSettings.lookMode; })()`),
    wallPalette: await ev(`(async()=>{ const S = ${ST}; const Pm = await import('/b-spline-gen/html/core/bricks/palette.js'); return Pm.paletteOf(S.P.brickSettings, 'wall'); })()`) },
  pageErrors,
};
writeFileSync(path.join(OUT, 'colour.json'), JSON.stringify(colour, null, 1));
console.log('summary', JSON.stringify(JSON.parse(JSON.stringify({ old: oldLayout.page?.items?.map((i) => ({ type: i.type, size: i.size, height: i.height })), new: newLayout.page?.items?.map((i) => ({ type: i.type, size: i.size, height: i.height })) }))));
console.log('colours', JSON.stringify({ terrain: colour.defaultTerrain, brick: colour.brickWall }));
console.log('kept', JSON.stringify(JSON.parse(readSummary())));
function readSummary() { return JSON.stringify({ p1: dataParts('page-1'), p2: dataParts('page-2-after-reload'), brick: dataParts('page-2-brick-wall'), relinked }); }
console.log('errors', pageErrors.slice(0, 5));
ws.close();
process.exit(0);
