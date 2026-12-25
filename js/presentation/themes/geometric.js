import { escapeHtml } from "../../ui/dom.js";
import { detailsHtml } from "./parts.js";

function bannerSvg(accent) {
  return `<svg class="geo-banner-art" viewBox="0 0 360 95" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <rect class="geo-bg" width="360" height="95" fill="#171C23"/>
    <path class="geo-panel geo-panel-left" d="M0 0 H94 L31 95 H0" fill="${accent}" opacity=".13"/>
    <path class="geo-panel geo-panel-right" d="M360 0 H330 L267 95 H360" fill="${accent}" opacity=".13"/>
    <path class="geo-edge geo-edge-left" d="M0 0 H33 L0 49" fill="${accent}" opacity=".8"/>
    <path class="geo-edge geo-edge-right" d="M360 48 L329 95 H360" fill="${accent}" opacity=".8"/>
    <path class="geo-line" d="M8 5 H352 M8 90 H352" vector-effect="non-scaling-stroke" stroke="${accent}" stroke-width="2" opacity=".65"/>
    <path class="geo-line-strong geo-line-tl" d="M8 5 H48" vector-effect="non-scaling-stroke" stroke="${accent}" stroke-width="7"/>
    <path class="geo-line-strong geo-line-br" d="M312 90 H352" vector-effect="non-scaling-stroke" stroke="${accent}" stroke-width="7"/>
  </svg>`;
}

export const geometricTheme = {
  id: "geometric",
  label: "Geometric — 幾何学デザイン",
  accent: {
    neutral: "#C4C9CF",
    sabotage: "#ED626A",
    rescue: "#62CDB2",
    success: "#62CDB2",
    fail: "#ED626A",
    citizen: "#7FD0A0",
    doctor: "#67AFEA",
    reunion: "#ED626A",
    draw: "#C4C9CF"
  },
  renderBanner(cue) {
    const accent = cue.accent || this.accent.neutral;
    const english = cue.english ? `<div class="geo-en">${escapeHtml(cue.english)}</div>` : "";
    const typed = cue.typed ? `<p class="present-typed">${escapeHtml(cue.typed)}</p>` : "";
    const title = cue.title ? `<h1>${escapeHtml(cue.title)}</h1>` : "";
    return `<div class="geo-banner" style="--accent:${escapeHtml(accent)}">
      ${bannerSvg(accent)}
      <div class="geo-banner-copy">${english}${typed}${title}${detailsHtml(cue)}</div>
    </div>`;
  }
};
