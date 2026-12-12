import 'server-only';
import { RoomError } from '../roomContracts';
import type { QuizQuestion } from '@/types';

export interface PreparedQuiz { questions: QuizQuestion[]; timeLimitSec: 10 | 15 | 20; difficulty?: 'easy' | 'normal' | 'hard' }

/** AIの出力も未信頼の入力。保存する属性を選び、Firestoreの文書上限内に収める。 */
export function validatePreparedQuiz(questions: QuizQuestion[], timeLimitSec: unknown): PreparedQuiz {
  if (![10, 15, 20].includes(timeLimitSec as number) || !Array.isArray(questions) ||
      questions.length < 1 || questions.length > 100) throw new RoomError(400, '問題設定を確認してください。');
  const text = (v: unknown, max: number): string => {
    if (typeof v !== 'string' || v.length > max) throw new RoomError(502, '生成された問題の形式を確認できませんでした。');
    return v;
  };
  const clean = questions.map((q, i) => {
    if (!q || !Array.isArray(q.choices) || ![2, 4].includes(q.choices.length) ||
        !Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.choices.length ||
        !['mob', 'boss'].includes(q.stage)) throw new RoomError(502, '生成された問題の形式を確認できませんでした。');
    const prompt = text(q.prompt, 4000);
    if (!prompt.trim()) throw new RoomError(502, '生成された問題が空です。');
    return { id: String(i), pageNumber: Number.isInteger(q.pageNumber) ? q.pageNumber : 0,
      prompt, choices: q.choices.map(c => text(c, 2000)), correctIndex: q.correctIndex,
      shortHint: text(q.shortHint, 2000), evidence: text(q.evidence, 8000), stage: q.stage };
  });
  if (Buffer.byteLength(JSON.stringify(clean)) > 700_000) throw new RoomError(502, '生成された問題が大きすぎます。');
  return { questions: clean, timeLimitSec: timeLimitSec as 10 | 15 | 20 };
}
