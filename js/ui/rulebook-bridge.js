import { clearStarsOf } from "../core/win-text.js";

const OUTCOME = { citizen: "civil", civil: "civil", draw: "draw", reunion: "reunion" };

function asInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function rulebookFileUrl({ presentation = false, page = 1 } = {}) {
  const url = new URL("./アークナイツ人狼_ルールブック.html", location.href);
  if (presentation) url.searchParams.set("presentation", "1");
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}

export function rulesPageUrl(params = {}) {
  const url = new URL("./rules.html", location.href);
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") url.searchParams.set(k, v);
  }
  return url.toString();
}

export function toRulebookConfig(config, playerCount) {
  const enabled = (config.sabotages || []).filter((s) => s.enabled);
  const players = Math.min(8, Math.max(3, asInt(playerCount || config.maxPlayers, 5)));
  const chapterStart = asInt(config.chapterStart, 2);
  const chapterEnd = asInt(config.chapterEnd, 8);
  return {
    players,
    rarity: asInt(config.rarityCap, 5),
    requiredClearStars: clearStarsOf(config),
    stageScope: `${chapterStart}〜${chapterEnd}章`,
    maxRounds: asInt(config.maxRounds, 5),
    whiteRequired: asInt(config.whiteStarsToWin, 3),
    blackRequired: asInt(config.blackStarsToEnd, 3),
    discussionSeconds: asInt(config.discussionSec, 300),
    rescueUses: asInt(config.fistTotal, 3),
    selfRescue: !!config.fistSelfAllowed,
    rescuePerRound: asInt(config.fistPerRoundLimit, 0) > 0 ? asInt(config.fistPerRoundLimit, 0) : null,
    interferenceMode: config.sabotageMode === "uses" ? "count" : "points",
    interferencePoints: asInt(config.sabotageStartPoints, 10),
    interferenceUses: asInt(config.sabotageStartUses, 5),
    interferencePerRound: asInt(config.sabotagePerRound, 1),
    interferenceExamples: enabled.map((s) => ({ label: s.name, cost: asInt(s.cost, 0) })),
    blackIdentified: OUTCOME[config.outcomes?.blackAlive?.identified] || "civil",
    doctorIdentified: OUTCOME[config.outcomes?.doctorDown?.identified] || "reunion",
    voteOnWhite: false,
    selfVote: !!config.selfVoteAllowed,
    tieRunoff: !!config.runoffOnTie,
    doctorPriority: true
  };
}

export function applyRulebook(iframe, { config, playerCount, page, presentation = false }) {
  const win = iframe.contentWindow;
  if (!win?.Rulebook) return false;
  try {
    win.Rulebook.setConfig(toRulebookConfig(config, playerCount));
  } catch {
    win.Rulebook.setConfig(toRulebookConfig({
      ...config,
      whiteStarsToWin: 3,
      blackStarsToEnd: 3,
      maxRounds: Math.max(5, asInt(config.maxRounds, 5))
    }, playerCount));
  }
  win.Rulebook.setPresentation(presentation);
  win.Rulebook.setPage(page || 1, { silent: true });
  return true;
}

export function mountRulebookFrame(iframe, getState, onPage) {
  iframe.src = rulebookFileUrl();
  const sync = () => {
    const state = getState();
    if (!state) return;
    applyRulebook(iframe, state);
  };
  iframe.addEventListener("load", () => {
    sync();
    if (!onPage) return;
    iframe.contentWindow.addEventListener("rulebook:pagechange", (ev) => {
      onPage(ev.detail.page);
    });
  });
  return sync;
}
