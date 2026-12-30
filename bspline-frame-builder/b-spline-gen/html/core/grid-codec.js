/**
 * grid-codec.js -- THE codec for a project's big Float32 grids (the Sculpt deltas preDelta / postDelta, the Thicken/Thin mask
 * extraThickenThinMask): one stored form, read and written here by every save and load path (core/state.js session copy,
 * main/cloud-project-manager.js project save, main/snapshot-manager.js applySnapshot, core/state.js loadLastSession).
 *
 * Stored form (version-tagged):   { enc: 'f32-subshuffle-deflate-b64', n: <float count>, data: '<base64>' }
 *   floats' IEEE bits -> each minus its predecessor (mod 2^32) -> the 4 byte planes side by side -> deflate-raw -> base64.
 * LOSSLESS: the round trip is bit-identical (NaN payloads and -0 included). Smooth sculpt strokes make neighbouring bit
 * patterns close, so the subtraction + byte planes leave deflate far more to find than the floats' decimal JSON text (which
 * is ~18 characters a value); an all-zero grid is a few dozen bytes.
 * The deflate is written and read in PURE JS (synchronous, no dependency): the session copy is saved synchronously (pagehide),
 * which the platform's async CompressionStream cannot serve, and one code path works the same in every browser and in
 * Fusion's embedded Chromium. The bytes are plain RFC 1951 deflate-raw, so any inflater (DecompressionStream included) reads them.
 *
 * A LEGACY grid (a plain number array, or a typed array: older saves, the undo history's in-memory copies) still loads
 * exactly as before: decodeGrid is the one reader of both.
 */

export const GRID_ENC = 'f32-subshuffle-deflate-b64';

// ── deflate tables ─────────────────────────────────────────────────────────────────────────────────────────────────
const LEN_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CL_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
/** length 3..258 -> its length code index 0..28 */
const LEN_CODE = (() => { const t = new Uint8Array(259); for (let c = 0; c < 29; c++) { const hi = c === 28 ? 258 : LEN_BASE[c] + (1 << LEN_EXTRA[c]) - 1; for (let l = LEN_BASE[c]; l <= hi; l++) t[l] = c; } t[258] = 28; return t; })();
const distCode = (d) => { if (d <= 4) return d - 1; const d1 = d - 1, nb = 31 - Math.clz32(d1); return nb * 2 + ((d1 >> (nb - 1)) & 1); };

// ── inflate (RFC 1951, stored / fixed / dynamic) ────────────────────────────────────────────────────────────────────
function makeHuff(lengths, n) {
  const count = new Uint16Array(16), symbol = new Uint16Array(n);
  for (let i = 0; i < n; i++) count[lengths[i]]++;
  const offs = new Uint16Array(16);
  for (let l = 1; l < 15; l++) offs[l + 1] = offs[l] + count[l];
  for (let i = 0; i < n; i++) if (lengths[i]) symbol[offs[lengths[i]]++] = i;
  return { count, symbol };
}
let _fixed = null;
function fixedTables() {
  if (_fixed) return _fixed;
  const l = new Uint8Array(288);
  for (let i = 0; i < 144; i++) l[i] = 8; for (let i = 144; i < 256; i++) l[i] = 9; for (let i = 256; i < 280; i++) l[i] = 7; for (let i = 280; i < 288; i++) l[i] = 8;
  const d = new Uint8Array(30).fill(5);
  return (_fixed = { lit: makeHuff(l, 288), dist: makeHuff(d, 30) });
}

