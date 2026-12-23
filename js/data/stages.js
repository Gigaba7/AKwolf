/**
 * メインテーマ 2〜8章の作戦データ。
 * 出典確認: PRTS 関卡一览/主题曲、テラアーカイブ作戦図鑑、Arknights Terra Wiki Episode 07/08。
 * 表示名は日本語クライアントの作戦名。架空ステージは含めない。
 * 強襲の有無は章ごとに一般的な通常作戦を true とし、未確認の特殊作戦は false。
 */
function stage(partial) {
  return {
    challengeAvailable: true,
    lotteryEnabled: true,
    hStage: false,
    notes: "",
    difficulty: "",
    ...partial
  };
}

const rows = [
  [2, "2-1", "龍門"], [2, "2-2", "不戦勝"], [2, "2-3", "推定無罪"], [2, "2-4", "ペンギン急便"],
  [2, "2-5", "落下物"], [2, "2-6", "手すりを握る"], [2, "2-7", "衛生管理"], [2, "2-8", "約束はしない"],
  [2, "2-9", "裏工作"], [2, "2-10", "不治の病"],
  [3, "3-1", "合流"], [3, "3-2", "記憶"], [3, "3-3", "旋回"], [3, "3-4", "亀裂"],
  [3, "3-5", "コール"], [3, "3-6", "決断"], [3, "3-7", "とどろく"], [3, "3-8", "たそがれ"],
  [4, "4-1", "フリーハグ"], [4, "4-2", "雨の中を歩く"], [4, "4-3", "人工的冷却"], [4, "4-4", "恐れるなかれ"],
  [4, "4-5", "官僚主義"], [4, "4-6", "見聞少なく怪多し"], [4, "4-7", "それぞれの行動"], [4, "4-8", "ストレス反応"],
  [4, "4-9", "骨の髄まで"], [4, "4-10", "風前の灯火"],
  [5, "5-1", "犬猿の仲"], [5, "5-2", "言い淀む"], [5, "5-3", "名も無き義人"], [5, "5-4", "空っぽの家"],
  [5, "5-5", "戦火は続く"], [5, "5-6", "疑兵の計"], [5, "5-7", "一蓮托生"], [5, "5-8", "お見通し"],
  [5, "5-9", "業より出でし異形"], [5, "5-10", "長夜の黎明"],
  [6, "6-1", "膠着状態"], [6, "6-2", "いくつかの誤解"], [6, "6-3", "二人の迷い子"], [6, "6-4", "化膿した傷跡"],
  [6, "6-5", "誰を殺る？"], [6, "6-7", "断弦"], [6, "6-8", "上から跳ぶだけ！"], [6, "6-9", "別の角度から"],
  [6, "6-10", "ベルを外して"], [6, "6-11", "「こんな事」"], [6, "6-12", "氷原の雪"], [6, "6-14", "氷原の霜"],
  [6, "6-15", "悪くない思い出"], [6, "6-16", "黒うさぎ、白うさぎ"], [6, "6-17", "冬逝"],
  [7, "7-2", "別れの夜"], [7, "7-3", "変節の刃"], [7, "7-4", "共闘の誓い-1"], [7, "7-5", "共闘の誓い-2"],
  [7, "7-6", "忘却の地"], [7, "7-8", "沈黙者の憤怒-1"], [7, "7-9", "沈黙者の憤怒-2"], [7, "7-10", "暗がりの火"],
  [7, "7-11", "蔓延-1"], [7, "7-12", "蔓延-2"], [7, "7-13", "感染者の盾-1"], [7, "7-14", "遊撃-1"],
  [7, "7-15", "遊撃-2"], [7, "7-16", "無比"], [7, "7-17", "感染者の盾-2"], [7, "7-18", "愛国者の死"],
  [8, "R8-1", "殻破りし「昨日」"], [8, "R8-2", "無辜の血肉"], [8, "R8-3", "燃え易き「麦藁」"],
  [8, "R8-4", "一触即滅の「火種」"], [8, "R8-5", "心を凍らす「寒気」"], [8, "R8-6", "収まらぬ「戦火」"],
  [8, "R8-7", "牽引の砲火"], [8, "R8-8", "無情に傾く「人心」"], [8, "R8-9", "別れが待つ「邂逅」"],
  [8, "R8-10", "沈黙の殺戮者"], [8, "R8-11", "国土覆う「黒雪」"]
];

