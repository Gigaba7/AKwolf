import { openStore, isDemo } from "../store/session.js";
import { AudioBus } from "../ui/audio.js";
import { openSettings } from "../ui/settings.js";
import { closeStaleConfirm, openConfirm } from "../ui/confirm.js";
import { renderHistory } from "../ui/history.js";
import { clearStarsOf, publicWinSummary, outcomeLabel } from "../core/win-text.js";
import { defaultConfig, cloneConfig } from "../core/default-config.js";
import { validateConfig, changedFromStandard } from "../core/validate-config.js";
import { lotteryPool } from "../core/stages-pool.js";
import { STAGES } from "../data/stages.js";
import { pageUrl, copyText, qs, toast, escapeHtml, twoDigit } from "../ui/dom.js";
import { mountRulebookFrame } from "../ui/rulebook-bridge.js";
import { presentationLocked } from "../core/presentation.js";
import { mountThemePreview, themeOptions } from "../presentation/preview.js";
import { normalizeThemeId } from "../presentation/timings.js";

const audio = new AudioBus({ playPublic: false });
await audio.loadConfig();

const phaseLabel = document.getElementById("phaseLabel");
const statusCard = document.getElementById("statusCard");
const leftCol = document.getElementById("leftCol");
const centerCol = document.getElementById("centerCol");
const rightCol = document.getElementById("rightCol");
const logEl = document.getElementById("log");
const hist = document.getElementById("hist");
const banner = document.getElementById("banner");
const error = document.getElementById("error");
const joinUrlText = document.getElementById("joinUrlText");
document.getElementById("toggleHist").onclick = () => hist.classList.toggle("hidden");

let store;
let snap = {};
let dirty = false;
let presentationWasLocked = false;
const rulebookCard = document.getElementById("rulebookCard");
const rulebookFrame = document.getElementById("rulebookFrame");
const syncRulebook = mountRulebookFrame(rulebookFrame, () => {
  const pub = snap.public;
  if (!pub) return null;
  return {
    config: pub.config,
    playerCount: pub.players.length || pub.config.maxPlayers,
    page: Math.min(12, Math.max(1, pub.rulesSlide || 1)),
    presentation: false
  };
});

function showErr(msg) {
  error.textContent = msg || "";
  error.classList.toggle("hidden", !msg);
}

async function gm(action) {
  const res = await store.gm({ ...action, operationId: action.operationId || `gm-${Date.now()}-${Math.random()}` });
  if (res?.error) showErr(res.error);
  else showErr("");
  return res;
}

function btn(label, action, primary = false, tip = "", disabled = false) {
  const b = document.createElement("button");
  b.textContent = label;
  if (primary) b.className = "primary";
  if (tip) b.dataset.tip = tip;
  b.disabled = disabled;
  b.onclick = () => {
    if (b.disabled) return;
    return typeof action === "function" ? action() : gm(action);
  };
  return b;
}

const PHASE_LABEL = {
  lobby: "待機",
  rules: "ルール説明",
  role: "役職確認",
  roulette: "ステージ抽選",
  sabotage: "妨害選択",
  formation: "編成中",
  play: "攻略中",
  fist: "神拳選択",
  roundResult: "ラウンド結果",
  discussion: "議論",
  vote: "最終投票",
  runoff: "決選投票",
  runoffWait: "同票",
  result: "結果発表",
  dissolved: "解散"
};

const ROLE_LABEL = { citizen: "市民", doctor: "ドクター", reunion: "レユニオン" };

function remainSeconds(pub) {
  if (!pub?.timer || pub.timer.kind === "formation") return null;
  const ms = pub.timer.paused
    ? pub.timer.remainMs
    : Math.max(0, (pub.timer.endsAt || 0) - Date.now());
  return Math.ceil(ms / 1000);
}

function paintTimer() {
  const el = document.getElementById("gmTimer");
  if (!el) return;
  const left = remainSeconds(snap.public);
  el.textContent = left == null ? "" : twoDigit(left);
  el.classList.toggle("hidden", left == null);
}

