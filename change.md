# 変更履歴

## 2026-12-16 システム構成図を追加（claude/quirky-shannon-hwkvk8）
- `docs/diagrams/system-architecture.drawio` を新規作成（draw.io で開いて編集可）
- 1ページ目「全体像」：サービスのロゴ（Vercel / Next.js / React / Three.js / Firebase / Gemini）とアイコンを使い、①〜⑦の番号付きで遊ぶ流れを表示。2ページ目「詳細（ファイル対応）」：APIやファイル名との対応
- `docs/diagrams/system-architecture.png`：全体像のプレビュー画像
- 全体像の下部にあった「遊ぶときの流れ」欄を削除（番号付きの矢印は残す）
- 全体像の上部のタイトル・説明文を削除し、図全体を上に詰めた
- ロゴは simple-icons、アイコンは lucide-static（npm）のSVGを図に埋め込み。プロジェクトの依存パッケージは追加していない
- 内容：利用者（ホスト／参加者）→ Vercel（Next.js画面・API Route Handlers・サーバー処理）→ Firebase（Auth・Firestore・ルール）／Gemini API の関係とデータの流れ
- コードの変更なし
- README の「システム構成」の図を mermaid からこの図の PNG に差し替え（2026-12-19）

## 2026-12-19 ソロモードの問題生成・開始スピードを改善（perf/solo-fast-start）
- 機能・UI・UX・AI品質（モデル・思考レベル）を変えず、ソロ出撃から1問目開始までの待ち時間を短縮
- `src/lib/battle/progress.ts` / `src/lib/battle/progress.test.ts`：ソロ高速起動用のバッチ計画 `planSoloFastStartBatches` を追加（先頭バッチを雑魚2〜3問に抑え、後続雑魚を最大4問単位へ細分化。オンライン用の既存 `planGenerationBatches` は不変）
- `src/lib/quizBatchGeneration.ts` / `src/lib/quizBatchGeneration.test.ts`：全バッチを同時発射しつつ最初の雑魚バッチ到着で即開始し、残りの問題と3行まとめ・牧場ワード（ボスバッチへ分離）を `attachFollowup` で取りこぼしなく重複除去して補充する `startProgressiveQuizGeneration` を追加
- `src/lib/battle/soloRefillRegistry.ts`：ソロ裏生成タスクの完了・到着通知を管理する軽量レジストリを追加
- `src/lib/appStore.tsx`：裏生成で届いた `keyPoints` / `ranchWords` をルームのボス情報へ反映する `updateRoomExtras` を追加（既存関数の仕様は不変）
- `src/app/raid/page.tsx`：ソロ出撃（`handleStartSolo`）を先頭バッチ完了で即バトル遷移＋裏補充へ切り替え
- `src/app/room/[roomId]/page.tsx`：万一先頭問題を爆速で解き切って裏バッチが未到着だった場合のみ短く待機して次問へ進むセーフティを追加
- `src/app/api/generate-quiz/route.ts`：細分化並列バッチ＋リトライに対応するためレート制限上限を調整（`maxRequests: 6 → 16`）

## 2026-12-19 機能・UI/UXを維持した読み込み・動作スピード改善（perf/optimize-speed）
- 機能・見た目・操作感を一切変えず、3D描画・通信・音声・状態管理のボトルネックを改善
- バトル画面・3D読み込み／描画
  - `src/components/three/BattleDungeonScene.tsx`：`StageProp` に `cloneMaterials={false}` を追加しシェーダー再コンパイルを防止。1階で必要なステージ・雑魚GLBを最優先読み込みし、後続の雑魚・ボス・ちびモデルをアイドル時に段階プリロード。カメラ収束後の毎フレーム計算スキップ、ヒット／攻撃エフェクトのジオメトリ共有を追加
  - `src/components/three/GlbOrFallback.tsx`：`tintEmissive` / `restoreEmissive` で対象マテリアル配列と適用状態をキャッシュし、毎フレームの `traverse()` を排除
  - `src/app/raid/page.tsx` / `src/components/OnlineRoomPanel.tsx`：ソロのクイズ生成待ち中およびオンライン待機中にバトル3Dチャンク・効果音を先読み
- オンラインバトル再描画・サーバーAPI高速化
  - `src/lib/firebase/useOnlineTurn.ts` / `src/components/battle/OnlineBattleRoom.tsx`：500ms周期の `setNow` による全体再描画を境界時刻ピンポイントの `setTimeout` と独立 `AdvanceCountdown` へ置換し、重複していたウォレット購読を整理
  - `src/lib/server/turnService.ts`：Firestoreトランザクション内で終了時（`final=true`）のみ全員分のウォレット・報酬・牧場ドキュメントを並列読み取りするよう最適化
  - `src/app/api/extract-materials/route.ts` / `src/lib/server/materialQuiz.ts`：複数資料ファイルの読み込み・抽出処理を `Promise.all` で並列化
- 牧場・ボス図鑑の3D軽量化
  - `src/components/three/RanchDioramaScene.tsx`：飛び石・白木2段フェンス・野花パッチ・雲のジオメトリ統合と浮遊パーティクルの `InstancedMesh` 化により約210 Draw Callsを削減
  - `src/components/three/RanchPondWaterfall.tsx`：水シェーダーマテリアルのアンマウント時 `dispose()` と泡ジオメトリ／マテリアル共有を追加
  - `src/components/three/DexModelViewer.tsx` / `src/app/dex/page.tsx`：一覧カードにモーダル表示中の背面描画停止（`paused`）と `cloneMaterials={false}` を適用し、詳細モーダルの姿／王冠切替時のWebGL `<Canvas>` 再生成を廃止
- 音声・状態管理・キャッシュ・バンドル設定
  - `src/components/HomeBgm.tsx` / `src/lib/sound.ts`：共有 `AudioContext` でのデコード済み `AudioBuffer` キャッシュ、`canPlayType` による対応形式優先（Ogg非対応環境での二重DL防止）、再生有効時のみの遅延ロードを実装
  - `src/lib/firebase/rooms.ts` / `src/lib/firebase/useOnlineRanch.ts` / `src/lib/firebase/useOnlineWallet.ts` / `src/lib/appStore.tsx`：同一UIDの `onlineRanches`・`onlineWallets` Firestore購読を参照カウント方式で1本に共有化。`appStore` の `localStorage` 自動保存を300msデバウンス（`pagehide`/`beforeunload` で即時保存）＋ Context `value` を `useMemo` 化
  - `next.config.ts` / `src/app/layout.tsx`：`/images/`・`/sprites/`・`/bosses/` の `Cache-Control` 追加、`experimental.optimizePackageImports` 設定、`Noto_Sans_JP` に `display: 'swap'` を明示

## 2026-12-18 READMEにレイド準備画面・バトル画面・ボス牧場画面のスクリーンショットを追加（claude/vigilant-thompson-2407mt）
- `docs/images/raid.webp`：レイド出撃準備画面（グループ作成・詳細設定を開いた状態）を追加
- `docs/images/battle.webp`：バトル画面（B1F・4択）を追加
- `docs/images/ranch.webp`：ボス牧場画面（飼育カルテを開いた状態）を追加
- `README.md`：画面一覧の参照を `raid.png` / `battle.png` / `ranch.png`（未配置）→ `raid.webp` / `battle.webp` / `ranch.webp` に変更
- `README.md`：画面一覧の表の列幅を `width="50%"` で固定（説明文の長さで列幅が変わり、レイド準備の画像だけ大きく表示されていたため）

## 2026-12-17 Vercelで資料読み込みが HTTP 500 になる不具合を修正（claude/stoic-fermi-11nk5c）
- 原因：`firebase-admin` が使う `jwks-rsa` が、ESM専用の `jose` 6 を `require()` で読み込み、Vercel上で `ERR_REQUIRE_ESM` が出て落ちていた（12/16 に資料APIへFirebase認証を追加してから発生）
- `package.json`：`overrides` に `jwks-rsa` → `jose@5.10.0`（CommonJS版あり）を追加。`jwks-rsa` が使う `importJWK` / `exportSPKI` は5系でも同じ使い方
- `package-lock.json`：上記に合わせて更新
- 影響：Firebase認証を使うAPI全般（資料抽出・要約・ソロ生成・ルーム系）

## 2026-12-17 READMEにホーム画面のスクリーンショットを追加（claude/nifty-franklin-pgbptv）
- `docs/images/home.webp`：ホーム画面のスクリーンショットを追加
- `README.md`：画面一覧のホーム画像の参照を `home.png`（未配置）→ `home.webp` に変更

## 2026-12-16 アカウント登録・ログインモーダルの影を削除（claude/gifted-ritchie-fllroy）
- `src/app/page.tsx`：ゲスト→アカウント保存モーダルに `auth-flat` を付与。外枠・羊皮紙・ボタンの影（下側の濃い帯）を消してフラットに
- `src/app/globals.css`：`auth-flat` のコメントを更新（CSS本体は変更なし）

## 2026-12-16 牧場の初期ボス2体を削除（newbattle）
- `src/data/mockData.ts`：`INITIAL_RANCH_MONSTERS`（せいきたん・わりこみん）を空配列に。新規アカウントは牧場が空の状態から始まる
- `src/lib/appStore.tsx`：保存済みデータ読み込み時に旧初期ボスのID（`mon-dragon-1` / `mon-ghost-1`）を除外
- `src/app/ranch/page.tsx`：選択中モンスターの既定値 `'mon-dragon-1'` を空文字に
- main を newbattle にマージ済み
- 追加：オンライン牧場からも除外。`src/lib/ranchMerge.ts` に `LEGACY_INITIAL_MONSTER_IDS` / `withoutLegacyInitialMonsters` を追加し、Firestore 読み込み（`useOnlineRanch.ts`）と同期マージで2体を外す。テストを1件追加

## 2026-12-16 ボス牧場を開くまでの時間を短縮（claude/ranch-open-speed）
- 原因：`/ranch?monster=…` リンクの先読みが `/ranch` と同じ扱いになり、`/ranch` 本体が先読みされていなかった。押した瞬間に始まる .glb（約12MB）の後ろに画面遷移の通信が並んでいた
- `src/app/page.tsx` のみ変更（UI・機能は変更なし）
  - ホームのアイドル時に `/ranch` を先読み（`router.prefetch`）
  - `?monster=` 付きリンクは自動先読みを止め、触れた時点でURLごとに先読み
  - 牧場ボタンに触れたとき、ページデータを先に取りに行き、.glb の先読みは 50ms 後（`RANCH_GLB_PRELOAD_DELAY_MS`）
- 計測（本番ビルド・クリック→URL切替）：通常 約480ms→約60ms、10Mbps＋CPU 4倍遅い条件 約7.4秒→約0.1〜0.3秒、モンスター別リンク 約390ms→約70ms
- APIの処理時間の上限を 60秒→300秒 に変更：`src/app/api/rooms/[roomId]/generate/route.ts`、`src/app/api/rooms/from-materials/route.ts`（`maxDuration`）
- 未使用の画像 `public/images/Image_he5g8xhe5g8xhe5g.jpeg` を削除（コードからの参照なし）

## 2026-12-16 ログイン画面の見た目を調整（claude/magical-ptolemy-877wfd）
- ボタン・タブ・パネルの影を削除（`.auth-flat` でログイン画面のみに適用。他画面の `rpg-btn-*` は変更なし）
- 「ゲストで今すぐ始める（入力なし）」→「ゲストで今すぐ始める」に変更し、左のアイコンも削除
- フォーム下の「オンライン討伐の仲間・獲得Pt…」の説明文を削除（ホームの正式登録モーダルでも非表示）
- タイトル下の「冒険者ギルド受付 ── …」の文言を削除
- Googleボタンを、ログイン側「Googleでログイン」／新規登録側「Googleで新規登録」に変更
- 余白を詰め、高さ667pxの画面でもスクロールなしで最下部まで表示
- 背景を画面に固定し、ログイン／新規登録の切替で背景画像の大きさが変わらないよう修正

## 2026-12-16 公開前の安全チェックを更新（担当③）
- [安全チェック20項目](docs/security-checklist.md) に検証範囲、結果と公開前の対応事項を記載。
- 認証13件、ゲーム関連69件、共通139件のテストと本番ビルドが成功。公開環境での確認は別途必要。
- 文書のみの更新。アプリ、Firestoreルール、公開環境の設定変更はなし。

## 2026-12-16 README.draft.md を削除（claude/charming-lovelace-hctmle ブランチ）
### 変更したファイル
- `README.draft.md`（削除）
- `change.md`
### 変更内容
- 内容は `README.md` に統合済みの古い下書きのため削除（他ブランチでの編集・他ファイルからの参照がないことを確認済み）

## 資料APIの本人確認（担当③）
- 資料抽出・要約・ソロ生成の3経路で、本文の読み込み前にFirebase IDトークンを検証する。匿名ゲストも利用可能。Firebase未設定のローカルデモではこの3機能を利用できない。サーバー側はルームと同じAdmin SDK設定が必要。
- レイド準備とソロ生成の通信に認証ヘッダーを追加。3経路の例外ログには資料やSDKのエラー本文を出さない。問題生成の指示、出題数、バトル、オンラインのルーム作成・進行処理は変更なし。
- 既存のルーム用Auth・Firestore Emulator（demo-slide-raid-room-test）で `node --conditions=react-server --import tsx --test tests/material-auth.test.ts` を実行。通常のテストでは生成を模擬する。
- 合成PPTXの抽出、実Geminiでの初回生成、2人の参加・最初の回答集計まで別途APIで確認。実機での完走は未確認。

## 2026-12-16 動作手順.md をコードに合わせて更新、READMEに機能を追記（claude/charming-lovelace-hctmle ブランチ）
### 変更したファイル
- `動作手順.md`
- `README.md`
- `change.md`
### 変更内容
- `動作手順.md`：Node.js のバージョンを 24.12 以上 25 未満に修正。Gemini 実装済み・資料からの問題作成にはキーが必要なことを反映。レイド準備（4択／〇×・制限時間・1人で出撃・グループ作成）、軽量2D／3D切替、お助けアイテム、牧場の復習、ボス図鑑、Emulator起動、環境変数、コマンド一覧、困ったとき、ディレクトリ構成を更新
- `README.md`：回答形式（4択／〇×）と制限時間、1人で出撃（NPC協力）、お助けアイテム3種の表、バトルの軽量2D表示を追記。攻撃に必要な人数の書き方を「2人以下は全員、3人以上は半数切り上げ」に修正。展望の軽量モードを「バトルは実装済み、他の3D画面は未対応」に修正

## 2026-12-16 main を newbattle に取り込み（newbattle ブランチ）
### 変更したファイル
- `change.md`
- `tests/online-ranch.test.ts`
### 変更内容
- main の最新変更をマージした
- `change.md` のコンフリクトは両方の記載を残して解消
- `tests/online-ranch.test.ts` は newbattle 側の書き方（`secondRoom()` を使う版）にそろえた（main 側も同じ「講義名＋ルームID」への修正で、内容は同等）

## 2026-12-16 ボス図鑑の未討伐枠デモ表示を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/dex/page.tsx`
### 変更内容
- ボス図鑑ヘッダーの「未討伐枠デモ表示」スイッチと、関連する状態・処理を削除（討伐済みかどうかは実データのみで判定）
### 確認したこと
- `npm run build` 成功
## 2026-12-16 ホームのプレイヤーアイコンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- ホーム左上のプレイヤー情報で、自分の画像を設定したアイコンの下の影を削除
### 確認したこと
- `npm run build` 成功
## 2026-12-16 設定画面の消音中の説明文を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- 設定画面の「いまは消音中です。上の「サウンド OFF」を押すと音が出ます。」の説明文を削除（スクロールせずに収まるようにするため）
### 確認したこと
- `npm run build` 成功
## 2026-12-16 設定画面のボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/globals.css`
- `src/app/page.tsx`
### 変更内容
- 影なし用のクラス `rpg-btn-flat` を追加（外側の影と押し込みの動きを消す）
- 設定画面の「自分の画像を選ぶ」「変更」「ログアウト」（ゲスト時の「ログイン」も同じ位置なので同様）に適用。他画面のボタンはそのまま
### 確認したこと
- `npm run build` 成功
## 2026-12-16 ボス図鑑でもホームのBGMを流す（newbattle ブランチ）
### 変更したファイル
- `src/components/HomeAmbience.tsx`
### 変更内容
- ボス図鑑（`/dex`）でもホームと同じ曲（道なりに）を流すようにした。ホーム⇔図鑑を行き来しても曲は途切れない
- 背景（流れるパノラマ）は図鑑には出さない（図鑑側の背景のまま）
### 確認したこと
- `npm run build` 成功
## 2026-12-16 ボス撃破後の「次へ」の下にも「又はキーを押す」を表示（newbattle ブランチ）
### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
### 変更内容
- ボス撃破後の最後の解説（リザルトへ進む「次へ」）にも、通常の「次へ」と同じく「又はキーを押す」を表示するようにした（PCはボタンの下、スマホは横）
### 確認したこと
- `npm run build` 成功
## 2026-12-16 試験を登録したときに試験カードがずれるのを修正（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- PC（幅768px以上）では、試験の内容（砂時計・あと○日・試験日）を羊皮紙の枠の中央に置くようにした（未登録時の文言と同じ位置指定。修正前はカード全体の中央に置かれ、下の暗い部分へずれていた）
- 砂時計の高さを画面の高さに合わせて80〜104pxにし、ボードが縮んでも枠からはみ出さないようにした
### 確認したこと
- 1280×800／1280×650／900×800／1440×900：試験1件・2件とも内容が枠内に収まる
- スマホ幅（390px）：修正前と同じ見た目
- `npm run build` 成功
## 2026-12-16 牧場（オンライン）のテストを今のモンスターIDの形に修正（newbattle ブランチ）
### 変更したファイル
- `tests/online-ranch.test.ts`
### 変更内容
- 牧場の仲間のIDは「講義名＋ボスの種類（ルームIDから決まる）」になったのに、テストが講義名だけでIDを作っていたため直した
- 「同じ講義の別ルームを同時クリア」のテストは、ボスの種類が同じルームを選んで行うようにした（ボスが違うと別の仲間になるため）
- 「同じ講義でもボスの種類が違えば別の仲間として保存する」テストを追加
### 確認したこと
- `npm run test:rooms:emulator` 69件すべて成功（修正前は牧場のテスト6〜7件が失敗）
- `npx tsc --noEmit` でテストの型エラーがなくなった

## 2026-12-16 資料を見ないと解けないクイズが出ないようにした（newbattle ブランチ）
### 変更したファイル
- `src/lib/geminiQuiz.ts`
- `src/lib/quizValidation.ts`
- `src/lib/quizValidation.test.ts`
### 変更内容
- クイズ生成の指示に「資料を持っていなくても、学習していれば問題文と選択肢だけで解ける形にする」ルールを追加
  - 「p.4」「スライド」「上の図」「この表」「上記」「本講義で」などを問題文に書かない
  - 式・図を問うときは、何の式・図なのかを言葉で説明する
- 資料を参照する問題文を見分ける関数 `referencesMaterial()` を追加し、生成後にそうした問題を除外
- 除外しても必要数が残るよう、予備として2問多めに生成させ、必要数だけ使う
- ページ指定の書き方の検出を追加：pp.3-5／page 4／スライド4／スライド番号4／4P目／4ｐ／第3回の講義
  - 「P2P」「MP3」「IPv4」「第3回十字軍」などの用語は除外しない
- 順番・漢数字の書き方も検出：4番目のスライド／2つ目の図／3個目の例／スライド四／三ページ目／最初のスライド／最後のページ
  - 「配列の2番目の要素」「第一正規形」「最初に実行される関数」などは除外しない
### 確認したこと
- `npm test` 全件成功（例：「スライドp4に書いてある式は何か」を検出、「ER図で実体を表すものは」は残す）
- `npm run build` 成功
- 実際のGemini生成での確認は未実施（APIキーなし）

## 2026-12-16 オンラインの1問目の開始演出・回答時間と、ボス撃破後のタイマーを修正（newbattle ブランチ）
### 変更したファイル
- `src/lib/server/turnService.ts`（1問目の開始時刻を全員の読み込み完了で決める `markBattleLoaded` を追加）
- `src/lib/roomContracts.ts`（`BATTLE_INTRO_MS` を 3000→2000、`BATTLE_LOAD_WAIT_MS`＝10000 を追加、`GameAction` に `'loaded'`、`PublicTurn` に `waitingForLoad`・`loadedUids` を追加）
- `src/lib/server/roomApi.ts`・`src/lib/server/roomService.ts`・`src/app/api/rooms/[roomId]/game/[action]/route.ts`（`loaded` 操作の受付・回数制限）
- `src/lib/firebase/rooms.ts`（ターンの新しい項目を読む）
- `src/components/battle/OnlineBattleRoom.tsx`
- `src/components/battle/RaidStartOverlay.tsx`（コメントのみ）
- `src/components/OnlineRoomPanel.tsx`・`src/components/RoomTurnPanel.tsx`（文言）
- `tests/battle-load-wait.test.ts`（新規）・`package.json`（`test:rooms` に追加）
### 変更内容
- 原因：1問目の回答開始を「開始ボタン＋3秒」に決めていたため、バトル画面の読み込みが遅い人は演出が飛ばされ、回答時間も読み込みの分だけ減っていた
- 1問目は全員のバトル画面（敵・問題）の読み込み完了をサーバーが待ち、そろったら2秒後（開始演出1.5秒＋余裕）を回答開始にする。制限時間はそこから丸ごと使える
- 待つ間は「仲間の準備を待っています…（n/m人）」を表示。読み込めない人がいても最大10秒で始める
- ボス撃破後（結果表示中）もタイマーの残り時間が減って見えていたのを、止まった時点の値で止めるようにした
- 集合画面の「ホストが準備・開始するのを待っています。」を「…」に変更
### 確認したこと
- Firebase Emulator＋開発サーバー＋ブラウザ2つで確認：全員そろうと2人同時に開始演出が流れ、演出後の残り時間は約15秒（制限15秒）。片方を遅くしても演出が出て、回答時間は減らない
- ボス撃破後、3秒待ってもタイマーが止まったまま（5.4秒→5.4秒）
- `npm test` 137件成功、`npm run build` 成功、Emulatorテストの新規2件成功
- `tests/online-ranch.test.ts` の6〜7件の失敗は変更前から（牧場モンスターIDの引数が古い）。今回の変更とは関係なし
## 2026-12-16 牧場の左の一覧を島にいる5体だけにした（newbattle ブランチ）
### 変更したファイル
- `src/app/ranch/page.tsx`
### 変更内容
- 左のモンスター一覧に、島（3D牧場）に表示中のモンスター（最大5体：選択中＋お気に入り優先）だけを出すようにした
- 並びは元の一覧順のまま（選んでも順番が入れ替わらない）
- 6体目以降は「検索・管理」から選ぶと島と一覧に入れ替わって表示される
### 確認したこと
- ゲスト（2体）で一覧と島の表示が一致する
- `npm run build` 成功


