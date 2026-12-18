<div align="center">

<img src="docs/images/app-icon.png" width="250" alt="RSG Role-Study-Game のアプリアイコン">

# RSG Role-Study-Game

**講義資料を入れるだけで、AIがクイズとボスを用意する。**

仲間と答えて「単位ボス」を倒す、協力型のテスト勉強RPG。<br>

公開URL: https://rsg-role-study-game.vercel.app/ <br>
デモ動画: 準備中

</div>

## 目次

- [製品概要](#製品概要)
  - [背景](#背景)
  - [既存サービス](#既存サービス)
  - [製品説明](#製品説明)
  - [画面・機能](#画面機能)
  - [特長](#特長)
  - [解決できること](#解決できること)
  - [今後の展望](#今後の展望)
  - [注力したこと](#注力したこと)
- [開発技術](#開発技術)
  - [活用した技術](#活用した技術)
  - [独自技術](#独自技術)
  - [システム構成](#システム構成)
- [動かし方](#動かし方)
- [資料](#資料)
- [構成](#構成)
- [チーム](#チーム)

<br>

## 製品概要

### 背景

試験勉強は、AIの登場もあり様々な方法でできるようになりました。
一方で、以下のようなつまずきがあります。

- 講義スライドはあっても自分を試す問題がなく、自分で作るのも手間がかかる
- 1人でスライドを読み返すだけでは飽きてしまう
- 一度覚えても、試験日まで復習するきっかけがない

こうした理由から、勉強習慣が身につきにくいという課題があります。

#### 既存サービス

| 種類 | 得意なこと | 足りないこと |
| --- | --- | --- |
| 単語帳・暗記カードアプリ | 自分で作った問題を効率よく反復できる | 問題を自分で作る必要がある |
| クイズ大会型の授業ツール | 教室でみんなで盛り上がれる | 先生が問題を用意する前提で、学生だけでは始めにくい |
| AIのチャット | 資料から問題を作れる | 1人で使う前提で、ゲームのように続けられる仕組みがない |

<br>

そのため、**「資料からの問題作成」「仲間との協力」「試験日までの復習」を1つの流れ**にしました。<br>
資料を入れてから勝つまでを1回のレイドとし、その後の復習までをゲーム中で完結させます。<br>
**ターゲット:** 勉強習慣を身につけたい・テスト前の復習を行いたい学生。特に、同じ授業を履修している友人と一緒に勉強したい人。

<br>

### 製品説明

講義資料を入れるだけで、資料の内容をもとにしたクイズで戦えるRPGにしました。<br>
例えば、授業のスライドを入れて、友人と一緒に出撃し、<br>
答えを合わせてボスを倒せば、単位Ptがもらえます。<br>
倒したボスは牧場で暮らすようになりますが、放っておくと暴れ出すため、落ち着かせるために復習クイズに挑みます。<br>
これにより、試験日まで自然と復習を続けられます。

<br>

### 画面・機能

<table>
  <tr>
    <th width="50%">ホーム</th>
    <th width="50%">レイド準備</th>
  </tr>
  <tr>
    <td><img src="docs/images/home.webp" width="400" alt="ホーム画面"></td>
    <td><img src="docs/images/raid.webp" width="400" alt="レイド準備画面"></td>
  </tr>
  <tr>
    <td>レイド出撃・ボス牧場・交換所・ボス図鑑への入口。試験日のカウントダウンと直近7日の学習カレンダーを表示</td>
    <td>資料(PDF・PPTX・PNG)の添付、難易度・回答形式(4択/〇×)・制限時間(10/15/20秒)の設定。「1人で出撃」(NPCの仲間と協力)か、グループ作成(QRコード・招待リンク)を選ぶ</td>
  </tr>
  <tr>
    <th width="50%">バトル</th>
    <th width="50%">ボス牧場</th>
  </tr>
  <tr>
    <td><img src="docs/images/battle.webp" width="400" alt="バトル画面"></td>
    <td><img src="docs/images/ranch.webp" width="400" alt="ボス牧場画面"></td>
  </tr>
  <tr>
    <td>3Dのダンジョンで敵と戦う。左に敵とHP、右に問題と選択肢。重い端末向けに軽量2D表示へ切り替えられる</td>
    <td>倒したボスが牧場で暮らす。タップすると授業の重要キーワードを話す</td>
  </tr>
</table>

<br>

### 特長

#### 1. 資料を入れるだけで、その授業専用のクイズになる

市販の問題集ではなく、**自分の授業のスライドから**問題を作ります。PDF・PPTXはAIを使わずにサーバーで文字を抜き出してからAIに送り、文字が取れないスキャンPDF・文字化けしたPDF・PNGだけ画像としてAIに読ませます。

#### 2. 「全員で答える」から、1人で勉強するより続く

攻撃には参加人数の半分以上(2人以下は全員、3人以上は半数切り上げ)の正解が必要です。誰かが答えられないとチーム全員のHPが減るため、**仲間のために覚える**理由が生まれます。全員正解・速答(制限時間の1/3以内)ではHPが回復します。

友人が集まらないときは、**「1人で出撃」でNPCの仲間と協力**して同じルールで戦えます。回答形式は4択と〇×から、制限時間は10・15・20秒から選べます。

単位Ptは交換所で**お助けアイテム**と交換できます。

| アイテム | 必要Pt | 効果 |
| --- | --- | --- |
| 2択カットの鋏 | 120 | 不正解の選択肢を2つ消す(〇×では使えない) |
| スライド索引ルーペ | 80 | 資料のページ番号とヒントを表示 |
| 単位防衛バリア | 150 | 受けるダメージを半分にする |

#### 3. 勝ったあとも、牧場が復習を促す

倒したボスは牧場で暮らし、**放置すると暴走・脱走**します。呼び戻すには3問の復習クイズに答えます。グループ戦で間違えた問題は復習カードとして見返せます。

#### 4. 不正できない協力バトル

オンライン戦は、正誤判定・HP・報酬を**すべてサーバーで確定**します。正解は回答締切まで参加者の画面には送られず、ブラウザからポイント(Pt)を書き換えることもできません。

#### やらないこと

- **入力形式(記述式)の回答は今回入れていません。** 表記ゆれの正誤判定を決めきれず、誤判定でゲームの公平さが崩れるのを避けました。
- **講義資料の原本はクラウドに保存しません。** 個人の資料を預かるリスクを減らすためです。そのため、作成者がブラウザを閉じると追加の問題作成は止まります。

<br>

### 解決できること

| 段階 | これまで | RSG |
| --- | --- | --- |
| 準備 | 問題を自分で作るか、問題なしでスライドを読み返す | 資料を入れて待つだけで問題がそろう |
| 勉強中 | 1人で黙々と、途中で飽きる | 仲間と協力して1回のレイドを最後までやり切る |
| 試験まで | 復習のきっかけがなく忘れる | 牧場のボスが暴走・脱走して、復習を思い出させる |

<br>

### 今後の展望

- Gemini APIを使用せずにクイズを生成できるようにする仕組み作り。
- 古い機種向けの最適化。(バトル画面の軽量2D表示は実装済み。牧場など他の3D画面は未対応)
- 記述式の回答(表記ゆれ判定)をできるようにする。
- スマホでの正式動作に対応するためのUI作成。

### 注力したこと

- **テンポを優先した演出** — 1つの演出は2秒以内を目安にし、解説表示後は「全員が次へを押す」「1人以上が押してから10秒経過」「解説表示から30秒経過」のいずれかで自動的に進めます。
- **プライバシー** — 資料の原本は保存せず、AIへ送る前に「個人情報・機密資料は入れない」ことを画面で伝えます。
- **AIの出力を信用しない** — 件数・段階・回答形式・正解位置・問題文の重複をサーバーで検証してから使います。
- **運用コスト** — PDF・PPTXは文字を抜き出してから送り、AIの利用量を抑えます。モデルが応答しないときは代替モデルへ自動で切り替えます。
- **文字化けした資料への対応** — 文字化けと判定したとき、PDFはテキスト抽出をやめてファイルごとGeminiに渡し、画像として読ませます。PPTXはエラーにして「PDFまたはPNG画像に書き出してからアップロードしてください」と表示します。

<br>

## 開発技術

### 活用した技術

| 分類 | 技術 | バージョン | 何のために使ったか |
| --- | --- | --- | --- |
| フロントエンド | Next.js(App Router) | 15.5 | 画面とAPIを1つのリポジトリで管理 |
| | React | 19.3 | 画面の部品化 |
| | TypeScript | 5.9 | 型でAPIとFirestoreのデータ構造を統一 |
| | Tailwind CSS | 3.4 | スタイル |
| 3D | Three.js / React Three Fiber / drei | 0.175 / 9.8 / 10.7 | バトルのダンジョンと牧場の3D表示 |
| バックエンド | Next.js Route Handlers | 15.5 | ルーム作成・回答受付・集計・報酬確定のAPI |
| | Firebase Admin SDK | 14.6 | サーバーで本人確認とFirestoreのトランザクション |
| データ・認証 | Cloud Firestore | — | ルーム・ターン・報酬のリアルタイム同期 |
| | Firebase Authentication | 13.5(SDK) | メール・Google・ゲスト(匿名ログイン) |
| AI | Gemini API(@google/genai) | 3.7(SDK) | 資料からの問題作成・要点のまとめ |
| 資料の読み込み | unpdf / fflate | 3.0 / 0.8 | PDFの文字抽出 / PPTXの展開 |
| その他 | qrcode.react | 4.2 | 招待用QRコード |
| インフラ | Vercel | — | 画面とAPI(Route Handlers)の一括公開 |
| 実行環境 | Node.js | 24.12以上 25未満 | `package.json` の `engines` で指定 |

- 3Dモデル(敵・ゆるキャラ・ステージ、牧場の小物)は TRELLIS.2 で生成。
- BGM・効果音は外部のフリー素材を利用。(クレジット表記不要)
- 開発ではAIのコーディング支援(Claude Code・Antigravity・Codex)を使用。

**使わなかった選択肢**
- **Cloud Functions:** 定刻処理は組みやすいが、デプロイ・運用の設定が増えるため見送り、Next.jsのAPIに集約しました([設計](docs/room-sync-design.md))。
- **ブラウザで正誤・HPを確定する方式:** 改変したブラウザからポイント(Pt)を書き換えられてしまうため採用しませんでした。

<br>

### 独自技術

| 何をするか | 該当ファイル |
| --- | --- |
| **バトルルールを純粋関数に分離。** 必要人数・攻撃・被ダメージ(100 / 200)・回復(+100 / +50)を1か所で計算し、ソロとオンラインで同じロジックを使う | [src/lib/battle/rules.ts](src/lib/battle/rules.ts)、[progress.ts](src/lib/battle/progress.ts)、[result.ts](src/lib/battle/result.ts) |
| **サーバーで一度だけ集計・報酬確定。** 全員回答または締切時に、Firestoreのトランザクション内で状態を再確認して集計。報酬は付与記録を先に読み、重複送信でも二重加算しない | [src/lib/server/onlineBattle.ts](src/lib/server/onlineBattle.ts)、[turnService.ts](src/lib/server/turnService.ts) |
| **問題の分割生成。** 最初の雑魚戦用(最大10問)だけ先に作って待ち時間を減らし、残りは順番に追加生成。90秒の生成ロックで同時要求でもAIを二重に呼ばない | [src/lib/quizBatchGeneration.ts](src/lib/quizBatchGeneration.ts)、[src/lib/server/roomGeneration.ts](src/lib/server/roomGeneration.ts) |
| **AI出力の検証。** 件数・段階・回答形式・正解位置・文字数・問題文の重複をチェック | [src/lib/quizValidation.ts](src/lib/quizValidation.ts) |
| **資料の軽量化。** PDF・PPTXから文字を抜き出す。文字化けを検知したら、PDFは画像としてAIに読ませ、PPTXはPDF・PNGに書き出すよう案内する。PPTXは展開後のサイズに上限を設ける | [src/lib/extractMaterials.ts](src/lib/extractMaterials.ts) |
| **公開範囲を分けたFirestoreルール。** 正解・未出題の問題・招待トークンのハッシュはブラウザから一切読めない領域に置く | [firestore.rules](firestore.rules) |

### システム構成

```mermaid
flowchart LR
  B[ブラウザ<br>Next.js / React / Three.js]
  API["Next.js API<br>Route Handlers<br>(Vercel)"]
  AUTH[Firebase Auth]
  FS[(Cloud Firestore)]
  AI[Gemini API]

  B -- ログイン --> AUTH
  B -- IDトークン付きリクエスト --> API
  API -- 本人・参加権限の確認 --> AUTH
  API -- トランザクションで更新 --> FS
  API -- 資料のテキスト・画像 --> AI
  FS -- onSnapshot で配信 --> B
```

| 保存先 | 内容 | 読める人 |
| --- | --- | --- |
| `rooms/{id}` | 状態・設定・敵と味方のHP | 参加者のみ(書き込みはサーバーのみ) |
| `rooms/{id}/turns/{turn}` | 問題文・選択肢・締切・公開済みの結果 | 参加者のみ |
| `roomSecrets/{id}` | 正解・未出題の問題・招待トークンのハッシュ | クライアントからは読み取り不可(サーバーのみ) |
| `onlineWallets/{uid}` | オンライン獲得Ptと付与記録 | 本人のみ |

## 動かし方

**推奨環境：** PC(Chrome / Edge)

**ログイン：** メール・Google・ゲスト(匿名ログイン)に対応しています。

**必要なもの：** Node.js 24.12以上 25未満(`.nvmrc` は 24.24.0)、npm

```bash
git clone https://github.com/A-ryo725/RSG_Role-Study-Game.git
```

```bash
cd giiku_Hackathon
```

```bash
npm install
```

```bash
cp .env.local.example .env.local
```

`.env.local` に値を入れてから起動します。

```bash
npm run dev
```

ブラウザで http://localhost:3000 を開きます。

**APIキーなしで動く範囲**
- Firebase未設定：ゲスト・ニックネームでのデモログイン、データはブラウザ内に保存
- `GEMINI_API_KEY` 未設定: 資料からの問題作成はできません
- オンライン戦をキーなしで試すときは、Firebase Emulator(要Java)で動かします: `npm run dev:rooms:emulator`

| 環境変数 | 用途 |
| --- | --- |
| `NEXT_PUBLIC_FIREBASE_API_KEY` / `AUTH_DOMAIN` / `PROJECT_ID` / `APP_ID` | Firebaseの接続設定(認証・同期) |
| `NEXT_PUBLIC_FIREBASE_USE_EMULATORS` | ローカルのFirebase Emulator使用時のみ `true`(Vercelでは `false`) |
| `GEMINI_API_KEY` | 問題作成(サーバーのみ。公開しない) |
| `FIREBASE_ADMIN_PROJECT_ID` / `CLIENT_EMAIL` / `PRIVATE_KEY` | ルームAPI用のサービスアカウント(サーバーのみ。公開しない) |

**コマンド一覧**

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバーを起動 |
| `npm run build` | 本番ビルド(型チェックも行う) |
| `npm run lint` | ESLintによる静的解析 |
| `npm run typecheck` | 型チェックのみ |
| `npm test` | バトルロジックなどの単体テスト(Node標準のテストランナー) |
| `npm run dev:rooms:emulator` | Firebase Emulatorでオンライン戦を試す(Emulator限定の固定問題) |
| `npm run dev:rooms:gemini` | Firebase Emulator + Gemini APIでオンライン戦を試す |
| `npm run test:rooms:emulator` | ルーム・ターン・ショップ・牧場の結合テスト(Emulator) |
| `npm run test:auth:emulator` | 認証の結合テスト(Emulator) |

<!-- 上の手順はこのREADMEを書いた時点では実行して確認していません -->

<br>

## 資料

| 資料名 | 内容 |
| --- | --- |
| [遊び方](遊び方.md) | ゲームのルール・操作・アイテム・リザルトの説明 |
| [動作手順](動作手順.md) | 起動方法と困ったときの対処 |
| [設計メモ](設計メモ.md) | 企画時のメイン機能・サブ機能・技術スタック |
| [バトルルール v2](docs/superpowers/specs/2026-12-11-battle-rules-v2.md) | 攻撃・被ダメージ・回復・進行の仕様 |
| [オンライン戦闘](docs/online-battle.md) | 分割生成・報酬のサーバー確定・検証記録 |
| [ルーム同期の設計](docs/room-sync-design.md) | 構成の比較と公開範囲の設計 |
| [ルームロビー](docs/room-lobby.md) | ルーム作成・招待参加・参加者同期 |
| [ターン進行](docs/room-turns.md) | 開始・回答・時間切れ集計・次問の同期 |
| [Firebase認証](docs/firebase-auth.md) | メール・Google・ゲスト認証の設定 |
| [オンライン交換所](docs/online-shop.md) / [オンライン牧場](docs/online-ranch.md) | アイテムと牧場のオンライン対応 |
| [公開前の安全チェック](docs/security-checklist.md) | 20項目の確認状況(未完了の項目を含む) |

<br>

## 構成

| 場所 | 内容 |
| --- | --- |
| `src/app/` | 画面(ホーム・レイド準備・バトル・牧場・図鑑)とAPI |
| `src/app/api/` | 資料の読み込み・問題作成・ルーム・回答・ショップのAPI |
| `src/components/battle/` | バトル画面の部品(HPゲージ・プレイヤーカード・演出) |
| `src/components/three/` | 3Dのダンジョン・牧場・モデル読み込み |
| `src/lib/battle/` | バトルルールの純粋関数とテスト |
| `src/lib/server/` | サーバー専用の処理(ルーム・ターン・報酬・生成) |
| `firestore.rules` | Firestoreのアクセスルール |
| `public/models/` | 3Dモデル(.glb) |
| `tests/` | Firebase Emulatorでの結合テスト |

## チーム
ムック【技育CAMP2026】ハッカソン Vol.7

| メンバー | 担当 |
| --- | --- |
| [ri1213ts](https://github.com/ri1213ts) | AI・クイズ生成 |
| [A-ryo725](https://github.com/A-ryo725) | バトル画面・演出 |
| [re-ChillKoha](https://github.com/re-ChillKoha) | ルーム・同期・基盤 |
| [iri-238](https://github.com/iri-238) | 牧場・ポイント・前後の画面 |
