import { STAGES, stageById } from "../data/stages.js";
import { cloneConfig, defaultConfig } from "./default-config.js";
import { presentationLocked } from "./presentation.js";
import { ROUND_START_MS, normalizeThemeId } from "../presentation/timings.js";
import { lotteryPool, sabotageChoices } from "./stages-pool.js";
import { validateConfig } from "./validate-config.js";
import { shuffle, pickOne, cryptoRand } from "./rng.js";
import { gameId as newGameId, operationId } from "./ids.js";

const PHASES_WITH_TIMER = new Set(["sabotage", "fist", "discussion", "vote", "runoff", "roulette"]);

function nowMs(ctx) {
  return ctx?.now ?? Date.now();
}

function randOf(ctx) {
  return ctx?.rand ?? cryptoRand;
}

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

function bump(state, ctx) {
  state.revision += 1;
  state.updatedAt = nowMs(ctx);
  return state;
}

function logPublic(state, ctx, text, extra = {}) {
  state.publicLog.push({
    t: nowMs(ctx),
    elapsed: state.startedAt ? nowMs(ctx) - state.startedAt : 0,
    round: state.round,
    text,
    ...extra
  });
}

function logGm(state, ctx, text, extra = {}) {
  state.gmLog.push({ t: nowMs(ctx), text, ...extra });
}

function playerById(state, id) {
  return state.players.find((p) => p.id === id);
}

function currentAttacker(state) {
  return state.order[state.turnIndex] || null;
}

function emptyHistoryCell() {
  return { order: null, status: null };
}

function ensureRoundHistory(state, round) {
  if (!state.history[round]) {
    state.history[round] = { stageId: null, star: null, cells: {} };
    for (const p of state.players) state.history[round].cells[p.id] = emptyHistoryCell();
  }
}

function setTimer(state, ctx, kind, seconds) {
  const start = nowMs(ctx);
  state.timer = {
    kind,
    startedAt: start,
    endsAt: start + seconds * 1000,
    durationMs: seconds * 1000,
    paused: false,
    remainMs: seconds * 1000
  };
}

function clearTimer(state) {
  state.timer = null;
}

export function remainingMs(state, now = Date.now()) {
  if (!state.timer) return 0;
  if (state.paused || state.timer.paused) return state.timer.remainMs;
  return Math.max(0, state.timer.endsAt - now);
}

function consumeOp(state, opId) {
  if (!opId) return true;
  if (state.appliedOps.includes(opId)) return false;
  state.appliedOps.push(opId);
  if (state.appliedOps.length > 400) state.appliedOps.shift();
  return true;
}

export function hydrateRoomState(state) {
  if (!state) return state;
  const next = { ...state };
  next.players = Array.isArray(state.players) ? state.players : [];
  next.order = Array.isArray(state.order) ? state.order : [];
  next.usedStages = Array.isArray(state.usedStages) ? state.usedStages : [];
  next.voteCandidates = Array.isArray(state.voteCandidates) ? state.voteCandidates : [];
  next.publicLog = Array.isArray(state.publicLog) ? state.publicLog : [];
  next.gmLog = Array.isArray(state.gmLog) ? state.gmLog : [];
  next.events = Array.isArray(state.events) ? state.events : [];
  next.appliedOps = Array.isArray(state.appliedOps) ? state.appliedOps : [];
  next.roles = state.roles || {};
  next.history = state.history || {};
  next.ballots = state.ballots || {};
  next.requests = state.requests || {};
  next.media = state.media || {};
  next.overlayPairs = state.overlayPairs || {};
  next.overlayViews = state.overlayViews || {};
  next.overlayRulebook = state.overlayRulebook || { open: false, page: 1 };
  if (next.draftConfig) next.draftConfig = { ...next.draftConfig, presentationThemeId: normalizeThemeId(next.draftConfig.presentationThemeId) };
  if (next.lockedConfig) next.lockedConfig = { ...next.lockedConfig, presentationThemeId: normalizeThemeId(next.lockedConfig.presentationThemeId) };
  if (next.nextDraft) next.nextDraft = { ...next.nextDraft, presentationThemeId: normalizeThemeId(next.nextDraft.presentationThemeId) };
  return next;
}

export function hydratePublic(pub) {
  if (!pub) return pub;
  const config = pub.config
    ? { ...pub.config, presentationThemeId: normalizeThemeId(pub.config.presentationThemeId) }
    : pub.config;
  return {
    ...pub,
    config,
    players: Array.isArray(pub.players) ? pub.players : [],
    order: Array.isArray(pub.order) ? pub.order : [],
    history: pub.history || {},
    publicLog: Array.isArray(pub.publicLog) ? pub.publicLog : [],
    events: Array.isArray(pub.events) ? pub.events : [],
    overlayRulebook: pub.overlayRulebook || { open: false, page: 1 }
  };
}

export function createRoomState({ roomId, gmUid, mode }) {
  return {
    roomId,
    mode: mode || "live",
    gmUid,
    status: "lobby",
    revision: 1,
    gameId: null,
    phase: "lobby",
    paused: false,
    pauseReason: "",
    draftConfig: defaultConfig(),
    lockedConfig: null,
    nextDraft: defaultConfig(),
    players: [],
    roles: {},
    round: 0,
    turnIndex: 0,
    order: [],
    whiteStars: 0,
    blackStars: 0,
    fistRemain: 0,
    fistUsedRound: 0,
    sabotageRemain: 0,
    sabotageUsedRound: 0,
    usedStages: [],
    stage: null,
    sabotage: null,
    history: {},
    doctorAlive: true,
    endReason: null,
    voteRound: 0,
    voteCandidates: [],
    ballots: {},
    voteTally: null,
    identified: null,
    winner: null,
    timer: null,
    roulette: null,
    rulesSlide: 0,
    overlayRulebook: { open: false, page: 1 },
    overlayHistoryOpen: false,
    publicLog: [],
    gmLog: [],
    events: [],
    lastEventId: null,
    appliedOps: [],
    startedAt: null,
    resultPublished: false,
    requests: {},
    media: {},
    overlayPairs: {},
    overlayViews: {},
    pendingCorrection: null,
    updatedAt: Date.now()
  };
}

