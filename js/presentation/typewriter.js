import { TYPEWRITER_MS, TYPEWRITER_PUNCT_MS, prefersReducedMotion } from "./timings.js";

const PUNCT = new Set(["。", "、", "…", "．", ".", ",", "!", "?", "！", "？"]);

export function graphemes(text) {
  const value = String(text || "");
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    return [...new Intl.Segmenter("ja", { granularity: "grapheme" }).segment(value)].map((part) => part.segment);
  }
  return [...value];
}

export function typewriterCount(text, elapsedMs) {
  const chars = graphemes(text);
  if (prefersReducedMotion()) return chars.length;
  let used = 0;
  let count = 0;
  for (const ch of chars) {
    used += PUNCT.has(ch) ? TYPEWRITER_PUNCT_MS : TYPEWRITER_MS;
    if (elapsedMs < used) break;
    count += 1;
  }
  return count;
}

export function typewriterDoneMs(text) {
  return graphemes(text).reduce((sum, ch) => sum + (PUNCT.has(ch) ? TYPEWRITER_PUNCT_MS : TYPEWRITER_MS), 0);
}

export function typedText(text, elapsedMs) {
  return graphemes(text).slice(0, typewriterCount(text, elapsedMs)).join("");
}
