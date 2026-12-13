'use client';

import { useEffect, useState } from 'react';
import { Crown } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useAppStore } from '@/lib/appStore';
import { useOnlineRoom } from '@/lib/firebase/useOnlineRoom';
import { useRouter } from 'next/navigation';
import { RoomTurnPanel } from '@/components/RoomTurnPanel';

export function OnlineRoomPanel({ roomId, inviteToken, onResumeGeneration, generationBusy = false }: {
  roomId: string; inviteToken?: string; onResumeGeneration?: () => void; generationBusy?: boolean;
}) {
  const { profile } = useAppStore();
  const { room, members, error, inviteUrl } = useOnlineRoom(roomId, inviteToken);
  const [copied, setCopied] = useState(false);
  const router = useRouter();
  const hasBattle = Boolean(room?.battle);
  useEffect(() => {
    if (room?.quizReady) void import('@/components/three/BattleDungeonScene').catch(() => {});
  }, [room?.quizReady]);
  useEffect(() => {
    if (!hasBattle || !room || room.status === 'waiting' || error) return;
    const manage = new URLSearchParams(window.location.hash.slice(1)).get('manage') === '1';
    if (!manage) router.replace('/room/' + roomId);
  }, [hasBattle, room?.status, roomId, router, error]);
  return <div className="space-y-5 rounded-xl bg-[#2c1a0d] p-4 text-amber-50">
    {error ? <p role="alert" className="rounded-xl border border-rose-500 bg-slate-900 p-5 text-rose-200">{error}</p> : !room ?
      <p role="status">ルームに接続しています…</p> : <>
      <div className="rounded-xl border-2 border-[#7c5c2d] bg-[#2c1a0d] p-4">
        <h1 className="text-2xl font-black">{room.lectureTitle}</h1>
        <p className="mt-2">{room.status === 'waiting' ? '集合中' : room.status === 'finished' ? '終了' : '進行中'} · {members.length} / {room.capacity}人</p>
        <p className="mt-2 text-sm text-amber-100/80">有効期限：{new Date(room.expiresAtMs).toLocaleString('ja-JP')}</p>
        <h2 className="mt-5 font-black text-amber-200">出撃パーティ</h2>
        <ul className="mt-2 grid grid-cols-2 gap-2" aria-label="参加者一覧">{members.map((member) => <li key={member.uid} className={`rounded-lg border px-3 py-2 text-sm font-black ${member.uid === room.hostUid ? 'border-[#f0c96d] bg-[#f8edd4] text-[#2d1807]' : 'border-[#694322] bg-[#3d2513] text-amber-50'}`}>
          {member.nickname}{member.uid === profile.uid && '（自分）'}{member.uid === room.hostUid && (
            <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-black">
              <Crown className="h-3 w-3 text-amber-600" />
              ホスト
            </span>
          )}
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
