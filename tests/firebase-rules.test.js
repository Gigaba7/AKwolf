import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { projectPublic, createRoomState, addPlayer } from "../js/core/engine.js";

const rules = JSON.parse(readFileSync(new URL("../firebase/database.rules.json", import.meta.url), "utf8"));
const room = rules.rules.rooms.$roomId;

test("public overlay can read public state without membership", () => {
  assert.equal(room.public[".read"], "auth != null");
  assert.match(room.public[".write"], /gmUid/);
});

test("paired overlay can read an invite by token", () => {
  assert.equal(room.overlayInvites.$inviteId[".read"], "auth != null");
  assert.match(room.overlayInvites.$inviteId[".write"], /gmUid/);
});

test("overlayPrivate is GM-writable and readable only by GM or the paired overlay", () => {
  const node = room.overlayPrivate.$playerId;
  assert.match(node[".write"], /gmUid/);
  assert.match(node[".read"], /overlaySessions/);
  assert.match(node[".read"], /\$playerId/);
  assert.doesNotMatch(node[".read"], /auth != null$/);
});

test("GM can mark a player request handled without rewriting it", () => {
  const node = room.requests.$phaseId.$uid;
  assert.match(node[".write"], /gmUid/);
  assert.match(node[".write"], /data\.exists\(\)/);
  assert.match(node[".write"], /handled'\)\.val\(\) === true/);
  assert.match(node[".write"], /newData\.child\('type'\)\.val\(\) === data\.child\('type'\)\.val\(\)/);
  assert.match(node[".write"], /auth\.uid === \$uid/);
  assert.match(node[".write"], /role'\)\.val\(\) === 'player'/);
  assert.match(node[".write"], /handled'\)\.val\(\) === false/);
  assert.match(node[".validate"], /hasChildren\(\['type', 'playerId', 'handled'\]\)/);
});

function requestWriteAllowed({ authUid, pathUid, gmUid, role, data, next }) {
  const playerWrite = authUid === pathUid && role === "player" && next?.handled === false;
  const gmWrite = authUid === gmUid && !!data && next?.handled === true
    && next.type === data.type && next.playerId === data.playerId && next.gameId === data.gameId;
  const valid = typeof next?.type === "string" && typeof next?.playerId === "string" && typeof next?.handled === "boolean";
  return !!(authUid && valid && (playerWrite || gmWrite));
}

test("request writes allow the GM ack and reject everyone else", () => {
  const data = { type: "ready", playerId: "p1", gameId: null, handled: false };
  const ack = { ...data, handled: true };
  assert.equal(requestWriteAllowed({ authUid: "gm", pathUid: "p-uid", gmUid: "gm", role: "gm", data, next: ack }), true);
  assert.equal(requestWriteAllowed({ authUid: "p-uid", pathUid: "p-uid", gmUid: "gm", role: "player", data: null, next: data }), true);
  assert.equal(requestWriteAllowed({ authUid: "other", pathUid: "p-uid", gmUid: "gm", role: "player", data, next: ack }), false);
  assert.equal(requestWriteAllowed({ authUid: "p-uid", pathUid: "p-uid", gmUid: "gm", role: "player", data, next: ack }), false);
  assert.equal(requestWriteAllowed({ authUid: "gm", pathUid: "p-uid", gmUid: "gm", role: "gm", data, next: { ...ack, type: "leave" } }), false);
  assert.equal(requestWriteAllowed({ authUid: "gm", pathUid: "p-uid", gmUid: "gm", role: "gm", data: null, next: ack }), false);
});

test("GM request handling does not retry the same unhandled write", () => {
  const src = readFileSync(new URL("../js/store/firebase-store.js", import.meta.url), "utf8");
  assert.match(src, /finishedRequests\.has\(stamp\) \|\| this\.handlingRequests\.has\(key\)/);
  assert.match(src, /this\.finishedRequests\.add\(stamp\)/);
  assert.match(src, /catch \{/);
});

test("GM can write join request results back to the player", () => {
  const node = room.joinRequests.$uid;
  assert.match(node[".write"], /gmUid/);
  assert.match(node[".read"], /gmUid/);
});

test("public overlay session cannot claim a playerId", () => {
  const write = room.overlaySessions.$uid[".write"];
  assert.match(write, /kind'\)\.val\(\) === 'public'/);
  assert.match(write, /!newData.hasChild\('playerId'\)/);
  assert.match(write, /kind'\)\.val\(\) === 'paired'/);
  assert.match(room.mediaPrivate.streams[".read"], /overlaySessions/);
});

test("joined players can read stream credentials for the integrated screen", () => {
  assert.match(room.mediaPrivate.streams[".read"], /role'\)\.val\(\) === 'player'/);
  assert.doesNotMatch(room.playerPrivate.$uid[".read"], /role'\)\.val\(\) === 'player'/);
});

test("live GM store keeps the gm action method", () => {
  const src = readFileSync(new URL("../js/store/firebase-store.js", import.meta.url), "utf8");
  assert.match(src, /async gm\(action\)/);
  assert.doesNotMatch(src, /this\.gm\s*=/);
});

test("public projection still hides roles until publish", () => {
  let state = createRoomState({ roomId: "room1", gmUid: "gm", mode: "live" });
  state = addPlayer(state, { id: "p1", uid: "u1", name: "A" }).state;
  state.roles = { p1: "doctor" };
  const pub = projectPublic(state);
  assert.equal(pub.publishedRoles, null);
  assert.equal("roles" in pub, false);
});
