'use client';

import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { getFirebaseClient } from './client';
import { getSessionIdToken, resetDemoSession } from './auth';
import { GameAction, LobbyMember, LobbyRoom, PublicTurn, ROOM_CAPACITY, validateRoomId } from '../roomContracts';
import type { OnlineItemEffects, OnlineItemId, OnlineReward, OnlineWallet } from '../onlineItems';
import type { RanchMonster } from '@/types';
import { withoutLegacyInitialMonsters } from '@/lib/ranchMerge';

export class RoomRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function postRoom<T>(path: string, body: unknown): Promise<T> {
  const { auth } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) throw new Error('ログインしてから操作してください。');
  const token = await getSessionIdToken(auth);
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body), cache: 'no-store', credentials: 'omit',
  });
  let result;
  try { result = await response.json(); }
  catch { throw new RoomRequestError(503, 'ルームの応答を読み取れませんでした。'); }
  if (auth.currentUser?.uid !== user.uid) throw new Error('ログイン中のユーザーが変わりました。再度開いてください。');
  if (response.status === 401 && await resetDemoSession(auth)) {
    throw new RoomRequestError(401, '確認用のログイン情報が無効になりました。ゲストで入り直し、新しいルームを作成してください。');
  }
  if (!response.ok) throw new RoomRequestError(response.status, result.error || 'ルームを操作できませんでした。');
  return result as T;
}

export function createOnlineRoom(lectureTitle: string, nickname: string) {
  return postRoom<{ roomId: string; inviteToken: string }>('/api/rooms', { lectureTitle, nickname });
}

export function joinOnlineRoom(roomId: string, nickname: string, inviteToken?: string) {
  validateRoomId(roomId);
  return postRoom<{ roomId: string }>(`/api/rooms/${roomId}/join`, { nickname, inviteToken });
}

/** 終了したルームと同じ問題・設定の新しい集合ルームへ移る（最初の人が作り、ほかの元メンバーは同じルームへ入る） */
export function rematchOnlineRoom(roomId: string, nickname: string) {
  validateRoomId(roomId);
  return postRoom<{ roomId: string; inviteToken: string }>(`/api/rooms/${roomId}/rematch`, { nickname });
}

export function gameRequest(roomId: string, action: GameAction, input: unknown) {
  validateRoomId(roomId);
  return postRoom<Record<string, unknown>>(`/api/rooms/${roomId}/game/${action}`, input);
}

export function subscribeToTurn(roomId: string, index: number, uid: string,
  onTurn: (turn: PublicTurn | null) => void, onOwnAnswer: (choice: number | null) => void, onError: () => void) {
  const { db } = getFirebaseClient();
  const ref = doc(db, 'rooms', validateRoomId(roomId), 'turns', String(index));
  const stopTurn = onSnapshot(ref, (snapshot) => {
    if (!snapshot.exists()) return onTurn(null);
    const data = snapshot.data();
    onTurn({ index: data.index, status: data.status, question: data.question,
      startedAtMs: data.startedAt.toMillis(), deadlineAtMs: data.deadlineAt.toMillis(),
      advanceAtMs: data.advanceAt?.toMillis() ?? null, answeredUids: data.answeredUids, result: data.result ?? null,
      readyUids: data.readyUids ?? [], battleAtStart: data.battleAtStart, shieldActive: data.shieldActive === true,
      waitingForLoad: data.waitingForLoad === true, loadedUids: data.loadedUids ?? [] });
  }, onError);
  const stopAnswer = onSnapshot(doc(ref, 'answers', uid), (snapshot) => onOwnAnswer(snapshot.data()?.choiceIndex ?? null), onError);
  return () => { stopTurn(); stopAnswer(); };
}

export function subscribeToLobby(roomId: string, onRoom: (room: LobbyRoom | null) => void,
  onMembers: (members: LobbyMember[]) => void, onError: () => void) {
  validateRoomId(roomId);
  const { db } = getFirebaseClient();
  const roomRef = doc(db, 'rooms', roomId);
  const stopRoom = onSnapshot(roomRef, (snapshot) => {
    if (!snapshot.exists()) return onRoom(null);
    const data = snapshot.data();
    onRoom({ roomId, lectureTitle: data.lectureTitle, hostUid: data.hostUid,
      status: data.status, memberCount: data.memberCount, capacity: Math.min(data.capacity, ROOM_CAPACITY),
      expiresAtMs: data.expiresAt.toMillis(), quizReady: data.quizReady === true,
      questionCount: data.questionCount ?? 0, currentTurn: data.currentTurn ?? -1,
      difficulty: data.difficulty ?? data.battle?.difficulty,
      format: data.format,
      timeLimitSec: data.timeLimitSec,
      battle: data.battle ?? null, generationComplete: data.generationComplete ?? true });
  }, onError);
  const stopMembers = onSnapshot(collection(roomRef, 'members'), (snapshot) => {
    onMembers(snapshot.docs.map((member) => ({ uid: member.id, nickname: member.data().nickname })));
  }, onError);
  return () => { stopRoom(); stopMembers(); };
}

