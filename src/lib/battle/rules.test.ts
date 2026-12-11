import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attackThreshold, isFastAnswer, resolveTurn } from './rules.ts';

const base = { playerCount: 4, correctCount: 0, anyFastCorrect: false, shieldActive: false, teamHp: 1000 };

test('attackThreshold', () => {
  const exp = [[1, 1], [2, 2], [3, 2], [4, 2], [5, 3], [6, 3]];
  for (const [n, t] of exp) assert.equal(attackThreshold(n), t);
});

test('isFastAnswer', () => {
  assert.equal(isFastAnswer(5, 15), true);
  assert.equal(isFastAnswer(5.1, 15), false);
});

test('attack hits at threshold', () => {
  const r = resolveTurn({ ...base, correctCount: 2 });
  assert.equal(r.attackHit, true);
  assert.equal(r.teamDamage, 0);
});

test('partial correct below threshold', () => {
  const r = resolveTurn({ ...base, correctCount: 1 });
  assert.equal(r.attackHit, false);
  assert.equal(r.teamDamage, 100);
});

test('timeout counts as zero correct', () => {
  const r = resolveTurn(base);
  assert.equal(r.teamDamage, 200);
  assert.equal(r.heal, 0);
});

test('shield halves damage', () => {
  assert.equal(resolveTurn({ ...base, correctCount: 1, shieldActive: true }).teamDamage, 50);
  assert.equal(resolveTurn({ ...base, shieldActive: true }).teamDamage, 100);
});

test('all correct heals', () => {
  assert.equal(resolveTurn({ ...base, correctCount: 4 }).heal, 100);
  assert.equal(resolveTurn({ ...base, correctCount: 4, anyFastCorrect: true }).heal, 150);
});

test('single fast correct', () => {
  const r = resolveTurn({ ...base, correctCount: 1, anyFastCorrect: true, teamHp: 500 });
  assert.equal(r.teamDamage, 100);
  assert.equal(r.heal, 50);
  assert.equal(r.nextTeamHp, 450);
});

test('hp capped at max', () => {
  const r = resolveTurn({ ...base, correctCount: 4, anyFastCorrect: true, teamHp: 950 });
  assert.equal(r.nextTeamHp, 1000);
});

test('net damage decides defeat', () => {
  const r = resolveTurn({ ...base, correctCount: 1, anyFastCorrect: true, teamHp: 50 });
  assert.equal(r.nextTeamHp, 0);
  assert.equal(r.teamDefeated, true);
});

test('zero correct defeat', () => {
  const r = resolveTurn({ ...base, teamHp: 150 });
  assert.equal(r.nextTeamHp, 0);
  assert.equal(r.teamDefeated, true);
});

test('solo player correct', () => {
  const r = resolveTurn({ ...base, playerCount: 1, correctCount: 1 });
  assert.equal(r.attackHit, true);
  assert.equal(r.heal, 100);
});
