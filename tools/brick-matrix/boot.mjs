// Brick matrix: what one retry of a page that never booted should be.
//
// MEASURED (seat D, 8 parallel strokes runs, r8): "the app never booted (core/state.js failed to load ...; failed
// requests: bspline_gen_palette.html: net::ERR_ABORTED)" -- the palette DOCUMENT itself was cancelled, so the page never
// left about:blank. Reproduced exactly (seat A, Fetch.failRequest 'Aborted' on the palette request): Page.navigate's
// errorText net::ERR_ABORTED, location about:blank, the boot probe 'import-failed'; then Page.reload stays on
// about:blank and never boots, a fresh Page.navigate to the palette boots. So a lost DOCUMENT is re-navigated; a lost
// MODULE (the document committed) is reloaded, as before.

// the transient network errors a page load can lose a module to (measured under the gate's load; serve.py's backlog
// removed the refusals it could, ERR_NO_BUFFER_SPACE is the client's own socket exhaustion)
export const BOOT_RELOAD_ERRORS = ['net::ERR_NO_BUFFER_SPACE', 'net::ERR_CONNECTION_REFUSED', 'net::ERR_CONNECTION_RESET'];
// the palette document cancelled under load (above): a reload would reload about:blank
export const BOOT_RENAVIGATE_ERRORS = ['net::ERR_ABORTED'];
export const PALETTE_PAGE = 'bspline_gen_palette.html';

/** failedRequests: run.mjs's "<path after /html/>: <errorText>" lines. -> 'navigate' | 'reload' | null (no retry).
 *  Only the measured document case changes; every other match keeps the reload it always had. */
export function bootRetry(failedRequests) {
  const lost = (f, errs) => errs.some((e) => f.endsWith(e));
  const doc = (f) => f.startsWith(`${PALETTE_PAGE}:`) || f.startsWith(`${PALETTE_PAGE}?`); // ?realCloud=1
  if (failedRequests.some((f) => doc(f) && lost(f, BOOT_RENAVIGATE_ERRORS))) return 'navigate';
  if (failedRequests.some((f) => lost(f, BOOT_RELOAD_ERRORS))) return 'reload';
  return null;
}

/** THE boot wait + retry, used by the first boot AND by every row that reloads/navigates the page (run.mjs waitApp).
 *  Call it right AFTER issuing the Page.navigate / Page.reload. page = { waitOnce, send, failedRequests, url, log }.
 *  Waits for the app; when it never booted and the failed requests are a measured transient (bootRetry), logs the same
 *  line first boot always did ("the app never booted (...) -- one reload|navigate"), retries once, waits again. When it
 *  still never booted, logs the reason so a report can grep "the app never booted".
 *  -> { booted, why, reloaded } (never throws: each caller decides what a dead page means). */
export async function bootOrReload(page) {
  const { waitOnce, send, failedRequests, url, log = console.log } = page;
  // the first wait ends EARLY (ASUS: a stalled boot cost ~3 min waiting out the full timeout): the moment a retryable boot
  // error lands among the requests that failed SINCE THIS WAIT BEGAN (older entries are not this load's). The retry's own
  // wait is never cut short: a stray failed asset must not fail a boot that would have completed.
  const mark = failedRequests.length;
  const early = () => bootRetry(failedRequests.slice(mark));
  let boot = await waitOnce(() => early() !== null);
  let reloaded = null;
  const retry = boot.booted ? null : bootRetry(failedRequests); // a wait that ran out its time judges every entry, as before
  if (retry) {
    log(`the app never booted (${failedRequests.slice(0, 3).join(', ')}) -- one ${retry}`);
    failedRequests.length = 0;
    await (retry === 'navigate' ? send('Page.navigate', { url }) : send('Page.reload', {}));
    reloaded = retry;
    boot = await waitOnce(() => false);
  }
  if (!boot.booted) log(`the app never booted (${boot.why}; failed requests: ${failedRequests.slice(0, 4).join(', ') || 'none'})${reloaded ? ` after one ${reloaded}` : ''}`);
  return { booted: boot.booted, why: boot.why, reloaded };
}
