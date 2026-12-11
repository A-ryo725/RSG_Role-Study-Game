# ③ ルーム・同期・基盤の実装

作業ブランチ: `feature/room-sync-foundation`

このメモは基盤追加時点の記録。後続の `feature/firebase-auth` では認証画面との接続を実装済み。
現在の認証の状態・確認手順は [Firebase認証](firebase-auth.md) を参照する。

## 今回の要件と完成条件

目的は、既存の画面を維持しながら、今後のオンライン認証・同期で共用できる接続口を作ること。
担当範囲全体の完成ではなく、初回の基盤追加に限定する。

- 必要な機能: Firebase設定の読み込み、Auth/Firestoreの取得、開発中の二重初期化防止、Emulatorの接続設定、Firestoreの初期アクセス制御。
- 制約: Firebaseプロジェクトの実設定は未提供。既存デモの認証や保存方法を今回変更しない。外部環境へデプロイしない。
- 完成条件: 型チェックと本番ビルドを通す。環境変数未設定でも既存デモがビルドできる。ルールの確認手順と、未検証事項を記録する。

## 設計の理由

Firebase Web SDKは、設計メモで指定されたAuthとFirestoreをブラウザから利用するために採用する。
画面ごとに初期化すると設定や接続が分散するため、共通関数に集約する。
モジュール読込時に即座に初期化する方法もあるが、今回は設定のないデモ環境を維持するため、関数を呼んだ時点で初期化する。
この方法は画面への変更が小さい一方、接続関数を用意しただけでは実際のログインや同期は動かない。

データの流れは、今後追加する画面の処理 → `getFirebaseClient()` → Authで本人確認 → Firestoreへのアクセス → セキュリティルールの判定となる。
独自APIサーバーを間に置く選択肢もあるが、現段階では接続口のみを作り、得点確定などサーバーが必要な処理の構成は次段階で合意する。

## 今回の変更

- `src/lib/firebase/client.ts`: Firebase Auth / Firestoreの接続口。設定を読み、必要なときに一度だけ初期化する。
- `firestore.rules`: 認証済み本人の `/users/{uid}` に限り、1〜16文字の `nickname` を保存できる。得点・HP・正解の保存やルームアクセスはまだ許可しない。
- `firebase.json`: FirestoreルールとローカルEmulatorの設定。
- `.env.local.example`: 接続設定のひな形。

既存の `appStore.tsx` / `AuthGate.tsx` はまだFirebaseに接続していない。
現時点のログイン、QR、バトルは従来のブラウザ内デモ。環境変数を設定するだけでは複数端末の同期は始まらない。

## コードの読み方

1. `config` はFirebaseのWebアプリ設定を読む。`NEXT_PUBLIC_` の値はブラウザに公開されるため、管理者の秘密鍵やGemini APIキーは入れない。
2. `isFirebaseConfigured` は必須4項目がそろっているかを調べる。未設定時に自動で初期化しないため、既存デモを維持できる。
3. `getFirebaseClient()` は `{ auth, db }` を返す。画面で今後追加するログイン処理や購読処理は、この関数を通して同じ接続を使う。
4. Firestoreルールの `request.auth.uid` はFirebase Authが発行するユーザーID。現在のモックの `profile.uid` は代わりに使えない。

## 自分の目で確認する手順

### 既存デモが動くこと

1. Node.jsとnpmが使えるターミナルで `npm ci` を実行する。
2. `npm run dev` を実行し、`http://localhost:3000` を開く。
3. ゲストで開始し、レイド準備・QR表示・バトル・牧場を開く。
4. `.env.local` がなくても従来どおり画面が動くことを確認する。これはFirebase接続の確認ではない。

### ルールを目視確認する

Firebase Consoleで専用の開発プロジェクトとWebアプリを作成し、Authenticationの匿名認証・メール/パスワード認証を有効にする。Firestoreを作成する。
Firebaseの設定値を `.env.local.example` からコピーした `.env.local` に記入する。開発サーバーは設定変更後に再起動する。

開発プロジェクトのFirestore Rulesエディタへ `firestore.rules` の内容を貼り、Rules Playgroundで次を確認する。
公開前にシミュレーションできる。既存プロジェクトのルールを上書きしないこと。

