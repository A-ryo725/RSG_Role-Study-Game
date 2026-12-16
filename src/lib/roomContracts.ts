export const ROOM_CAPACITY = 4;
/**
 * オンラインバトルの1問目で、全員のバトル画面の読み込みが終わってから回答開始までの長さ。
 * バトル画面のレイド開始演出（RaidStartOverlay の 1.5秒）＋余裕。
 */
export const BATTLE_INTRO_MS = 2000;
/**
 * 1問目で、全員のバトル画面の読み込み完了（loaded）を待つ最大の長さ。
 * 読み込めない人がいても、この時間が過ぎたら演出のあと回答を始める。
 */
export const BATTLE_LOAD_WAIT_MS = 10000;
/**
 * 雑魚からボスへ移る問題で、回答開始と締切を遅らせる長さ。
 * ボス出現演出（NEXT FLOOR › BOSS と同時に WARNING。FloorTransitionOverlay の BOSS_WARNING_DELAY_MS + BOSS_WARNING_DURATION_MS）と同じ。
 */
export const BOSS_INTRO_MS = 2000;
export const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000;
export type RoomStatus = 'waiting' | 'answering' | 'result' | 'finished';
export type GameAction = 'prepare-demo' | 'start' | 'answer' | 'advance' | 'ready' | 'loaded';
/** rematch：終了したルームと同じ問題・設定で新しい集合ルームを作る（2人目以降は同じ新ルームに入る） */
export type RoomAction = 'create' | 'join' | 'rematch' | GameAction;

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
  /** 1問目で、全員のバトル画面の読み込み完了を待っている間 true（待つ間は回答開始が BATTLE_LOAD_WAIT_MS 先になっている） */
  waitingForLoad?: boolean;
  /** 読み込みが終わった参加者 */
  loadedUids?: string[];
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
