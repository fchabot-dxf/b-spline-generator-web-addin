/**
 * The header's Full screen button (Fred 2026-12-20, Android + Windows): toggles the Fullscreen API on the whole page.
 * Its two faces are declared once (FULLSCREEN_FACES: the line icon and the title); `fullscreenchange` picks the face, so
 * Esc / the system back gesture leave full screen and the button follows. The button is kept ONLY where
 * document.fullscreenEnabled is true (not iPhone Safari); the Fusion palette hides it with the .web-only class
 * (styles/layout-app.css, the one Fusion-mode switch).
 */
const svg = (paths) => '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"'
  + ' stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';

export const FULLSCREEN_FACES = Object.freeze({
  enter: Object.freeze({ title: 'Full screen', icon: svg('<path d="M4 9V4h5"/><path d="M20 9V4h-5"/><path d="M4 15v5h5"/><path d="M20 15v5h-5"/>') }),
  exit: Object.freeze({ title: 'Exit full screen', icon: svg('<path d="M9 4v5H4"/><path d="M15 4v5h5"/><path d="M9 20v-5H4"/><path d="M15 20v-5h5"/>') }),
});

/** Wires `btn`; where full screen is not available the button is removed. Returns true when it stays. */
export function bindFullscreenButton(btn, doc = document) {
  if (!btn) return false;
  if (!doc.fullscreenEnabled) { btn.remove(); return false; }
  const icon = btn.querySelector(':scope > span');
  const paint = () => {
    const face = doc.fullscreenElement ? FULLSCREEN_FACES.exit : FULLSCREEN_FACES.enter;
    btn.title = face.title;
    btn.setAttribute('aria-label', face.title);
    if (icon) icon.innerHTML = face.icon;
  };
  btn.addEventListener('click', () => {
    const p = doc.fullscreenElement ? doc.exitFullscreen() : doc.documentElement.requestFullscreen();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  });
  doc.addEventListener('fullscreenchange', paint);
  paint();
  return true;
}
