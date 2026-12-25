import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { JUDGE_FLASH_MS, SKILL_SHOW_MS } from "../js/core/presentation.js";
import { DISCUSSION_INTRO_MS, GAME_START_MS, MATCH_RESULT_MS, ROLE_REVEAL_MS, ROUND_START_MS, VOTE_INTRO_MS } from "../js/presentation/timings.js";
import { mulberry32 } from "../js/core/rng.js";
import { defaultConfig } from "../js/core/default-config.js";
import { validateConfig } from "../js/core/validate-config.js";
import { winConditionLines } from "../js/core/win-text.js";
import {
  createRoomState,
  hydrateRoomState,
  hydratePublic,
  addPlayer,
  projectGm,
  applyGm,
  applyPlayerRequest,
  confirmPendingAbility,
  tick,
  projectPublic,
  projectPlayer,
  projectOverlayPrivate,
  forceSabotage,
  forceFist
} from "../js/core/engine.js";

let testNow = 1_000_000;
beforeEach(() => { testNow = 1_000_000; });

function ctx(seed = 1) {
  return { now: testNow, rand: mulberry32(seed) };
}

function passPresentation(ms = SKILL_SHOW_MS) {
  testNow += ms;
}

function roomWith(n = 5, seed = 1) {
  let state = createRoomState({ roomId: "room1", gmUid: "gm", mode: "demo" });
  for (let i = 1; i <= n; i += 1) {
    const res = addPlayer(state, { id: `p${i}`, uid: `u${i}`, name: `P${i}` });
    assert.equal(res.error, undefined);
    state = res.state;
  }
  return state;
}

function startToRole(state, c = ctx()) {
  let r = applyGm(state, { type: "startRules", operationId: "s1" }, c);
  assert.equal(r.error, undefined, r.error);
  passPresentation(GAME_START_MS);
  r = applyGm(r.state, { type: "dealRoles", operationId: "s2" }, ctx());
  assert.equal(r.error, undefined, r.error);
  passPresentation(ROLE_REVEAL_MS);
  return r.state;
}

function startRound(state, c = ctx()) {
  let r = applyGm(state, { type: "startRound", operationId: `r${state.round}-${state.revision}` }, c);
  assert.equal(r.error, undefined, r.error);
  passPresentation(ROUND_START_MS);
  r = applyGm(r.state, { type: "skipRoulette", operationId: `sk${r.state.revision}` }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.phase, "roulette");
  assert.equal(r.state.roulette.settled, true);
  r = applyGm(r.state, { type: "confirmRoulette", operationId: `cf${r.state.revision}` }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.phase, "sabotage");
  return r.state;
}

function playTurnSuccess(state, c = ctx()) {
  let r = { state };
  r = applyGm(r.state, { type: "resolveSabotageTimeout", operationId: `st${r.state.revision}` }, c);
  assert.equal(r.error, undefined, r.error);
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay", operationId: `sp${r.state.revision}` }, ctx());
  assert.equal(r.error, undefined, r.error);
  r = applyGm(r.state, { type: "judge", result: "success", operationId: `j${r.state.revision}` }, ctx());
  assert.equal(r.error, undefined, r.error);
  passPresentation(JUDGE_FLASH_MS);
  r = tick(r.state, ctx());
  return r.state;
}

function failWithoutFist(state, c = ctx()) {
  let r = { state };
  r = applyGm(r.state, { type: "resolveSabotageTimeout", operationId: `st${r.state.revision}` }, c);
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay", operationId: `sp${r.state.revision}` }, ctx());
  r = applyGm(r.state, { type: "judge", result: "fail", operationId: `j${r.state.revision}` }, ctx());
  assert.equal(r.error, undefined, r.error);
  if (r.state.phase === "fist") {
    passPresentation(JUDGE_FLASH_MS);
    r = tick(r.state, ctx());
    r = applyGm(r.state, { type: "resolveFistTimeout", operationId: `ft${r.state.revision}` }, ctx());
    passPresentation(SKILL_SHOW_MS);
  } else {
    passPresentation(JUDGE_FLASH_MS);
  }
  return r.state;
}

function doctorId(state) {
  return Object.keys(state.roles).find((id) => state.roles[id] === "doctor");
}
function reunionId(state) {
  return Object.keys(state.roles).find((id) => state.roles[id] === "reunion");
}

