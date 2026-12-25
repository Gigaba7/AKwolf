import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pushUrl, viewUrl, assertPrivacyUrl } from "../js/vdo/vdo.js";
import { lotteryPool } from "../js/core/stages-pool.js";
import { defaultConfig } from "../js/core/default-config.js";
import { STAGES } from "../js/data/stages.js";
import { toRulebookConfig } from "../js/ui/rulebook-bridge.js";
import { tallyRevealQueue } from "../js/ui/overlay-view.js";

test("VDO urls force privacy and do not fall back to open p2p", () => {
  const push = pushUrl({ streamId: "abc123", password: "pw", parentOrigin: "https://example.test" });
  const view = viewUrl({ streamId: "abc123", password: "pw", parentOrigin: httpsOrigin() });
  assertPrivacyUrl(push);
  assertPrivacyUrl(view);
  assert.match(push, /privacy=/);
  assert.match(view, /privacy=/);
  assert.match(push, /screenshare2=/);
  assert.match(push, /showpreview=/);
  assert.doesNotMatch(push, /videodevice=0/);
  assert.doesNotMatch(push, /stun=/);
});

function httpsOrigin() {
  return "https://example.test";
}

test("default lottery pool uses real chapter 2-8 combat stages", () => {
  const pool = lotteryPool(defaultConfig(), STAGES, []);
  assert.ok(pool.length >= 20);
  assert.ok(pool.every((s) => s.chapter >= 2 && s.chapter <= 8));
  assert.ok(pool.some((s) => s.id === "2-1"));
  assert.ok(pool.some((s) => s.id === "R8-1"));
  assert.equal(pool.some((s) => s.id === "H5-1"), false);
});

test("discussion wait shows a start notice and vote purpose", () => {
  const src = readFileSync(new URL("../js/ui/game-stage.js", import.meta.url), "utf8");
  assert.match(src, /talkWait = pub\.phase === "roundResult" && !!pub\.endReason/);
  assert.match(src, /<h1>最終議論<\/h1>/);
  assert.match(src, /最終投票の前に、レユニオンを推理します。/);
  assert.match(src, /議論時間は最大\$\{escapeHtml\(time\)\}です。/);
  assert.match(src, /終了後、全員が同時に投票します。/);
  assert.doesNotMatch(src, /議論開始するよ/);
});

