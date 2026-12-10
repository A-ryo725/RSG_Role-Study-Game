# 協力ルーム：作成・招待参加・参加者同期

担当③、ブランチ `feature/room-lobby`。この段階はロビーまで。問題登録・開始・回答・HP計算・報酬・退出は次工程で、既存のレイドのデモとは独立している。

## 要件と完成条件

Firebase認証済みの利用者（匿名を含む）がルームを作り、リンク・QRで参加できる。参加者一覧が複数端末で更新される。非参加者がデータを読めず、クライアントから参加者・HP等を書けないことを拒否テストで確認する。

- 最大8人、ルームと招待の有効期限24時間。
- 作成はUIDごとに1時間5回、参加試行はUIDごとに1分30回。最初の操作からの固定窓で期限が来るとリセット。失敗した招待試行も数える。429はRetry-After秒を返す。
- 同じUIDで再参加しても一人として扱う。画面を閉じても参加枠を維持する。退出・ホスト移譲・招待の再発行は未実装。
- メール・Google実名は参加者情報へ自動転記せず、ゲーム内表示名を使う。

## データの流れと権限

1. ナビの「協力ルーム」で講義名を入力し、作成する。
2. Web AuthのIDトークンをAuthorizationヘッダーに付け、Next.js APIへ送る。
3. Admin SDKでIDトークンを検証（失効・ユーザー無効化も確認）。UIDは本文から受け取らない。
4. Firestoreの永続カウンターで頻度制限を確認し、ルーム・ホストメンバー・招待ハッシュを一括作成する。
5. 招待参加では招待ハッシュ・期限・ロビー状態・定員を確認。同時参加の人数更新はトランザクションで直列化する。
6. 参加成功後、ルームとmembersをonSnapshotで購読。画面離脱・ログインUID変更時に解除する。

| 保存先 | 内容 | クライアント権限 |
|---|---|---|
| rooms/{id} | 講義名・ホストUID・人数・状態・期限 | 有効期間内の参加者だけget可。list・write不可 |
| rooms/{id}/members/{uid} | 表示名・参加時刻 | 同じルームの参加者だけread可。write不可 |
| roomSecrets/{id} | 招待トークンのSHA-256 | 全クライアント拒否 |
| roomApiLimits/{uidのハッシュと操作名} | 操作回数とリセット期限 | 全クライアント拒否 |

ルームIDは128bit、招待トークンは256bitの乱数。DBにはハッシュだけを保存する。URLの`#invite=...`部分を使うため、招待トークンは通常のページ要求・アクセスログ・Refererへ送られない。参加APIにはJSON本文として送る。ブラウザ履歴やクリップボードには残るので、公開の場所に貼らない。トークンの所持者は参加・再共有できる。APIやプロキシに本文・Authorizationのログを追加しない。

招待URLを失った既存メンバーはルームURLだけでも復帰できるが、DBから招待の実値を復元する機能はない。作成応答を受け取れなかった場合の作成再送は別ルームになる（作成操作の厳密な冪等化は未対応）。

Admin SDKはFirestoreルールを経由しない。APIの入力検証と認可、クライアント用ルールの両方が必要。本文は実際に読み込んだバイト数で4096までに制限し、想定外のフィールドを拒否する。SDK内部の例外・秘密鍵・IDトークンを応答やログへ出さない。頻度制限はインスタンスをまたぐが、認証前の大量アクセスや大量の別UID作成を防ぐ全体の費用上限ではない。

## ファイルの役割

- `src/lib/server/firebaseAdmin.ts`：サーバー専用初期化。実環境とEmulatorを取り違えない。
- `src/lib/server/roomApi.ts`：Origin・IDトークン・本文サイズの検査、一般エラーへの変換。
- `src/lib/server/roomService.ts`：永続頻度制限、作成と参加のトランザクション。
- `src/lib/firebase/rooms.ts`：ブラウザの認証付きAPI呼び出しと購読解除。
- `src/app/lobby/`：作成・招待入力・集合・招待QRの画面。
- `firestore.rules`：参加者だけの閲覧、直接書き込みと非公開領域の拒否。
- `tests/room-lobby.test.ts`：実トークンのEmulator検証、同時参加、REST経由のルール検証。

## 実Firebaseで使う準備

認証用Web設定だけではAdmin SDKは動かない。`.env.local.example`の追加3項目を、自分の`.env.local`またはVercelの対象環境へ設定する。

