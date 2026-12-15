import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { CHIBI_MODELS } from './bossModels.ts';
import { RANCH_MODELS } from './ranchModels.ts';
import { getUniqueRanchModelUrls } from './ranchPreload.ts';

test('getUniqueRanchModelUrls は重複を除外して全牧場モデルとちびモデルを返す', () => {
  const urls = getUniqueRanchModelUrls();
  assert.equal(new Set(urls).size, urls.length, '重複URLが含まれないこと');

  const expectedRanchUnique = new Set(Object.values(RANCH_MODELS).map((m) => m.url));
  const expectedChibiUnique = new Set(
    Object.values(CHIBI_MODELS)
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => m.url)
  );
  assert.equal(urls.length, expectedRanchUnique.size + expectedChibiUnique.size);

  for (const url of urls) {
    const filePath = path.join(process.cwd(), 'public', url);
    assert.ok(fs.existsSync(filePath), `実ファイルが存在すること: ${url}`);
  }
});

test('getUniqueRanchModelUrls に styles を渡すと対象のちびモデルだけを含む', () => {
  const urls = getUniqueRanchModelUrls(['dragon', 'dragon']);
  assert.ok(urls.includes('/models/chibi_dragon.glb'));
  assert.ok(!urls.includes('/models/chibi_slime.glb'));
  assert.ok(!urls.includes('/models/chibi_ghost.glb'));
  assert.ok(!urls.includes('/models/chibi_golem.glb'));
});
