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

export interface ProgressiveQuizStartResult {
  /** 最初にバトル開始に使うバッチの結果（重複除去済み） */
  initial: Required<Omit<BatchResult, 'ranchWords'>> & { ranchWords?: RanchWordItem[] };
  /** 残りの全バッチの裏生成が完了すると解決する Promise */
  background: Promise<void>;
  /** ルーム作成後に裏バッチの到着ハンドラを接続する（接続前に届いた分も取りこぼさず即時通知） */
  attachFollowup: (handlers: {
    onBatch?: (batch: BatchResult) => void;
    onError?: (error: unknown) => void;
  }) => void;
}

/**
 * 全バッチを同時に開始し、最初の雑魚バッチ（通常は先頭2〜3問・extras無し）が届いた時点で即座に返す。
 * 3行まとめ（keyPoints）と牧場ワード（ranchWords）は勝利後まで不要なため、最後のバッチ（ボスバッチ）に分離する。
 * 残りのバッチは裏で並列継続し、完了するたびに attachFollowup で登録したハンドラへ重複除去済みの問題・まとめを渡す。
 */
export async function startProgressiveQuizGeneration(params: {
  idToken: string;
  batches: GenerationBatch[];
  format?: AnswerFormat;
  buildFormData: (
    batch: GenerationBatch,
    excludePrompts: string[],
    part: BatchPart | null,
    includeExtras: boolean,
  ) => FormData;
}): Promise<ProgressiveQuizStartResult> {
  const { batches, format, buildFormData } = params;
  if (batches.length === 0) {
    throw new QuizGenerationError('生成対象のバッチがありません');
  }

  const parts = assignBatchParts(batches);
  // まとめ・牧場ワードは最後のバッチ（ボス戦）へ分離し、先頭バッチの出力トークンを最小化する
  const extrasIndex = batches.length - 1;
  const results: (BatchResult | null)[] = batches.map(() => null);
  const receivedPrompts = () =>
    results.flatMap((r) => (r ? r.questions.map((q) => q.prompt) : []));

  const runBatch = async (index: number): Promise<{ index: number; result: BatchResult }> => {
    const batch = batches[index];
    const part = parts[index];
    const includeExtras = index === extrasIndex;
    const startedAt = Date.now();
    let attempt = await requestBatch(
      buildFormData(batch, [], part, includeExtras),
      batch,
      params.idToken,
      format,
    );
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
      `[quizBatch:progressive] ${index + 1}/${batches.length} (${batch.stage} ${batch.count}問) ${attempt.model ?? '?'} ${((Date.now() - startedAt) / 1000).toFixed(1)}秒`,
    );
    results[index] = attempt;
    return { index, result: attempt };
  };

  // 全バッチを同時に発射する
  const settledMap = new Map<number, Promise<{ index: number; result: BatchResult }>>();
  batches.forEach((_, idx) => {
    const p = runBatch(idx);
    // 先頭バッチ待ちの間に裏バッチが先に失敗しても unhandledRejection を防ぐ
    p.catch(() => {});
    settledMap.set(idx, p);
  });

  // 雑魚バッチ（無ければ全バッチ）のうち、最初に成功した1本が返った瞬間にバトル開始可能とする
  const starterIndices = batches
    .map((b, idx) => (b.stage === 'mob' ? idx : -1))
    .filter((idx) => idx >= 0);
  const firstPoolIndices = starterIndices.length > 0 ? starterIndices : batches.map((_, idx) => idx);

  const firstSuccess = await new Promise<{ index: number; result: BatchResult }>((resolve, reject) => {
    let remaining = firstPoolIndices.length;
    let resolved = false;
    let lastError: unknown = null;
    for (const idx of firstPoolIndices) {
      settledMap.get(idx)!.then(
        (val) => {
          if (resolved) return;
          resolved = true;
          resolve(val);
        },
        (err) => {
          lastError = err;
          remaining -= 1;
          if (!resolved && remaining === 0) {
            reject(lastError instanceof QuizGenerationError ? lastError : new QuizGenerationError(lastError));
          }
        },
      );
    }
  });

  const emittedQuestions: QuizQuestion[] = dedupeQuizQuestions(firstSuccess.result.questions);
  const initial: ProgressiveQuizStartResult['initial'] = {
    questions: emittedQuestions,
    keyPoints: firstSuccess.result.keyPoints ?? [],
    ranchWords: firstSuccess.result.ranchWords,
    model: firstSuccess.result.model ?? '',
  };

  // attachFollowup 呼び出し前に到着した裏バッチもバッファリングして取りこぼさない
  let batchHandler: ((batch: BatchResult) => void) | undefined;
  let errorHandler: ((error: unknown) => void) | undefined;
  const bufferedBatches: BatchResult[] = [];
  const bufferedErrors: unknown[] = [];

  const emitBatch = (payload: BatchResult) => {
    if (batchHandler) batchHandler(payload);
    else bufferedBatches.push(payload);
  };
  const emitError = (err: unknown) => {
    if (errorHandler) errorHandler(err);
    else bufferedErrors.push(err);
  };

  const followupPromises: Promise<void>[] = [];
  for (const [idx, promise] of settledMap.entries()) {
    if (idx === firstSuccess.index) continue;
    followupPromises.push(
      promise.then(
        ({ result }) => {
          const uniqueAdded = dedupeQuizQuestions(result.questions, emittedQuestions.map((q) => q.prompt));
          emittedQuestions.push(...uniqueAdded);
          emitBatch({
            questions: uniqueAdded,
            keyPoints: result.keyPoints,
            ranchWords: result.ranchWords,
            model: result.model,
          });
        },
        (err) => {
          emitError(err);
        },
      ),
    );
  }

  const background = Promise.all(followupPromises).then(() => undefined);
  const attachFollowup: ProgressiveQuizStartResult['attachFollowup'] = (handlers) => {
    batchHandler = handlers.onBatch;
    errorHandler = handlers.onError;
    if (batchHandler && bufferedBatches.length > 0) {
      const pending = bufferedBatches.splice(0, bufferedBatches.length);
      pending.forEach(batchHandler);
    }
    if (errorHandler && bufferedErrors.length > 0) {
      const pending = bufferedErrors.splice(0, bufferedErrors.length);
      pending.forEach(errorHandler);
    }
  };

  return { initial, background, attachFollowup };
}
