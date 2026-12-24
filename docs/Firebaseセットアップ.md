# Firebase セットアップ

1. Firebase コンソールでプロジェクトを作成する。無料の Spark プランを第一候補とする。
2. Authentication で匿名認証を有効にする。
3. Realtime Database を作成する。
4. `firebase/database.rules.json` の内容をルールとして貼り付ける。開発中でも `.read/.write: true` にしない。公開OBSは `public` を読み、本人専用OBSは招待トークンで `overlaySessions` を作ってから `overlayPrivate` を読む。参加済みプレイヤーは、統合画面で他者映像を受けるために `mediaPrivate/streams` を読める。送信資格情報の `mediaPrivate/push/$uid` は本人とGMだけが読める。
5. ウェブアプリを追加し、設定値を `js/firebase-config.js` に書く。雛形は `js/firebase-config.example.js`。
6. GitHub Pages のドメインを Authentication の承認済みドメインに追加する。現在の公開先は `gigaba7.github.io`。

## 無料枠の注意

公式資料（2026-12 時点）では、Spark プランの Realtime Database 同時接続上限は 100 です。1ゲームあたり GM、プレイヤー最大8、各OBS、必要ならGM用OBSが接続します。同時開催や再接続を含めて上限に近づく場合は、開催前に接続数を見積もってください。超過時は新規接続が拒否されます。

Cloud Functions は初期構成では使いません。進行確定はGMクライアントが行います。
