import { streamId, secretToken } from "../core/ids.js";
import { pushUrl, viewUrl, attachVdoFrame, listenVdo, requestStats, inspectRelay, assertPrivacyUrl } from "../vdo/vdo.js";

const idsEl = document.getElementById("ids");
const pushBox = document.getElementById("pushBox");
const viewBox = document.getElementById("viewBox");
const statsEl = document.getElementById("stats");

let a = null;
let b = null;
let pushFrame = null;
let viewFrame = null;

function make() {
  a = { streamId: streamId(), password: secretToken() };
  b = { streamId: streamId(), password: secretToken() };
  idsEl.textContent = "検証用IDを発行しました。秘密値は画面共有しないでください。";
}

function mountPush() {
  if (!a) make();
  pushBox.innerHTML = "";
  pushFrame = document.createElement("iframe");
  const url = pushUrl({ ...a, parentOrigin: location.origin });
  assertPrivacyUrl(url);
  attachVdoFrame(pushFrame, { allowCapture: true });
  pushFrame.src = url;
  pushFrame.style.width = "100%";
  pushFrame.style.height = "100%";
  pushBox.append(pushFrame);
}

function mountView(target, self) {
  viewBox.innerHTML = "";
  viewBox.style.background = self ? "transparent" : "#111";
  if (self) {
    viewBox.style.background = "#111";
    viewBox.textContent = pushFrame ? "自己攻略中: 上の送信プレビューを確認" : "先にゲーム画面を共有してください";
    viewFrame = null;
    return;
  }
  viewFrame = document.createElement("iframe");
  const url = viewUrl({ ...target, parentOrigin: location.origin });
  assertPrivacyUrl(url);
  attachVdoFrame(viewFrame, { allowCapture: false });
  viewFrame.src = url;
  viewFrame.style.width = "100%";
  viewFrame.style.height = "100%";
  viewBox.append(viewFrame);
  listenVdo(viewFrame, (data) => {
    if (data?.stats) statsEl.textContent = JSON.stringify(inspectRelay(data.stats), null, 2);
  });
  viewFrame.addEventListener("load", () => {
    setInterval(() => requestStats(viewFrame), 2000);
  });
}

document.getElementById("makeIds").onclick = make;
document.getElementById("startShare").onclick = mountPush;
document.getElementById("stopShare").onclick = () => { pushBox.innerHTML = ""; pushFrame = null; };
document.getElementById("viewA").onclick = () => { if (!a) make(); mountView(a, false); };
document.getElementById("viewB").onclick = () => { if (!b) make(); mountView(b, false); };
document.getElementById("viewSelf").onclick = () => mountView(null, true);
make();
