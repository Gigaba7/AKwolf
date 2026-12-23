import { qs } from "../ui/dom.js";
import { LocalStore } from "./local-store.js";
import { initFirebase, FirebaseStore } from "./firebase-store.js";

export function isDemo() {
  return qs("demo") === "1" || qs("mode") === "demo";
}

export async function openStore(role) {
  const room = qs("room");
  if (!room) throw new Error("ルームIDがURLにありません。");
  if (isDemo()) {
    const store = new LocalStore(room, role);
    return { store, mode: "demo", user: { uid: sessionStorage.getItem("akwolf-demo-uid") || (() => {
      const uid = `demo-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem("akwolf-demo-uid", uid);
      return uid;
    })() } };
  }
  const user = await initFirebase();
  if (!user) throw new Error("Firebase設定がありません。デモは ?demo=1 を付けてください。");
  const store = new FirebaseStore(room, role, user);
  return { store, mode: "live", user };
}