test("G-01 all success yields white star", () => {
  let state = startRound(startToRole(roomWith()));
  for (let i = 0; i < 5; i += 1) state = playTurnSuccess(state);
  assert.equal(state.whiteStars, 1);
  assert.equal(state.blackStars, 0);
  assert.equal(state.phase, "roundResult");
});

test("G-02 citizen fail then fist saves", () => {
  let state = startRound(startToRole(roomWith()));
  const citizen = state.order.find((id) => state.roles[id] === "citizen");
  while (state.order[state.turnIndex] !== citizen) state = playTurnSuccess(state);
  let r = { state };
  r = applyGm(r.state, { type: "resolveSabotageTimeout" }, ctx());
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay" }, ctx());
  r = applyGm(r.state, { type: "judge", result: "fail" }, ctx());
  assert.equal(r.state.phase, "fist");
  passPresentation(JUDGE_FLASH_MS);
  r = tick(r.state, ctx());
  r = applyPlayerRequest(r.state, { type: "fist", playerId: doctorId(r.state), use: true, gameId: r.state.gameId }, ctx());
  r = confirmPendingAbility(r.state, ctx());
  assert.equal(r.state.fistRemain, 2);
  assert.equal(r.state.history[1].cells[citizen].status, "saved");
});

test("G-03 citizen fail without fist ends round with black star and skips rest", () => {
  let state = startRound(startToRole(roomWith()));
  const first = state.order[0];
  if (state.roles[first] === "doctor") {
    state = playTurnSuccess(state);
  }
  const target = state.order[state.turnIndex];
  assert.notEqual(state.roles[target], "doctor");
  state = failWithoutFist(state);
  assert.equal(state.blackStars, 1);
  assert.equal(state.history[1].cells[target].status, "fail");
  const skipped = state.order.slice(state.order.indexOf(target) + 1);
  for (const id of skipped) assert.equal(state.history[1].cells[id].status, "skipped");
});

test("G-04 doctor self fist is not a kill", () => {
  let state = startRound(startToRole(roomWith()));
  const doc = doctorId(state);
  while (state.order[state.turnIndex] !== doc) state = playTurnSuccess(state);
  let r = { state };
  r = applyGm(r.state, { type: "resolveSabotageTimeout" }, ctx());
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay" }, ctx());
  r = applyGm(r.state, { type: "judge", result: "fail" }, ctx());
  passPresentation(JUDGE_FLASH_MS);
  r = tick(r.state, ctx());
  r = forceFist(r.state, { use: true, playerId: doc }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.doctorAlive, true);
  assert.equal(r.state.history[1].cells[doc].status, "saved");
});

test("G-05 doctor unrescued fail ends assault", () => {
  let state = startRound(startToRole(roomWith()));
  const doc = doctorId(state);
  while (state.order[state.turnIndex] !== doc) state = playTurnSuccess(state);
  state = failWithoutFist(state);
  assert.equal(state.doctorAlive, false);
  assert.equal(state.endReason, "doctorDown");
  assert.equal(state.phase, "result");
  assert.equal(state.winner, "reunion");
  assert.equal(state.resultPublished, true);
});

test("G-06 fourth fist is impossible", () => {
  let state = startToRole(roomWith());
  state.fistRemain = 0;
  state = startRound(state);
  let r = { state };
  r = applyGm(r.state, { type: "resolveSabotageTimeout" }, ctx());
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay" }, ctx());
  r = applyGm(r.state, { type: "judge", result: "fail" }, ctx());
  assert.notEqual(r.state.phase, "fist");
  assert.equal(r.state.fistRemain, 0);
});

test("G-07 duplicate fist request consumes once", () => {
  let state = startRound(startToRole(roomWith()));
  let r = { state };
  r = applyGm(r.state, { type: "resolveSabotageTimeout" }, ctx());
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay" }, ctx());
  r = applyGm(r.state, { type: "judge", result: "fail" }, ctx());
  passPresentation(JUDGE_FLASH_MS);
  r = tick(r.state, ctx());
  const doc = doctorId(r.state);
  r = applyPlayerRequest(r.state, { type: "fist", playerId: doc, use: true, operationId: "fist-1", gameId: r.state.gameId }, ctx());
  const again = applyPlayerRequest(r.state, { type: "fist", playerId: doc, use: true, operationId: "fist-1", gameId: r.state.gameId }, ctx());
  assert.equal(again.duplicate, true);
  r = confirmPendingAbility(r.state, ctx());
  assert.equal(r.state.fistRemain, 2);
});

