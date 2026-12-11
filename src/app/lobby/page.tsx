'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAppStore } from '@/lib/appStore';
import { createOnlineRoom } from '@/lib/firebase/rooms';
import { ROOM_CAPACITY } from '@/lib/roomContracts';

export default function LobbyEntryPage() {
  const router = useRouter();
  const { profile, firebaseEnabled } = useAppStore();
  const [title, setTitle] = useState('');
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const room = await createOnlineRoom(title, profile.nickname);
      router.push(`/lobby/${room.roomId}#invite=${room.inviteToken}`);
    } catch (err) { setError(err instanceof Error ? err.message : '作成できませんでした。'); }
    finally { setBusy(false); }
  }

  function openInvite(event: React.FormEvent) {
    event.preventDefault(); setError('');
    try {
      const url = new URL(invite.trim(), window.location.origin);
      if (url.origin !== window.location.origin || !/^\/lobby\/[a-f0-9]{32}$/.test(url.pathname) ||
          !/^[\w-]{43}$/.test(new URLSearchParams(url.hash.slice(1)).get('invite') ?? '')) throw new Error();
      router.push(url.pathname + url.hash);
    } catch { setError('このサイトの有効な招待リンクを入力してください。'); }
  }

  return <div className="mx-auto max-w-2xl space-y-6 px-4 py-10 text-amber-50">
    <div><h1 className="text-2xl font-black">協力ルーム</h1>
      <p className="mt-2 text-sm">ホストを含め最大{ROOM_CAPACITY}人・24時間有効。今回は集合まで対応しています。クイズの登録とバトル開始は次の段階です。</p></div>
    {process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true' && <p role="status" className="rounded-xl border border-sky-400 bg-slate-900 p-4 text-sky-100">ローカルEmulatorで確認中です。ここで作ったルームは実Firebaseに保存されません。</p>}
    {!firebaseEnabled ? <p role="alert" className="rounded-xl bg-amber-950 p-4">協力ルームにはFirebase認証の設定が必要です。</p> : <>
      <form onSubmit={create} className="space-y-4 rounded-2xl border border-amber-700 bg-slate-900/90 p-6">
        <h2 className="text-lg font-bold">ルームを作成</h2>
        <label className="block">講義名<input required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)}
          className="mt-2 w-full rounded-lg bg-slate-800 p-3" placeholder="例：アルゴリズムの復習" /></label>
        <p className="text-sm text-amber-100/80">招待リンクを受け取ったログイン済みの人が参加できます。参加者にはゲーム内表示名が共有されます。</p>
        <button disabled={busy} className="rounded-lg bg-amber-400 px-5 py-3 font-bold text-slate-950 disabled:opacity-50">{busy ? '作成中…' : 'ルームを作る'}</button>
      </form>
      <form onSubmit={openInvite} className="space-y-4 rounded-2xl border border-slate-600 bg-slate-900/90 p-6">
        <h2 className="text-lg font-bold">招待から参加</h2>
        <label className="block">招待リンク<input required type="text" value={invite} onChange={(e) => setInvite(e.target.value)}
          className="mt-2 w-full rounded-lg bg-slate-800 p-3" placeholder="受け取ったリンクを貼り付け" /></label>
        <button disabled={busy} className="rounded-lg bg-sky-300 px-5 py-3 font-bold text-slate-950">招待を開く</button>
      </form>
    </>}
    {error && <p role="alert" className="rounded-xl border border-rose-500 bg-slate-900 p-4 text-rose-200">{error}</p>}
  </div>;
}