export function subscribeOnlineWallet(uid: string, onPoints: (points: number) => void, onError: () => void) {
  const { db } = getFirebaseClient();
  return onSnapshot(doc(db, 'onlineWallets', uid), snapshot => onPoints(snapshot.data()?.points ?? 0), onError);
}

export function subscribeOnlineInventory(uid: string, onWallet: (wallet: OnlineWallet) => void, onError: () => void) {
  return onSnapshot(doc(getFirebaseClient().db, 'onlineWallets', uid), snapshot => {
    const data = snapshot.data();
    onWallet({ points: data?.points ?? 0, items: data?.items ?? {}, exp: typeof data?.exp === 'number' ? data.exp : 0 });
  }, onError);
}

/** そのルームで自分に付与された報酬記録を読む。まだ無い（付与前）間は null を返す。 */
export function subscribeOnlineReward(uid: string, roomId: string, onReward: (reward: OnlineReward | null) => void, onError: () => void) {
  const ref = doc(getFirebaseClient().db, 'onlineWallets', uid, 'rewards', validateRoomId(roomId));
  return onSnapshot(ref, snapshot => {
    const data = snapshot.data();
    if (!data) return onReward(null);
    onReward({ points: data.points ?? 0,
      expGained: typeof data.expGained === 'number' ? data.expGained : 0,
      expBefore: typeof data.expBefore === 'number' ? data.expBefore : 0 });
  }, onError);
}

export function subscribeOnlineItemEffects(roomId: string, index: number, uid: string, onEffects: (effects: OnlineItemEffects) => void, onError: () => void) {
  return onSnapshot(doc(getFirebaseClient().db, 'rooms', validateRoomId(roomId), 'turns', String(index), 'items', uid), snapshot => onEffects(snapshot.data() ?? {}), onError);
}

export function requestOnlineItemUse(roomId: string, turnIndex: number, itemId: OnlineItemId) {
  return postRoom(`/api/rooms/${validateRoomId(roomId)}/items`, { turnIndex, itemId });
}

export async function generateOnlineBatch(roomId: string, form: FormData) {
  validateRoomId(roomId);
  const { auth } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) throw new RoomRequestError(401, 'ログインしてください。');
  const token = await getSessionIdToken(auth);
  const response = await fetch(`/api/rooms/${roomId}/generate`, { method: 'POST',
    headers: { Authorization: `Bearer ${token}` }, body: form, cache: 'no-store', credentials: 'omit' });
  const result = await response.json();
  if (auth.currentUser?.uid !== user.uid) throw new RoomRequestError(401, 'ログイン状態が変わりました。');
  if (!response.ok) throw new RoomRequestError(response.status, result.error || '追加生成に失敗しました。');
  return result as { complete: boolean; questionCount?: number };
}

export const ONLINE_RANCH_LIMIT = 100;

export interface SharedRanchSnapshot {
  monsters: RanchMonster[];
  loading: boolean;
  error: string;
}

type RanchListener = (snap: SharedRanchSnapshot) => void;

interface SharedRanchChannel {
  snapshot: SharedRanchSnapshot;
  listeners: Set<RanchListener>;
  stop: () => void;
}

const ranchChannels = new Map<string, SharedRanchChannel>();

/**
 * 同一 uid に対する onlineRanches/{uid}/monsters の Firestore 購読を1本に共有する。
 * AppProvider と Home / Dex / OnlineRanch が同時にマウントされても二重に onSnapshot を張らない。
 */
export function subscribeSharedOnlineRanch(uid: string, listener: RanchListener): () => void {
  let channel = ranchChannels.get(uid);
  if (!channel) {
    const initial: SharedRanchSnapshot = { monsters: [], loading: true, error: '' };
    const listeners = new Set<RanchListener>();
    const ref = collection(getFirebaseClient().db, 'onlineRanches', uid, 'monsters');
    const created: SharedRanchChannel = {
      snapshot: initial,
      listeners,
      stop: () => {},
    };
    const emit = (next: SharedRanchSnapshot) => {
      created.snapshot = next;
      created.listeners.forEach((cb) => cb(next));
    };
    created.stop = onSnapshot(
      query(ref, orderBy('updatedAt', 'desc'), limit(ONLINE_RANCH_LIMIT)),
      (snapshot) => {
        const monsters = withoutLegacyInitialMonsters(
          snapshot.docs
            .map((d) => d.data()?.monster as RanchMonster | undefined)
            .filter((m): m is RanchMonster => Boolean(m && typeof m.id === 'string'))
        );
        emit({ monsters, loading: false, error: '' });
      },
      () => {
        emit({
          monsters: [],
          loading: false,
          error: 'オンライン牧場を読み取れません。接続とFirestoreルールを確認してください。',
        });
      }
    );
    ranchChannels.set(uid, created);
    channel = created;
  }

  channel.listeners.add(listener);
  listener(channel.snapshot);

  return () => {
    const current = ranchChannels.get(uid);
    if (!current) return;
    current.listeners.delete(listener);
    if (current.listeners.size === 0) {
      current.stop();
      ranchChannels.delete(uid);
    }
  };
}
