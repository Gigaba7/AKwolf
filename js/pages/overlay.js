import { openStore, isDemo } from "../store/session.js";
import { AudioBus, bgmKeyForPhase } from "../ui/audio.js";
import { qs, escapeHtml } from "../ui/dom.js";
import { viewUrl, attachVdoFrame, assertPrivacyUrl } from "../vdo/vdo.js";
import { mountReel } from "../ui/reel.js";
import { stageById } from "../data/stages.js";
import { mountRulebookFrame } from "../ui/rulebook-bridge.js";
import {
  ICON, slotMeter, roundTrack, plateState, orderedPlayers, voteIcons,
  roleLabel, winnerLabel, publishedRoleLabel, roleGoalLines
} from "../ui/overlay-view.js";

const audio = new AudioBus({ playPublic: true });
await audio.loadConfig();

const stage = document.getElementById("stage");
const gameFrame = document.getElementById("gameFrame");
const side = document.getElementById("side");
const bottom = document.getElementById("bottom");
const ticker = document.getElementById("ticker");
const hist = document.getElementById("hist");
const fx = document.getElementById("fx");
const dim = document.getElementById("dim");
const skillWait = document.getElementById("skillWait");
const skillShow = document.getElementById("skillShow");
const judgeFlash = document.getElementById("judgeFlash");
const selfGuide = document.getElementById("selfGuide");
const rulebookOverlay = document.getElementById("rulebookOverlay");
let overlaySnap = null;
let fistFlashUntil = 0;
let fistFlash = null;
const SKILL_ANIM_MS = 1200;
const SKILL_HOLD_MS = 5000;
const JUDGE_FLASH_MS = 3000;
const syncRulebookOverlay = mountRulebookFrame(rulebookOverlay, () => {
  const pub = overlaySnap?.public;
  if (!pub?.overlayRulebook?.open) return null;
  return {
    config: pub.config,
    playerCount: pub.players.length || pub.config.maxPlayers,
    page: pub.overlayRulebook.page || 1,
    presentation: true
  };
});

function fit() {
  const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  const top = Math.max(0, window.innerHeight - 1080 * s);
  stage.style.transform = `translateY(${top}px) scale(${s})`;
}
window.addEventListener("resize", fit);
fit();

let myPlayerId = null;
let viewFrame = null;
let currentView = "";
let lastEvent = null;
let reel = null;
let tallyAnim = null;

function setView(pub, media) {
  const self = myPlayerId && pub.activePlayerId === myPlayerId && (pub.phase === "play" || pub.phase === "formation" || pub.phase === "prep");
  stage.classList.toggle("self-play", !!self);
  selfGuide.classList.toggle("hidden", !self);
  if (self || !pub.activePlayerId || isDemo()) {
    gameFrame.innerHTML = "";
    currentView = "";
    viewFrame = null;
    if (isDemo() && !self) {
      const mock = document.createElement("div");
      mock.className = "mock";
      mock.style.cssText = "display:grid;place-items:center;height:100%;font-size:64px;font-weight:760;letter-spacing:-0.03em;background:#1c1c1e;color:#fff";
      const name = pub.players.find((p) => p.id === pub.activePlayerId)?.name || "待機";
      mock.textContent = `デモ映像: ${name}`;
      gameFrame.append(mock);
    }
    return;
  }
  const cred = media?.[pub.activePlayerId];
  if (!cred) return;
  const key = cred.streamId;
  if (key === currentView && viewFrame) return;
  gameFrame.innerHTML = "";
  viewFrame = document.createElement("iframe");
  const url = viewUrl({ streamId: cred.streamId, password: cred.password, parentOrigin: location.origin });
  assertPrivacyUrl(url);
  attachVdoFrame(viewFrame);
  viewFrame.src = url;
  gameFrame.append(viewFrame);
  currentView = key;
}

function applyRoleTheme(role) {
  stage.classList.remove("role-citizen", "role-doctor", "role-reunion");
  if (role) stage.classList.add(`role-${role}`);
}

