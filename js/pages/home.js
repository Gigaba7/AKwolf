import { createLocalRoom } from "../store/local-store.js";
import { initFirebase, createFirebaseRoom } from "../store/firebase-store.js";
import { pageUrl } from "../ui/dom.js";
import { AudioBus } from "../ui/audio.js";
import { openSettings } from "../ui/settings.js";

const err = document.getElementById("homeError");
const audio = new AudioBus({ playPublic: false });
await audio.loadConfig();

function show(e) {
  err.textContent = e.message || String(e);
  err.classList.remove("hidden");
}

document.getElementById("gear").addEventListener("click", () => openSettings({ audio }));

document.getElementById("createDemo").addEventListener("click", () => {
  const room = createLocalRoom();
  location.href = pageUrl("gm.html", { room, demo: "1" });
});

document.getElementById("createLive").addEventListener("click", async () => {
  try {
    const user = await initFirebase();
    if (!user) throw new Error("本番ルームを作れません。確認だけならデモルームを使うか、制作者に設定を依頼してください。");
    const room = await createFirebaseRoom(user);
    location.href = pageUrl("gm.html", { room });
  } catch (e) {
    show(e);
  }
});
