import { roleLabel, winnerLabel } from "../ui/overlay-view.js";
import { roleRevealLines } from "../core/win-text.js";
import { matchResultWindow } from "../core/presentation.js";
import {
  DISCUSSION_INTRO_MS,
  GAME_START_MS,
  MATCH_RESULT_MS,
  ROLE_NAME_AT_MS,
  ROLE_PRELUDE_START_MS,
  ROLE_REVEAL_MS,
  ROUND_START_MS,
  VOTE_INTRO_MS,
  normalizeThemeId
} from "./timings.js";
import { typedText } from "./typewriter.js";
import { getTheme } from "./registry.js";

const ROLE_PRELUDE = "あなたの役職は……";
const ROLE_FLAVOR = {
  citizen: "仲間と作戦を成功に導け。",
  doctor: "味方を守り、正体を隠せ。",
  reunion: "正体を隠し、作戦を妨害せよ。"
};
const ROLE_FACTION = {
  citizen: "市民陣営",
  doctor: "市民陣営",
  reunion: "レユニオン陣営"
};

function latest(pub, type) {
  return [...(pub.events || [])].reverse().find((ev) => ev.type === type) || null;
}

function inWindow(ev, now, duration) {
  if (!ev) return false;
  const start = Number(ev.t) || 0;
  return now >= start && now < start + duration;
}

function cueBase(pub, extra) {
  const themeId = normalizeThemeId(pub.config?.presentationThemeId);
  return { themeId, gameId: pub.gameId || "", ...extra };
}

