import { initShapeProperties } from './properties-shape.js';
import { initShapeGeom } from './properties-shape-geom.js';
import { initTextProperties } from './properties-text.js';
import { initExpandProperties } from './properties-expand.js';
import { initLatticeProperties } from './properties-lattice.js';
import { initShapeLatticeProperties } from './properties-shape-lattice.js';
import { initStripeProperties } from './properties-stripe.js';
import { initTouchActionsProperties } from './properties-touch-actions.js';
import { initLatticeSideColumn } from './lattice-side-column.js';
import { initNextSettingsUndo } from './next-settings-undo.js';
import { registerEditorTools } from './tools/index.js';

// SA-DEAD-5: the #editorSidebarToggle click handler (collapse/expand the
// rail via a .collapsed class) removed — triple-dead: no such button in
// the palette markup, no CSS rule for `.editor-sidebar.collapsed`
// anywhere, and superseded by SE7m's responsive `@media` layout for the
// same "sidebar doesn't fit narrow" problem.
function setupEditorToolbar(editor) {
    registerEditorTools(editor);
    initShapeProperties(editor);
    initShapeGeom(editor); // owner 2026-12-23: the selected shape's size / position numbers in the top bar
    initTextProperties(editor);
    initExpandProperties(editor);
    initLatticeProperties(editor); // SE7b slice 3
    initShapeLatticeProperties(editor); // T58 (SE14 Slice 3)
    initStripeProperties(editor); // F27 item 3
    initTouchActionsProperties(editor); // SE7m
    initLatticeSideColumn(editor); // UI2 + AMEND 2 — must run AFTER the two lattice inits above (needs both panel bodies already populated so section-tagging sees real content)
    initNextSettingsUndo(editor); // item 74d: after every panel's own handlers are bound
}

export { setupEditorToolbar };
