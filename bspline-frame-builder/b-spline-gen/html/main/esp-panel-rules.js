/**
 * main/esp-panel-rules.js -- WHAT THE BOARD SHOWS WHEN: the ESP panel's one declared table of rules. Each rule pairs a
 * TRIGGER (something the user does in the app) with the PAGE it brings to the board. main/esp-panel.js reads every
 * page change from here (v1's follow-focus and the editor's pages alike); nothing else decides which page shows.
 *
 *   role            the role the rule belongs to (main/esp-panel.js ESP_PANEL_ROLES): a trigger is read in the role in force
 *   trigger         when it fires (main/esp-panel.js raises the first four; the client's `front` the tool ones)
 *     role.preview    the Preview role is in force (Settings, or Auto on a phone-size screen)
 *     editor.open     the 2D editor is opened (Palette / Canvas role): the board follows the editor
 *     editor.closed   the 2D editor is closed (Palette / Canvas role, and when either starts with no editor open)
 *     section.touch   a sidebar section is tapped / focused (or its header folds it: the next open one)
 *     tool.change     the editor's tool changes; `when` says which tools: 'hasOptions' (the tool has its own settings
 *                     on the context bar) or 'noOptions' (it has none)
 *     sidebar.hidden  the app's whole sidebar went hidden while the board is linked (main/esp-panel-hide.js, its switch
 *                     on): sidebar taps can no longer steer the board, so it opens on its own way round the sidebar
 *   brings          the page it brings by default (ESP_PANEL_PAGES)
 *   can             the pages the user may pick instead (Settings > "Board shows ... when"); one = fixed
 *
 * The user's picks live in the overrides (main/esp-panel-items.js ESP_PANEL_OVERRIDES `rules`: { [rule id]: page });
 * a pick the rule does not allow (or a retired rule) falls back to its default. Nothing here touches a saved board.
 */
export const ESP_PANEL_PAGES = Object.freeze({
  preview: Object.freeze({ label: 'Preview' }),
  section: Object.freeze({ label: 'That sidebar section' }),
  tools: Object.freeze({ label: 'Tools' }),
  options: Object.freeze({ label: 'Tool options' }),
  layers: Object.freeze({ label: 'Layers' }),
  canvas: Object.freeze({ label: 'The 2D editor\'s canvas (draw on it)' }),
  mine: Object.freeze({ label: 'My controls (else the Menu)' }), // the Menu while no pin is on the page (a select row: short)
  menu: Object.freeze({ label: 'The Menu' }),
  none: Object.freeze({ label: 'Stay where it is' }),
});

export const ESP_PANEL_RULES = Object.freeze([
  Object.freeze({ id: 'previewRole', role: 'preview', trigger: 'role.preview', label: 'The Preview role is in force', brings: 'preview', can: Object.freeze(['preview']) }),
  Object.freeze({ id: 'editorOpen', role: 'palette', trigger: 'editor.open', label: 'The 2D editor opens', brings: 'tools', can: Object.freeze(['tools', 'options', 'layers']) }),
  Object.freeze({ id: 'toolWithOptions', role: 'palette', trigger: 'tool.change', when: 'hasOptions', label: 'A tool with its own settings is chosen', brings: 'options',
    can: Object.freeze(['options', 'tools', 'layers', 'none']) }),
  Object.freeze({ id: 'toolNoOptions', role: 'palette', trigger: 'tool.change', when: 'noOptions', label: 'A tool with no settings is chosen', brings: 'tools',
    can: Object.freeze(['tools', 'layers', 'none']) }),
  Object.freeze({ id: 'sectionTouch', role: 'palette', trigger: 'section.touch', label: 'A sidebar section is tapped', brings: 'section', can: Object.freeze(['section', 'none']) }),
  Object.freeze({ id: 'editorClosed', role: 'palette', trigger: 'editor.closed', label: 'The 2D editor closes', brings: 'section', can: Object.freeze(['section']) }),
  Object.freeze({ id: 'sidebarHidden', role: 'palette', trigger: 'sidebar.hidden', label: 'The whole sidebar hides in the app', brings: 'mine',
    can: Object.freeze(['mine', 'menu', 'none']) }),
  Object.freeze({ id: 'canvasEditorOpen', role: 'canvas', trigger: 'editor.open', label: 'Canvas role: the 2D editor opens', brings: 'canvas', can: Object.freeze(['canvas', 'preview']) }),
  Object.freeze({ id: 'canvasEditorClosed', role: 'canvas', trigger: 'editor.closed', label: 'Canvas role: the 2D editor closes', brings: 'preview', can: Object.freeze(['preview']) }),
]);

/** The page a rule brings now: the user's pick when the rule allows it, else its default. */
export function ruleTarget(rule, overrides) {
  const t = overrides && overrides.rules ? overrides.rules[rule.id] : undefined;
  return rule.can.includes(t) ? t : rule.brings;
}
/** The rules a trigger fires in a role (default the Palette role's). */
export const rulesFor = (trigger, role = 'palette') => ESP_PANEL_RULES.filter((r) => r.trigger === trigger && r.role === role);
/** The page a trigger brings now in a role (its first rule's; a trigger with conditions is read rule by rule: rulesFor);
 *  no rule in that role: 'none'. */
export function pageFor(trigger, overrides, role = 'palette') {
  const r = rulesFor(trigger, role)[0];
  return r ? ruleTarget(r, overrides) : 'none';
}
/** A short readable line per rule (Settings): "The 2D editor opens -> Tools". */
export const ruleLine = (rule, overrides) => `${rule.label} → ${ESP_PANEL_PAGES[ruleTarget(rule, overrides)].label}`;