## 2026-12-16 ホーム画面の下のボタンが見切れるのを修正（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- PC（幅1024px以上）では、画面の高さに合わせて中央の「ギルド学習作戦ボード」を縮めるようにした（上下の表示分 290px を引いた高さに収める。最大幅 1040px は従来どおり）
- ボードが縮んだときに週間カレンダーの盾がはみ出さないよう、盾の高さも画面の高さに合わせて縮める（56〜86px）
### 確認したこと
- 1280×600／1366×660／1280×720：レイド出撃・ボス牧場・交換所・ボス図鑑が画面内に収まる（修正前は 1366×660 で下が約30px見切れていた）
- 1920×950：修正前と同じ見た目
- `npm run build` 成功

## 2026-12-16 パスワード再設定の受付表示
- `src/components/AuthForm.tsx` で送信中・受付結果・エラーを再設定ボタン直下に表示し、画面外のメッセージをスクロールして見えるようにした。
- メールアドレスの編集時に前の受付表示を解除する。Auth Emulatorでは実メールが届かないことを明示する。
- Firebaseの送信処理は変更していない。受付だけでは実際のメール到着を判定できない。

## 2026-12-15 「全員で開始」後に白い画面を挟まないように修正（newbattle ブランチ）
### 変更したファイル
- `src/components/OnlineRoomPanel.tsx`
- `src/components/battle/OnlineBattleRoom.tsx`
- `src/components/battle/OnlineBattleSkeleton.tsx`（新規）
- `src/app/room/[roomId]/loading.tsx`（新規）
### 変更内容
- 開始後、バトル画面へ移るまでは集合画面をそのまま表示（ボタンは「出撃中…」で押せない）。これまでは空の表示になっていた
- バトル画面の読み込み中・ルーム接続中は、白い空の画面ではなくバトル画面と同じ配置の枠（左にステージ、右に問題の列）を表示
### 確認したこと
- Firebase Emulator＋開発サーバー＋ブラウザで「全員で開始」を押し、100ms間隔で画面を記録：集合画面 → バトル画面の枠 → バトル画面となり、白い画面は出ない

## 2026-12-15 集合画面の「全員で開始」ボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/components/OnlineRoomPanel.tsx`
### 変更内容
- 「全員で開始」ボタンの影と、ホバーで浮く動きを削除
### 確認したこと
- `npm run build` 成功

## 2026-12-15 倒したボスが図鑑に記録されないことがある問題を修正（newbattle ブランチ）
### 変更したファイル
- `src/lib/appStore.tsx`（`recordBattleOutcome`：既存の仲間を探す条件に「ボスの種類」を追加。既存関数の仕様変更だが依頼により変更）
- `src/lib/server/onlineRanch.ts` / `src/lib/server/turnService.ts`（オンライン牧場の仲間のIDを「講義タイトル＋ボスの種類」から作るように変更）
- `src/app/dex/page.tsx`（`useOnlineRanch` を使い、オンライン牧場の仲間も図鑑に合わせて表示）
### 変更内容
- 同じ講義で別の種類のボス（例：1回目ドラゴン→2回目ゴーレム）を倒しても、撃破回数が増えるだけで新しい種類が図鑑に出なかった → 種類が違えば別の仲間として追加
- オンライン対戦の勝利は Firestore にしか保存されず図鑑に出なかった → 図鑑でオンライン牧場も読む
- 以前のオンライン仲間（タイトルだけのID）はそのまま残り、図鑑にも出る。同じ講義・同じ種類を再び倒すと新しいIDで別の仲間になる（初回のみ）
### 確認したこと
- `npm test` 137件成功、`npm run build` 成功

## 2026-12-15 牧場：左のモンスター一覧を5体スクロールなしで表示、左上のボタンをクリーム色に（newbattle ブランチ）
### 変更したファイル
- `src/app/ranch/page.tsx`（担当外ファイル。依頼により見た目のみ変更）
### 変更内容
- PC（lg 以上）では左のモンスター一覧の高さ上限を 44vh → 画面の高さ−10rem に広げ、5体ならスクロールなしで全員見えるようにした（スマホは下の飼育カルテと重ならないよう従来どおり）
- 左上の「仲間 ○」「お気に入り」「検索・管理」の背景を濃い茶色 → `#F6E6CC` に変更し、文字・アイコンを濃い茶色系に。お気に入り表示中（ON）の金色はそのまま
### 確認したこと
- `npm run build` 成功
- 5体のデータで 1300×750・1366×680 の両方で一覧がスクロールなしに収まることを確認（scrollHeight = clientHeight）

## 2026-12-15 ボス図鑑・牧場の影をすべて削除、牧場の飼育カルテを少し大きく（newbattle ブランチ）
### 変更したファイル
- `src/app/globals.css`（`.flat-ui` を追加：中の要素の box-shadow をすべて消す。文字の影は残す）
- `src/app/dex/page.tsx` / `src/app/ranch/page.tsx`（画面全体に `flat-ui` を付与。牧場は担当外ファイルだが依頼により変更）
- `src/components/Navbar.tsx`（牧場で出る「ボス図鑑」ボタンの影・浮く動きを削除）
### 変更内容
- ボス図鑑：見出し・カード・「詳細を見る」「レイドで新ボスに挑む」などの影を削除
- 牧場：左のモンスター一覧、飼育カルテ、下のセリフ欄、上部の試験・緊急バナーなどの影を削除（選択中モンスターの光る演出も影の一種のため消える）
- 牧場の右下の飼育カルテの幅を広げた（312/326px → 340/360px、PCは350/370px）。名前が省略されにくくなる
### 確認したこと
- `npm run build` 成功
- 図鑑・牧場で影の付いた要素が0件であることを確認、1300×750 で飼育カルテがセリフ欄と重ならないことを確認

## 2026-12-15 牧場の左のモンスター一覧のスクロールバーを非表示（newbattle ブランチ）
### 変更したファイル
- `src/app/ranch/page.tsx`（担当外ファイル。依頼により見た目のみ変更）
- `src/app/globals.css`（`.scrollbar-hidden` を追加）
### 変更内容
- 牧場の左側の縦並びモンスター一覧で、縦・横のスクロールバーを表示しないようにした（数が多いときはホイール・スワイプで縦に動かせる）
- 横方向のスクロールをなくした。選択中の左の黄色いポインタが切れないよう、左に余白を取ってその分だけ左へずらした
### 確認したこと
- `npm run build` 成功、牧場画面でスクロールバーが出ず、ポインタが切れないことを確認

## 2026-12-15 交換所の交換ボタンの影を削除、単位Ptボタンを「○○Pt │ ○○Pt」表記に（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
- `src/components/OnlineShopSection.tsx`
### 変更内容
- 交換所の「○○ Pt で交換」「○○ 単位Pt で購入」ボタン（Pt不足時の灰色ボタンも）の影・浮く動きを削除
- オンラインPt交換所の「○○ オンラインPtで交換」「交換を再確認」ボタンの影・浮く動きを削除
- ホームの単位Ptボタンを「💰 5,235Pt │ 770Pt」の表記に変更（末尾の「単位Pt」をなくし、各数字に「Pt」を付けた）
### 確認したこと
- `npm run build` 成功、交換所のボタンの box-shadow がなくなっていることを確認

## 2026-12-15 ホームの学習作戦ボードの背景画像を差し替え（newbattle ブランチ）
### 変更したファイル
- `public/images/ui/guild-board-bg-v2.webp`（新規・2000×834）
- `src/app/page.tsx`（背景画像の参照先を変更）
### 変更内容
- ボード背景を `guild-board-bg.png` → `guild-board-bg-v2.webp` に変更
- 新旧で縦横比（約2.40）と各枠の位置がほぼ同じ（差1%未満）なので、文字や部品の配置はそのまま
- 旧画像 `public/images/ui/guild-board-bg.png` は削除せず残している（参照はなし）
### 確認したこと
- `npm run build` 成功、1300×800 でホーム画面を撮影し、枠の中に各部品が収まることを確認

## 2026-12-15 オンラインのレイド開始演出をバトル画面で敵・問題が出てから流す／黒い画面を削除（newbattle ブランチ）
### 変更したファイル
- `src/components/OnlineRoomPanel.tsx`（集合画面）
- `src/components/battle/OnlineBattleRoom.tsx`
- `src/components/battle/onlinePlayers.ts`（使わなくなった `raidIntroPlayedKey` を削除）
- `src/components/battle/RaidStartOverlay.tsx`（コメントのみ）
### 変更内容
- 集合画面で「全員で開始」したあと、黒い全画面の上で開始演出を流してから移動していたのをやめ、すぐバトル画面へ移動する
- バトル画面で、1問目の問題を受け取り、3D表示の部品の読み込みが終わってから（2D表示ならすぐ）、チームメンバーと「RAID START」の演出を出す
- バトル画面の接続中に出していた黒い全画面も削除（背景のまま待つ）
- 演出はこれまでどおり、1問目の回答開始時刻（サーバーが `BATTLE_INTRO_MS` = 3秒遅らせた時刻）より前に表示できたときだけ流す
### 確認したこと
- `npm run build` 成功、`npm test` 137件成功
- オンライン対戦は Firebase が必要なため画面では未確認

## 2026-12-15 オンラインのボス出現待ち時間を2.0秒に短縮（newbattle ブランチ）
### 変更したファイル
- `src/lib/roomContracts.ts`
### 変更内容
- `BOSS_INTRO_MS` を 2500 → 2000ms に変更。WARNING を「NEXT FLOOR › BOSS」と同時に出すようにしたため、WARNING（2秒）が終わるとすぐ回答開始になる
- サーバー（`src/lib/server/turnService.ts`）がボス戦最初の問題の回答開始・締切をこの時間だけ遅らせる
### 確認したこと
- `npm run build` 成功、`npm test` 137件成功（ルームのエミュレーターテストは未実施）

## 2026-12-15 ボス出現のWARNINGを「NEXT FLOOR › BOSS」と同時に、RANKバッジ・参加ボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/components/battle/FloorTransitionOverlay.tsx`（`BOSS_WARNING_DELAY_MS` を 500 → 0）
- `src/app/room/[roomId]/page.tsx` / `src/components/battle/OnlineBattleRoom.tsx`
- `src/app/raid/page.tsx`
### 変更内容
- ボス出現時、WARNING 演出と警報サイレンを「NEXT FLOOR › BOSS」の表示と同じタイミングで出す（ソロ・オンライン）
- リザルトの「RANK」バッジの影を削除（ソロ・オンライン）
- レイド準備画面の「このグループに参加する」ボタンの影・浮く動きを削除
- サーバー側のボス出現の待ち時間 `BOSS_INTRO_MS`（2500ms、`src/lib/roomContracts.ts`）は変更なし。オンラインでは WARNING が終わってから回答開始まで約0.5秒あく
### 確認したこと
- `npm run build` 成功、`npm test` 137件成功

## 2026-12-15 リザルトの勝利見出しを「RAID CLEAR！」に変更（newbattle ブランチ）
### 変更したファイル
- `src/app/room/[roomId]/page.tsx`（1人モード）
- `src/components/battle/OnlineBattleRoom.tsx`（オンライン）
### 変更内容
- リザルト画面の勝利時の見出し「レイドクリア！」→「RAID CLEAR！」

## 2026-12-15 リザルトの罫線を端から離す・「次へ」下の文言変更・問題枠とプレイヤーカードの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/room/[roomId]/page.tsx`（1人モード）
- `src/components/battle/OnlineBattleRoom.tsx`（オンライン）
- `src/components/battle/PlayerCard.tsx`
### 変更内容
- リザルト左の枠（正答数・獲得Pt・牧場加入）の区切り罫線を、枠の左右の端につなげず内側で止めるように変更（ソロ・オンライン）
- 1人モードの「次へ」ボタン下の文言を「何かキーでも次へ」→「又はキーを押す」に変更
- 問題文の枠の影を削除（ソロ・オンライン）
- プレイヤーカードと、カード右の〇✕マークの影を削除
### 確認したこと
- `npm run build` 成功、`npm test` 成功
- 1人モードを最後までプレイし、リザルトの罫線が端から離れていることをスクリーンショットで確認

## 2026-12-15 試験未登録メッセージを羊皮紙枠の中央へ、ホームボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
- `src/components/Navbar.tsx`
### 変更内容
- 「試験日程がまだ登録されていません。下のボタンから追加しよう！」を、PCでは背景イラストの羊皮紙枠の真ん中に表示（以前は枠の下寄りに出ていた）
- 左上の「ホーム」ボタンの影と、ホバーで浮く動きを削除
- 「試験日程を登録・編集」ボタンは前回の変更で影なし（`box-shadow` が none であることを確認）
### 確認したこと
- `npm run build` 成功
- 1600×900・1024×768 でメッセージが枠の中央に出ることをスクリーンショットで確認

## 2026-12-15 1人モード：「途中でやめますか？」の確認画面の間はタイマーを止める（newbattle ブランチ）
### 変更したファイル
- `src/lib/leaveGuard.ts`（確認画面を出しているかの状態 `leaveDialogOpen` を追加）
- `src/components/Navbar.tsx`（確認画面の表示中を通知）
- `src/app/room/[roomId]/page.tsx`
### 変更内容
- 確認画面の表示中は、制限時間のタイマーバー・残り秒数・タイマー音を止める。「続ける」で続きから再開
- NPC仲間の回答も止める（回答予定は問題ごとに1回だけ決め、再開時は残り時間ぶんだけ待つ）
- 自分の回答秒数（速答回復の判定に使う）から、止めていた時間を除く
### 確認したこと
- `npm run build` 成功、`npm test` 137件成功
- Playwright：確認画面を15秒出しても残り時間（11.8秒）とNPCの回答数が変わらず、「続ける」後に再び減ることを確認

## 2026-12-15 1人モードの途中離脱に警告、オンラインのクイズ中はホームボタンを非表示（newbattle ブランチ）
### 変更したファイル
- `src/lib/leaveGuard.ts`（新規：左上ホームボタンの警告文・非表示を画面から切り替える共有状態）
- `src/components/Navbar.tsx`
- `src/app/room/[roomId]/page.tsx`（1人モード）
- `src/components/battle/OnlineBattleRoom.tsx`（オンライン）
### 変更内容
- 1人モードのバトル中に左上の「ホーム」を押すと、「途中でやめると記録（獲得Pt・討伐数・復習用の問題）は残りません」という確認ダイアログを表示。「続ける」で戻り、「やめてホームへ」でホームへ移動。リザルト画面では警告なし
- ダイアログ表示中のキー入力はバトル画面（回答・次へ）に届かない
- オンラインのクイズ中は左上の「ホーム」ボタンを表示しない（リザルト画面では表示）
### 確認したこと
- `npm run build` 成功
- 1人モード：ホームボタンで警告が出る／ダイアログ中にキー「1」を押しても回答されない／解説は30秒以上待っても進まず、キーで次の問題へ進む（Playwright）
- オンラインのホームボタン非表示は Firebase が必要なため画面では未確認

## 2026-12-15 クイズの「次へ」ボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/room/[roomId]/page.tsx`（1人モード）
- `src/components/battle/OnlineBattleRoom.tsx`（オンライン）
### 変更内容
- 解説画面の「次へ」ボタン（最後の問題のリザルトへ進む「次へ」も含む）の影と、ホバーで浮く動きを削除

## 2026-12-15 1人モードの解説画面は自分で「次へ」を押すまで進まないように変更（newbattle ブランチ）
### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
### 変更内容
- 1人モード（NPCと協力）の解答解説後、時間（最初の1人から10秒／30秒）で自動的に次へ進む処理を削除
- 自分が「次へ」ボタンを押すか、何かキーを押すとすぐ次の問題へ進む（NPC仲間の準備待ちもなし）
- NPC仲間が自動で「次へ」を押す処理と、「全員で次へ x/y・あと○秒」の表示を削除し、「何かキーでも次へ」の案内に変更
- オンライン対戦（`OnlineBattleRoom` / サーバー側の `src/lib/battle/advance.ts`）は変更なし
### 確認したこと
- `npm test` 137件成功、`npm run build` 成功

## 2026-12-15 レイド準備画面の外枠・見出しの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/raid/page.tsx`
### 変更内容
- 「レイド出撃準備」の見出し帯と「QUEST BOARD」の札の影を削除
- 作成／参加パネルの白い角丸の枠（`rpg-parchment`）の影を削除（ルーム作成後の枠も同様）

## 2026-12-15 単位Ptをソロ／オンラインで並べて表示、各ボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
- `src/app/raid/page.tsx`
### 変更内容
- ホームの単位Ptボタンを「ソロPt │ オンラインPt 単位Pt」の表示に変更（オンラインPtが読めないときは「-」）
- ホームの「牧場復習へ」「鎮静化」「奪還へ」の小ボタンの影・ホバーで浮く動きを削除
- レイド準備画面の「グループを作成して出撃」「1人で出撃」ボタンの影・浮く動きを削除
- レイド準備画面の「グループを作成／コードで参加」切り替えボタンの影を削除
- 共通クラスは変えず、該当箇所だけ `!shadow-none !transform-none` で上書き

## 2026-12-15 交換所・ボス図鑑・試験日程ボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- ホーム左下の「交換所」「ボス図鑑」の丸いボタンの影と、ホバーで浮く動きを削除
- 「試験日程を登録・編集」ボタンの影と、ホバー／押下時の上下の動きを削除
- 共通クラス（`rpg-medallion` / `rpg-cmd-gold`）は変えず、この3か所だけ `!shadow-none !transform-none` で上書き

## 2026-12-15 「レイド準備へ」（新ルーム作成）のテストを追加（newbattle ブランチ）
### 変更したファイル
- `tests/room-turns.test.ts`
### 変更内容
- `rematch` のテストを追加：終了前・メンバー以外・余分な入力の拒否、最初に押した人がホストの新ルーム（待機中・同じ問題/難易度/制限時間・戦闘状態なし）、2人目以降は同じルームへ入り押し直しても人数が増えない、新ルームの開始、開始後の参加拒否
- 既存テスト「新ルールは個人コンボと敵体力を同期し…」の期待値を、現在の鬼の雑魚体力（5→3、bf40424 で変更済み）に合わせて修正
- `npm run test:rooms:emulator`：66件すべて成功

## 2026-12-15 試験日程の初期データ（デモ用2件）を自動で入れないように変更（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- 初回表示時に「データベース論 期末試験」「アルゴリズムとデータ構造 試験」を自動登録していた処理（`createDefaultExams`）を削除。未登録なら0件で始まる
- すでに localStorage に保存済みのデモ用2件（id が `exam-default-` で始まるもの）は読み込み時に取り除く。ユーザーが自分で追加した試験はそのまま

## 2026-12-15 リザルトの「レイド準備へ」で同じ資料の集合画面へ戻る（newbattle ブランチ）
### 変更したファイル
- `src/components/battle/OnlineBattleRoom.tsx`
- `src/lib/server/roomService.ts`（`rematchLobby` を追加）/ `src/lib/server/roomApi.ts`
- `src/app/api/rooms/[roomId]/rematch/route.ts`（新規）
- `src/lib/firebase/rooms.ts`（`rematchOnlineRoom` を追加）/ `src/lib/roomContracts.ts`（`RoomAction` に `rematch` を追加）
### 変更内容
- オンラインのリザルトで「レイド準備へ」を押すと、終了したルームと同じ問題・設定（難易度・形式・制限時間）で新しい集合ルームを作り、集合画面（参加コード・QR・全員で開始）を表示する
- 最初に押した人がホスト。ほかの元メンバーが押すと、同じ新ルームに招待なしで入る（満員・開始済み・期限切れはエラー表示）
- 新ルームは別ルームなので、そこでのバトルも Pt・EXP が通常どおり付与される
- 作成回数の上限は1時間に10回（`consumeRoomQuota` の `rematch`）

## 2026-12-15 リザルト画面の外枠の影を削除（newbattle ブランチ）
### 変更したファイル
- `src/components/battle/OnlineBattleRoom.tsx` / `src/app/room/[roomId]/page.tsx`
### 変更内容
- リザルト画面（ソロ・オンライン）の外枠の下に出ていた濃い影を削除（上端の光沢は残す。ほかの木枠パネルは変更なし）

## 2026-12-15 オンラインのリザルトのチーム成績を横1列・3行表示に変更（newbattle ブランチ）
### 変更したファイル
- `src/components/battle/OnlineBattleRoom.tsx`
### 変更内容
- チーム成績を参加人数ぶん（最大4人）横1列に並べるように変更（スマホでも横1列）
- 各枠を「名前」「正解数：○問」「最大コンボ：○」の3行表示にし、枠の高さを3行に合わせた。長い名前は省略（…）表示、マウスを乗せると全文

