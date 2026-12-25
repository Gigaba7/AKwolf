import test from "node:test";
import assert from "node:assert/strict";
import { defaultConfig } from "../js/core/default-config.js";
import { createRoomState, addPlayer, applyGm, projectPublic, projectPlayer, projectOverlayPrivate } from "../js/core/engine.js";
import { resolvePresentationCue } from "../js/presentation/event-model.js";
import { getTheme, listThemes } from "../js/presentation/registry.js";
import { GAME_START_MS, MATCH_RESULT_MS, ROLE_NAME_AT_MS, normalizeThemeId } from "../js/presentation/timings.js";
import { matchResultWindow, presentationLocked, tallyRevealMs } from "../js/core/presentation.js";
import { SKILL_SKIP_MS } from "../js/core/presentation.js";
import { typedText, graphemes } from "../js/presentation/typewriter.js";
import { geometricTheme } from "../js/presentation/themes/geometric.js";
import { resultTickerLabel, winnerLabel } from "../js/ui/overlay-view.js";

function roomWith(n = 3) {
  let state = createRoomState({ roomId: "room1", gmUid: "gm", mode: "demo" });
  for (let i = 1; i <= n; i += 1) {
    const res = addPlayer(state, { id: `p${i}`, uid: `u${i}`, name: `P${i}` });
    state = res.state;
  }
  return state;
}

test("unknown presentation theme falls back to classic", () => {
  assert.equal(normalizeThemeId("nope"), "classic");
  assert.equal(defaultConfig().presentationThemeId, "classic");
  assert.equal(listThemes().length, 2);
  assert.equal(getTheme("missing").id, "classic");
});

test("theme snapshots at start and role deal stays private", () => {
  let state = roomWith();
  state.draftConfig.presentationThemeId = "geometric";
  let r = applyGm(state, { type: "startRules", operationId: "s1" }, { now: 1000 });
  assert.equal(r.state.lockedConfig.presentationThemeId, "geometric");
  r = applyGm(r.state, { type: "dealRoles", operationId: "s2" }, { now: 1000 + GAME_START_MS });
  const pub = projectPublic(r.state);
  assert.equal(pub.config.presentationThemeId, "geometric");
  assert.equal(pub.events.some((ev) => ev.type === "roleDeal"), true);
  assert.equal(pub.publishedRoles, null);
  assert.equal("roles" in pub, false);
  assert.equal(JSON.stringify(pub.events).includes("p1"), false);
  const overlayCue = resolvePresentationCue({ pub, priv: null, videoMode: "overlay", now: 1500 + GAME_START_MS });
  assert.equal(overlayCue.kind, "role_reveal_public");
  assert.equal(overlayCue.title, "");
  assert.equal(JSON.stringify(overlayCue).includes("ドクター") || JSON.stringify(overlayCue).includes("レユニオン"), false);
  const player = projectPlayer(r.state, "p1");
  const selfCue = resolvePresentationCue({ pub, priv: player, videoMode: "player", now: 3500 + GAME_START_MS });
  assert.equal(selfCue.kind, "role_reveal_self");
  assert.ok(selfCue.title);
  assert.equal(projectPublic(r.state).publishedRoles, null);
  assert.equal(projectOverlayPrivate(r.state, "p1").role != null, true);
});

test("playing cannot change the locked presentation theme", () => {
  let state = roomWith();
  state.draftConfig.presentationThemeId = "classic";
  let r = applyGm(state, { type: "startRules", operationId: "s1" }, { now: 1000 });
  r = applyGm(r.state, { type: "saveNextDraft", config: { ...defaultConfig(), presentationThemeId: "geometric" } }, { now: 1100 });
  assert.equal(r.state.nextDraft.presentationThemeId, "classic");
  assert.equal(projectPublic(r.state).config.presentationThemeId, "classic");
});

