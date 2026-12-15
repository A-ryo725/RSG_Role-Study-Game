import 'server-only';
import type { OnlineBattle, TurnResult } from '../roomContracts';
import type { QuizQuestion } from '@/types';
import { BATTLE_PLANS, applyHitToEnemy, createInitialEnemy } from '../battle/progress';
import { isFastAnswer, resolveTurn, TEAM_MAX_HP } from '../battle/rules';
import { computeEarnedPoints } from '../battle/result';

export function createOnlineBattle(difficulty: OnlineBattle['difficulty'], uids: string[]): OnlineBattle {
  return { difficulty, teamHp: TEAM_MAX_HP, enemy: createInitialEnemy(BATTLE_PLANS[difficulty]),
    outcome: null, askedCount: 0,
    players: Object.fromEntries(uids.map(uid => [uid, { correctCount: 0, combo: 0, maxCombo: 0, earnedPoints: 0 }])) };
}

export function settleOnlineBattle(previous: OnlineBattle, result: TurnResult, timeLimitSec: number, shieldActive = false): OnlineBattle {
  const battle: OnlineBattle = structuredClone(previous);
  const resolved = resolveTurn({ playerCount: result.totalCount, correctCount: result.correctCount,
    anyFastCorrect: result.answers.some(a => a.correct && a.elapsedMs !== null && isFastAnswer(a.elapsedMs / 1000, timeLimitSec)),
    shieldActive, teamHp: battle.teamHp });
  battle.teamHp = resolved.nextTeamHp;
  battle.askedCount++;
  for (const answer of result.answers) {
    const player = battle.players[answer.uid];
    player.combo = answer.correct ? player.combo + 1 : 0;
    player.maxCombo = Math.max(player.maxCombo, player.combo);
    if (answer.correct) player.correctCount++;
  }
  if (resolved.attackHit) {
    const hit = applyHitToEnemy(battle.enemy, BATTLE_PLANS[battle.difficulty]);
    battle.enemy = hit.enemy;
    if (hit.bossDefeated) battle.outcome = 'victory';
  }
  // 同じターンにボス撃破と味方HP0が重なったときはボス撃破（勝利）を優先する（ソロと同じ）
  if (resolved.teamDefeated && battle.outcome !== 'victory') battle.outcome = 'defeat';
  if (battle.outcome) {
    for (const player of Object.values(battle.players)) {
      player.earnedPoints = computeEarnedPoints(battle.outcome === 'victory', player.correctCount, player.maxCombo);
    }
  }
  return battle;
}

/** 現在の敵と同じ段階の問題だけを選ぶ。生成待ちは呼び出し側で扱う。 */
export function nextOnlineQuestion(questions: QuizQuestion[], stage: 'mob' | 'boss', askedIds: string[], missedIds: string[]) {
  const pool = questions.filter(q => q.stage === stage);
  const unasked = pool.find(q => !askedIds.includes(q.id));
  if (unasked) return unasked;
  for (const id of missedIds) {
    const missed = pool.find(q => q.id === id);
    if (missed) return missed;
  }
  return null;
}
