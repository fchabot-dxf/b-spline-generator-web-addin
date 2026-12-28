Live repro, scratch documents, deployed main 541e5614, 2026-12-28 (send-keep-cam helper).
BEFORE (main): newComponent Send board kc3 -> replace Send kc3: the whole board vanished (empty timeline), the Send failed
"An API Object refers to a deleted Object" (also kc2, fix1). Step by step (fix3): after current_import_group.deleteMe(),
both child proxies read isValid True, fullPathName 'claude-keep-fix3:1', component 'claude-keep-fix3' (the BOARD);
deleteMe() on one deleted the board (kc4).
AFTER (this branch's _remove_last_import, swapped into the live module for one call, restored in finally): newComponent
fix4 -> replace fix4 -> replace fix4: the board stays, its B-Spline Set and frame are replaced each time; a legacy root
Send in the same doc left every board alone.
live_repro.jsonl = the probe's own records (tools in send-keep-cam's .evidence/send-keep-cam/keepcam_probe.py).
