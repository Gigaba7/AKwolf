export const TYPEWRITER_MS = 80;
export const TYPEWRITER_PUNCT_MS = 160;
export const ROLE_REVEAL_MS = 8000;
export const ROLE_PRELUDE_START_MS = 300;
export const ROLE_HOLD_MS = 800;
export const ROLE_NAME_AT_MS = 2200;
export const GAME_START_MS = 4500;
export const ROUND_START_MS = 2000;
export const DISCUSSION_INTRO_MS = 3500;
export const VOTE_INTRO_MS = 2500;
export const MATCH_RESULT_MS = 6000;
export const TALLY_REVEAL_INTERVAL_MS = 840;
export const TALLY_REVEAL_START_MS = 360;
export const TALLY_REVEAL_HOLD_MS = 800;
export const TYPEWRITER_SE_GAP_MS = 60;

export const THEME_IDS = ["classic", "geometric"];
export const DEFAULT_THEME_ID = "classic";

export function normalizeThemeId(id) {
  return THEME_IDS.includes(id) ? id : DEFAULT_THEME_ID;
}

export function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}
