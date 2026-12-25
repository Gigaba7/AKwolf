import { DEFAULT_THEME_ID, THEME_IDS, normalizeThemeId } from "./timings.js";
import { classicTheme } from "./themes/classic.js";
import { geometricTheme } from "./themes/geometric.js";

const THEMES = {
  classic: classicTheme,
  geometric: geometricTheme
};

export function listThemes() {
  return THEME_IDS.map((id) => THEMES[id]).filter(Boolean);
}

export function getTheme(id) {
  const themeId = normalizeThemeId(id);
  return THEMES[themeId] || THEMES[DEFAULT_THEME_ID];
}

export function themeLabel(id) {
  return getTheme(id).label;
}
