// tap-settle.mjs -- a real tap lands where the page IS, not where a measure said it was a frame ago.
//
// run.mjs realTap scrolled its target into view and measured it in the same page call, then sent the mouse events ~15 ms later.
// On a loaded machine the page's next frame can come a second late (measured, batch-1227f layout group: the first frame after
// the scroll arrived 1.2 s later), and the press landed on whatever the old frame had under that point -- a panel head, the
// settings card: "Toggle clear of the drawer ... Pixel" read HIDDEN in about one load in three, the menu never having opened.
// The measure is now repeated, a rendered frame apart, until two reads agree; only then is the tap sent.
//
// settleTarget(measure, { tries }) -> the settled measure ({ x, y } or { miss }). `measure(first)` is the page call: the
// scroll (first call only), two animation frames, then the rect and the hit test.

const same = (a, b) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;

export async function settleTarget(measure, { tries = 6 } = {}) {
  let prev = await measure(true);
  if (!prev || prev.miss) return prev;
  for (let i = 0; i < tries; i++) {
    const next = await measure(false);
    if (!next || next.miss) return next; // it left, or got covered, while settling: the tap says so
    if (same(prev, next)) return next;
    prev = next;
  }
  return prev;
}
