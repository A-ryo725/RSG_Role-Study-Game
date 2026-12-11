// バトル開始後に残りの問題を裏で生成し、ルームへ追加する
import type { QuizQuestion } from '@/types';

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

type BatchAttempt =
  | { kind: 'ok'; questions: QuizQuestion[] }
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
      return { kind: 'ok', questions: data.questions as QuizQuestion[] };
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

export async function fillRemainingQuestions(params: {
  roomId: string;
  batches: GenerationBatch[];
  buildFormData: (batch: GenerationBatch, excludePrompts: string[]) => FormData;
  initialPrompts: string[];
  append: (roomId: string, qs: QuizQuestion[]) => void;
}): Promise<void> {
  const { roomId, batches, buildFormData, append } = params;
  const knownPrompts = [...params.initialPrompts];

  for (const batch of batches) {
    let attempt = await requestBatch(buildFormData(batch, [...knownPrompts]));
    for (let retry = 0; attempt.kind === 'retry' && retry < FILL_MAX_RETRIES; retry++) {
      await wait(attempt.delayMs);
      attempt = await requestBatch(buildFormData(batch, [...knownPrompts]));
    }
    if (attempt.kind !== 'ok') {
      console.warn(
        `[quizBackgroundFill] ${batch.stage}×${batch.count} の生成に失敗したため残りを中止します`,
        attempt.reason,
      );
      return;
    }
    append(roomId, attempt.questions);
    for (const q of attempt.questions) knownPrompts.push(q.prompt);
  }
}