function paintSide(pub, priv) {
  const cfg = pub.config;
  const started = !!pub.round;
  const fistNow = started ? (pub.fistRemain ?? 0) : 0;
  const saboNow = started ? (pub.sabotageRemain ?? 0) : 0;
  const fistTotal = cfg.fistTotal ?? 3;
  const saboTotal = cfg.sabotageMode === "uses" ? (cfg.sabotageStartUses ?? 5) : (cfg.sabotageStartPoints ?? 10);
  const role = priv?.role;
  const energyClass = saboTotal > 5 ? "energy grid5" : "energy";
  const maxRounds = cfg.maxRounds ?? 5;
  const white = pub.whiteStars ?? 0;
  const black = pub.blackStars ?? 0;
  const goals = role ? roleGoalLines(role, cfg) : [];
  const roleSlot = priv?.playerId
    ? `<div class="role-slot"><div class="who">あなたの役職は……</div><div class="role">${role ? escapeHtml(roleLabel(role)) : "-"}</div><div class="goals">${goals.map((line) => `<div class="goal">${escapeHtml(line)}</div>`).join("")}</div></div>`
    : "";
  const fistValue = started ? `${fistNow}<small> / ${fistTotal}</small>` : "-";
  const saboValue = started ? `${saboNow}<small> / ${saboTotal}</small>` : "-";
  side.innerHTML = `
    ${roleSlot}
    <div class="section">
      <div class="row"><span class="k">ラウンド</span><span class="v">${started ? pub.round : "-"}<small> / ${maxRounds}</small></span></div>
      ${roundTrack(pub)}
      <div class="mini-line"><span>作戦成功 ${white}</span><span class="fail">作戦失敗 ${black}</span></div>
    </div>
    <div class="line"></div>
    <div class="section">
      <div class="row"><span class="k">ステージ</span><span class="v">${escapeHtml(pub.phase === "roulette" && !pub.roulette?.settled ? "-" : (pub.stage ? pub.stage.id : "-"))}</span></div>
      <div class="row"><span class="k">妨害</span><span class="v sub">${escapeHtml(pub.sabotage ? pub.sabotage.name : "-")}</span></div>
    </div>
    <div class="line"></div>
    <div class="section resource-stack">
      <div class="metric">
        <div class="row"><span class="k">ドクター神拳</span><span class="v">${fistValue}</span></div>
        ${started ? slotMeter(fistTotal, fistNow, "fist") : `<div class="meter fist"><span class="meter-empty">-</span></div>`}
      </div>
      <div class="metric">
        <div class="row"><span class="k">理性</span><span class="v">${saboValue}</span></div>
        ${started ? slotMeter(saboTotal, saboNow, energyClass) : `<div class="meter energy"><span class="meter-empty">-</span></div>`}
      </div>
    </div>
  `;
}

let tickerKey = "";

function tickerItems(pub) {
  const attacker = (pub.players || []).find((p) => p.id === pub.activePlayerId)?.name;
  const items = [];
  if (pub.phase === "discussion") items.push("議論中");
  else if (pub.phase === "vote" || pub.phase === "runoff") items.push("最終投票中");
  else if (pub.phase === "result" && pub.resultPublished) {
    if (pub.voteTally && tallyAnim && !tallyAnim.done) items.push("開票中");
    else items.push(winnerLabel(pub.winner));
  }
  else if (pub.phase === "result") items.push("結果公開待ち");
  else if (pub.phase === "roundResult" && pub.endReason) items.push("議論開始待ち");
  items.push(`ラウンド ${pub.round || "-"}`);
  if (pub.phase === "play" || pub.phase === "formation" || pub.phase === "prep" || pub.phase === "sabotage" || pub.phase === "fist") {
    items.push(`挑戦中 ${attacker || "-"}`);
    items.push(`ステージ ${pub.stage?.id || "-"}`);
  } else if (pub.phase === "roulette" && pub.roulette?.settled && pub.stage?.id) {
    items.push(`ステージ ${pub.stage.id}`);
  } else if (pub.phase !== "roulette" && pub.stage?.id) {
    items.push(`ステージ ${pub.stage.id}`);
  }
  return items;
}

function orderHtml(pub) {
  return `<div class="order-block"><div class="order-label">攻略順</div><div class="order-row">${(pub.order || []).map((id, i) => {
    const name = pub.players.find((p) => p.id === id)?.name || "";
    return `<div class="order-chip"><b>${i + 1}</b><span>${escapeHtml(name)}</span></div>`;
  }).join("")}</div></div>`;
}

