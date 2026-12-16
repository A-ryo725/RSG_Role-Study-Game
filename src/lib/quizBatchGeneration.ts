// 1人用バトルの問題を、段階・問題数ごとに分けて同時に生成する（全部そろってからバトルを始める）
import type { AnswerFormat, QuizQuestion, RanchWordItem } from '../types/index.ts';
import {
  dedupeQuizQuestions,
  QUIZ_BATCH_MAX_RETRIES,
  QUIZ_BATCH_RETRY_DEFAULT_MS,
  QUIZ_BATCH_RETRYABLE_STATUSES,
  validateQuizBatch,
} from './quizValidation.ts';

const FILL_REQUEST_TIMEOUT_MS = 75_000; // 1バッチあたりの待ち時間の上限
export const FILL_MAX_RETRIES = QUIZ_BATCH_MAX_RETRIES; // 混雑・一時エラー時に同じバッチをやり直す回数
export const FILL_RETRY_DEFAULT_MS = QUIZ_BATCH_RETRY_DEFAULT_MS; // Retry-After が無いときの待ち時間
const RETRYABLE_STATUSES = QUIZ_BATCH_RETRYABLE_STATUSES; // やり直す価値のあるHTTPステータス

export interface GenerationBatch {
  stage: 'mob' | 'boss';
  count: number;
}

// やり直す価値のあるHTTPステータスか
export function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUSES.includes(status);
}

// 次のやり直しまでの待ち時間（Retry-After が秒数ならそれに従う）
export function retryDelayMs(retryAfterHeader: string | null | undefined): number {
  const trimmed = (retryAfterHeader ?? '').trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
  return FILL_RETRY_DEFAULT_MS;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

interface BatchResult {
  questions: QuizQuestion[];
  keyPoints?: string[];
  ranchWords?: RanchWordItem[];
  model?: string;
}

type BatchAttempt =
  | ({ kind: 'ok' } & BatchResult)
  | { kind: 'retry'; delayMs: number; reason: unknown }
  | { kind: 'fail'; reason: unknown };

// 1バッチを1回だけ取りに行く（時間切れ・通信エラー・混雑・出力崩れはやり直し対象）
async function requestBatch(
  body: FormData,
  batch: GenerationBatch,
  idToken: string,
  format?: AnswerFormat,
): Promise<BatchAttempt> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FILL_REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch('/api/generate-quiz', {
      headers: { Authorization: `Bearer ${idToken}` },
      method: 'POST',
      body,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data) {
      const validation = validateQuizBatch(data.questions, {
        expectedCount: batch.count,
        stage: batch.stage,
        format,
      });
      if (validation.ok) {
        return {
          kind: 'ok',
          questions: validation.questions,
          keyPoints: Array.isArray(data.keyPoints) ? data.keyPoints : undefined,
          ranchWords: Array.isArray(data.ranchWords) ? data.ranchWords : undefined,
          model: typeof data.model === 'string' ? data.model : undefined,
        };
      }
      const reason =
        validation.reason === 'format'
          ? '生成された問題の形式を確認できませんでした'
          : `必要な問題数（${batch.count}問）を生成できませんでした`;
      return { kind: 'retry', delayMs: retryDelayMs(res.headers.get('Retry-After')), reason };
    }
    const reason = data?.error || `HTTP ${res.status}`;
    if (isRetryableStatus(res.status)) {
      return { kind: 'retry', delayMs: retryDelayMs(res.headers.get('Retry-After')), reason };
    }
    return { kind: 'fail', reason };
  } catch (err) {
    // 通信エラーや自前の時間切れ（AbortError）は一時的なものとしてやり直す
    return { kind: 'retry', delayMs: FILL_RETRY_DEFAULT_MS, reason: err };
  } finally {
    clearTimeout(timeoutId);
  }
}

export class QuizGenerationError extends Error {
  readonly reason: unknown;
  constructor(reason: unknown) {
    super(typeof reason === 'string' ? reason : 'クイズ生成に失敗しました');
    this.reason = reason;
  }
}

/** 各バッチの担当範囲。雑魚戦は資料を等分した範囲を1つずつ受け持ち、ボス戦は資料全体から作る */
export interface BatchPart {
  index: number; // 1始まり
  total: number;
}

export function assignBatchParts(batches: GenerationBatch[]): (BatchPart | null)[] {
  const mobTotal = batches.filter((b) => b.stage === 'mob').length;
  let mobIndex = 0;
  return batches.map((b) => {
    if (b.stage !== 'mob' || mobTotal < 2) return null;
    mobIndex += 1;
    return { index: mobIndex, total: mobTotal };
  });
}

/**
 * 全バッチを同時に生成する（待ち時間がほぼ1回分になる）。
 * 重複を防ぐため、雑魚戦の各バッチには資料の担当範囲を渡す。やり直すときは、その時点で届いている問題文を除外リストとして渡す。
 * 1つでも失敗したら止める。完全に同じ問題文はまとめて1問にする。
 */
export async function generateAllQuestions(params: {
  idToken: string;
  batches: GenerationBatch[];
  format?: AnswerFormat;
  buildFormData: (
    batch: GenerationBatch,
    excludePrompts: string[],
    part: BatchPart | null,
    includeExtras: boolean,
  ) => FormData;
  onProgress?: (doneBatches: number, totalBatches: number) => void;
}): Promise<Required<Omit<BatchResult, 'ranchWords'>> & { ranchWords?: RanchWordItem[] }> {
  const { batches, format, buildFormData, onProgress } = params;
  const parts = assignBatchParts(batches);
  const results: (BatchResult | null)[] = batches.map(() => null);
  const receivedPrompts = () =>
    results.flatMap((r) => (r ? r.questions.map((q) => q.prompt) : []));
  let done = 0;

  const runBatch = async (index: number) => {
    const batch = batches[index];
    const part = parts[index];
    const includeExtras = index === 0;
    const startedAt = Date.now();
    let attempt = await requestBatch(buildFormData(batch, [], part, includeExtras), batch, params.idToken, format);
    for (let retry = 0; attempt.kind === 'retry' && retry < FILL_MAX_RETRIES; retry++) {
      await wait(attempt.delayMs);
      attempt = await requestBatch(
        buildFormData(batch, receivedPrompts(), part, includeExtras),
        batch,
        params.idToken,
        format,
      );
    }
    if (attempt.kind !== 'ok') throw new QuizGenerationError(attempt.reason);
    console.info(
      `[quizBatch] ${index + 1}/${batches.length} (${batch.stage} ${batch.count}問) ${attempt.model ?? '?'} ${((Date.now() - startedAt) / 1000).toFixed(1)}秒`
    );
    results[index] = attempt;
    done += 1;
    onProgress?.(done, batches.length);
  };

  onProgress?.(0, batches.length);
  await Promise.all(batches.map((_, index) => runBatch(index)));

  // バッチの並び順（雑魚→ボス）で結合し、共通の正規化ルールで重複を除去する
  const combined: QuizQuestion[] = [];
  let keyPoints: string[] = [];
  let ranchWords: RanchWordItem[] | undefined;
  let model = '';
  for (const result of results) {
    if (!result) continue;
    combined.push(...result.questions);
    if (keyPoints.length === 0 && result.keyPoints && result.keyPoints.length > 0) {
      keyPoints = result.keyPoints;
    }
    if (!ranchWords && result.ranchWords && result.ranchWords.length > 0) {
      ranchWords = result.ranchWords;
    }
    if (!model && result.model) model = result.model;
  }
  const questions = dedupeQuizQuestions(combined);
  return { questions, keyPoints, ranchWords, model };
}
