export const VDO_ORIGIN = "https://vdo.ninja";

export function pushUrl({ streamId, password, parentOrigin }) {
  const u = new URL(VDO_ORIGIN + "/");
  u.searchParams.set("push", streamId);
  u.searchParams.set("screenshare", "");
  u.searchParams.set("privacy", "");
  u.searchParams.set("nowebsite", "");
  u.searchParams.set("password", password);
  u.searchParams.set("cleanoutput", "");
  u.searchParams.set("audiodevice", "0");
  u.searchParams.set("videodevice", "0");
  if (parentOrigin) u.searchParams.set("iframetarget", parentOrigin);
  return u.toString();
}

export function viewUrl({ streamId, password, parentOrigin }) {
  const u = new URL(VDO_ORIGIN + "/");
  u.searchParams.set("view", streamId);
  u.searchParams.set("privacy", "");
  u.searchParams.set("nowebsite", "");
  u.searchParams.set("password", password);
  u.searchParams.set("cleanoutput", "");
  u.searchParams.set("solo", "");
  u.searchParams.set("transparent", "");
  if (parentOrigin) u.searchParams.set("iframetarget", parentOrigin);
  return u.toString();
}

export function assertPrivacyUrl(url) {
  const u = new URL(url);
  if (u.origin !== VDO_ORIGIN) throw new Error("VDO.Ninja以外の送信先は許可しません。");
  if (!u.searchParams.has("privacy") && !u.searchParams.has("relay")) {
    throw new Error("TURN強制パラメータがありません。直接接続へは切り替えません。");
  }
  return true;
}

export function attachVdoFrame(iframe, { allowCapture = false } = {}) {
  iframe.allow = allowCapture
    ? "display-capture; autoplay; fullscreen"
    : "autoplay; fullscreen";
  iframe.referrerPolicy = "no-referrer";
  iframe.setAttribute("allowtransparency", "true");
}

export function listenVdo(iframe, handler) {
  const origin = VDO_ORIGIN;
  function onMsg(e) {
    if (e.origin !== origin) return;
    if (e.source !== iframe.contentWindow) return;
    handler(e.data);
  }
  window.addEventListener("message", onMsg);
  return () => window.removeEventListener("message", onMsg);
}

export function requestStats(iframe) {
  iframe.contentWindow?.postMessage({ getStats: true, cib: "stats" }, VDO_ORIGIN);
}

export function inspectRelay(stats) {
  const text = JSON.stringify(stats || {});
  const relay = /"candidateType":"relay"|relay/i.test(text);
  const hostOrSrflx = /"candidateType":"(host|srflx|prflx)"/i.test(text);
  return { relayMention: relay, directMention: hostOrSrflx, raw: stats };
}