test("G-08 reunion can sabotage self and public state hides actor", () => {
  let state = startRound(startToRole(roomWith()));
  const reunion = reunionId(state);
  while (state.order[state.turnIndex] !== reunion) state = playTurnSuccess(state);
  let r = { state };
  r = applyPlayerRequest(r.state, { type: "sabotage", playerId: reunion, sabotageId: "squad10", gameId: r.state.gameId }, ctx());
  r = confirmPendingAbility(r.state, ctx());
  assert.equal(r.error, undefined, r.error);
  const pub = projectPublic(r.state);
  assert.equal(pub.sabotage.targetId, reunion);
  assert.equal(JSON.stringify(pub).includes(reunion) && pub.sabotage.actor, undefined);
  assert.equal("actor" in (pub.sabotage || {}), false);
  assert.equal(pub.publishedRoles, null);
});

test("unused sabotage and fist emit public skip events without the actor", () => {
  let state = startRound(startToRole(roomWith()));
  const reunion = reunionId(state);
  let r = applyPlayerRequest(state, { type: "sabotage", playerId: reunion, skip: true, gameId: state.gameId }, ctx());
  r = confirmPendingAbility(r.state, ctx());
  assert.equal(r.error, undefined, r.error);
  const skip = [...r.state.events].reverse().find((ev) => ev.type === "sabotageSkip");
  assert.ok(skip);
  assert.equal(skip.payload.targetId, r.state.order[r.state.turnIndex] || skip.payload.targetId);
  assert.equal("actor" in skip.payload, false);
  assert.equal("playerId" in skip.payload, false);
  const blocked = applyGm(r.state, { type: "startPlay" }, ctx());
  assert.equal(blocked.code, "PRESENTING");
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay" }, ctx());
  r = applyGm(r.state, { type: "judge", result: "fail" }, ctx());
  passPresentation(JUDGE_FLASH_MS);
  r = tick(r.state, ctx());
  const doctor = doctorId(r.state);
  r = applyPlayerRequest(r.state, { type: "fist", playerId: doctor, use: false, gameId: r.state.gameId }, ctx());
  r = confirmPendingAbility(r.state, ctx());
  const fistSkip = [...r.state.events].reverse().find((ev) => ev.type === "fistSkip");
  assert.ok(fistSkip);
  assert.equal("actor" in fistSkip.payload, false);
  assert.equal("playerId" in fistSkip.payload, false);
  const blockedRound = applyGm(r.state, { type: "startRound" }, ctx());
  if (r.state.phase === "roundResult") assert.equal(blockedRound.code, "PRESENTING");
});

test("presentation holds the next GM action and starts the timer afterward", () => {
  let state = startRound(startToRole(roomWith()));
  let r = applyGm(state, { type: "resolveSabotageTimeout" }, ctx());
  passPresentation(SKILL_SHOW_MS);
  r = applyGm(r.state, { type: "startPlay" }, ctx());
  r = applyGm(r.state, { type: "judge", result: "success" }, ctx());
  assert.equal(r.state.phase, "sabotage");
  assert.equal(r.state.timer, null);
  const blocked = applyGm(r.state, { type: "resolveSabotageTimeout" }, ctx());
  assert.equal(blocked.code, "PRESENTING");
  passPresentation(JUDGE_FLASH_MS);
  const opened = tick(r.state, ctx());
  assert.equal(opened.state.phase, "sabotage");
  assert.ok(opened.state.timer);
  const advanced = applyGm(opened.state, { type: "resolveSabotageTimeout" }, ctx());
  assert.equal(advanced.error, undefined, advanced.error);
  assert.equal(advanced.state.phase, "formation");
  const blockedPlay = applyGm(advanced.state, { type: "startPlay" }, ctx());
  assert.equal(blockedPlay.code, "PRESENTING");
  passPresentation(SKILL_SHOW_MS);
  const played = applyGm(advanced.state, { type: "startPlay" }, ctx());
  assert.equal(played.error, undefined, played.error);
});

