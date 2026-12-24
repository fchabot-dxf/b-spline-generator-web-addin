| Control | Kind | Pending | Canvas | 3D | Greyed out (requires) | Persists | Layout | Clear | Check |
|---|---|---|---|---|---|---|---|---|---|
| Fresh board: Wall + Frame each on their own kind layer (item 64) | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Move to layer -> New layer: the wall + its record move, the frame stays | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Move to layer: one undo puts the wall back | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| A frame change re-lays the wall on its own layer | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| The wall layer carve off -> 3D changes; on -> 3D identical | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Save + reload: layers per kind, carve, nothing re-laid | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Clear Artwork: a layer holding bricks stays, with its bricks | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Clear Bricks: every brick goes, the art on its layer stays | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| A Brush stroke goes on the Brush kind layer (item 64), spine and bricks | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Move one brush piece to Layer 1: its spine and every piece follow | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Brick tab: the layers show with a tool; a new wall goes on the Wall layer, not the picked row | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Draw layer: a fresh board has none; the only one can be deleted, leaving none | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Bricks row > Delete: every brick + brick layer goes; one undo brings them back | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Feature stack: editor rows keep no fields; the panel's own Relief shows and works | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Feature stack (sidebar): the Wood frame on top; a tap selects (its card under the list, the list unmoved); a chevron folds the layer rows | layers | n/a | n/a | n/a |  |  |  |  | FAIL |
| Vector Properties Stamp toggle (real taps): 3D changes, the toggle says off, row stays selected; again -> 3D back | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Row drag (real mouse, from the name; no ≡): reorders, the release selects nothing, one undo puts it back | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Row drag by touch: a quick swipe never drags; a long-press then a move reorders | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Vector inner layers: + Layer (real tap) adds "Layer 2" above the selected one, selected; a real Pen drag draws into it; the 3D changes | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Vector inner layers: the chevron (real taps) folds / unfolds the Vector's inner rows, in the editor and the sidebar | layers | n/a | n/a | n/a |  |  |  |  | FAIL |
| Pixel card Relief (real taps, 6 paint layers, Strength 23 %): Carved -> 3D changes; Raised -> 3D back | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Editor tree (real taps): a generated Lattice is ONE "Lattice N" row holding Nodes / Ties / Rails; two levels, an eye on each row, no ⋯ / toggles on rows | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Editor tree Properties (real taps): a Vector feature row vs its layer row -- the Name, the buttons and the panels follow; a chevron tap moves no panel | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Editor tree on a phone 390x844 (real taps): starts folded to its title line "Layers N Feature › Layer +" (list + icon bar gone); the chevron (>= 28 px) opens it, a pick never folds it, the chevron folds it, the word Layers opens it | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Editor list separator on a phone 390x844 (real touch drags): up 60 shortens the list (stored), all the way up folds it, down from folded opens it; the canvas never moves | layers | n/a | n/a | n/a |  |  |  |  | PASS |
| Editor + menu on a phone 390x844 (a real tap): the declared heading ("Feature", ADD_PICKERS) first, then every feature row fully inside the menu's visible box and the screen, scrolled to its top; a tap at the first row's top edge lands on it | layers | n/a | n/a | n/a |  |  |  |  | PASS |

2 FAIL row(s); page errors: 0
