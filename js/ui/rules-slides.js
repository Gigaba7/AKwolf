import { winConditionLines } from "../core/win-text.js";

export function buildSlides(config) {
  const sab = config.sabotageMode === "cost"
    ? `妨害はコスト制、初期${config.sabotageStartPoints}PT。`
    : `妨害は回数制、初期${config.sabotageStartUses}回。`;
  return [
    { title: "ゲーム概要", body: "正体を隠しながら味方を守るドクターと、妨害でドクターを探し出すレユニオン。市民・ドクター・レユニオンに分かれます。" },
    { title: "攻略ルール", body: `★${config.rarityCap}以下で、抽選された同じステージを順番に攻略します。全員成功で作戦成功、取り消されない失敗があれば作戦失敗です。` },
    { title: "ドクター神拳", body: `失敗をゲーム中${config.fistTotal}回まで取り消せます。通せばドクター候補が減るため、味方を救うことと正体を隠すことの両方が重要です。` },
    { title: "レユニオンの妨害", body: `${sab} ドクター候補を狙う、神拳を消費させる、自分への妨害で疑いをそらす、という読み合いです。` },
    { title: "勝利条件", body: winConditionLines(config).join(" ") },
    { title: "注意", body: "画面共有はゲームウィンドウだけにしてください。秘密役職を配信に映さないでください。自分の攻略中だけローカルキャプチャをONにします。他視点のネタバレに注意してください。" }
  ];
}