test("typewriter reveals graphemes and geometric banners keep required labels", () => {
  assert.deepEqual(graphemes("あなたの役職は……").slice(0, 2), ["あ", "な"]);
  assert.equal(typedText("あなたの役職は……", 0), "");
  assert.ok(typedText("あなたの役職は……", 800).length > 0);
  const html = geometricTheme.renderBanner({ english: "INTERFERENCE", title: "妨害発動", accent: "#ED626A" });
  assert.match(html, /INTERFERENCE/);
  assert.match(html, /妨害発動/);
  assert.match(html, /#ED626A/);
  assert.match(html, /viewBox="0 0 360 95"/);
  assert.match(html, /geo-panel-left/);
  assert.match(html, /geo-panel-right/);
  assert.match(html, /geo-edge-left/);
  assert.match(html, /geo-line/);
});

test("role reveal shows the dealt role after the prelude", () => {
  let state = roomWith();
  let r = applyGm(state, { type: "startRules", operationId: "s1" }, { now: 1000 });
  r = applyGm(r.state, { type: "dealRoles", operationId: "s2" }, { now: 1000 + GAME_START_MS });
  const pub = projectPublic(r.state);
  const player = projectPlayer(r.state, "p1");
  const before = resolvePresentationCue({ pub, priv: player, videoMode: "player", now: 1000 + GAME_START_MS + ROLE_NAME_AT_MS - 1 });
  assert.equal(before.title, "");
  assert.ok(before.typed.includes("あなたの役職は"));
  const after = resolvePresentationCue({ pub, priv: player, videoMode: "player", now: 1000 + GAME_START_MS + ROLE_NAME_AT_MS });
  assert.ok(after.title);
  assert.ok(after.sub);
  assert.ok(after.lead);
  assert.equal(after.lines.length, 2);
  assert.equal(after.typed, "");
});

test("ticker does not name the winner before the victory presentation ends", () => {
  const pub = { winner: "citizen", events: [{ id: "res", type: "result", t: 1000, payload: {} }] };
  assert.equal(resultTickerLabel(pub, 1000 + MATCH_RESULT_MS - 1), "結果発表");
  assert.equal(resultTickerLabel(pub, 1000 + MATCH_RESULT_MS), winnerLabel("citizen"));
});

test("victory presentation waits for skill effects and holds the result screen", () => {
  const pub = {
    phase: "result",
    resultPublished: true,
    winner: "reunion",
    endReason: "doctorDown",
    identified: false,
    config: { presentationThemeId: "classic" },
    events: [
      { id: "fail", type: "clearFail", t: 1000, payload: { playerId: "p1" } },
      { id: "skip", type: "fistSkip", t: 2000, payload: { targetId: "p1" } },
      { id: "res", type: "result", t: 2000, payload: { winner: "reunion" } }
    ]
  };
  const window = matchResultWindow(pub);
  assert.equal(window.start, 2000 + SKILL_SKIP_MS);
  assert.equal(resolvePresentationCue({ pub, priv: null, videoMode: "overlay", now: 2000 + SKILL_SKIP_MS - 1 }), null);
  const cue = resolvePresentationCue({ pub, priv: null, videoMode: "overlay", now: window.start + 1600 });
  assert.equal(cue.kind, "match_result");
  assert.equal(cue.title, "レユニオン陣営 勝利");
  assert.equal(presentationLocked(pub, window.end - 1), true);
  assert.equal(presentationLocked(pub, window.end), false);
  assert.equal(window.end, window.start + MATCH_RESULT_MS);
});

test("vote results skip the winner presentation and hold roles until the tally finishes", () => {
  const pub = {
    phase: "result",
    resultPublished: true,
    winner: "citizen",
    voteTally: { p1: 2, p2: 1, p3: 0 },
    events: [{ id: "res", type: "result", t: 5000, payload: { winner: "citizen" } }]
  };
  assert.equal(matchResultWindow(pub), null);
  assert.equal(resolvePresentationCue({ pub, priv: null, videoMode: "overlay", now: 5200 }), null);
  const until = 5000 + tallyRevealMs(pub.voteTally);
  assert.equal(presentationLocked(pub, until - 1), true);
  assert.equal(presentationLocked(pub, until), false);
});
