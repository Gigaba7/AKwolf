export function lotteryPool(config, stages, usedIds = []) {
  const excluded = new Set([...(config.excludedStageIds || []), ...(config.disabledStageIds || [])]);
  return stages.filter((s) => {
    if (s.chapter < config.chapterStart || s.chapter > config.chapterEnd) return false;
    if (excluded.has(s.id)) return false;
    if (s.hStage) {
      if (!config.includeHStages) return false;
    } else if (!s.lotteryEnabled) {
      return false;
    }
    if (!config.allowStageRepeat && usedIds.includes(s.id)) return false;
    return true;
  });
}

export function sabotageChoices(config, stage, remain) {
  return (config.sabotages || []).filter((s) => {
    if (!s.enabled) return false;
    if (s.requiresChallenge && !(stage && stage.challengeAvailable)) return false;
    if (config.sabotageMode === "cost" && s.cost > remain) return false;
    return true;
  });
}