const extra = [
  stage({ chapter: 5, id: "5-11", name: "5-11", lotteryEnabled: false, challengeAvailable: false, notes: "戦闘を伴わないストーリー作戦。日本語作戦名は抽選対象外のため未掲載" }),
  stage({ chapter: 6, id: "6-6", name: "6-6", lotteryEnabled: false, challengeAvailable: false, notes: "戦闘を伴わないストーリー作戦。日本語作戦名は抽選対象外のため未掲載" }),
  stage({ chapter: 6, id: "6-13", name: "6-13", lotteryEnabled: false, challengeAvailable: false, notes: "戦闘を伴わないストーリー作戦。日本語作戦名は抽選対象外のため未掲載" }),
  stage({ chapter: 6, id: "6-18", name: "6-18", lotteryEnabled: false, challengeAvailable: false, notes: "戦闘を伴わないストーリー作戦。日本語作戦名は抽選対象外のため未掲載" }),
  stage({ chapter: 7, id: "7-1", name: "32:00:00", lotteryEnabled: false, challengeAvailable: false, notes: "INTERLUDE" }),
  stage({ chapter: 7, id: "7-7", name: "26:37:14", lotteryEnabled: false, challengeAvailable: false, notes: "INTERLUDE" }),
  stage({ chapter: 7, id: "7-19", name: "11:15:38", lotteryEnabled: false, challengeAvailable: false, notes: "INTERLUDE" }),
  stage({ chapter: 7, id: "7-20", name: "??:??:??", lotteryEnabled: false, challengeAvailable: false, notes: "INTERLUDE" }),
  stage({ chapter: 8, id: "M8-6", name: "再会の為の「離別」", lotteryEnabled: false, notes: "固定条件寄りの作戦。初期除外" }),
  stage({ chapter: 8, id: "M8-7", name: "因果応報の「悪態」", lotteryEnabled: false, notes: "初期除外" }),
  stage({ chapter: 8, id: "M8-8", name: "夢からの「覚醒」", lotteryEnabled: false, notes: "初期除外" }),
  stage({ chapter: 8, id: "JT8-1", name: "原野に注ぐ「怒火」", lotteryEnabled: false, challengeAvailable: false, notes: "特殊作戦。初期除外" }),
  stage({ chapter: 8, id: "JT8-2", name: "瞠目の先に「黄昏」", lotteryEnabled: false, challengeAvailable: false, notes: "アーミヤ編成条件あり。初期除外" }),
  stage({ chapter: 8, id: "JT8-3", name: "烈炎の中で「邁進」", lotteryEnabled: false, notes: "初期除外" }),
  stage({ chapter: 5, id: "H5-1", name: "煉獄作戦-1", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 5, id: "H5-2", name: "煉獄作戦-2", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 5, id: "H5-3", name: "煉獄作戦-3", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 5, id: "H5-4", name: "煉獄作戦-4", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 6, id: "H6-1", name: "氷獄作戦-1", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 6, id: "H6-2", name: "氷獄作戦-2", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 6, id: "H6-3", name: "氷獄作戦-3", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 6, id: "H6-4", name: "氷獄作戦-4", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 7, id: "H7-1", name: "星火作戦-1", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 7, id: "H7-2", name: "星火作戦-2", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 7, id: "H7-3", name: "星火作戦-3", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 7, id: "H7-4", name: "星火作戦-4", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 8, id: "H8-1", name: "狂夜作戦-1", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 8, id: "H8-2", name: "狂夜作戦-2", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 8, id: "H8-3", name: "狂夜作戦-3", lotteryEnabled: false, hStage: true, challengeAvailable: false }),
  stage({ chapter: 8, id: "H8-4", name: "狂夜作戦-4", lotteryEnabled: false, hStage: true, challengeAvailable: false })
];

export const STAGES = [
  ...rows.map(([chapter, id, name]) => stage({ chapter, id, name, kind: "normal" })),
  ...extra.map((s) => ({ kind: s.hStage ? "h" : "special", ...s }))
];

export function stageById(id) {
  return STAGES.find((s) => s.id === id) || null;
}
