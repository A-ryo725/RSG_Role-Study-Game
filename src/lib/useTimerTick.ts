'use client';

import { useEffect } from 'react';
import { startTimerTick } from './sound';

/** 制限時間の残りが少ないあいだ（playing が true のあいだ）、タイマー音をループで鳴らす */
export function useTimerTick(playing: boolean) {
  useEffect(() => {
    if (!playing) return;
    return startTimerTick(true);
  }, [playing]);
}
