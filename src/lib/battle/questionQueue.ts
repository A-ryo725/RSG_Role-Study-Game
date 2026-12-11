import type { QuizQuestion } from '../../types/index.ts';

export type PickNextQuestionParams = {
  pool: readonly QuizQuestion[];
  askedIds: ReadonlySet<string>;
  missedQueue: readonly string[];
  wantStage: 'mob' | 'boss';
  turn: number;
};

export function pickNextQuestion(params: PickNextQuestionParams): {
  question: QuizQuestion;
  fromMissed: boolean;
} {
  const { pool, askedIds, missedQueue, wantStage, turn } = params;
  const unasked = pool.filter((q) => !askedIds.has(q.id));
  const preferred = unasked.find((q) => q.stage === wantStage) ?? unasked[0];
  if (preferred) return { question: preferred, fromMissed: false };

  for (const id of missedQueue) {
    const missed = pool.find((q) => q.id === id);
    if (missed) return { question: missed, fromMissed: true };
  }

  return { question: pool[turn % pool.length], fromMissed: false };
}

export function updateMissedQueue(
  queue: readonly string[],
  questionId: string,
  opts: { missed: boolean; fromMissed: boolean },
): string[] {
  const next = opts.fromMissed ? queue.filter((id) => id !== questionId) : [...queue];
  if (opts.missed && !next.includes(questionId)) next.push(questionId);
  return next;
}
