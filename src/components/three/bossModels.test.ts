import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOB_MODELS, pickMobModel } from './bossModels.ts';

test('pickMobModel: 同じルーム・同じ階なら同じ雑魚（全員に同じ敵が見える）', () => {
  assert.equal(pickMobModel('room-a', 3), pickMobModel('room-a', 3));
});

test('pickMobModel: モデルの数までは同じ雑魚が続けて出ない', () => {
  const urls = MOB_MODELS.map((_, i) => pickMobModel('room-a', i + 1).url);
  assert.equal(new Set(urls).size, MOB_MODELS.length);
});

test('pickMobModel: ルームによって 1 階目の雑魚がばらける', () => {
  const firsts = new Set(Array.from({ length: 200 }, (_, r) => pickMobModel(`room-${r}`, 1).url));
  assert.equal(firsts.size, MOB_MODELS.length);
});

test('MOB_MODELS: どの雑魚にも名前があり、重ならない', () => {
  const names = MOB_MODELS.map((m) => m.name);
  assert.ok(names.every((n) => n.trim().length > 0));
  assert.equal(new Set(names).size, MOB_MODELS.length);
});
