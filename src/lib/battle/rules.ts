// バトルのターン判定(純粋関数)

export const TEAM_MAX_HP = 1000;
export const DAMAGE_PARTIAL = 100; // 攻撃成立人数に届かなかった時の被ダメージ
export const DAMAGE_NONE = 200; // 全員不正解(時間切れ含む)の被ダメージ
export const HEAL_ALL_CORRECT = 100; // 全員正解の回復量
export const HEAL_FAST = 50; // 誰かが速く正解した時の回復量
export const FAST_ANSWER_RATIO = 1 / 3; // 制限時間のこの割合以内なら速い
export const SHIELD_DAMAGE_RATE = 0.5; // シールド中の被ダメージ倍率

export interface TurnResult {
  attackHit: boolean;
  teamDamage: number;
  heal: number;
  nextTeamHp: number;
  teamDefeated: boolean;
}

// 攻撃成立に必要な正解人数(2人以下は全員、3人以上は半数切り上げ)
export function attackThreshold(playerCount: number): number {
  return playerCount <= 2 ? playerCount : Math.ceil(playerCount / 2);
}

export function isFastAnswer(answerTimeSec: number, timeLimitSec: number): boolean {
  return answerTimeSec <= timeLimitSec * FAST_ANSWER_RATIO;
}

export function resolveTurn(input: {
  playerCount: number;
  correctCount: number;
  anyFastCorrect: boolean;
  shieldActive: boolean;
  teamHp: number;
}): TurnResult {
  const { playerCount, correctCount, anyFastCorrect, shieldActive, teamHp } = input;
  const attackHit = correctCount >= attackThreshold(playerCount);
  const baseDamage = attackHit ? 0 : correctCount === 0 ? DAMAGE_NONE : DAMAGE_PARTIAL;
  const teamDamage = Math.round(baseDamage * (shieldActive ? SHIELD_DAMAGE_RATE : 1));
  const allCorrect = playerCount > 0 && correctCount === playerCount;
  const heal = (allCorrect ? HEAL_ALL_CORRECT : 0) + (anyFastCorrect ? HEAL_FAST : 0);
  const nextTeamHp = Math.min(TEAM_MAX_HP, Math.max(0, teamHp - teamDamage + heal));
  return { attackHit, teamDamage, heal, nextTeamHp, teamDefeated: nextTeamHp <= 0 };
}
