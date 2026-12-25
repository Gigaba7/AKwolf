import {
  DISCUSSION_INTRO_MS,
  GAME_START_MS,
  MATCH_RESULT_MS,
  ROLE_REVEAL_MS,
  ROUND_START_MS,
  TALLY_REVEAL_HOLD_MS,
  TALLY_REVEAL_INTERVAL_MS,
  TALLY_REVEAL_START_MS,
  VOTE_INTRO_MS
} from "../presentation/timings.js";

export const JUDGE_FLASH_MS = 3000;
export const SKILL_ANIM_MS = 1200;
export const SKILL_HOLD_MS = 5000;
export const SKILL_SHOW_MS = SKILL_ANIM_MS + SKILL_HOLD_MS;
export const SKILL_SKIP_MS = 3200;

export function skillPresentationUntil(state) {
  let until = 0;
  for (const ev of state?.events || []) {
    const t = Number(ev?.t) || 0;
    if (ev?.type === "clearSuccess" || ev?.type === "clearFail") until = Math.max(until, t + JUDGE_FLASH_MS);
    if (ev?.type === "sabotage" || ev?.type === "fist") until = Math.max(until, t + SKILL_SHOW_MS);
    if (ev?.type === "sabotageSkip" || ev?.type === "fistSkip") until = Math.max(until, t + SKILL_SKIP_MS);
  }
  return until;
}

export function voteCount(voteTally) {
  return Object.values(voteTally || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
}

export function tallyRevealMs(voteTally) {
  const votes = voteCount(voteTally);
  if (!votes) return TALLY_REVEAL_HOLD_MS;
  return TALLY_REVEAL_START_MS + (votes - 1) * TALLY_REVEAL_INTERVAL_MS + TALLY_REVEAL_HOLD_MS;
}

export function matchResultWindow(state) {
  if (state?.voteTally) return null;
  const published = [...(state?.events || [])].reverse().find((ev) => ev.type === "result");
  if (!published) return null;
  const start = Math.max(Number(published.t) || 0, skillPresentationUntil(state));
  return { start, end: start + MATCH_RESULT_MS };
}

export function tallyRevealUntil(state) {
  if (!state?.voteTally) return 0;
  const published = [...(state?.events || [])].reverse().find((ev) => ev.type === "result");
  if (!published) return 0;
  const start = Math.max(Number(published.t) || 0, skillPresentationUntil(state));
  return start + tallyRevealMs(state.voteTally);
}

export function presentationUntil(state) {
  let until = skillPresentationUntil(state);
  for (const ev of state?.events || []) {
    const t = Number(ev?.t) || 0;
    if (ev?.type === "roleDeal") until = Math.max(until, t + ROLE_REVEAL_MS);
    if (ev?.type === "roundStart") until = Math.max(until, t + ROUND_START_MS);
    if (ev?.type === "gameStart") until = Math.max(until, t + GAME_START_MS);
    if (ev?.type === "discussionStart") until = Math.max(until, t + DISCUSSION_INTRO_MS);
    if (ev?.type === "voteStart") until = Math.max(until, t + VOTE_INTRO_MS);
  }
  const resultWindow = matchResultWindow(state);
  if (resultWindow) until = Math.max(until, resultWindow.end);
  until = Math.max(until, tallyRevealUntil(state));
  return until;
}

export function presentationLocked(state, now = Date.now()) {
  return now < presentationUntil(state);
}
