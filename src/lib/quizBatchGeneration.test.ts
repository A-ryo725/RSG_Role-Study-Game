import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILL_RETRY_DEFAULT_MS, isRetryableStatus, retryDelayMs } from './quizBatchGeneration.ts';

test('混雑・一時エラーのステータスだけやり直す', () => {
  assert.equal(isRetryableStatus(429), true);
  assert.equal(isRetryableStatus(503), true);
  assert.equal(isRetryableStatus(504), true);
  assert.equal(isRetryableStatus(400), false);
  assert.equal(isRetryableStatus(401), false);
  assert.equal(isRetryableStatus(403), false);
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

import {
  assignBatchParts,
  generateAllQuestions,
  QuizGenerationError,
  startProgressiveQuizGeneration,
} from './quizBatchGeneration.ts';

type Reply = { status: number; body: unknown; retryAfter?: string; delayMs?: number };
// stage ごとに返答を用意する（同時に送るため、届く順番に頼らない）
function mockFetch(repliesByStage: Record<string, Reply[]>) {
  const sent: FormData[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  globalThis.fetch = (async (_url: string, init: { body: FormData; headers: HeadersInit }) => {
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test-token');
    sent.push(init.body);
    const key = `${init.body.get('stage')}${init.body.get('partIndex') ?? ''}`;
    const r = repliesByStage[key]?.shift();
    if (!r) throw new Error(`unexpected fetch: ${key}`);
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, r.delayMs ?? 5));
    inFlight -= 1;
    return new Response(JSON.stringify(r.body), {
      status: r.status,
      headers: r.retryAfter ? { 'Retry-After': r.retryAfter } : {},
    });
  }) as unknown as typeof fetch;
  return { sent, maxInFlight: () => maxInFlight };
}
const q = (prompt: string, stage: 'mob' | 'boss' = 'mob', choices: string[] = ['a', 'b']) => ({
  id: prompt,
  prompt,
  choices,
  correctIndex: 0,
  pageNumber: 1,
  shortHint: '',
  evidence: '',
  stage,
});
const build = (
  batch: { stage: string; count: number },
  exclude: string[],
  part: { index: number; total: number } | null,
  includeExtras: boolean,
) => {
  const fd = new FormData();
  fd.append('stage', batch.stage);
  fd.append('excludePrompts', JSON.stringify(exclude));
  fd.append('includeExtras', includeExtras ? 'true' : 'false');
  if (part) fd.append('partIndex', String(part.index));
  return fd;
};

test('雑魚戦が2回以上なら資料の担当範囲を割り当て、ボス戦は全体から', () => {
  assert.deepEqual(
    assignBatchParts([
      { stage: 'mob', count: 10 },
      { stage: 'mob', count: 10 },
      { stage: 'boss', count: 7 },
    ]),
    [{ index: 1, total: 2 }, { index: 2, total: 2 }, null],
  );
  assert.deepEqual(assignBatchParts([{ stage: 'mob', count: 10 }, { stage: 'boss', count: 5 }]), [null, null]);
});

test('全バッチを同時に送り、届いた順ではなくバッチ順（雑魚→ボス）で結合する', async () => {
  const mock = mockFetch({
    mob1: [{ status: 200, body: { questions: [q('A', 'mob')], keyPoints: ['k'], model: 'm' }, delayMs: 30 }],
    mob2: [{ status: 200, body: { questions: [q('B', 'mob')] }, delayMs: 5 }],
    boss: [{ status: 200, body: { questions: [q('C', 'boss')] }, delayMs: 10 }],
  });
  const progress: string[] = [];
  const r = await generateAllQuestions({
    idToken: 'test-token',
    batches: [{ stage: 'mob', count: 1 }, { stage: 'mob', count: 1 }, { stage: 'boss', count: 1 }],
    format: 'ox',
    buildFormData: build,
    onProgress: (d, t) => progress.push(`${d}/${t}`),
  });
  assert.equal(mock.maxInFlight(), 3);
  assert.deepEqual(r.questions.map((x) => x.prompt), ['A', 'B', 'C']);
  assert.deepEqual(r.keyPoints, ['k']);
  assert.equal(r.model, 'm');
  assert.deepEqual(progress, ['0/3', '1/3', '2/3', '3/3']);
  assert.deepEqual(
    mock.sent.map((fd) => fd.get('includeExtras')),
    ['true', 'false', 'false'],
  );
});

test('同じ問題文はまとめて1問にする', async () => {
  mockFetch({
    mob: [{ status: 200, body: { questions: [q('A', 'mob'), q('B', 'mob')] } }],
    boss: [{ status: 200, body: { questions: [q(' A ', 'boss'), q('C', 'boss')] } }],
  });
  const r = await generateAllQuestions({
    idToken: 'test-token',
    batches: [{ stage: 'mob', count: 2 }, { stage: 'boss', count: 2 }],
    buildFormData: build,
  });
  assert.deepEqual(r.questions.map((x) => x.prompt), ['A', 'B', 'C']);
});

test('やり直すときは、届いている問題文を除外リストとして渡す', async () => {
  const mock = mockFetch({
    mob: [{ status: 200, body: { questions: [q('A', 'mob')] }, delayMs: 1 }],
    boss: [
      { status: 429, body: { error: '混雑' }, retryAfter: '0', delayMs: 10 },
      { status: 200, body: { questions: [q('C', 'boss')] } },
    ],
  });
  const r = await generateAllQuestions({
    idToken: 'test-token',
    batches: [{ stage: 'mob', count: 1 }, { stage: 'boss', count: 1 }],
    buildFormData: build,
  });
  assert.deepEqual(r.questions.map((x) => x.prompt), ['A', 'C']);
  assert.equal(mock.sent.at(-1)?.get('excludePrompts'), JSON.stringify(['A']));
});

test('件数不足や回答形式不一致のバッチはやり直して復旧できる', async () => {
  mockFetch({
    mob: [
      { status: 200, body: { questions: [q('A', 'mob', ['1', '2'])] }, retryAfter: '0' },
      { status: 200, body: { questions: [q('A', 'mob', ['1', '2', '3', '4']), q('B', 'mob', ['1', '2', '3', '4'])] } },
    ],
    boss: [{ status: 200, body: { questions: [q('C', 'boss', ['1', '2', '3', '4'])] } }],
  });
  const r = await generateAllQuestions({
    idToken: 'test-token',
    batches: [{ stage: 'mob', count: 2 }, { stage: 'boss', count: 1 }],
    format: '4choice',
    buildFormData: build,
  });
  assert.deepEqual(r.questions.map((x) => x.prompt), ['A', 'B', 'C']);
});

test('混雑以外の失敗はエラーで止める', async () => {
  mockFetch({
    mob: [{ status: 200, body: { questions: [q('A', 'mob')] } }],
    boss: [{ status: 400, body: { error: '形式エラー' } }],
  });
  await assert.rejects(
    generateAllQuestions({
      idToken: 'test-token',
      batches: [{ stage: 'mob', count: 1 }, { stage: 'boss', count: 1 }],
      buildFormData: build,
    }),
    (e: unknown) => e instanceof QuizGenerationError && e.reason === '形式エラー',
  );
});

test('startProgressiveQuizGeneration: 最初の雑魚バッチで即開始し、残りとまとめを裏から重複除去して届ける', async () => {
  const mock = mockFetch({
    mob1: [{ status: 200, body: { questions: [q('A', 'mob'), q('B', 'mob')], model: 'm1' }, delayMs: 5 }],
    mob2: [{ status: 200, body: { questions: [q(' A ', 'mob'), q('C', 'mob')] }, delayMs: 40 }],
    boss: [
      {
        status: 200,
        body: {
          questions: [q('D', 'boss')],
          keyPoints: ['要点1', '要点2', '要点3'],
          ranchWords: [{ word: '用語1', line: '解説1' }],
        },
        delayMs: 50,
      },
    ],
  });

  const progressive = await startProgressiveQuizGeneration({
    idToken: 'test-token',
    batches: [
      { stage: 'mob', count: 2 },
      { stage: 'mob', count: 2 },
      { stage: 'boss', count: 1 },
    ],
    format: 'ox',
    buildFormData: build,
  });

  // 全3バッチが同時発射され、まとめ(includeExtras)は最後のボスバッチのみ true
  assert.equal(mock.maxInFlight(), 3);
  assert.deepEqual(
    mock.sent.map((fd) => fd.get('includeExtras')),
    ['false', 'false', 'true'],
  );
  // 先頭バッチだけで即座に開始できる
  assert.deepEqual(progressive.initial.questions.map((x) => x.prompt), ['A', 'B']);
  assert.deepEqual(progressive.initial.keyPoints, []);

  // 裏バッチの結果を attachFollowup で受け取る
  const addedPrompts: string[] = [];
  let receivedKeyPoints: string[] = [];
  let receivedWordsCount = 0;
  progressive.attachFollowup({
    onBatch: (batch) => {
      addedPrompts.push(...batch.questions.map((x) => x.prompt));
      if (batch.keyPoints?.length) receivedKeyPoints = batch.keyPoints;
      if (batch.ranchWords?.length) receivedWordsCount = batch.ranchWords.length;
    },
  });

  await progressive.background;
  // 重複する ' A ' は除去され、C と D のみが届く
  assert.deepEqual(addedPrompts.sort(), ['C', 'D']);
  assert.deepEqual(receivedKeyPoints, ['要点1', '要点2', '要点3']);
  assert.equal(receivedWordsCount, 1);
});

test('startProgressiveQuizGeneration: 雑魚バッチが全て失敗した場合はエラーで止める', async () => {
  mockFetch({
    mob1: [{ status: 400, body: { error: '資料エラー' } }],
    mob2: [{ status: 400, body: { error: '資料エラー2' } }],
    boss: [{ status: 200, body: { questions: [q('D', 'boss')] } }],
  });
  await assert.rejects(
    startProgressiveQuizGeneration({
      idToken: 'test-token',
      batches: [
        { stage: 'mob', count: 1 },
        { stage: 'mob', count: 1 },
        { stage: 'boss', count: 1 },
      ],
      buildFormData: build,
    }),
    (e: unknown) => e instanceof QuizGenerationError,
  );
});
