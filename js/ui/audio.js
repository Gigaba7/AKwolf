const STORE = "akwolf-audio-settings";

export function loadAudioSettings() {
  try {
    return { master: 80, bgm: 60, se: 80, ...JSON.parse(localStorage.getItem(STORE) || "{}") };
  } catch {
    return { master: 80, bgm: 60, se: 80 };
  }
}

export function saveAudioSettings(s) {
  localStorage.setItem(STORE, JSON.stringify(s));
}

export class AudioBus {
  constructor({ playPublic = true } = {}) {
    this.playPublic = playPublic;
    this.settings = loadAudioSettings();
    this.config = { bgm: {}, se: {}, fadeMs: 400 };
    this.bgm = null;
    this.bgmKey = "";
    this.played = new Set();
    this.unlocked = false;
  }

  async loadConfig() {
    try {
      const res = await fetch(new URL("../../audio.config.json", import.meta.url));
      this.config = await res.json();
    } catch {
      this.config = { bgm: {}, se: {}, fadeMs: 400 };
    }
  }

  unlock() {
    this.unlocked = true;
  }

  vol(kind) {
    const master = this.settings.master / 100;
    if (kind === "bgm") return master * (this.settings.bgm / 100);
    return master * (this.settings.se / 100);
  }

  applySettings(next) {
    this.settings = { ...this.settings, ...next };
    saveAudioSettings(this.settings);
    if (this.bgm) this.bgm.volume = this.vol("bgm");
  }

  fileUrl(rel) {
    if (!rel) return "";
    return new URL(`../../${rel.replace(/^\.\//, "")}`, import.meta.url).toString();
  }

  playSe(name, eventId, opts = {}) {
    if (!this.playPublic && !opts.local && name !== "roleConfirm") return;
    if (eventId) {
      if (this.played.has(eventId + name)) return;
      this.played.add(eventId + name);
    }
    const aliases = {
      typewriter: "typewriter",
      roundStart: "roundStart",
      discussionStart: "discussionStart",
      voteTally: "voteTally",
      citizenWin: "citizenWin",
      reunionWin: "reunionWin",
      draw: "draw"
    };
    const key = aliases[name] || name;
    const rel = this.config.se?.[key] || this.config.se?.[name];
    if (!rel) return;
    const audio = new Audio(this.fileUrl(rel));
    audio.volume = this.vol("se");
    audio.play().catch(() => {});
  }

  setBgm(key) {
    if (!this.playPublic) return;
    if (this.bgmKey === key) return;
    const rel = this.config.bgm?.[key];
    const prev = this.bgm;
    this.bgmKey = key;
    if (prev) {
      prev.pause();
      this.bgm = null;
    }
    if (!rel) return;
    const audio = new Audio(this.fileUrl(rel));
    audio.loop = true;
    audio.volume = this.vol("bgm");
    this.bgm = audio;
    audio.play().catch(() => {});
  }

}

export function bgmKeyForPhase(phase) {
  if (phase === "lobby" || phase === "role") return "lobby";
  if (phase === "rules") return "rules";
  if (phase === "discussion" || phase === "vote" || phase === "runoff" || phase === "runoffWait") return "talk";
  if (phase === "result") return "result";
  return "play";
}
