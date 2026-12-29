# send-keep-cam: live evidence (2026-12-28, Fusion pid 62460, scratch docs closed by their own handle)

Fred: "If there, yes keep". A replace-Send on a board that already has CAM keeps every setup, MM and op (his own
included) and points them at the new bodies. The toolpaths are left out of date (Fusion's own mark), not regenerated.

## How it was run

The branch's code ran without a deploy. `keepcam_live.py` swaps the worktree's `b-spline-gen.py`, `CAM-builder`,
`fb_engine` and `fb_shared` into `sys.modules` for one `fusion_execute` call and puts the 101 deployed modules back in
`finally`. Each call printed `restored: 101`, and the deployed `cam_engine` was back afterwards. The Sends used the
add-in's real `_handle_generate` on the precut payloads `t5-shell-4x6-small` and `t1-lip-window-4x6`.

Every reading of the MMs is taken **from Manufacture**: `snap` activates `CAMEnvironment` before it reads anything.
Read from Design, the MMs still look old and right, which gave a false pass in step 1. After each keep, a
Design -> Manufacture round trip was read again (`to_design`, then `snap`).

## Run A: legacy root board (t5 -> t1)

1. A Send of t5, a BUILD, then Fred-style own work:
   - an own op in B-spline Top and one in B-spline Back;
   - `claude own setup (MM body)`, bound to the B-spline MM's panel;
   - `claude own setup (design body)`, bound to the design's Stamped panel.
2. Everything generated: every op at state 0. Shot `browser/A1-before-replace-browser.png`.
3. A replace-Send of t1. The log reads: `KEEP: CAM kept and re-pointed at the new board: MMs [bspline_set, frame,
   stock], setups [Stock, B-spline Back, B-spline Top, Frame], own setups {MM body: 1, design body: 1}; 4 operation(s)
   kept, 4 out of date`. That took 8.0 s.
4. Read from Manufacture, and again after the Design round trip:
   - **MM - B-spline set** holds only `Stamped:1 [panel]`.
   - **MM - Frame** holds the 5 new bars, `frame_window_top` included (t1 has a window), laid flat by Move features.
   - **MM - Stock** holds only its placeholder.
   - Every setup has its models again, and both own setups were re-bound at their recorded paths.
   - All 4 ops are at state 1: hasToolpath True, isToolpathValid False.
   - Shot `browser/A2-after-replace-browser.png` shows the orange out-of-date marks.
5. A generate: all 4 ops went back to state 0 and valid on the new board. Shot `browser/A3-after-regenerate-browser.png`.

## Run B: tagged board `claude-keep-kb1` (t1 -> t5)

On a tagged board, BUILD makes no Stock setup (known; this is why the keep works per role). The rest is the same:
- own setups on an MM body and on a design body;
- generated. Shot `browser/B1-before-replace-browser.png`.

After the replace-Send of t5 and the Design -> Manufacture round trip:
- **MM - B-spline set** holds only `claude-keep-kb1 > B-Spline Set > Stamped [panel]`.
- **MM - Frame** holds the 4 t5 bars.
- The board survived: the bug-5 fix is in this branch.
- All 4 ops are kept, all out of date. Shot `browser/B2-after-replace-browser.png`. The keep took 6.3 s.

## Files

- `live_keep.jsonl`: every live phase of runs A and B (setups, models with their paths, op states, and each MM's tree
  and timeline, as read from Manufacture).
- `live_send_log_excerpt.txt`: the Send log's stage, CAM CLEAR and KEEP lines.
- `step1_probe.jsonl`: the step-1 measurements made before the build, on the deployed main code. They show:
  - the empty setup models;
  - the MMs rebuilt whole when Manufacture activates;
  - the bug-5 board deletion.
- Probe tools: `keepcam_probe.py` (phases), `keepcam_exp.py` (experiments), `keepcam_live.py` (the worktree swap),
  `cap.ps1` and `click2.ps1`. The shots capture only Fusion's Browser palette window, with PrintWindow; `click2.ps1`
  expands browser nodes and verifies the window first.

## Seen, not changed

- Each keep adds BaseFeature entries to the MM timelines. The B-spline MM went from Base Feature1-2 to Base
  Feature1-4 after one keep. All are healthy, but they grow with each Send.
- `refilter_in_place` logs `restore activeEditObject failed: 'Component' object has no attribute 'activate'` at DEBUG.
  BUILD's own restore uses the same code.