test("player gear sits on the role panel corner", () => {
  const css = readFileSync(new URL("../css/overlay.css", import.meta.url), "utf8");
  const src = readFileSync(new URL("../js/ui/game-stage.js", import.meta.url), "utf8");
  assert.doesNotMatch(css, /left:\s*1508px/);
  assert.match(css, /body\.player-stage \.gear-overlay \{[\s\S]*right:\s*10px/);
  assert.match(src, /const gear = document\.getElementById\("gear"\);[\s\S]*this\.side\.innerHTML[\s\S]*this\.side\.append\(gear\)/);
});

test("settings tabs follow reference, play, then device order", () => {
  const settings = readFileSync(new URL("../js/ui/settings.js", import.meta.url), "utf8");
  const player = readFileSync(new URL("../js/pages/player.js", import.meta.url), "utf8");
  const gm = readFileSync(new URL("../js/pages/gm.js", import.meta.url), "utf8");
  assert.match(settings, /\["ルールブック", "妨害一覧", \.\.\.extraTabs\.map\(\(t\) => t\.name\), "サウンド", "リンク"\]/);
  assert.match(player, /name: "履歴"[\s\S]*name: "ルーム"/);
  assert.match(gm, /tabOrder: \["ルール設定\(GM\)", "進行ガイド\(GM\)", "ルールブック", "妨害一覧", "ルーム\(GM\)", "サウンド", "リンク"\]/);
});

test("player and overlay show remaining seconds for vote sabotage and fist", () => {
  const stage = readFileSync(new URL("../js/ui/game-stage.js", import.meta.url), "utf8");
  const player = readFileSync(new URL("../js/pages/player.js", import.meta.url), "utf8");
  assert.match(stage, /最終投票<\/h1><p>\$\{this\.remainSeconds\(pub\) \?\? 0\}<\/p>/);
  assert.match(stage, /残り \$\{left\}秒/);
  assert.match(player, /残り \$\{left\}秒/);
  assert.match(player, /kind === "sabotage"[\s\S]*残り \$\{left\}秒/);
  assert.match(player, /kind === "fist"[\s\S]*残り \$\{left\}秒/);
  assert.match(player, /kind === "vote"[\s\S]*残り \$\{left\}秒/);
});

test("started players can return and GM keeps the join URL", () => {
  const player = readFileSync(new URL("../js/pages/player.js", import.meta.url), "utf8");
  const gm = readFileSync(new URL("../js/pages/gm.js", import.meta.url), "utf8");
  const local = readFileSync(new URL("../js/store/local-store.js", import.meta.url), "utf8");
  const firebase = readFileSync(new URL("../js/store/firebase-store.js", import.meta.url), "utf8");
  assert.match(player, /開始後は、参加済みの名前で戻れます。/);
  assert.match(player, /store\.restorePlayer/);
  assert.match(local, /開始後は参加できません。/);
  assert.match(local, /p\.name === name/);
  assert.match(firebase, /async restorePlayer/);
  assert.match(gm, /joinCard"\)\?\.classList\.toggle\("hidden", pub\.status === "dissolved"/);
  assert.match(gm, /投票結果/);
  assert.match(gm, /!pub\.resultPublished/);
});

test("player vote modal stays open for a changed vote", () => {
  const src = readFileSync(new URL("../js/pages/player.js", import.meta.url), "utf8");
  assert.match(src, /pub\.phase === "vote" \|\| pub\.phase === "runoff"\) kind = "vote"/);
  assert.match(src, /に投票中です。/);
  assert.doesNotMatch(src, /kind = "voted"/);
});

test("published vote tally reveals person icons one at a time at half speed", () => {
  const src = readFileSync(new URL("../js/ui/game-stage.js", import.meta.url), "utf8");
  const timings = readFileSync(new URL("../js/presentation/timings.js", import.meta.url), "utf8");
  assert.match(timings, /TALLY_REVEAL_INTERVAL_MS = 840/);
  assert.match(src, /const tallyAnim = this\.startTallyAnim\(pub\)/);
  assert.match(src, /revealed \? winnerLabel\(pub\.winner\) : "開票"/);
  assert.match(src, /this\.tallyHtml\(pub, revealed \? pub\.voteTally : tallyAnim\.shown, revealed\)/);
  assert.match(src, /tallyRevealQueue\(this\.tallyPlayers\(pub\), pub\.voteTally\)/);
  assert.doesNotMatch(src, /else if \(pub\.voteTally\) \{\s*this\.stopTallyAnim\(\)/);
});

test("doctor fist presentation is painted before the next sabotage wait", () => {
  const src = readFileSync(new URL("../js/ui/game-stage.js", import.meta.url), "utf8");
  const overlay = src.slice(src.indexOf("paintSkillOverlay(pub)"));
  const fistAt = overlay.indexOf('latestSkillEvent(pub, "fist")');
  const waitAt = overlay.indexOf('pub.phase === "sabotage" || pub.phase === "fist"');
  assert.ok(fistAt > 0 && waitAt > fistAt);
});

test("vote icons reveal each player's first vote before later votes", () => {
  const players = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];
  assert.deepEqual(tallyRevealQueue(players, { p1: 2, p2: 1, p3: 0 }), ["p1", "p2", "p1"]);
  assert.deepEqual(tallyRevealQueue(players, { p1: 3, p2: 1, p3: 2 }), ["p1", "p2", "p3", "p1", "p3", "p1"]);
  assert.deepEqual(tallyRevealQueue(players, { p1: 0, p2: 0, p3: 0 }), []);
});

test("player screen rereads the room snapshot on its refresh timer", () => {
  const src = readFileSync(new URL("../js/pages/player.js", import.meta.url), "utf8");
  assert.match(src, /setInterval\(\(\) => \{[\s\S]*snap = store\.snapshot\(\);[\s\S]*render\(\);[\s\S]*\}, 500\)/);
});

test("player push iframe stays in one host", () => {
  const src = readFileSync(new URL("../js/pages/player.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../css/overlay.css", import.meta.url), "utf8");
  assert.match(src, /pushHost\.append\(pushFrame\)/);
  assert.match(src, /over-share/);
  assert.match(src, /sharing: "sharing"/);
  assert.match(src, /getDetailedState/);
  assert.doesNotMatch(src, /gameFrame\.append\(frame\)/);
  assert.doesNotMatch(src, /vdoHold\.append\(pushFrame\)/);
  assert.doesNotMatch(src, /host\.append\(frame\)/);
  assert.match(css, /\.push-host \{[\s\S]*z-index: 5;/);
  assert.match(css, /\.push-host\.over-share \{[\s\S]*z-index: 46;/);
  assert.match(css, /#stage\.self-preview \.game-frame \{[\s\S]*pointer-events: none;/);
});

test("rulebook config maps public match settings only", () => {
  const mapped = toRulebookConfig(defaultConfig(), 5);
  assert.equal(mapped.requiredClearStars, 3);
  assert.equal(mapped.interferenceMode, "points");
  assert.equal(mapped.blackIdentified, "civil");
  assert.equal(mapped.doctorIdentified, "reunion");
  assert.equal(mapped.rescuePerRound, null);
  assert.equal("roles" in mapped, false);
});
