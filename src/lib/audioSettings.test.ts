import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampVolume } from './audioSettings.ts';

test('音量は 0〜100 の整数にそろえ、壊れた値は既定値にする', () => {
  assert.equal(clampVolume(55.6, 50), 56);
  assert.equal(clampVolume('30', 50), 30);
  assert.equal(clampVolume(-5, 50), 0);
  assert.equal(clampVolume(250, 50), 100);
  assert.equal(clampVolume('abc', 50), 50);
  assert.equal(clampVolume(undefined, 100), 100);
});
