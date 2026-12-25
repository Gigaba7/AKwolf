import { escapeHtml } from "../../ui/dom.js";
import { detailsHtml } from "./parts.js";

export const classicTheme = {
  id: "classic",
  label: "Classic — 現行デザイン",
  accent: {
    neutral: "#c4c9cf",
    sabotage: "#ff8b84",
    rescue: "#7eafd4",
    success: "#8fd4a8",
    fail: "#ff8b84",
    citizen: "#8fd4a8",
    doctor: "#7eafd4",
    reunion: "#ff8b84",
    draw: "#c4c9cf"
  },
  renderBanner(cue) {
    const kicker = cue.kicker ? `<div class="present-kicker">${escapeHtml(cue.kicker)}</div>` : "";
    const title = cue.title ? `<h1>${escapeHtml(cue.title)}</h1>` : "";
    const typed = cue.typed ? `<p class="present-typed">${escapeHtml(cue.typed)}</p>` : "";
    return `<div class="present-card classic-card" style="--accent:${escapeHtml(cue.accent || this.accent.neutral)}">${kicker}${typed}${title}${detailsHtml(cue)}</div>`;
  }
};
