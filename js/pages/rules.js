import { defaultConfig } from "../core/default-config.js";
import { qs, goBack } from "../ui/dom.js";
import { openStore, isDemo } from "../store/session.js";
import { mountRulebookFrame } from "../ui/rulebook-bridge.js";

const frame = document.getElementById("rulebookFrame");
const room = qs("room");
const fallback = room
  ? `./player.html?room=${encodeURIComponent(room)}${isDemo() ? "&demo=1" : ""}`
  : "./index.html";
document.getElementById("backBtn").onclick = () => goBack(fallback);

let state = {
  config: defaultConfig(),
  playerCount: defaultConfig().maxPlayers,
  page: 1,
  presentation: false
};

const sync = mountRulebookFrame(frame, () => state);

if (room) {
  openStore("player").then(({ store }) => {
    store.subscribe((snap) => {
      if (!snap.public?.config) return;
      state = {
        config: snap.public.config,
        playerCount: snap.public.players.length || snap.public.config.maxPlayers,
        page: snap.public.phase === "rules" ? (snap.public.rulesSlide || 1) : state.page,
        presentation: false
      };
      sync();
    });
  }).catch(() => {});
}
