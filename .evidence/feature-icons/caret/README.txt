Row chevron (owner 2026-12-24 "left but big", "compact but big") -- measured with tools/repro/editor_tree_probe.mjs row-caret
(real layout, headless Chrome; phone = 390x844 coarse/touch, desktop = 1280x800 mouse). Board: fixtures/full.json; editor list
with Vector OPEN (its 2 layer rows shown) and Lattice / Bricks / Pixel FOLDED. Shots: before/ and after/ <size>/caret-editor.png,
caret-sidebar.png. Numbers: row-caret-before.json / row-caret-after.json. x positions in CSS px.

                        glyph                      column  tap box (w x h)   chip x       name x       eye x   layer-row name x
editor  phone   before  text ▸/▾ 13 px wide, #666  28      28 x 32           45           83           303     93
                after   Lucide 22 px, stroke 2.75, 20      28 x 35 (row 36)  37 (-8)      75 (-8)      303     85 (-8)
                        #555 (the eye's)
editor  desktop before  text ▸/▾ 13 px, #666       13      13 x 28           1039         1067         1204    1078
                after   Lucide 18 px, stroke 2.75  14      16 x 28           1040 (+1)    1068 (+1)    1204    1080 (+2)
sidebar phone   before  text ▸ (24 px font) 20 px  28      28.5 x 32.5       62           116 (84*)    338     -
                after   Lucide 22 px, stroke 2.75  16      28.5 x 36.5       50 (-12)     104 (72*)    338     -
                        section colour (inherit, as its eye)
sidebar desktop before  text ▸ 20 px               26      26.5 x 32.5       60           106 (82*)    198     -
                after   Lucide 18 px, stroke 2.75  14      18.5 x 32.5       48 (-12)     94 (70*)     198     -
(* Bricks: no enable box.)

Every shift equals the column's change (editor phone 28 -> 20 = -8; desktop 13 -> 14 = +1, its layer rows +2 because their
indent used --ls-caret 12, now the column 14; sidebar 26/28 -> 14/16 = -12). The eyes do not move.
Tap box on a finger >= 28 px wide: the sidebar spills 6 px each side of its 16 px column (::after); the editor list's frame clips
anything left of the row, so there the box spills 8 px right over the gap up to the chip (20 + 8 = 28). Its height is the row's.

Tests: tests/feature-stack.test.js "the chevron, in both stacks" fails on the base ("bricks: expected null to be 'lucide
lucide-chevron-right'"), passes after; the ▸/▾ text checks in feature-stack / editor-layer-props now read the chevron's
direction. Full vitest: 9054 / 9055 -- the one failure is esp-panel-content.test.js:706 (menu tap Lock/Stamp/Rename), the known
load flake (same line in the gate's vitest-20261223-230002 log); the file alone passes 39/39 twice.
