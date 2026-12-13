import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REGISTERED_BOSS_STYLES } from '../../lib/battle/enemyRoster.ts';
import { STAGE_THEMES, stageModelsOf } from './stageModels.ts';

test('STAGE_THEMES: 登録されたボスすべてにステージがある', () => {
  for (const style of REGISTERED_BOSS_STYLES) {
    assert.ok(STAGE_THEMES[style], `${style} のステージがない`);
  }
});

test('STAGE_THEMES: モデルのファイルが public にある', () => {
  for (const style of REGISTERED_BOSS_STYLES) {
    for (const spec of stageModelsOf(style)) {
      assert.ok(existsSync(join('public', spec.url)), `${spec.url} がない`);
    }
  }
});

test('STAGE_THEMES: 同じモデルを2つの役割で使っていない', () => {
  const urls = REGISTERED_BOSS_STYLES.flatMap((s) => stageModelsOf(s).map((m) => m.url));
  assert.equal(new Set(urls).size, urls.length);
});
