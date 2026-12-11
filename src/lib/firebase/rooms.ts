'use client';

import { collection, doc, onSnapshot } from 'firebase/firestore';
import { getFirebaseClient } from './client';
import { LobbyMember, LobbyRoom, ROOM_CAPACITY, validateRoomId } from '../roomContracts';

async function postRoom<T>(path: string, body: unknown): Promise<T> {
  const { auth } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) throw new Error('ログインしてから操作してください。');
  const token = await user.getIdToken();
  const response = await fetch(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body), cache: 'no-store', credentials: 'omit',
  });
  const result = await response.json();
  if (auth.currentUser?.uid !== user.uid) throw new Error('ログイン中のユーザーが変わりました。再度開いてください。');
  if (!response.ok) throw new Error(result.error || 'ルームを操作できませんでした。');
  return result as T;
}

export function createOnlineRoom(lectureTitle: string, nickname: string) {
  return postRoom<{ roomId: string; inviteToken: string }>('/api/rooms', { lectureTitle, nickname });
}

export function joinOnlineRoom(roomId: string, nickname: string, inviteToken?: string) {
  validateRoomId(roomId);
  return postRoom<{ roomId: string }>(`/api/rooms/${roomId}/join`, { nickname, inviteToken });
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
      expiresAtMs: data.expiresAt.toMillis() });
  }, onError);
  const stopMembers = onSnapshot(collection(roomRef, 'members'), (snapshot) => {
    onMembers(snapshot.docs.map((member) => ({ uid: member.id, nickname: member.data().nickname })));
  }, onError);
  return () => { stopRoom(); stopMembers(); };
}
