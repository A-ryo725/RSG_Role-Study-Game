# 出力ルール
- 日本語で入力
- 結論から書く
- 箇条書きを優先
- 長文にしない
- 不明点がある場合は作業前に質問する
- 変更点をchange.mdに記載する

# 安全ルール
- 勝手にファイルの削除を行わない
- 既存ファイルを上書きする前に確認する
- コマンド実行前に目的を説明する
- APIキー、パスワード、顧客情報を扱わない

# 作業完了時の報告様式

- 変更したファイル
- 変更内容
- 確認したこと
- 次にやること

---

# 担当：② バトル画面・演出（ブランチ `feature/battle`）

## 担当範囲
- 雑魚・ボスの表示
- HPバー・ダメージ表示
- クリティカル演出
- 制限時間タイマー
- 3つの回答形式の入力UI（4択／〇×／入力）
- 撃破演出・リザルト画面

## 担当外（触る前に相談）
- PDFアップロード・クイズ生成（Gemini）／ルーム作成・QR（`src/app/raid/`）
- 牧場（`src/app/ranch/`、`RanchDioramaScene.tsx`）
- Firebase接続・認証（`AuthGate.tsx`）
- `src/lib/appStore.tsx` の既存関数の仕様変更（追加はOK、変更は相談）

## 関係ファイル
| ファイル | 役割 |
|---|---|
| `src/app/room/[roomId]/page.tsx` | バトル画面本体（約1480行。進行・ダメージ計算・UI・リザルト） |
| `src/components/three/BattleDungeonScene.tsx` | 3D表示のバトル背景・敵 |
| `src/components/three/GlbOrFallback.tsx` | 3Dモデル（.glb）／簡易モデル切替 |
| `src/lib/bossAssets.ts` | ボス画像URL・テーマ色 |
| `src/lib/sound.ts` | 効果音 `playSfx()` |
| `src/types/index.ts` | `QuizQuestion` / `RaidRoom` / `PlayerState` など |
| `src/data/mockData.ts` | モック問題（`stage: 'mob' \| 'boss'`）・NPC仲間 |

## 現状と未実装（着手前の確認用）
- 済：タイマーバー（`BattleTimerBar`）、敵の体力の目盛り（HPをドット表示）、ダメージポップアップ、コンボ、撃破カットイン、リザルト（ランク・獲得pt・復習）
- 済：**雑魚敵の個別表示・HP**（階層・体力制。`src/lib/battle/progress.ts`）
- 変更済：**クリティカル**は廃止し、制限時間の1/3以内の速答で味方HPを回復(+50)する形にした（`src/lib/battle/rules.ts`）
- 未：**入力形式**（`AnswerFormat` は `'4choice' | 'ox'` のみ。`'input'` 追加が必要）
- 未：〇×形式のUI分岐（`room.format` を見て切替）

## 仕様（設計メモより）
- ルールの正は `docs/superpowers/specs/2026-12-11-battle-rules-v2.md`（バトルルール v2）
- 1問＝1ターン。必要人数（参加人数の半分切り上げ・最低2人）以上が正解で敵の体力を1減らし、届かなければ味方HPに100／200ダメージ
- 敵は難易度ごとの雑魚（1階に1体）→ボス。ボス撃破で勝利、味方HP0で敗北（落単）
- 制限時間は設定で変更可（現状 10 / 15 / 20 秒）
- 入力形式の正誤判定（表記ゆれ）は未決 → 実装前に相談

## 実装ルール
- 演出用の数値（ダメージ倍率・表示時間など）はファイル先頭に定数でまとめる
- ダメージ計算などのロジックは純粋関数に切り出し、UIと分ける（将来Firestore同期に載せ替えやすくする）
- 1ファイルが大きくなりすぎたら `src/components/battle/` にコンポーネントを分割
- 型を変えたら `src/types/index.ts` を更新し、他担当への影響を報告する
- スマホ（QR参加）でも操作できる画面幅・ボタンサイズにする
- 演出はテンポ優先（1演出 2秒以内目安）。効果音は `soundEnabled` を必ず渡す
- 新しい依存パッケージを入れる前に確認する

## 確認方法
- `npm run dev` → http://localhost:3000/raid でルームを作ってバトル画面を確認（固定のデモルームは無い）
- ロジックのテストは `npm test`（Node標準テストランナー）
- `npm test` は Node 22.18 以上が必要（型除去で .ts を直接実行するため）
- 変更後は `npm run build` で型エラーがないことを確認
- 確認項目：時間切れ／全員正解／全員不正解／ボス撃破／撃破できず終了 の各パターン
