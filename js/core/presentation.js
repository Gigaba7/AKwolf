export const JUDGE_FLASH_MS = 3000;
export const SKILL_ANIM_MS = 1200;
export const SKILL_HOLD_MS = 5000;
export const SKILL_SHOW_MS = SKILL_ANIM_MS + SKILL_HOLD_MS;

export function presentationUntil(state) {
  let until = 0;
  for (const ev of state?.events || []) {
    const t = Number(ev?.t) || 0;
    if (ev?.type === "clearSuccess" || ev?.type === "clearFail") until = Math.max(until, t + JUDGE_FLASH_MS);
    if (ev?.type === "sabotage" || ev?.type === "fist") until = Math.max(until, t + SKILL_SHOW_MS);
  }
  return until;
}

export function presentationLocked(state, now = Date.now()) {
  return now < presentationUntil(state);
}