function nowDoText(pub) {
  if (presentationLocked(pub)) return "演出中です。";
  const attacker = pub.players.find((p) => p.id === pub.activePlayerId);
  const stars = clearStarsOf(pub.config);
  const map = {
    lobby: "参加者を確認します。",
    rules: "ルール説明中です。",
    role: "各自が役職を確認しています。",
    roulette: pub.roulette?.settled ? "ステージと攻略順が決まりました。" : "ステージと攻略順を抽選しています。",
    sabotage: "レユニオンが妨害を選んでいます。",
    formation: "攻略者が編成しています。",
    play: `${attacker ? attacker.name + "が" : ""}攻略中です。成功は★${stars}${stars < 3 ? "以上" : ""}です。`,
    fist: "ドクターが神拳を選んでいます。",
    roundResult: pub.endReason ? "最終投票の前です。" : "このラウンドが終わりました。",
    discussion: "議論中です。",
    vote: "最終投票中です。得票は締切まで出しません。",
    runoff: "決選投票中です。",
    runoffWait: "同票です。",
    result: pub.resultPublished ? "勝敗が確定しました。" : "投票結果が出ました。",
    dissolved: "このルームは解散されています。"
  };
  return map[pub.phase] || "表示された操作を実行してください。";
}

function lobbyChecks(pub) {
  const min = pub.config.minPlayers || 3;
  return [
    { ok: pub.players.length >= min, text: `参加者 ${pub.players.length} / ${min}人以上` }
  ];
}

function fieldLabel(text, changed) {
  const wrap = document.createElement("label");
  wrap.textContent = text + (changed ? "（標準から変更）" : "");
  if (changed) wrap.classList.add("changed");
  return wrap;
}

function numberField(form, key, label, changed, onChange) {
  const wrap = fieldLabel(label, changed.has(key));
  const input = document.createElement("input");
  input.type = "number";
  input.value = form[key];
  input.oninput = () => {
    form[key] = Number(input.value);
    if (key === "requiredClearStars") form.requireThreeStars = form.requiredClearStars >= 3;
    dirty = true;
    onChange?.();
  };
  wrap.append(input);
  return wrap;
}

