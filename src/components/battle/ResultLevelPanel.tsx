'use client';
import { useEffect, useState } from 'react';
import { subscribeOnlineReward } from '@/lib/firebase/rooms';
import { levelFromExp } from '@/lib/level';
import type { OnlineReward } from '@/lib/onlineItems';
import { AnimatedLevelBar } from '@/components/LevelBar';

/** オンラインリザルトの獲得EXP・経験値バー。付与記録（サーバーが書く）を読んで、付与前→後へバーを伸ばす。 */
export function ResultLevelPanel({ uid, roomId, victory }: { uid: string; roomId: string; victory: boolean }) {
  const [state, setState] = useState<{ reward: OnlineReward | null; error: boolean }>({ reward: null, error: false });
  const [levelUps, setLevelUps] = useState(0);
  useEffect(() => subscribeOnlineReward(uid, roomId,
    reward => setState({ reward, error: false }),
    () => setState({ reward: null, error: true })), [uid, roomId]);

  if (state.error) return <p className="text-sm text-amber-200/80">EXPを読み取れませんでした。</p>;
  if (!state.reward) return <p className="text-sm text-amber-200/80" role="status">EXPを反映しています…</p>;

  const { expGained, expBefore } = state.reward;
  const after = levelFromExp(expBefore + expGained);

  return (
    <div aria-label="獲得EXPとレベル">
      <div className="flex items-center gap-3">
        <p className="text-xs font-bold text-amber-200/80">獲得 EXP</p>
        {levelUps > 0 && <span key={levelUps} className="level-roll-in rounded px-2 py-0.5 text-xs font-black text-white" style={{ backgroundColor: '#2DA32D' }}>LEVEL UP!</span>}
      </div>
      <p className="mt-1 text-2xl font-black" style={{ color: '#2DA32D' }}>
        +{victory ? expGained : 0}
        {!victory && <span className="ml-2 text-sm font-bold text-amber-200/85">EXPはステージクリア時だけ獲得できます</span>}
      </p>
      <div className="mt-2 max-w-sm">
        <AnimatedLevelBar expBefore={expBefore} expGained={expGained} onLevelUp={() => setLevelUps(n => n + 1)} />
      </div>
      {after.nextExp > 0 && <p className="mt-1 text-xs text-amber-200/80">次のレベルまで {after.nextExp - after.currentExp} EXP</p>}
    </div>
  );
}
