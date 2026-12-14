import 'server-only';
import { RoomError } from '../roomContracts';
import {
  isValidQuizQuestionShape,
  isValidTimeLimitSec,
  type QuizTimeLimitSec,
} from '../quizValidation';
import type { QuizQuestion } from '@/types';

export interface PreparedQuiz { questions: QuizQuestion[]; timeLimitSec: QuizTimeLimitSec; difficulty?: 'easy' | 'normal' | 'hard'; format?: '4choice' | 'ox' }

/** AIの出力も未信頼の入力。保存する属性を選び、Firestoreの文書上限内に収める。 */
export function validatePreparedQuiz(questions: QuizQuestion[], timeLimitSec: unknown): PreparedQuiz {
  if (!isValidTimeLimitSec(timeLimitSec) || !Array.isArray(questions) ||
      questions.length < 1 || questions.length > 100) throw new RoomError(400, '問題設定を確認してください。');
  const text = (v: unknown, max: number): string => {
    if (typeof v !== 'string' || v.length > max) throw new RoomError(502, '生成された問題の形式を確認できませんでした。');
    return v;
  };
  const clean = questions.map((q, i) => {
    if (!isValidQuizQuestionShape(q)) throw new RoomError(502, '生成された問題の形式を確認できませんでした。');
    const prompt = text(q.prompt, 4000);
    return { id: String(i), pageNumber: Number.isInteger(q.pageNumber) ? q.pageNumber : 0,
      prompt, choices: q.choices.map(c => text(c, 2000)), correctIndex: q.correctIndex,
      shortHint: text(q.shortHint, 2000), evidence: text(q.evidence, 8000), stage: q.stage };
  });
  if (Buffer.byteLength(JSON.stringify(clean)) > 700_000) throw new RoomError(502, '生成された問題が大きすぎます。');
  return { questions: clean, timeLimitSec };
}
