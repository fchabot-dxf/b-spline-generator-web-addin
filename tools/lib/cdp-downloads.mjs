// Headless test Chromes must never save the app's exports into the user's real Downloads folder (Fred 2027-01-01:
// ~1,800 files / 1.6 GB in ten weeks from matrix + repro runs). Call this right after connecting to a page's DevTools:
//   await redirectDownloads(send, path.join(OUT, 'downloads'));
// `send(method, params)` is the caller's own CDP sender (its reply may be a raw message or a promise of one). The
// behaviour is 'allow' (not 'deny') so a row that checks an export fires still sees it; the files just land here.
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export async function redirectDownloads(send, dir) {
  const downloadPath = path.resolve(dir);
  mkdirSync(downloadPath, { recursive: true });
  // Browser.* first (covers every tab of the context); Page.* as the fallback some Chrome builds want on a page session.
  for (const [method, extra] of [['Browser.setDownloadBehavior', {}], ['Page.setDownloadBehavior', {}]]) {
    try { await send(method, { behavior: 'allow', downloadPath, ...extra }); } catch { /* try the next */ }
  }
  return downloadPath;
}
