import { getTheme, listThemes } from "./registry.js";

const PREVIEW_CUES = [
  { id: "role", label: "役職配布", cue: { kind: "role_reveal_self", english: "YOUR ROLE", kicker: "あなたの役職", title: "ドクター", sub: "市民陣営", lead: "味方を守り、正体を隠せ。", lines: [], accentKey: "doctor" } },
  { id: "round", label: "ラウンド開始", cue: { kind: "round_start", english: "ROUND START", title: "ラウンド 3", lines: [], accentKey: "neutral" } },
  { id: "sabotage", label: "妨害発動", cue: { kind: "sabotage_applied", english: "INTERFERENCE", title: "妨害発動", lines: ["少数精鋭", "対象 見本プレイヤー"], accentKey: "sabotage" } },
  { id: "sabotageSkip", label: "妨害なし", cue: { kind: "sabotage_skipped", english: "NO INTERFERENCE", title: "妨害なし", lines: ["妨害は発動しませんでした"], accentKey: "neutral" } },
  { id: "fist", label: "ドクター神拳", cue: { kind: "doctor_rescue", english: "RESCUE", title: "ドクター神拳", lines: ["失敗を取り消しました。"], accentKey: "rescue" } },
  { id: "fistSkip", label: "神拳なし", cue: { kind: "fist_skipped", english: "NO RESCUE", title: "神拳なし", lines: ["失敗が確定しました"], accentKey: "neutral" } },
  { id: "success", label: "攻略成功", cue: { kind: "attempt_success", english: "CLEAR", title: "攻略成功", lines: [], accentKey: "success" } },
  { id: "fail", label: "攻略失敗", cue: { kind: "attempt_failed", english: "FAILED", title: "攻略失敗", lines: [], accentKey: "fail" } },
  { id: "vote", label: "投票結果", cue: { kind: "vote_tally", english: "TALLY", title: "開票", lines: ["見本の得票です。"], accentKey: "neutral" } },
  { id: "win", label: "勝敗確定", cue: { kind: "match_result", english: "MISSION COMPLETE", title: "市民陣営 勝利", lines: ["作戦成功が規定数に達しました。"], accentKey: "citizen" } },
  { id: "roulette", label: "ルーレット", cue: { kind: "stage_draw", english: "STAGE", title: "5-1", lines: ["抽選結果の見本です。"], accentKey: "neutral" } }
];

export function mountThemePreview(host, { themeId, audio } = {}) {
  const theme = getTheme(themeId);
  host.innerHTML = "";
  const note = document.createElement("p");
  note.className = "small-note";
  note.textContent = `現在の選択: ${theme.label}。プレビューはGM画面だけに表示し、試合には送りません。`;
  host.append(note);
  const stage = document.createElement("div");
  stage.className = "theme-preview-stage";
  stage.dataset.theme = theme.id;
  host.append(stage);
  const row = document.createElement("div");
  row.className = "theme-preview-actions";
  for (const item of PREVIEW_CUES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = item.label;
    btn.onclick = () => {
      const cue = {
        ...item.cue,
        themeId: theme.id,
        accent: theme.accent[item.cue.accentKey] || theme.accent.neutral
      };
      stage.innerHTML = theme.renderBanner(cue);
      audio?.playSe?.(item.cue.kind === "sabotage_applied" ? "sabotage" : item.cue.kind === "doctor_rescue" ? "fist" : "start", "", { local: true });
    };
    row.append(btn);
  }
  host.append(row);
  return () => {
    stage.innerHTML = "";
  };
}

export function themeOptions() {
  return listThemes().map((theme) => ({ id: theme.id, label: theme.label }));
}
