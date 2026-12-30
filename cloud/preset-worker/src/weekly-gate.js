// Weekly boards (Fred 2026-12-29): the scheduled "Atelier Bspline du mercredi" task saves its boards with its OWN key, never
// the edit password. A request carrying the X-Weekly-Key header is judged HERE and only here:
//   - reads stay open (the header changes nothing for GET / HEAD);
//   - the one write it may make: PUT /projects/<name> where <name> starts with "weekly ", the body a project JSON (an object
//     with a P object -- what the app's Save writes) under MAX_BODY_BYTES. It may overwrite an existing "weekly ..." project
//     (Fred: a later rework replaces the board in place, same name); it can never write any other name, any other route,
//     nor DELETE anything;
//   - the key is checked against the worker secret WEEKLY_KEY (set by Fred: `npx wrangler secret put WEEKLY_KEY`); unset ->
//     503, writes with the header stay closed.
// A request without the header never comes here: the edit gate (edit-gate.js) and every other route keep their own rules.

import { MAX_BODY_BYTES } from './body.js';

export const WEEKLY_GATE = Object.freeze({
  secret: 'WEEKLY_KEY',
  header: 'X-Weekly-Key',
  namePrefix: 'weekly ',
  path: /^\/projects\/([^/]+)$/,
  readMethods: Object.freeze(['GET', 'HEAD']),
});

async function sameSecret(a, b) {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const x = new Uint8Array(da), y = new Uint8Array(db);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

/** Is `body` (text) a project JSON as the app saves it? */
export function isProjectJson(body) {
  let o;
  try { o = JSON.parse(body); } catch { return false; }
  return !!o && typeof o === 'object' && !Array.isArray(o) && !!o.P && typeof o.P === 'object' && !Array.isArray(o.P);
}

/**
 * { pass: true } = no weekly key on this request, every other rule applies as before;
 * { allowed: true } = the weekly write is allowed (the edit gate is skipped; the project route then stores it);
 * { response } = the answer to send back (401 / 403 / 400 / 413 / 503).
 */
export async function checkWeeklyGate(request, env, method, path, json) {
  const given = request.headers.get(WEEKLY_GATE.header);
  if (given === null) return { pass: true };
  if (WEEKLY_GATE.readMethods.includes(method)) return { pass: true };
  const secret = env[WEEKLY_GATE.secret];
  if (!secret) return { response: json({ error: 'weekly key not configured' }, 503) };
  if (!given || !(await sameSecret(given, secret))) return { response: json({ error: 'wrong weekly key' }, 401) };
  const m = path.match(WEEKLY_GATE.path);
  let name = null;
  if (m) { try { name = decodeURIComponent(m[1]); } catch { name = m[1]; } }
  if (method !== 'PUT' || !name || !name.startsWith(WEEKLY_GATE.namePrefix)) {
    return { response: json({ error: `the weekly key may only PUT /projects/<"${WEEKLY_GATE.namePrefix}..." name>` }, 403) };
  }
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) return { response: json({ error: 'body too large', maxBytes: MAX_BODY_BYTES }, 413) };
  const body = await request.clone().text();
  if (body.length > MAX_BODY_BYTES) return { response: json({ error: 'body too large', maxBytes: MAX_BODY_BYTES }, 413) };
  if (!isProjectJson(body)) return { response: json({ error: 'expected a project JSON ({ P: {...} })' }, 400) };
  return { allowed: true };
}
