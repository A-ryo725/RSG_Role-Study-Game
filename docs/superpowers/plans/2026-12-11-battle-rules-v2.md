# バトルルール v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 正解者数で敵の体力を1ずつ削り、味方HP0で敗北する階層型バトルに作り替え、問題は最初の10問だけ先に作って残りを裏で生成する。

**Architecture:** ルール計算（攻撃判定・HP・敵の進行・出題順・次へ進む条件・リザルト）を `src/lib/battle/` の純粋関数に切り出し、Node標準のテストランナーで検証する。`src/app/room/[roomId]/page.tsx` はその関数を呼ぶだけにする。問題生成は Gemini への依頼を「段階（mob/boss）×問題数」単位に分け、2回目以降はストアの部屋に追記する。

**Tech Stack:** Next.js 15 / React 19 / TypeScript / @react-three/fiber / Gemini API。テストは `node --test`（Node 22 の型除去機能。新しいパッケージは入れない）

**Spec:** `docs/superpowers/specs/2026-12-11-battle-rules-v2.md`

## Global Constraints
- 新しい依存パッケージは入れない（claude.md）
- 演出・ルールの数値はファイル先頭の定数にまとめる（claude.md）
- `src/lib/battle/` 内のファイルは型を `import type` で読み込む（Node の型除去で実行するため）。相互の読み込みは `./rules.ts` のように拡張子付き
- 効果音は `playSfx(name, soundEnabled)` の形で必ず `soundEnabled` を渡す
- 変更点は `change.md` の先頭に、既存の書式（変更したファイル／変更内容／確認したこと／残っている問題）で追記する
- `src/lib/appStore.tsx` は関数の追加だけ。既存関数の仕様は変えない
- 毎タスクの最後に `npm run build` が型エラーなしで通ること

## Review Focus
- 予備の問題が届く前に今あるものを出し切ったとき（裏の生成が遅い・失敗した）：バトルは止まらず、間違えた問題か既出の問題を出し続ける → Task 3 のテスト `all asked, missed empty → cycles pool`
- 時間切れで誰も答えていないとき：正解0人として200ダメージ、速さの回復なし → Task 1 のテスト `timeout counts as zero correct`
- 被ダメージと速答回復が同じ問題で起きたとき（1人だけ速く正解：-100+50）：差し引き後のHPで敗北を判定する → Task 1 のテスト `net damage decides defeat`
- ボスを倒した問題で、撃破演出中にキーを連打したとき：演出が終わるまでリザルトに進まない → Task 5 の手動確認項目
- 2人目以降が押さず放置されたとき：30秒で必ず次へ進む → Task 4 のテスト `forces advance at 30s with nobody ready`

---

### Task 1: ターンのルール計算とテストの仕組み

**Files:**
- Create: `src/lib/battle/rules.ts`
- Test: `src/lib/battle/rules.test.ts`
- Modify: `package.json`（scripts に `"test": "node --test \"src/**/*.test.ts\""`）
- Modify: `tsconfig.json`（`"allowImportingTsExtensions": true` を追加。`noEmit: true` なので有効）

**Interfaces:**
- Produces:
  - 定数 `TEAM_MAX_HP = 1000`, `DAMAGE_PARTIAL = 100`, `DAMAGE_NONE = 200`, `HEAL_ALL_CORRECT = 100`, `HEAL_FAST = 50`, `FAST_ANSWER_RATIO = 1 / 3`, `SHIELD_DAMAGE_RATE = 0.5`
  - `attackThreshold(playerCount: number): number`
  - `isFastAnswer(answerTimeSec: number, timeLimitSec: number): boolean`（`answerTimeSec <= timeLimitSec * FAST_ANSWER_RATIO`）
  - `resolveTurn(input: { playerCount: number; correctCount: number; anyFastCorrect: boolean; shieldActive: boolean; teamHp: number }): TurnResult`
  - `interface TurnResult { attackHit: boolean; teamDamage: number; heal: number; nextTeamHp: number; teamDefeated: boolean }`