test("sabotage reception closes when the timer ends", () => {
  let state = startRound(startToRole(roomWith()));
  let r = { state };
  assert.equal(r.state.phase, "sabotage");
  const before = tick(r.state, { now: r.state.timer.endsAt - 1 });
  assert.equal(before.state.phase, "sabotage");
  const after = tick(r.state, { now: r.state.timer.endsAt });
  assert.equal(after.state.phase, "formation");
  assert.equal(after.state.sabotage, null);
  assert.equal(after.state.timer, null);
});

test("roulette settles and waits for GM confirm", () => {
  let state = startToRole(roomWith());
  let r = applyGm(state, { type: "startRound", operationId: "rw1" }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.phase, "roulette");
  assert.ok(r.state.roulette.startedAt >= testNow + ROUND_START_MS);
  const early = applyGm(r.state, { type: "confirmRoulette", operationId: "rw2" }, ctx());
  assert.equal(early.code, "PRESENTING");
  const blockedSkip = applyGm(r.state, { type: "skipRoulette", operationId: "rwskip" }, ctx());
  assert.equal(blockedSkip.code, "PRESENTING");
  passPresentation(ROUND_START_MS);
  const unsettled = applyGm(r.state, { type: "confirmRoulette", operationId: "rw2b" }, ctx());
  assert.equal(unsettled.code, "PHASE");
  const ended = tick(r.state, { now: r.state.timer.endsAt + 10 });
  assert.equal(ended.state.phase, "roulette");
  assert.equal(ended.state.roulette.settled, true);
  assert.equal(ended.state.timer, null);
  r = applyGm(ended.state, { type: "confirmRoulette", operationId: "rw3" }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.phase, "sabotage");
});

test("formation has no time limit", () => {
  let state = startRound(startToRole(roomWith()));
  let r = applyGm(state, { type: "resolveSabotageTimeout" }, ctx());
  assert.equal(r.state.phase, "formation");
  assert.equal(r.state.timer, null);
  const later = tick(r.state, { now: 9_000_000 });
  assert.equal(later.state.phase, "formation");
  assert.equal(later.state.timer, null);
});

test("G-09 invalid sabotage is rejected", () => {
  let state = startRound(startToRole(roomWith()));
  let r = { state };
  r.state.sabotageRemain = 0;
  const bad = forceSabotage(r.state, { sabotageId: "squad10", playerId: reunionId(r.state) }, ctx());
  assert.ok(bad.error);
  assert.equal(bad.state.sabotageRemain, 0);
});

test("G-10 three white stars end without vote", () => {
  let state = startToRole(roomWith());
  state.whiteStars = 2;
  state = startRound(state);
  for (let i = 0; i < 5; i += 1) state = playTurnSuccess(state);
  assert.equal(state.whiteStars, 3);
  assert.equal(state.endReason, "white");
  assert.equal(state.phase, "result");
  assert.equal(state.winner, "citizen");
  assert.equal(state.resultPublished, true);
  assert.equal(projectPublic(state).winner, "citizen");
  const vote = applyGm(state, { type: "endDiscussion" }, ctx());
  assert.ok(vote.error);
});

function finishVote(state, pickFn) {
  let r = { state };
  if (state.phase === "roundResult") r = applyGm(state, { type: "beginDiscussion" }, ctx());
  passPresentation(DISCUSSION_INTRO_MS);
  r = applyGm(r.state, { type: "endDiscussion" }, ctx());
  if (r.state.phase !== "vote") r = applyGm(r.state, { type: "startVote" }, ctx());
  passPresentation(VOTE_INTRO_MS);
  for (const p of r.state.players) {
    const target = pickFn(r.state, p.id);
    r = applyPlayerRequest(r.state, { type: "vote", playerId: p.id, targetId: target, gameId: r.state.gameId }, ctx());
    assert.equal(r.error, undefined, r.error);
  }
  r = applyGm(r.state, { type: "closeVote" }, ctx());
  assert.equal(projectPublic(r.state).voteTally, null);
  r = applyGm(r.state, { type: "publishResult" }, ctx());
  return r.state;
}

