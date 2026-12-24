import { openStore, isDemo } from "../store/session.js";
import { AudioBus } from "../ui/audio.js";
import { openSettings } from "../ui/settings.js";
import { renderHistory } from "../ui/history.js";
import { openConfirm } from "../ui/confirm.js";
import { qs, escapeHtml } from "../ui/dom.js";
import { pushUrl, attachVdoFrame, assertPrivacyUrl, listenVdo, VDO_ORIGIN } from "../vdo/vdo.js";
import { GameStage } from "../ui/game-stage.js";
import { presentationLocked } from "../core/presentation.js";

const audio = new AudioBus({ playPublic: true });
await audio.loadConfig();

const error = document.getElementById("error");
const pushHost = document.getElementById("pushHost");
const lobbyModal = document.getElementById("lobbyModal");
const actionModal = document.getElementById("actionModal");

let store;
let snap = {};
let joined = false;
let seenSelf = false;
let pushFrame = null;
let lobbyKey = "";
let actionKey = "";
let stage;
let shareWatch = null;

function showErr(msg) {
  error.textContent = msg;
  error.classList.toggle("hidden", !msg);
}

function ensurePush(media) {
  if (!media || pushFrame || isDemo()) return pushFrame;
  const url = pushUrl({ streamId: media.streamId, password: media.password, parentOrigin: location.origin });
  assertPrivacyUrl(url);
  pushFrame = document.createElement("iframe");
  attachVdoFrame(pushFrame, { allowCapture: true });
  pushFrame.src = url;
  pushFrame.style.width = "100%";
  pushFrame.style.height = "100%";
  pushHost.append(pushFrame);
  watchShare();
  return pushFrame;
}

function shareLooksActive(data) {
  const text = JSON.stringify(data || {});
  return /"screen(?:share)?"\s*:\s*true/i.test(text)
    || /"screensharing"\s*:\s*true/i.test(text)
    || (data?.action === "director-share" && data.value);
}

function markSharing() {
  const me = snap.public?.players.find((p) => p.id === store.playerId);
  if (!me || me.sharing === "sharing") return;
  store.send({ type: "ready", ready: !!me.ready, sharing: "sharing" });
}

function watchShare() {
  if (!pushFrame || shareWatch || isDemo()) return;
  const stop = listenVdo(pushFrame, (data) => {
    if (shareLooksActive(data)) markSharing();
  });
  const ask = () => {
    pushFrame?.contentWindow?.postMessage({ getDetailedState: true, cib: "akwolf-share" }, VDO_ORIGIN);
    pushFrame?.contentWindow?.postMessage({ action: "getDetails", cib: "akwolf-details" }, VDO_ORIGIN);
  };
  pushFrame.addEventListener("load", ask);
  const timer = setInterval(ask, 1000);
  shareWatch = () => {
    stop();
    clearInterval(timer);
  };
}

function placePush(target) {
  if (!pushFrame) return;
  if (!target) {
    pushHost.className = "vdo-hold";
    pushHost.removeAttribute("style");
    return;
  }
  const rect = target.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) {
    pushHost.className = "vdo-hold";
    pushHost.removeAttribute("style");
    return;
  }
  pushHost.className = target.classList.contains("share-preview") ? "push-host over-share" : "push-host";
  pushHost.style.left = `${rect.left}px`;
  pushHost.style.top = `${rect.top}px`;
  pushHost.style.width = `${rect.width}px`;
  pushHost.style.height = `${rect.height}px`;
}

function previewTarget() {
  const share = [...document.querySelectorAll(".share-preview")].find((node) => node.getClientRects().length);
  if (share) return share;
  const pub = snap.public;
  const self = store?.playerId && pub?.activePlayerId === store.playerId && (pub.phase === "play" || pub.phase === "formation" || pub.phase === "prep");
  return self ? document.getElementById("gameFrame") : null;
}

function syncPushPlacement() {
  if (!pushFrame) return;
  placePush(previewTarget());
}

function hideSelfPreview() {
  syncPushPlacement();
}

function showSelfPreview() {
  const frame = ensurePush(snap.media);
  if (!frame) return false;
  syncPushPlacement();
  return true;
}

function showSharePreview() {
  ensurePush(snap.media);
  syncPushPlacement();
}

