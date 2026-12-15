import test from 'node:test';
import assert from 'node:assert/strict';
import { createOnlineBattle, settleOnlineBattle } from '../src/lib/server/onlineBattle.ts';
import type { TurnResult } from '../src/lib/roomContracts.ts';

// ボスの残り体力1・3人参加の最終ターンを用意する
function lastTurn(teamHp: number) {
  const battle = createOnlineBattle('easy', ['a', 'b', 'c']);
  battle.enemy = { kind: 'boss', floor: 3, hp: 1, maxHp: 3 };
  battle.teamHp = teamHp;
  const result: TurnResult = {
    correctIndex: 0, evidence: '', correctCount: 2, totalCount: 3,
    answers: [
      { uid: 'a', choiceIndex: 0, correct: true, elapsedMs: 9000 },
      { uid: 'b', choiceIndex: 0, correct: true, elapsedMs: 9000 },
      { uid: 'c', choiceIndex: 1, correct: false, elapsedMs: 9000 },
    ],
  };
  return { battle, result };
}

test('攻撃成立で被ダメージなしなら、ボス撃破は勝利', () => {
  const { battle, result } = lastTurn(500);
  const next = settleOnlineBattle(battle, { ...result, correctCount: 3, answers: result.answers.map(a => ({ ...a, correct: true })) }, 10);
  assert.equal(next.outcome, 'victory');
});

test('ボス撃破と味方HP0が同じターンに重なったときは勝利を優先する', () => {
  const { battle, result } = lastTurn(0);
  // 現行ルールでは攻撃成立ターンの被ダメージは0なので、HP0から始める人工的な境界で
  // 「ボス撃破」と「味方HP0」を同時に起こす
  const next = settleOnlineBattle(battle, result, 10);
  assert.equal(next.teamHp, 0);
  assert.equal(next.enemy.hp, 0);
  assert.equal(next.outcome, 'victory');
  assert.equal(next.players.a.earnedPoints, 150 + 1 * 35 + 1 * 10);
});

test('ボスを倒せずに味方HP0なら敗北', () => {
  const { battle, result } = lastTurn(100);
  const next = settleOnlineBattle(battle, { ...result, correctCount: 1, answers: result.answers.map((a, i) => ({ ...a, correct: i === 0 })) }, 10);
  assert.equal(next.teamHp, 0);
  assert.equal(next.outcome, 'defeat');
});
