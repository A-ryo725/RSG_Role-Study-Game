'use client';
import { useEffect, useState } from 'react';
import { subscribeOnlineReward } from '@/lib/firebase/rooms';
import { levelFromExp } from '@/lib/level';
import type { OnlineReward } from '@/lib/onlineItems';

/** オンラインリザルトの獲得EXP・レベル表示。付与記録（サーバーが書く）を読んで、付与前→後のレベルを出す。 */
export function ResultLevelPanel({ uid, roomId, victory }: { uid: string; roomId: string; victory: boolean }) {
  const [state, setState] = useState<{ reward: OnlineReward | null; error: boolean }>({ reward: null, error: false });
  useEffect(() => subscribeOnlineReward(uid, roomId,
    reward => setState({ reward, error: false }),
    () => setState({ reward: null, error: true })), [uid, roomId]);

  if (state.error) return <p className="text-sm text-amber-200/80">EXPを読み取れませんでした。</p>;
  if (!state.reward) return <p className="text-sm text-amber-200/80" role="status">EXPを反映しています…</p>;

  const { expGained, expBefore } = state.reward;
  const before = levelFromExp(expBefore);
  const after = levelFromExp(expBefore + expGained);
  const levelUp = after.level > before.level;
  const progress = after.nextExp > 0 ? Math.round((after.currentExp / after.nextExp) * 100) : 100;

  return (
    <div aria-label="獲得EXPとレベル">
      <p className="text-xs font-bold text-amber-200/80">獲得 EXP</p>
      <p className="mt-1 text-2xl font-black text-sky-300">
        {victory ? `+${expGained}` : '+0'}
        {!victory && <span className="ml-2 text-sm font-bold text-amber-200/85">EXPはステージクリア時だけ獲得できます</span>}
      </p>
      <div className="mt-2 flex items-center gap-3">
        <span className="text-lg font-black">
          {levelUp ? <>Lv.{before.level} → <span className="text-amber-300">Lv.{after.level}</span></> : <>Lv.{after.level}</>}
        </span>
        {levelUp && <span className="animate-bounce rounded bg-amber-400 px-2 py-0.5 text-sm font-black text-[#2a170a]">LEVEL UP!</span>}
      </div>
      <div className="mt-1 h-2 w-full max-w-xs overflow-hidden rounded-full bg-black/40" aria-hidden>
        <div className="h-full bg-sky-400 transition-[width] duration-700" style={{ width: `${progress}%` }} />
      </div>
      {after.nextExp > 0 && <p className="mt-1 text-xs text-amber-200/80">次のレベルまで {after.nextExp - after.currentExp} EXP</p>}
    </div>
  );
}
