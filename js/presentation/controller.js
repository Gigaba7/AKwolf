import { resolvePresentationCue } from "./event-model.js";
import { getTheme } from "./registry.js";
import { TYPEWRITER_SE_GAP_MS, normalizeThemeId } from "./timings.js";

export class PresentationController {
  constructor({ audio } = {}) {
    this.audio = audio;
    this.lastCueId = "";
    this.lastTyped = "";
    this.lastTypeSeAt = 0;
    this.played = new Set();
  }

  reset() {
    this.lastCueId = "";
    this.lastTyped = "";
    this.played.clear();
  }

  resolve(input) {
    return resolvePresentationCue(input);
  }

  paint(host, cue) {
    if (!host) return;
    if (!cue) {
      this.leave(host);
      return;
    }
    const theme = getTheme(cue.themeId);
    this.cancelLeave(host);
    host.classList.remove("hidden");
    host.dataset.theme = normalizeThemeId(cue.themeId);
    host.dataset.cue = cue.id;
    host.dataset.kind = cue.kind;
    if (cue.role) host.dataset.role = cue.role;
    else host.removeAttribute("data-role");
    const structureKey = [cue.id, cue.themeId, cue.title, cue.english, cue.accent, cue.role, cue.kicker, cue.sub, cue.lead, (cue.lines || []).join("|")].join("::");
    const paintKey = `${structureKey}::${cue.typed ?? ""}`;
    if (host.dataset.paintKey !== paintKey) {
      const typedOnly = host.dataset.structureKey === structureKey && !!cue.typed && host.querySelector(".present-typed");
      if (typedOnly) {
        host.querySelector(".present-typed").textContent = cue.typed;
      } else {
        host.classList.toggle("is-update", host.dataset.cueKey === cue.id);
        host.innerHTML = theme.renderBanner(cue);
      }
      host.dataset.paintKey = paintKey;
      host.dataset.structureKey = structureKey;
      host.dataset.cueKey = cue.id;
    }
    this.playCueAudio(cue);
  }

  playCueAudio(cue) {
    if (!this.audio || !cue) return;
    if (cue.typed && cue.typed !== this.lastTyped) {
      const now = Date.now();
      if (now - this.lastTypeSeAt >= TYPEWRITER_SE_GAP_MS) {
        this.audio.playSe("typewriter");
        this.lastTypeSeAt = now;
      }
      this.lastTyped = cue.typed;
    }
    if (cue.se && cue.se !== "typewriter") {
      const key = `${cue.id}:${cue.se}`;
      const late = Date.now() - (cue.startedAt || 0) > 600;
      if (!this.played.has(key)) {
        this.played.add(key);
        if (!late) this.audio.playSe(cue.se, cue.id);
      }
    }
    this.lastCueId = cue.id;
  }

  cancelLeave(host) {
    if (!host) return;
    if (host._leaveTimer) {
      clearTimeout(host._leaveTimer);
      host._leaveTimer = null;
    }
    host.classList.remove("is-leaving");
  }

  leave(host) {
    if (!host || host.classList.contains("hidden")) return;
    if (host.classList.contains("is-leaving")) return;
    host.classList.add("is-leaving");
    host._leaveTimer = setTimeout(() => {
      host.classList.add("hidden");
      host.classList.remove("is-leaving", "is-update");
      host.innerHTML = "";
      host.removeAttribute("data-cue");
      host.removeAttribute("data-paint-key");
      host.removeAttribute("data-structure-key");
      host.removeAttribute("data-cue-key");
      host._leaveTimer = null;
    }, 460);
  }
}