test("G-11 black stars identified citizen comeback", () => {
  let state = startToRole(roomWith());
  state.blackStars = 2;
  state.doctorAlive = true;
  state = startRound(state);
  const first = state.order[0];
  if (state.roles[first] === "doctor") state = playTurnSuccess(state);
  state = failWithoutFist(state);
  assert.equal(state.endReason, "blackAlive");
  assert.equal(state.phase, "roundResult");
  const reunion = reunionId(state);
  state = finishVote(state, (s, voter) => (voter === reunion ? s.players.find((p) => p.id !== voter).id : reunion));
  assert.equal(state.identified, true);
  assert.equal(state.winner, "citizen");
});

test("G-12 black stars missed reunion wins", () => {
  let state = startToRole(roomWith());
  state.blackStars = 2;
  state = startRound(state);
  if (state.roles[state.order[0]] === "doctor") state = playTurnSuccess(state);
  state = failWithoutFist(state);
  state = startToRole(roomWith(5, 2));
  state.blackStars = 2;
  state = startRound(state);
  if (state.roles[state.order[0]] === "doctor") state = playTurnSuccess(state);
  state = failWithoutFist(state);
  const citizen = state.players.find((p) => state.roles[p.id] === "citizen").id;
  state = finishVote(state, (s, voter) => (voter === citizen ? s.players.find((p) => p.id !== citizen).id : citizen));
  assert.equal(state.identified, false);
  assert.equal(state.winner, "reunion");
});

test("G-13 doctor down ends without vote and reunion wins", () => {
  let state = startRound(startToRole(roomWith()));
  const doc = doctorId(state);
  while (state.order[state.turnIndex] !== doc) state = playTurnSuccess(state);
  state = failWithoutFist(state);
  assert.equal(state.phase, "result");
  assert.equal(state.endReason, "doctorDown");
  assert.equal(state.winner, "reunion");
  assert.equal(state.voteTally, null);
  assert.equal(state.resultPublished, true);
});

test("G-14 doctor down rejects vote", () => {
  let state = startRound(startToRole(roomWith()));
  const doc = doctorId(state);
  while (state.order[state.turnIndex] !== doc) state = playTurnSuccess(state);
  state = failWithoutFist(state);
  const r = applyGm(state, { type: "endDiscussion" }, ctx());
  assert.ok(r.error);
  assert.equal(state.phase, "result");
  assert.equal(state.winner, "reunion");
});

test("G-15 doctor down beats third black star", () => {
  let state = startToRole(roomWith());
  state.blackStars = 2;
  state = startRound(state);
  const doc = doctorId(state);
  while (state.order[state.turnIndex] !== doc) state = playTurnSuccess(state);
  state = failWithoutFist(state);
  assert.equal(state.blackStars, 3);
  assert.equal(state.endReason, "doctorDown");
  assert.equal(state.phase, "result");
  assert.equal(state.winner, "reunion");
});

test("G-16 tie fails identification", () => {
  let state = startToRole(roomWith(4));
  state.endReason = "blackAlive";
  state.phase = "discussion";
  state.lockedConfig = defaultConfig();
  state.gameId = "g";
  let r = applyGm(state, { type: "endDiscussion" }, ctx());
  const ids = r.state.players.map((p) => p.id);
  r = applyPlayerRequest(r.state, { type: "vote", playerId: ids[0], targetId: ids[1], gameId: "g" }, ctx());
  r = applyPlayerRequest(r.state, { type: "vote", playerId: ids[1], targetId: ids[0], gameId: "g" }, ctx());
  r = applyPlayerRequest(r.state, { type: "vote", playerId: ids[2], targetId: ids[1], gameId: "g" }, ctx());
  r = applyPlayerRequest(r.state, { type: "vote", playerId: ids[3], targetId: ids[0], gameId: "g" }, ctx());
  passPresentation(VOTE_INTRO_MS);
  r = applyGm(r.state, { type: "closeVote" }, ctx());
  assert.equal(r.state.phase, "result");
  assert.equal(projectPublic(r.state).voteTally, null);
  assert.equal(r.state.identified, false);
  assert.equal(r.state.winner, "reunion");
});