function publicSabotageRemain(state) {
  return state.sabotageRemain;
}

export function projectPublic(state) {
  const cfg = state.lockedConfig || state.draftConfig;
  return {
    revision: state.revision,
    gameId: state.gameId,
    status: state.status,
    phase: state.phase,
    paused: state.paused,
    pauseReason: state.pauseReason,
    config: cfg ? { ...cfg, presentationThemeId: normalizeThemeId(cfg.presentationThemeId) } : cfg,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      icon: p.icon,
      ready: p.ready,
      connected: p.connected,
      sharing: p.sharing
    })),
    round: state.round,
    turnIndex: state.turnIndex,
    order: state.order.slice(),
    activePlayerId: currentAttacker(state),
    whiteStars: state.whiteStars,
    blackStars: state.blackStars,
    fistRemain: cfg.publishAbilityRemain ? state.fistRemain : null,
    sabotageRemain: cfg.publishAbilityRemain ? publicSabotageRemain(state) : null,
    sabotageMode: cfg.sabotageMode,
    stage: state.stage,
    sabotage: state.sabotage
      ? { id: state.sabotage.id, name: state.sabotage.name, description: state.sabotage.description, cost: state.sabotage.cost, targetId: state.sabotage.targetId }
      : null,
    history: state.history,
    doctorAlive: state.doctorAlive,
    endReason: state.endReason,
    voteRound: state.voteRound,
    voteCandidates: state.voteCandidates,
    voteTally: state.resultPublished ? state.voteTally : null,
    identified: state.resultPublished ? state.identified : null,
    winner: state.resultPublished ? state.winner : null,
    timer: state.timer,
    roulette: state.roulette,
    rulesSlide: state.rulesSlide,
    overlayRulebook: {
      open: !!(state.overlayRulebook?.open || state.phase === "rules"),
      page: Math.min(12, Math.max(1, Number(state.phase === "rules" ? state.rulesSlide : state.overlayRulebook?.page) || 1))
    },
    overlayHistoryOpen: state.overlayHistoryOpen,
    publicLog: state.publicLog.slice(-80),
    lastEventId: state.lastEventId,
    events: state.events.slice(-20),
    resultPublished: state.resultPublished,
    publishedRoles: state.resultPublished ? state.roles : null,
    startedAt: state.startedAt
  };
}

export function projectOverlayPrivate(state, playerId) {
  const view = state.overlayViews?.[playerId] || {};
  return {
    playerId,
    role: state.roles[playerId] || null,
    rulebookOpen: !!view.rulebookOpen,
    rulebookPage: Math.min(12, Math.max(1, Number(view.page) || 1))
  };
}

export function projectPlayer(state, playerId) {
  const role = state.roles[playerId] || null;
  const cfg = state.lockedConfig || state.draftConfig;
  const priv = {
    playerId,
    role,
    faction: role === "reunion" ? "reunion" : role ? "citizen" : null,
    fistRemain: role === "doctor" ? state.fistRemain : null,
    sabotageRemain: role === "reunion" ? state.sabotageRemain : null,
    sabotageChoices: [],
    canSabotage: false,
    canFist: false,
    myVote: state.ballots[playerId] || null,
    overlayUrl: null
  };
  const presenting = presentationLocked(state);
  if (role === "reunion" && state.phase === "sabotage") {
    priv.canSabotage = !presenting && canOfferSabotage(state);
    priv.sabotageChoices = priv.canSabotage ? sabotageChoices(cfg, state.stage, state.sabotageRemain) : [];
  }
  if (role === "doctor" && state.phase === "fist") {
    priv.canFist = !presenting && canOfferFist(state);
  }
  return priv;
}

export function projectGm(state) {
  return {
    roles: state.roles,
    ballots: state.ballots,
    voteTally: state.voteTally,
    identified: state.identified,
    winner: state.winner,
    gmLog: state.gmLog.slice(-120),
    requests: state.requests,
    draftConfig: state.draftConfig,
    nextDraft: state.nextDraft,
    lockedConfig: state.lockedConfig,
    media: state.media,
    overlayPairs: state.overlayPairs
  };
}

function canOfferSabotage(state) {
  const cfg = state.lockedConfig;
  if (!cfg || state.phase !== "sabotage") return false;
  if (state.sabotageUsedRound >= cfg.sabotagePerRound) return false;
  if (cfg.sabotageMode === "uses") return state.sabotageRemain > 0;
  const minCost = Math.min(...cfg.sabotages.filter((s) => s.enabled).map((s) => s.cost), 99);
  return state.sabotageRemain >= minCost;
}

function canOfferFist(state) {
  const cfg = state.lockedConfig;
  if (!cfg || state.phase !== "fist") return false;
  if (state.fistRemain <= 0) return false;
  if (cfg.fistPerRoundLimit > 0 && state.fistUsedRound >= cfg.fistPerRoundLimit) return false;
  if (state.sabotage?.blocksFist) return false;
  const attacker = currentAttacker(state);
  const role = state.roles[attacker];
  if (role === "doctor" && !cfg.fistSelfAllowed) return false;
  return true;
}

