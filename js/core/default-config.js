export const STANDARD_SABOTAGES = [
  {
    id: "squad10",
    name: "少数精鋭",
    description: "出撃メンバーを10名以下にする。",
    cost: 1,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "armorBreak",
    name: "装甲減衰",
    description: "重装オペレーターを編成できない。",
    cost: 1,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "skillLimit",
    name: "阻害",
    description: "スキルを手動で発動できない。",
    cost: 2,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "fireDown",
    name: "火力減衰",
    description: "★5オペレーターを編成できない。",
    cost: 2,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "loneFight",
    name: "孤軍奮闘",
    description: "先鋒オペレーターを編成できない。",
    cost: 2,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "standBy",
    name: "待機命令",
    description: "医療と重装オペレーターを編成できない。",
    cost: 2,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "challenge",
    name: "強襲作戦",
    description: "対象ステージの強襲作戦を攻略する。強襲が存在し解放済みの場合のみ。",
    cost: 3,
    enabled: true,
    requiresChallenge: true,
    blocksFist: false
  },
  {
    id: "squad6",
    name: "少数精鋭II",
    description: "出撃メンバーを6名以下にする。",
    cost: 3,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "poorVision",
    name: "視程不良",
    description: "狙撃と術師オペレーターを編成できない。",
    cost: 3,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "oshiStar2",
    name: "精鋭選抜",
    description: "推し1名と★2以下のみで編成する。定義は開催前にGMが確認する。★5以下制限を超えない。",
    cost: 3,
    enabled: true,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "squad4",
    name: "少数精鋭III",
    description: "出撃メンバーを4名以下にする。",
    cost: 3,
    enabled: false,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "meleeBan",
    name: "武装腐蝕",
    description: "前衛、重装、先鋒など近距離職を編成できない。",
    cost: 3,
    enabled: false,
    requiresChallenge: false,
    blocksFist: false
  },
  {
    id: "noFist",
    name: "救援禁止",
    description: "この攻略では神拳を使えない。即決着を招きやすいため初期は無効。",
    cost: 3,
    enabled: false,
    requiresChallenge: false,
    blocksFist: true
  }
];

export function majorityStars(maxRounds) {
  return Math.floor(maxRounds / 2) + 1;
}

export function defaultConfig() {
  const maxRounds = 5;
  const stars = majorityStars(maxRounds);
  return {
    maxPlayers: 5,
    minPlayers: 3,
    rarityCap: 5,
    chapterStart: 2,
    chapterEnd: 8,
    includeHStages: false,
    allowStageRepeat: false,
    excludedStageIds: [],
    disabledStageIds: [],
    maxRounds,
    whiteStarsToWin: stars,
    blackStarsToEnd: stars,
    attemptsPerTurn: 1,
    requireThreeStars: true,
    requiredClearStars: 3,
    playTimeLimitEnabled: false,
    playTimeLimitSec: 0,
    fistTotal: 3,
    fistSelfAllowed: true,
    fistPerRoundLimit: 0,
    sabotageMode: "cost",
    sabotageStartPoints: 10,
    sabotageStartUses: 5,
    sabotagePerRound: 1,
    sabotages: STANDARD_SABOTAGES.map((s) => ({ ...s })),
    voteOnCitizenClear: false,
    selfVoteAllowed: false,
    runoffOnTie: false,
    secondTieFails: true,
    outcomes: {
      white: { identified: "citizen", missed: "citizen" },
      blackAlive: { identified: "citizen", missed: "reunion" },
      doctorDown: { identified: "reunion", missed: "reunion" }
    },
    sabotageSec: 25,
    fistSec: 20,
    discussionSec: 300,
    voteSec: 60,
    rouletteMs: 4500,
    publishAbilityRemain: true,
    overlayThemeNote: "",
    audioEnabled: true,
    presentationThemeId: "classic"
  };
}

export function cloneConfig(config) {
  return JSON.parse(JSON.stringify(config));
}
