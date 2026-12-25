import { matchResultWindow } from "../core/presentation.js";
const ROLE_LABEL = { citizen: "市民", doctor: "ドクター", reunion: "レユニオン" };
const WIN_LABEL = {
  citizen: "市民陣営の勝利",
  reunion: "レユニオン陣営の勝利",
  draw: "ドロー"
};

export function roleLabel(role) {
  return ROLE_LABEL[role] || "";
}

export function resultTickerLabel(pub, now = Date.now()) {
  const reveal = matchResultWindow(pub);
  return reveal && now < reveal.end ? "結果発表" : winnerLabel(pub.winner);
}

export function winnerLabel(code) {
  return WIN_LABEL[code] || code || "集計済";
}

export function publishedRoleLabel(role) {
  return ROLE_LABEL[role] || role;
}

function svg(path, cls = "") {
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

export const ICON = {
  round: svg('<circle cx="12" cy="12" r="8"></circle><path d="M12 8v4l3 2"></path>'),
  hourglass: svg('<path d="M7 4h10M7 20h10"></path><path d="M8 4c0 3.4 4 4.6 4 8s-4 4.6-4 8"></path><path d="M16 4c0 3.4-4 4.6-4 8s4 4.6 4 8"></path>'),
  star: svg('<path d="M12 3.4l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.8 7.2 18.3l.9-5.4L4.2 9.1l5.4-.8z"></path>', "star"),
  fist: svg('<path d="M8 11V7.8a1.6 1.6 0 0 1 3.2 0V11"></path><path d="M11.2 10.6V6.8a1.6 1.6 0 0 1 3.2 0V11"></path><path d="M14.4 10.8V8a1.6 1.6 0 1 1 3.2 0v6.2c0 3-2.2 5.3-5.4 5.3S7 17.4 7 14.4V12"></path>'),
  bolt: svg('<path d="M13.6 1.8 4.6 13.4h6.4L9.6 22.2 19.4 10.4h-6.4z"></path>', "bolt"),
  person: svg('<circle cx="12" cy="8" r="3.2"></circle><path d="M5.5 19.2c.8-3.2 3.2-5 6.5-5s5.7 1.8 6.5 5"></path>'),
  stage: svg('<rect x="4" y="5" width="16" height="14" rx="2"></rect><path d="M8 9h8M8 13h5"></path>'),
  warn: svg('<path d="M12 4l9 16H3z"></path><path d="M12 10v4M12 16.5v.5"></path>')
};

export function pipRow(total, filled, icon, extraClass = "") {
  const n = Math.max(0, Number(total) || 0);
  const on = Math.max(0, Math.min(n, Number(filled) || 0));
  let html = `<div class="pips ${extraClass}">`;
  for (let i = 0; i < n; i += 1) {
    html += `<span class="pip${i < on ? " on" : ""}">${icon}</span>`;
  }
  return `${html}</div>`;
}

export function remainPips(count, icon, extraClass = "") {
  const n = Math.max(0, Number(count) || 0);
  if (!n) return `<div class="pips ${extraClass}"><span class="pip empty">-</span></div>`;
  return pipRow(n, n, icon, extraClass);
}

export function slotPips(total, remain, icon, extraClass = "") {
  const t = Math.max(0, Number(total) || 0);
  const left = Math.max(0, Math.min(t, Number(remain) || 0));
  if (!t) return `<div class="pips ${extraClass}"><span class="pip empty">-</span></div>`;
  let html = `<div class="pips ${extraClass}">`;
  for (let i = 0; i < t; i += 1) {
    html += i < left
      ? `<span class="pip on">${icon}</span>`
      : `<span class="pip used">-</span>`;
  }
  return `${html}</div>`;
}

export function slotMeter(total, remain, extraClass = "") {
  const t = Math.max(0, Number(total) || 0);
  const left = Math.max(0, Math.min(t, Number(remain) || 0));
  if (!t) return `<div class="meter ${extraClass}"><span class="meter-empty">-</span></div>`;
  let html = `<div class="meter ${extraClass}" aria-hidden="true">`;
  for (let i = 0; i < t; i += 1) html += `<i class="${i < left ? "on" : ""}"></i>`;
  return `${html}</div>`;
}

export function roleGoalLines(role, config) {
  if (role === "citizen") return ["攻略を成功させ、議論でレユニオンを探す。"];
  if (role === "doctor") {
    return [config?.fistSelfAllowed === false
      ? "仲間の失敗を取り消し、正体を隠す。"
      : "仲間と自分の失敗を取り消し、正体を隠す。"];
  }
  if (role === "reunion") return ["妨害で攻略を崩し、\n投票で見つからない。"];
  return [];
}

export function roundTrack(pub) {
  const max = Math.max(0, Number(pub.config?.maxRounds) || 0);
  const current = Number(pub.round) || 0;
  let html = `<div class="pips rounds">`;
  for (let i = 1; i <= max; i += 1) {
    const star = pub.history?.[i]?.star;
    if (star === "white") html += `<span class="pip mark ok">○</span>`;
    else if (star === "black") html += `<span class="pip mark ng">×</span>`;
    else if (i === current) html += `<span class="pip on now">${ICON.hourglass}</span>`;
    else html += `<span class="pip wait">${ICON.hourglass}</span>`;
  }
  return `${html}</div>`;
}

export function plateState(pub, playerId) {
  const cell = pub.history?.[pub.round]?.cells?.[playerId];
  if (cell?.status === "fail") return "fail";
  if (cell?.status === "saved") return "saved";
  if (cell?.status === "success" || cell?.status === "skipped") return "done";
  return "";
}

export function orderedPlayers(pub) {
  const byId = new Map((pub.players || []).map((p) => [p.id, p]));
  const ids = pub.order?.length ? pub.order : (pub.players || []).map((p) => p.id);
  return ids.map((id) => byId.get(id)).filter(Boolean);
}

export function tallyRevealQueue(players, voteTally) {
  const list = players || [];
  const max = Math.max(0, ...list.map((p) => Number(voteTally?.[p.id]) || 0));
  const queue = [];
  for (let round = 1; round <= max; round += 1) {
    for (const p of list) {
      if ((Number(voteTally?.[p.id]) || 0) >= round) queue.push(p.id);
    }
  }
  return queue;
}

export function voteIcons(count) {
  const n = Math.max(0, Number(count) || 0);
  if (!n) return "";
  return `<div class="votes">${ICON.person.repeat(n)}</div>`;
}