stage = new GameStage({
  audio,
  videoMode: "player",
  getMyPlayerId: () => store?.playerId || null,
  getStreams: (s) => s.streams || {},
  showSelfPreview,
  hideSelfPreview
});

document.getElementById("gear").onclick = () => openSettings({
  audio,
  getRulebookState: () => {
    const pub = snap.public;
    if (!pub) return null;
    return {
      config: pub.config,
      playerCount: pub.players.length || pub.config.maxPlayers
    };
  },
  extraTabs: [{
    name: "履歴",
    render(body) {
      const pub = snap.public;
      if (!pub || !joined || pub.phase === "lobby") {
        body.append(Object.assign(document.createElement("p"), { textContent: "開始後に攻略履歴を確認できます。" }));
        return;
      }
      const wrap = document.createElement("div");
      wrap.className = "hist-wrap";
      body.append(wrap);
      renderHistory(wrap, pub);
    }
  }, {
    name: "ルーム",
    render(body) {
      renderRoomTab(body);
    }
  }]
});

document.addEventListener("click", (e) => {
  const tip = e.target.closest("[data-tip]");
  for (const open of document.querySelectorAll("[data-tip].tip-open")) {
    if (open !== tip) open.classList.remove("tip-open");
  }
  if (tip) tip.classList.toggle("tip-open");
});

function clearJoinState() {
  const room = qs("room");
  const pid = store.playerId;
  store.playerId = null;
  joined = false;
  seenSelf = false;
  lobbyKey = "";
  actionKey = "";
  if (room) sessionStorage.removeItem(`akwolf-pid-${room}`);
  if (room && pid) {
    sessionStorage.removeItem(`akwolf-ov-${room}-${pid}`);
    localStorage.removeItem(`akwolf-ov-${room}-${pid}`);
  }
}

async function leaveRoom() {
  const ok = await openConfirm({
    title: "ルームを離脱しますか？",
    body: "このルームから外れます。戻るときは、もう一度参加してください。",
    confirmLabel: "離脱する",
    danger: true
  });
  if (!ok) return;
  store.send({ type: "leave" });
  document.querySelector(".settings-modal")?.remove();
}

function startShare(me) {
  if (isDemo()) store.send({ type: "ready", ready: !!me?.ready, sharing: "sharing" });
  else {
    ensurePush(snap.media);
    watchShare();
    renderLobby(snap.public, true);
  }
}

function renderRoomTab(body) {
  const pub = snap.public;
  if (!pub || pub.status === "dissolved" || pub.phase === "dissolved") {
    body.append(Object.assign(document.createElement("p"), { textContent: "このルームは解散されました。" }));
    return;
  }
  if (!joined) {
    body.append(Object.assign(document.createElement("p"), { textContent: "参加後にルーム操作ができます。" }));
    return;
  }
  const me = pub.players.find((p) => p.id === store.playerId);
  const share = document.createElement("button");
  share.className = "primary";
  share.textContent = isDemo() ? "デモ: 共有済みにする" : "ゲーム画面を共有";
  share.onclick = () => startShare(me);
  const leave = document.createElement("button");
  leave.className = "danger";
  leave.textContent = "ルームを離脱";
  leave.onclick = () => leaveRoom();
  body.append(share);
  if (!isDemo()) {
    const preview = document.createElement("div");
    preview.className = "share-preview";
    body.append(preview);
    if (pushFrame) showSharePreview();
  }
  body.append(leave);
}

function setModal(host, html) {
  host.classList.remove("hidden");
  host.innerHTML = html;
}

function hideModal(host) {
  host.classList.add("hidden");
  host.innerHTML = "";
}

async function submitJoin() {
  const name = lobbyModal.querySelector("#joinName")?.value.trim() || "";
  if (!name) {
    showErr("名前を入力してください。");
    return;
  }
  try {
    await store.join({ uid: window.__uid, name, icon: "" });
    joined = true;
    if (store.playerId) sessionStorage.setItem(`akwolf-pid-${qs("room")}`, store.playerId);
    showErr("");
    render();
  } catch (e) {
    showErr(e.message);
  }
}

function remainSeconds(pub) {
  if (!pub?.timer) return null;
  const ms = pub.timer.paused
    ? pub.timer.remainMs
    : Math.max(0, (pub.timer.endsAt || 0) - Date.now());
  return Math.ceil(ms / 1000);
}

