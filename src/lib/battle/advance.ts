// 「次へ」進む条件(純粋関数)
export const ADVANCE_AFTER_FIRST_READY_MS = 10_000;
export const ADVANCE_FORCE_MS = 30_000;

export function getAdvanceDeadlineMs(revealAtMs: number, firstReadyAtMs: number | null): number {
  const force = revealAtMs + ADVANCE_FORCE_MS;
  if (firstReadyAtMs === null) return force;
  return Math.min(force, firstReadyAtMs + ADVANCE_AFTER_FIRST_READY_MS);
}

export function shouldAdvance(p: {
  readyCount: number;
  playerCount: number;
  nowMs: number;
  revealAtMs: number;
  firstReadyAtMs: number | null;
}): boolean {
  if (p.playerCount > 0 && p.readyCount >= p.playerCount) return true;
  return p.nowMs >= getAdvanceDeadlineMs(p.revealAtMs, p.firstReadyAtMs);
}

export function secondsUntilAdvance(deadlineMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}
