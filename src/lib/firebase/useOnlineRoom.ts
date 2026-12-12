'use client';

import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '@/lib/appStore';
import { joinOnlineRoom, subscribeToLobby } from '@/lib/firebase/rooms';
import { LobbyMember, LobbyRoom } from '@/lib/roomContracts';

export function useOnlineRoom(roomId: string, inviteToken?: string) {
  const { profile, firebaseEnabled } = useAppStore();
  const [room, setRoom] = useState<LobbyRoom | null>(null);
  const [members, setMembers] = useState<LobbyMember[]>([]);
  const [error, setError] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const disconnect = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    setRoom(null); setMembers([]); setError(''); setInviteUrl('');
    const fail = () => {
      if (!active) return;
      setRoom(null); setMembers([]);
      setError('ルームを読み取れません。参加権限・期限・Firestoreルールを確認してください。');
      stop?.();
    };
    if (!firebaseEnabled) { setError('Firebase認証の設定が必要です。'); return; }
    const token = inviteToken;
    joinOnlineRoom(roomId, profile.nickname, token).then(() => {
      if (!active) return;
      if (token && /^[\w-]{43}$/.test(token)) setInviteUrl(`${window.location.origin}/raid#room=${roomId}&invite=${token}`);
      stop = subscribeToLobby(roomId, (value) => { if (active) setRoom(value); },
        (value) => { if (active) setMembers(value); }, fail);
      disconnect.current = stop;
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : '参加できませんでした。');
    });
    return () => { active = false; stop?.(); disconnect.current = undefined; };
  }, [roomId, inviteToken, profile.uid, profile.nickname, firebaseEnabled]);

  // 期限を過ぎた表示を出し続けない。最終的なアクセス可否はルールとAPIが判定する。
  useEffect(() => {
    if (!room) return;
    const timer = setTimeout(() => { disconnect.current?.(); setError('ルームの有効期限が切れています。'); setRoom(null); setMembers([]); }, Math.max(0, room.expiresAtMs - Date.now()));
    return () => clearTimeout(timer);
  }, [room]);

  return { room, members, error, inviteUrl };
}
