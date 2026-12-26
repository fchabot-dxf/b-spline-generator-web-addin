/**
 * A structural check of a STEP file's B-rep, written independently of core/stepWriter.js (it reads the TEXT back): the
 * nearest we get to "does it import as one closed solid" without Fusion. Per body:
 *   - closed: every EDGE_CURVE of a CLOSED_SHELL is used by exactly two faces, once in each sense (bound sense included);
 *   - every EDGE_LOOP is connected (each oriented edge ends where the next starts) and every edge's curve starts / ends on
 *     its vertices;
 *   - every face's outer loop turns counter-clockwise about the face's own normal (surface normal x same_sense): faces
 *     facing out once the top face does;
 *   - the Euler-Poincare count gives the genus (0 = a plain slab, 1 = a slab with a window through it);
 *   - every edge lies on the surface of each face that uses it (the largest distance, by projection onto the surface).
 * Reads only what the writer emits (B_SPLINE_* geometry, the AP214 topology entities).
 */

/** The DATA section: Map id -> { type, args } (complex instances '(A() B())' are kept as { type: null }). */
export function parseStep(text) {
  const E = new Map();
  const data = text.slice(text.indexOf('DATA;') + 5, text.lastIndexOf('ENDSEC;'));
  for (const raw of data.split('\n')) {
    const line = raw.trim().replace(/;$/, '');
    const m = /^#(\d+)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const body = m[2];
    if (body.startsWith('(')) { E.set(+m[1], { type: null, args: [] }); continue; }
    const t = /^([A-Z0-9_]+)\s*\(/.exec(body);
    const { value } = parseList(body, t[1].length);
    E.set(+m[1], { type: t[1], args: value });
  }
  return E;
}

/** Parse the parenthesised list starting at s[i] === '('. */
function parseList(s, i) {
  const out = [];
  i++; // (
  for (;;) {
    while (s[i] === ' ' || s[i] === ',') i++;
    if (s[i] === ')') return { value: out, end: i + 1 };
    const r = parseValue(s, i);
    out.push(r.value);
    i = r.end;
  }
}
function parseValue(s, i) {
  const c = s[i];
  if (c === '(') return parseList(s, i);
  if (c === "'") { let j = i + 1, str = ''; for (;;) { if (s[j] === "'" && s[j + 1] === "'") { str += "'"; j += 2; continue; } if (s[j] === "'") break; str += s[j++]; } return { value: { str }, end: j + 1 }; }
  if (c === '#') { const m = /^#(\d+)/.exec(s.slice(i)); return { value: { ref: +m[1] }, end: i + m[0].length }; }
  if (c === '.') { const m = /^\.([A-Z_]+)\./.exec(s.slice(i)); return { value: { enum: m[1] }, end: i + m[0].length }; }
  if (c === '$' || c === '*') return { value: null, end: i + 1 };
  const num = /^[-+]?\d+\.?\d*(E[-+]?\d+)?/i.exec(s.slice(i));
  if (num) return { value: Number(num[0].replace(/\.$/, '.0').replace(/\.E/i, '.0E')), end: i + num[0].length };
  const typed = /^([A-Z0-9_]+)\(/.exec(s.slice(i));
  if (typed) { const r = parseList(s, i + typed[1].length); return { value: { typed: typed[1], args: r.value }, end: r.end }; }
  throw new Error(`step parse: unexpected '${s.slice(i, i + 20)}'`);
}

const ref = (v) => v.ref;
const bool = (v) => v.enum === 'T';
const expand = (mults, knots) => mults.flatMap((m, k) => Array(m).fill(knots[k]));

/** A point / curve / surface entity as numbers. */
export function point(E, id) { return E.get(id).args[1]; }
export function curveOf(E, id) {
  const e = E.get(id);
  if (e.type !== 'B_SPLINE_CURVE_WITH_KNOTS') throw new Error(`curve type ${e.type}`);
  const [, deg, cps, , , , mults, knots] = e.args;
  return { deg, P: cps.map((r) => point(E, ref(r))), U: expand(mults, knots) };
}
export function surfaceOf(E, id) {
  const e = E.get(id);
  if (e.type !== 'B_SPLINE_SURFACE_WITH_KNOTS') throw new Error(`surface type ${e.type}`);
  const [name, du, dv, rows, , , , , mu, mv, ku, kv] = e.args;
  return { name: name.str, du, dv, P: rows.map((row) => row.map((r) => point(E, ref(r)))), U: expand(mu, ku), V: expand(mv, kv) };
}

function deBoor(deg, U, P, t) {
  const n = P.length - 1;
  let s = deg;
  if (t >= U[n + 1]) s = n; else while (s < n && U[s + 1] <= t) s++;
  const d = [];
  for (let k = 0; k <= deg; k++) d.push(P[s - deg + k].slice());
  for (let r = 1; r <= deg; r++) for (let k = deg; k >= r; k--) {
    const i = s - deg + k, den = U[i + deg - r + 1] - U[i], a = den === 0 ? 0 : (t - U[i]) / den;
    for (let c = 0; c < 3; c++) d[k][c] = (1 - a) * d[k - 1][c] + a * d[k][c];
  }
  return d[deg];
}
export const evalCurve = (c, t) => deBoor(c.deg, c.U, c.P, t);
export function evalSurf(S, u, v) {
  const cols = S.P.map((row) => deBoor(S.dv, S.V, row, v));
  return deBoor(S.du, S.U, cols, u);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function surfNormal(S, u, v) {
  const h = 1e-6, a = Math.max(0, u - h), b = Math.min(1, u + h), c = Math.max(0, v - h), d = Math.min(1, v + h);
  const su = sub(evalSurf(S, b, v), evalSurf(S, a, v)), sv = sub(evalSurf(S, u, d), evalSurf(S, u, c));
  return cross(su, sv);
}

/** A projector onto surface S: a coarse sample grid (hashed) for the start, then Gauss-Newton. Returns the distance. */
function projector(S) {
  const nu = Math.min(600, Math.max(8, S.P.length * 2)), nv = Math.min(600, Math.max(4, S.P[0].length * 2));
  const samples = [];
  let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
    const u = a / nu, v = b / nv, p = evalSurf(S, u, v);
    samples.push({ u, v, p });
    lo = lo.map((x, k) => Math.min(x, p[k])); hi = hi.map((x, k) => Math.max(x, p[k]));
  }
  const cell = Math.max(1e-3, Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / Math.max(nu, nv) * 2);
  const key = (p) => p.map((x) => Math.floor(x / cell)).join(',');
  const grid = new Map();
  for (const s of samples) { const k = key(s.p); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(s); }
  return (q) => {
    let best = null, bd = Infinity;
    for (let r = 1; !best || r <= 2; r++) {
      const c = q.map((x) => Math.floor(x / cell));
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        for (const s of grid.get(`${c[0] + i},${c[1] + j},${c[2] + k}`) || []) { const d = dist(s.p, q); if (d < bd) { bd = d; best = s; } }
      }
      if (r > 50) break;
    }
    if (!best) best = samples.reduce((m, s) => (dist(s.p, q) < dist(m.p, q) ? s : m));
    let u = best.u, v = best.v, d = dist(evalSurf(S, u, v), q);
    for (let it = 0; it < 40; it++) {
      const p = evalSurf(S, u, v), h = 1e-7;
      const pu = sub(evalSurf(S, clamp01(u + h), v), evalSurf(S, clamp01(u - h), v)).map((x) => x / (clamp01(u + h) - clamp01(u - h)));
      const pv = sub(evalSurf(S, u, clamp01(v + h)), evalSurf(S, u, clamp01(v - h))).map((x) => x / (clamp01(v + h) - clamp01(v - h)));
      const r = sub(p, q), a11 = dot(pu, pu), a12 = dot(pu, pv), a22 = dot(pv, pv), b1 = -dot(pu, r), b2 = -dot(pv, r);
      const det = a11 * a22 - a12 * a12;
      if (!(Math.abs(det) > 1e-30)) break;
      const nu2 = clamp01(u + (b1 * a22 - b2 * a12) / det), nv2 = clamp01(v + (a11 * b2 - a12 * b1) / det);
      const nd = dist(evalSurf(S, nu2, nv2), q);
      if (nd > d - 1e-15) { if (nd < d) { u = nu2; v = nv2; d = nd; } break; }
      u = nu2; v = nv2; d = nd;
    }
    return { d, u, v };
  };
}

/** Sample points along an edge's curve (from its start vertex to its end), `per` per knot span. */
function edgeSamples(c, per = 6) {
  const ks = [...new Set(c.U)].sort((a, b) => a - b), out = [];
  for (let k = 0; k < ks.length - 1; k++) for (let s = 0; s < per; s++) out.push(evalCurve(c, ks[k] + (ks[k + 1] - ks[k]) * (s / per)));
  out.push(evalCurve(c, ks[ks.length - 1]));
  return out;
}

/** The topology of a face: { surf, sense, bounds: [{ outer, sense, oes: [{ edge, sense }] }] }. */
function faceOf(E, fid) {
  const f = E.get(fid);
  if (f.type !== 'ADVANCED_FACE') throw new Error(`face type ${f.type}`);
  const [, boundRefs, surfRef, same] = f.args;
  return {
    id: fid, surfId: ref(surfRef), sense: bool(same),
    bounds: boundRefs.map((br) => {
      const b = E.get(ref(br));
      const loop = E.get(ref(b.args[1]));
      if (loop.type !== 'EDGE_LOOP') throw new Error(`loop type ${loop.type}`);
      return {
        outer: b.type === 'FACE_OUTER_BOUND', sense: bool(b.args[2]),
        oes: loop.args[1].map((r) => { const o = E.get(ref(r)); return { edge: ref(o.args[3]), sense: bool(o.args[4]) }; }),
      };
    }),
  };
}

/**
 * Check every body of a STEP text. Returns { solids: [report], surfaces: [report] }, each report:
 *   { name, faces, edges, vertices, loops, genus, closed, unpaired, overused, loopBreaks, vertexOff, inwardFaces,
 *     maxEdgeDev (inches: the largest edge-to-face distance), maxEdgeDevOn (which face kind) }
 * `opts.devSamples` = curve samples per knot span (default 3).
 */
export function checkStep(text, opts = {}) {
  const E = parseStep(text);
  const per = opts.devSamples || 3;
  const surfCache = new Map(), projCache = new Map(), curveCache = new Map();
  const S = (id) => { if (!surfCache.has(id)) surfCache.set(id, surfaceOf(E, id)); return surfCache.get(id); };
  const proj = (id) => { if (!projCache.has(id)) projCache.set(id, projector(S(id))); return projCache.get(id); };
  const edgeInfo = (id) => {
    if (curveCache.has(id)) return curveCache.get(id);
    const e = E.get(id);
    const [, v1, v2, cr, same] = e.args;
    const c = curveOf(E, ref(cr));
    const p1 = point(E, ref(E.get(ref(v1)).args[1])), p2 = point(E, ref(E.get(ref(v2)).args[1]));
    const t0 = c.U[0], t1 = c.U[c.U.length - 1];
    const a = evalCurve(c, bool(same) ? t0 : t1), b = evalCurve(c, bool(same) ? t1 : t0);
    const info = { v1: ref(v1), v2: ref(v2), c, same: bool(same), off: Math.max(dist(a, p1), dist(b, p2)), samples: null };
    curveCache.set(id, info);
    return info;
  };
  const report = (name, faceIds, closedShell) => {
    const faces = faceIds.map((f) => faceOf(E, f));
    const uses = new Map(), verts = new Set();
    let loops = 0, loopBreaks = 0, vertexOff = 0, inwardFaces = 0, maxEdgeDev = 0, maxEdgeDevOn = '';
    for (const f of faces) {
      for (const b of f.bounds) {
        loops++;
        const ends = b.oes.map((o) => { const e = edgeInfo(o.edge); verts.add(e.v1); verts.add(e.v2); return o.sense ? [e.v1, e.v2] : [e.v2, e.v1]; });
        for (let k = 0; k < ends.length; k++) if (ends[k][1] !== ends[(k + 1) % ends.length][0]) loopBreaks++;
        for (const o of b.oes) {
          const e = edgeInfo(o.edge);
          vertexOff = Math.max(vertexOff, e.off);
          const s = (o.sense === b.sense) ? 1 : -1;
          if (!uses.has(o.edge)) uses.set(o.edge, []);
          uses.get(o.edge).push(s);
        }
      }
      // orientation: the outer loop's vector area along the face's own normal (at the loop centroid's projection)
      const outer = f.bounds.find((b) => b.outer) || f.bounds[0];
      const pts = [];
      const oes = outer.sense ? outer.oes : outer.oes.slice().reverse().map((o) => ({ ...o, sense: !o.sense }));
      for (const o of oes) {
        const e = edgeInfo(o.edge);
        if (!e.samples) e.samples = edgeSamples(e.c, 4);
        const sm = (o.sense === e.same) ? e.samples : e.samples.slice().reverse();
        pts.push(...sm.slice(0, -1));
      }
      let va = [0, 0, 0];
      for (let k = 0; k < pts.length; k++) va = va.map((x, i) => x + cross(pts[k], pts[(k + 1) % pts.length])[i] / 2);
      const cen = pts.reduce((a, p) => a.map((x, i) => x + p[i] / pts.length), [0, 0, 0]);
      const pr = proj(f.surfId)(cen);
      const n = surfNormal(S(f.surfId), pr.u, pr.v).map((x) => (f.sense ? x : -x));
      if (!(dot(va, n) > 0)) inwardFaces++;
      // every edge on this face's surface
      if (opts.deviation !== false) {
        for (const b of f.bounds) for (const o of b.oes) {
          const e = edgeInfo(o.edge);
          const smp = edgeSamples(e.c, per);
          for (const q of smp) {
            const d = proj(f.surfId)(q).d;
            if (d > maxEdgeDev) { maxEdgeDev = d; maxEdgeDevOn = S(f.surfId).name; }
          }
        }
      }
    }
    let unpaired = 0, overused = 0;
    for (const [, s] of uses) {
      if (s.length > 2) overused++;
      if (closedShell ? !(s.length === 2 && s[0] + s[1] === 0) : s.length > 2 || (s.length === 2 && s[0] + s[1] !== 0)) unpaired++;
    }
    const V = verts.size, Ed = uses.size, F = faces.length;
    // Euler-Poincare: V - E + F - (L - F) = 2 (shells - genus), one shell
    const genus = closedShell ? (2 - (V - Ed + F - (loops - F))) / 2 : null;
    return { name, faces: F, edges: Ed, vertices: V, loops, genus, closed: closedShell && unpaired === 0 && overused === 0, unpaired, overused, loopBreaks, vertexOff, inwardFaces, maxEdgeDev, maxEdgeDevOn };
  };
  const solids = [], surfaces = [];
  for (const [, e] of E) {
    if (e.type === 'MANIFOLD_SOLID_BREP') {
      const sh = E.get(ref(e.args[1]));
      solids.push(report(e.args[0].str, sh.args[1].map(ref), sh.type === 'CLOSED_SHELL'));
    } else if (e.type === 'SHELL_BASED_SURFACE_MODEL') {
      for (const r of e.args[1]) { const sh = E.get(ref(r)); surfaces.push(report(e.args[0].str, sh.args[1].map(ref), false)); }
    }
  }
  return { solids, surfaces, entities: E };
}

/** The xy loops of a body's top face (the face on a surface named '<label> Top', or a surface body's only face): each
 *  bound sampled along its edges in loop order -> [{ outer, pts: [[x, y, z]...] }]. */
export function topFaceLoops(E, bodyIndex = 0, kind = 'solid') {
  const bodies = [...E.values()].filter((e) => e.type === (kind === 'solid' ? 'MANIFOLD_SOLID_BREP' : 'SHELL_BASED_SURFACE_MODEL'));
  const body = bodies[bodyIndex];
  const shell = E.get(kind === 'solid' ? ref(body.args[1]) : ref(body.args[1][0]));
  const faces = shell.args[1].map((r) => faceOf(E, ref(r)));
  const topFace = kind === 'solid' ? faces.find((f) => / Top$/.test(E.get(f.surfId).args[0].str)) : faces[0];
  return topFace.bounds.map((b) => {
    const pts = [];
    for (const o of b.oes) {
      const e = E.get(o.edge), c = curveOf(E, ref(e.args[3])), s = edgeSamples(c, 8);
      const fwd = o.sense === bool(e.args[4]);
      pts.push(...(fwd ? s : s.reverse()).slice(0, -1));
    }
    return { outer: b.outer, pts };
  });
}
