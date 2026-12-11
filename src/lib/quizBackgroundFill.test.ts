import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILL_RETRY_DEFAULT_MS, isRetryableStatus, retryDelayMs } from './quizBackgroundFill.ts';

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