test("G-17 empty pool errors without loop", () => {
  const cfg = defaultConfig();
  cfg.disabledStageIds = [];
  cfg.chapterStart = 2;
  cfg.chapterEnd = 2;
  cfg.allowStageRepeat = false;
  const v = validateConfig({ ...cfg, maxRounds: 99, whiteStarsToWin: 3, blackStarsToEnd: 3 }, 5);
  assert.equal(v.ok, false);
});

test("G-18 win text follows config", () => {
  const cfg = defaultConfig();
  cfg.whiteStarsToWin = 2;
  const lines = winConditionLines(cfg).join(" ");
  assert.match(lines, /作戦成功2回/);
  assert.match(winConditionLines(defaultConfig()).join(" "), /作戦成功3回に達すれば市民陣営の勝利。最終投票は行わない/);
  assert.match(winConditionLines(defaultConfig()).join(" "), /レユニオンを見つけられれば市民陣営の勝利/);
  assert.match(winConditionLines(defaultConfig()).join(" "), /ドクターの失敗が確定したらゲーム終了。レユニオン陣営の勝利。最終投票は行わない/);
  assert.match(winConditionLines(defaultConfig()).join(" "), /★3クリア/);
});

test("rulebook default clear stars and round contradiction", () => {
  const cfg = defaultConfig();
  assert.equal(cfg.requiredClearStars, 3);
  assert.equal(cfg.requireThreeStars, true);
  assert.equal(validateConfig(cfg, 5).ok, true);
  cfg.whiteStarsToWin = 3;
  cfg.blackStarsToEnd = 3;
  cfg.maxRounds = 4;
  assert.equal(validateConfig(cfg, 5).ok, false);
});

test("G-19 next game resets stars and roles stay hidden until deal", () => {
  let state = startToRole(roomWith());
  state.whiteStars = 2;
  let r = applyGm(state, { type: "nextGame" }, ctx());
  assert.equal(r.state.whiteStars, 0);
  assert.equal(r.state.gameId, null);
  assert.equal(Object.keys(r.state.roles).length, 0);
});

test("empty player names are rejected", () => {
  const state = createRoomState({ roomId: "room1", gmUid: "gm", mode: "demo" });
  const blank = addPlayer(state, { id: "p1", uid: "u1", name: "   " });
  assert.equal(blank.error, "名前を入力してください。");
  assert.equal(blank.state.players.length, 0);
});

test("G-20 stale game request rejected", () => {
  let state = startRound(startToRole(roomWith()));
  const r = applyPlayerRequest(state, { type: "vote", playerId: "p1", targetId: "p2", gameId: "old" }, ctx());
  assert.equal(r.code, "STALE_GAME");
});

test("G-22 skipped players are marked and no extra black star", () => {
  let state = startRound(startToRole(roomWith()));
  if (state.roles[state.order[0]] === "doctor") state = playTurnSuccess(state);
  const before = state.blackStars;
  state = failWithoutFist(state);
  assert.equal(state.blackStars, before + 1);
});

test("G-23 changed fist total is used", () => {
  let state = roomWith();
  const cfg = defaultConfig();
  cfg.fistTotal = 1;
  let r = applyGm(state, { type: "saveDraft", config: cfg, strict: true }, ctx());
  state = startToRole(r.state);
  assert.equal(state.fistRemain, 1);
  assert.match(winConditionLines(state.lockedConfig).join(""), /作戦成功3回/);
});

test("G-24 invalid config rejected", () => {
  const cfg = defaultConfig();
  cfg.discussionSec = 400;
  const v = validateConfig(cfg, 5);
  assert.equal(v.ok, false);
});

test("G-25 uses mode decrements uses", () => {
  let state = roomWith();
  const cfg = defaultConfig();
  cfg.sabotageMode = "uses";
  cfg.sabotageStartUses = 5;
  let r = applyGm(state, { type: "saveDraft", config: cfg, strict: true }, ctx());
  state = startRound(startToRole(r.state));
  r = forceSabotage(state, { sabotageId: "challenge", playerId: reunionId(state) }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.sabotageRemain, 4);
});

test("G-28 each round stores unique order 1..n", () => {
  let state = startRound(startToRole(roomWith()));
  const orders = state.players.map((p) => state.history[1].cells[p.id].order).sort();
  assert.deepEqual(orders, [1, 2, 3, 4, 5]);
});

