import { openStore, isDemo } from "../store/session.js";
import { AudioBus } from "../ui/audio.js";
import { openSettings } from "../ui/settings.js";
import { renderHistory } from "../ui/history.js";
import { playerGoalBoard } from "../core/win-text.js";
import { openConfirm } from "../ui/confirm.js";
import { pageUrl, copyText, toast, qs, escapeHtml } from "../ui/dom.js";
import { pushUrl, attachVdoFrame, assertPrivacyUrl } from "../vdo/vdo.js";

const audio = new AudioBus({ playPublic: false });
await audio.loadConfig();

const roleName = document.getElementById("roleName");
const roleMeta = document.getElementById("roleMeta");
const winbox = document.getElementById("winbox");
const setup = document.getElementById("setup");
const play = document.getElementById("play");
const banner = document.getElementById("banner");
const error = document.getElementById("error");
const hist = document.getElementById("hist");
const vdoHold = document.getElementById("vdoHold");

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

let store;
let snap = {};
let joined = false;
let seenSelf = false;
let pushFrame = null;
let lastPhase = "";
let lastAttackerId = "";
let setupKey = "";

function showErr(msg) {
  error.textContent = msg;
  error.classList.toggle("hidden", !msg);
}

function applyRoleTheme(role) {
  document.body.className = role ? `role-${role}` : "neutral";
}

function remain(pub, priv) {
  return {
    fist: priv?.fistRemain ?? pub.fistRemain ?? 0,
    sabotage: priv?.sabotageRemain ?? pub.sabotageRemain ?? 0
  };
}

function ensurePush(media) {
  if (!media || pushFrame || isDemo()) return;
  const url = pushUrl({ streamId: media.streamId, password: media.password, parentOrigin: location.origin });
  assertPrivacyUrl(url);
  pushFrame = document.createElement("iframe");
  attachVdoFrame(pushFrame, { allowCapture: true });
  pushFrame.src = url;
  pushFrame.style.width = "100%";
  pushFrame.style.height = "360px";
  vdoHold.className = "";
  vdoHold.style.cssText = "margin:12px;height:360px";
  vdoHold.append(pushFrame);
}

function overlayUrl() {
  const room = qs("room");
  const pid = store.playerId;
  const token = sessionStorage.getItem(`akwolf-ov-${room}-${pid}`) || localStorage.getItem(`akwolf-ov-${room}-${pid}`) || "";
  return pageUrl("overlay.html", { room, pair: token, demo: isDemo() ? "1" : "" });
}

function goalList(title, items, kind) {
  if (!items.length) return "";
  return `<div class="goal-block ${kind}"><div class="goal-title">${title}</div><ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></div>`;
}

function renderGoals(role, pub, priv) {
  if (!role) {
    winbox.innerHTML = "";
    return;
  }
  const board = playerGoalBoard(role, pub.config, remain(pub, priv));
  winbox.innerHTML = `
    ${goalList("勝利条件", board.win, "win")}
    ${goalList("敗北条件", board.lose, "lose")}
  `;
}

function clearJoinState() {
  const room = qs("room");
  const pid = store.playerId;
  store.playerId = null;
  joined = false;
  seenSelf = false;
  setupKey = "";
  if (room) sessionStorage.removeItem(`akwolf-pid-${room}`);
  if (room && pid) {
    sessionStorage.removeItem(`akwolf-ov-${room}-${pid}`);
    localStorage.removeItem(`akwolf-ov-${room}-${pid}`);
  }
}

