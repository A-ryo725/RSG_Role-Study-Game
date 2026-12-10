export const ROOM_CAPACITY = 8;
export const ROOM_LIFETIME_MS = 24 * 60 * 60 * 1000;

export interface LobbyRoom {
  roomId: string;
  lectureTitle: string;
  hostUid: string;
  status: 'waiting';
  memberCount: number;
  capacity: number;
  expiresAtMs: number;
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
