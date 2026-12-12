'use client';
import { useEffect, useRef, useState } from 'react';
import { useOnlineWallet } from '@/lib/firebase/useOnlineWallet';
import { postRoom, RoomRequestError } from '@/lib/firebase/rooms';
import { ONLINE_ITEMS, type OnlineItemId } from '@/lib/onlineItems';

export function OnlineShopSection() {
  const { uid, wallet, error } = useOnlineWallet();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [retryItem, setRetryItem] = useState<OnlineItemId | null>(null);
  const running = useRef(false);
  useEffect(() => {
    setMessage(''); setRetryItem(null);
    try {
      const pending = JSON.parse(sessionStorage.getItem(`slide-raid-online-purchase:${uid}`) || 'null');
      if (pending && Object.hasOwn(ONLINE_ITEMS, pending.itemId)) setRetryItem(pending.itemId);
    } catch { setMessage('交換情報を読み取れません。ブラウザの保存設定を確認してください。'); }
  }, [uid]);
  async function buy(itemId: OnlineItemId) {
    if (running.current) return;
    running.current = true; setBusy(true); setMessage('');
    const key = `slide-raid-online-purchase:${uid}`;
    try {
      const raw = sessionStorage.getItem(key);
      const pending = raw ? JSON.parse(raw) : { itemId, requestId: crypto.randomUUID() };
      if (pending.itemId !== itemId) { setMessage('前の交換の確認が必要です。同じアイテムをもう一度押してください。'); return; }
      sessionStorage.setItem(key, JSON.stringify(pending));
      await postRoom('/api/online-shop', pending);
      sessionStorage.removeItem(key);
      setRetryItem(null);
      setMessage(`「${ONLINE_ITEMS[itemId].name}」を交換しました。`);
    } catch (err) {
      // 接続断・サーバー失敗時は同じ購入番号を保持。応答喪失後の再送でも再課金しない。
      if (err instanceof RoomRequestError && [400, 409].includes(err.status)) { sessionStorage.removeItem(key); setRetryItem(null); }
      else setRetryItem(itemId);
      setMessage(err instanceof Error ? err.message : '交換を確認できません。同じアイテムで再試行してください。');
    } finally { running.current = false; setBusy(false); }
  }
  return <section aria-label="オンラインPt交換所" className="mt-6 space-y-3 border-t-2 border-[#c5a467] pt-4">
    <h3 className="text-lg font-black">オンラインPt交換所 · {wallet ? `${wallet.points}Pt` : '読込中'}</h3>
    <p className="text-xs font-bold">オンラインレイドで獲得したPtを使えます。ここで交換した道具はオンラインバトル用です。</p>
    <p className="text-xs">鋏は誤答2つを消去、ルーペは自分だけにヒントを表示、バリアはそのターンの味方全員の被ダメージを半減します。</p>
    {(message || error) && <p role="status" className="rounded-lg bg-amber-100 p-3 text-sm">{message || error}</p>}
    {retryItem && <button className="rpg-btn-gold p-2 text-sm" disabled={busy} onClick={() => void buy(retryItem)}>「{ONLINE_ITEMS[retryItem].name}」の交換を再確認</button>}
    <div className="grid gap-3 sm:grid-cols-3">{(Object.keys(ONLINE_ITEMS) as OnlineItemId[]).map(id => <div key={id} className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3 text-sm font-bold">
      <p>{ONLINE_ITEMS[id].name}</p><p>所持 {wallet?.items[id] ?? '—'}</p>
      <button className="rpg-btn-gold mt-3 w-full p-2 disabled:opacity-50" disabled={busy || !wallet || wallet.points < ONLINE_ITEMS[id].cost || (wallet.items[id] ?? 0) >= 99} onClick={() => void buy(id)}>{ONLINE_ITEMS[id].cost} オンラインPtで交換</button>
    </div>)}</div>
  </section>;
}
