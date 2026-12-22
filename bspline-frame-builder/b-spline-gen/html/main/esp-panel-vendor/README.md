# Vendored: the ESP Panel JS client

`espPanel.js` and `panelProfile.js` are copied UNCHANGED from the esp32-lab repo
(`D:\APPS\ESP32-S3-Touch-LCD-2.8`), `panel/clients/js/`: `espPanel.js` at commit **76f781d** and `panelProfile.js` at commit **a2f135e** (two shas on purpose: panelProfile.js is unchanged between them). 76f781d: a model level's first part leaves room for its head (the palette `pal` and the `key`, since 0.67) so it stays under the board's 65 536-byte limit over Bluetooth -- before, a coloured piece's first full-level part was 67 086 bytes, the board refused it (too-big) and every later part (bad-mesh), so only the light level showed (Fred 2026-12-21: "the model isn't loading the fine res one anymore"); a too-big answer now ends model() with null like bad-mesh. Before it, 9f38eff: 9f38eff = Palette 0.67: per-face colours (SPEC 4.9: `link.model(id, mesh, {key, colors, faceColor})`, `colors` up to 256 '#rrggbb', `faceColor` one index a triangle of the input mesh; meshLevel carries them through its merging and sorting; the first part of a level carries `pal` (RGB565) and `fc: true`, the colour bytes after the triangles; a board before 0.67 refuses them, bad-mesh, so the app sends them only to fw >= 0.67) and the board's own hold-reset on a model (firmware: a still 0.6 s hold puts the LAYOUT item's yaw / pitch / zoom / x / y back, then sends pose final and a hold event); the client's other changes between 8b7fb6d and 9f38eff are none (SPEC 8.2b, 2007adb: no app turns the board off). Before it, 8b7fb6d = Palette 0.64-0.65: the cloud link (SPEC 8.4: on an https page `connect()` goes through the hub on Fred's worker once the site is paired, or when there is no Bluetooth (the iPad), asking once for the 6-digit code on the board, `askCode` for the app's own dialog; `pairCloud` / `forgetCloud` / `cloudPaired`; transport kind 'cloud') and kept pieces (SPEC 4.9: `link.model(id, mesh, {key})` asks the board first, `{have: true}` = the piece it kept over a reload / an app switch / a dropped link shows at once, nothing sent; `link.kept`); sizes 'xsmall' (28 px touch floor) and 'xxsmall' (24 px) are the firmware's, listed in the hello's `sizes`. Before it, 281b5ce = Palette 0.63: the model widget's `turn` ("steps", the default: the full level always drawn, the piece moves in sharp steps; "smooth": the light level under the finger), and `model()` sends the whole piece on Bluetooth too (light 5k first, then the full piece; `{full: N}` caps it) -- owner 2026-12-21: always full definition, steps OK. Before it, 7fc9361: 7fc9361: Bluetooth packets of mtu - 3 (at most 512) with one write in 8 answered -- a2f135e's all-unanswered writes lost packets on the board (11 KB/s measured vs 3 answered). a2f135e: the profile passes `model` and `set` through: `link.model(id, {positions, indices})` sends a 3D piece the board turns and zooms itself, the `model` widget, Palette 0.59-0.61, 97ecbe4 / 31aafd4, SPEC 4.9 and 5.2; `link.set({id: {yaw, pitch, zoom, x, y}})` moves its view; f76103f = Palette 0.62: Bluetooth writes without an answer, mtu - 3 packets when the hello gives the mtu, back to answered writes after a garbled message; replaced by 7fc9361's paced writes). Before it, 0cef26c (`layoutPicture({ board, site, width })`: a small SVG of a board layout, the board on the left and the app's window on the right, for the ESP settings' mode tiles -- B-spline's own tiles made generic, its glyph ink fixed dark so a selected tile still shows it; and 7dd5762: the Material Symbols font loads from the asset site, an app copies no font file; b61b96b / b1581c3 are firmware only: Palette 0.51 keeps a Bluetooth hello sent before notifications are on, 0.52 smooth switches, skin `switches` round | soft, not given = it follows the app's corners). Before it, d5663a0 (a value from the board is sent back only when the app changes it (rounds, limits), and the client's cache merges a partial set field by field so a select keeps its value: over Bluetooth, late echoes had flipped a dragged slider back to an older value. Before it, 6e07abf = Palette 0.41-0.50 client: drawers, hold menus, widget size, the colour picker; and the Bluetooth fix for Android -- the hello is written before notifications start, since Android runs one Bluetooth operation at a time and refused it, so the board dropped the link: the phone flickered green / yellow and the sidebar with it. Before it, 6ed6400 = Palette 0.37-0.40: text beyond ASCII, select look 'radio', columns, a vertical slider, a compact header
(`headerSize: 'small'`), tilt readings (`motion`); the client: icons by name -- 'ms:<name>' Material Symbols (its font,
material-symbols-outlined.woff2, loads from the asset site since 7dd5762, only when an ms: icon is first used, and we send none),
'lucide:<name>' from Fred's asset site (`assetBase`, default fchabot-assets.pages.dev), and through the profile an icon
NAME with no SVG from adapter.icon now falls back to Lucide; a label that starts with an emoji gets it as its icon (Noto
from the asset site, the device's emoji font offline), other emoji in a label are dropped. We use none of these yet: no
icon names (our icons are SVGs and thumbnails) and no emoji in labels (tests/esp-panel.test.js pins both). Before it,
9bb1add = Palette 0.34 for the firmware; the client: `hideWhenAway` also shows the button while a
retrying ('lost') link hears the board, the check keeps one device object and restarts a listening Chrome dropped, and
`destroy()` stops the listening -- before it, the header button never showed on B-spline's live https site with the board
on. Before it, 09b6265 = Palette 0.33: a page's `back` puts a "‹" in the board's header bar -- in the
profile `back: 'action' | { action, label?, when? }`, its tap sent as `<page id>.back` and run like a button; a layout's
`tabs: false` hides the tab strip. Before it, 7a1ed27: the connect controls and the toast carry no
inline styles: one weightless stylesheet, every rule in `:where()`, so the app's plain CSS on `.esp-connect*` wins without
`!important`; `toast(text, kind)`, kind 'ok' for a connect or a take, 'info' when another app took the board;
`connectButton(el, { iconOnly: true })`, a board icon + the state dot, the word as tooltip and accessible name;
`link.destroy()` also stops the board check. Before it, fd8ccf1 = Palette 0.31-0.32: a user's Connect TAKES the board, with a toast -- "Board connected" / "Took the
board from X"; the app that lost it gets "X took the board", its panels back and its button Connect again; reconnects by
themselves never take; `opts.toast` = the app's own toast; Bluetooth tells apps apart. Before it, the ready-made connect, the same in every app: `link.connectButton(el, { size, look })`, the
compact header button = one button holding the state dot and a word: Connect / Connecting… / Board / Retrying… / Take over, its
full state in the tooltip; `link.connectControl(el, opts)`, the full control for Settings = dot, the state in words and one
button for the state; `link.connect({ via })`, which picks Bluetooth on an https page and Wi-Fi on an http / file page;
`autoConnect` is a no-op while a link is already starting; `hideWhenAway: true` shows a control only while the board is on (a
quick look that never says hello: on an http page a no-cors fetch of the board's /panel; on https a hint from Bluetooth),
and the link's retry cap is 4 s. 5b63502 brought connectControl / connect, 51eb500 connectButton and the sizes / looks,
179b96d hideWhenAway, 76267c2 the 'plain' look. Before them, 1c54ca4 = Palette 0.30: a held momentary button always sends its "up", also when a new layout
arrives mid-hold, and the client takes an "up" from any rev. Before it, 0.28-0.29: one title size for a whole tab strip,
`enabled: false` on options and menu items, a list row's own `menu`, `tickEnabled: false`, `options` as a live prop
(a function or {bind}), `profile.contexts`; and 0.26-0.27: momentary hold, colour swatches and thumbnails, list `indent`
+ row `toggle`, the `input` widget, `curve`, `front: { changes }`).

| file | sha256 |
|---|---|
| espPanel.js | 2401c1be3d886d2ab295c16e7ce03c3671ff367ab35300c0739306fa66493cb4 |
| panelProfile.js | 82e0d3c8fde9b95f3f92c0dbf21063888b115b34e3414e1ceaf73af6033a8e9e |

Do not edit them here. The API is fixed (esp32-lab `panel/INTEGRATING.md`): if the app needs something the API
cannot express, change it in esp32-lab first (SPEC, firmware, clients, test), then copy the new files here and
update this note. `tests/esp-panel.test.js` checks the hashes above.

The app's own side is `main/esp-panel.js` (profile, adapter, roles), `main/esp-panel-items.js` (the controls -> board
items generator and the user's overrides), `main/esp-panel-editor.js` (the editor's Tools / Tool options / Layers pages), `main/esp-panel-rules.js` (ESP_PANEL_RULES: which page the board brings when), `main/esp-panel-menu.js` (the board's menu and Home), `main/esp-panel-pins.js`, `main/esp-panel-hide.js`, `main/esp-panel-canvas.js` and `main/esp-panel-settings.js` (the Settings UI);
`main/esp-panel-switch.js` + `core/esp-panel-enabled.js` are all that load while the setting is off.
