import 'server-only';
import { generateMaterialQuiz } from './materialQuiz';
import { requireRoomUser } from './roomApi';
import { consumeRoomQuota, createLobby } from './roomService';
import { validatePreparedQuiz } from './preparedQuiz';
import { RoomError, validateRoomText } from '../roomContracts';
import { classifyGeminiError } from '../geminiQuiz';
import { BATTLE_PLANS, planGenerationBatches } from '../battle/progress';
import {
  isValidAnswerFormat,
  isValidDifficulty,
  isValidTimeLimitSec,
  validateQuizBatch,
} from '../quizValidation';

// Vercelのリクエスト上限より小さく制限する。Content-Lengthだけを信用しない。
const MAX_BODY = 4 * 1024 * 1024;
export async function boundedForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new RoomError(400, '資料を入力してください。');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); throw new RoomError(413, '送信内容は合計4MB未満にしてください。資料を軽量なテキストへまとめてください。'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return await new Response(Buffer.concat(chunks), { headers: { 'Content-Type': request.headers.get('content-type') ?? '' } }).formData(); }
  catch { throw new RoomError(400, '資料の送信形式を確認してください。'); }
}

/** generateの差し替えはサーバーテスト専用。HTTPから選択する入口は設けない。 */
type MaterialGenerator = (form: FormData) => Promise<Response | Exclude<Awaited<ReturnType<typeof generateMaterialQuiz>>, Response>>;
export async function handleMaterialRoom(request: Request, generate: MaterialGenerator = form => generateMaterialQuiz(form, { allowBatchOptions: true })) {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    const uid = await requireRoomUser(request);
    await consumeRoomQuota(uid, 'create');
    const form = await boundedForm(request);
    const title = validateRoomText(form.get('lectureTitle'), 80, '講義名');
    const nickname = validateRoomText(form.get('nickname'), 16, '表示名');
    const difficulty = form.get('difficulty');
    const format = form.get('format');
    if (!isValidDifficulty(difficulty) || !isValidAnswerFormat(format)) {
      throw new RoomError(400, '出題設定を確認してください。');
    }
    const limit = Number(form.get('timeLimitSec'));
    if (!isValidTimeLimitSec(limit)) throw new RoomError(400, '制限時間を確認してください。');
    form.set('stage', 'mob');
    const initialCount = planGenerationBatches(BATTLE_PLANS[difficulty])[0].count;
    form.set('count', String(initialCount));
    form.set('includeExtras', 'false');
    form.delete('excludePrompts');
    const result = await generate(form);
    if (result instanceof Response) return new Response(result.body, { status: result.status, headers: { ...headers, 'Content-Type': 'application/json' } });
    const quiz = validatePreparedQuiz(result.questions, limit);
    const batchCheck = validateQuizBatch(quiz.questions, {
      expectedCount: initialCount,
      stage: 'mob',
      format,
    });
    if (!batchCheck.ok) {
      throw new RoomError(
        502,
        batchCheck.reason === 'format'
          ? '生成された問題の段階または回答形式を確認できませんでした。再試行してください。'
          : `重複しない最初の雑魚戦${initialCount}問を準備できませんでした。再試行してください。`,
      );
    }
    quiz.questions = batchCheck.questions;
    quiz.difficulty = difficulty;
    quiz.format = format;
    // 問題と招待情報を同一バッチで保存。正解を含む生成結果はブラウザへ返さない。
    const room = await createLobby(uid, { lectureTitle: title, nickname }, quiz);
    return Response.json({ ...room, questionCount: quiz.questions.length }, { status: 201, headers });
  } catch (error) {
    if (error instanceof RoomError) return Response.json({ error: error.message }, { status: error.status,
      headers: { ...headers, ...(error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {}) } });
    // GeminiのSDK本文や入力資料をログへ出さない。
    const classified = classifyGeminiError(error);
    return Response.json({ error: classified.status === 500 ? '問題生成または保存に失敗しました。設定や接続を確認してください。' : classified.message }, { status: classified.status, headers });
  }
}