function renderConfig(host, config, onSave) {
  host.innerHTML = "";
  host.classList.add("gm-config");
  const std = defaultConfig();
  const changed = new Set(changedFromStandard(config, std));
  const form = { ...cloneConfig(config) };
  if (form.requiredClearStars == null) form.requiredClearStars = form.requireThreeStars ? 3 : 1;
  form.presentationThemeId = normalizeThemeId(form.presentationThemeId);

  const section = (title) => {
    const box = document.createElement("section");
    box.className = "gm-config-section";
    box.append(Object.assign(document.createElement("h3"), { textContent: title }));
    host.append(box);
    return box;
  };
  const grid = (parent) => {
    const box = document.createElement("div");
    box.className = "gm-config-grid";
    parent.append(box);
    return box;
  };

  const basic = grid(section("基本"));
  basic.append(
    numberField(form, "maxPlayers", "最大参加人数", changed),
    numberField(form, "rarityCap", "レアリティ上限", changed),
    numberField(form, "chapterStart", "開始章", changed),
    numberField(form, "chapterEnd", "終了章", changed),
    numberField(form, "maxRounds", "最大ラウンド", changed),
    numberField(form, "requiredClearStars", "攻略成功に必要な星数", changed)
  );

  const win = section("勝敗");
  const winGrid = grid(win);
  winGrid.append(
    numberField(form, "whiteStarsToWin", "作戦成功の必要数", changed),
    numberField(form, "blackStarsToEnd", "作戦失敗の必要数", changed)
  );
  const blackOut = fieldLabel("作戦失敗が規定数・レユニオン発見時", changed.has("outcomes"));
  const blackSel = document.createElement("select");
  blackSel.innerHTML = `<option value="citizen">市民陣営の勝利</option><option value="draw">ドロー</option><option value="reunion">レユニオン陣営の勝利</option>`;
  blackSel.value = form.outcomes.blackAlive.identified;
  blackSel.onchange = () => { form.outcomes.blackAlive.identified = blackSel.value; dirty = true; };
  blackOut.append(blackSel);
  const doctorOut = fieldLabel("ドクターの失敗が確定したとき", changed.has("outcomes"));
  const doctorSel = document.createElement("select");
  doctorSel.innerHTML = `<option value="reunion">レユニオン陣営の勝利</option><option value="draw">ドロー</option><option value="citizen">市民陣営の勝利</option>`;
  doctorSel.value = form.outcomes.doctorDown.identified;
  doctorSel.onchange = () => {
    form.outcomes.doctorDown.identified = doctorSel.value;
    form.outcomes.doctorDown.missed = doctorSel.value;
    dirty = true;
  };
  doctorOut.append(doctorSel);
  winGrid.append(blackOut, doctorOut);

  const ability = section("神拳と妨害");
  const abilityGrid = grid(ability);
  abilityGrid.append(
    numberField(form, "fistTotal", "神拳回数", changed),
    numberField(form, "fistPerRoundLimit", "神拳のラウンド上限（0で制限なし）", changed)
  );
  const mode = fieldLabel("妨害方式", changed.has("sabotageMode"));
  const sel = document.createElement("select");
  sel.innerHTML = `<option value="cost">ポイント制</option><option value="uses">回数制</option>`;
  sel.value = form.sabotageMode;
  sel.onchange = () => { form.sabotageMode = sel.value; dirty = true; };
  mode.append(sel);
  abilityGrid.append(
    mode,
    numberField(form, "sabotageStartPoints", "妨害の初期ポイント", changed),
    numberField(form, "sabotageStartUses", "妨害の初期回数", changed)
  );
  const checks = document.createElement("div");
  checks.className = "gm-config-checks";
  const self = document.createElement("label");
  const cb = document.createElement("input");
  cb.type = "checkbox";
  cb.checked = form.fistSelfAllowed;
  cb.onchange = () => { form.fistSelfAllowed = cb.checked; dirty = true; };
  self.append(cb, " 神拳の自己使用を許可");
  const selfVote = document.createElement("label");
  const cb3 = document.createElement("input");
  cb3.type = "checkbox";
  cb3.checked = form.selfVoteAllowed;
  cb3.onchange = () => { form.selfVoteAllowed = cb3.checked; dirty = true; };
  selfVote.append(cb3, " 自分への投票を許可");
  checks.append(self, selfVote);
  ability.append(checks);

  const time = grid(section("制限時間"));
  time.append(
    numberField(form, "discussionSec", "議論秒", changed),
    numberField(form, "sabotageSec", "妨害受付秒", changed),
    numberField(form, "fistSec", "神拳受付秒", changed),
    numberField(form, "voteSec", "投票秒", changed)
  );

  const catalog = section("妨害カタログ");
  form.sabotages.forEach((s, i) => {
    const row = document.createElement("div");
    row.className = "gm-sabotage-row";
    const en = document.createElement("input");
    en.type = "checkbox";
    en.checked = s.enabled;
    en.onchange = () => { form.sabotages[i].enabled = en.checked; dirty = true; };
    const name = document.createElement("input");
    name.value = s.name;
    name.oninput = () => { form.sabotages[i].name = name.value; dirty = true; };
    const cost = document.createElement("input");
    cost.type = "number";
    cost.value = s.cost;
    cost.title = "消費";
    cost.oninput = () => { form.sabotages[i].cost = Number(cost.value); dirty = true; };
    row.append(en, name, cost);
    catalog.append(row);
  });

  const themeBox = section("演出デザイン");
  const themeLocked = snap.public?.status === "playing";
  const currentTheme = themeOptions().find((item) => item.id === form.presentationThemeId);
  themeBox.append(Object.assign(document.createElement("p"), {
    className: "small-note",
    textContent: `現在の選択: ${currentTheme?.label || "Classic — 現行デザイン"}`
  }));
  const themeChoice = document.createElement("div");
  themeChoice.className = "theme-choice";
  for (const item of themeOptions()) {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "presentationThemeId";
    radio.value = item.id;
    radio.checked = form.presentationThemeId === item.id;
    radio.disabled = themeLocked;
    radio.onchange = () => {
      form.presentationThemeId = item.id;
      dirty = true;
      renderConfig(host, form, onSave);
    };
    label.append(radio, item.label);
    themeChoice.append(label);
  }
  themeBox.append(themeChoice);
  if (themeLocked) {
    themeBox.append(Object.assign(document.createElement("p"), {
      className: "small-note",
      textContent: "試合中は演出デザインを変更できません。終了後、次の試合の開始前に切り替えできます。"
    }));
  }
  const previewHost = document.createElement("div");
  themeBox.append(previewHost);
  mountThemePreview(previewHost, { themeId: form.presentationThemeId, audio });

  const preview = section("この設定での確認");
  const pool = lotteryPool(form, STAGES, []);
  preview.append(Object.assign(document.createElement("p"), { className: "small-note", textContent: `抽選可能ステージ ${pool.length}件` }));
  for (const line of publicWinSummary(form, 0, 0).lines) {
    preview.append(Object.assign(document.createElement("p"), { className: "small-note", textContent: line }));
  }
  preview.append(Object.assign(document.createElement("p"), { className: "small-note", textContent: `最大${form.maxRounds}ラウンド。攻略成功は★${clearStarsOf(form)}クリア。` }));
  const v = validateConfig(form, snap.public?.players.length || null);
  if (!v.ok) preview.append(Object.assign(document.createElement("p"), { className: "error", textContent: v.errors.join(" ") }));

  const actions = document.createElement("div");
  actions.className = "gm-config-actions";
  actions.append(
    btn("標準設定に戻す", () => { dirty = true; renderConfig(host, defaultConfig(), onSave); }, false, "標準のルール設定に戻します"),
    btn("設定を保存", () => onSave(form), true, "このルームのルール設定を保存します"),
    btn("プリセットに保存", () => {
      localStorage.setItem("akwolf-preset", JSON.stringify(form));
      toast("プリセットに保存しました");
    }, false, "このブラウザに設定を保存します"),
    btn("プリセットを読み込む", () => {
      const raw = localStorage.getItem("akwolf-preset");
      if (raw) { dirty = true; renderConfig(host, JSON.parse(raw), onSave); }
    }, false, "保存したプリセットを読み込みます")
  );
  host.append(actions);
}

