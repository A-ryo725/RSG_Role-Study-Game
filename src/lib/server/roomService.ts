import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminServices } from './firebaseAdmin';
import type { PreparedQuiz } from './preparedQuiz';
import { ROOM_CAPACITY, ROOM_LIFETIME_MS, RoomAction, RoomError, validateFields, validateRoomId, validateRoomText } from '../roomContracts';

const hash = (value: string) => createHash('sha256').update(value).digest('hex');

// 別インスタンスからのリクエストも同じカウンターを使う。失敗した参加試行も数える。
export async function consumeRoomQuota(uid: string, action: RoomAction | 'generate' | 'purchase' | 'use-item') {
  const { db } = getAdminServices();
  const ref = db.doc(`roomApiLimits/${hash(uid)}_${action}`);
  const windowMs = action === 'create' || action === 'prepare-demo' ? 3_600_000 : 60_000;
  const max = { create: 5, join: 30, 'prepare-demo': 5, start: 10, answer: 30, advance: 60, ready: 30, generate: 12, purchase: 30, 'use-item': 30 }[action];
  await db.runTransaction(async (tx) => {
    const now = Date.now();
    const saved = (await tx.get(ref)).data();
    const resetAt = saved?.resetAt?.toMillis() ?? 0;
    if (resetAt > now && saved!.count >= max) {
      throw new RoomError(429, '操作回数が多いため、時間をおいて再試行してください。', Math.ceil((resetAt - now) / 1000));
    }
    tx.set(ref, { count: resetAt > now ? saved!.count + 1 : 1,
      resetAt: Timestamp.fromMillis(resetAt > now ? resetAt : now + windowMs) });
  });
}

export async function createLobby(uid: string, raw: unknown, prepared?: PreparedQuiz) {
  const input = validateFields(raw, ['lectureTitle', 'nickname']);
  const lectureTitle = validateRoomText(input.lectureTitle, 80, '講義名');
  const nickname = validateRoomText(input.nickname, 16, '表示名');
  const { db } = getAdminServices();
  const roomId = randomBytes(16).toString('hex');
  const inviteToken = randomBytes(32).toString('base64url');
  const now = Timestamp.now();
  const expiresAt = Timestamp.fromMillis(now.toMillis() + ROOM_LIFETIME_MS);
  const batch = db.batch();
  batch.create(db.doc(`rooms/${roomId}`), {
    lectureTitle, hostUid: uid, status: 'waiting', memberCount: 1,
    capacity: ROOM_CAPACITY, createdAt: now, expiresAt,
    quizReady: !!prepared, questionCount: prepared?.questions.length ?? 0, currentTurn: -1,
    ...(prepared ? { timeLimitSec: prepared.timeLimitSec, ...(prepared.format ? { format: prepared.format } : {}) } : {}),
    ...(prepared?.difficulty ? { difficulty: prepared.difficulty, battleVersion: 2, generationComplete: false } : {}),
  });
  batch.create(db.doc(`rooms/${roomId}/members/${uid}`), { nickname, joinedAt: now });
  // 公開するroomドキュメントには招待トークンや将来の正解を入れない。
  batch.create(db.doc(`roomSecrets/${roomId}`), { inviteHash: hash(inviteToken),
    ...(prepared ? { questions: prepared.questions, timeLimitSec: prepared.timeLimitSec } : {}),
    ...(prepared?.difficulty ? { generationBatch: 1, generationLease: null } : {}) });
  await batch.commit();
  return { roomId, inviteToken };
}

export async function joinLobby(uid: string, roomId: string, raw: unknown) {
  validateRoomId(roomId);
  const input = validateFields(raw, ['nickname', 'inviteToken']);
  const nickname = validateRoomText(input.nickname, 16, '表示名');
  const { db } = getAdminServices();
  const roomRef = db.doc(`rooms/${roomId}`);
  const memberRef = roomRef.collection('members').doc(uid);
  return db.runTransaction(async (tx) => {
    const [room, member, secret] = await Promise.all([
      tx.get(roomRef), tx.get(memberRef), tx.get(db.doc(`roomSecrets/${roomId}`)),
    ]);
    if (!room.exists) throw new RoomError(404, 'ルームが見つかりません。');
    const data = room.data()!;
    if (data.expiresAt.toMillis() <= Date.now()) throw new RoomError(410, 'ルームの有効期限が切れています。');
    // 再読み込み・同時送信でも参加人数を増やさない。既存メンバーは招待なしで復帰可能。
    if (member.exists) return { roomId };
    if (typeof input.inviteToken !== 'string' || !/^[\w-]{43}$/.test(input.inviteToken) ||
        !secret.exists || !timingSafeEqual(Buffer.from(hash(input.inviteToken), 'hex'),
          Buffer.from(secret.data()!.inviteHash, 'hex'))) {
      throw new RoomError(403, '有効な招待リンクから参加してください。');
    }
    if (data.status !== 'waiting') throw new RoomError(409, 'このルームは参加受付を終了しています。');
    if (data.memberCount >= Math.min(data.capacity, ROOM_CAPACITY)) throw new RoomError(409, 'ルームは満員です。');
    tx.create(memberRef, { nickname, joinedAt: Timestamp.now() });
    tx.update(roomRef, { memberCount: data.memberCount + 1 });
    return { roomId };
  });
}
