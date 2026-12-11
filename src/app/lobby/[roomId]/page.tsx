'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '@/lib/appStore';
import { joinOnlineRoom, subscribeToLobby } from '@/lib/firebase/rooms';
import { LobbyMember, LobbyRoom } from '@/lib/roomContracts';
import { RoomTurnPanel } from '@/components/RoomTurnPanel';

export default function LobbyPage() {
  const { roomId } = useParams<{ roomId: string }>();
  const { profile, firebaseEnabled } = useAppStore();
  const [room, setRoom] = useState<LobbyRoom | null>(null);
  const [members, setMembers] = useState<LobbyMember[]>([]);
  const [error, setError] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const disconnect = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    setRoom(null); setMembers([]); setError(''); setInviteUrl(''); setCopied(false);
    const fail = () => {
      if (!active) return;
      setRoom(null); setMembers([]);
      setError('ルームを読み取れません。参加権限・期限・Firestoreルールを確認してください。');
      stop?.();
    };
    if (!firebaseEnabled) { setError('Firebase認証の設定が必要です。'); return; }
    const token = new URLSearchParams(window.location.hash.slice(1)).get('invite') ?? undefined;
    joinOnlineRoom(roomId, profile.nickname, token).then(() => {
      if (!active) return;
      if (token && /^[\w-]{43}$/.test(token)) setInviteUrl(`${window.location.origin}/lobby/${roomId}#invite=${token}`);
      stop = subscribeToLobby(roomId, (value) => { if (active) setRoom(value); },
        (value) => { if (active) setMembers(value); }, fail);
      disconnect.current = stop;
    }).catch((err) => {
      if (active) setError(err instanceof Error ? err.message : '参加できませんでした。');
    });
    return () => { active = false; stop?.(); disconnect.current = undefined; };
  }, [roomId, profile.uid, profile.nickname, firebaseEnabled]);

  // 期限を過ぎた表示を出し続けない。最終的なアクセス可否はルールとAPIが判定する。
  useEffect(() => {
    if (!room) return;
    const timer = setTimeout(() => { disconnect.current?.(); setError('ルームの有効期限が切れています。'); setRoom(null); setMembers([]); }, Math.max(0, room.expiresAtMs - Date.now()));
    return () => clearTimeout(timer);
  }, [room]);

  return <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 text-amber-50">
    <Link href="/raid" className="text-amber-300 underline">レイド準備へ戻る</Link>
    {error ? <p role="alert" className="rounded-xl border border-rose-500 bg-slate-900 p-5 text-rose-200">{error}</p> : !room ?
      <p role="status">ルームに接続しています…</p> : <>
      <div className="rounded-2xl border border-amber-700 bg-slate-900/90 p-6">
        <h1 className="text-2xl font-black">{room.lectureTitle}</h1>
        <p className="mt-2">{room.status === 'waiting' ? '集合中' : room.status === 'finished' ? '終了' : '進行中'} · {members.length} / {room.capacity}人</p>
        <p className="mt-2 text-sm text-amber-100/80">有効期限：{new Date(room.expiresAtMs).toLocaleString('ja-JP')}</p>
        <ul className="mt-5 space-y-2" aria-label="参加者一覧">{members.map((member) => <li key={member.uid} className="rounded-lg bg-slate-800 p-3">
          {member.nickname}{member.uid === profile.uid && '（自分）'}{member.uid === room.hostUid && ' 👑 ホスト'}
        </li>)}</ul>
        <p className="mt-5 text-sm text-amber-100/80">ブラウザを閉じても参加枠は期限まで維持されます。</p>
      </div>
      <RoomTurnPanel key={`${room.roomId}:${profile.uid}`} room={room} members={members} uid={profile.uid} />
      {inviteUrl && room.status === 'waiting' && <div className="space-y-4 rounded-2xl border border-slate-600 bg-slate-900/90 p-6">
        <h2 className="text-lg font-bold">仲間を招待</h2>
        <label className="block">参加コード<input readOnly aria-label="参加コード" value={`${roomId}.${new URLSearchParams(new URL(inviteUrl).hash.slice(1)).get('invite')}`} onFocus={(e) => e.target.select()} className="mt-2 w-full rounded-lg bg-slate-800 p-3 text-sm" /></label>
        <p className="text-sm">このリンクを知る人が参加できます。公開の場所には貼らず、参加してほしい人へ共有してください。</p>
        <div className="inline-block rounded-xl bg-white p-4"><QRCodeSVG value={inviteUrl} size={180} /></div>
        <input aria-label="招待リンク" readOnly value={inviteUrl} className="w-full rounded-lg bg-slate-800 p-3 text-sm" onFocus={(e) => e.target.select()} />
        <button className="rounded-lg bg-amber-400 px-4 py-3 font-bold text-slate-950" onClick={async () => {
          try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); }
          catch { setCopied(false); }
        }}>{copied ? 'コピーしました' : 'リンクをコピー'}</button>
      </div>}
    </>}
  </div>;
}
