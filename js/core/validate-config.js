import { STAGES } from "../data/stages.js";
import { lotteryPool } from "./stages-pool.js";

export function validateConfig(config, playerCount = null) {
  const errors = [];
  if (config.maxPlayers < 3 || config.maxPlayers > 8) errors.push("最大参加人数は3〜8人です。");
  if (config.minPlayers < 3) errors.push("最小参加人数は3人です。");
  if (playerCount != null && playerCount < config.minPlayers) errors.push("参加人数が不足しています。");
  if (playerCount != null && playerCount > config.maxPlayers) errors.push("参加人数が上限を超えています。");
  if (config.rarityCap < 1 || config.rarityCap > 6) errors.push("レアリティ上限が不正です。");
  if (config.chapterStart < 2 || config.chapterEnd > 8 || config.chapterStart > config.chapterEnd) {
    errors.push("対象章は2〜8章の範囲で、開始章が終了章以下である必要があります。");
  }
  if (config.maxRounds < 1) errors.push("最大ラウンド数は1以上です。");
  if (config.whiteStarsToWin < 1 || config.blackStarsToEnd < 1) errors.push("必要星数は1以上です。");
  if (config.whiteStarsToWin > config.maxRounds || config.blackStarsToEnd > config.maxRounds) {
    errors.push("最大ラウンド内に到達できない星数です。");
  }
  if (config.whiteStarsToWin + config.blackStarsToEnd - 1 > config.maxRounds) {
    errors.push("勝利必要星数と最大ラウンド数が矛盾しています。");
  }
  const clearStars = config.requiredClearStars ?? (config.requireThreeStars ? 3 : 1);
  if (clearStars < 1 || clearStars > 3) errors.push("攻略成功に必要な星数は1〜3です。");
  if (config.fistTotal < 0) errors.push("神拳回数は0以上です。");
  if (config.fistPerRoundLimit < 0) errors.push("ラウンド内の神拳上限が不正です。");
  if (config.sabotageMode !== "cost" && config.sabotageMode !== "uses") errors.push("妨害方式が不正です。");
  if (config.sabotageStartPoints < 0 || config.sabotageStartUses < 0) errors.push("妨害の初期残量は0未満にできません。");
  if (config.sabotagePerRound < 0) errors.push("ラウンド使用上限が不正です。");
  if (config.discussionSec < 1 || config.discussionSec > 300) errors.push("議論時間は1〜300秒です。");
  if (config.sabotageSec < 5 || config.fistSec < 5 || config.voteSec < 10) errors.push("受付時間が短すぎます。");
  if (config.attemptsPerTurn < 1) errors.push("挑戦回数は1以上です。");
  const pool = lotteryPool(config, STAGES, []);
  if (pool.length < 1) errors.push("抽選可能なステージがありません。");
  if (!config.allowStageRepeat && pool.length < config.maxRounds) {
    errors.push(`重複なしでは候補ステージが不足しています（候補${pool.length} / 最大${config.maxRounds}ラウンド）。`);
  }
  const paths = ["white", "blackAlive", "doctorDown"];
  for (const path of paths) {
    const row = config.outcomes?.[path];
    if (!row || !row.identified || !row.missed) errors.push(`勝利条件 ${path} の結果が未定義です。`);
  }
  const enabled = (config.sabotages || []).filter((s) => s.enabled);
  if (!enabled.length) errors.push("有効な妨害が1つもありません。");
  for (const s of config.sabotages || []) {
    if (s.cost < 0) errors.push(`妨害「${s.name}」のコストが不正です。`);
  }
  return { ok: errors.length === 0, errors, poolCount: pool.length };
}

export function changedFromStandard(config, standard) {
  const keys = Object.keys(standard);
  return keys.filter((k) => JSON.stringify(config[k]) !== JSON.stringify(standard[k]));
}