| 操作 | パス / 条件 | 期待結果 |
|---|---|---|
| get | `/users/alice`、認証UID `alice` | 許可 |
| get | `/users/alice`、認証UID `bob` または未認証 | 拒否 |
| create | `/users/alice`、UID `alice`、`{"nickname":"テスト隊員"}` | 許可 |
| create | 同条件で `nickname` が空文字・17文字・数値 | 拒否 |
| update | `/users/alice`、UID `alice`、`score` フィールドを追加 | 拒否 |
| get / create | `/rooms/test` | 拒否（ルーム機能は未実装） |

接続口そのものの疎通とEmulatorルール検証は、次のAuth実装で画面から呼び出せるようになってから行う。
EmulatorはFirebase CLIとJavaが別途必要。`firebase emulators:start --project demo-slide-raid` で起動し、
`.env.local` は `projectId=demo-slide-raid`、残り3項目はダミー文字列、`NEXT_PUBLIC_FIREBASE_USE_EMULATORS=true` にする。
ブラウザは `localhost` で開く。Emulator UIは `http://127.0.0.1:4000`。

## 続ける実装順（提案・未合意）

1. Auth: メール/パスワードの新規登録とログイン、匿名認証、匿名から正式アカウントへの引き継ぎ、エラー表示。
2. ルーム: 作成、招待リンク・既存QRとの接続、参加者一覧、存在しないルームのエラー。
3. Firestore同期: 参加者と回答を `onSnapshot` で購読し、画面離脱時に購読解除。
4. ターン進行: 全員回答または締切 → 一度だけ集計 → 結果表示 → 次の問題。参加者の途中退出も扱う。
5. 計算: 正解数・回答時間によるダメージ/クリティカル、人数・難易度によるHP。
6. Vercel: 開発/本番の環境変数、認証ドメイン、ルールの検証・公開と端末2台での確認。

全員回答の判定・ダメージ・得点は信頼できるサーバー側で確定する方式を提案する。問題文と正解は別の保存先にし、回答締切前に正解を配信しない。
現在の `QuizQuestion` は `correctIndex` を含むため、そのまま参加者へ配信する設計にはしない。
メール/パスワード認証を採用する場合、現在の「ニックネーム＋合言葉」は「メール＋パスワード、表示用ニックネーム」に変更が必要。
Googleログインと匿名認証を組み合わせる選択肢もある。メール方式はプロバイダのアカウントが不要だが、パスワードやメール入力の画面が必要になる。
Google方式はパスワード管理を委ねられる一方、Googleアカウントと外部ログイン画面への遷移が必要になる。次のAuth実装前に方式を合意する。

## 次回の依頼例

「`feature/room-sync-foundation` でAuthを実装してください。メール/パスワードと匿名認証、ゲスト引き継ぎまで対応し、既存画面の見た目を保ってください。Firebase未設定時はデモを維持し、コードの解説と目視確認手順もお願いします。」

担当範囲全体の指示としては元の依頼で十分。各段階の対象を明示すると、他メンバーとの変更の重なりを抑えやすい。

## 検証記録

2026-12-10、Windows、Node.js 22.21.0 / npm 10.9.4 / Next.js 15.5.29 / Firebase 12.19.0で確認。
Node.js/npmは作業用の一時フォルダで実行し、システムの設定は変更していない。
FirebaseはNode.js 22で利用できる12.19.0に固定し、依存関係は `package-lock.json` に記録した。

| 確認 | 結果 |
|---|---|
| `tsc --noEmit` | 成功（プロジェクト全体の型検査） |
| `next build`（`npm run build` と同じ実行先） | 成功（Firebaseの環境変数未設定） |
| `git diff --check` | 成功 |
| 設定JSONの構文 | パース成功 |
| 画面をブラウザで操作 | 未実施 |
| Firebase実接続・Emulator・ルールの許可/拒否 | 未実施 |
| 複数端末の同期・性能測定 | 未実施（同期機能は未実装） |

最初のビルドは既存のGoogle Fonts取得が通信制限で失敗し、通信を許可した再実行で成功した。
再現時は `npm ci` → `npx tsc --noEmit` → `npm run build` を使う。ビルドにはGoogle Fontsへの通信が必要。
ビルド成功は実際のFirebase接続やルールの安全性を証明するものではない。上記の目視確認を別途行う。

参考: [Firebase Webセットアップ](https://firebase.google.com/docs/web/setup)、[Firestoreルールのフィールド制限](https://firebase.google.com/docs/firestore/security/rules-fields)。
