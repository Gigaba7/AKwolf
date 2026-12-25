import { isDemo } from "../store/session.js";
import { bgmKeyForPhase } from "./audio.js";
import { escapeHtml } from "./dom.js";
import { viewUrl, attachVdoFrame, assertPrivacyUrl } from "../vdo/vdo.js";
import { mountReel } from "./reel.js";
import { stageById } from "../data/stages.js";
import { mountRulebookFrame } from "./rulebook-bridge.js";
import {
  ICON, slotMeter, roundTrack, plateState, orderedPlayers, voteIcons,
  roleLabel, winnerLabel, resultTickerLabel, publishedRoleLabel, roleGoalLines, tallyRevealQueue
} from "./overlay-view.js";
import { JUDGE_FLASH_MS, SKILL_ANIM_MS, SKILL_HOLD_MS, SKILL_SHOW_MS, SKILL_SKIP_MS, matchResultWindow, presentationLocked } from "../core/presentation.js";
import { TALLY_REVEAL_HOLD_MS, TALLY_REVEAL_INTERVAL_MS, TALLY_REVEAL_START_MS } from "../presentation/timings.js";
import { PresentationController } from "../presentation/controller.js";
import { roleRevealActive } from "../presentation/event-model.js";
import { getTheme } from "../presentation/registry.js";
import { ROLE_NAME_AT_MS, normalizeThemeId } from "../presentation/timings.js";

export class GameStage {
  constructor({
    audio,
    videoMode = "overlay",
    getMyPlayerId = () => null,
    getStreams = (snap) => snap.media || {},
    showSelfPreview = null,
    hideSelfPreview = null
  } = {}) {
    this.audio = audio;
    this.videoMode = videoMode;
    this.getMyPlayerId = getMyPlayerId;
    this.getStreams = getStreams;
    this.showSelfPreview = showSelfPreview;
    this.hideSelfPreview = hideSelfPreview;
    this.stage = document.getElementById("stage");
    this.gameFrame = document.getElementById("gameFrame");
    this.side = document.getElementById("side");
    this.bottom = document.getElementById("bottom");
    this.ticker = document.getElementById("ticker");
    this.hist = document.getElementById("hist");
    this.fx = document.getElementById("fx");
    this.present = document.getElementById("present");
    this.presentation = new PresentationController({ audio });
    this.presentTimer = null;
    this.dim = document.getElementById("dim");
    this.skillWait = document.getElementById("skillWait");
    this.skillShow = document.getElementById("skillShow");
    this.judgeFlash = document.getElementById("judgeFlash");
    this.selfGuide = document.getElementById("selfGuide");
    this.rulebookOverlay = document.getElementById("rulebookOverlay");
    this.overlaySnap = null;
    this.fistFlashUntil = 0;
    this.fistFlash = null;
    this.myPlayerId = null;
    this.viewFrame = null;
    this.currentView = "";
    this.lastEvent = null;
    this.reel = null;
    this.tallyAnim = null;
    this.tickerKey = "";
    this.syncRulebookOverlay = mountRulebookFrame(this.rulebookOverlay, () => {
      const pub = this.overlaySnap?.public;
      if (!pub?.overlayRulebook?.open) return null;
      return {
        config: pub.config,
        playerCount: pub.players.length || pub.config.maxPlayers,
        page: pub.overlayRulebook.page || 1,
        presentation: true
      };
    });
    this.fit = this.fit.bind(this);
    window.addEventListener("resize", this.fit);
    this.fit();
  }

  fit() {
    if (document.body.classList.contains("player-stage") && window.innerWidth <= 900) {
      this.stage.style.transform = "none";
      return;
    }
    const s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    const top = Math.max(0, window.innerHeight - 1080 * s);
    this.stage.style.transform = `translateY(${top}px) scale(${s})`;
  }

