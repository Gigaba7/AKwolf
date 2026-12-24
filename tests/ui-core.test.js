import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pushUrl, viewUrl, assertPrivacyUrl } from "../js/vdo/vdo.js";
import { lotteryPool } from "../js/core/stages-pool.js";
import { defaultConfig } from "../js/core/default-config.js";
import { STAGES } from "../js/data/stages.js";
import { toRulebookConfig } from "../js/ui/rulebook-bridge.js";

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
