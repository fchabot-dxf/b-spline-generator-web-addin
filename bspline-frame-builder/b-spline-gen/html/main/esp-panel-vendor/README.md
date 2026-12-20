# Vendored: the ESP Panel JS client

`espPanel.js` and `panelProfile.js` are copied UNCHANGED from the esp32-lab repo
(`D:\APPS\ESP32-S3-Touch-LCD-2.8`), `panel/clients/js/`, at commit **6cde7ef**
("Palette 0.18: a control's range changes at runtime (the "learn" knob)").

| file | sha256 |
|---|---|
| espPanel.js | 05bafe62a579854448f3754350866276b86bc67b89798618abe6071d3b8e7e95 |
| panelProfile.js | 8474a5765f4382215ddab7579f61f6e8020130cf7add09aa400f7189bb5aab3d |

Do not edit them here. The API is fixed (esp32-lab `panel/INTEGRATING.md`): if the app needs something the API
cannot express, change it in esp32-lab first (SPEC, firmware, clients, test), then copy the new files here and
update this note. `tests/esp-panel.test.js` checks the hashes above.

The app's own side is `main/esp-panel.js` (profile, adapter, roles), `main/esp-panel-items.js` (the sidebar
section -> board items generator and the user's overrides) and `main/esp-panel-settings.js` (the Settings UI);
`main/esp-panel-switch.js` + `core/esp-panel-enabled.js` are all that load while the setting is off.
