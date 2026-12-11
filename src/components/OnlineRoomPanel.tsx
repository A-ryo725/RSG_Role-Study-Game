'use client';

import { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '@/lib/appStore';
import { joinOnlineRoom, subscribeToLobby } from '@/lib/firebase/rooms';
import { LobbyMember, LobbyRoom } from '@/lib/roomContracts';
import { RoomTurnPanel } from '@/components/RoomTurnPanel';

export function OnlineRoomPanel({ roomId, inviteToken, onResumeGeneration, generationBusy = false }: {
  roomId: string; inviteToken?: string; onResumeGeneration?: () => void; generationBusy?: boolean;
}) {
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

  return <div className="space-y-5 rounded-xl bg-[#2c1a0d] p-4 text-amber-50">
    {error ? <p role="alert" className="rounded-xl border border-rose-500 bg-slate-900 p-5 text-rose-200">{error}</p> : !room ?
      <p role="status">ルームに接続しています…</p> : <>
      <div className="rounded-xl border-2 border-[#7c5c2d] bg-[#2c1a0d] p-4">
        <h1 className="text-2xl font-black">{room.lectureTitle}</h1>
        <p className="mt-2">{room.status === 'waiting' ? '集合中' : room.status === 'finished' ? '終了' : '進行中'} · {members.length} / {room.capacity}人</p>
        <p className="mt-2 text-sm text-amber-100/80">有効期限：{new Date(room.expiresAtMs).toLocaleString('ja-JP')}</p>
        <h2 className="mt-5 font-black text-amber-200">出撃パーティ</h2>
        <ul className="mt-2 grid grid-cols-2 gap-2" aria-label="参加者一覧">{members.map((member) => <li key={member.uid} className={`rounded-lg border px-3 py-2 text-sm font-black ${member.uid === room.hostUid ? 'border-[#f0c96d] bg-[#f8edd4] text-[#2d1807]' : 'border-[#694322] bg-[#3d2513] text-amber-50'}`}>
          {member.nickname}{member.uid === profile.uid && '（自分）'}{member.uid === room.hostUid && ' 👑 ホスト'}
        </li>)}{Array.from({ length: Math.max(0, room.capacity - members.length) }, (_, i) => <li key={`empty-${i}`} className="rounded-lg border border-dashed border-[#694322] p-3 text-sm text-amber-200/70">仲間を待っています</li>)}</ul>
        <p className="mt-5 text-sm text-amber-100/80">ブラウザを閉じても参加枠は期限まで維持されます。</p>
      </div>
      <RoomTurnPanel key={`${room.roomId}:${profile.uid}`} room={room} members={members} uid={profile.uid} />
      {room.generationComplete === false && room.hostUid === profile.uid && onResumeGeneration &&
        <div className="space-y-2 text-sm text-amber-100">
          <p>追加生成が止まった場合は、左側で同じ資料を選んで再開できます。</p>
          <button type="button" disabled={generationBusy} className="rpg-btn-gold px-3 py-2 disabled:opacity-50" onClick={onResumeGeneration}>追加生成を再開</button>
        </div>}
      {inviteUrl && room.status === 'waiting' && <div className="rpg-parchment space-y-4 p-4 text-[#2d1807]">
        <h2 className="text-lg font-bold">仲間を招待</h2>
        <label className="block">参加コード<input readOnly aria-label="参加コード" value={`${roomId}.${new URLSearchParams(new URL(inviteUrl).hash.slice(1)).get('invite')}`} onFocus={(e) => e.target.select()} className="mt-2 w-full rounded-lg border border-[#694322] bg-[#fffaf0] p-3 text-sm" /></label>
        <p className="text-sm">このリンクを知る人が参加できます。公開の場所には貼らず、参加してほしい人へ共有してください。</p>
        <div className="inline-block rounded-xl bg-white p-4"><QRCodeSVG value={inviteUrl} size={180} /></div>
        <input aria-label="招待リンク" readOnly value={inviteUrl} className="w-full rounded-lg border border-[#694322] bg-[#fffaf0] p-3 text-sm" onFocus={(e) => e.target.select()} />
        <button className="rpg-btn-gold px-4 py-3 font-black" onClick={async () => {
          try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); }
          catch { setCopied(false); }
        }}>{copied ? 'コピーしました' : 'リンクをコピー'}</button>
      </div>}
    </>}
  </div>;
}
