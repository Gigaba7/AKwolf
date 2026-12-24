import { el, iconSvg } from "./dom.js";
import { loadAudioSettings } from "./audio.js";
import { defaultConfig } from "../core/default-config.js";
import { mountRulebookFrame } from "./rulebook-bridge.js";

export function openSettings({ audio, extraTabs = [], getRulebookState, onRulebookPage, tabOrder } = {}) {
  const overlay = el("div", { class: "modal settings-modal" });
  const card = el("div", { class: "card stack" });
  const head = el("div", { class: "modal-head" });
  const tabs = el("div", { class: "tabs" });
  const body = el("div", { class: "settings-body" });
  const close = el("button", { class: "icon-btn", "aria-label": "閉じる" });
  close.append(iconSvg("close"));
  const tabNames = tabOrder || ["ルールブック", "妨害一覧", ...extraTabs.map((t) => t.name), "サウンド", "リンク"];
  const panels = {};
  let current = tabNames[0];
  let rulebookPage = 1;

  function panel(name) {
    const node = el("div", { class: "settings-panel stack" });
    node.dataset.tab = name;
    panels[name] = node;
    body.append(node);
    return node;
  }

  function renderSound() {
    const host = panel("サウンド");
    const s = loadAudioSettings();
    for (const [label, key] of [["全体音量", "master"], ["BGM音量", "bgm"], ["効果音（SE）音量", "se"]]) {
      const row = el("div", { class: "stack" });
      row.append(el("div", { text: label }));
      const input = el("input", { type: "range", min: "0", max: "100", value: String(s[key] ?? 0) });
      input.setAttribute("aria-label", label);
      input.addEventListener("input", () => {
        audio.applySettings({ [key]: Number(input.value) });
      });
      row.append(input);
      host.append(row);
    }
  }

  function renderRulebook() {
    const host = panel("ルールブック");
    host.classList.add("rulebook-panel");
    const frame = el("iframe", { class: "rulebook-frame", title: "ルールブック" });
    host.append(frame);
    mountRulebookFrame(frame, () => {
      const state = getRulebookState?.();
      return {
        config: state?.config || defaultConfig(),
        playerCount: state?.playerCount || state?.config?.maxPlayers || 5,
        page: rulebookPage,
        presentation: false
      };
    }, (page) => {
      rulebookPage = Math.min(12, Math.max(1, Number(page) || 1));
      onRulebookPage?.(rulebookPage);
    });
  }

  function paintSabotageList(host) {
    const state = getRulebookState?.();
    const cfg = state?.config || defaultConfig();
    const mode = cfg.sabotageMode === "uses" ? "回数制" : "ポイント制";
    const unit = cfg.sabotageMode === "uses" ? "回" : "ポイント";
    const list = (cfg.sabotages || []).filter((s) => s.enabled);
    host.innerHTML = "";
    host.append(el("p", { class: "small-note", text: `${mode}。1ラウンド最大${cfg.sabotagePerRound ?? 1}回。` }));
    if (!list.length) {
      host.append(el("p", { text: "使える妨害はありません。" }));
      return;
    }
    for (const item of list) {
      const card = el("div", { class: "sabotage-item" });
      const cost = cfg.sabotageMode === "uses" ? "1回" : `${item.cost}${unit}`;
      const head = el("div", { class: "sabotage-head" });
      head.append(el("strong", { text: item.name }), el("span", { text: cost }));
      card.append(head);
      card.append(el("p", { text: item.description || "" }));
      if (item.paramLabel) {
        const value = item.param ?? item.paramDefault;
        if (value != null && value !== "") card.append(el("p", { class: "small-note", text: `${item.paramLabel} ${value}` }));
      }
      if (item.requiresChallenge) card.append(el("p", { class: "small-note", text: "強襲があるステージだけで使えます。" }));
      if (item.blocksFist) card.append(el("p", { class: "small-note", text: "この妨害中はドクター神拳を使えません。" }));
      host.append(card);
    }
  }

  function renderSabotageList() {
    paintSabotageList(panel("妨害一覧"));
  }

  function renderLinks() {
    const host = panel("リンク");
    host.append(el("p", { class: "small-note", text: "企画・制作：人造人間ぎがば" }));
    const links = [
      ["YouTube", "https://www.youtube.com/@Gigaba7"],
      ["X", "https://x.com/GiGaBa_7"]
    ];
    for (const [label, href] of links) {
      host.append(el("a", { class: "settings-link", href, target: "_blank", rel: "noopener noreferrer", text: label }));
    }
  }

  function show(name) {
    current = name;
    for (const tab of tabNames) {
      panels[tab].classList.toggle("hidden", tab !== current);
    }
    for (const b of tabs.children) {
      b.setAttribute("aria-selected", b.dataset.tab === current ? "true" : "false");
    }
    if (current === "妨害一覧" && panels["妨害一覧"]) paintSabotageList(panels["妨害一覧"]);
    if (extraTabs.some((t) => t.name === current)) {
      panels[current].innerHTML = "";
      extraTabs.find((t) => t.name === current)?.render(panels[current]);
    }
  }

  for (const name of tabNames) {
    const b = el("button", { text: name });
    b.dataset.tab = name;
    b.addEventListener("click", () => show(name));
    tabs.append(b);
  }

  renderSound();
  renderRulebook();
  renderSabotageList();
  for (const tab of extraTabs) panel(tab.name);
  renderLinks();

  head.append(el("h2", { text: "設定" }), close);
  card.append(head, tabs, body);
  overlay.append(card);
  const closeModal = () => {
    overlay.remove();
  };
  close.onclick = closeModal;
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(); });
  document.body.append(overlay);
  show(current);
}
