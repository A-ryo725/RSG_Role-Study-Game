'use client';

import React, { useEffect, useState } from 'react';
import { COMBO_BONUS_PER } from '@/lib/battle/result';
import {
  PointsAnimationState,
  samplePointsAnimation,
} from './resultPointsAnimation';

interface AnimatedEarnedPointsProps {
  /** ステージクリア等で得た基本ポイント（コンボボーナスを除く） */
  basePt: number;
  /** 最大コンボ数 */
  maxCombo: number;
  /** 最大コンボによる追加ボーナスポイント */
  bonusPt: number;
  /** 数値部分の追加クラス */
  valueClassName?: string;
  /** 追加ボーナス行の追加クラス */
  bonusClassName?: string;
}

/**
 * 獲得単位ポイントを「0 → 基本ポイント」→「追加ボーナス表示＆加算」の順でアニメーション表示する。
 */
export function AnimatedEarnedPoints({
  basePt,
  maxCombo,
  bonusPt,
  valueClassName = 'mt-1 text-2xl font-black text-emerald-400',
  bonusClassName = 'mt-1 text-xs font-bold text-amber-200/80',
}: AnimatedEarnedPointsProps) {
  const totalPt = Math.max(0, Math.round(basePt)) + Math.max(0, Math.round(bonusPt));
  const [state, setState] = useState<PointsAnimationState>(() =>
    samplePointsAnimation(0, basePt, bonusPt)
  );

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setState({
        displayedPt: totalPt,
        showBonus: true,
        addingBonus: false,
        done: true,
      });
      return;
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const next = samplePointsAnimation(now - start, basePt, bonusPt);
      setState(next);
      if (!next.done) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    setState(samplePointsAnimation(0, basePt, bonusPt));
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [basePt, bonusPt, totalPt]);

  return (
    <>
      <div
        className={`${valueClassName} inline-block origin-left tabular-nums transition-transform duration-150 ${
          state.addingBonus ? 'scale-105 text-emerald-300' : 'scale-100'
        }`}
      >
        +{state.displayedPt} Pt
      </div>
      <div
        className={`${bonusClassName} transition-all duration-300 ${
          state.showBonus
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-1 opacity-0'
        }`}
        aria-hidden={!state.showBonus}
      >
        追加ボーナス：最大コンボ {maxCombo} × {COMBO_BONUS_PER}pt = +{bonusPt}pt
      </div>
    </>
  );
}
