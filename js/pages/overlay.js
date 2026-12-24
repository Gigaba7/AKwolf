import { openStore } from "../store/session.js";
import { AudioBus } from "../ui/audio.js";
import { qs } from "../ui/dom.js";
import { GameStage } from "../ui/game-stage.js";

const audio = new AudioBus({ playPublic: false });
await audio.loadConfig();

const stage = new GameStage({
  audio,
  videoMode: "overlay",
  getMyPlayerId: () => myPlayerId,
  getStreams: (snap) => snap.media || {}
});

let myPlayerId = null;

try {
  const { store } = await openStore("overlay");
  const token = qs("pair");
  if (token) {
    const ok = await store.pairOverlay(token);
    if (!ok) throw new Error("OBSペアリングに失敗しました。");
    const state = store.read?.();
    myPlayerId = store.playerId || state?.overlayPairs?.[token]?.playerId || null;
  } else if (typeof store.joinPublicOverlay === "function") {
    await store.joinPublicOverlay();
    myPlayerId = null;
  }
  store.subscribe((snap) => {
    if (!myPlayerId && snap.public) {
      const token2 = qs("pair");
      myPlayerId = store.read?.()?.overlayPairs?.[token2]?.playerId || snap.private?.playerId || myPlayerId;
    }
    if (snap.private?.playerId) myPlayerId = snap.private.playerId;
    stage.paint(snap);
  });
  setInterval(() => store.snapshot && stage.paint(store.snapshot()), 500);
} catch (e) {
  const fx = document.getElementById("fx");
  fx.classList.remove("hidden");
  fx.textContent = e.message;
}