## 2026-12-15 ソロのリザルト左列も1つの枠にまとめた（newbattle ブランチ）
### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
### 変更内容
- 正答数・獲得Pt・牧場加入の3つの枠を1つの枠にまとめ、項目の間を罫線（金色・やや透過）で区切った（オンラインと同じ形。3項目は均等な高さのまま）

## 2026-12-15 オンラインのリザルト左列を1つの枠にまとめた（newbattle ブランチ）
### 変更したファイル
- `src/components/battle/OnlineBattleRoom.tsx`
### 変更内容
- 正答数・獲得Pt・EXP・牧場加入の4つの枠を1つの枠にまとめ、項目の間を罫線（金色・やや透過）で区切った

## 2026-12-15 オンライン開始演出の流れ・ボス出現演出中の操作ロック・リザルト文言（newbattle ブランチ）
### 変更したファイル
- `src/components/OnlineRoomPanel.tsx` / `src/components/battle/OnlineBattleRoom.tsx` / `src/components/battle/onlinePlayers.ts`（新規）
- `src/components/battle/RaidStartOverlay.tsx`（コメントのみ）/ `src/components/battle/ResultLevelPanel.tsx`
- `src/app/room/[roomId]/page.tsx`
- `src/lib/roomContracts.ts` / `src/lib/server/turnService.ts`
### 変更内容
- 「全員で開始」後、集合画面の進行パネル（クイズ・味方HPの枠）と「バトルに接続しています…」の枠を出さず、暗い画面でメンバーが上下から集まる RAID START 演出を流してからバトル画面へ移る（演出は集合画面で1回だけ。バトル画面では再生しない）
- 1問目の回答開始の遅らせを 1.5秒 → 3秒に変更（演出＋画面移動・接続の時間を含める）
- ボス出現演出（NEXT FLOOR › BOSS → WARNING）の再生中は、ソロ・オンラインとも回答・アイテムボタンを押せない（キー操作も無効）。ソロはその間タイマーとNPCの回答も止める。オンラインはボス戦の最初の問題だけ、サーバーが回答開始と締切を2.5秒遅らせる（`BOSS_INTRO_MS`）
- オンラインのリザルトから「EXPはステージクリア時だけ獲得できます」の説明文を削除
- 負けたときのリザルトの「牧場加入」を「牧場加入ならず...」に変更（ソロ・オンライン）

## 2026-12-15 「リンクをコピー」ボタンの影を削除（newbattle ブランチ）
### 変更したファイル
- `src/components/OnlineRoomPanel.tsx`
### 変更内容
- 下に出ていた濃い茶色の影を消した（上端の光沢は残す）。押したときに沈む動きも止めた。他の金色ボタンは変更なし

## 2026-12-15 オンラインのバトル画面・リザルト画面をソロと同じ見た目に統一（newbattle ブランチ）
### 変更したファイル
- `src/components/battle/OnlineBattleRoom.tsx`（バトル画面・リザルト画面を作り直し）
- `src/lib/firebase/useOnlineTurn.ts`（新規：1ターン分の購読・回答・アイテム・進行確認のフック）
- `src/components/RoomTurnPanel.tsx`（上のフックを使う形に整理。見た目・動作は変更なし）
### 変更内容
- バトル画面：ソロと同じ1画面レイアウト（ぼかした背景＋木枠、左にステージ・プレイヤー帯・COMBO・味方HPゲージ、右にタイマーバー・羊皮紙の問題文・色付き選択肢・アイテム3列）
- タイマーバーはサーバーの締切（deadlineAtMs）に合わせて縮む。斬撃・被ダメージ/回復の数字・スマホ縦画面の案内・キー操作（1〜4で回答、解説中は何かキーで次へ）もソロと同じ
- 解説中は「正解・チーム正解数・解説」と「次へ（全員で次へ x/y・あと○秒）」をソロと同じ位置に表示
- 上部の「資料・グループ管理」ヘッダーとデバッグ用の数値欄・「進行を確認」リンクは削除（進行の確認は自動で継続）
- リザルト：ソロと同じデザイン（ランク札・正答数・獲得Pt・牧場加入・弱点克服シート）。EXP/レベル欄とチーム成績を追加、ボタンは「レイド準備へ／ホームに戻る／ボス牧場へ行く」
- 弱点克服シートは、この画面を開いてから結果が出た問題だけで作る（オンラインの問題にはスライドページ番号が無いので「第○問」と表示）

## 2026-12-15 ホームの経験値バーの余白・長さ・%の大きさを調整（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx` / `src/components/LevelBar.tsx`
### 変更内容
- 名前とレベル表示の間を広げた（gap-2 → gap-4）
- バーを固定幅（w-36）から、設定ボタンの手前まで伸びる幅に変更（最小 7rem）
- 右の「○%」を 10px → text-sm に拡大

## 2026-12-15 レベル表示を経験値バー（左にLv・右に%）に変更（newbattle ブランチ）
### 変更したファイル
- `src/components/LevelBadge.tsx` → `src/components/LevelBar.tsx`（名前変更・作り直し）
- `src/components/battle/ResultLevelPanel.tsx` / `src/app/page.tsx` / `src/app/globals.css`
- `src/lib/level.ts` / `src/lib/level.test.ts`
### 変更内容
- レベル表示を「Lv○ ＋ 今のレベルの経験値バー ＋ ○%」の横並びに変更。バーの色は `#2DA32D`
- ホームの名前の横：小さい経験値バー（動きなし）
- オンラインのリザルト：獲得前→獲得後へバーが伸び、100%で白く光る → レベルの数字がせり上がる → 余りを次のレベルのバーへ持ち越す（何レベル上がっても順に再生）。「LEVEL UP!」も表示
- 演出の時間は `LevelBar.tsx` 先頭の定数。動きを減らす設定（prefers-reduced-motion）では最終状態だけ表示
- バーの動きを区間に分ける純粋関数 `levelBarSegments` と `%` 計算 `levelProgressPct` を追加（テスト付き）

## 2026-12-15 オンライン対戦に経験値（EXP）とプレイヤーレベルを追加（newbattle ブランチ）
### 変更したファイル
- `src/lib/level.ts`（新規）/ `src/lib/level.test.ts`（新規）
- `src/lib/server/turnService.ts`
- `src/lib/onlineItems.ts` / `src/lib/firebase/rooms.ts`
- `src/components/LevelBadge.tsx`（新規）/ `src/components/battle/ResultLevelPanel.tsx`（新規）
- `src/components/battle/OnlineBattleRoom.tsx` / `src/app/page.tsx` / `src/app/room/[roomId]/page.tsx`
- `tests/room-turns.test.ts`
### 変更内容
- EXPはオンライン対戦のステージクリア（勝利）時だけ入る。量は獲得単位Ptと同じ。敗北・1人モードでは入らない
- サーバーが単位Ptと同じトランザクションで `onlineWallets/{uid}.exp` に加算（再送でも二重付与しない）。付与記録 `rewards/{roomId}` に `expGained` と `expBefore` を残す
- レベルはDBに保存せず累計EXPから計算（Lv1→2は300、以降1レベルごとに+150。最大Lv99。定数は `level.ts` 先頭）
- オンラインのリザルトに「獲得EXP」「Lv.○ → Lv.○ / LEVEL UP!」「次のレベルまで」を表示
- ホームの自分の名前の横に「Lv.○」を表示（Firebaseログイン中のみ）
- 1人モードのリザルトに「EXP・レベルはオンライン対戦でステージクリアすると獲得できます」と案内
- Firestoreのルール・インデックス・コンソール設定は変更なし。同じアカウントなら他端末でも引き継がれる

## 2026-12-15 「連続防衛 ○日達成中！」も「連続レイド」に統一（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- 「連続防衛 ○日達成中！」→「連続レイド ○日達成中！」

## 2026-12-15 設定ボタン・戦績の札の影を削除、「連続レイド」に名称変更（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- 設定（歯車）ボタン：背景を `#F6E6CC` にし、枠線・影・ホバーで浮く動きを削除（アイコンは濃い茶色）
- 「連続防衛」の札を「連続レイド」に変更
- 「連続レイド」「討伐ボス」の札の下に落ちる影を削除

## 2026-12-15 ホームのプレイヤー情報枠を明るい背景・影なしに（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- アイコン・ID・名前が入った枠の背景を濃い茶色 → `#F6E6CC` に変更
- 枠の下に落ちる影を消して、浮いて見えないようにした（金色の枠線はそのまま）
- 背景が明るくなったので、名前の文字を白 → 濃い茶色にし、文字の影を外した

## 2026-12-15 単位Ptボタンの背景色を元の金色グラデーションに戻す（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- 背景を元の `rpg-btn-gold` と同じ金色グラデーションに戻した（インラインstyleで指定）
- 影・ホバーで浮く動きは付けないまま。ホバー時は少し明るくするだけ

## 2026-12-15 交換所の見出しとPt表示を整理（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
- `src/components/OnlineShopSection.tsx`
### 変更内容
- 見出しを「単位Pt交換所」だけにした
- 見出しの下に「ソロ用Pt：○○Pt」、その下に注意書き（ソロ用のPt・道具はこのブラウザに保存されます。）を表示
- オンライン側の見出しを「オンラインPt交換所 · ○○Pt」→「オンライン用Pt：○○Pt」に変更

## 2026-12-15 ホームの単位Ptボタンを平らなボタンに変更（newbattle ブランチ）
### 変更したファイル
- `src/app/page.tsx`
### 変更内容
- 所持単位Ptボタン（交換所を開く）から `rpg-btn-gold` を外した
  - 下に落ちる影・ホバーで浮く動き・グラデーションをやめ、単色＋枠線の角丸ボタンにした
  - 他の場所の `rpg-btn-gold` はそのまま

## 2026-12-15 リザルト画面の左の3つのボックスの角を直角に（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：正答数・獲得Pt・牧場加入のボックスを `rounded-xl` → `rounded-none`（角90度）に

### 確認したこと
- `npm run build` 成功

## 2026-12-15 リザルト画面の弱点シートの見出しを変更し、トロフィーマークを削除（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：見出し「あなた専用の3行弱点チートシート（間違えた問題のみ抽出）」→「弱点克服シート（間違えた問題のみ抽出）」。見出し左のトロフィーアイコンを削除（全問正解時の見出しからも消える）。未使用になった `Trophy` の import も削除

### 確認したこと
- `npm run build` 成功

## 2026-12-15 HP回復の「+N」表示が味方HPバーに被る問題を修正（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：回復ポップアップの位置を `-top-3`（ゲージ上辺にまたがる）から `bottom-full mb-0.5`（ゲージの上、コンボ行の空きスペース）に変更

### 確認したこと
- `npm run build` 成功

## 2026-12-15 リザルト画面の下のボタンを平らな普通のボタンに変更（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：「同じレイドに再挑戦」「ホームに戻る」「ボス牧場へ行く」から立体の影・押し込み動作のクラス（`rpg-btn-gold` / `arcade-btn` / `rpg-btn-forest`）を外し、単色・角丸・影なしのボタンに（ホバーで少し色が変わるだけ）。共通クラスは他画面で使うため変更していない

### 確認したこと
- `npm run build` 成功

## 2026-12-15 リザルト画面の背景色・見出し・重要ポイント枠を変更（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：
  - リザルトパネルの背景（濃い茶 #362111 相当）を `#EEDAAE` に変更（共通クラス `rpg-wood-panel` は他画面でも使うため、この画面だけ上書き）
  - 勝利時の見出し「単位防衛成功！ボス浄化完了！」→「レイドクリア！」
  - 重要ポイント3選（弱点チートシート）を囲む羊皮紙の大枠を削除（中の各カードとボタンはそのまま）

### 確認したこと
- `npm run build` 成功

## 2026-12-15 敗北時に DEFEAT が崩れて消えるタイトル演出を追加（1人・オンライン共通、newbattle ブランチ）

### 変更したファイル
- `src/components/battle/VictoryTitleOverlay.tsx`：`variant`（`'victory' | 'defeat'`）を追加。defeat は「DEFEAT」が文字ごとに重さを失い、粒になって上へ消える（約2.25秒）。元デモの TRY AGAIN ボタンは入れず、文字を画面中央に配置。`DEFEAT_TITLE_SWITCH_MS`（1.15秒）でリザルトへ切り替え
- `src/app/room/[roomId]/page.tsx`：味方HPが0になり「次へ」で進むとき、敗北タイトルを全画面に重ね、1.15秒後にリザルトへ。演出の状態を `titleFx`（勝利／敗北共通）にまとめた
- `src/components/battle/OnlineBattleRoom.tsx`：「リザルトへ」で、勝利なら VICTORY、敗北なら DEFEAT を全画面に重ねてからリザルトへ

### 確認したこと
- `npm run build` 成功（型エラーなし）
- `npm test`：pass 129 / fail 0
- 描画関数を Playwright で 1280×720 に表示（t=0.5・1.3・1.8秒）。文字が中央に出て、左から順に崩れて粒になり消えることを確認

## 2026-12-15 ボス撃破時の LEVEL COMPLETE! の帯を削除し、オンラインにも勝利タイトル演出を追加（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：ボス撃破時に出していた「LEVEL COMPLETE!」のカットイン帯（`cutInText`）を表示ごと削除（他では未使用）
- `src/components/battle/OnlineBattleRoom.tsx`：勝利時に「リザルトへ」を押すと `VictoryTitleOverlay` を全画面に重ね、1.25秒後にリザルト画面へ切り替え。演出はリザルト画面の上でフェードアウト。敗北時はこれまでどおりすぐリザルト。演出中の二重押しは無視

### 確認したこと
- `npm run build` 成功（型エラーなし）
- `npm test`：pass 129 / fail 0

## 2026-12-15 オンライン対戦にもレイド開始演出を付け、演出を1.5秒にした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/RaidStartOverlay.tsx`：演出全体をメンバー数によらず1.5秒に固定（登場のずれ・バネ・READY・フェードを短縮）
- `src/components/battle/OnlineBattleRoom.tsx`：1問目の回答開始前に画面を開いたときだけ、同じ演出を画面中央に1回出す（途中参加・再読み込みでは出さない）
- `src/lib/roomContracts.ts`：`BATTLE_INTRO_MS`（1500ms）を追加
- `src/lib/server/turnService.ts`（担当外・了承済み）：バトル開始時の1問目だけ、回答開始（`startedAt`、回答時間の起点）と締切を `BATTLE_INTRO_MS` 遅らせる。2問目以降と旧ルールのルームは変更なし

### 確認したこと
- `npm run build` 成功、`npm test` 129件すべて成功
- `npm run test:rooms:emulator`：pass 64 / fail 1。失敗1件（新ルールは個人コンボと敵体力を同期し…：敵体力 2 !== 4）は変更前のコードでも同じく失敗
- オンライン画面での実際の見え方は未確認（2人以上の参加が必要）

## 2026-12-15 ボス出現の WARNING 演出を 3秒 → 2秒にした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/FloorTransitionOverlay.tsx`：`BOSS_WARNING_DURATION_MS` を 2000 にした（警報サイレンも2秒でフェードを始める）
- `src/app/globals.css`：`.boss-warn-*` の animation-duration を 2000ms にした

### 確認したこと
- `npm test`・`npm run build` 成功
- 実際の画面・音は未確認

## 2026-12-15 RAID START 演出を敵ステージとクイズ欄にまたがる画面中央に出すようにした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/RaidStartOverlay.tsx`：敵ステージの中ではなく、ナビバーの下のバトル画面全体に固定表示（`topPx` でナビバーの高さを受け取る）。カードが入ってくる距離を画面の高さの6割にした
- `src/app/room/[roomId]/page.tsx`：演出をステージの中からバトル画面の一番外側へ移し、ナビバーの高さを渡す

### 確認したこと
- `npm run build` 成功、`npm test` 129件すべて成功
- 一時ページ（左に敵ステージ・右にクイズ欄の見立て）で 1280×720・390×700 を撮影し、両方にまたがる画面中央に出ることを確認（一時ページは削除済み）

## 2026-12-15 レイド開始の帯をやめ、メンバー集合 → RAID START の演出にした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/RaidStartOverlay.tsx`（新規）：参加メンバーのカード（アバター・名前・色帯）が上下交互の方向からバネで集まり、READY が付いたあと、画面中央に「RAID START」と左右に伸びる線を出す。約2秒でフェードアウト。動きを減らす設定では静止画1枚
- `src/app/room/[roomId]/page.tsx`：開始時の黄色い帯「レイドバトル開始！」を廃止し、上の演出に置きかえ。演出中はタイマー・NPCの回答・自分の回答を止める（回答時間は演出後から計測）。再挑戦でも再生する

### 確認したこと
- `npm run build` 成功（型エラーなし）
- `npm test` 129件すべて成功
- 演出コンポーネント単体を一時ページに置き、Playwright で 1280×720・390×700 を撮影。上下から集合 → 中央に RAID START → 消える ことを確認（一時ページは削除済み）
- 実際のバトル画面の上での見え方は未確認（資料からのクイズ生成が必要なため）

## 2026-12-15 ボス撃破後の勝利タイトル演出を追加（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/VictoryTitleOverlay.tsx`（新規）：広い字間の「VICTORY」が中央へまとまり、下線・サブタイトル・光の粒が出る全画面キャンバス演出（約2.4秒）。`document.body` へポータルで出し、開始時刻を渡すので画面が切り替わっても途中から続けて再生される。動きを減らす設定では静止画1枚
- `src/app/room/[roomId]/page.tsx`：ボス撃破後の解説で「リザルトへ」を押すと勝利タイトルを全画面に重ね、1.25秒後（字がまとまったところ）にリザルト画面へ切り替え。演出はリザルト画面の上でフェードアウトする。演出中の二重入力は無視。再挑戦で状態をリセット

### 確認したこと
- `npm run build` 成功（型エラーなし）
- `npm test`：pass 115 / fail 2（失敗2件は変更前から同じ。audioSettings・extractMaterials）
- 描画関数だけを取り出して Playwright で 1280×720 に表示（t=0.3秒・1.3秒）。字間が広い状態 → 中央にまとまり下線・光の粒が出ることを確認

## 2026-12-15 階層移動を1秒にし、ボス前は扉をやめて NEXT FLOOR › BOSS → WARNING（3秒）＋警報サイレンにした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/FloorTransitionOverlay.tsx`：階層移動（NEXT FLOOR）の演出を 0.62秒 → 1秒にした。ボス扉の演出を消し、次がボスのときも同じスライドで「NEXT FLOOR › BOSS」と出す。`BOSS_WARNING_DELAY_MS`（0.5秒）・`BOSS_WARNING_DURATION_MS`（3秒）を定数にした
- `src/app/room/[roomId]/page.tsx`・`src/components/battle/OnlineBattleRoom.tsx`：次がボスのとき、NEXT FLOOR を出してから 0.5秒後に WARNING 演出を出す。WARNING は 2.8秒 → 3秒。画面を離れる・やり直すときはサイレンを止める
- `src/app/globals.css`：WARNING の animation-duration を 3000ms にした。使わなくなったボス扉の CSS を消した
- `src/lib/sound.ts`：警報音を音声ファイル（`public/audio/sfx-boss-warning.mp3`、2.04秒）に変えた。`playBossWarningSiren()` で WARNING の間ループし、終わったらすぐ 0.35秒でフェードして消す。読み込めないときは今までの合成サイレン。ボス扉の効果音を消した
- `public/audio/sfx-boss-warning.mp3`：追加（受け取った Warning-Siren01-4L.mp3）

### 確認したこと
- `npm test` 129件すべて成功
- `npm run build` 成功（型エラーなし）
- 実際の画面・音は未確認

## 2026-12-15 ボス出現の WARNING の帯を文字に近づけた（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：上下の帯の位置を、画面の上下からの割合（13%／12%）ではなく画面の中心からの距離で決めるようにした。中央の文字との間は、帯の細い線から 16px（幅1024px未満の画面）／20px（それ以上の画面）。画面の高さが変わっても間は同じ

### 確認したこと
- `tsc --noEmit` でエラーなし
- 演出部分だけを取り出したページを Playwright で表示（375×667・700×500・1366×768・1920×1080）。文字と帯の間が上下とも 16／16／20／20px で、重ならないことを確認。コンソールエラー0

## 2026-12-15 ボス出現の WARNING の帯を太くした（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：上下のしま模様の帯の高さを 20／28px → 32／40px（幅640px未満の画面／それ以上の画面）にした

### 確認したこと
- `tsc --noEmit` でエラーなし
- 演出部分だけを取り出したページを Playwright で表示（1366×768・375×667）。帯が太くなり、文字とは重ならないことを確認。コンソールエラー0

## 2026-12-15 ボス出現の WARNING 演出を珊瑚色の赤・紺のしまにし、画面全体に出すようにした（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：WARNING 演出をバトル枠の中ではなく画面全体（`fixed inset-0`）に出す。バトル枠の外まで出すため `createPortal` で body 直下に描く。重なり順は z-50（端末を縦にしたときの案内 z-[60] よりは下）。帯の線・「WARNING」の文字・画面の赤みを珊瑚色の赤 `#ff725e`、文字のふちを紺 `#0d1320` にした。帯の黒い上下の枠はなくした
- `src/app/globals.css`：`.boss-warn-stripes` を珊瑚色の赤 `#ff725e` と紺 `#0d1320` のしま模様にした

### 確認したこと
- `tsc --noEmit` でエラーなし
- 演出部分だけを取り出したページを Playwright で表示（1366×768・375×667）。画面より小さいバトル枠を置いても、帯・赤み・文字が画面全体に出ることを確認。コンソールエラー0
- 実際のルームでボスまで進めての確認はしていない

