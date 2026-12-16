// 1人用・グループ用で共通利用するクイズ設定定数・重複判定・バッチ検証（純粋関数）
import type { AnswerFormat, Difficulty, QuizQuestion } from '../types/index.ts';

export const QUIZ_DIFFICULTIES = ['easy', 'normal', 'hard'] as const satisfies readonly Difficulty[];
export const QUIZ_FORMATS = ['4choice', 'ox'] as const satisfies readonly AnswerFormat[];
export const QUIZ_TIME_LIMITS = [10, 15, 20] as const;

export type QuizTimeLimitSec = (typeof QUIZ_TIME_LIMITS)[number];

export const QUIZ_BATCH_MAX_RETRIES = 2; // 混雑・一時エラー・出力崩れ時にやり直す回数
export const QUIZ_BATCH_RETRY_DEFAULT_MS = 12_000; // Retry-After が無いときの待ち時間
export const QUIZ_BATCH_RETRYABLE_STATUSES: readonly number[] = [429, 503, 504];
export const ONLINE_BATCH_RETRYABLE_STATUSES: readonly number[] = [409, 429, 502, 503, 504];

export function isValidDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (QUIZ_DIFFICULTIES as readonly string[]).includes(value);
}

export function isValidAnswerFormat(value: unknown): value is AnswerFormat {
  return typeof value === 'string' && (QUIZ_FORMATS as readonly string[]).includes(value);
}

export function isValidTimeLimitSec(value: unknown): value is QuizTimeLimitSec {
  return typeof value === 'number' && (QUIZ_TIME_LIMITS as readonly number[]).includes(value);
}

export function expectedChoiceCount(format: AnswerFormat): number {
  return format === 'ox' ? 2 : 4;
}

/** 問題文の重複判定用に空白を除去し小文字化する（1人用・グループ用で共通） */
export function normalizeQuizPrompt(prompt: string): string {
  return prompt.replace(/\s+/g, '').toLowerCase();
}

/** 1問の基本構造（問題文・選択肢数・正解位置・段階）が妥当かを検証する */
export function isValidQuizQuestionShape(
  q: unknown,
  expected?: { stage?: 'mob' | 'boss'; choiceCount?: number },
): q is QuizQuestion {
  if (!q || typeof q !== 'object') return false;
  const item = q as Partial<QuizQuestion>;
  if (typeof item.prompt !== 'string' || !item.prompt.trim()) return false;
  if (!Array.isArray(item.choices)) return false;
  const choiceCount = item.choices.length;
  if (expected?.choiceCount !== undefined) {
    if (choiceCount !== expected.choiceCount) return false;
  } else if (choiceCount !== 2 && choiceCount !== 4) {
    return false;
  }
  if (item.choices.some((c) => typeof c !== 'string' || !c.trim())) return false;
  if (
    typeof item.correctIndex !== 'number' ||
    !Number.isInteger(item.correctIndex) ||
    item.correctIndex < 0 ||
    item.correctIndex >= choiceCount
  ) {
    return false;
  }
  if (item.stage !== 'mob' && item.stage !== 'boss') return false;
  if (expected?.stage && item.stage !== expected.stage) return false;
  return true;
}

/** 既存問題文および同一配列内の重複を正規化キーで除去する */
export function dedupeQuizQuestions(
  questions: readonly QuizQuestion[],
  existingPrompts: Iterable<string> = [],
): QuizQuestion[] {
  const seen = new Set<string>();
  for (const prompt of existingPrompts) {
    seen.add(normalizeQuizPrompt(prompt));
  }
  const unique: QuizQuestion[] = [];
  for (const q of questions) {
    const key = normalizeQuizPrompt(q.prompt);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(q);
  }
  return unique;
}

export type QuizBatchValidationResult =
  | { ok: true; questions: QuizQuestion[] }
  | { ok: false; reason: 'format' | 'count'; questions: QuizQuestion[] };

/** 生成された1バッチの問題が、形式・段階・重複・必要件数を満たすかを検証する */
export function validateQuizBatch(
  rawQuestions: unknown,
  params: {
    expectedCount: number;
    stage: 'mob' | 'boss';
    format?: AnswerFormat;
    existingPrompts?: Iterable<string>;
  },
): QuizBatchValidationResult {
  if (!Array.isArray(rawQuestions)) {
    return { ok: false, reason: 'format', questions: [] };
  }
  const choiceCount = params.format ? expectedChoiceCount(params.format) : undefined;
  const validShape: QuizQuestion[] = [];
  for (const item of rawQuestions) {
    if (!isValidQuizQuestionShape(item, { stage: params.stage, choiceCount })) {
      return { ok: false, reason: 'format', questions: [] };
    }
    validShape.push(item);
  }
  const unique = dedupeQuizQuestions(validShape, params.existingPrompts);
  if (unique.length < params.expectedCount) {
    return { ok: false, reason: 'count', questions: unique };
  }
  return { ok: true, questions: unique.slice(0, params.expectedCount) };
}

// 漢数字も数として扱う（四番目・三ページ など）
const NUM = '(?:\\d+|[一二三四五六七八九十百]+)';
// 資料の中の場所や図表を指す名詞
const MATERIAL_PLACE = '(?:スライド|ページ|頁|資料|図|表|グラフ|式|コード|画像|例|項目|章|節)';

// 資料を手元に見ないと解けない問題文（ページ・スライド・図表などへの参照）を見分けるパターン
const MATERIAL_REFERENCE_PATTERNS: readonly RegExp[] = [
  /(?:^|[^a-z])p{1,2}\s*\.?\s*\d+(?![a-z])/i, // p4 / p.4 / P.12 / pp.3-5
  /(?<![a-z\d])\d+\s*p(?:\s*目|(?![a-z]))/i, // 4p / 4P目
  /page\s*\d/i, // page 4
  new RegExp(`スライド\\s*(?:番号|No\\.?)?\\s*${NUM}`, 'i'), // スライド4 / スライド番号4 / スライド四
  new RegExp(`${NUM}\\s*(?:番目|つ目|個目|枚目)\\s*の?\\s*${MATERIAL_PLACE}`), // 4番目のスライド / 2つ目の図
  /(?:最初|最後|冒頭|末尾|はじめ|終わり)の(?:スライド|ページ|資料|図|表|グラフ)/, // 最初のスライド / 最後のページ
  /第\s*\d+\s*回\s*(?:の|で|目)?\s*(?:講義|授業|資料|スライド)/, // 第3回の講義
  new RegExp(`${NUM}\\s*(?:ページ|頁|枚目)`), // 3ページ目 / 5枚目 / 四ページ
  /(?:スライド|講義資料|配布資料|資料|プリント|レジュメ|教科書|テキスト)\s*(?:の|で|に|中|内|上|では|には)/,
  /(?:上|下|次|左|右|前|先)の(?:図|表|グラフ|式|コード|例|画像|スライド)/,
  /この(?:図|表|グラフ|式|コード|画像|スライド|資料|ページ)/,
  /(?:図|表)\s*\d/, // 図3 / 表 2
  /上記|下記|前述|後述/,
  /本(?:講義|授業|資料|スライド)/,
  /(?:講義|授業)(?:で|中に|内で)(?:扱|紹介|説明|示|登場)/,
];

/** 問題文が資料（ページ・スライド・図表など）を見ないと解けない書き方になっているかを判定する */
export function referencesMaterial(prompt: string): boolean {
  const text = prompt.normalize('NFKC');
  return MATERIAL_REFERENCE_PATTERNS.some((pattern) => pattern.test(text));
}
