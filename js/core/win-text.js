const LABEL = {
  citizen: "市民陣営の勝利",
  reunion: "レユニオン陣営の勝利",
  draw: "ドロー"
};

export function outcomeLabel(code) {
  return LABEL[code] || code;
}

export function clearStarsOf(config) {
  return config.requiredClearStars ?? (config.requireThreeStars ? 3 : 1);
}

export function winConditionLines(config) {
  const w = config.whiteStarsToWin;
  const b = config.blackStarsToEnd;
  const o = config.outcomes;
  const blackWin = o.blackAlive.identified === "citizen" ? "市民陣営の勝利" : outcomeLabel(o.blackAlive.identified);
  return [
    `作戦成功${w}回に達すれば市民陣営の勝利。最終投票は行わない。`,
    `作戦失敗${b}回・ドクター生存で最終投票。レユニオンを見つけられれば${blackWin}、見つけられなければ${outcomeLabel(o.blackAlive.missed)}。`,
    `ドクターの失敗が確定したらゲーム終了。${outcomeLabel(o.doctorDown.identified)}。最終投票は行わない。`,
    `作戦失敗が${b}回に達してドクターが残っているとき、レユニオンを見つけられなければレユニオン陣営の勝利。`,
    `最大${config.maxRounds}ラウンド。攻略成功は★${clearStarsOf(config)}クリア。`
  ];
}

export function roleWinLines(role, config, remain) {
  const common = winConditionLines(config);
  if (role === "citizen") {
    return [
      "あなたは市民です。攻略成功と、最終投票でのレユニオン特定を目指します。",
      ...common
    ];
  }
  if (role === "doctor") {
    return [
      `あなたはドクターです。神拳は残り${remain.fist}回。自分の失敗を取り消せないとゲームが終了します。`,
      config.fistSelfAllowed ? "神拳は自分自身にも使えます。" : "神拳は自分自身には使えません。",
      ...common
    ];
  }
  if (role === "reunion") {
    const unit = config.sabotageMode === "cost" ? `妨害残${remain.sabotage}PT` : `妨害残${remain.sabotage}回`;
    return [
      `あなたはレユニオンです。${unit}。作戦失敗を重ねるか、ドクターの失敗を確定させます。`,
      `最終投票で見つかった場合、作戦失敗が規定数に達したときは${config.outcomes.blackAlive.identified === "citizen" ? "市民陣営の勝利" : outcomeLabel(config.outcomes.blackAlive.identified)}です。ドクターの失敗が確定したら最終投票なしで${outcomeLabel(config.outcomes.doctorDown.identified)}です。`,
      ...common
    ];
  }
  return common;
}

export function roleRevealLines(role, config, remain = {}) {
  const o = config.outcomes;
  const standard = o.blackAlive.identified === "citizen" && o.blackAlive.missed === "reunion" && o.doctorDown.identified === "reunion";
  if (!standard) return roleWinLines(role, config, remain).slice(0, 2);
  const w = config.whiteStarsToWin;
  if (role === "citizen") {
    return [`作戦成功${w}回、または最終投票でレユニオンを見つければ勝利`, "ドクターの失敗が確定すると敗北"];
  }
  if (role === "doctor") {
    return [
      `作戦成功${w}回、または最終投票でレユニオンを見つければ勝利`,
      `自分の失敗が確定すると敗北。神拳は${remain.fist ?? 0}回${config.fistSelfAllowed ? "、自分にも使える" : "、自分には使えない"}`
    ];
  }
  if (role === "reunion") {
    const unit = config.sabotageMode === "cost" ? `${remain.sabotage ?? 0}ポイント` : `${remain.sabotage ?? 0}回`;
    return ["ドクターの失敗が確定するか、最終投票で見つからなければ勝利", `作戦成功${w}回で敗北。妨害は${unit}まで`];
  }
  return [];
}

export function playerGoalBoard(role, config, remain = {}) {
  const w = config.whiteStarsToWin;
  const b = config.blackStarsToEnd;
  const o = config.outcomes;
  const identified = o.blackAlive.identified === "citizen" ? "市民陣営の勝利" : outcomeLabel(o.blackAlive.identified);
  const missed = outcomeLabel(o.blackAlive.missed);
  const doctorDown = outcomeLabel(o.doctorDown.identified);
  const notes = [
    `最大${config.maxRounds}ラウンド`,
    `攻略成功は★${clearStarsOf(config)}クリア`
  ];
  if (role === "citizen") {
    return {
      win: [`作戦成功${w}回`, `作戦失敗${b}回のあと、最終投票でレユニオンを見つける`],
      lose: ["ドクターの失敗が確定する", `作戦失敗${b}回のあと、レユニオンを見つけられない`],
      notes: [`見つけられれば${identified}。見つけられなければ${missed}。`, `ドクターの失敗が確定したら${doctorDown}。投票なし。`, ...notes]
    };
  }
  if (role === "doctor") {
    return {
      win: [`作戦成功${w}回`, `作戦失敗${b}回のあと、最終投票でレユニオンを見つける`],
      lose: ["自分の失敗を神拳で取り消せない", `作戦失敗${b}回のあと、レユニオンを見つけられない`],
      notes: [
        config.fistSelfAllowed ? "神拳は自分の失敗にも使える" : "神拳は自分の失敗には使えない",
        `見つけられれば${identified}。見つけられなければ${missed}。`,
        `ドクターの失敗が確定したら${doctorDown}。投票なし。`,
        ...notes
      ]
    };
  }
  if (role === "reunion") {
    const unit = config.sabotageMode === "cost" ? `${remain.sabotage ?? 0}ポイント` : `${remain.sabotage ?? 0}回`;
    return {
      win: [`作戦失敗${b}回`, "ドクターの失敗を確定させる", `作戦失敗${b}回のあと、最終投票で見つからない`],
      lose: [`作戦成功${w}回`, `作戦失敗${b}回のあと、最終投票で見つかる`],
      notes: [
        `妨害は残り${unit}`,
        `見つかると${identified}。見つからなければ${missed}。`,
        `ドクターの失敗が確定したら${doctorDown}。投票なし。`,
        ...notes
      ]
    };
  }
  return { win: [], lose: [], notes: winConditionLines(config) };
}

export function publicWinSummary(config, white, black) {
  const w = config.whiteStarsToWin;
  const b = config.blackStarsToEnd;
  const o = config.outcomes;
  return {
    lines: [
      `作戦成功${w}回で市民勝利・投票なし`,
      `作戦失敗${b}回で最終投票`,
      `ドクターの失敗でゲーム終了`,
      `レユニオン発見 作戦失敗:${o.blackAlive.identified === "citizen" ? "市民陣営の勝利" : outcomeLabel(o.blackAlive.identified)}`
    ],
    whiteNeed: Math.max(0, w - white),
    blackNeed: Math.max(0, b - black)
  };
}
