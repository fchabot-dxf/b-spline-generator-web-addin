// Brick matrix group 'grout': the joint height under each grout profile.
// Declared rows / constants for this group live HERE; run.mjs only drives them (tools/brick-matrix/groups/index.mjs).

// ---- F35 item 62 (seat D): the JOINT HEIGHT under each grout profile, from the 3D heights the page exposes (final heights
// minus the base terrain), wall interior only. Flush fills a joint to the bricks' face; Recessed sinks it below the ground.
// Measured on T1 7x9 at the fix (a972287): Flush joint median 0.101 vs brick median 0.113 in; before it, 0.000.
// Owner 2026-12-27 (the bricks' height model, core/bricks/library.js HEIGHT_MODELS): a NEW board stands its bricks AND their grout
// Height above the surface ('stand') -- Recessed sits the joints Grout depth below the brick TOPS, Flush at them. A SAVED board
// ('legacy', MIGRATIONS 'brick-height-legacy') keeps the item 62 rule: Flush to the face, Recessed below the ground. Each profile
// row names its `model`; the runner sets brickSettings.heightModel to it first (a saved board = 'legacy' on this same wall).
// `topMinusJoint` (stand): brick median - joint median = `near` (Recessed: the wall's Grout depth; Flush: 0) within `tolIn`.
// Measured (stand, T1 7x9, Smooth, Grout depth 0.05): brick 0.1113 vs joint 0.0590 = 0.0523.
// Owner 2026-12-28 ("make the joint depth the single setting"): the Recessed / Flush pair retired -- each row TYPES the one
// Joint depth field (`depth`): 0 = flush, > 0 = recessed by it (main/brick-panel.js setJointDepth).
export const GROUT_JOINTS = {
  template: 'template_1', wallTool: 'region:wall', control: 'brickGroutDepth',
  profiles: [
    { depth: 0, model: 'stand', name: 'Joint depth 0 (flush) sets the joints at the brick tops', topMinusJoint: { near: 'zero', tolIn: 0.015 }, introducedBy: 'e40d7b3d' },
    { depth: 0.05, model: 'stand', name: 'Joint depth 0.05 sits the joints that far below the brick tops', topMinusJoint: { near: 'groutDepth', tolIn: 0.015 }, introducedBy: 'e40d7b3d' },
    { depth: 0, model: 'legacy', name: 'Joint depth 0 (flush) fills the joints to the brick face (saved board)', jointOverBrickAtLeast: 0.75 },
    { depth: 0.05, model: 'legacy', name: 'Joint depth 0.05 sinks the joints below the ground (saved board)', jointBelow: 0 },
  ],
  restoreModel: 'stand', // the board's own model again for the rows after (EDGE_BAND)
  introducedBy: 'a972287',
};

// ---- item 74n (seat D): the panel's CUT EDGE -- the grid points within `bandIn` inside the panel outline stand at brick
// height as often as the interior does (no low band = no teeth along the edge). Measured on main bc49c4a, T1 basketweave:
// band 0.07 / 0.08 / 0.13 vs interior 0.71 / 0.75 / 0.79 at 0.75 / 1 / 1.25 in; with the edge ring 0.81 / 0.85 / 0.87.
// The bar is a SHARE of the interior (seat D 2026-10-08, the advisor's gate failed it alone at 1.25 in): the scene is the
// page's fresh start (random terrain / seed) and a basketweave lays different bricks along the 0.025 in band each run --
// MEASURED band / interior over 6 healthy runs x 3 sizes (main x2, generate-first-tap x2, the gate, 74n's own): 0.74-1.12; the
// defect (the edge copy off, 74n's mutation): 0.05-0.16 vs 0.72-0.81 = at most 0.21. The old "within 0.15" bar sat in the
// scene's own noise; half the interior's share fails the teeth (<= 0.21) and passes the worst healthy run (0.74) with room.
export const EDGE_BAND = {
  template: 'template_1', wallTool: 'region:wall', pattern: 'brickPattern_basketweave', sizes: [0.75, 1, 1.25],
  bandIn: 0.025, interiorFromIn: 0.1, minShareOfInterior: 0.5, marker: 'panelTrimOutline', introducedBy: 'item74n',
};

