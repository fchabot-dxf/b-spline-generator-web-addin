# Vendored: the ESP Panel JS client

`espPanel.js` and `panelProfile.js` are copied UNCHANGED from the esp32-lab repo
(`D:\APPS\ESP32-S3-Touch-LCD-2.8`), `panel/clients/js/`, at commit **1c54ca4** (Palette 0.30: a held momentary button always sends its "up", also when a new layout
arrives mid-hold, and the client takes an "up" from any rev. Before it, 0.28-0.29: one title size for a whole tab strip,
`enabled: false` on options and menu items, a list row's own `menu`, `tickEnabled: false`, `options` as a live prop
(a function or {bind}), `profile.contexts`; and 0.26-0.27: momentary hold, colour swatches and thumbnails, list `indent`
+ row `toggle`, the `input` widget, `curve`, `front: { changes }`).

| file | sha256 |
|---|---|
| espPanel.js | d8a0b4d3e92c016db3c99bb277f2744f8af7155081b1a0855d9403d8710fbb87 |
| panelProfile.js | e6fec8df5956d91e2fd7137c9c0e91e224f5a695cea332a04d9ef5b1df493067 |

Do not edit them here. The API is fixed (esp32-lab `panel/INTEGRATING.md`): if the app needs something the API
cannot express, change it in esp32-lab first (SPEC, firmware, clients, test), then copy the new files here and
update this note. `tests/esp-panel.test.js` checks the hashes above.

The app's own side is `main/esp-panel.js` (profile, adapter, roles), `main/esp-panel-items.js` (the controls -> board
items generator and the user's overrides), `main/esp-panel-editor.js` (the editor's Tools / Tool options / Layers pages), `main/esp-panel-rules.js` (ESP_PANEL_RULES: which page the board brings when) and `main/esp-panel-settings.js` (the Settings UI);
`main/esp-panel-switch.js` + `core/esp-panel-enabled.js` are all that load while the setting is off.
