import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILL_RETRY_DEFAULT_MS, isRetryableStatus, retryDelayMs } from './quizBatchGeneration.ts';

test('混雑・一時エラーのステータスだけやり直す', () => {
  assert.equal(isRetryableStatus(429), true);
  assert.equal(isRetryableStatus(503), true);
  assert.equal(isRetryableStatus(504), true);
  assert.equal(isRetryableStatus(400), false);
  assert.equal(isRetryableStatus(500), false);
});

test('Retry-After が秒数ならその秒数だけ待つ', () => {
  assert.equal(retryDelayMs('30'), 30_000);
  assert.equal(retryDelayMs(' 5 '), 5_000);
  assert.equal(retryDelayMs('0'), 0);
});

test('Retry-After が無い・日付形式なら既定の待ち時間', () => {
  assert.equal(retryDelayMs(null), FILL_RETRY_DEFAULT_MS);
  assert.equal(retryDelayMs(undefined), FILL_RETRY_DEFAULT_MS);
  assert.equal(retryDelayMs(''), FILL_RETRY_DEFAULT_MS);
  assert.equal(retryDelayMs('Wed, 21 Oct 2026 07:28:00 GMT'), FILL_RETRY_DEFAULT_MS);
});

import { generateAllQuestions, QuizGenerationError } from './quizBatchGeneration.ts';

type Reply = { status: number; body: unknown; retryAfter?: string };
function mockFetch(replies: Reply[]) {
  const sent: FormData[] = [];
  globalThis.fetch = (async (_url: string, init: { body: FormData }) => {
    sent.push(init.body);
    const r = replies.shift();
    if (!r) throw new Error('unexpected fetch');
    return new Response(JSON.stringify(r.body), {
      status: r.status,
      headers: r.retryAfter ? { 'Retry-After': r.retryAfter } : {},
    });
  }) as unknown as typeof fetch;
  return sent;
}
const q = (prompt: string) => ({ id: prompt, prompt, choices: ['a', 'b'], correctIndex: 0, pageNumber: 1, shortHint: '', evidence: '', stage: 'mob' });
const build = (batch: { stage: string; count: number }, exclude: string[]) => {
  const fd = new FormData();
  fd.append('stage', batch.stage);
  fd.append('excludePrompts', JSON.stringify(exclude));
  return fd;
};

test('全バッチを順番に作り、前の問題文を除外リストとして渡す', async () => {
  const sent = mockFetch([
    { status: 200, body: { questions: [q('A')], keyPoints: ['k'], model: 'm' } },
    { status: 200, body: { questions: [q('B')] } },
  ]);
  const progress: string[] = [];
  const r = await generateAllQuestions({
    batches: [{ stage: 'mob', count: 1 }, { stage: 'boss', count: 1 }],
    buildFormData: build,
    onProgress: (d, t) => progress.push(`${d}/${t}`),
  });
  assert.deepEqual(r.questions.map((x) => x.prompt), ['A', 'B']);
  assert.deepEqual(r.keyPoints, ['k']);
  assert.equal(r.model, 'm');
  assert.equal(sent[1].get('excludePrompts'), JSON.stringify(['A']));
  assert.deepEqual(progress, ['0/2', '1/2', '2/2']);
});

test('混雑(429)はやり直し、それ以外の失敗はエラーで止める', async () => {
  mockFetch([
    { status: 429, body: { error: '混雑' }, retryAfter: '0' },
    { status: 200, body: { questions: [q('A')] } },
    { status: 400, body: { error: '形式エラー' } },
  ]);
  await assert.rejects(
    generateAllQuestions({
      batches: [{ stage: 'mob', count: 1 }, { stage: 'boss', count: 1 }],
      buildFormData: build,
    }),
    (e: unknown) => e instanceof QuizGenerationError && e.reason === '形式エラー',
  );
});