function emit(state, ctx, type, payload) {
  const ev = { id: operationId(), type, t: nowMs(ctx), payload };
  state.events.push(ev);
  state.lastEventId = ev.id;
  return ev;
}

function assignRoles(state, ctx) {
  const ids = shuffle(state.players.map((p) => p.id), randOf(ctx));
  state.roles = {};
  state.roles[ids[0]] = "reunion";
  state.roles[ids[1]] = "doctor";
  for (let i = 2; i < ids.length; i += 1) state.roles[ids[i]] = "citizen";
  logGm(state, ctx, "役職を配布した", { roles: { ...state.roles } });
}

function drawOrder(state, ctx) {
  state.order = shuffle(state.players.map((p) => p.id), randOf(ctx));
  ensureRoundHistory(state, state.round);
  state.order.forEach((id, idx) => {
    state.history[state.round].cells[id] = { order: idx + 1, status: null };
  });
}

function drawStage(state, ctx) {
  const cfg = state.lockedConfig;
  const pool = lotteryPool(cfg, STAGES, cfg.allowStageRepeat ? [] : state.usedStages);
  if (!pool.length) {
    const err = new Error("抽選候補がありません。無限再抽選は行いません。");
    err.code = "NO_STAGE";
    throw err;
  }
  const chosen = pool.length === 1 ? pool[0] : pickOne(pool, randOf(ctx));
  state.stage = { id: chosen.id, name: chosen.name, chapter: chosen.chapter, challengeAvailable: chosen.challengeAvailable };
  state.usedStages.push(chosen.id);
  ensureRoundHistory(state, state.round);
  state.history[state.round].stageId = chosen.id;
  const duration = pool.length === 1 ? 800 : cfg.rouletteMs;
  state.roulette = {
    eventId: operationId(),
    startedAt: nowMs(ctx) + ROUND_START_MS,
    durationMs: duration,
    resultId: chosen.id,
    candidateIds: pool.map((s) => s.id),
    skipped: false,
    settled: false
  };
  emit(state, ctx, "roulette", { resultId: chosen.id, eventId: state.roulette.eventId });
}

function settleRoulette(state, ctx) {
  if (state.phase !== "roulette" || !state.roulette || state.roulette.settled) return;
  state.roulette.settled = true;
  clearTimer(state);
  const orderText = (state.order || []).map((id, i) => {
    const player = playerById(state, id);
    return `${i + 1}${player ? player.name : ""}`;
  }).join(" ");
  logPublic(state, ctx, `ステージ ${state.stage?.id || "-"} / 攻略順 ${orderText}`);
}

function startTurnPrep(state, ctx) {
  state.sabotage = null;
  state.requests = {};
  clearTimer(state);
  const attacker = playerById(state, currentAttacker(state));
  logPublic(state, ctx, `攻略者: ${attacker ? attacker.name : "不明"}`);
  openSabotage(state, ctx);
}

function openSabotage(state, ctx) {
  const cfg = state.lockedConfig;
  state.requests = {};
  if (!canOfferSabotage({ ...state, phase: "sabotage" }) && (state.sabotageRemain <= 0 || state.sabotageUsedRound >= cfg.sabotagePerRound)) {
    state.phase = "sabotage";
    resolveSabotage(state, ctx, { skip: true, silentSkip: true });
    return;
  }
  state.phase = "sabotage";
  if (!presentationLocked(state, nowMs(ctx))) setTimer(state, ctx, "sabotage", cfg.sabotageSec);
}

function resolveSabotage(state, ctx, req) {
  const cfg = state.lockedConfig;
  const attackerId = currentAttacker(state);
  if (req?.skip) {
    state.sabotage = null;
    if (!req.silentSkip) {
      logPublic(state, ctx, "妨害は発動しなかった");
      emit(state, ctx, "sabotageSkip", { targetId: attackerId });
    }
  } else {
    const item = cfg.sabotages.find((s) => s.id === req.sabotageId);
    if (!item || !item.enabled) throw Object.assign(new Error("無効な妨害です。"), { code: "BAD_SABOTAGE" });
    if (item.requiresChallenge && !state.stage?.challengeAvailable) throw Object.assign(new Error("このステージでは強襲を選べません。"), { code: "NO_CHALLENGE" });
    if (state.sabotageUsedRound >= cfg.sabotagePerRound) throw Object.assign(new Error("このラウンドでは既に妨害済みです。"), { code: "ROUND_LIMIT" });
    if (cfg.sabotageMode === "cost") {
      if (item.cost > state.sabotageRemain) throw Object.assign(new Error("妨害ポイントが足りません。"), { code: "NO_PT" });
      state.sabotageRemain -= item.cost;
    } else {
      if (state.sabotageRemain <= 0) throw Object.assign(new Error("妨害回数が残っていません。"), { code: "NO_USES" });
      state.sabotageRemain -= 1;
    }
    state.sabotageUsedRound += 1;
    state.sabotage = {
      id: item.id,
      name: item.name,
      description: item.description,
      cost: cfg.sabotageMode === "cost" ? item.cost : 1,
      targetId: attackerId,
      blocksFist: !!item.blocksFist
    };
    logPublic(state, ctx, `妨害発動: ${item.name} / 対象 ${playerById(state, attackerId)?.name || ""}`);
    logGm(state, ctx, "妨害選択", { actor: req.playerId, sabotageId: item.id });
    emit(state, ctx, "sabotage", { name: item.name, targetId: attackerId });
  }
  state.phase = "formation";
  clearTimer(state);
}

