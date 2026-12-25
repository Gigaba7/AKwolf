# アークナイツ人狼 運営補助ツール（非公式）

アークナイツを使った正体隠匿型対戦企画「アークナイツ人狼」の進行・情報管理・映像共有・配信表示を補助する非公式Webツールです。ゲーム本体の再現、改造、自動攻略は行いません。

企画・制作: 人造人間ぎがば  
実装指示: 要件定義書 β版開発用 v0.5

## できること

- ルーム作成、参加、役職配布、ステージ抽選、攻略進行
- ドクター神拳、レユニオン妨害、最終投票、勝敗判定
- GMによるルール設定、プリセット、開始時スナップショット
- プレイヤー本人だけが見る役職・勝利条件
- 参加者の統合ゲーム画面。配信する場合は、そのウィンドウをOBSで取り込む
- GM向けの公開オーバーレイ（役職色なし）
- `アークナイツ人狼_ルールブック.html` を正本としたルール表示。歯車の設定から開く
- ホームはGMのルーム作成用。プレイヤーはGMが渡す参加URLから入る
- VDO.Ninja によるゲーム映像共有（TURN強制）

## 起動

ESモジュールを使うため、ファイルを直接開かずローカルサーバーで配信します。

```bash
node tools/serve.mjs
```

ブラウザで `http://localhost:4173/` を開きます。

Node.js が無い場合は、任意の静的サーバーでこのフォルダを配信してください。

## デモ

1. ホームで「デモルーム作成」
2. GM画面を開いたまま、参加URLを別タブで開く
3. 3人以上参加したら、GMがルール説明を開始する

デモは同一ブラウザ内の同期です。本番の複数PC運用には Firebase が必要です。

## 本番

1. `docs/Firebaseセットアップ.md` に従い Firebase を用意する
2. `js/firebase-config.example.js` を `js/firebase-config.js` にコピーして値を入れる
3. GitHub Pages など HTTPS で公開する。サブパスでも相対パスで動作します

公開URL: https://gigaba7.github.io/AKwolf/

## テスト

```bash
node --test tests/engine.test.js tests/ui-core.test.js tests/firebase-rules.test.js
```

## 信頼境界

進行の確定はGMクライアントが行います。フロントエンドのみの構成では、改造クライアントに対する完全な公正性は保証できません。秘密役職・個別投票・映像資格情報は公開ノードに置きません。OBS用URLにGM権限は含めません。

## 外部サービス

- Firebase Authentication（匿名）と Realtime Database
- VDO.Ninja（WebRTC）。映像は Firebase を経由しません
- IP保護のため送信・受信とも `privacy` による TURN 強制を必須とします。直接P2Pへは切り替えません
- 公式TURNの品質・継続性は保証されません。V-05 が実測で不合格なら本採用しません

## 音源

`assets/audio/` と `audio.config.json` を制作者が設定します。初期状態は無音です。未設定でも進行します。

追加SEキー: `typewriter` `roundStart` `discussionStart` `voteTally` `citizenWin` `reunionWin` `draw`  
既存キーへの対応: 作戦開始=`start`、役職公開=`roleConfirm`、妨害=`sabotage`、神拳=`fist`、成功/失敗=`clearSuccess`/`clearFail`、白星/黒星=`whiteStar`/`blackStar`、投票=`vote`、結果=`result`

## 演出デザイン

GM設定の「演出デザイン」で Classic と Geometric を選べます。初期値は Classic です。試合開始時に確定し、進行中は変更できません。追加手順は `docs/演出テーマ.md` を見てください。

## 制限

- 実機の別回線IP保護、ウィンドウキャプチャ、5人同時配信、長時間運用は実測が必要です
- ステージの強襲可否は通常作戦を初期 true とし、未確認の特殊作戦は抽選除外しています
- 利用規約は `terms.html` を見てください
- リリース前の残作業と懸案は `docs/未確認事項.md` を見てください