// ---- the runner, moved verbatim from run.mjs. Its page / CDP helpers are run.mjs's own, bound once by
// groups/index.mjs bindGroups(ctx) before the first runner runs.
let js, jsJSON, click, exists, heightsSettled, editorOpen, apply, checkRow, openEditorTab, setValue, send, waitApp, sleep;
export function bind(ctx) { ({ js, jsJSON, click, exists, heightsSettled, editorOpen, apply, checkRow, openEditorTab, setValue, send, waitApp, sleep } = ctx); }

// The joint-depth rows (GROUT_JOINTS) measure brick and joint MEDIANS on the board the page lays (advisor 2026-12-29, the grout row
// settled: a fresh start picks a random terrain and Generate draws a seed, so each run measured another board, and the
// Flush offset moved 0.000-0.017 in against its 0.015 in bar). They run on ONE board: a fresh page (storage cleared,
// Math.random seeded -- blind.mjs's FRESH_SEEDED) and the generator reseeded just before Generate (blind.mjs RESEED: the
// draws before it depend on timing).
const SEED_FN = (a0) => `(() => { let a = ${a0}; Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return 1; })()`;
const FRESH_SEEDED = `try { localStorage.clear(); } catch (e) {} ${SEED_FN('0x2f6b9d1')};`;
const RESEED = SEED_FN('0x5eed1');
async function freshSeededPage() {
  const added = await send('Page.addScriptToEvaluateOnNewDocument', { source: FRESH_SEEDED });
  try { await send('Page.reload', {}); await waitApp(); } finally { await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: added.result.identifier }); }
  await sleep(3000);
}
export async function run() { await runGroutJoints(); await runEdgeBand(); }

// item 74n: the raised share of the grid points in the edge band (inside the panel's trim outline) vs the interior
function edgeBandProbe(E) { return `(async()=>{ const st=await import('./core/state.js'); const sm=await import('./main/stamp-mask-manager.js');
  const fp=await import('./editor/editor-frame-profile.js'); const { pointInPolygon }=await import('./core/bricks/index.js');
  const P=st.P, r=st.lastResult, W=P.widthIn, H=P.heightIn, nx=r.nx, nz=r.nz, h=r.heights, base=r.baseHeights;
  const loop=sm.${E.marker}(fp.frameContext(window.svgEditor), nx, nz, W, H); if(!loop) return JSON.stringify({ loop: null });
  const segD=(x,y,a,b)=>{ const dx=b.x-a.x, dy=b.y-a.y; let t=((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1); t=Math.max(0,Math.min(1,t)); return Math.hypot(x-a.x-t*dx, y-a.y-t*dy); };
  const half=P.brickSettings.reliefIn/2; let bn=0, bu=0, inn=0, inu=0;
  for (let j=0;j<nz;j++) for (let i=0;i<nx;i++) { const x=i/(nx-1)*W, y=H*(1-j/(nz-1)); if(!pointInPolygon(x,y,loop)) continue;
    let d=Infinity; for (let q=0;q<loop.length;q++) { d=Math.min(d, segD(x,y,loop[q],loop[(q+1)%loop.length])); if (d<${E.bandIn}) break; }
    const up=h[j*nx+i]-(base?base[j*nx+i]:0) > half;
    if (d<${E.bandIn}) { bn++; if(up) bu++; } else if (d>=${E.interiorFromIn} && d<${E.interiorFromIn}+0.4) { inn++; if(up) inu++; } }
  return JSON.stringify({ band: bn? bu/bn : null, interior: inn? inu/inn : null, bandPoints: bn }); })()`; }