function markSkippedRest(state) {
  for (let i = state.turnIndex + 1; i < state.order.length; i += 1) {
    const id = state.order[i];
    const cell = state.history[state.round].cells[id];
    if (cell && !cell.status) cell.status = "skipped";
  }
}

function afterTurnSuccess(state, ctx, status) {
  const attacker = currentAttacker(state);
  state.history[state.round].cells[attacker].status = status;
  if (state.turnIndex >= state.order.length - 1) {
    finishRound(state, ctx, "white");
  } else {
    state.turnIndex += 1;
    startTurnPrep(state, ctx);
  }
}

function finishRound(state, ctx, star) {
  state.history[state.round].star = star;
  if (star === "white") {
    state.whiteStars += 1;
    logPublic(state, ctx, `ラウンド${state.round} 作戦成功`);
    emit(state, ctx, "whiteStar", {});
  } else {
    state.blackStars += 1;
    logPublic(state, ctx, `ラウンド${state.round} 作戦失敗`);
    emit(state, ctx, "blackStar", {});
  }
  evaluateEnd(state, ctx);
}

function evaluateEnd(state, ctx) {
  const cfg = state.lockedConfig;
  if (!state.doctorAlive) {
    state.endReason = "doctorDown";
    beginFinal(state, ctx);
    return;
  }
  if (state.whiteStars >= cfg.whiteStarsToWin) {
    state.endReason = "white";
    beginFinal(state, ctx);
    return;
  }
  if (state.blackStars >= cfg.blackStarsToEnd) {
    state.endReason = "blackAlive";
    beginFinal(state, ctx);
    return;
  }
  if (state.round >= cfg.maxRounds) {
    state.endReason = state.whiteStars > state.blackStars ? "white" : "blackAlive";
    beginFinal(state, ctx);
    return;
  }
  state.phase = "roundResult";
  clearTimer(state);
}

function beginFinal(state, ctx) {
  const cfg = state.lockedConfig;
  if (state.endReason === "doctorDown") {
    const row = cfg.outcomes.doctorDown || { identified: "reunion", missed: "reunion" };
    state.identified = false;
    state.winner = row.missed || row.identified || "reunion";
    state.phase = "result";
    state.status = "result";
    state.resultPublished = true;
    clearTimer(state);
    logPublic(state, ctx, "ドクターの失敗が確定し、ゲーム終了");
    emit(state, ctx, "result", { winner: state.winner });
    return;
  }
  if (state.endReason === "white") {
    state.identified = false;
    state.winner = cfg.outcomes.white.identified;
    state.phase = "result";
    state.status = "result";
    state.resultPublished = true;
    clearTimer(state);
    logPublic(state, ctx, "作戦成功が規定数に達しゲーム終了");
    emit(state, ctx, "result", { winner: state.winner });
    return;
  }
  state.phase = "roundResult";
  state.status = "playing";
  clearTimer(state);
  logPublic(state, ctx, "最終議論の開始待ち");
}

function tallyVotes(state, candidates) {
  const tally = {};
  for (const id of candidates) tally[id] = 0;
  for (const [voter, target] of Object.entries(state.ballots)) {
    if (!candidates.includes(target)) continue;
    if (!state.players.some((p) => p.id === voter)) continue;
    tally[target] += 1;
  }
  return tally;
}

function leaders(tally) {
  const max = Math.max(0, ...Object.values(tally));
  return Object.keys(tally).filter((id) => tally[id] === max);
}

function closeVote(state, ctx) {
  const cfg = state.lockedConfig;
  const candidates = state.voteCandidates;
  const missing = state.players.filter((p) => !state.ballots[p.id]);
  if (missing.length) {
    logGm(state, ctx, "未投票者がいる", { missing: missing.map((p) => p.id) });
  }
  const tally = tallyVotes(state, candidates);
  state.voteTally = tally;
  const top = leaders(tally);
  logPublic(state, ctx, "投票を締め切った");
  let identified = false;
  if (top.length === 1) {
    const reunionId = Object.keys(state.roles).find((id) => state.roles[id] === "reunion");
    identified = top[0] === reunionId;
  }
  state.identified = identified;
  const row = cfg.outcomes[state.endReason] || cfg.outcomes.blackAlive;
  state.winner = identified ? row.identified : row.missed;
  state.phase = "result";
  state.status = "result";
  clearTimer(state);
}

function startRound(state, ctx) {
  const cfg = state.lockedConfig;
  if (state.round >= cfg.maxRounds) throw Object.assign(new Error("最大ラウンドに達しています。"), { code: "MAX_ROUND" });
  state.round += 1;
  state.turnIndex = 0;
  state.sabotageUsedRound = 0;
  state.fistUsedRound = 0;
  state.overlayHistoryOpen = false;
  drawOrder(state, ctx);
  drawStage(state, ctx);
  state.phase = "roulette";
  setTimer(state, ctx, "roulette", Math.max(1, (ROUND_START_MS + (state.roulette.durationMs || 1000)) / 1000));
  logPublic(state, ctx, `ラウンド${state.round} 抽選`);
  emit(state, ctx, "roundStart", { round: state.round });
}