function paintRoulette(pub) {
  const settled = !!pub.roulette?.settled || !!pub.roulette?.skipped;
  const key = `${pub.roulette?.eventId || ""}:${settled ? "settled" : "spin"}`;
  if (fx.dataset.rouletteKey !== key || !fx.querySelector("#reelHost")) {
    reel?.stop?.();
    fx.innerHTML = `<div class="roulette-board"><h1>${settled ? "ステージ決定" : "ステージ抽選"}</h1><div id="reelHost"></div>${orderHtml(pub)}</div>`;
    const host = fx.querySelector("#reelHost");
    reel = mountReel(host, { itemHeight: 108 });
    fx.dataset.rouletteKey = key;
  } else {
    const title = fx.querySelector("h1");
    if (title) title.textContent = settled ? "ステージ決定" : "ステージ抽選";
  }
  const labels = (pub.roulette?.candidateIds || []).map((id) => stageById(id)?.id || id);
  const resultIndex = Math.max(0, labels.indexOf(pub.roulette?.resultId));
  const host = fx.querySelector("#reelHost");
  if (settled || pub.roulette?.skipped) {
    reel?.stop?.();
    if (host) {
      host.classList.add("reel-window");
      host.innerHTML = `<div class="reel-result">${escapeHtml(pub.roulette?.resultId || pub.stage?.id || "-")}</div>`;
    }
  } else {
    reel.spin({ labels, resultIndex, startedAt: pub.roulette.startedAt, durationMs: pub.roulette.durationMs });
  }
}

function paintTicker(pub) {
  const items = tickerItems(pub);
  const text = items.join("\n");
  if (text === tickerKey) return;
  tickerKey = text;
  const unit = items.map((item) => `<span>${escapeHtml(item)}</span>`).join("");
  ticker.innerHTML = `<div class="ticker-track">${unit}</div>`;
  const track = ticker.firstElementChild;
  let copies = 1;
  while (track.scrollWidth < ticker.clientWidth && copies < 16) {
    copies += 1;
    track.innerHTML = unit.repeat(copies);
  }
  track.innerHTML += track.innerHTML;
  const distance = track.scrollWidth / 2;
  track.style.animationDuration = `${Math.max(8, distance / 29)}s`;
}

function paintBottom(pub) {
  bottom.innerHTML = "";
  const list = orderedPlayers(pub);
  const slots = list.length;
  bottom.style.setProperty("--slots", String(Math.max(slots, 1)));
  for (let i = 0; i < slots; i += 1) {
    const p = list[i];
    const chip = document.createElement("div");
    const failed = plateState(pub, p.id) === "fail";
    chip.className = "chip" + (failed ? " fail" : "") + (!failed && p.id === pub.activePlayerId ? " active" : "");
    chip.style.zIndex = String(slots - i);
    const self = myPlayerId && p.id === myPlayerId;
    chip.innerHTML = `<div class="nm">${self ? "あなた" : escapeHtml(p.name)}</div>`;
    bottom.append(chip);
  }
}

function tallyPlayers(pub) {
  return pub.players || [];
}

function publishedNameHtml(pub, player) {
  const role = pub.publishedRoles?.[player.id];
  const label = role ? publishedRoleLabel(role) : "";
  const cls = role ? ` role-${role}` : "";
  return `<div class="nm${cls}"><span class="who">${escapeHtml(player.name)}</span>${label ? `<span class="role">(${escapeHtml(label)})</span>` : ""}</div>`;
}

function publishedRoleBoard(pub) {
  if (!pub.publishedRoles) return "";
  return `<div class="tally role-board">${tallyPlayers(pub).map((p) => `<div class="tally-item">${publishedNameHtml(pub, p)}</div>`).join("")}</div>`;
}

function tallyHtml(pub, shown) {
  if (!pub.voteTally) return "";
  return `<div class="tally">${tallyPlayers(pub).map((p) => {
    const n = shown ? (shown[p.id] || 0) : (pub.voteTally[p.id] || 0);
    return `<div class="tally-item" data-pid="${escapeHtml(p.id)}">${voteIcons(n) || `<div class="votes"></div>`}${publishedNameHtml(pub, p)}</div>`;
  }).join("")}</div>`;
}

function stopTallyAnim() {
  if (tallyAnim?.timer) clearTimeout(tallyAnim.timer);
  tallyAnim = null;
}

