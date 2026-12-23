export function $(sel, root = document) {
  return root.querySelector(sel);
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function qs(name) {
  return new URLSearchParams(location.search).get(name);
}

export function basePath() {
  const path = location.pathname.replace(/[^/]+$/, "");
  return path;
}

export function pageUrl(file, params = {}) {
  const u = new URL(file, location.href);
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") u.searchParams.set(k, v);
  }
  return u.toString();
}

export function copyText(text) {
  return navigator.clipboard.writeText(text);
}

export function iconSvg(kind) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  if (kind === "close") {
    svg.innerHTML = '<path d="M6 6l12 12M18 6L6 18"></path>';
  } else if (kind === "back") {
    svg.innerHTML = '<path d="M9 10H20v8h-3"></path><path d="M9 14L4 10l5-4"></path>';
  }
  return svg;
}

export function goBack(fallback = "./index.html") {
  const ref = document.referrer;
  if (ref) {
    try {
      if (new URL(ref).origin === location.origin) {
        history.back();
        return;
      }
    } catch {
      /* ignore invalid referrer */
    }
  }
  location.href = fallback;
}

export function twoDigit(n) {
  return String(Math.max(0, n)).padStart(2, "0");
}

export function toast(msg) {
  let box = document.getElementById("toast");
  if (!box) {
    box = el("div", { id: "toast", class: "banner" });
    document.body.append(box);
  }
  box.textContent = msg;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => box.remove(), 3200);
}