  setView(pub, streams) {
    const myPlayerId = this.getMyPlayerId() || this.myPlayerId;
    this.myPlayerId = myPlayerId;
    const self = myPlayerId && pub.activePlayerId === myPlayerId && (pub.phase === "play" || pub.phase === "formation" || pub.phase === "prep");
    if (this.videoMode === "overlay") {
      this.stage.classList.toggle("self-play", !!self);
      this.selfGuide?.classList.toggle("hidden", !self);
    } else {
      this.stage.classList.remove("self-play");
      this.selfGuide?.classList.add("hidden");
    }
    if (self && this.videoMode === "player") {
      this.clearView();
      if (isDemo()) {
        this.stage.classList.remove("self-preview");
        this.showMock(pub);
        return;
      }
      const shown = this.showSelfPreview?.(this.gameFrame);
      this.stage.classList.toggle("self-preview", !!shown);
      if (!shown) this.showWait("自分の映像を準備しています");
      return;
    }
    this.stage.classList.remove("self-preview");
    this.hideSelfPreview?.();
    if (self || !pub.activePlayerId || isDemo()) {
      this.clearView();
      if (isDemo() && !self) this.showMock(pub);
      return;
    }
    const cred = streams?.[pub.activePlayerId];
    if (!cred) {
      this.clearView();
      this.showWait("映像を待っています");
      return;
    }
    const key = cred.streamId;
    if (key === this.currentView && this.viewFrame) return;
    this.gameFrame.innerHTML = "";
    this.viewFrame = document.createElement("iframe");
    const url = viewUrl({ streamId: cred.streamId, password: cred.password, parentOrigin: location.origin });
    assertPrivacyUrl(url);
    attachVdoFrame(this.viewFrame);
    this.viewFrame.src = url;
    this.gameFrame.append(this.viewFrame);
    this.currentView = key;
  }

  clearView() {
    this.gameFrame.innerHTML = "";
    this.currentView = "";
    this.viewFrame = null;
  }

  showMock(pub) {
    const mock = document.createElement("div");
    mock.className = "mock";
    mock.style.cssText = "display:grid;place-items:center;height:100%;font-size:64px;font-weight:760;letter-spacing:-0.03em;background:#1c1c1e;color:#fff";
    const name = pub.players.find((p) => p.id === pub.activePlayerId)?.name || "待機";
    mock.textContent = `デモ映像: ${name}`;
    this.gameFrame.append(mock);
  }

  showWait(text) {
    const mock = document.createElement("div");
    mock.className = "mock";
    mock.style.cssText = "display:grid;place-items:center;height:100%;font-size:48px;font-weight:700;background:#1c1c1e;color:#fff";
    mock.textContent = text;
    this.gameFrame.append(mock);
  }

  applyRoleTheme(role) {
    this.stage.classList.remove("role-citizen", "role-doctor", "role-reunion");
    if (role) this.stage.classList.add(`role-${role}`);
    if (this.videoMode === "player") {
      document.body.className = role ? `player-stage role-${role}` : "player-stage neutral";
    }
  }