function startTallyAnim(pub) {
  const key = `${pub.gameId || ""}:${JSON.stringify(pub.voteTally || {})}`;
  if (tallyAnim?.key === key) return tallyAnim;
  stopTallyAnim();
  const queue = [];
  for (const p of tallyPlayers(pub)) {
    const n = pub.voteTally?.[p.id] || 0;
    for (let i = 0; i < n; i += 1) queue.push(p.id);
  }
  tallyAnim = { key, queue, index: 0, shown: {}, done: queue.length === 0, timer: null };
  const step = () => {
    if (!tallyAnim || tallyAnim.key !== key) return;
    if (tallyAnim.index >= tallyAnim.queue.length) {
      tallyAnim.done = true;
      tallyAnim.timer = null;
      if (overlaySnap) paint(overlaySnap);
      return;
    }
    const id = tallyAnim.queue[tallyAnim.index];
    tallyAnim.shown[id] = (tallyAnim.shown[id] || 0) + 1;
    tallyAnim.index += 1;
    const host = fx.querySelector(`.tally-item[data-pid="${CSS.escape(id)}"]`);
    if (host) {
      const votes = host.querySelector(".votes") || Object.assign(document.createElement("div"), { className: "votes" });
      if (!votes.parentNode) host.prepend(votes);
      votes.insertAdjacentHTML("beforeend", ICON.person);
    }
    tallyAnim.timer = setTimeout(step, 420);
  };
  tallyAnim.timer = setTimeout(step, 360);
  return tallyAnim;
}

function paint(snap) {
  overlaySnap = snap;
  const pub = snap.public;
  if (!pub) return;
  const priv = snap.private;
  applyRoleTheme(priv?.role || null);
  audio.setBgm(bgmKeyForPhase(pub.phase));
  if (pub.lastEventId && pub.lastEventId !== lastEvent) {
    const events = pub.events || [];
    const start = lastEvent ? events.findIndex((e) => e.id === lastEvent) + 1 : events.length - 1;
    lastEvent = pub.lastEventId;
    for (const ev of events.slice(Math.max(0, start))) {
      if (ev?.type === "sabotage") audio.playSe("sabotage", ev.id);
      if (ev?.type === "fist") {
        audio.playSe("fist", ev.id);
        fistFlash = ev;
        fistFlashUntil = (ev.t || Date.now()) + SKILL_ANIM_MS + SKILL_HOLD_MS;
      }
      if (ev?.type === "clearSuccess") audio.playSe("clearSuccess", ev.id);
      if (ev?.type === "clearFail") audio.playSe("clearFail", ev.id);
      if (ev?.type === "whiteStar") audio.playSe("whiteStar", ev.id);
      if (ev?.type === "blackStar") audio.playSe("blackStar", ev.id);
      if (ev?.type === "result") audio.playSe("result", ev.id);
    }
  }
  setView(pub, snap.media);
  paintSide(pub, priv);
  paintBottom(pub);
  hist.classList.add("hidden");

  if (pub.phase !== "result") {
    stopTallyAnim();
    delete fx.dataset.tallyKey;
    delete fx.dataset.resultKey;
  }
  if (pub.phase !== "roulette") {
    reel?.stop?.();
    delete fx.dataset.rouletteKey;
  }
  fx.classList.add("hidden");
  fx.classList.remove("win-citizen", "win-reunion", "win-draw", "stage-cover");
  const bookOpen = !!pub.overlayRulebook?.open;
  rulebookOverlay.classList.toggle("hidden", !bookOpen);
  if (bookOpen) syncRulebookOverlay();
  const coverPhases = ["lobby", "rules", "role", "roulette", "discussion", "vote", "runoff", "runoffWait", "result", "dissolved"];
  if (bookOpen) {
    dim.classList.remove("hidden");
  } else if (coverPhases.includes(pub.phase) || pub.paused) {
    if (pub.paused) {
      fx.classList.remove("hidden");
      fx.textContent = pub.pauseReason || "一時停止";
    } else if (pub.phase === "rules") {
      fx.classList.remove("hidden");
      fx.innerHTML = "<div><h1>ルール説明</h1></div>";
    } else {
      fx.classList.remove("hidden");
      if (pub.phase === "dissolved" || pub.status === "dissolved") fx.innerHTML = "<div><h1>解散</h1></div>";
      else if (pub.phase === "lobby") fx.innerHTML = `<div><h1>待機</h1><p>${pub.players.map((p) => escapeHtml(p.name)).join(" / ")}</p></div>`;
      else if (pub.phase === "role") fx.innerHTML = "<div><h1>役職確認</h1></div>";
      else if (pub.phase === "roulette") {
        paintRoulette(pub);
      } else if (pub.phase === "discussion") fx.innerHTML = `<div><h1>議論</h1><p>${Math.ceil(Math.max(0, (pub.timer?.endsAt || 0) - Date.now()) / 1000)}</p></div>`;
      else if (pub.phase === "vote" || pub.phase === "runoff") fx.innerHTML = "<div><h1>最終投票</h1></div>";
      else if (pub.phase === "runoffWait") fx.innerHTML = "<div><h1>同票</h1></div>";
      else if (pub.phase === "result") {
        fx.classList.add("stage-cover");
        if (!pub.resultPublished) {
          stopTallyAnim();
          fx.innerHTML = "<div><h1>結果公開待ち</h1></div>";
        } else if (pub.voteTally) {
          const anim = startTallyAnim(pub);
          const title = anim.done ? winnerLabel(pub.winner) : "開票";
          if (anim.done && pub.winner) fx.classList.add(`win-${pub.winner}`);
          if (!fx.querySelector(".tally") || fx.dataset.tallyKey !== anim.key) {
            fx.innerHTML = `<div><h1>${escapeHtml(title)}</h1>${tallyHtml(pub, anim.done ? null : anim.shown)}</div>`;
            fx.dataset.tallyKey = anim.key;
          } else {
            const h1 = fx.querySelector("h1");
            if (h1) h1.textContent = title;
          }
        } else {
          stopTallyAnim();
          if (pub.winner) fx.classList.add(`win-${pub.winner}`);
          const resultKey = `win:${pub.winner || ""}:${JSON.stringify(pub.publishedRoles || {})}`;
          if (fx.dataset.resultKey !== resultKey) {
            fx.innerHTML = `<div><h1>${escapeHtml(winnerLabel(pub.winner))}</h1>${publishedRoleBoard(pub)}</div>`;
            fx.dataset.resultKey = resultKey;
          }
        }
      }
    }
  }
  const rouletteOn = pub.phase === "roulette" && !bookOpen && !pub.paused;
  stage.classList.toggle("is-roulette", rouletteOn);
  stage.classList.toggle("roulette-settled", rouletteOn && !!pub.roulette?.settled);
  paintTicker(pub);
  paintSkillOverlay(pub);
}