## 2026-12-15 ボス出現の WARNING 演出を「上下の帯で囲む」動きに変更（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：流れる「！WARNING！」の帯をやめ、次の演出（全体 2.8秒）にした
  - 0.3〜0.7秒：上のしま模様の帯は左から、下の帯は右から入って画面を上下から囲む。画面もうすく赤くなる
  - 0.75〜1.05秒：中央の「WARNING」（赤・太字）と「BOSS APPROACHING」（白・小さめ）が中心から左右へ開く
  - 2.25〜2.4秒：文字が中心へ閉じる／2.3〜2.55秒：上の帯は右へ、下の帯は左へ抜ける
  - 帯のしま模様は表示中ずっと流れる（上は右へ、下は左へ）。色はいままでの赤（red-600）と黒
  - 定数を `WARNING_TOTAL_MS`（2800）の1つにまとめ、フェード用の state をなくした
- `src/app/globals.css`：`warningMarquee` を削除し、`.boss-warn-*`（帯・赤み・文字・しま模様）のキーフレームを追加。動きを減らす設定では、帯と文字が出そろった状態を止めたまま見せる

### 確認したこと
- `tsc --noEmit` でエラーなし
- 演出部分だけを取り出したページを Playwright で表示（1366×768・375×667）。0.5／0.9／1.6／2.45秒の時点で、帯が反対方向から入る・文字が中央に出る・帯が抜けることを確認。コンソールエラー0
- 実際のルームでボスまで進めての確認はしていない

## 2026-12-15 クイズ生成中は資料の添付欄と詳細設定を触れないようにした（newbattle ブランチ）

### 変更したファイル
- `src/app/raid/page.tsx`：「グループを作成して出撃」「1人で出撃」を押したあと（生成中・作成後）は、次を押せないようにして薄く表示する
  - 資料の添付欄（クリック・ドラッグ＆ドロップでの追加、「すべてクリア」、「読み込み済み資料」の確認・削除）
  - 「3. 詳細設定」の開閉と回答形式（4択／〇×）。制限時間は前から押せない

## 2026-12-15 漢字だけが無意味に並ぶPDFの文字化けを検知し、視覚解析で読み直すようにした（newbattle ブランチ）

### 変更したファイル
- `src/lib/extractMaterials.ts`：文字化け判定に「日本語の文字が50字以上あるのに、かな（ひらがな・カタカナ）が5%未満」の条件を追加。フォントの文字対応が壊れたPDFは、実在する漢字が意味なく並ぶだけなので、これまでの判定（置換文字・私用領域・記号の多さ）では正常な文章と見なされ、化けた文字のままクイズが作られて資料と関係のない問題になっていた。検知したPDFは文字の抽出をやめ、PDFそのものをAIに見せる視覚解析で出題する
- `src/lib/extractMaterials.test.ts`：実際に化けたテキストを文字化けと判定するテストと、漢字の多い見出し中心のスライドを文字化けと判定しないテストを追加

## 2026-12-15 quiz-battle-rules.md に2D表示の敵の大きさを追記（newbattle ブランチ）

### 変更したファイル
- `docs/quiz-battle-rules.md`：2D表示の雑魚・ボス・ゆるキャラの最大の高さ、ゆるキャラの拡大率、実際の大きさの決め方を追記

## 2026-12-15 2D表示のボスとゆるキャラを大きくした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/enemyStageLayout.ts`：2Dのボス・ゆるキャラの最大の高さを 176／208px → 224／256px（幅640px未満の画面／それ以上の画面）にした。絵の余白（`IMAGE_PADDING`）を、いま使っている `public/sprites/` のボス・ゆるキャラ画像を測った値に更新した
- `src/components/battle/enemyStageLayout.test.ts`：絵の横幅の値を上に合わせた

## 2026-12-15 2D表示の雑魚を大きくした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/enemyStageLayout.ts`：2Dの雑魚の最大の高さを 128／144px → 176／200px（幅640px未満の画面／それ以上の画面）にした。雑魚の画像（`public/sprites/mob_*.png`）の余白を測った値（`MOB_IMAGE_PADDING`）で位置と大きさを決めるようにした（これまではボスの絵の余白を使っていた）
- `src/components/battle/enemyStageLayout.test.ts`：「2Dの絵が左右のカードの間に収まる」テストで、雑魚は雑魚の画像の横幅を使うようにした

## 2026-12-15 2D表示を床と壁だけの背景にし、3D表示と同じ敵を出すようにした（newbattle ブランチ）

### 変更したファイル
- `public/bosses/{dragon,golem,ghost,slime}/bg-2d-mob.jpg`・`bg-2d-boss.jpg`（新規）：3D表示の床と壁だけ（柱・小物・奥の飾り・舞う光の粒なし）を雑魚戦／ボス戦のカメラで描画した静止画
- `src/lib/bossAssets.ts`：上の背景画像のURL（`bg2dMob`・`bg2dBoss`）と、2D用のボス・ゆるキャラ画像のURL（`sprite2dBoss`・`sprite2dChibi`、`public/sprites/`）を追加
- `src/components/three/bossModels.ts`：雑魚6体に2D画像のパス（`image2d`、`public/sprites/mob_*.png`）を追加
- `src/components/battle/Mob2DImage.tsx`（新規）：雑魚の2D画像。読み込めないときは「？」のシルエット
- `src/app/room/[roomId]/page.tsx`（ソロ）：2D表示の背景を新しい画像にし、雑魚・ボス・ゆるキャラは `public/sprites/` の3Dモデルと同じ見た目の画像を出すようにした。雑魚の名前も3Dと同じモデル名を出す（これまでは雑魚もボスの絵で名前なし）
- `src/components/battle/OnlineBattleRoom.tsx`：同上。ボス撃破後は2Dでもゆるキャラの絵を出し、名前と体力バーを消すようにした
- `docs/quiz-battle-rules.md`：2D表示の説明を更新

## 2026-12-15 2Dモード用のキャラ画像（透過PNG）を追加（newbattle ブランチ）

### 変更したファイル
- `public/sprites/`（新規フォルダ）：雑魚6体・ボス4体・ゆるキャラ4体の透過PNG（1024×1024）を追加。ファイル名は `public/models/` の .glb と同じ名前にそろえた
  - ボス：`boss_slime.png` / `boss_golem.png` / `boss_ghost.png` / `boss_dragon.png`
  - ゆるキャラ：`chibi_slime.png` / `chibi_golem.png` / `chibi_ghost.png` / `chibi_dragon.png`
  - 雑魚：`mob_goblin.png` / `mob_skeleton.png` / `mob_mushroom.png` / `mob_slime_green.png` / `mob_slime_purple.png` / `mob_slime_red.png`
- 2D表示（ソロ・オンライン）から参照している（上の「2D表示を床と壁だけの背景にし…」の項目）

## 2026-12-15 quiz-battle-rules.md に雑魚の3Dモデルの説明を追記（newbattle ブランチ）

### 変更したファイル
- `docs/quiz-battle-rules.md`：雑魚の3Dモデル6体と、階ごとの出し方（`pickMobModel`）、3D／2Dでの表示の違いを追記

## 2026-12-15 オンライン戦でも雑魚に6体の3Dモデルを出すようにした（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/OnlineBattleRoom.tsx`：3D表示で `pickMobModel(roomId, 階)` を `BattleDungeonScene` に渡し、ソロと同じくゴブリン・スケルトン・マッシュルーム・スライム（緑／紫／赤）を階ごとに出すようにした（これまでは色だけ変えた簡易モデル）。3D表示の雑魚の名前もモデル名にした（2D表示は従来どおり）

## 2026-12-15 雑魚の数を元の仕様（2体／3体／4体）に戻した（newbattle ブランチ）

### 変更したファイル
- `src/lib/battle/progress.ts`：雑魚の体力を ふつう 3→2、鬼 5→3 にした。これで雑魚の数は やさしい2体（体力1）／ふつう3体（体力2）／鬼4体（体力3、最後の1体は1）になる。問題数（5／10／15問）とボスの体力は変更なし
- `src/lib/battle/progress.test.ts`：上に合わせて期待値を更新
- `遊び方.md`・`docs/superpowers/specs/2026-12-11-battle-rules-v2.md`：前回コードに合わせて書き換えた雑魚の表を元に戻した
- `docs/quiz-battle-rules.md`：雑魚の表を新しい値に更新

### 補足
- 雑魚の3Dモデルは6種類（ゴブリン・スケルトン・マッシュルーム・スライム緑／紫／赤）。ソロでは `pickMobModel` で階ごとに順番に出すので、最大4体でも同じ見た目は続かない

## 2026-12-15 mdファイルのバトルルール・文字化け対策の記載をコードに合わせた（newbattle ブランチ）

### 変更したファイル
- `遊び方.md`：難易度表の雑魚の数・体力をコードに合わせた（どの難易度も雑魚2体。体力はやさしい1／ふつう3／鬼5）。ボス撃破と味方HP0が重なったら勝利、を追記
- `docs/superpowers/specs/2026-12-11-battle-rules-v2.md`：敵と階層の表を同様に修正し、雑魚の数の自動計算と同時発生時の勝利優先を追記
- `README.draft.md`：文字化け対策の説明を修正（PDFは画像として読ませる、PPTXは書き出しを案内）
- `AGENTS.md`：攻撃の必要人数に「1人プレイ時は1人」、勝敗に「同時なら勝利優先」を追記
- `docs/online-battle.md`：勝敗に同時発生時の勝利優先を追記
- `docs/room-turns.md`：「結果3秒で次へ」はバトル形式以外の動作であることを注記

## 2026-12-15 ボス撃破と味方HP0が重なったときの勝敗をソロに合わせ、ルールまとめを追加（newbattle ブランチ）

### 変更したファイル
- `src/lib/server/onlineBattle.ts`：オンラインで同じターンにボス撃破と味方HP0が重なったとき、敗北ではなく勝利を優先するようにした（ソロと同じ）
- `tests/online-battle-outcome.test.ts`（新規）：勝利・敗北・同時発生時の勝敗の単体テスト
- `package.json`：`test:rooms` に上記テストを追加
- `docs/quiz-battle-rules.md`（新規）：攻撃・回復・勝敗・次の問題へ進む条件・文字化け対策をコードから読み取ってまとめた

## 2026-12-15 README.draft.md の目次・記載漏れ・日本語表現を修正（newbattle ブランチ）

### 変更したファイル
- `README.draft.md`：
  - 目次から存在しないセクション（「期間中に作ったもの・事前準備」「開発のルール」）を削除し、「チーム」を追加。チーム見出し直下の表の前に空行を追加
  - ログイン表記を「メール・Google・ゲスト(匿名ログイン)」に統一
  - 環境変数表に `NEXT_PUBLIC_FIREBASE_USE_EMULATORS` を含む `.env.local.example` の全キーを明記
  - 解説後の進行条件（「1人以上が押してから10秒経過」を含む3条件）と、攻撃に必要な正解人数（参加人数の半分切り上げ・最低2人、1人プレイ時は1人）を仕様に合わせて修正
  - コマンド一覧に `npm run lint` と `npm run dev:rooms:gemini` を追加
  - 誤字（「勉強習慣が尽きずらい」など）、不自然な表現、表記ゆれ（「友人／友だち」「ポイント(Pt)／得点」）、表内の文末・句点を統一

## 2026-12-15 READMEの製品説明を短くした（newbattle ブランチ）

### 変更したファイル
- `README.draft.md`：製品説明の6項目の番号付きリストを、短い文章に書き換えた。細かいルール（難易度・ダメージ・Pt計算など）は `遊び方.md` へのリンクにした

## 2026-12-15 READMEにVercelを追記し、推奨環境・ログインを移動（newbattle ブランチ）

### 変更したファイル
- `README.draft.md`：
  - 活用した技術の表に「インフラ｜Vercel」を追加し、構成図のAPIにも(Vercel)と記載
  - 基本情報の表から「推奨環境」「ログイン」を外し、「動かし方」の章の冒頭へ移動
  - デプロイ先のTODOを削除

## 2026-12-15 審査員向けREADMEの下書きを追加（newbattle ブランチ）

### 変更したファイル
- `README.draft.md`（新規）：製品概要・特長・開発技術・システム構成・動かし方・資料一覧をまとめた下書き。冒頭はアプリアイコン・タイトル・キャッチコピーを中央寄せにした
- `docs/images/app-icon.png`（新規）：アプリアイコン（白い余白を透明にして512px以内に縮小）

### 確認したこと
- README内のファイルへのリンクがすべて実在する
- 記載した技術のバージョンは `package-lock.json` と照合

### 次にやること
- 公開URL・デモ動画・スクリーンショット・原体験などのTODOを埋める
- 内容が固まったら `README.md` と差し替えるか相談

## 2026-12-15 ゲームの遊び方説明を追加（newbattle ブランチ）

### 変更したファイル
- `遊び方.md`（新規）：レイドの準備、バトルのルール（攻撃に必要な正解者数・被ダメージ・回復・進行条件・コンボ）、お助けアイテム、リザルト（ランク・獲得Pt）、ボス牧場、ホーム機能をまとめた

### 確認したこと
- 記載した数値は `src/lib/battle/rules.ts`・`src/lib/battle/result.ts`・`src/lib/onlineItems.ts`・レイド準備画面・牧場画面・バトルルール v2 仕様書と照合

## 2026-12-14 レイド準備画面：グループ作成後の集合ロビーUIを統合枠＋下部操作バーに変更（newbattle ブランチ）

### 変更したファイル
- `src/app/raid/page.tsx`：
  - グループ作成後（`activeRoom` 表示時）は、左側のタブ・ファイルドロップゾーン・設定・出撃ボタン等を非表示にし、ボード全体で `OnlineRoomPanel` をスクロール無しで表示するように変更（フォールバック用に難易度・形式・制限時間も渡す）
  - 作成した募集ルーム（`roomId`・`inviteToken`）と作成時の資料・設定フィンガープリントを保持し、「募集をやめる」後に同じ資料・同じ設定で再度ボタンを押したときは問題再生成をスキップして即座に募集を再開できるよう対応（ボタン表示も「同じ募集をすぐ再開する」に切替）
- `src/components/OnlineRoomPanel.tsx`：
  - 茶色背景（`bg-[#2c1a0d]`）を廃止し、「仲間を招待」と同じ明るい枠（`bg-[#fffaf0]/95`・角丸なし）を1つに大きく統合
  - 統合枠の左側にファイル名・設定サマリー（例：`やさしい / 4択 / 15秒`）・集合人数（枠・罫線なし）・有効期限・出撃パーティ（余白を埋める均等高さ＋名前の左横にプレイヤーアイコン表示）を配置し、右側に「仲間を招待」・参加コード・QRコード（140px）・「リンクをコピー」ボタンを配置
  - 接続中・エラー時も統合枠と同じ最小高さ（`min-h-[348px]`）を維持し、背景ボードのサイズが変わらないよう調整
  - 下部操作バーも茶色背景無しに変更し、左に「募集をやめる」（枠・背景なしのテキストボタン）、右に「全員で開始」ボタンを配置
- `src/lib/roomContracts.ts`・`src/lib/server/preparedQuiz.ts`・`src/lib/server/materialRoom.ts`・`src/lib/server/roomService.ts`・`src/lib/firebase/rooms.ts`：
  - ルーム公開情報（`LobbyRoom`）に `difficulty`・`format`・`timeLimitSec` を保存・購読できるようにし、ゲスト画面でも設定サマリーを表示可能に対応

### 確認したこと
- `npx tsc --noEmit`（型エラーなし）
- `npm test`（全件成功）

## 2026-12-14 クイズ生成：1人用・グループ用の検証ロジック・重複判定・設定定数を共通化（newbattle ブランチ）

### 変更したファイル
- `src/lib/quizValidation.ts`（新規）・`src/lib/quizValidation.test.ts`（新規）：
  - 難易度・回答形式・制限時間・リトライ設定の共通定数および型ガード（`isValidDifficulty` / `isValidAnswerFormat` / `isValidTimeLimitSec` / `expectedChoiceCount`）を集約
  - 問題文の重複判定を正規化する `normalizeQuizPrompt`、単一問題検証 `isValidQuizQuestionShape`、重複除去 `dedupeQuizQuestions`、バッチ一括検証 `validateQuizBatch` を共通化（ユニットテスト5件を追加）
- `src/lib/quizBatchGeneration.ts`・`src/lib/quizBatchGeneration.test.ts`：
  - 1人用バッチ生成でも `validateQuizBatch` による形式・段階・選択肢数・件数の検証を行い、不備時はリトライ対象にするように強化
  - 1バッチ目のみ `includeExtras: true`、2バッチ目以降は `false` を渡すように変更し、関連テストを追加・更新
- `src/lib/server/preparedQuiz.ts`・`src/lib/server/materialRoom.ts`・`src/lib/server/roomGeneration.ts`：
  - 共通の型ガード・`validateQuizBatch` を使うように統一し、グループ側の重複判定も `normalizeQuizPrompt` 基準に揃えた
  - グループ生成リクエストに `includeExtras: 'false'` を付与し、未使用の `keyPoints` / `ranchWords` の生成を省略
- `src/lib/server/materialQuiz.ts`・`src/lib/geminiQuiz.ts`：
  - `includeExtras` オプションを追加し、`false` のときはプロンプトと JSON スキーマから `keyPoints` / `ranchWords` を省くように対応
  - `generateQuizFromMaterials` の結合時重複除去も `normalizeQuizPrompt` に統一
- `src/app/raid/page.tsx`：
  - オンライン追加生成のリトライ定数を `quizValidation.ts` から参照
  - 1人用出撃で `format` と `includeExtras` をバッチ生成へ渡すように更新

### 確認したこと
- `npm test`（117件すべて成功）
- `npm run typecheck`（型エラーなし）
- `npm run build`（Lint・型チェック・本番ビルド成功）

## 2026-12-14 バトル画面：ボス撃破時に味方UIを消さないよう変更・雑魚撃破時の空HPバーを消去（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：
  - ボス撃破演出中にチームメンバー表示・コンボ表示・味方チームHPゲージを非表示にしていた処理を廃止し、常時表示のままに変更
  - 道中の雑魚敵を倒したとき（`mobFading`）に敵の名前と空のHPバーがフェードアウトして消えるように修正
- `src/components/battle/OnlineBattleRoom.tsx`：
  - オンラインバトルでも雑魚敵撃破時に敵の名前と空のHPバーが残らないようフェードアウト消去を追加

### 確認したこと
- `npx tsc --noEmit`（型エラーなし）

## 2026-12-14 バトル画面：敵が暗く見えないよう正面・補助ライトを追加（newbattle ブランチ）

### 変更したファイル
- `src/components/three/BattleDungeonScene.tsx`：
  - ライティング定数（`AMBIENT_LIGHT_INTENSITY` / `HEMI_LIGHT_INTENSITY` / `MAIN_DIR_LIGHT_INTENSITY` / `ENEMY_FILL_LIGHT_INTENSITY` / `ENEMY_FRONT_LIGHT_*`）をファイル先頭に整理
  - 敵の正面を照らす暖白色の `pointLight`（`position={[0, 2.8, 3.2]}`・`distance={7.5}`）と、左側面を補う `directionalLight`・`hemisphereLight` を追加し、環境光・メイン光も微調整

### 確認したこと
- `npx tsc --noEmit`（型エラーなし）

## 2026-12-14 リザルト画面：牧場加入カードの文字とキャラ画像を拡大（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：
  - 「牧場加入」カードのキャラクター画像を `48px`（`h-12 w-12`）→ `68px`（`h-[68px] w-[68px]`）に拡大
  - 「牧場加入」ラベルを `text-xs` → `text-sm`、「仲間としてお迎え！／リベンジで仲間入り」を `text-sm` → `text-[17px]` に拡大

### 確認したこと
- `npx tsc --noEmit`（型エラーなし）

## 2026-12-14 リザルト画面：獲得単位Ptアニメーションの間を0.8秒ずつに調整（newbattle ブランチ）

### 変更したファイル
- `src/components/battle/resultPointsAnimation.ts`：
  - `BONUS_SHOW_DELAY_MS`（基本ポイント到達後→追加ボーナス表示の間）を `200` → `800` ms（0.8秒）に変更
  - `BONUS_ADD_DELAY_MS`（追加ボーナス表示→コンボボーナス加算開始の間）を `250` → `800` ms（0.8秒）に変更

### 確認したこと
- `npm test`（111件すべて成功）
- `npx tsc --noEmit`（型エラーなし）

## 2026-12-14 リザルト画面：下部3ボタンの配置・幅・文言を変更（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：
  - リザルト画面下部ボタンの並びを「同じレイドに再挑戦」「ホームに戻る」「ボス牧場へ行く」の順に変更
  - `sm:grid-cols-[1fr_1.5fr_1fr]` を適用し、中央の「ホームに戻る」ボタンを他の2つより幅広に調整
  - 「< ホーム」の文言と左矢印アイコンを削除し「ホームに戻る」に変更（未使用となった `ChevronLeft` import を削除）

### 確認したこと
- `npx tsc --noEmit`（型エラーなし）

## 2026-12-14 リザルト画面：結果発表BGMの追加と獲得単位Ptの2段階カウントアップ演出（newbattle ブランチ）

### 変更したファイル
- `public/audio/bgm-result.mp3`（新規）：
  - 結果発表（リザルト）画面用の BGM ファイルを追加
- `src/components/HomeBgm.tsx`：
  - `RESULT_TRACK`（`/audio/bgm-result.mp3`）と `ResultBgm` コンポーネントを追加