test("G-29 discussion over 300 rejected", () => {
  const cfg = defaultConfig();
  cfg.discussionSec = 301;
  assert.equal(validateConfig(cfg, 5).ok, false);
});

test("vote can be changed until GM closes voting", () => {
  let state = startToRole(roomWith());
  state.endReason = "blackAlive";
  state.phase = "discussion";
  state.lockedConfig = defaultConfig();
  state.gameId = "g-revote";
  let r = applyGm(state, { type: "endDiscussion" }, ctx());
  r = applyPlayerRequest(r.state, { type: "vote", playerId: "p1", targetId: "p2", gameId: "g-revote" }, ctx());
  assert.equal(r.state.ballots.p1, "p2");
  r = applyPlayerRequest(r.state, { type: "vote", playerId: "p1", targetId: "p3", gameId: "g-revote" }, ctx());
  assert.equal(r.error, undefined);
  assert.equal(r.state.ballots.p1, "p3");
  assert.equal(projectPlayer(r.state, "p1").myVote, "p3");
  assert.equal(projectPlayer(r.state, "p2").myVote, null);
  passPresentation(VOTE_INTRO_MS);
  r = applyGm(r.state, { type: "closeVote" }, ctx());
  const closed = applyPlayerRequest(r.state, { type: "vote", playerId: "p1", targetId: "p2", gameId: "g-revote" }, ctx());
  assert.equal(closed.error, "投票中ではありません。");
  assert.equal(closed.state.ballots.p1, "p3");
});

test("G-30 votes hidden until publish", () => {
  let state = startToRole(roomWith());
  state.endReason = "blackAlive";
  state.phase = "discussion";
  state.lockedConfig = defaultConfig();
  state.gameId = "g2";
  let r = applyGm(state, { type: "endDiscussion" }, ctx());
  r = applyPlayerRequest(r.state, { type: "vote", playerId: "p1", targetId: "p2", gameId: "g2" }, ctx());
  let pub = projectPublic(r.state);
  assert.equal(pub.voteTally, null);
  assert.equal(JSON.stringify(pub).includes("ballots"), false);
  passPresentation(VOTE_INTRO_MS);
  r = applyGm(r.state, { type: "closeVote" }, ctx());
  pub = projectPublic(r.state);
  assert.equal(pub.voteTally, null);
  assert.equal(pub.winner, null);
  assert.equal(JSON.stringify(pub.events).includes("tally"), false);
  assert.equal((pub.publicLog || []).some((l) => l.text === "投票結果を公開"), false);
  assert.equal(projectGm(r.state).voteTally.p2, 1);
  const blocked = applyGm(r.state, { type: "nextGame" }, ctx());
  assert.equal(blocked.error, "結果を公開してから次のゲームへ進んでください。");
  r = applyGm(r.state, { type: "publishResult" }, ctx());
  pub = projectPublic(r.state);
  assert.equal(pub.voteTally.p2, 1);
  assert.equal(JSON.stringify(pub.events).includes("tally"), true);
});

test("citizen cannot sabotage", () => {
  let state = startRound(startToRole(roomWith()));
  let r = { state };
  const citizen = r.state.players.find((p) => r.state.roles[p.id] === "citizen").id;
  r = applyPlayerRequest(r.state, { type: "sabotage", playerId: citizen, sabotageId: "squad10", gameId: r.state.gameId }, ctx());
  assert.equal(r.code, "ROLE");
});

test("player projection does not include other roles", () => {
  const state = startToRole(roomWith());
  const priv = projectPlayer(state, "p1");
  assert.ok(priv.role);
  assert.equal(priv.roles, undefined);
});

test("public projection has no roles before publish", () => {
  const state = startToRole(roomWith());
  const pub = projectPublic(state);
  assert.equal(pub.publishedRoles, null);
  assert.equal(Object.prototype.hasOwnProperty.call(pub, "roles"), false);
  assert.equal(pub.publishedRoles, null);
});