export function resolvePresentationCue({ pub, priv, videoMode, now = Date.now() }) {
  if (!pub) return null;
  const theme = getTheme(pub.config?.presentationThemeId);
  const roleDeal = latest(pub, "roleDeal");
  if (pub.phase === "role" && inWindow(roleDeal, now, ROLE_REVEAL_MS)) {
    const elapsed = now - roleDeal.t;
    const self = videoMode === "player";
    const role = self ? priv?.role : null;
    const revealed = elapsed >= ROLE_NAME_AT_MS;
    const preludeElapsed = Math.max(0, elapsed - ROLE_PRELUDE_START_MS);
    if (!self) {
      return cueBase(pub, {
        id: `roleDeal:${roleDeal.id}`,
        kind: "role_reveal_public",
        startedAt: roleDeal.t,
        endsAt: roleDeal.t + ROLE_REVEAL_MS,
        english: "ROLE CHECK",
        typed: typedText("役職を配布しています……", preludeElapsed),
        title: "",
        lines: [],
        accent: theme.accent.neutral,
        se: null
      });
    }
    if (!role) {
      return cueBase(pub, {
        id: `roleDeal:${roleDeal.id}`,
        kind: "role_reveal_self",
        startedAt: roleDeal.t,
        endsAt: roleDeal.t + ROLE_REVEAL_MS,
        english: "ROLE CHECK",
        typed: typedText("役職を確認中です", preludeElapsed),
        title: "",
        lines: [],
        accent: theme.accent.neutral,
        se: null
      });
    }
    const remain = { fist: priv?.fistRemain ?? pub.config?.fistTotal, sabotage: priv?.sabotageRemain };
    return cueBase(pub, {
      id: `roleDeal:${roleDeal.id}`,
      kind: "role_reveal_self",
      startedAt: roleDeal.t,
      endsAt: roleDeal.t + ROLE_REVEAL_MS,
      english: revealed ? "YOUR ROLE" : "ROLE CHECK",
      typed: revealed ? "" : typedText(ROLE_PRELUDE, preludeElapsed),
      kicker: revealed ? "あなたの役職" : "",
      title: revealed ? roleLabel(role) : "",
      sub: revealed ? ROLE_FACTION[role] : "",
      lead: revealed ? ROLE_FLAVOR[role] : "",
      lines: revealed ? roleRevealLines(role, pub.config, remain) : [],
      accent: revealed ? theme.accent[role] : theme.accent.neutral,
      role: revealed ? role : null,
      se: revealed ? "roleConfirm" : "typewriter"
    });
  }

  const gameStart = latest(pub, "gameStart");
  if (pub.phase === "rules" && inWindow(gameStart, now, GAME_START_MS)) {
    const elapsed = now - gameStart.t;
    return cueBase(pub, {
      id: `gameStart:${gameStart.id}`,
      kind: "game_start",
      startedAt: gameStart.t,
      endsAt: gameStart.t + GAME_START_MS,
      english: "MISSION START",
      typed: typedText("作戦を開始します。", elapsed),
      title: elapsed >= 1400 ? "アークナイツ人狼" : "",
      lines: elapsed >= 1400 ? ["ロドスの作戦部隊に、レユニオンが潜伏している。"] : [],
      accent: theme.accent.neutral,
      se: elapsed >= 1400 ? "start" : "typewriter"
    });
  }

  const roundStart = latest(pub, "roundStart");
  if (inWindow(roundStart, now, ROUND_START_MS) && (pub.phase === "roulette" || pub.phase === "sabotage")) {
    return cueBase(pub, {
      id: `roundStart:${roundStart.id}`,
      kind: "round_start",
      startedAt: roundStart.t,
      endsAt: roundStart.t + ROUND_START_MS,
      english: "ROUND START",
      title: `ラウンド ${roundStart.payload?.round || pub.round || "-"}`,
      lines: [],
      accent: theme.accent.neutral,
      se: "roundStart"
    });
  }

  const discussion = latest(pub, "discussionStart");
  if (pub.phase === "discussion" && inWindow(discussion, now, DISCUSSION_INTRO_MS)) {
    const elapsed = now - discussion.t;
    return cueBase(pub, {
      id: `discussionStart:${discussion.id}`,
      kind: "discussion_start",
      startedAt: discussion.t,
      endsAt: discussion.t + DISCUSSION_INTRO_MS,
      english: "DISCUSSION",
      typed: typedText("レユニオンを推理してください。", elapsed),
      title: elapsed >= 1600 ? "議論開始" : "",
      lines: [],
      accent: theme.accent.neutral,
      se: "discussionStart"
    });
  }

  const voteStart = latest(pub, "voteStart");
  if ((pub.phase === "vote" || pub.phase === "runoff") && inWindow(voteStart, now, VOTE_INTRO_MS)) {
    return cueBase(pub, {
      id: `voteStart:${voteStart.id}`,
      kind: "voting_start",
      startedAt: voteStart.t,
      endsAt: voteStart.t + VOTE_INTRO_MS,
      english: "VOTE",
      title: "最終投票",
      lines: ["レユニオンだと思う相手に投票します。"],
      accent: theme.accent.neutral,
      se: "vote"
    });
  }

  if (pub.phase === "result" && pub.resultPublished) {
    const published = latest(pub, "result");
    const window = matchResultWindow(pub);
    if (published && window && now >= window.start && now < window.end) {
      const elapsed = now - window.start;
      const winner = pub.winner;
      const reason = pub.endReason === "white"
        ? "作戦成功が規定数に達しました。"
        : pub.endReason === "doctorDown"
          ? "ドクターの失敗が確定しました。"
          : pub.identified
            ? "レユニオンを発見しました。"
            : "レユニオンを特定できませんでした。";
      return cueBase(pub, {
        id: `matchResult:${published.id}`,
        kind: "match_result",
        startedAt: window.start,
        endsAt: window.end,
        english: winner === "citizen" ? "MISSION COMPLETE" : winner === "draw" ? "DRAW" : "MISSION FAILED",
        typed: typedText("作戦結果を報告します。", elapsed),
        title: elapsed >= 1600
          ? (winner === "citizen" ? "市民陣営 勝利" : winner === "reunion" ? "レユニオン陣営 勝利" : "ドロー")
          : "",
        lines: elapsed >= 1600 ? [reason] : [],
        accent: winner === "citizen" ? theme.accent.citizen : winner === "reunion" ? theme.accent.reunion : theme.accent.draw,
        se: winner === "citizen" ? "citizenWin" : winner === "reunion" ? "reunionWin" : "draw"
      });
    }
  }

  return null;
}

export function roleRevealActive(pub, now = Date.now()) {
  const ev = latest(pub, "roleDeal");
  return pub?.phase === "role" && inWindow(ev, now, ROLE_REVEAL_MS);
}
