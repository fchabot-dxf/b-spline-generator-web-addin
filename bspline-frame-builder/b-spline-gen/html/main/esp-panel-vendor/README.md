# Vendored: the ESP Panel JS client

`espPanel.js` and `panelProfile.js` are copied UNCHANGED from the esp32-lab repo
(`D:\APPS\ESP32-S3-Touch-LCD-2.8`), `panel/clients/js/`, at commit **b774d63** (Palette 0.26-0.27: momentary hold, colour swatches, colour thumbnails,
list `indent` + row `toggle`, the `input` widget with askText, `curve`; and `front: { changes }`: a page brought forward
on every change of a value).

| file | sha256 |
|---|---|
| espPanel.js | d30c6d07940c75e302dfddc189416ef14177a8596be40691ed38b3248910f9a1 |
| panelProfile.js | 4562698e2de793a5bb2f3a58ea5f93da31e08316ca95d89184ddb8496dca756e |

Do not edit them here. The API is fixed (esp32-lab `panel/INTEGRATING.md`): if the app needs something the API
cannot express, change it in esp32-lab first (SPEC, firmware, clients, test), then copy the new files here and
update this note. `tests/esp-panel.test.js` checks the hashes above.

The app's own side is `main/esp-panel.js` (profile, adapter, roles), `main/esp-panel-items.js` (the controls -> board
items generator and the user's overrides), `main/esp-panel-editor.js` (the editor's Tools / Tool options / Layers pages), `main/esp-panel-rules.js` (ESP_PANEL_RULES: which page the board brings when) and `main/esp-panel-settings.js` (the Settings UI);
`main/esp-panel-switch.js` + `core/esp-panel-enabled.js` are all that load while the setting is off.
