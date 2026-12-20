# Vendored: the ESP Panel JS client

`espPanel.js` and `panelProfile.js` are copied UNCHANGED from the esp32-lab repo
(`D:\APPS\ESP32-S3-Touch-LCD-2.8`), `panel/clients/js/`, at commit **5ce4d7f**
(page `header`, wrapped long labels).

| file | sha256 |
|---|---|
| espPanel.js | 0c4e5683ec0b4e9977b30815e06d891c5c662b22339b1fc410eb1ac33a91d6a4 |
| panelProfile.js | 716bfcdb5cd48c973b7b279575fd55f57a1785f2e5ed9bd0abf156e6521a3247 |

Do not edit them here. The API is fixed (esp32-lab `panel/INTEGRATING.md`): if the app needs something the API
cannot express, change it in esp32-lab first (SPEC, firmware, clients, test), then copy the new files here and
update this note. `tests/esp-panel.test.js` checks the hashes above.

The app's own side is `main/esp-panel.js` (profile, adapter, roles), `main/esp-panel-items.js` (the sidebar
section -> board items generator and the user's overrides) and `main/esp-panel-settings.js` (the Settings UI);
`main/esp-panel-switch.js` + `core/esp-panel-enabled.js` are all that load while the setting is off.
