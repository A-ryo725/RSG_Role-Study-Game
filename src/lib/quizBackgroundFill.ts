// バトル開始後に残りの問題を裏で生成し、ルームへ追加する
import type { QuizQuestion } from '@/types';

const FILL_REQUEST_TIMEOUT_MS = 75_000; // 1バッチあたりの待ち時間の上限

export interface GenerationBatch {
  stage: 'mob' | 'boss';
  count: number;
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
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FILL_REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch('/api/generate-quiz', {
        method: 'POST',
        body: buildFormData(batch, [...knownPrompts]),
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !Array.isArray(data.questions) || data.questions.length === 0) {
        console.warn(
          `[quizBackgroundFill] ${batch.stage}×${batch.count} の生成に失敗したため残りを中止します`,
          data?.error || `HTTP ${res.status}`,
        );
        return;
      }
      const questions = data.questions as QuizQuestion[];
      append(roomId, questions);
      for (const q of questions) knownPrompts.push(q.prompt);
    } catch (err) {
      console.warn(
        `[quizBackgroundFill] ${batch.stage}×${batch.count} の生成で通信エラーが起きたため残りを中止します`,
        err,
      );
      return;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
