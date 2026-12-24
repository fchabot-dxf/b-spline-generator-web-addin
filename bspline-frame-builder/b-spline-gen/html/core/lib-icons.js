/**
 * core/lib-icons.js -- THE app's one connection to Fred's icon library (fred-assets custom-icons, published at
 * fchabot-assets.pages.dev; owner 2026-12-23/24: the feature icons he approved there). Two files, copied in, never edited:
 *   vendor/icon-loader.js   fred-assets icon-loader.js, unchanged (its header says how it works)
 *   vendor/icon-backup.js   the icons this app uses, written by fred-assets tools/icon-backup.mjs; refresh it with
 *                           `node tools/icon-backup.mjs <this app>/html/vendor/icon-backup.js` (run in fred-assets) at each update
 * An icon is drawn AT ONCE from the last library version this device saw, else from the backup (never blank, never waits);
 * the library is read once per page load and an icon Fred edited there is redrawn in place. Offline, or with the library
 * down, the backup stays. No Content-Security-Policy in this app (web or Fusion palette) limits the read; the library's
 * site allows any origin (its _headers: Access-Control-Allow-Origin *), the Fusion palette's file:// page included.
 *
 * ONE instance, made on first use (libIcons()). Tests and screenshot tools call setLibIconsUrl(null) before the first use
 * (tests/setup-lib-icons.js): the backup only, no network.
 */
import { createIcons, LIBRARY_URL } from '../vendor/icon-loader.js';
import { ICON_BACKUP } from '../vendor/icon-backup.js';

let _url = LIBRARY_URL;
let _icons = null;

/** Where the library is read from; null = never (the backup only). Takes effect only before the first libIcons(). */
export function setLibIconsUrl(url) { _url = url; }

/** THE icons instance (icon-loader.js createIcons): svg(name, { size, title, className }), names, has(name), ready. */
export function libIcons() {
  if (!_icons) _icons = createIcons({ backup: ICON_BACKUP, url: _url });
  return _icons;
}

/** The icons this app uses: the backup's names (what tools/icon-backup.mjs refreshes). */
export const LIB_ICON_NAMES = Object.freeze(Object.keys(ICON_BACKUP));