- [ ] **Step 1: 失敗するテストを書く**（`node:test` と `node:assert/strict`、`import { ... } from './rules.ts'`）
  - `attackThreshold`：1→1, 2→2, 3→2, 4→2, 5→3, 6→3
  - `isFastAnswer(5, 15) === true`, `isFastAnswer(5.1, 15) === false`
  - 4人・2人正解 → `attackHit: true, teamDamage: 0`
  - 4人・1人正解 → `attackHit: false, teamDamage: 100`
  - `timeout counts as zero correct`：4人・0人正解 → `teamDamage: 200, heal: 0`
  - シールドあり：1人正解 → 50、0人正解 → 100
  - 4人全員正解・速さなし → `heal: 100`。速さあり → `heal: 150`
  - 1人だけ速く正解（4人, teamHp 500）→ `teamDamage: 100, heal: 50, nextTeamHp: 450`
  - 上限：teamHp 950・全員速く正解 → `nextTeamHp: 1000`
  - `net damage decides defeat`：teamHp 50・1人正解で速い → `nextTeamHp: 0, teamDefeated: true`（下限なし）
  - teamHp 150・0人正解 → `nextTeamHp: 0, teamDefeated: true`
  - 1人プレイ・正解 → `attackHit: true, heal: 100`（全員正解扱い）

- [ ] **Step 2: `npm test` を実行し、`rules.ts` が無いことで失敗するのを確認**

- [ ] **Step 3: `rules.ts` を実装**
  `nextTeamHp = clamp(teamHp - teamDamage + heal, 0, TEAM_MAX_HP)`。被ダメージは `Math.round(基本値 * (shieldActive ? SHIELD_DAMAGE_RATE : 1))`。全員正解は `playerCount > 0 && correctCount === playerCount`。

- [ ] **Step 4: `npm test` が通り、`npm run build` も通ることを確認**

- [ ] **Step 5: コミット** `git add src/lib/battle package.json tsconfig.json && git commit -m "バトルのターン判定を純粋関数に切り出し、テストを追加"`

---

### Task 2: 難易度ごとの階層設定と敵の進行

**Files:**
- Create: `src/lib/battle/progress.ts`
- Test: `src/lib/battle/progress.test.ts`

**Interfaces:**
- Consumes: `Difficulty`（`import type` from `../../types/index.ts`）
- Produces:
  - `interface BattlePlan { mobCount: number; mobHp: number; bossHp: number; mobStageQuestions: number; bossStageQuestions: number }`
  - `BATTLE_PLANS: Record<Difficulty, BattlePlan>`
    - easy `{ mobCount: 7, mobHp: 1, bossHp: 3, mobStageQuestions: 10, bossStageQuestions: 5 }`
    - normal `{ mobCount: 8, mobHp: 2, bossHp: 4, mobStageQuestions: 20, bossStageQuestions: 7 }`
    - hard `{ mobCount: 8, mobHp: 3, bossHp: 5, mobStageQuestions: 30, bossStageQuestions: 10 }`
  - `interface EnemyState { kind: 'mob' | 'boss'; floor: number; hp: number; maxHp: number }`（ボスの floor は `mobCount + 1`）
  - `createInitialEnemy(plan: BattlePlan): EnemyState`
  - `applyHitToEnemy(enemy: EnemyState, plan: BattlePlan): { enemy: EnemyState; mobDefeated: boolean; bossDefeated: boolean }`（倒した雑魚の次の敵を `enemy` に入れて返す。ボス撃破時は hp 0 のボスを返す）
  - `minimumHitsToClear(plan: BattlePlan): number`
  - `planGenerationBatches(plan: BattlePlan, batchSize = 10): { stage: 'mob' | 'boss'; count: number }[]`（雑魚用を先に10問ずつ、最後にボス用）

- [ ] **Step 1: 失敗するテストを書く**
  - `createInitialEnemy(BATTLE_PLANS.normal)` → `{ kind: 'mob', floor: 1, hp: 2, maxHp: 2 }`
  - normal の雑魚（hp 2）に1回 → hp 1, `mobDefeated: false`
  - normal の1階雑魚（hp 1）に1回 → `{ kind: 'mob', floor: 2, hp: 2 }`, `mobDefeated: true`
  - normal の8階雑魚（hp 1）に1回 → `{ kind: 'boss', floor: 9, hp: 4, maxHp: 4 }`, `mobDefeated: true`
  - ボス hp 1 に1回 → `bossDefeated: true`, hp 0
  - `minimumHitsToClear`：easy 10, normal 20, hard 29
  - `planGenerationBatches`：easy `[mob10, boss5]`、normal `[mob10, mob10, boss7]`、hard `[mob10, mob10, mob10, boss10]`
  - 各難易度で `mobStageQuestions >= 10`（最初の10問が必ず雑魚用で作れる）

