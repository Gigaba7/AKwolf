import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getDatabase, ref, set, get, update, onValue, push
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import {
  createRoomState, addPlayer, applyGm, applyPlayerRequest, confirmPendingAbility,
  tick, projectPublic, projectPlayer, projectOverlayPrivate, projectGm, forceSabotage, forceFist,
  hydrateRoomState, hydratePublic
} from "../core/engine.js";
import { roomId as newRoomId, playerId as newPlayerId, secretToken, streamId } from "../core/ids.js";

function firebaseSafe(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => firebaseSafe(item));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue;
    out[key] = firebaseSafe(item);
  }
  return out;
}

let app;
let auth;
let db;

export async function loadFirebaseConfig() {
  try {
    const mod = await import("../firebase-config.js");
    if (!mod.firebaseConfig?.databaseURL) return null;
    return mod.firebaseConfig;
  } catch {
    return null;
  }
}

export async function initFirebase() {
  const cfg = await loadFirebaseConfig();
  if (!cfg) return null;
  app = initializeApp(cfg);
  auth = getAuth(app);
  db = getDatabase(app);
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export async function createFirebaseRoom(user) {
  const id = newRoomId();
  const state = createRoomState({ roomId: id, gmUid: user.uid, mode: "live" });
  await set(ref(db, `rooms/${id}/meta`), { gmUid: user.uid, createdAt: Date.now(), status: "lobby", roomId: id });
  await set(ref(db, `rooms/${id}/membership/${user.uid}`), { role: "gm" });
  await set(ref(db, `rooms/${id}/gmPrivate/state`), firebaseSafe(state));
  await set(ref(db, `rooms/${id}/public`), firebaseSafe(projectPublic(state)));
  await set(ref(db, `rooms/${id}/draftConfig`), firebaseSafe(state.draftConfig));
  return id;
}

export class FirebaseStore {
  constructor(roomId, role, user) {
    this.roomId = roomId;
    this.role = role;
    this.user = user;
    this.listeners = new Set();
    this.playerId = null;
    this.public = null;
    this.priv = null;
    this.media = null;
    this.streams = null;
    this.handlingRequests = new Set();
    this.finishedRequests = new Set();
  }

  requestStamp(phase, uid, req) {
    return JSON.stringify([phase, uid, req.type, req.playerId, req.gameId ?? null, req.targetId ?? null, req.sabotageId ?? null, req.skip ?? null, req.use ?? null, req.ready ?? null, req.sharing ?? null]);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    onValue(ref(db, `rooms/${this.roomId}/public`), (snap) => {
      this.public = hydratePublic(snap.val());
      this.emit();
    });
    if (this.role === "player") {
      onValue(ref(db, `rooms/${this.roomId}/playerPrivate/${this.user.uid}`), (snap) => {
        this.priv = snap.val();
        this.playerId = this.priv?.playerId || this.playerId;
        this.emit();
      });
      onValue(ref(db, `rooms/${this.roomId}/mediaPrivate/push/${this.user.uid}`), (snap) => {
        this.media = snap.val();
        this.emit();
      });
      onValue(ref(db, `rooms/${this.roomId}/membership/${this.user.uid}`), (snap) => {
        const membership = snap.val();
        if (membership?.role === "player") {
          this.playerId = membership.playerId || this.playerId;
          this.listenStreams();
          this.emit();
        }
      });
    }
    if (this.role === "overlay") {
      onValue(ref(db, `rooms/${this.roomId}/mediaPrivate/streams`), (snap) => {
        this.media = snap.val() || {};
        this.emit();
      });
      if (this.playerId) {
        onValue(ref(db, `rooms/${this.roomId}/overlayPrivate/${this.playerId}`), (snap) => {
          this.priv = snap.val();
          this.emit();
        });
      }
    }
    if (this.role === "gm") {
      onValue(ref(db, `rooms/${this.roomId}/gmPrivate/state`), (snap) => {
        this.full = hydrateRoomState(snap.val());
        this.emit();
      });
      onValue(ref(db, `rooms/${this.roomId}/joinRequests`), async (snap) => {
        const reqs = snap.val() || {};
        for (const [uid, req] of Object.entries(reqs)) {
          if (!req || req.handled) continue;
          await this.acceptJoin(uid, req);
        }
      });
      onValue(ref(db, `rooms/${this.roomId}/requests`), (snap) => {
        const all = snap.val() || {};
        for (const [phase, reqs] of Object.entries(all)) {
          for (const [uid, req] of Object.entries(reqs || {})) {
            if (req && !req.handled) this.handleRequest(req, phase, uid);
          }
        }
      });
    }
    return () => this.listeners.delete(fn);
  }

  listenStreams() {
    if (this.streamsUnsub || this.role !== "player") return;
    this.streamsUnsub = onValue(ref(db, `rooms/${this.roomId}/mediaPrivate/streams`), (snap) => {
      this.streams = snap.val() || {};
      this.emit();
    });
  }

  emit() {
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
  }

  snapshot() {
    if (!this.public && !this.full) return { missing: !this.public };
    if (this.role === "gm") {
      const state = this.full;
      if (!state) return { missing: true };
      return { public: projectPublic(state), gm: projectGm(state), full: state };
    }
    if (this.role === "player") return { public: this.public, private: this.priv, media: this.media, streams: this.streams || {} };
    if (this.role === "overlay") {
      return { public: this.public, media: this.media || {}, paired: !!this.playerId, private: this.priv || null };
    }
    return { public: this.public };
  }

  async persist(state) {
    const updates = {};
    updates[`rooms/${this.roomId}/gmPrivate/state`] = firebaseSafe(state);
    updates[`rooms/${this.roomId}/public`] = firebaseSafe(projectPublic(state));
    updates[`rooms/${this.roomId}/draftConfig`] = firebaseSafe(state.draftConfig);
    updates[`rooms/${this.roomId}/meta/status`] = state.status;
    const currentIds = new Set((state.players || []).map((p) => p.id));
    const currentUids = new Set((state.players || []).map((p) => p.uid).filter(Boolean));
    for (const p of this.full?.players || []) {
      if (p.uid && !currentUids.has(p.uid) && p.uid !== state.gmUid) {
        updates[`rooms/${this.roomId}/membership/${p.uid}`] = null;
        updates[`rooms/${this.roomId}/playerPrivate/${p.uid}`] = null;
        updates[`rooms/${this.roomId}/mediaPrivate/push/${p.uid}`] = null;
      }
      if (p.id && !currentIds.has(p.id)) {
        updates[`rooms/${this.roomId}/overlayPrivate/${p.id}`] = null;
        updates[`rooms/${this.roomId}/mediaPrivate/streams/${p.id}`] = null;
      }
    }
    for (const [token, pair] of Object.entries(state.overlayPairs || {})) {
      if (pair?.revoked) updates[`rooms/${this.roomId}/overlayInvites/${token}/revoked`] = true;
    }
    for (const p of state.players || []) {
      if (!p.uid) continue;
      updates[`rooms/${this.roomId}/playerPrivate/${p.uid}`] = firebaseSafe(projectPlayer(state, p.id));
      updates[`rooms/${this.roomId}/overlayPrivate/${p.id}`] = firebaseSafe(projectOverlayPrivate(state, p.id));
      if (state.media[p.id]) {
        updates[`rooms/${this.roomId}/mediaPrivate/push/${p.uid}`] = firebaseSafe(state.media[p.id]);
        updates[`rooms/${this.roomId}/mediaPrivate/streams/${p.id}`] = {
          streamId: state.media[p.id].streamId,
          password: state.media[p.id].password
        };
      }
    }
    await update(ref(db), firebaseSafe(updates));
  }

  async acceptJoin(uid, req) {
    try {
      const snap = await get(ref(db, `rooms/${this.roomId}/gmPrivate/state`));
      let state = hydrateRoomState(snap.val());
      if (!state) return;
      const existing = state.players.find((p) => p.uid === uid);
      if (existing) {
        const token = Object.entries(state.overlayPairs || {}).find(([, pair]) => pair.playerId === existing.id && !pair.revoked)?.[0] || null;
        await update(ref(db, `rooms/${this.roomId}/joinRequests/${uid}`), { handled: true, playerId: existing.id, overlayToken: token });
        return;
      }
      const pid = newPlayerId();
      const res = addPlayer(state, { id: pid, uid, name: req.name, icon: req.icon || "" });
      if (res.error) {
        await update(ref(db, `rooms/${this.roomId}/joinRequests/${uid}`), { handled: true, error: res.error });
        return;
      }
      state = res.state;
      state.media[pid] = { streamId: streamId(), password: secretToken() };
      const token = secretToken();
      state.overlayPairs[token] = { playerId: pid, revoked: false };
      if (uid !== state.gmUid) {
        await set(ref(db, `rooms/${this.roomId}/membership/${uid}`), { role: "player", playerId: pid });
      }
      await set(ref(db, `rooms/${this.roomId}/overlayInvites/${token}`), { ownerUid: uid, playerId: pid, secret: token, revoked: false });
      await this.persist(state);
      await update(ref(db, `rooms/${this.roomId}/joinRequests/${uid}`), { handled: true, playerId: pid, overlayToken: token });
    } catch (e) {
      await update(ref(db, `rooms/${this.roomId}/joinRequests/${uid}`), { handled: true, error: e.message || String(e) });
    }
  }

  async handleRequest(req, phase, uid) {
    if (!phase || !uid || !req || req.handled) return;
    const key = `${phase}/${uid}`;
    const stamp = this.requestStamp(phase, uid, req);
    if (this.finishedRequests.has(stamp) || this.handlingRequests.has(key)) return;
    this.handlingRequests.add(key);
    try {
      const snap = await get(ref(db, `rooms/${this.roomId}/gmPrivate/state`));
      let state = hydrateRoomState(snap.val());
      const res = applyPlayerRequest(state, req);
      if (res.error) {
        this.finishedRequests.add(stamp);
        await update(ref(db, `rooms/${this.roomId}/requests/${phase}/${uid}`), { handled: true, error: res.error });
        return;
      }
      state = res.state;
      if (req.type === "sabotage" || req.type === "fist") {
        const conf = confirmPendingAbility(state);
        if (!conf.error) state = conf.state;
      }
      await this.persist(state);
      this.finishedRequests.add(stamp);
      await update(ref(db, `rooms/${this.roomId}/requests/${phase}/${uid}`), { handled: true });
    } catch {
      this.finishedRequests.add(stamp);
    } finally {
      this.handlingRequests.delete(key);
    }
  }

  async restorePlayer() {
    const mem = await get(ref(db, `rooms/${this.roomId}/membership/${this.user.uid}`));
    const membership = mem.val();
    if (membership?.role === "player" && membership.playerId) {
      this.playerId = membership.playerId;
      this.listenStreams();
      return true;
    }
    return false;
  }

  async join({ name, icon }) {
    const trimmed = String(name || "").trim();
    if (!trimmed) throw new Error("名前を入力してください。");
    if (await this.restorePlayer()) return { playerId: this.playerId };
    await set(ref(db, `rooms/${this.roomId}/joinRequests/${this.user.uid}`), { name: trimmed, icon: icon || "", t: Date.now() });
    const started = Date.now();
    while (Date.now() - started < 8000) {
      const snap = await get(ref(db, `rooms/${this.roomId}/joinRequests/${this.user.uid}`));
      const v = snap.val();
      if (v?.error) throw new Error(v.error);
      if (v?.playerId) {
        this.playerId = v.playerId;
        if (v.overlayToken) localStorage.setItem(`akwolf-ov-${this.roomId}-${v.playerId}`, v.overlayToken);
        return v;
      }
      const mem = await get(ref(db, `rooms/${this.roomId}/membership/${this.user.uid}`));
      const membership = mem.val();
      if (membership?.role === "player" && membership.playerId) {
        this.playerId = membership.playerId;
        return { playerId: membership.playerId, overlayToken: v?.overlayToken || null };
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error("参加処理が完了しませんでした。GM画面が開いているか確認してください。");
  }

  async send(req) {
    const phase = this.public?.phase || "lobby";
    await set(ref(db, `rooms/${this.roomId}/requests/${phase}/${this.user.uid}`), {
      ...req,
      playerId: this.playerId,
      gameId: this.public?.gameId || null,
      handled: false
    });
  }

  async gm(action) {
    const snap = await get(ref(db, `rooms/${this.roomId}/gmPrivate/state`));
    const state = hydrateRoomState(snap.val());
    let res;
    if (action.type === "forceSabotage") res = forceSabotage(state, action, {});
    else if (action.type === "forceFist") res = forceFist(state, action, {});
    else res = applyGm(state, action, {});
    if (res.error) return res;
    await this.persist(res.state);
    return res;
  }

  async tick() {
    if (this.role !== "gm" || !this.full) return;
    const res = tick(this.full, { now: Date.now() });
    if (res.state !== this.full) await this.persist(res.state);
  }

  async joinPublicOverlay() {
    this.playerId = null;
    this.priv = null;
    const sessionRef = ref(db, `rooms/${this.roomId}/overlaySessions/${this.user.uid}`);
    const existing = await get(sessionRef);
    if (!existing.exists()) {
      await set(sessionRef, { kind: "public" });
    }
    return true;
  }

  async pairOverlay(token) {
    const invite = await get(ref(db, `rooms/${this.roomId}/overlayInvites/${token}`));
    const v = invite.val();
    if (!v || v.revoked || !v.playerId) return false;
    await set(ref(db, `rooms/${this.roomId}/overlaySessions/${this.user.uid}`), {
      kind: "paired",
      playerId: v.playerId,
      inviteId: token
    });
    this.playerId = v.playerId;
    return true;
  }
}

export async function readJoinMeta(roomId) {
  const snap = await get(ref(db, `rooms/${roomId}/meta`));
  return snap.val();
}
