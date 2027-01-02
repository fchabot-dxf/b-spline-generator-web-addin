/**
 * main/my-pens.js -- MY PENS: the colours of the pens the user owns (Fred 2027-01-02: "predefine my pen colors and let the trace app
 * use that as best it can"). One list for every project, kept in this browser; a traced Plot also keeps the list it was traced
 * with, so Re-trace works on another device (and an empty list there takes it).
 */
export const MY_PENS_KEY = 'bsplineMyPens';
/** Any value as a list of pen colours: '#rrggbb', lower case, each once. */
export const cleanPens = (v) => [...new Set((Array.isArray(v) ? v : []).filter((h) => /^#[0-9a-f]{6}$/i.test(String(h))).map((h) => String(h).toLowerCase()))];
let _pens = null; // this session's list when storage is blocked
export function myPens() {
  try { const raw = localStorage.getItem(MY_PENS_KEY); if (raw != null) return cleanPens(JSON.parse(raw)); } catch (_) { /* blocked */ }
  return _pens || [];
}
export function setMyPens(pens) {
  _pens = cleanPens(pens);
  try { localStorage.setItem(MY_PENS_KEY, JSON.stringify(_pens)); } catch (_) { /* this session only */ }
  return _pens;
}
