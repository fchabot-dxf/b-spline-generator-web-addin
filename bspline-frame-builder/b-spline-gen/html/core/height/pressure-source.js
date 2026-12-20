/**
 * core/height/pressure-source.js -- an OUTSIDE pressure for the Pixel brush (main/height-panel.js pressureOf, the one
 * place a stroke reads its pressure). Set by the game controller while its pressure trigger is held
 * (main/gamepad-input.js); null = none, and the brush reads the pen's own pressure (or 1) exactly as before.
 * It only matters where the brush already uses pressure: "Pen pressure -> size" / "Pen pressure -> opacity".
 */
let _external = null;

/** `value` in (0, 1]: the pressure every brush dab reads until it is cleared; anything else clears it. */
export function setExternalPressure(value) {
  _external = typeof value === 'number' && value > 0 ? value : null;
}

/** The outside pressure, or null when there is none. */
export const externalPressure = () => _external;
