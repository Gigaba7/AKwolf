import { el, iconSvg } from "./dom.js";

export function openConfirm({ title, body = "", confirmLabel = "実行する", danger = false } = {}) {
  return new Promise((resolve) => {
    const existing = document.querySelector(".confirm-modal");
    if (existing) existing.remove();

    const overlay = el("div", { class: "modal confirm-modal" });
    const card = el("div", { class: "card stack" });
    const head = el("div", { class: "modal-head" });
    const close = el("button", { class: "icon-btn", "aria-label": "閉じる" });
    close.append(iconSvg("close"));
    const confirm = el("button", { class: danger ? "danger" : "primary", text: confirmLabel });

    const finish = (ok) => {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
      resolve(ok);
    };
    const onKey = (e) => {
      if (e.key === "Escape") finish(false);
    };

    close.onclick = () => finish(false);
    confirm.onclick = () => finish(true);
    overlay.addEventListener("click", (e) => { if (e.target === overlay) finish(false); });
    document.addEventListener("keydown", onKey);

    head.append(el("h2", { text: title }), close);
    card.append(head);
    if (body) card.append(el("p", { class: "small-note", text: body }));
    card.append(confirm);
    overlay.append(card);
    document.body.append(overlay);
    confirm.focus();
  });
}