function hideSkillOverlay(keepDim = false) {
  if (!keepDim) dim.classList.add("hidden");
  skillWait.classList.add("hidden");
  skillShow.classList.add("hidden");
  skillShow.classList.remove("compact", "sabotage", "fist");
  delete skillWait.dataset.phase;
  delete skillShow.dataset.key;
}

function hideJudgeFlash() {
  judgeFlash.classList.add("hidden");
  judgeFlash.classList.remove("success", "fail");
  delete judgeFlash.dataset.key;
}

function latestJudgeEvent(pub) {
  return [...(pub.events || [])].reverse().find((e) => e.type === "clearSuccess" || e.type === "clearFail") || null;
}

function paintJudgeFlash(pub) {
  const ev = latestJudgeEvent(pub);
  if (!ev || Date.now() >= (ev.t || 0) + JUDGE_FLASH_MS) {
    hideJudgeFlash();
    return false;
  }
  const name = pub.players.find((p) => p.id === ev.payload?.playerId)?.name || "";
  const success = ev.type === "clearSuccess";
  const key = ev.id;
  judgeFlash.classList.remove("hidden");
  judgeFlash.classList.toggle("success", success);
  judgeFlash.classList.toggle("fail", !success);
  if (judgeFlash.dataset.key !== key) {
    judgeFlash.dataset.key = key;
    judgeFlash.innerHTML = `<div><h1>${success ? "攻略成功" : "攻略失敗"}</h1>${name ? `<p>${escapeHtml(name)}</p>` : ""}</div>`;
  }
  return true;
}