function renderLobby(pub, forceShare = false) {
  if (!pub) return;
  const me = pub.players.find((p) => p.id === store.playerId);
  const needJoin = !joined;
  const needShare = joined && pub.phase === "lobby" && me?.sharing !== "sharing";
  const dissolved = pub.status === "dissolved" || pub.phase === "dissolved";
  const late = !joined && pub.phase !== "lobby";
  const key = `${needJoin}:${needShare}:${dissolved}:${late}:${forceShare}:${pub.phase}:${me?.sharing || ""}`;
  if (!needJoin && !needShare && !dissolved && !late && !forceShare) {
    hideModal(lobbyModal);
    lobbyKey = key;
    return;
  }
  if (lobbyKey === key && lobbyModal.childNodes.length && !forceShare) {
    if (!isDemo() && pushFrame) {
      const preview = lobbyModal.querySelector(".share-preview");
      if (preview) showSharePreview();
    }
    return;
  }
  lobbyKey = key;
  if (dissolved) {
    setModal(lobbyModal, `<div class="card stack"><h2>解散</h2><p>このルームは解散されました。</p></div>`);
    return;
  }
  if (late) {
    setModal(lobbyModal, `<div class="card stack"><h2>復帰</h2><p>開始後は、参加済みの名前で戻れます。</p><input id="joinName" placeholder="プレイヤー名" maxlength="16"><button class="primary" id="joinBtn">復帰</button></div>`);
    lobbyModal.querySelector("#joinBtn").onclick = () => submitJoin();
    return;
  }
  if (needJoin) {
    setModal(lobbyModal, `<div class="card stack"><h2>参加</h2><input id="joinName" placeholder="プレイヤー名" maxlength="16"><button class="primary" id="joinBtn">参加</button></div>`);
    lobbyModal.querySelector("#joinBtn").onclick = () => submitJoin();
    return;
  }
  const shareLabel = isDemo() ? "デモ: 共有済みにする" : "ゲーム画面を共有";
  setModal(lobbyModal, `<div class="card stack"><h2>画面共有</h2><p>アークナイツのウィンドウだけを選んでください。</p><button class="primary" id="shareBtn">${shareLabel}</button><div class="share-preview" id="sharePreview"></div>${!isDemo() && (forceShare || pushFrame) ? `<button id="shareDoneBtn">共有できた</button>` : ""}<button class="danger" id="leaveBtn">ルームを離脱</button></div>`);
  lobbyModal.querySelector("#shareBtn").onclick = () => startShare(me);
  lobbyModal.querySelector("#shareDoneBtn")?.addEventListener("click", () => markSharing());
  lobbyModal.querySelector("#leaveBtn").onclick = () => leaveRoom();
  if (!isDemo() && (forceShare || pushFrame)) showSharePreview();
}