function renderSetup(pub) {
  const me = pub.players.find((p) => p.id === store.playerId);
  const key = `${joined ? "in" : "out"}:${pub.phase}:${pub.status}:${me?.sharing || ""}`;
  if (setupKey === key && setup.childNodes.length) return;
  setupKey = key;
  setup.innerHTML = "";
  if (pub.status === "dissolved" || pub.phase === "dissolved") {
    setup.append(Object.assign(document.createElement("p"), { textContent: "このルームは解散されました。" }));
    return;
  }
  if (joined && pub.phase !== "lobby") {
    return;
  }
  if (!joined) {
    if (pub.phase !== "lobby") {
      setup.append(Object.assign(document.createElement("p"), { textContent: "開始後は参加できません。" }));
      return;
    }
    const name = document.createElement("input");
    name.placeholder = "プレイヤー名";
    name.maxLength = 16;
    const btn = document.createElement("button");
    btn.className = "primary";
    btn.textContent = "参加";
    btn.onclick = async () => {
      try {
        await store.join({ uid: window.__uid, name: name.value.trim(), icon: "" });
        joined = true;
        if (store.playerId) sessionStorage.setItem(`akwolf-pid-${qs("room")}`, store.playerId);
        render();
      } catch (e) {
        showErr(e.message);
      }
    };
    setup.append(name, btn);
    return;
  }
  const share = document.createElement("button");
  share.className = "primary";
  share.textContent = isDemo() ? "デモ: 共有済みにする" : "ゲーム画面を共有";
  share.onclick = () => {
    if (isDemo()) store.send({ type: "ready", ready: !!me?.ready, sharing: "sharing" });
    else ensurePush(snap.media);
  };
  const copy = document.createElement("button");
  copy.textContent = "自分専用OBS用URLをコピー";
  copy.onclick = async () => {
    await copyText(overlayUrl());
    toast("OBS用URLをコピーしました。配信画面には出さないでください。");
  };
  const leave = document.createElement("button");
  leave.className = "danger";
  leave.textContent = "ルームを離脱";
  leave.onclick = () => leaveRoom();
  setup.append(share, copy, leave);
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
  const share = document.createElement("button");
  share.className = "primary";
  share.textContent = isDemo() ? "デモ: 共有済みにする" : "ゲーム画面を共有";
  share.onclick = () => {
    if (isDemo()) store.send({ type: "ready", ready: false, sharing: "sharing" });
    else ensurePush(snap.media);
  };
  const copy = document.createElement("button");
  copy.textContent = "自分専用OBS用URLをコピー";
  copy.onclick = async () => {
    await copyText(overlayUrl());
    toast("OBS用URLをコピーしました。配信画面には出さないでください。");
  };
  const leave = document.createElement("button");
  leave.className = "danger";
  leave.textContent = "ルームを離脱";
  leave.onclick = () => leaveRoom();
  body.append(share, copy, leave);
}