- [ ] **Step 2: `npm test` で失敗を確認**
- [ ] **Step 3: `progress.ts` を実装**
- [ ] **Step 4: `npm test` と `npm run build` が通ることを確認**
- [ ] **Step 5: コミット** `"難易度ごとの階層設定と敵の進行を追加"`

---

### Task 3: 出題順（予備切れのとき間違えた問題を再出題）

**Files:**
- Create: `src/lib/battle/questionQueue.ts`
- Test: `src/lib/battle/questionQueue.test.ts`

**Interfaces:**
- Consumes: `QuizQuestion`（`import type`）
- Produces:
  - `pickNextQuestion(params: { pool: readonly QuizQuestion[]; askedIds: ReadonlySet<string>; missedQueue: readonly string[]; wantStage: 'mob' | 'boss'; turn: number }): { question: QuizQuestion; fromMissed: boolean }`
    - 優先順：未出題で `stage === wantStage` → 未出題の別の段階 → `missedQueue[0]` → `pool[turn % pool.length]`
  - `updateMissedQueue(queue: readonly string[], questionId: string, opts: { missed: boolean; fromMissed: boolean }): string[]`
    - `fromMissed` なら先頭を取り除く。`missed` なら末尾に追加（すでに入っていれば追加しない）
  - 「間違えた問題」の定義（page 側で使う）：自分が不正解 **または** 攻撃が失敗した問題

- [ ] **Step 1: 失敗するテストを書く**
  - 未出題の boss 問題があり wantStage が boss → その問題、`fromMissed: false`
  - wantStage が boss で未出題の boss が無い → 未出題の mob 問題
  - 全問出題済み・missedQueue `['q2','q5']` → q2、`fromMissed: true`
  - `all asked, missed empty → cycles pool`：pool 3問・turn 4 → `pool[1]`
  - `updateMissedQueue(['q2','q5'], 'q2', { missed: true, fromMissed: true })` → `['q5','q2']`
  - `updateMissedQueue(['q2'], 'q2', { missed: false, fromMissed: true })` → `[]`
  - `updateMissedQueue(['q2'], 'q2', { missed: true, fromMissed: false })` → `['q2']`（重複しない）
- [ ] **Step 2: `npm test` で失敗を確認**
- [ ] **Step 3: `questionQueue.ts` を実装**
- [ ] **Step 4: `npm test` と `npm run build` が通ることを確認**
- [ ] **Step 5: コミット** `"出題順と間違えた問題の再出題を追加"`

---

### Task 4: 次へ進む条件とリザルト計算

**Files:**
- Create: `src/lib/battle/advance.ts`, `src/lib/battle/result.ts`
- Test: `src/lib/battle/advance.test.ts`, `src/lib/battle/result.test.ts`

**Interfaces:**
- Produces（advance.ts）:
  - 定数 `ADVANCE_AFTER_FIRST_READY_MS = 10_000`, `ADVANCE_FORCE_MS = 30_000`
  - `getAdvanceDeadlineMs(revealAtMs: number, firstReadyAtMs: number | null): number`（`min(revealAt + 30000, firstReady + 10000)`）
  - `shouldAdvance(p: { readyCount: number; playerCount: number; nowMs: number; revealAtMs: number; firstReadyAtMs: number | null }): boolean`
  - `secondsUntilAdvance(deadlineMs: number, nowMs: number): number`（`Math.max(0, Math.ceil((deadline - now) / 1000))`）
- Produces（result.ts）:
  - `computeAccuracy(correctCount: number, askedCount: number): number`（askedCount 0 → 0。四捨五入の整数%）
  - `computeRank(victory: boolean, accuracyPct: number): '落単' | 'S' | 'A' | 'B' | 'C'`（敗北→落単。90/75/55 以上で S/A/B、それ未満 C。今の閾値のまま）
  - 定数 `COMBO_BONUS_PER = 10`
  - `computeEarnedPoints(victory: boolean, correctCount: number, maxCombo: number): number`（`(victory ? 150 + correctCount * 35 : 40) + maxCombo * 10`）

