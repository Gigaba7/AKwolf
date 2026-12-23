import { el } from "./dom.js";

const LABEL = { success: "成功", fail: "失敗", saved: "取消", skipped: "未実施" };

export function renderHistory(host, pub) {
  host.innerHTML = "";
  const table = el("table", { class: "hist" });
  const head = el("tr");
  head.append(el("th", { text: "プレイヤー" }));
  const rounds = Math.max(pub.config?.maxRounds || 5, pub.round || 0);
  for (let r = 1; r <= rounds; r += 1) head.append(el("th", { text: `R${r}` }));
  table.append(head);
  for (const p of pub.players || []) {
    const tr = el("tr");
    tr.append(el("td", { text: p.name }));
    for (let r = 1; r <= rounds; r += 1) {
      const cell = pub.history?.[r]?.cells?.[p.id];
      const td = el("td");
      if (!cell || cell.order == null) td.textContent = "—";
      else {
        const live = pub.activePlayerId === p.id && pub.round === r
          ? ({ sabotage: "準備中", formation: "編成中", play: "攻略中", fist: "判定中" }[pub.phase] || "")
          : "";
        const st = cell.status ? LABEL[cell.status] || cell.status : live;
        td.textContent = `${cell.order}${st ? " " + st : ""}`;
        if (cell.status) td.className = `st-${cell.status}`;
      }
      tr.append(td);
    }
    table.append(tr);
  }
  const meta = el("p", { class: "muted" });
  const bits = [];
  for (let r = 1; r <= (pub.round || 0); r += 1) {
    const h = pub.history?.[r];
    if (!h) continue;
    bits.push(`R${r} ${h.stageId || "—"} ${h.star === "white" ? "作戦成功" : h.star === "black" ? "作戦失敗" : ""}`);
  }
  meta.textContent = bits.join(" / ");
  host.append(table, meta);
}