function renderAction(pub, priv) {
  if (!joined || !pub) {
    hideModal(actionModal);
    actionKey = "";
    return;
  }
  let kind = "";
  if (presentationLocked(pub)) kind = "";
  else if (priv?.canSabotage) kind = "sabotage";
  else if (priv?.canFist) kind = "fist";
  else if (pub.phase === "vote" || pub.phase === "runoff") kind = "vote";
  const left = remainSeconds(pub);
  const key = `${kind}:${pub.phase}:${pub.gameId}:${priv?.myVote || ""}:${(priv?.sabotageChoices || []).map((s) => s.id).join(",")}`;
  if (!kind) {
    hideModal(actionModal);
    actionKey = "";
    return;
  }
  if (actionKey === key && actionModal.childNodes.length) {
    const timer = actionModal.querySelector(".action-timer");
    if (timer && left != null) timer.textContent = `残り ${left}秒`;
    return;
  }
  actionKey = key;
  const card = document.createElement("div");
  card.className = "card stack";
  if (kind === "sabotage") {
    card.className = "card sabotage-menu";
    card.append(Object.assign(document.createElement("h2"), { textContent: "妨害" }));
    if (left != null) card.append(Object.assign(document.createElement("p"), { className: "action-timer", textContent: `残り ${left}秒` }));
    const skip = document.createElement("button");
    skip.className = "primary";
    skip.textContent = "妨害しない";
    skip.onclick = () => store.send({ type: "sabotage", skip: true, gameId: pub.gameId });
    card.append(skip);
    const list = document.createElement("div");
    list.className = "sabotage-list";
    for (const s of priv.sabotageChoices) {
      const b = document.createElement("button");
      b.className = "sabotage-choice";
      const cost = pub.config.sabotageMode === "cost" ? `${s.cost}ポイント` : "1回";
      b.innerHTML = `<strong>${escapeHtml(s.name)}</strong><span>${escapeHtml(cost)}</span><small>${escapeHtml(s.description || "")}</small>`;
      b.onclick = () => store.send({ type: "sabotage", sabotageId: s.id, gameId: pub.gameId });
      list.append(b);
    }
    card.append(list);
  } else if (kind === "fist") {
    card.append(Object.assign(document.createElement("h2"), { textContent: "ドクター神拳" }));
    if (left != null) card.append(Object.assign(document.createElement("p"), { className: "action-timer", textContent: `残り ${left}秒` }));
    const use = document.createElement("button");
    use.className = "primary";
    use.textContent = "ドクター神拳を使う";
    use.onclick = () => store.send({ type: "fist", use: true, gameId: pub.gameId });
    const keep = document.createElement("button");
    keep.textContent = "使わない";
    keep.onclick = () => store.send({ type: "fist", use: false, gameId: pub.gameId });
    card.append(use, keep);
  } else if (kind === "vote") {
    card.append(Object.assign(document.createElement("h2"), { textContent: "最終投票" }));
    if (left != null) card.append(Object.assign(document.createElement("p"), { className: "action-timer", textContent: `残り ${left}秒` }));
    if (priv?.myVote) {
      const target = pub.players.find((p) => p.id === priv.myVote);
      card.append(Object.assign(document.createElement("p"), { textContent: `${target?.name || "選択した相手"} に投票中です。` }));
    }
    for (const p of pub.players) {
      if (p.id === store.playerId && !pub.config.selfVoteAllowed) continue;
      if (!pub.voteCandidates.includes(p.id)) continue;
      const b = document.createElement("button");
      const selected = priv?.myVote === p.id;
      if (selected) b.className = "primary";
      b.textContent = selected ? `${p.name} に投票中` : `${p.name} に投票`;
      b.onclick = () => store.send({ type: "vote", targetId: p.id, gameId: pub.gameId });
      card.append(b);
    }
  }
  actionModal.classList.remove("hidden");
  actionModal.innerHTML = "";
  actionModal.append(card);
}

function render() {
  const pub = snap.public;
  if (!pub) return;
  const priv = snap.private;
  if (pub.status === "dissolved" || pub.phase === "dissolved") {
    joined = false;
  } else if (store.playerId && pub.players.some((p) => p.id === store.playerId)) {
    seenSelf = true;
  } else if (seenSelf && store.playerId && !pub.players.some((p) => p.id === store.playerId)) {
    clearJoinState();
  }
  joined = !!store.playerId && pub.players.some((p) => p.id === store.playerId);
  stage.paint({
    ...snap,
    private: joined ? { ...(priv || {}), playerId: store.playerId } : null
  });
  renderLobby(pub);
  renderAction(pub, priv);
  syncPushPlacement();
}

try {
  const opened = await openStore("player");
  store = opened.store;
  window.__uid = opened.user.uid;
  store.playerId = sessionStorage.getItem(`akwolf-pid-${qs("room")}`) || store.playerId;
  if (typeof store.restorePlayer === "function") await store.restorePlayer();
  if (store.playerId) sessionStorage.setItem(`akwolf-pid-${qs("room")}`, store.playerId);
  joined = !!store.playerId;
  store.subscribe((s) => {
    snap = s;
    if (!isDemo()) ensurePush(snap.media);
    render();
  });
  setInterval(() => {
    if (typeof store.snapshot !== "function") return;
    snap = store.snapshot();
    if (!isDemo()) ensurePush(snap.media);
    render();
  }, 500);
  window.addEventListener("resize", syncPushPlacement);
  window.addEventListener("scroll", syncPushPlacement, true);
  document.addEventListener("click", () => requestAnimationFrame(syncPushPlacement));
  if (!isDemo()) ensurePush(snap.media);
} catch (e) {
  showErr(e.message);
}