function paintSkillWait(phase) {
  dim.classList.remove("hidden");
  skillWait.classList.remove("hidden");
  skillShow.classList.add("hidden");
  skillShow.classList.remove("compact", "sabotage", "fist");
  delete skillShow.dataset.key;
  if (skillWait.dataset.phase !== phase) {
    skillWait.dataset.phase = phase;
    const label = phase === "sabotage" ? "レユニオンが操作中です" : "ドクターが操作中です";
    skillWait.innerHTML = `<div class="skill-wait-copy">${label}<span class="wait-dots" aria-hidden="true"></span></div>`;
  }
}

function paintSkillShow({ key, kind, compact, kicker, title, lines }) {
  dim.classList.add("hidden");
  skillWait.classList.add("hidden");
  delete skillWait.dataset.phase;
  skillShow.classList.remove("hidden");
  skillShow.classList.toggle("compact", !!compact);
  skillShow.classList.toggle("sabotage", kind === "sabotage");
  skillShow.classList.toggle("fist", kind === "fist");
  if (skillShow.dataset.key === key) return;
  skillShow.dataset.key = key;
  const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  skillShow.innerHTML = `<div class="skill-flash"></div><div class="skill-ring"></div><div class="skill-ring delay"></div><div class="skill-card"><div class="skill-kicker">${escapeHtml(kicker)}</div><h1>${escapeHtml(title)}</h1>${body}</div>`;
}

function skillEventUntil(pub, type) {
  const ev = [...(pub.events || [])].reverse().find((e) => e.type === type);
  return (ev?.t || Date.now()) + SKILL_ANIM_MS + SKILL_HOLD_MS;
}

function paintSkillOverlay(pub) {
  if (pub.overlayRulebook?.open) {
    hideJudgeFlash();
    hideSkillOverlay(true);
    return;
  }
  if (paintJudgeFlash(pub)) {
    hideSkillOverlay();
    selfGuide.classList.add("hidden");
    return;
  }
  const operating = !pub.paused && (pub.phase === "sabotage" || pub.phase === "fist");
  if (operating) {
    paintSkillWait(pub.phase);
    selfGuide.classList.add("hidden");
    return;
  }
  if (fistFlash && pub.lastEventId === fistFlash.id && Date.now() < fistFlashUntil) {
    const target = pub.players.find((p) => p.id === fistFlash.payload?.targetId)?.name || "";
    paintSkillShow({
      key: `fist:${fistFlash.id}`,
      kind: "fist",
      compact: false,
      kicker: "ドクター神拳",
      title: "失敗を取り消しました",
      lines: [`対象 ${target}`, `残り ${fistFlash.payload?.remain ?? "-"}回`]
    });
    return;
  }
  if (pub.sabotage && (pub.phase === "formation" || pub.phase === "play" || pub.phase === "fist") && Date.now() < skillEventUntil(pub, "sabotage")) {
    const target = pub.players.find((p) => p.id === pub.sabotage.targetId)?.name || "";
    paintSkillShow({
      key: `sabotage:${pub.sabotage.id}:${pub.sabotage.targetId}:${pub.round}:${pub.turnIndex}`,
      kind: "sabotage",
      compact: false,
      kicker: "妨害発動",
      title: pub.sabotage.name,
      lines: [pub.sabotage.description || "", `対象 ${target}`].filter(Boolean)
    });
    return;
  }
  hideSkillOverlay();
}

try {
  const { store } = await openStore("overlay");
  const token = qs("pair");
  if (token) {
    const ok = await store.pairOverlay(token);
    if (!ok) throw new Error("OBSペアリングに失敗しました。");
    const state = store.read?.();
    myPlayerId = store.playerId || state?.overlayPairs?.[token]?.playerId || null;
  } else if (typeof store.joinPublicOverlay === "function") {
    await store.joinPublicOverlay();
    myPlayerId = null;
  }
  store.subscribe((snap) => {
    if (!myPlayerId && snap.public) {
      const token2 = qs("pair");
      myPlayerId = store.read?.()?.overlayPairs?.[token2]?.playerId || snap.private?.playerId || myPlayerId;
    }
    if (snap.private?.playerId) myPlayerId = snap.private.playerId;
    paint(snap);
  });
  setInterval(() => store.snapshot && paint(store.snapshot()), 500);
} catch (e) {
  fx.classList.remove("hidden");
  fx.textContent = e.message;
}
