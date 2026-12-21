# Lucide icons (the app's one UI icon library)

- Source: https://fchabot-assets.pages.dev/lucide/icons/<name>.svg (Fred's asset site), a copy of lucide-static.
- Version: lucide-static 1.94.0 (each file keeps its `<!-- @license lucide-static v1.94.0 - ISC -->` line).
- Licence: ISC, see LICENSE in this folder (https://lucide.dev).

One file per icon the app uses, copied as served, so the app works offline. Which icon a button shows is decided in ONE
place: `core/icons.js` `UI_ICONS` (the app's semantic name -> Lucide file name). To add or change one:

1. copy `<name>.svg` here from the source above;
2. point the `UI_ICONS` entry at it;
3. run `node tools/gen_lucide_icons.mjs` (rewrites `core/lucide-svg.js`, the files' drawings as one module the page imports).

`tests/ui-icons.test.js` checks every name resolves to a file here and that `core/lucide-svg.js` matches the files.

Custom icons (a variant of a Lucide icon is its own file here, never a per-use style hack): `hatch.svg`, `mouse-pointer-2-filled.svg`.
Their first line is `<!-- custom icon: based on lucide <x>, approved by Fred <date>, first used in b-spline -->` instead of the licence line.