/** Inflate raw deflate bytes `src` to a Uint8Array of exactly `outLen` bytes (the stored count; a mismatch throws). */
export function inflateRaw(src, outLen) {
  const out = new Uint8Array(outLen);
  let o = 0, pos = 0, bitBuf = 0, bitCnt = 0;
  const bits = (need) => {
    while (bitCnt < need) { if (pos >= src.length) throw new Error('grid-codec: truncated data'); bitBuf |= src[pos++] << bitCnt; bitCnt += 8; }
    const v = bitBuf & ((1 << need) - 1);
    bitBuf >>>= need; bitCnt -= need;
    return v;
  };
  const decode = (h) => {
    let code = 0, first = 0, index = 0;
    for (let len = 1; len <= 15; len++) {
      code |= bits(1);
      const c = h.count[len];
      if (code - c < first) return h.symbol[index + (code - first)];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('grid-codec: bad code');
  };
  const codes = (lit, dist) => {
    for (;;) {
      const s = decode(lit);
      if (s < 256) { if (o >= outLen) throw new Error('grid-codec: output overrun'); out[o++] = s; continue; }
      if (s === 256) return;
      const li = s - 257;
      if (li >= 29) throw new Error('grid-codec: bad length');
      const len = LEN_BASE[li] + bits(LEN_EXTRA[li]);
      const di = decode(dist);
      if (di >= 30) throw new Error('grid-codec: bad distance');
      const d = DIST_BASE[di] + bits(DIST_EXTRA[di]);
      if (d > o || o + len > outLen) throw new Error('grid-codec: bad match');
      for (let k = 0; k < len; k++, o++) out[o] = out[o - d];
    }
  };
  let last;
  do {
    last = bits(1);
    const type = bits(2);
    if (type === 0) {
      bitBuf = 0; bitCnt = 0;
      if (pos + 4 > src.length) throw new Error('grid-codec: truncated data');
      const len = src[pos] | (src[pos + 1] << 8); pos += 4;
      if (pos + len > src.length || o + len > outLen) throw new Error('grid-codec: bad stored block');
      out.set(src.subarray(pos, pos + len), o); o += len; pos += len;
    } else if (type === 1) {
      const t = fixedTables(); codes(t.lit, t.dist);
    } else if (type === 2) {
      const nlen = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
      const cl = new Uint8Array(19);
      for (let i = 0; i < ncode; i++) cl[CL_ORDER[i]] = bits(3);
      const clh = makeHuff(cl, 19);
      const lens = new Uint8Array(nlen + ndist);
      let i = 0;
      while (i < nlen + ndist) {
        const s = decode(clh);
        if (s < 16) { lens[i++] = s; continue; }
        let prev = 0, rep;
        if (s === 16) { if (i === 0) throw new Error('grid-codec: bad lengths'); prev = lens[i - 1]; rep = 3 + bits(2); }
        else if (s === 17) rep = 3 + bits(3);
        else rep = 11 + bits(7);
        if (i + rep > nlen + ndist) throw new Error('grid-codec: bad lengths');
        while (rep--) lens[i++] = prev;
      }
      codes(makeHuff(lens.subarray(0, nlen), nlen), makeHuff(lens.subarray(nlen), ndist));
    } else throw new Error('grid-codec: bad block type');
  } while (!last);
  if (o !== outLen) throw new Error('grid-codec: length mismatch');
  return out;
}

// ── deflate (LZ77 hash chains + dynamic Huffman blocks) ────────────────────────────────────────────────────────────
/** Code lengths (<= maxBits) for `freq`; at least two symbols always get a code (an incomplete tree is never written). */
function buildLengths(freq, maxBits) {
  const n = freq.length;
  const f = Uint32Array.from(freq);
  let used = 0; for (let i = 0; i < n; i++) if (f[i]) used++;
  for (let i = 0; used < 2 && i < n; i++) if (!f[i]) { f[i] = 1; used++; }
  for (;;) {
    const syms = [];
    for (let i = 0; i < n; i++) if (f[i]) syms.push(i);
    syms.sort((a, b) => f[a] - f[b] || a - b);
    const m = syms.length;
    const w = new Float64Array(2 * m), left = new Int32Array(2 * m), right = new Int32Array(2 * m);
    for (let i = 0; i < m; i++) w[i] = f[syms[i]];
    let a = 0, b = m, next = m; // a: next leaf; b: next internal; next: next internal to create
    const take = () => ((a < m && (b >= next || w[a] <= w[b])) ? a++ : b++);
    while (next < 2 * m - 1) {
      const x = take(), y = take();
      w[next] = w[x] + w[y]; left[next] = x; right[next] = y; next++;
    }
    const depth = new Uint8Array(2 * m);
    let maxD = 0;
    for (let nd = 2 * m - 2; nd >= m; nd--) {
      const d = depth[nd] + 1;
      depth[left[nd]] = d; depth[right[nd]] = d;
      if (d > maxD) maxD = d;
    }
    if (maxD <= maxBits) {
      const lens = new Uint8Array(n);
      for (let i = 0; i < m; i++) lens[syms[i]] = depth[i];
      return lens;
    }
    for (let i = 0; i < n; i++) if (f[i]) f[i] = (f[i] >>> 1) | 1; // flatten the frequencies, rebuild
  }
}
/** canonical codes, bit-reversed for LSB-first writing */
function canonCodes(lens) {
  const n = lens.length, cnt = new Uint16Array(16), nextCode = new Uint16Array(16), codes = new Uint16Array(n);
  for (let i = 0; i < n; i++) cnt[lens[i]]++;
  cnt[0] = 0;
  for (let l = 1, c = 0; l < 16; l++) { c = (c + cnt[l - 1]) << 1; nextCode[l] = c; }
  for (let i = 0; i < n; i++) {
    const l = lens[i]; if (!l) continue;
    let c = nextCode[l]++, r = 0;
    for (let k = 0; k < l; k++) { r = (r << 1) | (c & 1); c >>>= 1; }
    codes[i] = r;
  }
  return codes;
}

const MAX_CHAIN = 48, NICE_LEN = 128, LAZY_LEN = 32, BLOCK_SYMS = 1 << 15;

/** Deflate-raw (RFC 1951) of `src`. */
export function deflateRaw(src) {
  const n = src.length;
  let out = new Uint8Array(Math.max(64, (n >> 1) + 256)), o = 0, bitBuf = 0, bitCnt = 0;
  const put = (v, nb) => {
    bitBuf |= v << bitCnt; bitCnt += nb;
    while (bitCnt >= 8) {
      if (o >= out.length) { const g = new Uint8Array(out.length * 2); g.set(out); out = g; }
      out[o++] = bitBuf & 255; bitBuf >>>= 8; bitCnt -= 8;
    }
  };
  if (n === 0) { put(1, 1); put(1, 2); put(0, 7); put(0, 0); if (bitCnt) put(0, 8 - bitCnt); return out.slice(0, o); }

  // LZ77 -> symbol arrays: sl = literal byte | match length, sd = 0 | match distance
  const sl = new Uint16Array(n), sd = new Uint16Array(n);
  let ns = 0;
  const WSIZE = 32768, WMASK = WSIZE - 1;
  const head = new Int32Array(1 << 15).fill(-1), prev = new Int32Array(WSIZE);
  let ins = 0, md = 0;
  const hash = (i) => ((src[i] << 10) ^ (src[i + 1] << 5) ^ src[i + 2]) & 0x7fff;
  const catchUp = (to) => { for (; ins < to; ins++) if (ins + 2 < n) { const h = hash(ins); prev[ins & WMASK] = head[h]; head[h] = ins; } };
  const find = (i) => {
    if (i + 2 >= n) return 0;
    let p = head[hash(i)], chain = MAX_CHAIN, bestL = 2, bestD = 0;
    const maxLen = Math.min(258, n - i);
    while (p >= 0 && i - p <= WSIZE && chain-- > 0) {
      if (src[p + bestL] === src[i + bestL]) {
        let l = 0; while (l < maxLen && src[p + l] === src[i + l]) l++;
        if (l > bestL) { bestL = l; bestD = i - p; if (l >= maxLen || l >= NICE_LEN) break; }
      }
      const q = prev[p & WMASK];
      if (q >= p) break;
      p = q;
    }
    md = bestD;
    return bestD ? bestL : 0;
  };
  let i = 0, have = false, cl = 0, cd = 0;
  while (i < n) {
    if (!have) { catchUp(i); cl = find(i); cd = md; }
    have = false;
    if (cl >= 3 && cl < LAZY_LEN && i + 1 < n) {
      catchUp(i + 1);
      const l2 = find(i + 1), d2 = md;
      if (l2 > cl) { sl[ns] = src[i]; sd[ns++] = 0; i++; cl = l2; cd = d2; have = true; continue; }
    }
    if (cl >= 3) { sl[ns] = cl; sd[ns++] = cd; i += cl; } else { sl[ns] = src[i]; sd[ns++] = 0; i++; }
  }

  // blocks of BLOCK_SYMS symbols, each with its own dynamic Huffman trees
  for (let s0 = 0; s0 < ns; s0 += BLOCK_SYMS) {
    const s1 = Math.min(ns, s0 + BLOCK_SYMS), final = s1 === ns ? 1 : 0;
    const lf = new Uint32Array(286), df = new Uint32Array(30);
    for (let k = s0; k < s1; k++) { if (sd[k] === 0) lf[sl[k]]++; else { lf[257 + LEN_CODE[sl[k]]]++; df[distCode(sd[k])]++; } }
    lf[256] = 1;
    const ll = buildLengths(lf, 15), dl = buildLengths(df, 15);
    let hlit = 286; while (hlit > 257 && !ll[hlit - 1]) hlit--;
    let hdist = 30; while (hdist > 1 && !dl[hdist - 1]) hdist--;
    // the code-length sequence, run-length coded (16 repeat previous 3-6, 17 zeros 3-10, 18 zeros 11-138)
    const seq = new Uint8Array(hlit + hdist); seq.set(ll.subarray(0, hlit)); seq.set(dl.subarray(0, hdist), hlit);
    const rl = []; // [symbol, extraValue]
    for (let k = 0; k < seq.length;) {
      const v = seq[k]; let run = 1; while (k + run < seq.length && seq[k + run] === v) run++;
      if (v === 0 && run >= 3) { const r = Math.min(run, 138); rl.push(r >= 11 ? [18, r - 11] : [17, r - 3]); k += r; }
      else if (v !== 0 && run >= 4) { rl.push([v, 0]); let r = Math.min(run - 1, 6); rl.push([16, r - 3]); k += 1 + r; }
      else { rl.push([v, 0]); k++; }
    }
    const cf = new Uint32Array(19); for (const [s] of rl) cf[s]++;
    const cll = buildLengths(cf, 7), clc = canonCodes(cll);
    let hclen = 19; while (hclen > 4 && !cll[CL_ORDER[hclen - 1]]) hclen--;
    put(final, 1); put(2, 2); put(hlit - 257, 5); put(hdist - 1, 5); put(hclen - 4, 4);
    for (let k = 0; k < hclen; k++) put(cll[CL_ORDER[k]], 3);
    for (const [s, ex] of rl) { put(clc[s], cll[s]); if (s === 16) put(ex, 2); else if (s === 17) put(ex, 3); else if (s === 18) put(ex, 7); }
    const lc = canonCodes(ll), dc = canonCodes(dl);
    for (let k = s0; k < s1; k++) {
      const d = sd[k];
      if (d === 0) { put(lc[sl[k]], ll[sl[k]]); continue; }
      const len = sl[k], lcode = LEN_CODE[len], sym = 257 + lcode;
      put(lc[sym], ll[sym]);
      if (LEN_EXTRA[lcode]) put(len - LEN_BASE[lcode], LEN_EXTRA[lcode]);
      const dcode = distCode(d);
      put(dc[dcode], dl[dcode]);
      if (DIST_EXTRA[dcode]) put(d - DIST_BASE[dcode], DIST_EXTRA[dcode]);
    }
    put(lc[256], ll[256]);
  }
  if (bitCnt) put(0, 8 - bitCnt);
  return out.slice(0, o);
}

// ── the grid transform + base64 ─────────────────────────────────────────────────────────────────────────────────────
function toB64(u8) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
function fromB64(b64) {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}
function packBits(f32) {
  const n = f32.length, u = new Uint32Array(f32.buffer, f32.byteOffset, n), out = new Uint8Array(4 * n);
  let p = 0;
  for (let i = 0; i < n; i++) { const v = u[i], d = (v - p) >>> 0; p = v; out[i] = d & 255; out[n + i] = (d >>> 8) & 255; out[2 * n + i] = (d >>> 16) & 255; out[3 * n + i] = d >>> 24; }
  return out;
}
function unpackBits(bytes, n) {
  const f32 = new Float32Array(n), u = new Uint32Array(f32.buffer);
  let p = 0;
  for (let i = 0; i < n; i++) { p = (p + ((bytes[i] | (bytes[n + i] << 8) | (bytes[2 * n + i] << 16) | (bytes[3 * n + i] << 24)) >>> 0)) >>> 0; u[i] = p; }
  return f32;
}

// a save re-encodes the same grid again and again (the session copy saves on every change): a few recent results by content
const _memo = [];
const MEMO_CAP = 4;
function contentKey(f32) {
  const u = new Uint32Array(f32.buffer, f32.byteOffset, f32.length);
  let h = 0x811c9dc5 ^ f32.length;
  for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619);
  return h >>> 0;
}