- [ ] **Step 1: 失敗するテストを書く**
  - 4人・誰も押さず・29.9秒 → false。`forces advance at 30s with nobody ready`：30.0秒 → true
  - 5秒に1人目が押した・14.9秒 → false、15.0秒 → true
  - 25秒に1人目が押した → 期限は30秒（35秒ではない）
  - 4人全員押した（2秒）→ true
  - `secondsUntilAdvance(15000, 5200)` → 10
  - `computeAccuracy(7, 9)` → 78、`computeAccuracy(0, 0)` → 0
  - `computeRank(false, 100)` → 落単、`(true, 90)` → S、`(true, 75)` → A、`(true, 55)` → B、`(true, 54)` → C
  - `computeEarnedPoints(true, 10, 4)` → 540、`(false, 3, 2)` → 60
- [ ] **Step 2: `npm test` で失敗を確認**
- [ ] **Step 3: 2ファイルを実装**
- [ ] **Step 4: `npm test` と `npm run build` が通ることを確認**
- [ ] **Step 5: コミット** `"次へ進む条件とリザルト計算を追加"`

---

### Task 5: バトル画面を新ルールにつなぐ

**Files:**
- Modify: `src/app/room/[roomId]/page.tsx`（状態 228–250 行付近、`triggerReveal` 355–490 行、`handleSelectChoice` 496 行、次へ処理 547–569 行、リザルト 624–700 行、HPバー 823・930 行、コンボ 965 行、次へ表示 1194–1210 行）

**Interfaces:**
- Consumes: Task 1〜4 のすべて
- Produces（Task 6 が使う）: `BattleDungeonScene` に渡す `enemyKey: string`（`${enemy.kind}-${enemy.floor}`）と `stage={enemy.kind}`

- [ ] **Step 1: 状態を置き換える**
  - 削除：`qIndex`, `bossHp`, `trailHp` の数値HP計算、ファイル内の `TEAM_MAX_HP`（rules.ts のものを使う）
  - 追加：`plan = BATTLE_PLANS[room.difficulty]`、`enemy: EnemyState`、`currentQuestion: QuizQuestion`、`askedIds: Set<string>`、`missedQueue: string[]`、`turn: number`、`askedCount: number`、`maxCombo: number`、`firstReadyAt: number | null`、`outcome: 'victory' | 'defeat' | null`
  - `renderMode` の初期値を `'3d'` にする（切替ボタンは残す）
  - 最初の問題は `pickNextQuestion({ pool: room.questions, askedIds: 空, missedQueue: [], wantStage: 'mob', turn: 0 })`

- [ ] **Step 2: `triggerReveal` を書き換える**
  - 正解数・`anyFastCorrect`（正解者のうち `isFastAnswer(answerTimeSec, room.timeLimitSec)` が1人以上）を数え `resolveTurn` を呼ぶ
  - `attackHit` なら `applyHitToEnemy`。表示は「敵 -1」（白）、味方被ダメージは赤、回復は緑の `+N`
  - 自分のコンボは `correct ? combo + 1 : 0`、`maxCombo = Math.max(...)`。コンボ倍率の計算（`comboBonus`）は削除
  - 間違えた問題の判定（自分が不正解 または 攻撃失敗）で `updateMissedQueue`。従来の `wrongQuestions`（復習用）は自分が不正解のときだけのまま
  - 次の処理の分岐：
    - `bossDefeated` → 「次へ」待ちをせず、`motion='defeat'`・カットイン・効果音 → `DEFEAT_TO_RESULT_3D_MS`（2Dは `DEFEAT_TO_RESULT_MS`）後に `phase='finalReveal'`
    - `teamDefeated` → 通常どおり解説→次へ待ち。進むと `outcome='defeat'` で `phase='result'`
    - `mobDefeated` → `motion='defeat'`（Task 6 で煙）。次へ進むときに新しい雑魚（または `WARNING! ボス出現` カットイン）
    - それ以外 → 次へ進むときに `pickNextQuestion`（`wantStage: enemy.kind`）

- [ ] **Step 3: `phase='finalReveal'` を追加**
  - 最後の問題の解説パネルを表示し、文言は「何かキー（タップ）でリザルトへ」。`REVEAL_READY_GUARD_MS` 以内の入力は無視。押したら `outcome='victory'` で `phase='result'`
  - 撃破演出中（`phase='reveal'` かつ `bossDefeated` 待ち）のキー入力は何もしない