- `src/components/battle/resultPointsAnimation.ts`（新規）・`src/components/battle/resultPointsAnimation.test.ts`（新規）：
  - 獲得ポイントの2段階カウントアップ演出（0 → 基本ポイント → 追加ボーナス行の表示 → 上の数字へ加算）を計算する純粋関数 `samplePointsAnimation` とユニットテスト5件を追加
- `src/components/battle/AnimatedEarnedPoints.tsx`（新規）：
  - 獲得単位ポイントのカウントアップと追加ボーナス加算を表示するUIコンポーネントを追加（`prefers-reduced-motion` 対応）
- `src/app/room/[roomId]/page.tsx`・`src/components/battle/OnlineBattleRoom.tsx`：
  - リザルト画面に `<ResultBgm enabled={soundEnabled} />` を配置
  - 獲得単位Ptの表示を `<AnimatedEarnedPoints>` に差し替え、基本ポイント → 最大コンボ追加ボーナスの順でアニメーション加算するように変更

### 確認したこと
- `npm test`（111件すべて成功）
- `npx tsc --noEmit`（型エラーなし）

## 2026-12-14 バトル：ボス撃破の発光時にBGMを停止・崩壊時に効果音を再生（newbattle ブランチ）

### 変更したファイル
- `public/audio/sfx-boss-crumble.mp3`（新規）：
  - ボス崩壊時の効果音ファイルを追加
- `src/lib/sound.ts`：
  - `SAMPLES` に `bossCrumble`（`/audio/sfx-boss-crumble.mp3`）を追加し、`preloadBattleSfx()` で先読み・`playSfx('bossCrumble', enabled)` で再生できるように対応
- `src/app/room/[roomId]/page.tsx`：
  - ボス撃破で発光が始まった時点（`enemy.kind === 'boss' && (motion === 'defeat' || enemy.hp <= 0)`）で `<BattleBgm>` を停止するように変更
  - ボス撃破後、崩壊開始タイミング（3D: `DEFEAT_CRUMBLE_AT_MS` / 2D: `DEFEAT_CHIBI_2D_AT_MS`）で `playSfx('bossCrumble', soundEnabled)` を再生するように追加
- `src/components/battle/OnlineBattleRoom.tsx`：
  - オンラインバトルでも同様に、ボス撃破の発光開始で `<BattleBgm>` を停止し、崩壊タイミングで `playSfx('bossCrumble', soundEnabled)` を1回だけ再生するように対応

### 確認したこと
- `npm test`（106件すべて成功）
- `npx tsc --noEmit`（型エラーなし）

## 2026-12-14 ボス牧場：ゆるキャラの表示サイズを少し縮小（newbattle ブランチ）

### 変更したファイル
- `src/components/three/RanchDioramaScene.tsx`：
  - 牧場専用の表示倍率定数 `RANCH_CHIBI_SCALE = 0.8`、頭上木札高さ `NAMEPLATE_Y = 1.6`、吹き出し高さ `SPEECH_BUBBLE_Y = 2.42` を追加（バトル・図鑑の `CHIBI_MODELS` には影響させない）
  - ゆるキャラ本体（3Dモデル・2Dフォールバック）および喜び星・暴走炎パーティクルを `scale={RANCH_CHIBI_SCALE}` で縮小
  - 足元の影・状態／選択リングの半径も `RANCH_CHIBI_SCALE` 倍に調整
  - 頭上の名前木札（`1.92` → `1.6`）と重要ワード吹き出し（`2.74` → `2.42`）の高さを縮小後のキャラに合わせて調整

### 確認したこと
- `node --test src/components/three/ranchPreload.test.ts src/components/three/bossModels.test.ts`（6件すべて成功）
- `git diff` で差分・JSX構文を確認（この環境は `node_modules` 未インストールのため `tsc` / `next build` 未実行）

## 2026-12-14 レイド出撃準備：詳細設定の枠を戻し「変更する」ボタンの枠を削除（newbattle ブランチ）

### 変更したファイル
- `src/app/raid/page.tsx`：
  - 「3. 詳細設定」自体の外枠・背景（`rounded-xl border-2 border-[#8f6a3b]/70 bg-[#fffaf0]/85 px-3 py-2`）および展開時の区切り線を復元
  - 「変更する／閉じる」ラベルの周りの枠線・白背景（`rounded-md border border-[#8f6a3b]/50 bg-white px-2 py-0.5`）を削除

### 確認したこと
- `git diff` で差分・JSX構文を確認（この環境は `node_modules` 未インストールのため `tsc` 未実行）

## 2026-12-14 ボス牧場：UI・機能を変えずに表示・起動速度を高速化（newbattle ブランチ）

### 変更したファイル
- `src/components/three/ranchPreload.ts`（新規）・`src/components/three/ranchPreload.test.ts`（新規）：
  - `three` を直接 import しない軽量先読みヘルパー `preloadRanchSceneModule` / `preloadRanchAssets` / `getUniqueRanchModelUrls` を追加（`prop_floating_island_web.glb` などの重複 URL を除外）
  - `<link rel="preload" as="fetch">` と `RanchDioramaScene` チャンク動的読み込みを並行実行し、ウォーターフォールを解消
- `src/app/page.tsx`：
  - ホーム画面描画後のアイドル時間に `RanchDioramaScene` の JS チャンクを先読み
  - 「ボス牧場」看板・緊急クエストバナー・科目別記憶定着度リストの各 `/ranch` リンクへホバー／フォーカス／タッチした時点で `.glb` モデル群も先読み開始
- `src/app/ranch/page.tsx`：
  - `/ranch` マウント直後に `preloadRanchAssets()` を開始（オンライン牧場の Firestore 応答待ち中も並行読み込み）
  - `RanchDioramaScene` に渡す `handleSelectMonster` / `handleNextSpeech` を `useCallback` で安定化し、UI 状態更新時の不要な 3D シーン再描画を防止
- `src/components/three/GlbModel.tsx`：
  - `gltf.scene` ごとの `Box3().setFromObject()` 結果を `WeakMap` でキャッシュ（木 6 本・浮島 4 個などの重複頂点走査を削減）
  - 静的モデル向けに `cloneMaterials?: boolean`（既定 `true`）を追加し、色・透明度を変えない置物でマテリアル複製とシェーダー再コンパイルを省略
- `src/components/three/RanchDioramaScene.tsx`・`src/components/three/RanchPondWaterfall.tsx`：
  - `preloadRanchGlbs()` を export し、`useGLTF.preload` で重複なく先読み
  - 通常は使われないフォールバック用岩盤ジオメトリ `buildRockGeometry()` の生成を `FallbackIslandRock` に分離して遅延化
  - 地面・芝の縁・草むら・滝のコード生成ジオメトリをモジュールレベルでキャッシュし、再訪問・タブ切替時の再計算を 0ms 化
  - `groundColor` / `GrassTufts` / `ChibiModel3D` のループ・毎フレーム内での不要なオブジェクト生成と全ノード走査を削減
  - 静的3Dコンポーネント（`DriftingClouds`・`FloatingSkyParticles`・`FloatingIslandEnvironment`・`PondAndWaterfall`）を `React.memo` 化し、静的置物に `cloneMaterials={false}` を適用
- `next.config.ts`：
  - `/models/:path*` と `/audio/:path*` に `Cache-Control: public, max-age=86400, stale-while-revalidate=604800` を追加し、2回目以降の読み込みをブラウザキャッシュから即時化

### 確認したこと
- `node --test src/components/three/ranchPreload.test.ts src/components/three/bossModels.test.ts src/components/three/stageModels.test.ts`（9件すべて成功）
- `git diff` で差分・構文・未使用 import がないこと、UI・機能に変更がないことを確認（この環境は `node_modules` 未インストールのため `tsc` / `next build` 未実行）

## 2026-12-14 PDF・PPTXの文字化け対策（検知・視覚解析フォールバック・案内表示）（newbattle ブランチ）

### 変更したファイル
- `src/lib/extractMaterials.ts`：
  - 抽出したテキストの文字化け（置換文字 ``・私用領域・制御文字・`(cid:123)`・異常な文字種比率・ASCII記号過多）を判定する `isLikelyGarbledText` を追加
  - `extractMaterialFromBuffer` で文字化けを検知したとき、PDF はテキスト抽出結果を破棄して視覚解析（`needsVision: true`）へ自動フォールバックし、PPTX は `garbledDetected: true`（`needsVision: false`）を返すように変更
  - PPTX 文字化け時の案内定数 `PPTX_GARBLED_ERROR_MESSAGE` と `PPTX_MIME_TYPE` を追加
- `src/app/api/extract-materials/route.ts`・`src/app/api/summarize-materials/route.ts`・`src/lib/server/materialQuiz.ts`：
  - 文字化けを検知した PPTX に対して、PDF または PNG 画像への書き出しを案内する 400 エラーを返すように追加
- `src/lib/geminiQuiz.ts`：
  - PDF 視覚解析時の `resolution` を `'low'` → `'medium'` に引き上げ
  - 要約・クイズ生成プロンプトに「文字化けや意味不明な記号列をそのまま出力しない」指示を追加
- `src/lib/extractMaterials.test.ts`：
  - `isLikelyGarbledText` の正常系（日本語・英語・コード・数式）・異常系（置換文字・PUA・CID・Latin-1文字化け・記号過多）および文字化け PPTX 検知のユニットテストを追加

### 確認したこと
- `git diff` で差分・型整合性・構文を確認（この環境は `node_modules` 未インストールのため `npm test` / `npm run build` の実行可否も確認）

## 2026-12-14 リザルト画面：スクロール不要化・左3枠の高さを統一・ボタン文言とアイコン整理（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`：
  - リザルト画面に `data-hide-navbar="true"` を付け、左上の固定「< ホーム」ボタンを非表示に
  - 上部余白・ヘッダー・カード内余白を詰め、スクロールせずに全情報を1画面で収まるように調整
  - 左列（正答数・獲得単位Pt・牧場加入）を `grid-rows-3` にし、3枠の高さを統一して下の余白を解消
  - 「ボス牧場で様子を見る →」を「ボス牧場へ行く」に変更し、アイコンを削除
  - 「同じレイドに再挑戦」のアイコンを削除
  - 「← ホームへ」を「< ホーム」（`ChevronLeft`）に変更
- `src/components/Navbar.tsx`・`src/app/globals.css`：
  - `data-hide-navbar="true"` がある画面では固定の「< ホーム」ボタンを非表示にする CSS ルールを追加

### 確認したこと
- `git diff` で差分・JSX構文・未使用importがないことを確認（この環境は `node_modules` 未インストールのため `tsc` 未実行）

## 2026-12-14 レイド出撃準備：詳細設定の囲みを削除・折りたたみ化・ボタン文言変更（newbattle ブランチ）

### 変更したファイル
- `src/app/raid/page.tsx`：
  - 詳細設定（回答形式・制限時間）を初期状態で折りたたみ、「変更する」を押したときにボタンが表示されるように変更
  - 「3. 詳細設定」・変更するボタンの外側の囲み（枠線・背景）を削除
  - 「グループを作成して召喚！」を「グループを作成して出撃」に変更

### 確認したこと
- `git diff` で差分・JSX構文を確認（この環境では `node_modules` 未インストールのため `tsc` 未実行）

## 2026-12-14 バトルの背景（柱・背景物の奥）に壁や光を追加

### 変更したファイル
- `src/components/three/BattleDungeonScene.tsx`：`StageBackdrop` を追加
  - 背景物の奥に石レンガの壁（テクスチャはコードで生成）
  - 壁の左右に光のもれるアーチ窓（4つ・ゆらめく）
  - 背景物の後ろにぼんやり光る後光
  - 空中をゆっくり昇る光の粒（火の粉・魔力のちり）
  - 床を横 12 → 30 に広げ、横長の画面でも床の端が見えないように
- `src/components/three/stageModels.ts`：`StageTheme` に壁の色 `wallColors`（目地・レンガ）を追加。色はボスごと

### 確認したこと
- 4ボス（ドラゴン・ゴースト・ゴーレム・スライム）×雑魚／ボスのカメラで表示を撮影して確認
- `tsc --noEmit` が通る、`stageModels.test.ts` などが通る

## 2026-12-13 レイド出撃準備のボードをホームの「ギルド学習作戦ボード」と同じ見た目に（newbattle ブランチ）

### 変更したファイル
- `src/app/raid/page.tsx`：メインのボードを濃茶の木枠から、ホームのボードと同じ飾り木枠（`guild-board-frame`）＋羊皮紙（`rpg-parchment`）に。左の作成／参加パネルはボードの羊皮紙をそのまま背景にした。右のグループ集合パネル（濃い茶色）と上の見出しはそのまま

### 確認したこと
- `tsc --noEmit` が通る
- 1280×800・844×390 で表示を確認

## 2026-12-13 ボス牧場に BGM「農場開拓するよ♪」をループで流す（newbattle ブランチ）

### 変更したファイル
- `public/audio/bgm-ranch-noujou.ogg` / `.m4a`（新規）：もらった mp3 を末尾の無音（約0.6秒）を切って変換（古い Safari 用に m4a も）
- `src/components/HomeBgm.tsx`：ループ再生の部分を曲ごとに使えるようにし、`RanchBgm` を追加（ループ位置がない曲は曲全体を繰り返す）
- `src/components/HomeAmbience.tsx`：ボス牧場（`/ranch`）にいる間だけ牧場の曲を読み込んで流す。ホームの曲は牧場では止まる（今まで通り）

### 確認したこと
- `tsc --noEmit` と `npm test` が通る
- ブラウザで牧場に入ると、牧場の曲（176.15秒）がループ設定で再生開始される

## 2026-12-13 ボス牧場の島の地面・岩盤をコードで作り直し（newbattle ブランチ）

### 変更したファイル
- `src/components/three/RanchDioramaScene.tsx`：
  - 芝生の上面を、円柱と丸シールの重ね合わせから1枚の地面に変更。ノイズで色ムラを付け、土の小道・納屋前の土間・干し草置き場の黄みを色で表現。奥の丘はなだらかな台地にして、縁は丸く落とした
  - 島の縁から岩盤へ垂れ下がる芝生のフチを追加
  - 岩盤を4段の円柱から、地層の色が付いた一体型のローポリ岩（下に向かって細くなる形）に変更。張り出す岩塊は8個→5個に整理
  - 草むら（360束、1回の描画でまとめて表示）を道・池・小物・建物を避けて散らした
  - 飛び石を平らな円から厚みのある石に、花の下の濃い緑の円をクローバーの葉に変更
  - 木の高さを地面の起伏に合わせた
  - キャラが歩ける範囲（`clampToPasture`）と配置は変えていない

### 確認したこと
- `tsc --noEmit` が通る
- `/ranch` を開いて、近い視点・引いた視点の両方で表示を確認。コンソールエラーなし

## 2026-12-13 「レイド出撃」の文字をボタンの横の真ん中に（newbattle ブランチ）

### 変更したファイル
- `src/app/page.tsx`：「レイド出撃」の文字を門の右側からボタン全体の横の真ん中にそろえた

### 確認したこと
- `tsc --noEmit` が通る
- 1280×800・844×390 で文字がボタンの真ん中に来て、門の扉には重ならない（石壁のぼかしの端に少しかかる）

## 2026-12-13 図鑑の下の「← ホームへ戻る」ボタンを削除（newbattle ブランチ）

### 変更したファイル
- `src/app/dex/page.tsx`：下部の「← ホームへ戻る」ボタンを削除（左上の「< ホーム」で戻れる）。残りの「ボス牧場へ行く」「レイドで新ボスに挑む」は右寄せのまま

### 確認したこと
- `tsc --noEmit` が通る

## 2026-12-13 ホームの「レイド出撃」ボタンを門の絵の木枠に（newbattle ブランチ）

### 変更したファイル
- `public/images/raid-gate-button.webp`（新規）：もらった透過済みの絵の余白を切ったもの
- `src/app/page.tsx`：「レイド出撃」ボタンを赤いボタンから門の絵の木枠に。剣と盾のアイコンは外した。文字は門（左 1/3）に重ならないよう右側に置き、明るい金色＋濃い影で読みやすくした。押したときのフェード切り替えはそのまま

### 確認したこと
- `tsc --noEmit` が通る
- 1280×800・844×390 で、文字が門に重ならず、ボタンが画面に収まる

## 2026-12-13 ボス牧場の看板の絵を透過済みの新しい絵に差し替え（newbattle ブランチ）

### 変更したファイル
- `public/images/ranch-signboard.webp`：もらった透過済みの絵の余白を切って差し替え（自前で白抜きしたときの影のふちが消えた）
- `src/app/page.tsx`：画像の大きさと、文字をのせる板の位置の割合を新しい絵に合わせた

### 確認したこと
- `tsc --noEmit` が通る
- 1280×800・844×390 で看板が収まり、文字が板の上にのる

## 2026-12-13 ホームの「ボス牧場」ボタンを木の看板の絵に（newbattle ブランチ）

### 変更したファイル
- `public/images/ranch-signboard.webp`（新規）：もらった看板の絵の白い背景を透明にして切り抜いたもの
- `src/app/page.tsx`：「ボス牧場」ボタンを緑のボタンから看板の絵に。板の部分に今の牧場アイコンと「ボス牧場」の文字をのせる

### 確認したこと
- `tsc --noEmit` が通る
- 1280×800・844×390（スマホ横）で看板が画面に収まり、文字が板の上にのる

## 2026-12-13 オンライン交換所の道具の説明文を削除（newbattle ブランチ）

### 変更したファイル
- `src/components/OnlineShopSection.tsx`：「鋏は誤答2つを消去、ルーペは…、バリアは…」の説明文を削除

### 確認したこと
- `tsc --noEmit` が通る

## 2026-12-13 ホーム → レイド出撃準備画面をフェードで切り替え、背景と BGM を引き継ぐ（newbattle ブランチ）

### 変更したファイル
- `src/components/HomeAmbience.tsx`（新規）：ホームの流れる背景と BGM をレイアウトに置き、ホーム（`/`）とレイド準備画面（`/raid`）で出しっぱなしにする。ほかの画面（バトルなど）に移ると BGM をフェードアウト
- `src/app/layout.tsx`：`HomeAmbience` を追加
- `src/app/page.tsx`：背景と BGM をレイアウトへ移動。「レイド出撃」「最初のレイドへ出撃する」は画面を 0.3 秒フェードアウトしてから移動
- `src/app/raid/page.tsx`：背景を門の絵からホームの背景に変更。画面の中身をフェードイン
- `src/app/globals.css`：フェードイン用 `animate-page-fade-in` を追加（視差効果を減らす設定では無効）
- ※ `public/images/bg-raid-gate.jpg` は使われなくなったが削除はしていない

### 確認したこと
- `tsc --noEmit` が通る
- ホームで「レイド出撃」を押すと、背景はそのまま中身だけフェードで切り替わる（1280×800）
- 移動しても BGM の AudioContext は作り直されず再生が続く

## 2026-12-13 ホームボタンを「< ホーム」に・1人出撃も資料なしで案内・牧場のゆるキャラを3Dに（newbattle ブランチ）

### 変更したファイル
- `src/components/Navbar.tsx`：左上のホームボタンから紋章の絵を外し「< ホーム」に
- `src/app/raid/page.tsx`：資料がないとき「1人で出撃」ボタンも「先にファイル（PDF / PPTX / PNG）を添付してください」と表示（グループ作成ボタンと同じ）
- `src/components/three/RanchDioramaScene.tsx`：牧場のゆるキャラを画像の板から 3D モデル（`public/models/chibi_*.glb`）に。体はカメラの方を向く。暴走中は赤み・脱走中は半透明。モデルが読めないときは今までの画像を出す

### 確認したこと
- `tsc --noEmit` が通る
- 1280×800 で牧場（3Dモデル・暴走の赤み）、レイド準備画面（両ボタンの案内文）、ホームボタンの見た目を確認

## 2026-12-13 スマホ横画面でもスタンプの文字を出す（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
  - スマホ横画面のスタンプボタンを絵文字だけから「👍 ナイス!」などの文字つきに
  - 幅 760px 未満の横画面は絵文字を省いて文字だけにし、4つが1行に収まるように

### 確認したこと
- 844×390（絵文字＋文字）・667×375（文字だけ）で4つとも1行に収まる。1280×800 は変わらない

## 2026-12-13 スマホ横画面：問題の枠を低くし、アイテムを選択肢の下に（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`（スマホ横画面だけ）
  - アイテムを上の行から、PC と同じく選択肢の下の3列に移動（絵・名前・残数を1行の小さいボタンに）
  - 解説の枠に高さの上限をつけ（長いときは枠の中でスクロール）、問題の枠を低くした。正解・解説の行間を詰めた
- `src/components/battle/PlayerCard.tsx`：スマホ横画面の解説中は名前を隠し、アバターと〇✕だけに（幅が狭く名前が読めないため）

### 確認したこと
- `tsc --noEmit` と `npm test` が通る
- 844×390 で回答中・解説中ともスクロールなしで収まる
- 667×375（小さいスマホ）はアイテム行が少し切れる

## 2026-12-13 スマホ縦画面ではバトル画面の代わりに「横向きにしてください」を出す（newbattle ブランチ）

### 変更したファイル
- `tailwind.config.ts`：画面の条件 `pp`（縦向き・幅 767px 以下＝スマホの縦画面）を追加
- `src/app/room/[roomId]/page.tsx`：スマホの縦画面では、バトル画面の上に全画面で「画面を横向きにしてください」を出す（縦画面用のUIは作らない）。リザルト画面はそのまま

### 動き
- 横向きにすると消えて、そのままバトルが見える
- 縦向きの間もバトルは進む（制限時間も止まらない）
- タブレット（幅 768px 以上）の縦画面は今までどおり遊べる

### 確認したこと
- `tsc --noEmit` と `npm test` が通る
- 390×844 で案内が出る。844×390・768×1024・1280×800 は今までどおり