export function applyGm(state, action, ctx = {}) {
  const next = clone(state);
  const opId = action.operationId;
  if (opId && !consumeOp(next, opId)) return { state, duplicate: true };
  const type = action.type;
  try {
    if (next.status === "dissolved" && type !== "dissolve") {
      throw Object.assign(new Error("このルームは解散されています。"), { code: "DISSOLVED" });
    }
    if (next.paused && !["resume", "abort", "gmNote"].includes(type)) {
      throw Object.assign(new Error("一時停止中です。"), { code: "PAUSED" });
    }
    if (PRESENTATION_GM_ACTIONS.has(type) && presentationLocked(next, nowMs(ctx))) {
      throw Object.assign(new Error("演出中です。"), { code: "PRESENTING" });
    }
    switch (type) {
      case "saveDraft": {
        if (next.status !== "lobby" && next.status !== "result") {
          throw Object.assign(new Error("進行中の確定設定は変更できません。次ゲーム用ドラフトへ保存してください。"), { code: "LOCKED" });
        }
        const v = validateConfig(action.config, next.players.length || null);
        if (!v.ok && action.strict) throw Object.assign(new Error(v.errors.join(" ")), { code: "BAD_CONFIG", errors: v.errors });
        next.draftConfig = cloneConfig(action.config);
        next.draftConfig.presentationThemeId = normalizeThemeId(next.draftConfig.presentationThemeId);
        next.nextDraft = { ...(next.nextDraft || next.draftConfig), presentationThemeId: next.draftConfig.presentationThemeId };
        break;
      }
      case "saveNextDraft": {
        next.nextDraft = cloneConfig(action.config);
        next.nextDraft.presentationThemeId = normalizeThemeId(next.nextDraft.presentationThemeId);
        if (next.status === "playing") {
          next.nextDraft.presentationThemeId = normalizeThemeId(next.lockedConfig?.presentationThemeId);
        }
        break;
      }
      case "kick": {
        if (next.status !== "lobby") throw Object.assign(new Error("開始後は退出処理を確認付きでのみ行えます。"), { code: "STARTED" });
        removePlayer(next, action.playerId);
        break;
      }
      case "dissolve": {
        next.status = "dissolved";
        next.phase = "dissolved";
        next.paused = false;
        next.pauseReason = "";
        clearTimer(next);
        logPublic(next, ctx, "ルームを解散した");
        break;
      }
      case "startRules": {
        if (next.players.length < 3) throw Object.assign(new Error("3人以上必要です。"), { code: "NEED_PLAYERS" });
        const v = validateConfig(next.draftConfig, next.players.length);
        if (!v.ok) throw Object.assign(new Error(v.errors.join(" ")), { code: "BAD_CONFIG", errors: v.errors });
        next.lockedConfig = cloneConfig(next.draftConfig);
        next.lockedConfig.presentationThemeId = normalizeThemeId(next.lockedConfig.presentationThemeId);
        next.gameId = newGameId();
        next.status = "playing";
        next.phase = "rules";
        next.rulesSlide = 1;
        next.overlayRulebook = { open: true, page: 1 };
        next.startedAt = nowMs(ctx);
        next.fistRemain = next.lockedConfig.fistTotal;
        next.sabotageRemain = next.lockedConfig.sabotageMode === "cost" ? next.lockedConfig.sabotageStartPoints : next.lockedConfig.sabotageStartUses;
        logPublic(next, ctx, "ルール説明を開始");
        emit(next, ctx, "gameStart", {});
        break;
      }
      case "rulesNav": {
        if (next.phase !== "rules") throw Object.assign(new Error("ルール説明中ではありません。"), { code: "PHASE" });
        next.rulesSlide = Math.min(12, Math.max(1, action.index));
        next.overlayRulebook = { open: true, page: next.rulesSlide };
        break;
      }
      case "shareRulebook": {
        const page = Math.min(12, Math.max(1, Number(action.page) || next.overlayRulebook?.page || next.rulesSlide || 1));
        next.overlayRulebook = { open: !!action.open, page };
        if (next.phase === "rules") next.rulesSlide = page;
        break;
      }
      case "dealRoles": {
        if (next.phase !== "rules") throw Object.assign(new Error("ルール説明の後に配布します。"), { code: "PHASE" });
        assignRoles(next, ctx);
        next.phase = "role";
        next.overlayRulebook = { open: false, page: next.rulesSlide || 1 };
        logPublic(next, ctx, "役職確認");
        emit(next, ctx, "roleDeal", {});
        break;
      }
      case "startRound": {
        if (!["role", "roundResult", "discussion"].includes(next.phase) && !(next.phase === "role")) {
          if (next.phase !== "role" && next.phase !== "roundResult") {
            throw Object.assign(new Error("ラウンドを開始できるフェーズではありません。"), { code: "PHASE" });
          }
        }
        if (next.phase === "discussion") {
          /* inter-round discussion finished */
        }
        if (next.endReason) throw Object.assign(new Error("最終進行中はラウンドを開始できません。"), { code: "PHASE" });
        startRound(next, ctx);
        break;
      }
      case "skipRoulette": {
        if (next.phase !== "roulette") throw Object.assign(new Error("抽選演出中ではありません。"), { code: "PHASE" });
        next.roulette.skipped = true;
        settleRoulette(next, ctx);
        break;
      }
      case "afterRoulette": {
        if (next.phase !== "roulette") break;
        settleRoulette(next, ctx);
        break;
      }
      case "confirmRoulette": {
        if (next.phase !== "roulette") throw Object.assign(new Error("抽選結果の確認中ではありません。"), { code: "PHASE" });
        if (!next.roulette?.settled && !next.roulette?.skipped) {
          throw Object.assign(new Error("抽選演出の終了を待ってください。"), { code: "PHASE" });
        }
        startTurnPrep(next, ctx);
        break;
      }
      case "openSabotage": {
        if (next.phase !== "prep") throw Object.assign(new Error("攻略準備中ではありません。"), { code: "PHASE" });
        openSabotage(next, ctx);
        break;
      }
      case "resolveSabotageTimeout": {
        if (next.phase !== "sabotage") break;
        resolveSabotage(next, ctx, { skip: true });
        break;
      }
      case "startPlay": {
        if (next.phase !== "formation") throw Object.assign(new Error("編成準備中ではありません。"), { code: "PHASE" });
        next.phase = "play";
        clearTimer(next);
        logPublic(next, ctx, "攻略開始");
        break;
      }
      case "judge": {
        if (next.phase !== "play") throw Object.assign(new Error("攻略中ではありません。"), { code: "PHASE" });
        const attacker = currentAttacker(next);
        if (action.result === "success") {
          logPublic(next, ctx, `${playerById(next, attacker)?.name} 攻略成功`);
          emit(next, ctx, "clearSuccess", { playerId: attacker });
          afterTurnSuccess(next, ctx, "success");
        } else if (action.result === "fail") {
          logPublic(next, ctx, `${playerById(next, attacker)?.name} 攻略失敗`);
          emit(next, ctx, "clearFail", { playerId: attacker });
          next.phase = "fist";
          next.requests = {};
          if (!canOfferFist(next) && (next.fistRemain <= 0 || next.sabotage?.blocksFist || (!next.lockedConfig.fistSelfAllowed && next.roles[attacker] === "doctor"))) {
            resolveFist(next, ctx, { use: false, silentSkip: true });
          } else if (!presentationLocked(next, nowMs(ctx))) {
            setTimer(next, ctx, "fist", next.lockedConfig.fistSec);
          }
        } else {
          throw Object.assign(new Error("判定が不正です。"), { code: "BAD_JUDGE" });
        }
        break;
      }
      case "resolveFistTimeout": {
        if (next.phase !== "fist") break;
        resolveFist(next, ctx, { use: false });
        break;
      }
      case "beginDiscussion": {
        if (next.phase !== "roundResult") throw Object.assign(new Error("ラウンド結果の後です。"), { code: "PHASE" });
        if (!next.endReason) throw Object.assign(new Error("このタイミングでは議論を開始できません。"), { code: "PHASE" });
        next.phase = "discussion";
        setTimer(next, ctx, "discussion", next.lockedConfig.discussionSec);
        logPublic(next, ctx, next.endReason ? "最終議論" : "議論開始");
        emit(next, ctx, "discussionStart", {});
        break;
      }
      case "endDiscussion": {
        if (next.phase !== "discussion") throw Object.assign(new Error("議論中ではありません。"), { code: "PHASE" });
        clearTimer(next);
        if (next.endReason) {
          next.phase = "vote";
          next.voteRound = 1;
          next.voteCandidates = next.players.map((p) => p.id);
          next.ballots = {};
          next.voteTally = null;
          setTimer(next, ctx, "vote", next.lockedConfig.voteSec);
          logPublic(next, ctx, "最終投票を開始");
          emit(next, ctx, "voteStart", {});
        } else {
          startRound(next, ctx);
        }
        break;
      }
      case "startVote": {
        if (next.phase !== "discussion" && next.phase !== "vote") throw Object.assign(new Error("投票を開始できません。"), { code: "PHASE" });
        next.phase = "vote";
        next.voteRound = 1;
        next.voteCandidates = next.players.map((p) => p.id);
        next.ballots = {};
        setTimer(next, ctx, "vote", next.lockedConfig.voteSec);
        emit(next, ctx, "voteStart", {});
        break;
      }
      case "closeVote": {
        if (next.phase !== "vote" && next.phase !== "runoff") throw Object.assign(new Error("投票中ではありません。"), { code: "PHASE" });
        closeVote(next, ctx);
        break;
      }
      case "startRunoff": {
        if (next.phase !== "runoffWait") throw Object.assign(new Error("決選待ちではありません。"), { code: "PHASE" });
        next.phase = "runoff";
        next.voteRound = 2;
        next.ballots = {};
        next.voteTally = null;
        setTimer(next, ctx, "runoff", next.lockedConfig.voteSec);
        logPublic(next, ctx, "決選投票");
        emit(next, ctx, "voteStart", { runoff: true });
        break;
      }
      case "publishResult": {
        if (next.phase !== "result") throw Object.assign(new Error("結果フェーズではありません。"), { code: "PHASE" });
        next.resultPublished = true;
        logPublic(next, ctx, "結果発表");
        if (next.voteTally) emit(next, ctx, "voteReveal", { tally: next.voteTally });
        emit(next, ctx, "result", { winner: next.winner });
        break;
      }
      case "nextGame": {
        if (next.phase === "result" && !next.resultPublished) {
          throw Object.assign(new Error("結果を公開してから次のゲームへ進んでください。"), { code: "UNPUBLISHED" });
        }
        const keepPlayers = next.players.map((p) => ({ ...p, ready: false }));
        const draft = next.nextDraft || next.draftConfig;
        const room = createRoomState({ roomId: next.roomId, gmUid: next.gmUid, mode: next.mode });
        room.players = keepPlayers;
        room.draftConfig = cloneConfig(draft);
        room.nextDraft = cloneConfig(draft);
        room.media = next.media;
        room.overlayPairs = next.overlayPairs;
        room.revision = next.revision + 1;
        logPublic(room, ctx, "次のゲームの待機に戻った");
        return { state: bump(room, ctx) };
      }
      case "pause": {
        next.paused = true;
        next.pauseReason = action.reason || "GMによる一時停止";
        if (next.timer && !next.timer.paused) {
          next.timer.remainMs = remainingMs(next, nowMs(ctx));
          next.timer.paused = true;
        }
        break;
      }
      case "resume": {
        next.paused = false;
        next.pauseReason = "";
        if (next.timer?.paused) {
          next.timer.paused = false;
          next.timer.endsAt = nowMs(ctx) + next.timer.remainMs;
        }
        break;
      }
      case "toggleOverlayHistory": {
        next.overlayHistoryOpen = !!action.open;
        break;
      }
      case "correctLast": {
        throw Object.assign(new Error("訂正は確認ダイアログ経由の専用操作を使います。"), { code: "USE_CORRECT" });
      }
      case "abort": {
        next.status = "aborted";
        next.phase = "aborted";
        next.paused = true;
        next.pauseReason = "ゲーム中断";
        break;
      }
      default:
        throw Object.assign(new Error("未知のGM操作です。"), { code: "UNKNOWN" });
    }
  } catch (err) {
    return { state, error: err.message, code: err.code, errors: err.errors };
  }
  return { state: bump(next, ctx) };
}

