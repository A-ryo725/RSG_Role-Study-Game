import 'server-only';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminServices } from './firebaseAdmin';
import { requireRoomUser } from './roomApi';
import { boundedForm } from './materialRoom';
import { generateMaterialQuiz } from './materialQuiz';
import { validatePreparedQuiz } from './preparedQuiz';
import { consumeRoomQuota } from './roomService';
import { RoomError, validateRoomId } from '../roomContracts';
import { BATTLE_PLANS, planGenerationBatches } from '../battle/progress';
import { validateQuizBatch } from '../quizValidation';
import type { AnswerFormat, Difficulty, QuizQuestion } from '@/types';

export async function handleRoomGeneration(request: Request, roomId: string,
  generate = (form: FormData) => generateMaterialQuiz(form, { allowBatchOptions: true })) {
  const headers = { 'Cache-Control': 'no-store' };
  const lease = randomUUID();
  let claimed = false;
  let releaseLease: (() => Promise<void>) | undefined;
  try {
    const uid = await requireRoomUser(request);
    const { db } = getAdminServices();
    const secretRef = db.doc(`roomSecrets/${validateRoomId(roomId)}`);
    const roomRef = db.doc(`rooms/${roomId}`);
    releaseLease = () => db.runTransaction(async tx => {
      const current = await tx.get(secretRef);
      if (current.data()?.generationLease === lease) tx.update(secretRef, { generationLease: null });
    });
    const form = await boundedForm(request);
    const claim = await db.runTransaction(async tx => {
      const [room, secret, member] = await Promise.all([tx.get(roomRef), tx.get(secretRef), tx.get(roomRef.collection('members').doc(uid))]);
      const data = room.data();
      if (!data || !member.exists || data.hostUid !== uid) throw new RoomError(403, 'ホストだけが問題を追加生成できます。');
      if (data.expiresAt.toMillis() <= Date.now() || data.status === 'finished') throw new RoomError(410, 'このルームの生成受付は終了しています。');
      if (data.battleVersion !== 2) throw new RoomError(409, 'このルームは追加生成に対応していません。');
      const saved = secret.data()!;
      const batches = planGenerationBatches(BATTLE_PLANS[data.difficulty as Difficulty]);
      const batch = batches[saved.generationBatch];
      if (!batch) return null;
      if (saved.generationLease && saved.generationLeaseUntil.toMillis() > Date.now()) throw new RoomError(409, '問題を生成中です。', 5);
      tx.update(secretRef, { generationLease: lease, generationLeaseUntil: Timestamp.fromMillis(Date.now() + 90_000) });
      return { batch, index: saved.generationBatch, title: data.lectureTitle,
        difficulty: data.difficulty, questions: saved.questions as QuizQuestion[], timeLimitSec: saved.timeLimitSec };
    });
    if (!claim) return Response.json({ complete: true }, { headers });
    claimed = true;
    await consumeRoomQuota(uid, 'generate');
    const format: AnswerFormat = claim.questions[0].choices.length === 2 ? 'ox' : '4choice';
    form.set('stage', claim.batch.stage);
    form.set('count', String(claim.batch.count));
    form.set('lectureTitle', claim.title);
    form.set('difficulty', claim.difficulty);
    form.set('format', format);
    form.set('includeExtras', 'false');
    form.set('excludePrompts', JSON.stringify(claim.questions.map(q => q.prompt)));
    const result = await generate(form);
    if (result instanceof Response) throw new RoomError(result.status, '追加問題を生成できませんでした。再試行してください。');
    const prepared = validatePreparedQuiz(result.questions, claim.timeLimitSec);
    const batchCheck = validateQuizBatch(prepared.questions, {
      expectedCount: claim.batch.count,
      stage: claim.batch.stage,
      format,
      existingPrompts: claim.questions.map(q => q.prompt),
    });
    if (!batchCheck.ok) throw new RoomError(502, '生成された問題数・段階・回答形式を確認できませんでした。再試行してください。');
    const added = batchCheck.questions;
    return await db.runTransaction(async tx => {
      const [room, secret] = await Promise.all([tx.get(roomRef), tx.get(secretRef)]);
      const saved = secret.data()!;
      if (saved.generationLease !== lease || saved.generationBatch !== claim.index) throw new RoomError(409, '生成状態が更新されました。');
      if (room.data()!.status === 'finished' || room.data()!.expiresAt.toMillis() <= Date.now()) throw new RoomError(410, '生成受付は終了しています。');
      const questions = [...saved.questions, ...added.map((q,i) => ({ ...q, id: String(saved.questions.length + i) }))];
      validatePreparedQuiz(questions, claim.timeLimitSec);
      const next = claim.index + 1;
      const complete = next >= planGenerationBatches(BATTLE_PLANS[claim.difficulty as Difficulty]).length;
      tx.update(secretRef, { questions, generationBatch: next, generationLease: null });
      tx.update(roomRef, { questionCount: questions.length, generationComplete: complete });
      return Response.json({ questionCount: questions.length, complete }, { headers });
    });
  } catch (error) {
    if (claimed) await releaseLease?.().catch(() => {});
    const status = error instanceof RoomError ? error.status : 503;
    return Response.json({ error: error instanceof RoomError ? error.message : '追加生成に失敗しました。接続を確認してください。' },
      { status, headers: { ...headers, ...(error instanceof RoomError && error.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {}) } });
  }
}