- [ ] **Step 4: 次へ進む条件を差し替える**
  - 自分またはNPCが最初に押した時刻を `firstReadyAt` に記録
  - 250ms 間隔の interval で `shouldAdvance` を判定し、true なら `advanceRef.current()`
  - 解説下の表示を「全員で次へ {ready}/{全員}・あと{secondsUntilAdvance}秒」にする

- [ ] **Step 5: 表示とリザルト**
  - 敵HPバーは体力の個数分の目盛り（例：●●○）。名前は雑魚 `B{floor}F {room.mobName}`、ボスは `room.boss.name`
  - 味方HPバーの上限は `TEAM_MAX_HP`、下限なし
  - コンボ表示は「{combo} COMBO」のまま（効果なし）。最大コンボもリザルトに表示
  - リザルト：`computeAccuracy(correctCount, askedCount)`、`computeRank(outcome === 'victory', accuracy)`、`computeEarnedPoints(...)`。内訳に「最大コンボ {maxCombo} × 10pt」を出す
  - `recordBattleOutcome` の `victory` は `outcome === 'victory'`

- [ ] **Step 6: 動作確認**（`npm run build` のあと `npm run dev` → `/room/demo-db01`、1366×768 と 375×667）
  - 全員正解で回復する／1人だけ正解で100ダメージ／時間切れで200ダメージ
  - 雑魚を倒すと次の階に進み、最後の雑魚のあとボスが出る
  - ボス撃破：演出中にキーを連打してもリザルトに行かず、解説が出てから1回押すとリザルト
  - わざと全問不正解にして味方HP0 → 敗北（落単）
  - 誰も押さず30秒で次へ。自分だけ押して10秒で次へ。残り秒数が減っていく
  - 問題数より多く出題されたとき、間違えた問題が再出題される

- [ ] **Step 7: コミット** `"バトル画面を新ルール（体力制・HP0敗北・回復・次へ条件）に変更"`

---

### Task 6: 雑魚撃破の白い煙（3D）

**Files:**
- Create: `src/components/three/MobDefeatSmoke.tsx`
- Modify: `src/components/three/BattleDungeonScene.tsx:207-262`（props に `enemyKey: string` を追加し、`<ProceduralMobEnemy key={enemyKey} />` で敵ごとに作り直す）
- Modify: `src/components/three/GlbOrFallback.tsx`（`ProceduralMobEnemy` の `defeat` 時に煙を出す）

**Interfaces:**
- Consumes: Task 5 の `enemyKey`
- Produces: `MobDefeatSmoke({ active }: { active: boolean }): JSX.Element`

- [ ] **Step 1: `MobDefeatSmoke` を実装**
  - 白い半透明の球を12個、ファイル先頭の定数 `SMOKE_PUFF_COUNT = 12`, `SMOKE_DURATION_MS = 900`。0〜0.9秒で外へ広がりながら上昇・拡大し、不透明度 0.8→0
  - 雑魚本体は従来の回転縮小と同時に消える。`active` が false になったら即非表示
  - 1演出2秒以内（claude.md）
- [ ] **Step 2: `npm run build` が通り、`/room/demo-db01` の3D表示で雑魚を倒すと煙が出て、次の雑魚が普通の大きさで出ることを確認**（スクリーンショット）
- [ ] **Step 3: コミット** `"雑魚撃破時に白い煙の演出を追加"`

---

### Task 7: 問題を段階ごとに生成するAPI（担当外：着手前にクイズ生成担当へ共有）

**Files:**
- Modify: `src/lib/geminiQuiz.ts`（`QUESTION_SPLIT_MAP` を削除、`generateQuizFromMaterials` の引数）
- Modify: `src/app/api/generate-quiz/route.ts`（フォーム項目の読み取り）

**Interfaces:**
- Produces:
  - `generateQuizFromMaterials(params: { materialText?: string; visionFiles?: VisionFileInput[]; lectureTitle: string; difficulty: Difficulty; format: AnswerFormat; stage: 'mob' | 'boss'; count: number; excludePrompts?: string[] }): Promise<{ questions: QuizQuestion[]; keyPoints: string[]; model: string }>`
  - API のフォーム項目：`stage`（`'mob' | 'boss'`、それ以外は `'mob'`）、`count`（1〜10 に丸める。未指定は10）、`excludePrompts`（JSON文字列の配列。最大60件、各200文字で切る。壊れていたら空配列）