async function runEdgeBand() {
  const E = EDGE_BAND;
  const has = await js(`import('./main/stamp-mask-manager.js').then((m) => typeof m.${E.marker} === 'function', () => false)`);
  for (const size of E.sizes) {
    const name = `Cut edge: no low band at ${size} in (teeth)`;
    if (!has) { checkRow('grout', name, false, '', E.introducedBy); continue; }
    if (!(await editorOpen())) await openEditorTab('row:brick');
    await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); if(!s || s.value===${JSON.stringify(E.template)}) return 1; s.value=${JSON.stringify(E.template)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
    await click(E.wallTool, 800); await setValue('brickSize', size, 'change'); // the board's one size (general-size 2027-01-01)
    await click(E.pattern, 1500); await click('brickGenerate', 3000);
    const g0 = await js(`import('./core/state.js').then((m) => m.lastResultGeneration)`);
    await apply(); await heightsSettled(null, 60000, 1500, g0); // settled AND rebuilt since this lay's Apply
    const m = await jsJSON(edgeBandProbe(E));
    const ok = m.band != null && m.interior > 0 && m.band >= E.minShareOfInterior * m.interior;
    checkRow('grout', name, ok, `edge band (${E.bandIn} in) raised ${m.band?.toFixed(2)} vs interior ${m.interior?.toFixed(2)} (share ${m.interior > 0 ? (m.band / m.interior).toFixed(2) : '-'}, bar ${E.minShareOfInterior}) over ${m.bandPoints} band points`);
  }
}

// F35 item 62: joint height vs brick height per grout profile (GROUT_JOINTS), median over the wall's interior
function jointProbe() { return `(async()=>{ const m=await import('./core/state.js'); const { pointInPolygon } = await import('./core/bricks/index.js');
  const r=m.lastResult, h=r.heights, base=r.baseHeights, nx=r.nx, nz=r.nz, W=m.P.widthIn, H=m.P.heightIn;
  const bb=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick-gen="1"][data-brick="wall"]')].map((n)=>{
    const p=n.getAttribute('points').trim().split(/\\s+/).map((s)=>{ const [x,y]=s.split(',').map(Number); return {x,y}; });
    return { p, x0:Math.min(...p.map((q)=>q.x)), x1:Math.max(...p.map((q)=>q.x)), y0:Math.min(...p.map((q)=>q.y)), y1:Math.max(...p.map((q)=>q.y)) }; });
  const inB=(x,y)=>bb.some((b)=>x>=b.x0&&x<=b.x1&&y>=b.y0&&y<=b.y1&&pointInPolygon(x,y,b.p)); const R=0.04;
  const tool=await import('./editor/editor-brick-tool.js'); const groutDepth=tool.boardJointOf(m.P.brickSettings).depthIn, height=Math.abs(tool.brickDepth(m.P.brickSettings));
  const brick=[], joint=[], rim=[], E=0.03;
  for (let j=0;j<nz;j++) for (let i=0;i<nx;i++){ const k=j*nx+i, x=i/(nx-1)*W, y=H*(1-j/(nz-1)), d=h[k]-(base?base[k]:0);
    if (inB(x,y)) { brick.push(d); if (!(inB(x+E,y)&&inB(x-E,y)&&inB(x,y+E)&&inB(x,y-E))) rim.push(d); }
    else if ((inB(x+R,y)&&inB(x-R,y))||(inB(x,y+R)&&inB(x,y-R))) joint.push(d); }
  const med=(a)=>{ const s=[...a].sort((u,v)=>u-v); return s.length ? s[Math.floor((s.length-1)/2)] : null; };
  return JSON.stringify({ brick: med(brick), rim: med(rim), joint: med(joint), joints: joint.length, groutDepth, height, model: m.P.brickSettings.heightModel || null }); })()`; }
// the board's height model set (a saved board = 'legacy') and re-masked: the app's own 3D-only brick commit
const setModel = (model) => `(async()=>{ const st=await import('./core/state.js'); if (st.P.brickSettings.heightModel === ${JSON.stringify(model)}) return 0;
  st.P.brickSettings.heightModel=${JSON.stringify(model)}; (await import('./main/brick-panel.js')).commitBrickSetting('surface'); return 1; })()`;