function turnKey(pub) {
  return [pub?.gameId, pub?.phase, pub?.round, pub?.turnIndex, pub?.activePlayerId].join(":");
}

function sameTurn(pub) {
  const key = turnKey(pub);
  return () => turnKey(snap.public) === key;
}

function phaseButtons(pub) {
  rightCol.innerHTML = "";
  rightCol.append(Object.assign(document.createElement("h2"), { textContent: "操作" }));
  const guide = document.createElement("p");
  guide.className = "now-do";
  guide.textContent = nowDoText(pub);
  rightCol.append(guide);
  const p = pub.phase;
  const locked = presentationLocked(pub);
  if (p === "lobby") {
    rightCol.append(btn("ルール説明を開始", () => {
      if (pub.players.length < (pub.config.minPlayers || 3)) {
        showErr("開始には3人以上の参加が必要です。参加URLを渡して待ってください。");
        return;
      }
      gm({ type: "startRules" });
    }, true, "参加者がそろったらルール説明へ進みます"));
  }
  if (p === "rules") {
    const page = Math.min(12, Math.max(1, pub.rulesSlide || 1));
    rightCol.append(btn("前のページ", { type: "rulesNav", index: Math.max(1, page - 1) }, false, "ルールブックを1ページ戻します", locked));
    rightCol.append(btn("次のページ", { type: "rulesNav", index: Math.min(12, page + 1) }, false, "ルールブックを1ページ進めます", locked));
    rightCol.append(Object.assign(document.createElement("p"), { className: "small-note", textContent: `ルールブック ${page} / 12` }));
    rightCol.append(btn("役職を配布", { type: "dealRoles" }, true, "参加者へ役職を配ります", locked));
  }
  if (p === "role" || (p === "roundResult" && !pub.endReason)) rightCol.append(btn("ラウンド開始", { type: "startRound" }, true, "ステージと攻略順を抽選します", locked));
  if (p === "roulette" && !pub.roulette?.settled) rightCol.append(btn("抽選演出をスキップ", { type: "skipRoulette" }, false, "抽選演出を飛ばして結果を出します", locked));
  if (p === "roulette" && pub.roulette?.settled) rightCol.append(btn("次へ進む", { type: "confirmRoulette" }, true, "決まったステージと攻略順で妨害の入力待ちへ進みます", locked));
  if (p === "sabotage") rightCol.append(btn("妨害なしで進む", { type: "resolveSabotageTimeout" }, false, "妨害がなかったものとして進めます", locked));
  if (p === "formation") rightCol.append(btn("攻略開始", { type: "startPlay" }, true, "編成確認後に攻略を始めます", locked));
  if (p === "play") {
    const stars = clearStarsOf(pub.config);
    rightCol.append(btn("成功", { type: "judge", result: "success" }, true, `★${stars}${stars < 3 ? "以上" : ""}クリアなら押します`, locked));
    rightCol.append(btn("失敗", { type: "judge", result: "fail" }, false, "クリアできなかったときに押します", locked));
  }
  if (p === "fist") rightCol.append(btn("神拳なしで確定", { type: "resolveFistTimeout" }, false, "神拳を使わずに失敗を確定します", locked));
  if (p === "roundResult" && pub.endReason) rightCol.append(btn("議論を開始", { type: "beginDiscussion" }, true, "最終投票前の議論タイマーを始めます", locked));
  if (p === "discussion") rightCol.append(btn("議論を終了", { type: "endDiscussion" }, true, "議論を打ち切って次へ進みます", locked));
  if (p === "vote" || p === "runoff") rightCol.append(btn("投票締切", { type: "closeVote" }, true, "投票を締め切って得票を出します", locked));
  if (p === "runoffWait") rightCol.append(btn("決選投票を開始", { type: "startRunoff" }, true, "同票の人だけで再投票します", locked));
  if (p === "result") {
    if (!pub.resultPublished) rightCol.append(btn("結果を公開", { type: "publishResult" }, true, "勝敗と役職を公開します"));
    rightCol.append(btn("次のゲーム", async () => {
      const ok = await openConfirm({
        title: "次のゲームへ進みますか？",
        body: "同じルームで、待機からやり直します。",
        confirmLabel: "次のゲームへ",
        isValid: sameTurn(pub)
      });
      if (ok) gm({ type: "nextGame" });
    }, !!pub.resultPublished && !locked, "同じルームで次のゲームを始めます", !pub.resultPublished || locked));
  }

  const aux = document.createElement("div");
  aux.className = "aux-actions";
  if (p === "sabotage") {
    const enabled = (pub.config.sabotages || []).filter((s) => s.enabled);
    if (enabled.length) {
      const sel = document.createElement("select");
      sel.dataset.tip = "参加者が操作できないときだけ使います";
      sel.disabled = locked;
      sel.innerHTML = enabled.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`).join("");
      aux.append(sel);
      aux.append(btn("選んだ妨害で進める", async () => {
        const ok = await openConfirm({
          title: "選んだ妨害で進めますか？",
          body: "参加者が操作できないときだけ使います。",
          confirmLabel: "この妨害で進める",
          isValid: sameTurn(pub)
        });
        if (ok) gm({ type: "forceSabotage", sabotageId: sel.value });
      }, false, "選んだ妨害を確定して進めます", locked));
    }
  }
  if (p === "fist") {
    aux.append(btn("神拳を使ったことにする", async () => {
      const ok = await openConfirm({
        title: "神拳を使ったことにしますか？",
        body: "ドクターが操作できないときだけ使います。",
        confirmLabel: "使ったことにする",
        isValid: sameTurn(pub)
      });
      if (ok) gm({ type: "forceFist", use: true });
    }, false, "ドクターが操作できないときだけ使います", locked));
  }
  if (p === "rules") {
    const bookOpen = !!pub.overlayRulebook?.open;
    aux.append(btn(bookOpen ? "ルールブック共有を止める" : "ルールブックを共有", {
      type: "shareRulebook",
      open: !bookOpen,
      page: pub.overlayRulebook?.page || pub.rulesSlide || 1
    }, false, bookOpen ? "配信画面のルールブックを閉じます" : "GMのルールブックを配信画面に出します"));
  }
  if (p !== "dissolved") {
    aux.append(btn("ルームを解散", async () => {
      const ok = await openConfirm({
        title: "ルームを解散しますか？",
        body: "参加者はこのルームへ戻れなくなります。",
        confirmLabel: "解散する",
        danger: true
      });
      if (!ok) return;
      const res = await gm({ type: "dissolve" });
      if (!res?.error) location.href = pageUrl("index.html");
    }, false, "このルームを閉じます"));
  }
  if (aux.childNodes.length) rightCol.append(aux);
}

function render() {
  const pub = snap.public;
  if (!pub) return;
  if (closeStaleConfirm()) toast("進行が変わったため、確認を閉じました");
  phaseLabel.textContent = PHASE_LABEL[pub.phase] || pub.phase;
  const stars = `${"○".repeat(pub.whiteStars)}${"×".repeat(pub.blackStars)}${"―".repeat(Math.max(0, pub.config.maxRounds - pub.whiteStars - pub.blackStars))}`;
  const waiting = pub.phase === "lobby";
  const fist = waiting ? "-" : (pub.fistRemain == null ? "非公開" : `${pub.fistRemain} / ${pub.config.fistTotal}`);
  const sabotage = waiting ? "-" : (pub.sabotageRemain == null ? "非公開" : `${pub.sabotageRemain}${pub.config.sabotageMode === "cost" ? "PT" : "回"}`);
  statusCard.innerHTML = "";
  const stats = document.createElement("div");
  stats.className = "gm-stats";
  const statItems = [
    ["ラウンド", `${pub.round || "-"} / ${pub.config.maxRounds}`],
    ["進行", stars],
    ["作戦成功", `${pub.whiteStars} / ${pub.config.whiteStarsToWin}`],
    ["作戦失敗", `${pub.blackStars} / ${pub.config.blackStarsToEnd}`],
    ["ドクター神拳", fist],
    ["妨害", sabotage]
  ];
  for (const [label, value] of statItems) {
    const item = document.createElement("div");
    item.className = "gm-stat";
    item.innerHTML = `<span>${label}</span><strong>${value}</strong>`;
    stats.append(item);
  }
  const timer = document.createElement("span");
  timer.id = "gmTimer";
  timer.className = "timer-mini hidden";
  stats.append(timer);
  statusCard.append(stats);
  const rules = document.createElement("div");
  rules.className = "gm-rules";
  for (const line of publicWinSummary(pub.config, pub.whiteStars, pub.blackStars).lines) {
    rules.append(Object.assign(document.createElement("span"), { textContent: line }));
  }
  rules.append(Object.assign(document.createElement("span"), { textContent: `成功条件 ★${clearStarsOf(pub.config)}` }));
  statusCard.append(rules);
  paintTimer();

  if (pub.status === "dissolved" || pub.phase === "dissolved") {
    banner.textContent = "このルームは解散されています。";
    banner.classList.remove("hidden");
  } else {
    banner.classList.add("hidden");
  }
  document.getElementById("joinCard")?.classList.toggle("hidden", pub.status === "dissolved" || pub.phase === "dissolved");

  leftCol.innerHTML = `<h2>参加者 ${pub.players.length}人</h2>`;
  if (!pub.players.length) leftCol.append(Object.assign(document.createElement("p"), { className: "small-note", textContent: "まだ誰も参加していません。参加URLをコピーして渡してください。" }));
  for (const p of pub.players) {
    const row = document.createElement("div");
    row.className = "player-chip" + (p.id === pub.activePlayerId ? " active" : "");
    const role = snap.gm?.roles?.[p.id];
    row.innerHTML = `<div class="avatar">${escapeHtml(p.name.slice(0, 1))}</div><div class="name"><div class="player-line"><span>${escapeHtml(p.name)}</span>${role ? `<span class="role-tag role-${role}">${ROLE_LABEL[role] || role}</span>` : ""}</div></div>`;
    if (pub.phase === "lobby") {
      const kick = document.createElement("button");
      kick.textContent = "外す";
      kick.dataset.tip = "この参加者をルームから外します";
      kick.onclick = async () => {
        const ok = await openConfirm({
          title: `${p.name} を外しますか？`,
          body: "この参加者はルームから外れます。",
          confirmLabel: "外す",
          danger: true,
          isValid: () => snap.public?.phase === "lobby" && snap.public.players.some((x) => x.id === p.id)
        });
        if (ok) gm({ type: "kick", playerId: p.id });
      };
      row.append(kick);
    }
    leftCol.append(row);
  }

  const showBook = pub.phase === "rules";
  rulebookCard.classList.toggle("hidden", !showBook);
  if (showBook) syncRulebook();
  centerCol.innerHTML = "";
  const fact = (label, value) => {
    const row = document.createElement("div");
    row.className = "gm-fact";
    row.innerHTML = `<span>${label}</span><strong>${value}</strong>`;
    return row;
  };

  if (showBook) {
    centerCol.append(Object.assign(document.createElement("h2"), { textContent: "ルール説明" }));
    centerCol.append(Object.assign(document.createElement("p"), { className: "small-note", textContent: "参加者は歯車からルールブックを開きます。" }));
    phaseButtons(pub);
    renderHistory(hist, pub);
    logEl.innerHTML = (pub.publicLog || []).slice().reverse().map((l) => `<div>${new Date(l.t).toLocaleTimeString()} ${escapeHtml(l.text)}</div>`).join("");
    return;
  }

  if (pub.phase === "lobby") {
    centerCol.append(Object.assign(document.createElement("h2"), { textContent: "開始前の確認" }));
    const list = document.createElement("ul");
    list.className = "check-list";
    for (const item of lobbyChecks(pub)) {
      const li = document.createElement("li");
      li.className = item.ok ? "check-ok" : "check-wait";
      li.textContent = item.text;
      list.append(li);
    }
    centerCol.append(list);
    centerCol.append(Object.assign(document.createElement("p"), { className: "small-note", textContent: "ルールは右上の歯車から確認・変更できます。保存してから開始してください。" }));
  } else {
    const attacker = pub.players.find((p) => p.id === pub.activePlayerId);
    centerCol.append(Object.assign(document.createElement("h2"), { textContent: "進行状況" }));
    centerCol.append(fact("攻略者", attacker ? attacker.name : "-"));
    centerCol.append(fact("ステージ", pub.stage ? `${pub.stage.id} ${pub.stage.name}` : "-"));
    centerCol.append(fact("妨害", pub.sabotage ? pub.sabotage.name : "なし"));
    centerCol.append(fact("成功条件", `★${clearStarsOf(pub.config)}${clearStarsOf(pub.config) < 3 ? "以上" : ""}クリア`));
    if (pub.phase === "vote" || pub.phase === "runoff") {
      const ballots = snap.gm?.ballots || {};
      const voted = Object.keys(ballots).length;
      centerCol.append(fact("投票済み", `${voted} / ${pub.players.length}人`));
      const waiting = pub.players.filter((p) => !ballots[p.id]).map((p) => p.name);
      if (waiting.length) centerCol.append(fact("未投票", waiting.join("、")));
    }
    if (pub.phase === "result" && !pub.resultPublished && snap.gm?.voteTally) {
      centerCol.append(Object.assign(document.createElement("h2"), { textContent: "投票結果" }));
      for (const p of pub.players) {
        const votes = snap.gm.voteTally[p.id] || 0;
        const role = ROLE_LABEL[snap.gm.roles?.[p.id]] || "";
        centerCol.append(fact(p.name, `${votes}票${role ? `　${role}` : ""}`));
      }
      centerCol.append(fact("特定", snap.gm.identified ? "成功" : "失敗"));
      centerCol.append(fact("勝敗", outcomeLabel(snap.gm.winner)));
      const missing = pub.players.filter((p) => !(snap.gm.ballots || {})[p.id]).map((p) => p.name);
      if (missing.length) centerCol.append(fact("未投票", missing.join("、")));
    }
  }
  phaseButtons(pub);
  renderHistory(hist, pub);
  logEl.innerHTML = (pub.publicLog || []).slice().reverse().map((l) => `<div>${new Date(l.t).toLocaleTimeString()} ${escapeHtml(l.text)}</div>`).join("");
}

document.getElementById("gear").onclick = () => {
  openSettings({
    audio,
    getRulebookState: () => {
      const pub = snap.public;
      if (!pub) return null;
      return {
        config: pub.config,
        playerCount: pub.players.length || pub.config.maxPlayers
      };
    },
    onRulebookPage: (page) => {
      const pub = snap.public;
      if (!pub) return;
      if (pub.phase === "rules") gm({ type: "rulesNav", index: page });
      else if (pub.overlayRulebook?.open) gm({ type: "shareRulebook", open: true, page });
    },
    tabOrder: ["ルール設定(GM)", "進行ガイド(GM)", "ルールブック", "妨害一覧", "ルーム(GM)", "サウンド", "リンク"],
    extraTabs: [{
      name: "ルール設定(GM)",
      render(body) {
        const locked = snap.public && snap.public.status === "playing";
        const cfg = locked ? (snap.gm?.nextDraft || snap.public.config) : (snap.gm?.draftConfig || defaultConfig());
        renderConfig(body, cfg, async (form) => {
          const v = validateConfig(form, snap.public?.players.length || null);
          if (!v.ok) { showErr(v.errors.join(" ")); return; }
          if (locked) await gm({ type: "saveNextDraft", config: form });
          else await gm({ type: "saveDraft", config: form, strict: true });
          dirty = false;
          toast("設定を保存しました");
        });
        if (locked) body.prepend(Object.assign(document.createElement("p"), { className: "small-note", textContent: "進行中の確定設定はロックされています。次のゲーム用の設定を編集できます。" }));
      }
    }, {
      name: "進行ガイド(GM)",
      render(body) {
        body.innerHTML = `<div class="gm-guide">
          <h3>GM進行ガイド</h3>
          <p class="small-note">GM進行画面の進め方です。ルール本文はルールブックを見てください。</p>
          <h4>開始前</h4>
          <ol class="guide-list">
            <li>参加URLをコピーして、参加者へ渡します。</li>
            <li>3人以上の参加を確認して、ルール説明を開始します。</li>
            <li>ルールブックを読み上げ、役職を配布します。</li>
          </ol>
          <h4>進行</h4>
          <ol class="guide-list">
            <li>ラウンド開始後は、妨害の入力待ち、編成確認、攻略開始の順に進みます。</li>
            <li>攻略映像を見て、成功か失敗を入力します。成功条件は設定した星数です。</li>
            <li>失敗時は神拳の入力待ちになります。操作できないときだけ、代わりのボタンで進めます。</li>
            <li>ラウンド間は次のラウンドを開始します。作戦失敗が規定数に達してドクターが残っているときだけ、議論、投票締切、結果公開の順に進めます。</li>
            <li>作戦成功が規定数に達したときとドクターの失敗確定は、最終投票を行わず結果をすぐに表示します。</li>
          </ol>
          <h4>異常時</h4>
          <ol class="guide-list">
            <li>映像が切れたら該当者へ再共有を依頼します。</li>
            <li>開催をやめるときはルームを解散します。</li>
          </ol>
        </div>`;
      }
    }, {
      name: "ルーム(GM)",
      render(body) {
        const pub = snap.public;
        if (!pub || pub.status === "dissolved" || pub.phase === "dissolved") {
          body.append(Object.assign(document.createElement("p"), { textContent: "このルームは解散されています。" }));
          return;
        }
        const dissolve = document.createElement("button");
        dissolve.className = "danger";
        dissolve.textContent = "ルームを解散";
        dissolve.onclick = async () => {
          const ok = await openConfirm({
            title: "ルームを解散しますか？",
            body: "参加者はこのルームへ戻れなくなります。",
            confirmLabel: "解散する",
            danger: true
          });
          if (!ok) return;
          const res = await gm({ type: "dissolve" });
          if (!res?.error) location.href = pageUrl("index.html");
        };
        body.append(dissolve);
      }
    }]
  });
};

window.addEventListener("beforeunload", (e) => {
  if (dirty) { e.preventDefault(); e.returnValue = ""; }
});

try {
  const opened = await openStore("gm");
  store = opened.store;
  const room = qs("room");
  const joinUrl = pageUrl("player.html", { room, demo: isDemo() ? "1" : "" });
  const overlayUrl = pageUrl("overlay.html", { room, demo: isDemo() ? "1" : "" });
  joinUrlText.textContent = joinUrl;
  document.getElementById("copyJoin").onclick = async () => {
    await copyText(joinUrl);
    toast("参加URLをコピーしました。参加者へ渡してください。");
  };
  document.getElementById("overlayLink").href = overlayUrl;
  store.subscribe((s) => {
    snap = s;
    render();
  });
  setInterval(() => {
    store.tick();
    paintTimer();
    const locked = presentationLocked(snap.public);
    if (locked !== presentationWasLocked) {
      presentationWasLocked = locked;
      render();
    }
  }, 300);
} catch (e) {
  showErr(e.message);
}