- `FIREBASE_ADMIN_PROJECT_ID`：Web設定と同じプロジェクトID。
- `FIREBASE_ADMIN_CLIENT_EMAIL`：サービスアカウントのメール。
- `FIREBASE_ADMIN_PRIVATE_KEY`：その秘密鍵。改行を`\n`とした形式にも対応。NEXT_PUBLICを付けない。チャット・Git・クライアントコードへ貼らない。

Firestoreを有効化する。サービスアカウントは対象プロジェクトのFirestore読み書きとAuthのユーザー参照に必要な最小権限を付け、Owner等の広い権限を避ける。鍵の作成・配布・失効は管理者と確認して行う。この実装作業では鍵の発行、実ルールの配置、本番設定変更は行わない。

ルールのEmulator検証後、対象プロジェクトを明示して配置する。配置は既存ルールへ影響するため別工程で確認する。未配置の場合、ロビーの読み取りは拒否される。

サーバーのEmulator環境変数は本番では設定しない。実環境とEmulatorの片方だけを使う構成も拒否する。ローカルEmulatorはdemo-プロジェクト、Auth 127.0.0.1:9099、Firestore 127.0.0.1:8080の組み合わせだけを許可する。

## 再現テスト

Node 24系、npm、Java 21を用意し、`npm ci`後に実行する。テストは.env.localを読み込まず、固定のdemoプロジェクト以外を拒否する。

```powershell
npm run typecheck
npm run test:rooms:emulator
npm run test:auth:emulator
npm run build
```

ブラウザでは通常ウィンドウと別のブラウザ／プライベートウィンドウを使って別UIDにする。同じブラウザの別タブは同じログインを共有するため、二人のテストにはならない。

1. 一人目が作成し、招待リンクをコピーする。
2. 二人目がログイン（匿名でも可）してリンクを開く。両画面に二人が現れる。
3. 再読み込み後も二人のままで、同じUIDを二重に数えない。
4. 未参加の三人目は招待情報を除いたURLで参加できない。
5. ログアウト時に一覧が残らず、元の認証画面へ戻る。
6. 期限切れ・満員時にデモへ置き換えず、日本語で理由を表示する。

## 今回の検証記録

2026-12-10、Windows / Node 24.24.0 / npm 10.9.4 / Firebase 13.5.0 / Admin SDK 14.6.0 / CLI 15.39.0 / Java 21。

| 確認 | 結果 |
|---|---|
| npm run typecheck | 成功 |
| npm run test:rooms:emulator | 12件成功（未認証・偽トークン・招待・同時参加・定員・期限・本文制限・UID頻度制限・Firestoreルール・実SDKのonSnapshot） |
| npm run test:auth:emulator | 既存8件成功 |
| npm run build | 成功。/lobbyと2つのAPIを含む。最初は既存のGoogle Fonts取得処理で失敗、コード変更なしの再実行で成功 |
| npm audit | アプリ依存0件。CLIの全依存の監査ではない |
| クライアントJSの管理SDK・環境変数名検査 | .next/staticにfirebase-admin・管理秘密鍵/メールの設定名なし。実管理秘密鍵は未設定 |
| ブラウザ2ユーザーの目視確認 | 未実施 |
| 実Admin資格情報・Firestoreルール配置 | 未実施。利用者の既存.env.localは変更していない |

ルームテストは約15秒。実サービスの負荷・遅延評価ではない。EmulatorにおけるAPIと実クライアントSDKの購読検証は、スマホでQRを読む操作やブラウザ表示の検証とは区別する。

## 残る制約

ルーム一覧・履歴・自動削除・退出は未対応。期限切れドキュメントは残るため、運用開始前に保持期間・削除方法を決める。ローカルのlocalhostを含む招待URLは別のスマホから直接開けない。2台での確認には両端末から到達できる配置先とFirebase認証ドメイン設定が必要。

既存のAI API認証、バトルの同期、正解の非公開化接続、全体の費用上限、本番の設定確認は未完了。安全チェック20項目すべての合格を意味しない。

参考：[IDトークン検証](https://firebase.google.com/docs/auth/admin/verify-id-tokens)、[トランザクション](https://firebase.google.com/docs/firestore/manage-data/transactions)、[ルールのEmulator検証](https://firebase.google.com/docs/firestore/security/test-rules-emulator)。