## 2026-12-13 スタンプに「ありがとう!」を追加（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
  - クイックスタンプに「🙌 ありがとう!」を追加（4種類に）
  - スマホ縦画面でアイテム・スタンプ・残り時間が1行に収まるよう、アイテムの絵とボタンの余白を少し小さく

### 確認したこと
- 1280×800・844×390・390×844 で4つ目のスタンプが出る。390px 幅は1行に収まる（375px 幅は2行になる）

## 2026-12-13 スマホ横画面でも2カラム表示、アイテムボタンを絵に（newbattle ブランチ）

### 変更したファイル
- `tailwind.config.ts`：画面の条件を2つ追加
  - `two`：幅 1024px 以上、またはスマホの横画面（横向き・高さ 540px 以下・幅 560px 以上）。バトル画面を左右2カラムにする
  - `pl`：スマホの横画面だけ。文字・ボタンを小さくする
- `src/app/room/[roomId]/page.tsx`
  - 2カラムの切り替えを `lg:` から `two:` に変更（PC は今までどおり、スマホ横画面も2カラム）
  - スマホ横画面：アイテム・スタンプ（絵文字だけ）・残り時間を1行に、選択肢・問題文・解説の文字を小さく、右カラムを広めに
  - アイテムボタンのアイコンを交換所と同じ絵（鋏・虫眼鏡・盾）に
  - PC のアイテムボタンは絵を小さくし、文字を幅に合わせて段階的に大きくして「スライド索引ルーペ」が入りきるように
- `src/components/battle/PlayerCard.tsx`：スマホ横画面ではアバター・〇✕を小さくし、状態の行を出さない
- `src/components/Navbar.tsx`：バトル画面（`/room`）をスマホの横画面で見るときだけ、ナビバーを1段の細いバーに（タイトル・単位Pt・ゲスト表示・ボタンの文字を隠す）。ほかの画面・PC は変わらない

### 確認したこと
- `tsc --noEmit` と `npm test` が通る
- 844×390 で回答中・解説中ともスクロールなしで収まる。1280×800 でアイテム名が入りきる。スマホ縦画面は変わらない
- 667×375（小さいスマホの横画面）は解説中に4つ目の選択肢が少し切れる

## 2026-12-13 プレイヤー表示をステージの下に、コンボを味方HPの上に（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
  - ボス撃破後、ゆるキャラが出たら敵の体力バーを出さない
  - プレイヤー表示をステージの左右から、ステージの下の横一列（人数ぶん等分）に移動。敵にかからないようステージの外に置く
  - コンボ表示を右上の HUD から、味方HPの帯の上の段（右寄せ）に移動
- `src/components/battle/PlayerCard.tsx`：`cards` を省くと、親の大きさいっぱいに置く（横一列用）
- `src/components/battle/enemyStageLayout.ts`：`sideCards: false` を追加。左右のカードが無い前提で、名前・体力バー・2D の絵・斬撃の幅を決める（省略時は今までどおり）
- `src/components/battle/enemyStageLayout.test.ts`：`sideCards: false` のテストを追加

### 確認したこと
- `tsc --noEmit` と `npm test`（85 件）が通る
- 1280×800 で回答中・解説中・ボス撃破後（ゆるキャラに体力バーが出ない）を確認

## 2026-12-13 ボス撃破後の演出・PC の問題パネルを調整（newbattle ブランチ）

### 変更したファイル
- `src/components/three/GlbOrFallback.tsx`：ボス撃破後のゆるキャラの回る速さを 4.5 → 2.0（ラジアン／秒）に
- `src/app/room/[roomId]/page.tsx`
  - 「！WARNING！」の帯と、カットインの帯（「LEVEL COMPLETE!」など）を太く・文字を大きく
  - ボス撃破のとき、演出を待たずにすぐ最後の問題の正解・解説を出す（「次へ」は演出のあと）。撃破演出中も問題パネルを隠さない
  - ボス撃破後のゆるキャラの上の「浄化完了：〜」を出さない
  - PC：問題の枠は回答中も解説ぶんの大きさを保ち（解説が出ても大きさが変わらない）、選択肢は残りの高さいっぱいに広げる。アイテム行は常に一番下

### 確認したこと
- `tsc --noEmit` と `npm test` が通る
- 1280×800・1280×720 で回答中・解説中にスクロールが出ない。ボス撃破直後に正解・解説が出る

## 2026-12-13 PC の問題パネルのスクロールを減らし、雑魚の名前を敵の上に出す（newbattle ブランチ）

### 変更したファイル
- `src/components/three/bossModels.ts`：雑魚モデルに名前を追加（ゴブリン・スケルトン・マッシュルーム・グリーンスライム・パープルスライム・レッドスライム）。`pickMobModel` は名前つきの `MobModelSpec` を返す
- `src/components/three/bossModels.test.ts`：どの雑魚にも名前があり重ならないことのテスト
- `src/app/room/[roomId]/page.tsx`
  - 3D 表示では、雑魚もそのモデルの名前を敵の上に出す（2D 表示は雑魚もボスの絵なので出さない）
  - PC（幅 1024px 以上）は、回答中に解説のぶんの空白をとらないようにした（ステージが左カラムなので高さをそろえなくてよい）
  - PC は解説中にアイテム行を隠し、解説の場所にあてる

### 確認したこと
- `tsc --noEmit` と `npm test`（84 件）が通る
- 1024×700・1366×768 で、回答中も解説中も問題パネルにスクロールが出ない

## 2026-12-13 バトル画面を PC で左右2カラムに（newbattle ブランチ）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
  - PC（幅 1024px 以上）は左にステージ＋味方HP、右に問題パネルの2カラム。スマホ・タブレットは今までどおり縦積み
  - PC の選択肢は縦1列（色付きボタンはそのまま）
  - PC のアイテム（2択カット・ヒント・バリア）は選択肢の下に3等分で並べ、パネルの下端にそろえる（名前＋「残 n」）。タイマー行にはスタンプと残り時間だけ残す
  - アイテムボタンの描画を `renderHelperItem` にまとめた（小さいボタン／PC 用の大きいボタン）

### 確認したこと
- `tsc --noEmit` と `npm test`（83 件）が通る
- 1440×900・1280×800・1024×700・390×844 で回答中／解説中の画面を確認（スマホは変更前と同じ見た目）

## 2026-12-12 交換所のメッセージを「交換しました！」に

### 変更したファイル
- `src/app/page.tsx`：「「…」を入手しました！」→「「…」を交換しました！」

## 2026-12-12 交換所の入手メッセージ

### 変更したファイル
- `src/app/page.tsx`：「✨ 「…」を入手しました！」の ✨ を削除。2.6 秒で消えるタイマーをやめ、次に交換するか交換所を閉じるまで表示するように（Pt 不足のメッセージも同じ）

## 2026-12-12 main を取り込み、プレイヤーアイコンを変更できるように

### 変更したファイル
- main を取り込み（オンラインバトルの決着処理・ルーム生成など。衝突なし）
- `src/lib/avatar.ts`（新規）と `avatar.test.ts`：アイコンの絵文字 12 個・背景色 6 色の候補と、保存値が候補にないとき既定に戻す `resolveAvatar`
- `src/types/index.ts`：`UserProfile` に `avatarEmoji?` / `avatarColor?` を追加（省略可。古いデータは既定アイコン）
- `src/lib/appStore.tsx`：`updateAvatar` を追加（既存の関数は変更なし）
- `src/app/page.tsx`：設定画面に「アイコン」欄（押すとすぐ反映）。プレイヤー欄のアイコンを設定どおりに表示
- `src/app/room/[roomId]/page.tsx`：バトル中の自分の札のアイコンを設定どおりに表示

### 動き
- アイコンはプロフィールと一緒に保存される（ゲストはタブ内、アカウントはこのブラウザ内）
- オンラインのほかの人の画面には出さない

## 2026-12-12 ゲストは設定画面に「ログイン」、保存画面から既存アカウントにもログイン可能に

### 変更したファイル
- `src/app/page.tsx`：設定画面の一番下を、ゲストのときは「ログイン」ボタン（保存画面を開く）、アカウントのときは「ログアウト」ボタンに。保存画面の見出しを「アカウント登録・ログイン」に
- `src/components/AuthForm.tsx`：保存画面に「新しく登録して引き継ぐ／既存アカウントでログイン」の切り替えを追加。既存アカウントを選ぶとゲストのデータは消える旨を表示
- `src/lib/appStore.tsx`：`loginWithGoogleAccount` を追加（ゲスト中でも連携せず既存の Google アカウントでログイン）。既存の関数は変更なし

### 動き
- 既存アカウントでログイン：Firebase ありならメール／Google、デモならニックネーム＋合言葉
- 上のメニューのログアウトボタンはそのまま

## 2026-12-12 BGM の最大音量を小さく

### 変更したファイル
- `src/components/HomeBgm.tsx`：`HOME_BGM_MAX_GAIN` を 0.7 → 0.5 に（設定 100 のときの音量。既定の 50 では 0.35 → 0.25）

## 2026-12-12 ホームに設定ボタン（BGM・効果音の音量、名前変更、ログアウト）

### 変更したファイル
- `設計メモ.md`：末尾に https://ontama-m.com/ongaku_rpg_machi.html を追記
- `src/lib/audioSettings.ts`（新規）と `audioSettings.test.ts`：BGM・効果音の音量（0〜100）を localStorage に保存・読み出し。初期値は BGM 50、効果音 100（どちらも今までと同じ大きさ）
- `src/lib/sound.ts`：効果音を音量設定に合わせて小さくする（0 なら鳴らさない）
- `src/components/HomeBgm.tsx`：BGM の大きさを音量設定に合わせる
- `src/app/page.tsx`：プレイヤー欄の右端に設定ボタンと設定画面を追加。もともとあった鉛筆の名前変更ボタンは削除（名前変更は設定画面に一本化）

### 動き
- 設定ボタン → BGM・効果音のスライダー、名前変更、ログアウト
- 音量は端末ごとに保存される。サウンド OFF のときは注意書きを表示
- ゲストのときはログアウトでデータが消えることを表示する

## 2026-12-12 ホーム画面に BGM「道なりに」を追加（feature/battle）

### 変更・追加したファイル
- `public/audio/bgm-home-michinarini.ogg`（新規。届いた zip の曲「道なりに」制作：音楽の卵 http://ontama-m.com/ をそのまま入れた）
- `public/audio/bgm-home-michinarini.m4a`（新規。Ogg を再生できない古い Safari 向けに AAC 128kbps へ変換したもの）
- `src/components/HomeBgm.tsx`（新規）：ホーム画面にいる間だけ BGM をループ再生する
- `src/lib/bgmLoop.ts`（新規）と `bgmLoop.test.ts`：曲に付いていたループ位置（サンプル数）を秒に直す
- `src/app/page.tsx`：`<HomeBgm enabled={soundEnabled} />` を追加

### 動き
- 曲に付いていたループ位置（LOOPSTART 1253805・LOOPLENGTH 3072599）を使い、前奏のあと 約28.4秒〜98.1秒 の区間を途切れずに繰り返す
- ブラウザが操作前の自動再生を止めたときは、最初のクリック・キー操作で鳴らし始める
- 音OFF のときは 0.6秒で小さくして止める。音ON に戻すと再開。ホーム画面を離れると止める
- 音量は `HOME_BGM_VOLUME`（0.35）

### 確認
- Playwright：曲を読み込み、ループ区間 28.43〜98.10秒 で再生、音OFF で停止、レイド準備画面へ移ると止まる。エラー0
- 未確認：実際に耳で聞いたループのつなぎ目、iPhone の Safari での再生

## 2026-12-12 アプリ名を「RSG Role-Study-Game」に変更（feature/battle）

### 変更したファイル
- `src/components/Navbar.tsx`：上部ナビのアプリ名
- `src/components/AuthGate.tsx`：ログイン画面のタイトル（他担当のファイル。文言のみ）
- `src/app/layout.tsx`：ブラウザのタブのタイトル

### 変えていないもの
- ナビのサブタイトル「講義PDFからボス召喚 × 協力レイドバトル」、ページの説明文（description）
- 保存データのキー（`slide_raid_...`）・Firebase のプロジェクト名など内部の名前（変えると保存データが読めなくなるため）
- README・docs の文書

## 2026-12-12 「試験日程を登録・編集」ボタンの歯車マークを削除（feature/battle）

- `src/app/page.tsx`：ホーム画面の「試験日程を登録・編集」ボタンの歯車アイコンを削除（使わなくなった `Settings` の読み込みも削除）

## 2026-12-12 ギルド学習作戦ボードの背景を木枠の画像に変更・試験日の 🗓️ を削除（feature/battle）

### 変更・追加したファイル
- `public/images/board-wood-frame.webp`（新規。届いた画像の透明な余白を切り落としたもの、1066×537・約90KB）
- `src/app/globals.css`：`.guild-board-frame` を追加。`border-image` で角の飾り（画像の端から170px）はそのまま、辺と中だけを伸ばす。表示上の枠の太さは PC 48px・スマホ 40px（画像の比率で換算）
- `src/app/page.tsx`：ギルド学習作戦ボードの外枠を `rpg-wood-panel` から `guild-board-frame` に変更し、枠が見えるよう余白を少し広げた。「🗓️ 試験日：」の 🗓️ を削除

### 確認
- Playwright：1366×768・1920×1080・375×667 で、角の飾りが崩れず表示され、横スクロールなし・エラー0。1366×768 で画面の高さ内に収まる

## 2026-12-12 レイド準備画面：「資料からテキスト抽出中...」の ⚡ を削除（feature/battle）

- `src/app/raid/page.tsx`：グループ作成ボタンに出る「⚡ 資料からテキスト抽出中...」から ⚡ を削除

## 2026-12-12 レイド準備画面：作成中の表示を「資料を解析・クイズ生成中...」に統一（feature/battle）

- `src/app/raid/page.tsx`：1人で出撃・グループ作成のどちらでも、作成中のボタンの文言を「資料を解析・クイズ生成中...」にした（1人用の進み具合「（○/○）」の表示はやめた）

## 2026-12-12 レイド準備画面：問題作成中の表示から 🤖 を削除（feature/battle）

- `src/app/raid/page.tsx`：作成中のボタンの文言「🤖 1人用の問題を作成中...（○/○）」「🤖 Geminiが資料を解析・クイズ生成中...」から 🤖 を削除

## 2026-12-12 お助けアイテムの絵を画像に置き換え、「2択カットの鋏」に改名（feature/battle）

### 変更・追加したファイル
- `public/images/item-scissors.webp`・`item-loupe.webp`・`item-shield.webp`（新規。届いた 2000×2000 の画像を余白を詰めて 256×256 に縮小）
- `src/lib/itemImages.ts`（新規）：アイテムIDごとの画像と、最新の名前・説明を返す `helperItemText`
- `src/app/page.tsx`：交換所のアイテムの絵文字（✂️・🔍・🛡️）を画像に置き換え。名前・説明は `helperItemText` で表示
- `src/data/mockData.ts`：「2択カットの巻物」→「2択カットの鋏」、説明から「（サブお助け機能）」を削除
- `src/app/room/[roomId]/page.tsx`：バトル画面のアイテムボタンの名前も `helperItemText` で表示

### 補足
- 名前・説明は遊んだ人の端末にも保存されているため、表示するときにアイテムIDから最新の名前・説明を引くようにした（`appStore` の読み込み処理は変えていない）。古い保存データでも新しい名前で表示される

### 確認
- Playwright：交換所で3つの画像が読み込まれ、古い保存データ（巻物・サブお助け機能）でも新しい名前・説明が出る（1366×768・375×667）。エラー0

## 2026-12-12 単位Pt 交換所の「ギルド補給所（サブ機能）」を削除（feature/battle）

- `src/app/page.tsx`：交換所の画面の見出しの上にあった「ギルド補給所（サブ機能）」の文字を削除

## 2026-12-12 ホーム画面の週間学習カレンダーから「連続防衛 ○ 日目達成中！」を削除（feature/battle）

- `src/app/page.tsx`：週間学習カレンダーの見出し右のバッジ「連続防衛 ○ 日目達成中！」を削除（左上の「連続防衛 ○ 日」は残す）

## 2026-12-12 ホーム画面「科目別・記憶定着度」の（弱点克服率）を削除（feature/battle）

- `src/app/page.tsx`：見出しを「科目別・記憶定着度（弱点克服率）」から「科目別・記憶定着度」に変更

## 2026-12-12 ホーム画面「科目別・記憶定着度」の 📊 を削除（feature/battle）

- `src/app/page.tsx`：「📊 科目別・記憶定着度（弱点克服率）」の 📊 を削除

## 2026-12-12 ホーム画面：レイド開催告知バナーを削除し、レイド出撃ボタンを大きくして中央へ（feature/battle）

### 変更したファイル
- `src/app/page.tsx`

### 変更内容
- 右上の「📜 単位防衛レイド開催中！ 講義PDFからボスを召喚して仲間と討伐しよう →」バナーを削除（牧場モンスターの暴走・脱走時の赤い「緊急クエスト」バナーは残す）
- 下段の「レイド出撃」ボタンを大きくし（PC 262×70px）、画面の左右の真ん中に移動。「ボス牧場」は右下に残す
  - PC：下段を3列（左のメダリオン・中央のレイド出撃・右のボス牧場）にした
  - スマホ：横に並びきらないため、レイド出撃だけ下の段の中央に置く

### 確認
- Playwright：1366×768・1920×1080・375×667 で、レイド出撃ボタンの中心が画面の中心と一致（ずれ0〜0.5px）。横スクロールなし、エラー0

## 2026-12-12 ホーム画面の見出しの絵文字・アイコンを削除（feature/battle）

### 変更したファイル
- `src/app/page.tsx`（文言の先頭の絵文字・アイコンのみ）

### 変更内容
- 「ギルド学習作戦ボード ── 試験カウントダウン＆学習カレンダー」の 📅 を削除
- 「直近の試験カウントダウン」の赤いカレンダーアイコンを削除
- 試験一覧の科目名の 📌 を削除
- 「週間学習カレンダー（直近7日間）」の 🔥 を削除

## 2026-12-12 ホーム画面の「データ保存」ボタンを削除（quiz_create）

- `src/app/page.tsx`：ゲストのときに出ていた丸い「データ保存」ボタン（「！」付き）を削除
- 保存画面（アカウント登録）は、プロフィール欄の「未保存(ゲスト)」から引き続き開ける

## 2026-12-12 「1人で出撃」ボタンから「・3Dバトル」を削除（quiz_create）

- `src/app/raid/page.tsx`：ボタンの文言を「1人で出撃（NPCの仲間と協力・3Dバトル）」から「1人で出撃（NPCの仲間と協力）」に変更
- `claude.md`：確認方法に書いていたボタン名を同じ文言に更新

## 2026-12-12 レイド準備画面の説明文を短くする（quiz_create）

- `src/app/raid/page.tsx`：見出し横の説明文を「魔導書（講義PDF・PowerPoint・画像）をセットして…」から「講義資料をセットして仲間と合流し、ダンジョンの単位ボスへ突入しよう！」に変更
- 確認：1920×1080 で末尾が「…」で切れずに全文表示される

## 2026-12-12 レイド準備画面：「グループを作成」と「コードで参加」でタブの位置・枠の高さをそろえる（quiz_create）

### 変更したファイル
- `src/app/raid/page.tsx`

### 変更内容
- 「コードで参加」の画面は中身が少ないため枠が縮み、画面中央寄せでタブボタンの位置（高さ）が上下にずれていた
- 2つの画面を同じ場所に重ねて置き、表示していない側は透明＋操作不可（`inert`・`aria-hidden`）にした。枠の高さは常に「グループを作成」の画面に合わせる
- タブボタン自体の大きさ（高さ28px）はもともと同じ

### 確認
- Playwright（1920×1080・390×844）：タブを切り替えてもタブの位置・枠の高さが変わらない（1920×1080でタブ上端333px・枠579px）。参加画面の入力欄は入力でき、作成側の要素は表示されない。コンソールエラー0

## 2026-12-12 出題数を難易度別に 5 / 10 / 15 問へ変更（quiz_create）

### 変更したファイル
- `src/lib/battle/progress.ts`（1人用）：本体の問題数を 10/20/30 → **5/10/15**、予備を 5/7/10 → **3/4/5**。敵の体力は変更なし
  - 雑魚の数は自動計算で やさしい2体・ふつう3体・鬼4体（鬼の最後の1体は体力1）
  - 生成の分割：やさしい「雑魚5＋予備3」、ふつう「雑魚10＋予備4」、鬼「雑魚10＋雑魚5＋予備5」を同時に生成
- `src/lib/geminiQuiz.ts`（グループ作成）：3/6/9 → **5/10/15**（雑魚用:ボス用 = 2:3 / 3:7 / 5:10）
  - 15問を1回で作ると時間切れ（1モデル25秒）になりやすいため、雑魚用とボス用を同時に2回に分けて生成し結合する
- `src/lib/battle/progress.test.ts`：新しい値に合わせて更新（「最初の10問は雑魚用」のテストは前提がなくなったため「出題数は5/10/15問」のテストに置き換え）
- `docs/superpowers/specs/2026-12-11-battle-rules-v2.md`：敵と階層の表を更新
- 難易度カードの表示（「5問程度」など）は `BATTLE_PLANS` から自動で変わる

### 確認
- `npm test`：76件すべて成功
- `npx tsc --noEmit`、`npm run build`：エラーなし
- グループ作成のルーム系テスト（エミュレーター必須）と、実際のGemini APIでの生成は未確認

## 2026-12-12 クイズ生成の高速化とPPTX抽出の修正（quiz_create）

