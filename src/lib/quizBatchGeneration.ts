// 1人用バトルの問題を、段階・問題数ごとに分けて順番に生成する（全部そろってからバトルを始める）
import type { QuizQuestion, RanchWordItem } from '@/types';

const FILL_REQUEST_TIMEOUT_MS = 75_000; // 1バッチあたりの待ち時間の上限
export const FILL_MAX_RETRIES = 2; // 混雑・一時エラー時に同じバッチをやり直す回数
export const FILL_RETRY_DEFAULT_MS = 12_000; // Retry-After が無いときの待ち時間
const RETRYABLE_STATUSES = [429, 503, 504]; // やり直す価値のあるHTTPステータス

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

// 1バッチを1回だけ取りに行く（時間切れ・通信エラー・混雑はやり直し対象）
async function requestBatch(body: FormData): Promise<BatchAttempt> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FILL_REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch('/api/generate-quiz', {
      method: 'POST',
      body,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data && Array.isArray(data.questions) && data.questions.length > 0) {
      return {
        kind: 'ok',
        questions: data.questions as QuizQuestion[],
        keyPoints: Array.isArray(data.keyPoints) ? data.keyPoints : undefined,
        ranchWords: Array.isArray(data.ranchWords) ? data.ranchWords : undefined,
        model: typeof data.model === 'string' ? data.model : undefined,
      };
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

// 全バッチを順番に生成する。前のバッチの問題文を渡して重複を避ける。1つでも失敗したら止める
export async function generateAllQuestions(params: {
  batches: GenerationBatch[];
  buildFormData: (batch: GenerationBatch, excludePrompts: string[]) => FormData;
  onProgress?: (doneBatches: number, totalBatches: number) => void;
}): Promise<Required<Omit<BatchResult, 'ranchWords'>> & { ranchWords?: RanchWordItem[] }> {
  const { batches, buildFormData, onProgress } = params;
  const questions: QuizQuestion[] = [];
  let keyPoints: string[] = [];
  let ranchWords: RanchWordItem[] | undefined;
  let model = '';

  onProgress?.(0, batches.length);
  for (const [index, batch] of batches.entries()) {
    const prompts = () => questions.map((q) => q.prompt);
    let attempt = await requestBatch(buildFormData(batch, prompts()));
    for (let retry = 0; attempt.kind === 'retry' && retry < FILL_MAX_RETRIES; retry++) {
      await wait(attempt.delayMs);
      attempt = await requestBatch(buildFormData(batch, prompts()));
    }
    if (attempt.kind !== 'ok') throw new QuizGenerationError(attempt.reason);
    questions.push(...attempt.questions);
    if (keyPoints.length === 0 && attempt.keyPoints) keyPoints = attempt.keyPoints;
    if (!ranchWords && attempt.ranchWords) ranchWords = attempt.ranchWords;
    if (!model && attempt.model) model = attempt.model;
    onProgress?.(index + 1, batches.length);
  }
  return { questions, keyPoints, ranchWords, model };
}