function resolveFist(state, ctx, req) {
  const attacker = currentAttacker(state);
  if (req.use) {
    if (!canOfferFist(state)) throw Object.assign(new Error("神拳を使えません。"), { code: "NO_FIST" });
    state.fistRemain -= 1;
    state.fistUsedRound += 1;
    logPublic(state, ctx, `ドクター神拳により失敗を取り消した。残${state.fistRemain}`);
    logGm(state, ctx, "神拳使用", { actor: req.playerId, target: attacker });
    emit(state, ctx, "fist", { targetId: attacker, remain: state.fistRemain });
    afterTurnSuccess(state, ctx, "saved");
    return;
  }
  state.history[state.round].cells[attacker].status = "fail";
  markSkippedRest(state);
  const doctorFailed = state.roles[attacker] === "doctor";
  if (doctorFailed) state.doctorAlive = false;
  logPublic(state, ctx, `${playerById(state, attacker)?.name} の失敗が確定`);
  if (!req.silentSkip) emit(state, ctx, "fistSkip", { targetId: attacker });
  finishRound(state, ctx, "black");
}

export function applyPlayerRequest(state, req, ctx = {}) {
  const next = clone(state);
  if (req.operationId && !consumeOp(next, req.operationId)) return { state, duplicate: true };
  if (next.gameId && req.gameId && req.gameId !== next.gameId) {
    return { state, error: "古いゲームの要求です。", code: "STALE_GAME" };
  }
  try {
    if (req.type === "ready") {
      const p = playerById(next, req.playerId);
      if (!p) throw Object.assign(new Error("参加者がいません。"), { code: "NO_PLAYER" });
      p.ready = !!req.ready;
      p.sharing = req.sharing ?? p.sharing;
    } else if (req.type === "leave") {
      if (next.status === "dissolved") throw Object.assign(new Error("このルームは解散されています。"), { code: "DISSOLVED" });
      const p = playerById(next, req.playerId);
      if (!p) throw Object.assign(new Error("参加者がいません。"), { code: "NO_PLAYER" });
      removePlayer(next, req.playerId);
      advancePastMissing(next, ctx);
    } else if (req.type === "sabotage") {
      if (presentationLocked(next, nowMs(ctx))) throw Object.assign(new Error("演出中です。"), { code: "PRESENTING" });
      if (next.phase !== "sabotage") throw Object.assign(new Error("妨害受付中ではありません。"), { code: "PHASE" });
      if (next.roles[req.playerId] !== "reunion") throw Object.assign(new Error("妨害を実行できません。"), { code: "ROLE" });
      if (next.requests.sabotage) throw Object.assign(new Error("既に選択済みです。"), { code: "DUP" });
      next.requests.sabotage = { playerId: req.playerId, skip: !!req.skip, sabotageId: req.sabotageId || null };
      logGm(next, ctx, "妨害要求を受理", { playerId: req.playerId });
    } else if (req.type === "fist") {
      if (presentationLocked(next, nowMs(ctx))) throw Object.assign(new Error("演出中です。"), { code: "PRESENTING" });
      if (next.phase !== "fist") throw Object.assign(new Error("神拳受付中ではありません。"), { code: "PHASE" });
      if (next.roles[req.playerId] !== "doctor") throw Object.assign(new Error("神拳を実行できません。"), { code: "ROLE" });
      if (next.requests.fist) throw Object.assign(new Error("既に選択済みです。"), { code: "DUP" });
      next.requests.fist = { playerId: req.playerId, use: !!req.use };
      logGm(next, ctx, "神拳要求を受理", { playerId: req.playerId });
    } else if (req.type === "vote") {
      if (next.phase !== "vote" && next.phase !== "runoff") throw Object.assign(new Error("投票中ではありません。"), { code: "PHASE" });
      if (!next.lockedConfig.selfVoteAllowed && req.targetId === req.playerId) {
        throw Object.assign(new Error("自分には投票できません。"), { code: "SELF_VOTE" });
      }
      if (!next.voteCandidates.includes(req.targetId)) throw Object.assign(new Error("候補にいない相手です。"), { code: "BAD_TARGET" });
      const changed = !!next.ballots[req.playerId] && next.ballots[req.playerId] !== req.targetId;
      next.ballots[req.playerId] = req.targetId;
      logGm(next, ctx, changed ? "投票を変更" : "投票を受理", { voter: req.playerId, target: req.targetId });
    } else if (req.type === "overlayView") {
      const p = playerById(next, req.playerId);
      if (!p) throw Object.assign(new Error("参加者がいません。"), { code: "NO_PLAYER" });
      if (!next.overlayViews) next.overlayViews = {};
      next.overlayViews[req.playerId] = {
        rulebookOpen: !!req.rulebookOpen,
        page: Math.min(12, Math.max(1, Number(req.page) || 1))
      };
    } else {
      throw Object.assign(new Error("未知の要求です。"), { code: "UNKNOWN" });
    }
  } catch (err) {
    return { state, error: err.message, code: err.code };
  }
  return { state: bump(next, ctx) };
}

