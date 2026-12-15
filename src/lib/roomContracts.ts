export const ROOM_CAPACITY = 4;
/** オンラインバトル開始時のレイド開始演出（メンバー集合 → RAID START）の長さ。1問目だけ回答開始と締切をこの分遅らせる */
export const BATTLE_INTRO_MS = 1500;
export const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000;
export type RoomStatus = 'waiting' | 'answering' | 'result' | 'finished';
export type GameAction = 'prepare-demo' | 'start' | 'answer' | 'advance' | 'ready';
export type RoomAction = 'create' | 'join' | GameAction;

export interface OnlineBattle {
  difficulty: 'easy' | 'normal' | 'hard';
  teamHp: number;
  enemy: { kind: 'mob' | 'boss'; floor: number; hp: number; maxHp: number };
  outcome: 'victory' | 'defeat' | null;
  askedCount: number;
  players: Record<string, { correctCount: number; combo: number; maxCombo: number; earnedPoints: number }>;
}

export interface LobbyRoom {
  roomId: string;
  lectureTitle: string;
  hostUid: string;
  status: RoomStatus;
  memberCount: number;
  capacity: number;
  expiresAtMs: number;
  quizReady: boolean;
  questionCount: number;
  currentTurn: number;
  difficulty?: 'easy' | 'normal' | 'hard';
  format?: '4choice' | 'ox';
  timeLimitSec?: number;
  battle?: OnlineBattle | null;
  generationComplete?: boolean;
}

export interface TurnResult {
  correctIndex: number;
  evidence: string;
  correctCount: number;
  totalCount: number;
  answers: { uid: string; choiceIndex: number | null; correct: boolean; elapsedMs: number | null }[];
}

export interface PublicTurn {
  index: number;
  status: 'answering' | 'result';
  question: { id: string; prompt: string; choices: string[]; shortHint: string; stage: 'mob' | 'boss' };
  startedAtMs: number;
  deadlineAtMs: number;
  advanceAtMs: number | null;
  answeredUids: string[];
  result: TurnResult | null;
  readyUids?: string[];
  battleAtStart?: { enemy: OnlineBattle['enemy']; teamHp: number };
  shieldActive?: boolean;
}

export interface LobbyMember {
  uid: string;
  nickname: string;
}

export class RoomError extends Error {
  constructor(public status: number, message: string, public retryAfter?: number) {
    super(message);
  }
}

export function validateRoomId(id: string): string {
  if (!/^[a-f0-9]{32}$/.test(id)) throw new RoomError(400, '招待リンクを確認してください。');
  return id;
}

export function validateFields(input: unknown, allowed: string[]): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !allowed.includes(key))) {
    throw new RoomError(400, '入力項目を確認してください。');
  }
  return input as Record<string, unknown>;
}

export function validateRoomText(value: unknown, max: number, label: string): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max ||
      /[\u0000-\u001f\u007f]/.test(value)) {
    throw new RoomError(400, `${label}は1〜${max}文字で入力してください。`);
  }
  return value.trim();
}
