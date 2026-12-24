import {
  createRoomState,
  addPlayer,
  applyGm,
  applyPlayerRequest,
  confirmPendingAbility,
  tick,
  projectPublic,
  projectPlayer,
  projectOverlayPrivate,
  projectGm,
  forceSabotage,
  forceFist
} from "../core/engine.js";
import { playerId as newPlayerId, secretToken, streamId, roomId as newRoomId } from "../core/ids.js";

const PREFIX = "akwolf-local-";

function load(roomId) {
  const raw = localStorage.getItem(PREFIX + roomId);
  return raw ? JSON.parse(raw) : null;
}

function save(state) {
  localStorage.setItem(PREFIX + state.roomId, JSON.stringify(state));
}

export function createLocalRoom() {
  const id = newRoomId();
  const state = createRoomState({ roomId: id, gmUid: "local-gm", mode: "demo" });
  save(state);
  return id;
}

export class LocalStore {
  constructor(roomId, role) {
    this.roomId = roomId;
    this.role = role;
    this.channel = new BroadcastChannel(`akwolf-${roomId}`);
    this.listeners = new Set();
    this.channel.onmessage = (ev) => this.onMessage(ev.data);
    this.playerId = sessionStorage.getItem(`akwolf-pid-${roomId}`);
  }

  onMessage(msg) {
    if (msg?.type === "sync") this.emit();
    if (msg?.type === "request" && this.role === "gm") this.handleRequest(msg.req);
    if (msg?.type === "join" && this.role === "gm") this.handleJoin(msg);
  }

  emit() {
    for (const fn of this.listeners) fn(this.snapshot());
  }

  subscribe(fn) {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  read() {
    return load(this.roomId);
  }

  write(state) {
    save(state);
    this.channel.postMessage({ type: "sync" });
    this.emit();
  }

  snapshot() {
    const state = this.read();
    if (!state) return { missing: true };
    const pub = projectPublic(state);
    if (this.role === "gm") return { public: pub, gm: projectGm(state), full: state };
    if (this.role === "player" && this.playerId) {
      const streams = {};
      for (const [id, cred] of Object.entries(state.media || {})) {
        streams[id] = { streamId: cred.streamId, password: cred.password };
      }
      return { public: pub, private: projectPlayer(state, this.playerId), media: state.media[this.playerId] || null, streams };
    }
    if (this.role === "overlay") {
      const pair = this.pair;
      const media = {};
      const pid = pair && state.overlayPairs[pair.token]?.playerId;
      if (pid) {
        this.playerId = pid;
        for (const [id, cred] of Object.entries(state.media)) {
          media[id] = { streamId: cred.streamId, password: cred.password };
        }
      }
      return {
        public: pub,
        media,
        paired: !!pid,
        private: pid ? projectOverlayPrivate(state, pid) : null
      };
    }
    return { public: pub };
  }

  restorePlayer() {
    const state = this.read();
    if (!state || !this.playerId) return false;
    return state.players.some((p) => p.id === this.playerId);
  }

  handleJoin(msg) {
    let state = this.read();
    const existing = state.players.find((p) => p.uid === msg.uid);
    if (existing) {
      this.channel.postMessage({ type: "joined", uid: msg.uid, playerId: existing.id });
      return;
    }
    const name = String(msg.name || "").trim();
    if (state.status !== "lobby") {
      const byName = name ? state.players.find((p) => p.name === name) : null;
      if (byName) {
        const token = Object.entries(state.overlayPairs || {}).find(([, pair]) => pair.playerId === byName.id && !pair.revoked)?.[0] || null;
        this.channel.postMessage({ type: "joined", uid: msg.uid, playerId: byName.id, overlayToken: token });
        return;
      }
      this.channel.postMessage({ type: "joinError", uid: msg.uid, error: "開始後は参加できません。" });
      return;
    }
    const pid = newPlayerId();
    const res = addPlayer(state, { id: pid, uid: msg.uid, name, icon: msg.icon });
    if (res.error) {
      this.channel.postMessage({ type: "joinError", uid: msg.uid, error: res.error });
      return;
    }
    state = res.state;
    state.media[pid] = { streamId: streamId(), password: secretToken() };
    const token = secretToken();
    state.overlayPairs[token] = { playerId: pid, revoked: false };
    save(state);
    this.channel.postMessage({ type: "joined", uid: msg.uid, playerId: pid, overlayToken: token });
    this.channel.postMessage({ type: "sync" });
    this.emit();
  }

  handleRequest(req) {
    let state = this.read();
    const res = applyPlayerRequest(state, req);
    if (res.error) {
      this.channel.postMessage({ type: "reqError", playerId: req.playerId, error: res.error });
      return;
    }
    state = res.state;
    if (req.type === "sabotage" || req.type === "fist") {
      const conf = confirmPendingAbility(state);
      if (!conf.error) state = conf.state;
    }
    this.write(state);
  }

  join({ uid, name, icon }) {
    return new Promise((resolve, reject) => {
      const on = (ev) => {
        if (ev.data?.type === "joined" && ev.data.uid === uid) {
          this.channel.removeEventListener("message", on);
          this.playerId = ev.data.playerId;
          sessionStorage.setItem(`akwolf-pid-${this.roomId}`, this.playerId);
          if (ev.data.overlayToken) sessionStorage.setItem(`akwolf-ov-${this.roomId}-${this.playerId}`, ev.data.overlayToken);
          resolve(ev.data);
        }
        if (ev.data?.type === "joinError" && ev.data.uid === uid) {
          this.channel.removeEventListener("message", on);
          reject(new Error(ev.data.error));
        }
      };
      this.channel.addEventListener("message", on);
      this.channel.postMessage({ type: "join", uid, name, icon });
      setTimeout(() => {
        const state = this.read();
        const existing = state?.players.find((p) => p.uid === uid)
          || (state?.status !== "lobby" ? state?.players.find((p) => p.name === String(name || "").trim()) : null);
        if (existing) {
          this.playerId = existing.id;
          resolve({ playerId: existing.id });
        }
      }, 400);
    });
  }

  send(req) {
    this.channel.postMessage({ type: "request", req: { ...req, playerId: this.playerId } });
  }

  gm(action) {
    const state = this.read();
    let res;
    if (action.type === "forceSabotage") res = forceSabotage(state, action, {});
    else if (action.type === "forceFist") res = forceFist(state, action, {});
    else res = applyGm(state, action, {});
    if (res.error) return res;
    this.write(res.state);
    return res;
  }

  tick() {
    if (this.role !== "gm") return;
    const state = this.read();
    if (!state) return;
    const res = tick(state, { now: Date.now() });
    if (res.state !== state) this.write(res.state);
  }

  joinPublicOverlay() {
    this.pair = null;
    this.playerId = null;
    return true;
  }

  pairOverlay(token) {
    this.pair = { token };
    const state = this.read();
    return !!(state && state.overlayPairs[token] && !state.overlayPairs[token].revoked);
  }
}