export function confirmPendingAbility(state, ctx = {}) {
  const next = clone(state);
  try {
    if (next.phase === "sabotage" && next.requests.sabotage) {
      const r = next.requests.sabotage;
      resolveSabotage(next, ctx, r.skip ? { skip: true } : { sabotageId: r.sabotageId, playerId: r.playerId });
    } else if (next.phase === "fist" && next.requests.fist) {
      resolveFist(next, ctx, next.requests.fist);
    } else {
      return { state, error: "確定できる要求がありません。", code: "NO_REQ" };
    }
  } catch (err) {
    return { state, error: err.message, code: err.code };
  }
  return { state: bump(next, ctx) };
}

function removePlayer(state, playerId) {
  state.players = state.players.filter((p) => p.id !== playerId);
  if (state.media) delete state.media[playerId];
  if (state.overlayPairs) {
    for (const pair of Object.values(state.overlayPairs)) {
      if (pair.playerId === playerId) pair.revoked = true;
    }
  }
}

function advancePastMissing(state, ctx) {
  const turnPhases = new Set(["sabotage", "formation", "play", "fist"]);
  if (!turnPhases.has(state.phase) || !state.order?.length) return;
  const before = state.turnIndex;
  while (state.turnIndex < state.order.length && !playerById(state, currentAttacker(state))) {
    const id = currentAttacker(state);
    if (state.history[state.round]?.cells[id] && !state.history[state.round].cells[id].status) {
      state.history[state.round].cells[id].status = "skipped";
    }
    if (state.turnIndex >= state.order.length - 1) {
      finishRound(state, ctx, "black");
      return;
    }
    state.turnIndex += 1;
  }
  if (state.turnIndex !== before && playerById(state, currentAttacker(state))) startTurnPrep(state, ctx);
}

