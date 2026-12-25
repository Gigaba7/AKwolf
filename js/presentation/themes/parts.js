import { escapeHtml } from "../../ui/dom.js";

export function detailsHtml(cue) {
  const sub = cue.sub ? `<div class="present-sub">${escapeHtml(cue.sub)}</div>` : "";
  const lead = cue.lead ? `<p class="present-lead">${escapeHtml(cue.lead)}</p>` : "";
  const lines = (cue.lines || []).map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  if (!sub && !lead && !lines) return "";
  const body = sub || lead ? `<div class="present-rules">${lines}</div>` : lines;
  return `<div class="present-more">${sub}${lead}${body}</div>`;
}