async function runGroutJoints() {
  const G = GROUT_JOINTS;
  await freshSeededPage();
  await openEditorTab('row:brick');
  await js(`(async()=>{ const s=document.getElementById('editorFrameTemplate'); if(!s) return 0; s.value=${JSON.stringify(G.template)}; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2000)); return 1; })()`);
  await click(G.wallTool, 800); await js(RESEED); await click('brickGenerate', 3000);
  // the board measured (GROUT_BOARD_HASH=1): the laid pieces and the heights, so two builds can be compared on it
  if (process.env.GROUT_BOARD_HASH) console.log(`GROUT_BOARD ${await js(BOARD_PRINT)}`);
  let Z = null;
  const hasModel = await js(`import('./core/bricks/library.js').then((m) => Array.isArray(m.HEIGHT_MODELS), () => false)`);
  for (const pr of G.profiles) {
    if (!(await exists(G.control))) { checkRow('grout', `Grout: ${pr.name}`, false, 'control missing', G.introducedBy); continue; }
    // a build before the height model: its boards are all 'legacy' -- the stand rows are skipped (introducedBy), the legacy ones run
    if (pr.model === 'stand' && !hasModel) { checkRow('grout', `Grout: ${pr.name}`, false, '', pr.introducedBy); continue; }
    if (!(await editorOpen())) await openEditorTab('row:brick');
    if (pr.model && hasModel) await js(setModel(pr.model));
    Z = await runProfile(pr, Z);
  }
  if (hasModel && G.restoreModel) { if (!(await editorOpen())) await openEditorTab('row:brick'); await js(setModel(G.restoreModel)); await apply(); await heightsSettled(Z); }
}
const BOARD_PRINT = `(async()=>{ const m=await import('./core/state.js'); const fnv=(s)=>{ let h=0x811c9dc5; for (let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,0x01000193); } return (h>>>0).toString(16).padStart(8,'0'); };
  const drawn=['id','data-layer','data-brick-owner','data-brick-element']; const own=(n)=>n.tagName+' '+[...n.attributes].filter((a)=>!drawn.includes(a.name)).map((a)=>a.name+'='+a.value).sort().join(' ');
  const laid=[...window.svgEditor._sketchLayer.node.querySelectorAll('[data-brick-gen]')].map(own).join('|');
  const h=m.lastResult&&m.lastResult.heights; let hh='none'; if (h) { const u=new Uint32Array(h.buffer,h.byteOffset,h.length); let x=0x811c9dc5; for (let i=0;i<u.length;i++){ x^=u[i]; x=Math.imul(x,0x01000193); } hh=(x>>>0).toString(16); }
  return 'pieces ' + fnv(laid) + ' heights ' + hh + ' seed ' + m.P.brickSettings.seed + ' terrain ' + m.P.seed; })()`;
async function runProfile(pr, Z) {
  await setValue(GROUT_JOINTS.control, pr.depth, 'change'); await new Promise((r) => setTimeout(r, 1200)); await apply(); Z = await heightsSettled(Z);
  if (process.env.GROUT_BOARD_HASH) console.log(`GROUT_BOARD ${pr.name}: ${await js(BOARD_PRINT)}`);
  const m = await jsJSON(jointProbe());
  let ok, why = '';
  if (pr.topMinusJoint) {
    // the brick TOPS on a stand board = where the bricks stand, read at their RIMS (within 0.03 in of their edge): a set's own
    // crown / lean rises over the middle (library.js SET_SHAPES 2: a White rock's dome 0.044 in), so the bricks' median is
    // not their top; and the Height over the raw terrain is not either (Wall sits Smooth: the surface under them moves by
    // +/-0.02 in with the board's random terrain) -- 2026-12-28, measured
    const want = pr.topMinusJoint.near === 'groutDepth' ? m.groutDepth : 0;
    const got = m.rim - m.joint;
    ok = m.joints > 0 && m.model === pr.model && Math.abs(got - want) <= pr.topMinusJoint.tolIn && m.brick >= m.joint;
    why = `; rim - joint ${got?.toFixed(4)} vs ${want?.toFixed(4)} +/- ${pr.topMinusJoint.tolIn} (rim median ${m.rim?.toFixed(4)}, Height ${m.height?.toFixed(4)})`;
  } else {
    ok = m.joints > 0 && (pr.model !== 'legacy' || m.model !== 'stand') && ('jointOverBrickAtLeast' in pr ? m.joint >= pr.jointOverBrickAtLeast * m.brick : m.joint < pr.jointBelow);
  }
  checkRow('grout', `Grout: ${pr.name}`, ok, `${m.model || 'legacy (no key)'} board: joint median ${m.joint?.toFixed(4)} in vs brick median ${m.brick?.toFixed(4)} in over ${m.joints} joint cells${why}`);
  return Z;
}