export function addPlayer(state, player) {
  const next = clone(state);
  if (next.status !== "lobby") return { state, error: "開始後は参加できません。", code: "STARTED" };
  const name = String(player.name || "").trim();
  if (!name) return { state, error: "名前を入力してください。", code: "EMPTY_NAME" };
  if (next.players.length >= next.draftConfig.maxPlayers) return { state, error: "満員です。", code: "FULL" };
  if (next.players.some((p) => p.name === name)) return { state, error: "同じ名前は使えません。", code: "DUP_NAME" };
  if (next.players.some((p) => p.id === player.id)) return { state: next };
  next.players.push({
    id: player.id,
    uid: player.uid,
    name,
    icon: player.icon || "",
    ready: false,
    connected: true,
    sharing: "idle"
  });
  next.revision += 1;
  return { state: next };
}

const PRESENTATION_GM_ACTIONS = new Set([
  "startRound",
  "skipRoulette",
  "confirmRoulette",
  "resolveSabotageTimeout",
  "startPlay",
  "judge",
  "resolveFistTimeout",
  "beginDiscussion",
  "dealRoles",
  "rulesNav",
  "endDiscussion",
  "closeVote",
  "startRunoff",
  "nextGame"
]);

export function tick(state, ctx = {}) {
  const now = nowMs(ctx);
  if (presentationLocked(state, now)) return { state };
  if ((state.phase === "sabotage" || state.phase === "fist") && !state.timer && !state.paused) {
    const next = clone(state);
    const seconds = state.phase === "sabotage" ? state.lockedConfig.sabotageSec : state.lockedConfig.fistSec;
    setTimer(next, ctx, state.phase, seconds);
    return { state: bump(next, ctx) };
  }
  if (state.phase === "formation" && state.timer) {
    const next = clone(state);
    clearTimer(next);
    return { state: bump(next, ctx) };
  }
  if (!state.timer || state.paused || state.timer.paused) return { state };
  if (now < state.timer.endsAt) return { state };
  if (state.phase === "roulette") {
    if (state.roulette?.settled) return { state };
    return applyGm(state, { type: "afterRoulette" }, ctx);
  }
  if (state.phase === "sabotage") {
    if (state.requests.sabotage) return confirmPendingAbility(state, ctx);
    return applyGm(state, { type: "resolveSabotageTimeout" }, ctx);
  }
  if (state.phase === "fist") {
    if (state.requests.fist) return confirmPendingAbility(state, ctx);
    return applyGm(state, { type: "resolveFistTimeout" }, ctx);
  }
  if (state.phase === "discussion") return applyGm(state, { type: "endDiscussion" }, ctx);
  if (state.phase === "vote" || state.phase === "runoff") return applyGm(state, { type: "closeVote" }, ctx);
  return { state };
}

export function forceSabotage(state, payload, ctx) {
  const next = clone(state);
  try {
    if (presentationLocked(next, nowMs(ctx))) throw new Error("演出中です。");
    if (next.phase !== "sabotage") throw new Error("妨害受付中ではありません。");
    resolveSabotage(next, ctx, payload);
  } catch (err) {
    return { state, error: err.message };
  }
  return { state: bump(next, ctx) };
}

export function forceFist(state, payload, ctx) {
  const next = clone(state);
  try {
    if (presentationLocked(next, nowMs(ctx))) throw new Error("演出中です。");
    if (next.phase !== "fist") throw new Error("神拳受付中ではありません。");
    resolveFist(next, ctx, payload);
  } catch (err) {
    return { state, error: err.message };
  }
  return { state: bump(next, ctx) };
}

export { PHASES_WITH_TIMER, canOfferSabotage, canOfferFist, stageById, presentationLocked };