/** The stored form of a Float32Array (a fresh copy is never needed: the record is plain data). null/undefined -> null. */
export function encodeGrid(f32) {
  if (!f32) return null;
  const arr = f32 instanceof Float32Array ? f32 : Float32Array.from(f32);
  const key = contentKey(arr);
  const hit = _memo.find((m) => m.key === key && m.rec.n === arr.length && m.sample === arr[arr.length >> 1]);
  if (hit) return hit.rec;
  // an untouched grid (all bits zero: the usual postDelta) is stored as no data at all
  const u = new Uint32Array(arr.buffer, arr.byteOffset, arr.length);
  let zero = true; for (let i = 0; i < u.length; i++) if (u[i] !== 0) { zero = false; break; }
  const rec = { enc: GRID_ENC, n: arr.length, data: zero ? '' : toB64(deflateRaw(packBits(arr))) };
  _memo.unshift({ key, sample: arr[arr.length >> 1], rec });
  if (_memo.length > MEMO_CAP) _memo.pop();
  return rec;
}

/** A stored grid record (never a plain array). */
export const isEncodedGrid = (v) => !!(v && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && typeof v.enc === 'string');

/**
 * The Float32Array a stored grid holds: the compact record above, OR a legacy plain array / typed array (exactly the
 * `new Float32Array(x)` the loaders did before). Falsy -> null. An encoding this build does not know throws a clear error.
 */
export function decodeGrid(v) {
  if (!v) return null;
  if (isEncodedGrid(v)) {
    if (v.enc !== GRID_ENC) throw new Error(`This project stores a grid in an encoding this version does not know (${v.enc}). Update the app.`);
    if (!Number.isInteger(v.n) || v.n < 0 || typeof v.data !== 'string') throw new Error('The stored grid is damaged.');
    if (v.data === '') return new Float32Array(v.n); // an all-zero grid
    return unpackBits(inflateRaw(fromB64(v.data), 4 * v.n), v.n);
  }
  return new Float32Array(v);
}