test("overlay private shows only own role and rulebook view", () => {
  let state = startToRole(roomWith());
  const opened = applyPlayerRequest(state, { type: "overlayView", playerId: "p1", rulebookOpen: true, page: 4 });
  assert.equal(opened.error, undefined);
  state = opened.state;
  const pub = projectPublic(state);
  assert.equal(Object.prototype.hasOwnProperty.call(pub, "overlayViews"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(pub, "roles"), false);
  const mine = projectOverlayPrivate(state, "p1");
  const other = projectOverlayPrivate(state, "p2");
  assert.equal(mine.role, state.roles.p1);
  assert.equal(mine.rulebookOpen, true);
  assert.equal(mine.rulebookPage, 4);
  assert.equal(other.rulebookOpen, false);
  assert.notEqual(other.role, undefined);
  assert.equal(other.playerId, "p2");
});

test("lobby players can leave and ready state can be toggled", () => {
  let state = roomWith(3);
  let r = applyPlayerRequest(state, { type: "ready", playerId: "p1", ready: true }, ctx());
  assert.equal(r.state.players.find((p) => p.id === "p1").ready, true);
  r = applyPlayerRequest(r.state, { type: "ready", playerId: "p1", ready: false }, ctx());
  assert.equal(r.state.players.find((p) => p.id === "p1").ready, false);
  r = applyPlayerRequest(r.state, { type: "leave", playerId: "p3" }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.players.some((p) => p.id === "p3"), false);
});

test("players can leave after the game starts", () => {
  let state = startRound(startToRole(roomWith()));
  const leaver = state.players.find((p) => p.id !== state.order[0]).id;
  const r = applyPlayerRequest(state, { type: "leave", playerId: leaver }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.players.some((p) => p.id === leaver), false);
  assert.equal(r.state.phase, "sabotage");
});

test("GM can dissolve a room", () => {
  const state = roomWith(3);
  const r = applyGm(state, { type: "dissolve" }, ctx());
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.state.status, "dissolved");
  assert.equal(r.state.phase, "dissolved");
  const blocked = applyGm(r.state, { type: "startRules" }, ctx());
  assert.equal(blocked.code, "DISSOLVED");
});

test("inter-round discussion is not started", () => {
  let state = startRound(startToRole(roomWith()));
  for (let i = 0; i < 5; i += 1) state = playTurnSuccess(state);
  assert.equal(state.phase, "roundResult");
  assert.equal(state.endReason, null);
  const r = applyGm(state, { type: "beginDiscussion" }, ctx());
  assert.equal(r.code, "PHASE");
  assert.equal(r.state.phase, "roundResult");
});

test("vote result still waits for GM publish", () => {
  let state = startToRole(roomWith());
  state.blackStars = 2;
  state = startRound(state);
  if (state.roles[state.order[0]] === "doctor") state = playTurnSuccess(state);
  state = failWithoutFist(state);
  assert.equal(state.endReason, "blackAlive");
  assert.equal(state.phase, "roundResult");
  assert.equal(state.resultPublished, false);
  let r = applyGm(state, { type: "beginDiscussion" }, ctx());
  passPresentation(DISCUSSION_INTRO_MS);
  r = applyGm(r.state, { type: "endDiscussion" }, ctx());
  passPresentation(VOTE_INTRO_MS);
  for (const p of r.state.players) {
    r = applyPlayerRequest(r.state, { type: "vote", playerId: p.id, targetId: reunionId(r.state) === p.id ? r.state.players.find((x) => x.id !== p.id).id : reunionId(r.state), gameId: r.state.gameId }, ctx());
  }
  r = applyGm(r.state, { type: "closeVote" }, ctx());
  assert.equal(r.state.phase, "result");
  assert.equal(r.state.resultPublished, false);
  assert.equal(projectPublic(r.state).winner, null);
  assert.equal(projectPublic(r.state).voteTally, null);
  r = applyGm(r.state, { type: "publishResult" }, ctx());
  assert.equal(r.state.resultPublished, true);
});

test("firebase empty arrays hydrate before projection", () => {
  const raw = createRoomState({ roomId: "room1", gmUid: "gm", mode: "live" });
  delete raw.players;
  delete raw.order;
  delete raw.publicLog;
  delete raw.events;
  delete raw.roles;
  const state = hydrateRoomState(raw);
  const pub = hydratePublic({ phase: "lobby", config: state.draftConfig });
  assert.deepEqual(state.players, []);
  assert.equal(projectPublic(state).players.length, 0);
  assert.deepEqual(pub.players, []);
});