- [ ] **Step 1: `geminiQuiz.ts` を変更**
  - 問題数は `count`、すべての問題の `stage` は引数の `stage`
  - 段階の指示文：mob は「基礎・用語確認」、boss は「応用・理解・ひっかけ」
  - `excludePrompts` があれば「次の問題と同じ・似た問題は作らない」として一覧を指示文に入れる
  - `maxOutputTokens` を 8192 に上げる
- [ ] **Step 2: `route.ts` で上の3項目を読み取って渡す**
- [ ] **Step 3: `npm run build` が通ることを確認。`GEMINI_API_KEY` がある環境なら `count=10, stage=mob` で10問返ることを確認（無ければ未確認と記録）**
- [ ] **Step 4: コミット** `"クイズ生成を段階・問題数指定に変更し、重複除外を追加"`

---

### Task 8: 最初の10問で開始し、残りを裏で生成（担当外：着手前にルーム担当へ共有）

**Files:**
- Create: `src/lib/quizBackgroundFill.ts`
- Modify: `src/lib/appStore.tsx`（関数の追加のみ）
- Modify: `src/data/mockData.ts:48-90`（`DIFFICULTY_META`）、`:216-265`（`buildRoomFromSetup`）
- Modify: `src/app/raid/page.tsx:390-436`（生成処理）、`:839`（難易度の説明表示）

**Interfaces:**
- Consumes: Task 2 の `BATTLE_PLANS`, `planGenerationBatches`、Task 7 の API 項目
- Produces:
  - appStore：`appendRoomQuestions(roomId: string, questions: QuizQuestion[]): void`（id は `${roomId}-q${既存数 + i + 1}` に振り直す。同じ問題文は追加しない）
  - `fillRemainingQuestions(params: { roomId: string; batches: { stage: 'mob' | 'boss'; count: number }[]; buildFormData: (batch: { stage: 'mob' | 'boss'; count: number }, excludePrompts: string[]) => FormData; initialPrompts: string[]; append: (roomId: string, qs: QuizQuestion[]) => void }): Promise<void>`
    - バッチを順番に `/api/generate-quiz` へ送り、成功するたびに `append`。失敗したら `console.warn` して残りをやめる（バトルは再出題で続く）

- [ ] **Step 1: `DIFFICULTY_META` を `BATTLE_PLANS` から作る**：`questionCount` は本体の問題数（10/20/30）、`mobCount`、`bossHp` を持たせ、`desc` は例「全10問＋予備5（雑魚7体・ボス体力3）」。`bossCount` と `hpMultiplier` は削除し、使っている raid 画面 839 行を合わせる
- [ ] **Step 2: `buildRoomFromSetup`**：`stage` は受け取った問題のものをそのまま使う。`boss.maxHp = BATTLE_PLANS[difficulty].bossHp`
- [ ] **Step 3: `appendRoomQuestions` と `fillRemainingQuestions` を実装**
- [ ] **Step 4: raid 画面**：最初の依頼は `planGenerationBatches(plan)[0]`（雑魚用10問）。部屋を作ったら残りのバッチで `fillRemainingQuestions` を待たずに開始。完了メッセージは「10問を作成しました。残り{N}問はバトル中に作成します」
- [ ] **Step 5: 確認**：`npm run build` が通る。APIキーがある環境で、バトル中に `room.questions` が増えていくこと（画面上の出題数表示か React DevTools で確認）。無ければ未確認と記録
- [ ] **Step 6: コミット** `"最初の10問でバトルを始め、残りの問題を裏で生成"`

---

### Task 9: 記録と仕上げ

**Files:**
- Modify: `change.md`（先頭に追記）
- Modify: `claude.md`（「現状と未実装」の 雑魚敵の個別表示・クリティカルの行を更新）

- [ ] **Step 1: `change.md` に Task 1〜8 の変更をまとめて追記**（変更したファイル／変更内容／確認したこと／残っている問題。未確認の項目は正直に書く）
- [ ] **Step 2: `claude.md` の未実装リストを更新**（雑魚の個別表示は済、クリティカルは「速答で回復」に変更済）
- [ ] **Step 3: `npm test` と `npm run build` が通ることを最終確認**
- [ ] **Step 4: コミットして `git push -u origin feature/battle`**
