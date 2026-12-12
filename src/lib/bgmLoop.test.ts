import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loopPointsToSeconds } from './bgmLoop.ts';

test('ループ位置（サンプル数）を秒に直す', () => {
  const r = loopPointsToSeconds(1253805, 3072599, 44100);
  assert.ok(Math.abs(r.loopStart - 28.4309) < 0.001);
  assert.ok(Math.abs(r.loopEnd - 98.104) < 0.001);
});
