| Control | Kind | Pending | Canvas | 3D | Greyed out (requires) | Persists | Layout | Clear | Check |
|---|---|---|---|---|---|---|---|---|---|
| Line: 3 real clicks + Enter = one 3-point path, one undo step, no aids left | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Line: 3 real clicks + a double-click = one 3-point path | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Line: 2 real clicks + Esc = nothing added | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Line: a real drag = one <line> (unchanged) | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Pen: a real click = one dot of the stroke width | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Pen: a real drag = one freehand path (unchanged) | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Circle: three real corner drags onto the opposite corner (one past the anchor) stop at diameter >= 0.05 in, r positive, 4 corner handles left | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Emoji burn: a dove text, menu Burn in as Vector > Noto = 10 Noto shapes, one undo step back to the text | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Emoji burn: menu Convert to Pixel > As shown on this device = one Pixel patch at the text, one undo step back to the text | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Text sketch on its carve: back-mid-cl (onBack middle centerline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | FAIL |
| Text sketch on its carve: back-mid-ol (onBack middle outline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | FAIL |
| Text sketch on its carve: back-start-cl (onBack start centerline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | FAIL |
| Text sketch on its carve: top-start-cl (withSurface start centerline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | FAIL |
| Text sketch on its carve: top-start-ol (withSurface start outline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | PASS |
| Text sketch on its carve: top-mid-cl (withSurface middle centerline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | FAIL |
| Text sketch on its carve: top-mid-ol (withSurface middle outline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | FAIL |
| Text sketch on its carve: top-end-ol (withSurface end outline), every edge within 0.02 in | vector-draw | n/a | n/a | n/a |  |  |  |  | FAIL |

7 FAIL row(s); page errors: 0