  paintSide(pub, priv) {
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
    const roleSlot = priv?.playerId || role
      ? `<div class="role-slot"><div class="who">あなたの役職は……</div><div class="role">${role ? escapeHtml(roleLabel(role)) : "-"}</div><div class="goals">${goals.map((line) => `<div class="goal">${escapeHtml(line)}</div>`).join("")}</div></div>`
      : "";
    const fistValue = started ? `${fistNow}<small> / ${fistTotal}</small>` : "-";
    const saboValue = started ? `${saboNow}<small> / ${saboTotal}</small>` : "-";
    const gear = document.getElementById("gear");
    this.side.innerHTML = `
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
    if (gear) this.side.append(gear);
  }

  remainSeconds(pub) {
    if (!pub?.timer) return null;
    const ms = pub.timer.paused
      ? pub.timer.remainMs
      : Math.max(0, (pub.timer.endsAt || 0) - Date.now());
    return Math.ceil(ms / 1000);
  }

  talkWaitHtml(pub) {
    const sec = Number(pub.config?.discussionSec) || 300;
    const time = sec % 60 === 0 ? `${sec / 60}分` : `${sec}秒`;
    return `<div><h1>最終議論</h1><p>最終投票の前に、レユニオンを推理します。</p><p>議論時間は最大${escapeHtml(time)}です。</p><p>終了後、全員が同時に投票します。</p></div>`;
  }

  tickerItems(pub) {
    const attacker = (pub.players || []).find((p) => p.id === pub.activePlayerId)?.name;
    const items = [];
    if (pub.phase === "discussion") items.push("議論中");
    else if (pub.phase === "vote" || pub.phase === "runoff") items.push("最終投票中");
    else if (pub.phase === "result" && pub.resultPublished) {
      if (pub.voteTally && this.tallyAnim && !this.tallyAnim.done) items.push("開票中");
      else items.push(resultTickerLabel(pub));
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

  orderHtml(pub) {
    return `<div class="order-block"><div class="order-label">攻略順</div><div class="order-row">${(pub.order || []).map((id, i) => {
      const name = pub.players.find((p) => p.id === id)?.name || "";
      return `<div class="order-chip"><b>${i + 1}</b><span>${escapeHtml(name)}</span></div>`;
    }).join("")}</div></div>`;
  }

  paintRoulette(pub) {
    const settled = !!pub.roulette?.settled || !!pub.roulette?.skipped;
    const key = `${pub.roulette?.eventId || ""}:${settled ? "settled" : "spin"}`;
    const phone = document.body.classList.contains("player-stage") && window.innerWidth <= 900;
    const itemHeight = phone ? 72 : 148;
    if (this.fx.dataset.rouletteKey !== key || !this.fx.querySelector("#reelHost") || this.fx.dataset.reelHeight !== String(itemHeight)) {
      this.reel?.stop?.();
      this.fx.innerHTML = `<div class="roulette-board"><h1>${settled ? "ステージ決定" : "ステージ抽選"}</h1><div id="reelHost"></div>${this.orderHtml(pub)}</div>`;
      const host = this.fx.querySelector("#reelHost");
      this.reel = mountReel(host, { itemHeight });
      this.fx.dataset.rouletteKey = key;
      this.fx.dataset.reelHeight = String(itemHeight);
    } else {
      const title = this.fx.querySelector("h1");
      if (title) title.textContent = settled ? "ステージ決定" : "ステージ抽選";
    }
    const labels = (pub.roulette?.candidateIds || []).map((id) => stageById(id)?.id || id);
    const resultIndex = Math.max(0, labels.indexOf(pub.roulette?.resultId));
    const host = this.fx.querySelector("#reelHost");
    if (settled || pub.roulette?.skipped) {
      this.reel?.stop?.();
      if (host) {
        host.classList.add("reel-window");
        host.innerHTML = `<div class="reel-result">${escapeHtml(pub.roulette?.resultId || pub.stage?.id || "-")}</div>`;
      }
    } else if (Date.now() < (pub.roulette?.startedAt || 0)) {
      this.reel?.showIdle?.(labels);
    } else {
      this.reel.spin({ labels, resultIndex, startedAt: pub.roulette.startedAt, durationMs: pub.roulette.durationMs });
    }
  }

  cancelLayerLeave(el) {
    if (!el) return;
    if (el._leaveTimer) {
      clearTimeout(el._leaveTimer);
      el._leaveTimer = null;
    }
    el.classList.remove("is-leaving");
  }

  showFx() {
    this.cancelLayerLeave(this.fx);
    this.fx.classList.remove("hidden", "is-leaving");
  }

  hideFx() {
    this.leaveLayer(this.fx, () => {
      delete this.fx.dataset.fxKey;
    });
  }

  setFx(key, html) {
    this.showFx();
    if (this.fx.dataset.fxKey !== key) {
      this.fx.dataset.fxKey = key;
      this.fx.innerHTML = html;
    }
  }

  paintTicker(pub) {
    const items = this.tickerItems(pub);
    const text = items.join("\n");
    if (text === this.tickerKey) return;
    this.tickerKey = text;
    const unit = items.map((item) => `<span>${escapeHtml(item)}</span>`).join("");
    this.ticker.innerHTML = `<div class="ticker-track">${unit}</div>`;
    const track = this.ticker.firstElementChild;
    let copies = 1;
    while (track.scrollWidth < this.ticker.clientWidth && copies < 16) {
      copies += 1;
      track.innerHTML = unit.repeat(copies);
    }
    track.innerHTML += track.innerHTML;
    const distance = track.scrollWidth / 2;
    track.style.animationDuration = `${Math.max(8, distance / 29)}s`;
  }

  paintBottom(pub) {
    this.bottom.innerHTML = "";
    const list = orderedPlayers(pub);
    const slots = list.length;
    this.bottom.style.setProperty("--slots", String(Math.max(slots, 1)));
    for (let i = 0; i < slots; i += 1) {
      const p = list[i];
      const chip = document.createElement("div");
      const failed = plateState(pub, p.id) === "fail";
      chip.className = "chip" + (failed ? " fail" : "") + (!failed && p.id === pub.activePlayerId ? " active" : "");
      chip.style.zIndex = String(slots - i);
      const self = this.myPlayerId && p.id === this.myPlayerId;
      chip.innerHTML = `<div class="nm">${self ? "あなた" : escapeHtml(p.name)}</div>`;
      this.bottom.append(chip);
    }
  }

  tallyPlayers(pub) {
    return pub.players || [];
  }

  publishedNameHtml(pub, player, revealRole = true) {
    const role = revealRole ? pub.publishedRoles?.[player.id] : "";
    const label = role ? publishedRoleLabel(role) : "";
    const cls = role ? ` role-${role}` : "";
    return `<div class="nm${cls}"><span class="who">${escapeHtml(player.name)}</span>${label ? `<span class="role">(${escapeHtml(label)})</span>` : ""}</div>`;
  }

  publishedRoleBoard(pub) {
    if (!pub.publishedRoles) return "";
    return `<div class="tally role-board">${this.tallyPlayers(pub).map((p) => `<div class="tally-item">${this.publishedNameHtml(pub, p)}</div>`).join("")}</div>`;
  }

  tallyHtml(pub, shown, revealRole = false) {
    if (!pub.voteTally) return "";
    return `<div class="tally">${this.tallyPlayers(pub).map((p) => {
      const n = shown ? (shown[p.id] || 0) : (pub.voteTally[p.id] || 0);
      return `<div class="tally-item" data-pid="${escapeHtml(p.id)}">${voteIcons(n) || `<div class="votes"></div>`}${this.publishedNameHtml(pub, p, revealRole)}</div>`;
    }).join("")}</div>`;
  }

  stopTallyAnim() {
    if (this.tallyAnim?.timer) clearTimeout(this.tallyAnim.timer);
    this.tallyAnim = null;
  }

  startTallyAnim(pub) {
    const key = `${pub.gameId || ""}:${JSON.stringify(pub.voteTally || {})}`;
    if (this.tallyAnim?.key === key) return this.tallyAnim;
    this.stopTallyAnim();
    const queue = tallyRevealQueue(this.tallyPlayers(pub), pub.voteTally);
    this.tallyAnim = { key, queue, index: 0, shown: {}, done: false, holding: false, timer: null };
    const step = () => {
      if (!this.tallyAnim || this.tallyAnim.key !== key) return;
      if (this.tallyAnim.index >= this.tallyAnim.queue.length) {
        if (!this.tallyAnim.holding) {
          this.tallyAnim.holding = true;
          this.tallyAnim.timer = setTimeout(step, TALLY_REVEAL_HOLD_MS);
          return;
        }
        this.tallyAnim.done = true;
        this.tallyAnim.timer = null;
        if (this.overlaySnap) this.paint(this.overlaySnap);
        return;
      }
      const id = this.tallyAnim.queue[this.tallyAnim.index];
      this.tallyAnim.shown[id] = (this.tallyAnim.shown[id] || 0) + 1;
      this.tallyAnim.index += 1;
      const host = this.fx.querySelector(`.tally-item[data-pid="${CSS.escape(id)}"]`);
      if (host) {
        const votes = host.querySelector(".votes") || Object.assign(document.createElement("div"), { className: "votes" });
        if (!votes.parentNode) host.prepend(votes);
        votes.insertAdjacentHTML("beforeend", ICON.person);
      }
      if (this.tallyAnim.index >= this.tallyAnim.queue.length) {
        this.tallyAnim.holding = true;
        this.tallyAnim.timer = setTimeout(step, TALLY_REVEAL_HOLD_MS);
        return;
      }
      this.tallyAnim.timer = setTimeout(step, TALLY_REVEAL_INTERVAL_MS);
    };
    this.tallyAnim.timer = setTimeout(step, TALLY_REVEAL_START_MS);
    return this.tallyAnim;
  }

  paint(snap) {
    this.overlaySnap = snap;
    const pub = snap.public;
    if (!pub) return;
    const priv = snap.private;
    this.myPlayerId = this.getMyPlayerId() || priv?.playerId || this.myPlayerId;
    const now = Date.now();
    const themeId = normalizeThemeId(pub.config?.presentationThemeId);
    this.stage.dataset.theme = themeId;
    const hideRole = this.videoMode === "player" && roleRevealActive(pub, now) && now < ((pub.events || []).slice().reverse().find((e) => e.type === "roleDeal")?.t || 0) + ROLE_NAME_AT_MS;
    this.applyRoleTheme(hideRole ? null : (priv?.role || null));
    this.audio.setBgm(bgmKeyForPhase(pub.phase));
    if (pub.lastEventId && pub.lastEventId !== this.lastEvent) {
      const events = pub.events || [];
      const start = this.lastEvent ? events.findIndex((e) => e.id === this.lastEvent) + 1 : events.length - 1;
      this.lastEvent = pub.lastEventId;
      for (const ev of events.slice(Math.max(0, start))) {
        if (ev?.type === "sabotage") this.audio.playSe("sabotage", ev.id);
        if (ev?.type === "fist") {
          this.audio.playSe("fist", ev.id);
          this.fistFlash = ev;
          this.fistFlashUntil = (ev.t || Date.now()) + SKILL_ANIM_MS + SKILL_HOLD_MS;
        }
        if (ev?.type === "clearSuccess") this.audio.playSe("clearSuccess", ev.id);
        if (ev?.type === "clearFail") this.audio.playSe("clearFail", ev.id);
        if (ev?.type === "whiteStar") this.audio.playSe("whiteStar", ev.id);
        if (ev?.type === "blackStar") this.audio.playSe("blackStar", ev.id);
        if (ev?.type === "result") this.audio.playSe("result", ev.id);
      }
    }
    this.setView(pub, this.getStreams(snap));
    this.paintSide(pub, hideRole ? { ...(priv || {}), role: null } : priv);
    this.paintBottom(pub);
    this.hist?.classList.add("hidden");

    if (pub.phase !== "result") {
      this.stopTallyAnim();
      delete this.fx.dataset.tallyKey;
      delete this.fx.dataset.resultKey;
    }
    if (pub.phase !== "roulette") {
      this.reel?.stop?.();
      delete this.fx.dataset.rouletteKey;
    }
    this.fx.classList.remove("win-citizen", "win-reunion", "win-draw", "stage-cover", "talk-wait");
    const cue = this.presentation.resolve({ pub, priv, videoMode: this.videoMode, now });
    this.presentation.paint(this.present, cue);
    const presentBusy = !!cue || this.present.classList.contains("is-leaving");
    const bookOpen = !!pub.overlayRulebook?.open && !presentBusy;
    this.rulebookOverlay.classList.toggle("hidden", !bookOpen);
    if (bookOpen) this.syncRulebookOverlay();
    this.paintSkillOverlay(pub);
    const flashBusy = !this.skillShow.classList.contains("hidden") || !this.judgeFlash.classList.contains("hidden");
    const skillBusy = flashBusy || !this.skillWait.classList.contains("hidden");
    const resultWindow = pub.phase === "result" ? matchResultWindow(pub) : null;
    const resultHeld = !!resultWindow && now < resultWindow.end;
    const talkWait = pub.phase === "roundResult" && !!pub.endReason;
    const coverPhases = ["lobby", "rules", "roulette", "discussion", "vote", "runoff", "runoffWait", "result", "dissolved"];
    let fxVisible = false;
    if (presentBusy || (!bookOpen && (skillBusy || resultHeld))) {
      fxVisible = false;
    } else if (bookOpen) {
      this.dim.classList.remove("hidden");
    } else if (coverPhases.includes(pub.phase) || talkWait || pub.paused) {
      if (pub.paused) {
        fxVisible = true;
        this.setFx(`pause:${pub.pauseReason || ""}`, escapeHtml(pub.pauseReason || "一時停止"));
      } else if (pub.phase === "rules") {
        fxVisible = true;
        this.setFx("rules", "<div><h1>ルール説明</h1></div>");
      } else {
        if (pub.phase === "dissolved" || pub.status === "dissolved") {
          fxVisible = true;
          this.setFx("dissolved", "<div><h1>解散</h1></div>");
        } else if (pub.phase === "lobby") {
          fxVisible = true;
          this.setFx(`lobby:${pub.players.map((p) => p.name).join("|")}`, `<div><h1>待機</h1><p>${pub.players.map((p) => escapeHtml(p.name)).join(" / ")}</p></div>`);
        } else if (pub.phase === "roulette") {
          fxVisible = true;
          this.showFx();
          this.paintRoulette(pub);
        } else if (talkWait) {
          fxVisible = true;
          this.fx.classList.add("talk-wait");
          this.setFx(`talk:${pub.config?.discussionSec || ""}`, this.talkWaitHtml(pub));
        } else if (pub.phase === "discussion") {
          fxVisible = true;
          this.setFx("discussion", `<div><h1>議論</h1><p>${this.remainSeconds(pub) ?? 0}</p></div>`);
          const timer = this.fx.querySelector("p");
          if (timer) timer.textContent = String(this.remainSeconds(pub) ?? 0);
        } else if (pub.phase === "vote" || pub.phase === "runoff") {
          fxVisible = true;
          this.setFx(`vote:${pub.phase}`, `<div><h1>最終投票</h1><p>${this.remainSeconds(pub) ?? 0}</p></div>`);
          const timer = this.fx.querySelector("p");
          if (timer) timer.textContent = String(this.remainSeconds(pub) ?? 0);
        } else if (pub.phase === "runoffWait") {
          fxVisible = true;
          this.setFx("runoffWait", "<div><h1>同票</h1></div>");
        } else if (pub.phase === "result") {
          fxVisible = true;
          this.showFx();
          this.fx.classList.add("stage-cover");
          if (!pub.resultPublished) {
            this.stopTallyAnim();
            this.setFx("result-wait", "<div><h1>結果公開待ち</h1></div>");
          } else if (pub.voteTally) {
            const tallyAnim = this.startTallyAnim(pub);
            const revealed = !!tallyAnim.done;
            const title = revealed ? winnerLabel(pub.winner) : "開票";
            if (revealed && pub.winner) this.fx.classList.add(`win-${pub.winner}`);
            const tallyKey = `${pub.gameId || ""}:${JSON.stringify(pub.voteTally || {})}:${revealed ? "final" : "count"}`;
            if (!this.fx.querySelector(".tally") || this.fx.dataset.tallyKey !== tallyKey) {
              this.fx.dataset.fxKey = `tally:${tallyKey}`;
              this.fx.innerHTML = `<div><h1>${escapeHtml(title)}</h1>${this.tallyHtml(pub, revealed ? pub.voteTally : tallyAnim.shown, revealed)}</div>`;
              this.fx.dataset.tallyKey = tallyKey;
            }
          } else {
            this.stopTallyAnim();
            if (pub.winner) this.fx.classList.add(`win-${pub.winner}`);
            const resultKey = `win:${pub.winner || ""}:${JSON.stringify(pub.publishedRoles || {})}`;
            if (this.fx.dataset.resultKey !== resultKey) {
              this.fx.dataset.fxKey = resultKey;
              this.fx.innerHTML = `<div><h1>${escapeHtml(winnerLabel(pub.winner))}</h1>${this.publishedRoleBoard(pub)}</div>`;
              this.fx.dataset.resultKey = resultKey;
            }
          }
        }
      }
    }
    const rouletteOn = pub.phase === "roulette" && !bookOpen && !pub.paused;
    this.stage.classList.toggle("is-roulette", rouletteOn);
    this.stage.classList.toggle("roulette-settled", rouletteOn && !!pub.roulette?.settled);
    this.paintTicker(pub);
    if (fxVisible) this.showFx();
    else this.hideFx();
    this.ensurePresentTick(presentBusy || flashBusy || presentationLocked(pub, now));
  }

  ensurePresentTick(active) {
    if (!active) {
      if (this.presentTimer) {
        clearInterval(this.presentTimer);
        this.presentTimer = null;
      }
      return;
    }
    if (this.presentTimer) return;
    this.presentTimer = setInterval(() => {
      if (this.overlaySnap) this.paint(this.overlaySnap);
    }, 50);
  }

  leaveLayer(el, after) {
    if (!el || el.classList.contains("hidden")) {
      after?.();
      return;
    }
    if (el.classList.contains("is-leaving")) return;
    el.classList.add("is-leaving");
    clearTimeout(el._leaveTimer);
    el._leaveTimer = setTimeout(() => {
      el.classList.add("hidden");
      el.classList.remove("is-leaving", "compact", "sabotage", "fist", "none", "success", "fail");
      el._leaveTimer = null;
      after?.();
    }, 460);
  }

  hideSkillOverlay(keepDim = false) {
    if (!keepDim) this.dim.classList.add("hidden");
    this.skillWait.classList.add("hidden");
    this.skillWait.classList.remove("is-leaving");
    this.leaveLayer(this.skillShow, () => {
      delete this.skillShow.dataset.key;
    });
    delete this.skillWait.dataset.phase;
  }

  hideJudgeFlash() {
    this.leaveLayer(this.judgeFlash, () => {
      delete this.judgeFlash.dataset.key;
    });
  }

  latestJudgeEvent(pub) {
    return [...(pub.events || [])].reverse().find((e) => e.type === "clearSuccess" || e.type === "clearFail") || null;
  }

  paintJudgeFlash(pub) {
    const ev = this.latestJudgeEvent(pub);
    if (!ev || Date.now() >= (ev.t || 0) + JUDGE_FLASH_MS) {
      this.hideJudgeFlash();
      return false;
    }
    const name = pub.players.find((p) => p.id === ev.payload?.playerId)?.name || "";
    const success = ev.type === "clearSuccess";
    const key = ev.id;
    this.cancelLayerLeave(this.judgeFlash);
    this.judgeFlash.classList.remove("hidden", "is-leaving");
    this.judgeFlash.classList.toggle("success", success);
    this.judgeFlash.classList.toggle("fail", !success);
    if (this.judgeFlash.dataset.key !== key) {
      this.judgeFlash.dataset.key = key;
      const themeId = normalizeThemeId(pub.config?.presentationThemeId);
      if (themeId === "geometric") {
        const theme = getTheme(themeId);
        this.judgeFlash.innerHTML = theme.renderBanner({
          english: success ? "CLEAR" : "FAILED",
          title: success ? "攻略成功" : "攻略失敗",
          lines: name ? [name] : [],
          accent: success ? theme.accent.success : theme.accent.fail
        });
      } else {
        this.judgeFlash.innerHTML = `<div><h1>${success ? "攻略成功" : "攻略失敗"}</h1>${name ? `<p>${escapeHtml(name)}</p>` : ""}</div>`;
      }
    }
    return true;
  }

  paintSkillWait(phase) {
    this.dim.classList.remove("hidden");
    this.skillWait.classList.remove("hidden", "is-leaving");
    this.skillShow.classList.add("hidden");
    this.skillShow.classList.remove("compact", "sabotage", "fist", "none", "is-leaving");
    delete this.skillShow.dataset.key;
    const left = this.remainSeconds(this.overlaySnap?.public);
    if (this.skillWait.dataset.phase !== phase) {
      this.skillWait.dataset.phase = phase;
      const label = phase === "sabotage" ? "レユニオンが操作中です" : "ドクターが操作中です";
      this.skillWait.innerHTML = `<div class="skill-wait-stack"><div class="skill-wait-copy">${label}<span class="wait-dots" aria-hidden="true"></span></div><p class="skill-wait-timer"></p></div>`;
    }
    const timer = this.skillWait.querySelector(".skill-wait-timer");
    if (timer) timer.textContent = left == null ? "" : `残り ${left}秒`;
  }

  paintSkillShow({ key, kind, compact, kicker, title, lines }) {
    this.dim.classList.add("hidden");
    this.skillWait.classList.add("hidden");
    delete this.skillWait.dataset.phase;
    this.cancelLayerLeave(this.skillShow);
    this.skillShow.classList.remove("hidden", "is-leaving");
    this.skillShow.classList.toggle("compact", !!compact);
    this.skillShow.classList.toggle("sabotage", kind === "sabotage");
    this.skillShow.classList.toggle("fist", kind === "fist");
    this.skillShow.classList.toggle("none", kind === "sabotageSkip" || kind === "fistSkip");
    if (this.skillShow.dataset.key === key) return;
    this.skillShow.dataset.key = key;
    const themeId = normalizeThemeId(this.overlaySnap?.public?.config?.presentationThemeId);
    if (themeId === "geometric") {
      const theme = getTheme(themeId);
      const unused = kind === "sabotageSkip" || kind === "fistSkip";
      this.skillShow.innerHTML = theme.renderBanner({
        english: kind === "fist" ? "RESCUE" : kind === "fistSkip" ? "NO RESCUE" : kind === "sabotageSkip" ? "NO INTERFERENCE" : "INTERFERENCE",
        title: kind === "fist" ? "ドクター神拳" : kind === "fistSkip" ? "神拳なし" : kind === "sabotageSkip" ? "妨害なし" : "妨害発動",
        lines: unused ? lines : [title, ...lines].filter(Boolean),
        accent: kind === "fist" ? theme.accent.rescue : kind === "sabotage" ? theme.accent.sabotage : theme.accent.neutral
      });
      return;
    }
    const body = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
    this.skillShow.innerHTML = `<div class="skill-flash"></div><div class="skill-ring"></div><div class="skill-ring delay"></div><div class="skill-card"><div class="skill-kicker">${escapeHtml(kicker)}</div><h1>${escapeHtml(title)}</h1>${body}</div>`;
  }

  skillEventUntil(pub, type) {
    const ev = [...(pub.events || [])].reverse().find((e) => e.type === type);
    return (ev?.t || Date.now()) + SKILL_ANIM_MS + SKILL_HOLD_MS;
  }

  actorOperating(pub, priv) {
    if (this.videoMode !== "player") return false;
    if (pub.phase === "sabotage" && priv?.canSabotage) return true;
    if (pub.phase === "fist" && priv?.canFist) return true;
    return false;
  }

  paintSkillOverlay(pub) {
    const priv = this.overlaySnap?.private;
    if (pub.overlayRulebook?.open) {
      this.hideJudgeFlash();
      this.hideSkillOverlay(true);
      return;
    }
    if (this.paintJudgeFlash(pub)) {
      this.hideSkillOverlay();
      this.selfGuide?.classList.add("hidden");
      return;
    }
    const fist = this.latestSkillEvent(pub, "fist");
    if (fist && Date.now() < (fist.t || 0) + SKILL_SHOW_MS) {
      const target = pub.players.find((p) => p.id === fist.payload?.targetId)?.name || "";
      this.paintSkillShow({
        key: `fist:${fist.id}`,
        kind: "fist",
        compact: false,
        kicker: "ドクター神拳",
        title: "失敗を取り消しました",
        lines: [`対象 ${target}`, `残り ${fist.payload?.remain ?? "-"}回`]
      });
      return;
    }
    const operating = !pub.paused && (pub.phase === "sabotage" || pub.phase === "fist");
    if (operating) {
      if (this.actorOperating(pub, priv)) {
        this.hideSkillOverlay();
        this.dim.classList.remove("hidden");
      } else {
        this.paintSkillWait(pub.phase);
      }
      this.selfGuide?.classList.add("hidden");
      return;
    }
    if (pub.sabotage && (pub.phase === "formation" || pub.phase === "play" || pub.phase === "fist") && Date.now() < this.skillEventUntil(pub, "sabotage")) {
      const target = pub.players.find((p) => p.id === pub.sabotage.targetId)?.name || "";
      this.paintSkillShow({
        key: `sabotage:${pub.sabotage.id}:${pub.sabotage.targetId}:${pub.round}:${pub.turnIndex}`,
        kind: "sabotage",
        compact: false,
        kicker: "妨害発動",
        title: pub.sabotage.name,
        lines: [pub.sabotage.description || "", `対象 ${target}`].filter(Boolean)
      });
      return;
    }
    const fistSkip = this.latestSkillEvent(pub, "fistSkip");
    if (fistSkip && Date.now() < (fistSkip.t || 0) + SKILL_SKIP_MS) {
      const target = pub.players.find((p) => p.id === fistSkip.payload?.targetId)?.name || "";
      this.paintSkillShow({
        key: `fistSkip:${fistSkip.id}`,
        kind: "fistSkip",
        compact: false,
        kicker: "ドクター神拳",
        title: "神拳なし",
        lines: ["失敗が確定しました", target ? `対象 ${target}` : ""].filter(Boolean)
      });
      return;
    }
    const sabotageSkip = this.latestSkillEvent(pub, "sabotageSkip");
    if (sabotageSkip && Date.now() < (sabotageSkip.t || 0) + SKILL_SKIP_MS) {
      const target = pub.players.find((p) => p.id === sabotageSkip.payload?.targetId)?.name || "";
      this.paintSkillShow({
        key: `sabotageSkip:${sabotageSkip.id}`,
        kind: "sabotageSkip",
        compact: false,
        kicker: "妨害",
        title: "妨害なし",
        lines: ["妨害は発動しませんでした", target ? `対象 ${target}` : ""].filter(Boolean)
      });
      return;
    }
    this.hideSkillOverlay();
  }

  latestSkillEvent(pub, type) {
    return [...(pub.events || [])].reverse().find((e) => e.type === type) || null;
  }
}
