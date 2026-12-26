/**
 * The ONE place a downloaded file gets its name (Fred 2026-12-26: "Include project names in downloads"): every file the
 * app hands the browser -- STEP variants and their zip, STL, SVG (main and the editor's), heightmap PNG, a feature's
 * file -- is '<project name> - <kind>.<ext>' ("Pascal 4x6 - stamped-solid.step"). A board with no project name
 * (unsaved) keeps its own old name: the caller passes it as `unsaved`. The Fusion send is not a download.
 */
/** Longest project name kept in a file name (a phone's file picker truncates long names; the kind stays readable). */
export const FILE_NAME_MAX = 80;
/** A name every OS accepts (Windows, macOS, iOS, Android): the characters `\/:*?"<>|` and control characters dropped,
 *  spaces collapsed, trimmed (no trailing dot either), capped at FILE_NAME_MAX. Accents and emoji stay. */
export function sanitizeFileName(s) {
  const clean = String(s == null ? '' : s).replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, FILE_NAME_MAX).join('').trim().replace(/[. ]+$/, '');
}
/** The project's name as a file stem ('' for none): a trailing .json / .stl of a stored name dropped, sanitised. */
export function projectStem(project) {
  return sanitizeFileName(String(project == null ? '' : project).replace(/\.(json|stl)$/i, ''));
}
/**
 * '<project> - <kind>.<ext>' ('<project>.<ext>' when `kind` is empty). `project` = the open project's name
 * (main/cloud-project-manager.js currentProjectName; null/empty = unsaved), `unsaved` = the file's name as it was before
 * project names, returned as is when there is no project name.
 */
export function downloadName(kind, ext, project, unsaved) {
  const stem = projectStem(project);
  if (!stem) return unsaved != null ? unsaved : `${sanitizeFileName(kind) || 'download'}.${ext}`;
  const k = sanitizeFileName(kind);
  return k ? `${stem} - ${k}.${ext}` : `${stem}.${ext}`;
}