### 変更したファイル
- `src/lib/quizBatchGeneration.ts`：分割生成を順番（1回ずつ）から**同時**に変更。雑魚戦の各回に資料の担当範囲（例：2分割の1番目）を割り当てて重複を防ぐ。やり直し時は届いている問題文を除外リストで渡す。同じ問題文は1問にまとめる。回ごとの秒数・モデルをログに出す
- `src/lib/server/materialQuiz.ts`：担当範囲（`partIndex` / `partTotal`）を受け取る
- `src/lib/geminiQuiz.ts`
  - 担当範囲をプロンプトに追加
  - 資料をプロンプトの先頭、回ごとに違う指示を後ろへ移動（暗黙的キャッシュが効きやすくなる）
  - ヒントは1文、解説は1〜2文に指定（出力を短くする）
  - 計測ログ：使ったモデル・合計秒数・切り替え回数、切り替え時は失敗までの秒数
- `src/lib/extractMaterials.ts`
  - PPTX：段落（`<a:p>`）ごとに文字を集め、段落の区切りと `<a:br/>` を改行として残す（見出しと本文がつながる問題を修正）
  - PPTX：`presentation.xml` の並びから実際の表示順で処理し、非表示スライドを除いて `[p.番号]` を付け直す（読めないときは従来どおりファイル名の番号順）
  - 36,000字を超えたとき、後ろから切り捨てず資料ごとに文字数に比例して削る
- `src/app/raid/page.tsx`：担当範囲をフォームに追加（変更はこの関数内のみ）
- テスト：`src/lib/quizBatchGeneration.test.ts` を同時生成に合わせて更新、`src/lib/extractMaterials.test.ts` を新規追加

### 取り入れなかったもの（理由）
- 1回目ができたら出撃（2-3）：バトル画面・ルームの作りを変える必要があり担当外。同時生成で待ち時間がほぼ1回分になるため、先に効果を確認する
- ストリーミング・最初の文字でのタイムアウト判定・予備の同時投げ（2-4）：Interactions APIの改修が大きいため、計測ログで切り替えの多さを確認してから
- 要約の裏での自動実行（2-6）、クイズ側の `minimal`（2-7）：画面変更・品質確認が必要
- 発表者ノート等の追加抽出（4-3）、画像だけのPPTXの画像送信（4-4）、合計サイズのチェック：次の段階

### 注意
- `/api/generate-quiz` の利用制限は1分6回。鬼は4回を同時に送るため、やり直しが重なると429になりやすい（Retry-After に従って最大2回やり直す）

### 確認
- `npm test`：76件すべて成功
- `npx tsc --noEmit`、`npm run build`：エラーなし
- 実際のGemini APIでの速度は未確認（APIキーなし）

## 2026-12-11 ホーム画面の背景の1周を200秒にする（feature/battle）

- `src/components/PanoramaBackground.tsx`：`PANORAMA_LOOP_SEC` を 180秒 → 200秒（PC 約13px/秒、スマホ 約19px/秒）

## 2026-12-11 ホーム画面の背景をさらにゆっくり流す（feature/battle）

- `src/components/PanoramaBackground.tsx`：`PANORAMA_LOOP_SEC` を 90秒 → 180秒（速さは半分。PC 約15px/秒、スマホ 約21px/秒）

## 2026-12-11 ホーム画面の背景を右から左へゆっくり流れる横長画像に変更（feature/battle）

### 変更・追加したファイル
- `public/images/bg-home-panorama.jpg`（新規。3736×1024・約640KB）
  - 届いた横長画像 `Image_he5g8xhe5g8xhe5g.jpeg`（4096×1024）は右端と左端の空の色・山の形が合わず、つなぐと段差が見えたため、右端360px分を左端へ少しずつ重ねてなじませたループ用の画像を作った（元の画像は変更・削除していない）
- `src/components/PanoramaBackground.tsx`（新規）：同じ画像を2枚横に並べ、画像1枚分を右から左へ流して繰り返す背景
- `src/app/globals.css`：流すアニメーション（`panoramaScroll`）を追加。「視差効果を減らす」設定の端末では止める
- `src/app/page.tsx`：固定の背景画像（`bg-home-fantasy.jpg`）を `PanoramaBackground` に置き換え（他担当のファイル。変更はこの1か所のみ）

### 調整できる値
- `PANORAMA_LOOP_SEC`（`PanoramaBackground.tsx`）：画像1枚分流れる秒数。今は90秒（大きいほどゆっくり）

### 確認
- Playwright：1366×768 で約29px/秒、375×667 で約43px/秒で左へ流れる。「視差効果を減らす」では止まる。画像2枚とも読み込み済み、横スクロールは出ない、コンソールエラー0
- `bg-home-fantasy.jpg` はホーム画面では使わなくなった（削除はしていない）

## 2026-12-11 難易度カードからボス体力の表示を消す（feature/battle）

### 変更したファイル
- `src/data/mockData.ts`（`DIFFICULTY_META.desc`）
- `src/app/raid/page.tsx`（見出しの文言のみ）

### 変更内容
- 難易度カードの説明を「10問程度（ボス体力3）」から「10問程度」に変更（ボス体力の表示を削除）
- 見出しを「3. 難易度（問題数・ボスHP倍率）」から「3. 難易度（問題数）」に変更

## 2026-12-11 難易度の説明を「○問程度」にし、敵の数の表示を消す（feature/battle）

### 変更したファイル
- `src/data/mockData.ts`（`DIFFICULTY_META.desc`）

### 変更内容
- レイド準備画面の難易度カードの説明を「全10問＋予備5（雑魚7体・ボス体力3）」から「10問程度（ボス体力3）」に変更（ふつう 20問程度、鬼 30問程度）
- 雑魚の数（○体）の表示を削除。ボス体力の表示は残した

## 2026-12-11 レイド準備画面：作成中・作成後は講義タイトル・難易度・制限時間を変えられないようにする（feature/battle）

### 変更したファイル
- `src/app/raid/page.tsx`

### 変更内容
- 「グループを作成してボスを召喚！」または「1人で出撃」を押したあと（問題の作成中、およびグループ作成後）は、講義タイトル（科目ボタン・その他の自由入力）・難易度・制限時間のボタンを押せなくした（薄く表示し、マウスを乗せると「作成中・作成後は変更できません」）
- 同じ間は、資料を追加してもファイル名から講義タイトルを自動で切り替えない
- 作成に失敗したとき、グループから抜けたときは、また変更できる
- 回答形式（4択／〇×）は依頼の対象外のため変えていない

### 確認
- Playwright（問題生成APIは偽の応答）：作成中に「やさしい」「20秒」「データベース」を押しても選択が変わらず、作られたルームも 鬼・15秒・アルゴリズム のままだった。コンソールエラー0

## 2026-12-11 ボス撃破後のボタンを「次へ」に・WARNING をゆっくり流してフェードで消す（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- ボス撃破後（最後の解説）のボタンの文言を「何かキーで／リザルトへ」「タップでリザルトへ」から「次へ」に変更（何かキーでも進めるのは同じ）
- WARNING の文字が流れる速さを遅くした（1周 1.1秒 → 3.3秒。約 1000px/秒 → 約 400px/秒）
- WARNING の帯を、1.6秒表示したあと 0.5秒かけてフェードで消すように変更（急に消えない）
- 定数：`WARNING_SHOW_MS`（表示時間）、`WARNING_FADE_MS`（フェード時間）、`WARNING_MARQUEE_LOOP_MS`（流れる速さ）

### 確認
- Playwright：帯の透明度が 1.00 → 0.50 → 0.24 → 0.10 → 0.02 → 消える、と段階的に変わることを確認。最後の解説のボタンが「次へ」になっていることを確認（1366×768・375×667）
- 気づいたこと：main の上部メニューが2段になったため、375×667 のボス撃破後の解説で下の選択肢が少し切れる（今回の変更とは別）

## 2026-12-11 main を取り込み、1人用バトルの入口を追加（feature/battle）

### 目的
- main にマージしてもコンフリクトが起きないようにし、こちらのバトル画面（3D・演出・新ルール）を遊べるようにする

### コンフリクトの解消
- `package.json`：テストコマンドを両方残す。Node の指定は main の `>=24.12.0 <25` にそろえる（こちらの `>=22.18` は削除）
- `src/app/api/generate-quiz/route.ts`：main 版をそのまま採用
- `src/lib/geminiQuiz.ts`：main の牧場用ワード（ranchWords）を残し、こちらの段階（stage）・問題数（count）・出題済み除外（excludePrompts）は**任意**に変更。指定がないときは main と同じ作り方（3/6/9問・雑魚:ボス=1:2）
- `src/data/mockData.ts`：main の牧場用ワードと、こちらのボス体力（BATTLE_PLANS）の両方を残す
- `src/app/raid/page.tsx`：main 版（オンラインのグループ作成）を採用し、1人用の入口を追加

### 追加・変更
- `src/app/raid/page.tsx`：「1人で出撃（NPCの仲間と協力・3Dバトル）」ボタンを追加。問題を段階ごとに分けて**全部作ってから**バトル画面（`/room/[roomId]`）へ進む。作成中は「（2/4）」のように進み具合を表示。難易度カードの説明を `DIFFICULTY_META.desc` に変更
- `src/lib/server/materialQuiz.ts`：`/api/generate-quiz` から呼ばれたときだけ stage・count・excludePrompts を受け取る（オンラインのグループ作成からは受け取らないので main の動きは変わらない）
- `src/lib/quizBackgroundFill.ts` → `src/lib/quizBatchGeneration.ts` に名前変更。「バトル中に裏で残りを作る」をやめ、「開始前に全部を順番に作る」`generateAllQuestions` に置き換え（混雑時のやり直しは同じ）。テストも追加
- 使わなくなったもの：`appStore.appendRoomQuestions`（削除はしていない）

### 確認
- `npm test` 65件成功、`npm run build` 成功
- Playwright（問題生成APIは偽の応答に差し替え）：鬼（1366×768）は 10問×3＋ボス10問の4回、やさしい（375×667）は2回の生成でバトル画面に入れた。問題IDの重複なし、コンソールエラー0
- 未確認：実際の Gemini での生成（APIキーなし）、オンラインのグループ作成（Firebase 設定なし）
- 気づいたこと（main 側）：スマホで資料を添付すると、レイド準備画面の右側がはみ出す（今回追加したボタンが原因ではない）

## 2026-12-11 雑魚の数を難易度ごとの問題数から自動で決める（feature/battle）

### 変更したファイル
- `src/lib/battle/progress.ts`
- `src/lib/battle/progress.test.ts`

### 変更内容
- 雑魚の数を固定値（7/8/8体）から、本体問題数（10/20/30問）で全問攻撃成功のときにちょうど終わる数に自動計算するよう変更
  - 雑魚の数 ＝ （本体問題数 − ボス体力）÷ 雑魚の体力（切り上げ）
  - 割り切れない分は最後の雑魚の体力を減らす
- 雑魚の体力（1/2/3）とボス体力（3/4/5）は変更なし
- 結果：やさしい 雑魚7体、ふつう 雑魚8体、鬼 雑魚9体（最後の1体のみ体力1）→ 最短 10/20/30 問でクリア
- 難易度の説明文（雑魚○体）は自動で新しい数になる

## 2026-12-11 バトル画面：倒した雑魚と影を消す・回答中と解説中でステージの高さを同じにする（feature/battle）

### 変更したファイル
- `src/components/three/GlbOrFallback.tsx`（雑魚の撃破演出）
- `src/components/three/BattleDungeonScene.tsx`（敵の足元の影）
- `src/app/room/[roomId]/page.tsx`
- `src/components/battle/revealSpace.ts`（新規。回答中・解説中の高さをそろえる余白の計算）
- `src/components/battle/revealSpace.test.ts`（新規）

### 変更内容
- 3Dで雑魚を倒すと小さな敵と足元の暗い影が残っていたのを直した
  - 原因：縮める処理が「0.05 に近づける」だけで0にならず、上に浮いた小さな敵が残っていた。足元の暗い円（影）は床の一部として常に出ていた
  - 雑魚は 650ms で大きさ0まで縮めて見えなくする（煙はそのまま）。足元の影も同じ時間で薄くして消す。次の雑魚・ボスでは元どおり出る
  - 2D は前から絵が消えていた（不透明度0）ので変更なし。ボスの崩壊演出・ゆるキャラは変更なし
- 回答中と解説表示中で、ステージ（敵が映るエリア）と問題パネルの高さを同じにした（解説表示中の高さ）
  - 回答中も解説の枠を見えない形で置いて高さを測り、その分の余白を問題文の下にあける（解説が短いときは解説中に余白を足す）
  - スマホ：解説中に隠すタイマー・アイテム行の高さも差し引く。選択肢は回答中も解説中と同じ低めの高さ。「Q○ / スライド」の行は回答中も「次へ」ボタンの高さをあける
  - PC：解説の右の「次へ」の列の幅を固定し、押したあとや最後の問題でも解説の折り返しが変わらないようにした。最後の問題のボタンは「何かキーで／リザルトへ」の2行
  - 高さは問題ごとの解説の長さで決まる（次の問題に進むと変わることがある）

### 確認したこと
- `npm test`（60件）と `npm run build` が通る
- Playwright（1366×768・375×667 × 3D・2D、ほかに 375×812・1280×900）：各問題で回答中と解説中のステージの高さが同じ（例：375×667 で 137.25px、1366×768 で 247.63px）。雑魚撃破後の解説中に敵本体・影が残らず、次の雑魚は影つきで出る。解説・正解・「次へ」・残り秒数が見切れずスクロールなし。プレイヤー表示・敵の名前・体力バーの重なりなし。コンソールエラーなし

### 残っている問題
- 回答中に「スライド索引ルーペ」を使うとヒントの行が増え、その問題の間だけステージが低くなる（今までどおり）
- 回答中は解説の枠を見えない形で置いているため、開発者ツールでは答えを見られる（問題データは前から画面側にある）

## 2026-12-11 バトル画面：プレイヤー表示を敵の左右へ移動・解説文の表示・WARNING の黒文字・LEVEL COMPLETE!（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
- `src/components/battle/PlayerCard.tsx`（新規。ステージの左右に置くプレイヤー表示）
- `src/components/battle/enemyStageLayout.ts`（左右のカードの位置・大きさを計算。名前・体力バー・斬撃・2Dの絵をカードの間に収める）
- `src/components/battle/enemyStageLayout.test.ts`（カードの配置のテストを追加）
- `src/components/three/battleCamera.ts`（3Dの敵の横幅を求める `enemyHalfWidthRatio3D` と、敵ごとの横の端）
- `src/app/globals.css`（階層表示のアニメーションを削除）

### 変更内容
- ボス出現の「！WARNING！」を黒文字（白いふち取り）にした。赤い帯はそのまま。帯はプレイヤー表示より上に出る
- 雑魚の階へ進んだときの中央の白い「B{n}F」をなくした（状態・タイマー・CSS も削除）。左上の「Q○ • B○F」タグはそのまま
- ボス撃破のカットインを「LEVEL COMPLETE!」に変更
- 4人のプレイヤー表示を、ステージの下の横一列から、ステージ内の敵の左右（左に2人・右に2人、上下）へ移した。パーティ列はなくし、チームHPバーだけを残した（空いた高さはステージと問題パネルへ）
  - カードは上部のタグの下からステージ下端までの帯に、縦の中央ぞろえで置く。幅はステージ幅の約20%（PC 150〜240px、スマホ 40〜96px）
  - 3D は敵の横幅（ステージの高さに比例）にかからない幅までカードを細くする。60px より狭いときは名前を出さずアバターと〇✕だけ
  - 敵の名前・体力バー・斬撃・2Dの絵は左右のカードの間に収める。ステージの最小の高さはカードが入る高さにする
  - スマホは名前だけ（状態はアバターの緑の点）。〇✕バッジはカードの内側の右端、スタンプ吹き出しはカードの上に重ねる
  - ボス撃破中にカードも隠し、ゆるキャラ登場で戻す（今までと同じタイミング）
- 解答公開後に、正解に加えて解説文（`evidence`）とページ番号を出すようにした。長い解説は折り返す。最後の問題（ボス撃破後）も同じ
  - PC は解説の右に「次へ」、スマホは「Q○ / スライド p.○」の行に「次へ」と「全員で次へ x/y・あと n秒」を置く
  - スマホの解説中は、止まっているタイマーバーも隠し、選択肢を少し低くした（正解・不正解の色分けはそのまま）

### 確認したこと
- `npm test`（56件）と `npm run build` が通る
- Playwright で 1366×768・375×667 × 3D・2D（全問に約200文字の解説を入れたテスト問題）：WARNING の文字が黒、B2F が中央に出ない、「LEVEL COMPLETE!」が出る、カードが敵・名前・バー・斬撃・タグと重ならない、解説・正解・「次へ」・残り秒数が見切れずスクロールなしで画面内に入る、ボス撃破中はカードも隠れてゆるキャラ登場で戻る。コンソールエラーなし
- 3D 375×667 ではドラゴン（翼が広い）でもカードにかからない

### 残っている問題
- 縦に長いスマホ（ステージが 260px より高い）で3Dのドラゴンを出すと、カードを最小幅（40px）まで細くしても翼の先がかかることがある
- 375×667 で解説が約230文字を超えると、選択肢の下の段が画面の外に出て、パネルごとのスクロールになる（200文字では余白 約4px）

## 2026-12-11 ボス出現の WARNING を赤い帯・流れる文字に変更（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
- `src/app/globals.css`（WARNING の文字を流すアニメーション）

### 変更内容
- ボスの階に進んだときの帯を、黄色から赤に変えた
- 帯の上を「！WARNING！」の太文字が右から左へ流れるようにした（1周1.1秒、表示は今までどおり1.6秒）
- 「⚠️ WARNING! {ボス名} 出現！」の文字はなくした
- 数値はファイル先頭の定数（`WARNING_MARQUEE_LOOP_MS`、`WARNING_MARQUEE_REPEAT`）

### 確認したこと
- `npm test`（49件）と `npm run build` が通る
- Playwright で 1366×768 と 375×667（3D）：ボス階で B○F が出ず、赤い帯の WARNING が出て1.6秒後に消える。コンソールエラーなし

### 残っている問題
- なし

## 2026-12-11 バトル演出の変更：敵の名前と体力バー・白い斬撃・被ダメージ・階層表示・ボス撃破中のUI（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
- `src/components/battle/DelayedHpBar.tsx`（新規。減った分が白く残ってから縮むHPバー）
- `src/components/battle/SlashEffect.tsx`（新規。白い斬撃）
- `src/components/three/defeatTiming.ts`（新規。ボス撃破演出のタイミング定数。three を読み込まない）
- `src/components/three/GlbOrFallback.tsx`（タイミング定数を `defeatTiming.ts` から読む）
- `src/app/globals.css`（斬撃・階層表示のアニメーション）

### 変更内容
- 上部HUD中央の「敵名＋体力の●○」をやめ、ステージ内に敵の名前（上部HUDの左右タグの間）と横長の体力バー（ステージ下部）を中央ぞろえで重ねた
- 敵の体力バーは左端固定で右から左へ縮み、減った分は白く残ってから少し遅れて縮む（チームHPバーと同じ部品）
- 攻撃が当たったら、敵に重ねて左上→右下に白い斬撃を出す（約0.4秒、3D・2D共通）。ステージ中央の「敵 -1!」は削除
- 被ダメージはステージ中央に赤い「-100」だけを出す（「反撃」の文字なし）。チームHPバー上の赤い「-N」は削除し、緑の「+N」は残した
- チームHPバーも減った分が白く残ってから縮むようにした
- 次の階へ進んだら、バナーの代わりにステージ中央に白い大きな文字で「B2F」などを約1.2秒出す。ボスの階は「B9F」などのあとに「⚠️ WARNING! … 出現！」バナーを出す
- ボス撃破演出中は、チームHP・パーティ枠・問題と選択肢（下側のパネル全体）・敵の名前と体力バーを見えなくし（場所は残す）、ゆるキャラが出た時点で戻す（3D：1.9秒、2D：0.6秒）
- 3D表示で「浄化完了：…」の名前に切り替わる時刻も、ゆるキャラが出る1.9秒にそろえた（以前は0.6秒）

### 確認したこと
- `npm test`：全42件成功
- `npm run build` が型エラーなしで通る
- Playwright（1366×768・375×667、3D・2D）で、白い斬撃、敵の体力バーが右から左へ縮む、被ダメージで赤い「-200」とチームHPの白→縮む、中央の「B2F」、ボス階で「B9F」→WARNING、ボス撃破中にUIが消えてゆるキャラ登場で戻る（ステージの高さは変わらない）ことを確認
- 未確認：実機スマホ、効果音

### 残っている問題
- ~~3D表示ではカメラの都合で敵がステージの上寄りに映るため、名前は上部HUDの行、体力バーはステージ下部に置いた~~ → 追記で解消
- ~~ボス階へ進むときは「B9F」1.2秒＋WARNING 1.6秒で約2.8秒かかる~~ → 追記で WARNING だけにした

### 追記：3Dのカメラ調整・名前と体力バーを敵のすぐ上下に・ボス階は WARNING だけ

#### 変更したファイル
- `src/components/three/battleCamera.ts`（新規。雑魚・ボスのカメラ位置と、敵がステージのどの高さに映るかの計算。three を読み込まない）
- `src/components/battle/enemyStageLayout.ts`（新規。名前・体力バー・斬撃・2Dの画像の位置をステージの大きさから決める純粋関数）と `enemyStageLayout.test.ts`（新規）
- `src/components/three/BattleDungeonScene.tsx`（カメラ）
- `src/app/room/[roomId]/page.tsx`
- `src/components/battle/DelayedHpBar.tsx` / `SlashEffect.tsx`（`style` を受け取れるようにした）

