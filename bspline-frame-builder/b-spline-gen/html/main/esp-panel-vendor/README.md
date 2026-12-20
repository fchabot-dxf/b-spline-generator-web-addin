# Vendored: the ESP Panel JS client

`espPanel.js` and `panelProfile.js` are copied UNCHANGED from the esp32-lab repo
(`D:\APPS\ESP32-S3-Touch-LCD-2.8`), `panel/clients/js/`, at commit **76267c2** (the ready-made connect, the same in every app: `link.connectButton(el, { size, look })`, the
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
| espPanel.js | cdc79d0d4344802e9a06f4dde12675fa58e29cb02e0c1a3650c733911f21be25 |
| panelProfile.js | 357f34b8987abcd306e4d3a1eddd5a637c2d5804d64931ae3a848e2f26d7133d |

Do not edit them here. The API is fixed (esp32-lab `panel/INTEGRATING.md`): if the app needs something the API
cannot express, change it in esp32-lab first (SPEC, firmware, clients, test), then copy the new files here and
update this note. `tests/esp-panel.test.js` checks the hashes above.

The app's own side is `main/esp-panel.js` (profile, adapter, roles), `main/esp-panel-items.js` (the controls -> board
items generator and the user's overrides), `main/esp-panel-editor.js` (the editor's Tools / Tool options / Layers pages), `main/esp-panel-rules.js` (ESP_PANEL_RULES: which page the board brings when) and `main/esp-panel-settings.js` (the Settings UI);
`main/esp-panel-switch.js` + `core/esp-panel-enabled.js` are all that load while the setting is off.