function renderPlay(pub, priv) {
  play.innerHTML = "";
  if (!joined) return;
  const me = pub.players.find((p) => p.id === store.playerId);
  if (me && pub.activePlayerId === me.id && (pub.phase === "play" || pub.phase === "formation")) {
    banner.textContent = "あなたの攻略ターンです。OBSのローカルゲームキャプチャをONにしてください。";
    banner.classList.remove("hidden");
  } else if (me && lastAttackerId === me.id && lastPhase === "play" && pub.phase !== "play") {
    banner.textContent = "攻略ターン終了。ローカルゲームキャプチャをOFFにしてください。音声も別途確認してください。";
    banner.classList.remove("hidden");
  } else if (!banner.textContent.startsWith("攻略ターン終了")) {
    banner.classList.add("hidden");
  }
  if (priv?.canSabotage) {
    play.append(Object.assign(document.createElement("h2"), { textContent: "妨害" }));
    const skip = document.createElement("button");
    skip.className = "primary";
    skip.textContent = "妨害しない";
    skip.onclick = () => store.send({ type: "sabotage", skip: true, gameId: pub.gameId });
    play.append(skip);
    for (const s of priv.sabotageChoices) {
      const b = document.createElement("button");
      b.className = "sabotage-choice";
      const cost = pub.config.sabotageMode === "cost" ? `${s.cost}ポイント` : "1回";
      b.innerHTML = `<strong>${escapeHtml(s.name)}</strong><span>${escapeHtml(cost)}</span><small>${escapeHtml(s.description || "")}</small>`;
      b.onclick = () => store.send({ type: "sabotage", sabotageId: s.id, gameId: pub.gameId });
      play.append(b);
    }
  }
  if (priv?.canFist) {
    play.append(Object.assign(document.createElement("h2"), { textContent: "ドクター神拳" }));
    const use = document.createElement("button");
    use.className = "primary";
    use.textContent = "ドクター神拳を使う";
    use.onclick = () => store.send({ type: "fist", use: true, gameId: pub.gameId });
    const keep = document.createElement("button");
    keep.textContent = "使わない";
    keep.onclick = () => store.send({ type: "fist", use: false, gameId: pub.gameId });
    play.append(use, keep);
  }
  if (pub.phase === "vote" || pub.phase === "runoff") {
    play.append(Object.assign(document.createElement("h2"), { textContent: "最終投票" }));
    if (priv?.myVote) {
      const target = pub.players.find((p) => p.id === priv.myVote);
      play.append(Object.assign(document.createElement("p"), { textContent: `${target?.name || "選択した相手"} に投票済みです。` }));
    } else {
      for (const p of pub.players) {
        if (p.id === store.playerId && !pub.config.selfVoteAllowed) continue;
        if (!pub.voteCandidates.includes(p.id)) continue;
        const b = document.createElement("button");
        b.textContent = `${p.name} に投票`;
        b.onclick = () => store.send({ type: "vote", targetId: p.id, gameId: pub.gameId });
        play.append(b);
      }
    }
  }
  if (pub.phase === "result" && pub.resultPublished) {
    const labels = { citizen: "市民陣営の勝利", reunion: "レユニオン陣営の勝利", draw: "ドロー" };
    play.append(Object.assign(document.createElement("p"), { textContent: labels[pub.winner] || pub.winner }));
  }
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
  applyRoleTheme(joined ? (priv?.role || null) : null);
  if (joined && priv?.role) {
    const labels = { citizen: "市民", doctor: "ドクター", reunion: "レユニオン" };
    const faction = priv.faction === "reunion" ? "レユニオン陣営" : "市民陣営";
    roleName.textContent = labels[priv.role];
    if (priv.role === "doctor") {
      const meta = `${escapeHtml(faction)} · <span class="term" tabindex="0" data-tip="失敗を取り消す能力">神拳</span> 残り${remain(pub, priv).fist}回`;
      if (roleMeta.innerHTML !== meta) roleMeta.innerHTML = meta;
    } else if (priv.role === "reunion") {
      const unit = pub.config.sabotageMode === "cost" ? "ポイント" : "回";
      const meta = `${escapeHtml(faction)} · <span class="term" tabindex="0" data-tip="攻略に制限をかける残り">妨害</span> 残り${remain(pub, priv).sabotage}${unit}`;
      if (roleMeta.innerHTML !== meta) roleMeta.innerHTML = meta;
    } else roleMeta.textContent = faction;
    renderGoals(priv.role, pub, priv);
  } else {
    roleName.textContent = "役職確認前";
    roleMeta.textContent = "";
    renderGoals(null, pub, priv);
  }
  renderSetup(pub);
  renderPlay(pub, priv);
  const histCard = hist.closest(".card");
  if (!joined || pub.phase === "lobby") {
    hist.innerHTML = "";
    histCard?.classList.add("hidden");
  } else {
    histCard?.classList.remove("hidden");
    renderHistory(hist, pub);
  }
  lastPhase = pub.phase;
  lastAttackerId = pub.activePlayerId || "";
}

try {
  const opened = await openStore("player");
  store = opened.store;
  window.__uid = opened.user.uid;
  store.playerId = sessionStorage.getItem(`akwolf-pid-${qs("room")}`) || store.playerId;
  joined = !!store.playerId;
  store.subscribe((s) => { snap = s; render(); });
  if (!isDemo()) ensurePush(snap.media);
} catch (e) {
  showErr(e.message);
}