#### 変更内容
- 3Dのカメラを雑魚・ボスで分け、敵の中心の高さを見るようにした（雑魚：位置 [0, 2.25, 5.9]・注視点 y=1.02、ボス：位置 [0, 3.0, 7.65]・注視点 y=1.55。以前は両方とも [0, 2.35, 7.1] から原点を見ていた）。雑魚↔ボスの切り替えは約0.5秒でなめらかに移る。敵・床・柱のモデルは変えていない
- 雑魚もボスもステージの縦の中央付近に映る。ボス崩壊とゆるキャラのジャンプもステージ内に収まる
- 敵の名前を敵のすぐ上、体力バーをすぐ下に置いた（3D：カメラの映り方から計算、2D：画像の透明な余白を除いた絵の上端・下端に合わせる）。2Dの画像は名前とバーの間に入る大きさにした
- 名前が左右のタグ（Q/B○F、3D表示・COMBO）と同じ高さに来るときは、タグの間に入る幅にし、入らなければ文字を小さくする（下限8px、それでも入らなければ … で切る）。ステージが低いときは文字とバーを小さくし、バーがタグの高さまで上がるときはバーも短くする
- 2Dで絵がタグの行まで上がり、横幅がタグの間に入らないとき（スマホ）は、絵を少し小さくしてタグの下に入らないようにした
- 白い斬撃を敵の中心に出し、大きさも敵の高さに合わせた
- ボスの階へ進むときは「B{n}F」を出さず、WARNING バナーだけをすぐ出す（雑魚の階は今までどおり中央に白い「B{n}F」）

#### 確認したこと
- `npm test`：全49件成功（追加7件）
- `npm run build` が型エラーなしで通る
- Playwright（1366×768・375×667・375×560、3D・2D）：名前が敵のすぐ上・バーがすぐ下で、タグと重ならない（解説表示中にステージが縮んだときも含む）／斬撃が敵の中心に出る／雑魚の階は「B2F」、ボス階は B○F が出ず WARNING だけ／ボス崩壊とゆるキャラのジャンプが画面内／コンソールエラーなし
- 未確認：ゴーレム以外のボス（ドラゴン・スライム・ゴースト）の実画面（計算とテストのみ）、実機スマホ

## 2026-12-11 バトルルールv2：体力制・HP0敗北・回復・裏で問題生成（feature/battle）

### 変更したファイル
- `src/lib/battle/rules.ts` / `progress.ts` / `questionQueue.ts` / `advance.ts` / `result.ts`（新規。ロジックを純粋関数に切り出し）と、それぞれの `*.test.ts`（新規）
- `src/app/room/[roomId]/page.tsx`
- `src/components/three/MobDefeatSmoke.tsx`（新規）
- `src/components/three/GlbOrFallback.tsx`
- `src/components/three/BattleDungeonScene.tsx`
- `src/lib/geminiQuiz.ts`
- `src/app/api/generate-quiz/route.ts`
- `src/lib/quizBackgroundFill.ts`（新規）と `quizBackgroundFill.test.ts`（新規）
- `src/app/raid/page.tsx`（作成直後のルームカードの表示）
- `src/lib/appStore.tsx`（`appendRoomQuestions` を追加）
- `src/data/mockData.ts`
- `claude.md`
- `package.json`（`test` スクリプト、`engines` で Node 22.18 以上を指定）、`tsconfig.json`（`allowImportingTsExtensions`）
- 仕様：`docs/superpowers/specs/2026-12-11-battle-rules-v2.md`

### 変更内容
- 攻撃のルール：正解者が参加人数の半分（切り上げ、最低2人。1人プレイは1人）以上なら敵の体力を1減らす
- 届かないとき：1人以上正解で味方に100ダメージ、誰も正解しない（時間切れ含む）と200ダメージ。シールド中は半分
- 回復：全員正解で+100、制限時間の1/3以内に正解した人がいれば+50（1問1回）。味方HPの上限は1000、下限なし。HP0で敗北
- シールドは被ダメージを受けた問題で消費される（ダメージのない問題では残る）
- 旧クリティカル（コンボ倍率）はやめて、コンボは表示だけにした
- 敵と階層：難易度ごとに階層設定（やさしい／ふつう／鬼）。1階に雑魚1体、全部倒すとボス。雑魚撃破時に白い煙の演出を追加
- 出題：ボスを倒すかHP0になるまで出し続ける。予備もなくなったら間違えた問題を再出題
- 次の問題へ進む条件：全員が「次へ」／1人が押して10秒／解説から30秒（残り秒数を表示）。ボス撃破後は撃破演出→最後の解説→タップでリザルト
- リザルト：ランクは正答率のみで決める（敗北は「落単」）。獲得ポイントに最大コンボ×10Ptを加算
- 3D表示を最初から標準にした（2D切替は残してある）
- クイズ生成を段階（雑魚／ボス）・問題数・除外する問題文を指定できるようにした
- 最初の10問でバトルを始め、残りはバトル中に裏で順番に生成して追加する
- 裏の生成は、混雑（429）や一時エラー（503・504）、通信エラー・時間切れのとき、同じバッチを最大2回やり直す（`Retry-After` の秒数、無ければ12秒待つ）。問題生成APIの回数制限は1分あたり6回→12回に上げた
- NPC仲間の不正解が正解と同じ選択肢になることがあったのを直した
- 3D／2D切替ボタンを押したあとフォーカスを外し、Enterで表示が切り替わらないようにした
- NPC仲間の正解率を難易度ごとに変えた（やさしい70%／ふつう60%／鬼50%）。鬼で自分が全問不正解なら味方HP0（落単）まで届く
- NPC仲間の回答時間を制限時間の20〜80%に散らした。自分が答えたあと一斉に埋める分も、記録する時間は自分より早くしない
- raid画面の作成直後のルームカードを「ボス体力 N」「10問＋残りはバトル中に生成」の表示にした
- 除外する問題文から `<` と `>` をすべて取り除くようにした（入れ子のタグ対策）
- `npm test` を追加（Node標準のテストランナー。新しいパッケージは入れていない）

### 確認したこと
- `npm test`：全テスト成功（ルール・階層・出題順・次へ条件・リザルト）
- `npm run build` が型エラーなしで通る
- Playwright で、テスト用に用意したルームを使って手動確認（体力制の進行、雑魚の煙演出、次の雑魚の表示など。画面に出た範囲）
- Playwright で、鬼難易度・NPCは本物の乱数・自分は全問不正解 → 23問目で味方HP0になり「落単」のリザルトになることを確認。NPCの回答時間が15秒中3〜12秒に収まることも確認
- 未確認：Gemini での実際の問題生成、裏での追加生成とやり直し（APIキーがなく、実際のAPIでは動かしていない）
- 未確認：スマホのタッチ操作、効果音

### 残っている問題
- `room/[roomId]/page.tsx` が約1480行と大きい（`src/components/battle/` への分割は未着手）
- 裏で問題を生成している途中でページを再読み込みすると、残りの生成は止まる
- 裏の生成は1バッチがやり直しても失敗すると以降のバッチを送らない（足りないときは別の段階の問題や間違えた問題で埋める）
- 3D表示のボス撃破待ちが3.8秒で、「1演出2秒以内」の目安を超えている（前回から了承済み）
- シールドを回答直後の約0.9秒以内に使うと、次のターンから効く
- 画面を閉じるとき、一部のタイマーが止まらない
- ボス撃破後のリザルトへはキー／ボタンのみ（画面のどこでもタップは未対応）
- `claude.md` の確認方法に書かれていた `demo-db01` のルームは存在しない（今回直した）

## 2026-12-10 3D表示のボス撃破演出：ブロックが崩れてゆるキャラが登場（feature/battle）

### 変更したファイル
- `src/components/three/BossDefeatCrumble.tsx`（新規）
- `src/components/three/GlbOrFallback.tsx`
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 3D表示でボスを倒したとき、次の順に演出するようにした
  - 0〜0.75秒：ボスがガタガタ震えて白く点滅
  - 0.75秒〜：ボスの箱を小さなキューブに分け、上から順にぼろぼろ崩れ落ちる（床で跳ねて縮んで消える）
  - 1.9秒〜：ゆるキャラがポンッと弾んで登場（光の粒とリング付き）
- 破片はボスの見た目から自動で作るので、4種類のボスすべてで動く（InstancedMesh で一括描画）
- 3D表示のときだけ、撃破からリザルトまでを 1.9秒 → 3.8秒 に延長（`DEFEAT_TO_RESULT_3D_MS`）。2D表示は1.9秒のまま
- 演出のタイミングは `GlbOrFallback.tsx` 先頭の `DEFEAT_CRUMBLE_AT_MS` / `DEFEAT_CHIBI_AT_MS` で調整できる

### 確認したこと
- `npm run build` が型エラーなしで通る
- テストページで、ドラゴン・スライム・ゴーレムの崩壊→ゆるキャラ登場をスクリーンショットで確認

### 残っている問題
- 演出が約3.5秒あり、「1演出2秒以内」の目安を超えている（了承済みで延長）
- 雑魚問題の途中で撃破した場合は、この演出は出ない（従来どおり回りながら縮む）
- ゆるキャラのジャンプが大きく、跳ねたときに頭が画面上端にかかることがある

## 2026-12-07 不正解バッジの×を白に変更（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 回答公開時に仲間カードに出る不正解の×を、赤い絵文字「❌」から白い×アイコンに変えた（赤い丸の背景に埋もれていたため）

### 確認したこと
- `npm run build` が型エラーなしで通る
- 1366×768 / 375×667 で、×が白く見える

## 2026-12-07 解説表示中に下段の選択肢が見切れる問題を修正、文言と絵文字の削除（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 解説表示中に下段の選択肢が見切れる問題を修正
  - 正解の解説と「次へ」ボタンを1行に並べ、行を1つ減らした（準備人数は「全員で次へ 3/4」とボタンの下に小さく出す）
  - 画面が低いとき、ステージ（敵の表示エリア）がもっと縮めるようにした（最小 PC 80px／スマホ 64px）
  - スマホでは解説表示中だけ、アイテム・エモート・残り時間の行を隠す（解説中はアイテムを使えないため）
  - スマホの選択肢と余白を少し詰めた
  - それでも入らない場合は、切れずにパネル内でスクロールできるようにした
- ダメージ表示の「味方援護」の文字を削除（数値だけ）
- 敵HPバーの名前の前の絵文字を削除（雑魚・ボス・浄化後）

### 確認したこと
- `npm run build` が型エラーなしで通る
- 解説表示中に、一番下の選択肢がパネル内に収まる
  - 1280×720 / 1366×768 / 1440×700 / 1920×1080 / 1200×600 / 390×844 / 375×667

### 残っている問題
- スマホ（375×667）では解説表示中、ステージがかなり小さくなり、ダメージ数値が敵名に重なる

## 2026-12-07 解答解説のあと、全員が「次へ」を押すまで次の問題に進まないように変更（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 解答解説を出したあと、1.7秒で自動的に次の問題へ進む動きをやめた
- 全員が「次へ」を押したら、次の問題（最後の問題ならボス撃破演出かリザルト）に進む
  - 自分：何かキーを押す。または解説の下の「次へ」ボタンを押す（スマホはタップ）
  - NPC仲間：1.5〜4秒ほどで自動的に押す
  - 解説が出てから0.8秒間のキー入力は無視する（回答のキーで誤って進まないように）
- 解説の下に「全員が押すと次へ進みます（準備OK 3/4人）」を表示する
- パーティ枠に、押した人は「準備OK」、まだの人は「解説を確認中…」と出す（スマホは緑の点）
- 待ち時間などの数値はファイル先頭に定数でまとめた（`REVEAL_READY_GUARD_MS` など）

### 確認したこと
- `npm run build` が型エラーなしで通る
- NPC 3人が押しても、自分が押すまでは次の問題に進まない（1366×768 / 375×667）
- PCはキー、スマホは「次へ」ボタンで次の問題に進む
- 最後まで進めるとリザルトが出る。コンソールエラーなし

### 残っている問題
- 今はNPCしかいないので「全員」は自分1人とNPC3人。複数人で遊ぶには、各プレイヤーの「次へ」をFirestoreなどで同期する必要がある
- スマホでは解説と「次へ」の行が増えるぶん、選択肢の下の段が画面からはみ出す

## 2026-12-07 ダメージ表示の背景をなくし、色で区別（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- ダメージ表示（「-921!」「味方援護 -801」「反撃 -280!」）の背景と枠をなくし、黒い縁取りの文字だけにした
  - 敵に与えたダメージ：白文字
  - チームが受けたダメージ：赤文字
- 「味方援護」のとき（自分は不正解・仲間が正解）は、チームもダメージを受けている。その数値を味方HPゲージの上に赤文字で出すようにした
- スマホでダメージ表示が2行に折り返さないようにした

### 確認したこと
- `npm run build` が型エラーなしで通る
- 1366×768 / 375×667 で、正解時（白）と味方援護時（白＋ゲージ上の赤）を確認した
- 「反撃」（全員不正解）は、仲間のNPCが高い確率で正解するため画面では確認できていない（色の指定のみ変更）

## 2026-12-07 味方HPの数値をゲージに重ね、エモートをアイテムの右へ移動（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 味方HPの数値（820/1000）を、ゲージの上（右端）に重ねて表示した。ゲージを少し太くした
- エモートボタン（ナイス!／いくぞ!／どんまい!）を、パーティ枠の右からアイテムボタンの右に移した
  - パーティ枠は横幅いっぱいに広がった
- 1行に収まるように、次のように調整した
  - スマホ：ボタンのすき間を詰め、タイマーの「残り」の文字を省いた
  - タブレット：アイテム名は幅1024px以上のときだけ表示する

### 確認したこと
- `npm run build` が型エラーなしで通る
- 1366×768 / 768×1024 / 375×667 で、アイテム・エモート・残り時間が1行に収まる

## 2026-12-07 味方HPをパーティの上に、ゲージ表示に変更（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 上部HUDの「TEAM HP」タグを削除した
- パーティ枠の上に、味方HPゲージを追加した
  - 左にハートのアイコン、横長のピンク〜紫のゲージ、右端に「820/1000」の数値
  - HPが減るとゲージが縮む
- 最大HPの `1000` を定数 `TEAM_MAX_HP` にまとめた（初期値・再挑戦時のリセット・ゲージの計算）

### 確認したこと
- `npm run build` が型エラーなしで通る
- 1366×768 / 375×667 で、ダメージを受けるとゲージと数値が減る

### 残っている問題
- スマホではゲージのぶん（約24px）、ステージがさらに狭くなる
- スマホで「味方援護 -801」の表示が2行に折り返して大きくなる（変更前から同じ）

## 2026-12-07 不要な文言の削除と、敵HPバーの縦位置調整（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 次の文言を削除した
  - 「雑魚戦」：BATTLEタグは「BATTLE 1/5」だけにした。ボス戦では「• BOSS」が付く
  - 「配下モンスター」：モンスターの上のバッジ
  - 「雑魚敵：」：敵HPバーの名前の前
- 左のタグ（BATTLE・TEAM HP）、敵HPバー、右のタグ（表示切替・COMBO）を1行に並べ、敵HPバーの縦位置をTEAM HPにそろえた
- スマホは中央の幅が狭いため、次のようにした
  - 左右のタグは縦2段にした
  - 敵HPバーのHP数値は省いた（名前とゲージだけ）

### 確認したこと
- `npm run build` が型エラーなしで通る
- 1366×768 / 768×1024 / 375×667 で重なりなし

### 残っている問題
- スマホでは長い敵名が途中で「…」になる

## 2026-12-07 敵HPバーをステージの上に移動（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 敵HPバー（敵の名前・HP数値・ゲージ）を、ステージの下から上に移した
  - PC・タブレット：左上のBATTLE/TEAM HPタグと、右上の表示切替/COMBOの下に置く
  - スマホ：ステージの一番上に置く。左右のタグはステージの下に移した（画面が狭く、上にまとめると重なるため）
- モンスターの表示位置を、HPバーの位置に合わせて調整した

### 確認したこと
- `npm run build` が型エラーなしで通る
- 1366×768 / 768×1024 / 375×667 で、HPバーとタグが重ならない

### 残っている問題
- スマホではステージの高さが約125pxしかなく、モンスターがほとんど見えない（移動前から同じ）
- スマホで約83pxの空白スクロールが残っている（`layout.tsx` の `<main>` が原因。前回から未対応）

## 2026-12-07 バトル画面の見た目整理を取り消し、敵HPバーの変更だけ残す（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`
- `src/app/globals.css`、`src/lib/bossAssets.ts`（前の状態に戻した）
- `src/components/battle/`（追加した `BattleMenu.tsx`・`PartyIcon.tsx` を削除）

### 変更内容
- 直前の「AIっぽさを減らす見た目の整理」は、敵HPバー以外すべて元に戻した
- 敵HPバーは元の位置のまま、次の3点だけ変えた
  - バーを黄色系から赤に
  - 減った分を白く残してから縮むようにした（前は薄い黄色）
  - 枠の金色とHP数値の黄色をやめた

### 確認したこと
- `npm run build` が型エラーなしで通る
- 画面で敵HPバーの表示を確認した

## 2026-12-07 バトル画面の「AIっぽさ」を減らす見た目の整理（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`（バトル画面の表示を作り直し）
- `src/components/battle/BattleMenu.tsx`（新規：バトル中メニュー）
- `src/components/battle/PartyIcon.tsx`（新規：仲間アイコン）
- `src/lib/bossAssets.ts`（`getMobAsset()` を追加）
- `src/app/globals.css`（バトル用クラス `battle-btn` / `battle-cmd` / `battle-dialog` と色の変数を追加）

### 変更内容
- 見た目を種類ごとに分けた
  - 押せるもの（選択肢・アイテム・リアクション・メニュー）だけ枠と背景を付けた
  - チームHP・コンボは枠なしで「ラベル小・数字大」にした
  - 進行状況（1/5 雑魚戦）は左上に小さく置いた
- 絵文字をなくした
  - 仲間アイコンは線画アイコン（剣・杖・盾・学帽）に変えた
  - リアクションは文字だけ（ナイス／いくぞ／どんまい）
  - カットイン・リザルトの見出しの絵文字も外した
- 敵の絵と名前を合わせた
  - 雑魚戦は名前から種族を判定し、その種族の画像を出す（例：非正規スライム → スライム）
  - ボスと同じ種族のときは色を変えて別の個体に見せる
  - ボスは前の約2倍の大きさにした
  - 背景は暗めにしてモンスターを目立たせた
- 選択肢はRPGのコマンド窓風に変えた
  - 4つとも同じ茶色。ホバーで金の枠と▶、選ぶと金色になる
  - 回答公開では、正解を金、自分が選んだ誤答を赤で表示する
- 残り時間はバー1本にまとめ、秒数をバーの上に重ねた
- 問題文を大きくした。バトル画面の高さは最大46%にした
- 「数字キーでも選べます」は1問目だけに出す
- バトル中はヘッダーを隠し、全画面にした
  - 表示切替（2D/3D）・効果音・ホームへ戻るはメニュー（`<dialog>`）にまとめた
  - これでスマホの約83pxの空白スクロール（前回の残課題）もなくなった
- 敵HPバーを赤にした。減った分を白く残してから縮む
- 太字は問題文と数字だけにした。数字はすべて `tabular-nums` でそろえた
- 回答公開時に、仲間カードへ「正解 ○ダメ / ○連続」または「不正解」を出す（スマホは +ダメージ か ×）
- 色はベース（茶）・強調（金）・危険（赤）の3色に絞った
- 回答公開中はタイマーを止めて表示する（前は満タンに戻っていた）

### 確認したこと
- `npm run build` が型エラーなしで通る
- 1366×768 / 1920×1080 / 375×667 で画面内に収まる（回答公開時も）
- メニューの開閉、Escで閉じる
- 最後まで進めるとリザルトが出て、ヘッダーが戻る。コンソールエラーなし

### 残っている問題
- 背景（描き込みのあるダンジョン絵）とモンスター（ボクセル調）の絵柄の違いは、画像を作り直さないと解決しない。今回は背景を暗くしてなじませただけ
- 雑魚専用の画像がないため、他のボスの画像を流用している（スライムの雑魚に王冠が付いている）
- 3D表示に切り替えたときの見え方は未確認

## 2026-12-07 バトル画面をスクロールなしの1画面レイアウトに変更（feature/battle）

### 変更したファイル
- `src/app/room/[roomId]/page.tsx`

### 変更内容
- 画面全体の高さを「画面の高さ − ナビバーの高さ」に固定
  - ナビバーはスマホで折り返して高くなるため、実際の高さを測って合わせる
- ステージ（敵の表示エリア）の高さを固定値から可変に変更
  - 敵の画像もその高さに合わせて縮む
- パーティ欄・タイマー・問題文・選択肢のすき間を詰めた
- スマホのときだけ
  - 選択肢を2×2の並びに
  - パーティ欄はアバターのみ（回答した人には緑の点）
  - スタンプは絵文字だけ、アイテムはアイコンと個数だけ
  - 「キー1〜4でも回答可」の表示を隠した

### 確認したこと
- 次のサイズで画面内に収まる
  - 1920×1080 / 1366×768 / 1280×720
  - 390×844（iPhone 14 相当）/ 375×667（iPhone SE 相当）
- 1280×720・375×667 で、回答後に正解の解説が出ても収まる
- `npm run build` が型エラーなしで通る

### 残っている問題
- スマホで約83pxの空白スクロールが残る
  - 原因：`src/app/layout.tsx` の `<main>` の `min-h-[calc(100vh-58px)]`（ナビバー58px前提。スマホでは141px）
  - 共通ファイルで担当範囲外のため未修正（対応するか相談中）
- 3D表示に切り替えたときの見え方は未確認
