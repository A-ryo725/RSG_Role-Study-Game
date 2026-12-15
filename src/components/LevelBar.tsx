'use client';
import { useEffect, useRef, useState } from 'react';
import { levelBarSegments, levelFromExp, levelProgressPct, type LevelBarSegment } from '@/lib/level';

/** 経験値バーの色 */
export const LEVEL_BAR_COLOR = '#2DA32D';
/** リザルトのバー演出：始まるまでの待ち・1区間が伸びる時間・満了してから次のレベルへ移るまでの間（ms） */
const BAR_START_DELAY_MS = 400;
const BAR_FILL_MS = 700;
const BAR_LEVEL_UP_PAUSE_MS = 350;

type Tone = 'light' | 'dark';
const TONES: Record<Tone, { label: string; level: string; track: string; pct: string }> = {
  // ホームの明るい枠（#F6E6CC）の上
  light: { label: 'text-[#7a5a32]', level: 'text-[#2d1807]', track: 'bg-[#2d1807]/15', pct: 'text-[#7a5a32]' },
  // リザルトの木目パネルの上
  dark: { label: 'text-amber-200/80', level: 'text-amber-50', track: 'bg-black/40', pct: 'text-amber-200/85' },
};

/** 左に今のレベル、中央に今のレベルの経験値バー、右に何%かを出す */
function LevelBarView({ level, pct, tone, size, flash = false, rollKey }: {
  level: number; pct: number; tone: Tone; size: 'sm' | 'lg'; flash?: boolean; rollKey?: number;
}) {
  const c = TONES[tone];
  const lg = size === 'lg';
  return (
    <div className="flex min-w-0 items-center gap-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
      aria-label={`レベル${level}、次のレベルまで${pct}%`}>
      <span className={`flex shrink-0 items-baseline gap-0.5 font-black ${c.level}`}>
        <span className={`${lg ? 'text-xs' : 'text-[10px]'} font-bold ${c.label}`}>Lv</span>
        {/* レベルが上がったら数字を下からせり上げる（rollKey が変わるたびに再生） */}
        <span className={`inline-block overflow-hidden ${lg ? 'text-2xl' : 'text-sm'} leading-none`}>
          <span key={rollKey ?? level} className={rollKey ? 'level-roll-in inline-block' : 'inline-block'}>{level}</span>
        </span>
      </span>
      <div className={`relative min-w-0 flex-1 overflow-hidden rounded-full ${c.track} ${lg ? 'h-3.5' : 'h-2'}`}>
        <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: LEVEL_BAR_COLOR }} />
        {flash && <div className="level-bar-flash absolute inset-0 rounded-full bg-white" />}
      </div>
      <span className={`shrink-0 text-left font-mono font-bold tabular-nums ${c.pct} ${lg ? 'w-10 text-sm' : 'w-8 text-[10px]'}`}>{pct}%</span>
    </div>
  );
}

/** 動かない経験値バー（ホームの名前の横など） */
export function LevelBar({ exp, tone = 'light', className = '' }: { exp: number; tone?: Tone; className?: string }) {
  const info = levelFromExp(exp);
  return <div className={className}><LevelBarView level={info.level} pct={levelProgressPct(info)} tone={tone} size="sm" /></div>;
}

const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;

/** 時刻 t(ms) でのバーの状態。区間ごとに 伸びる → (次があれば)満了で光って間を置く、を繰り返す */
function barStateAt(segments: LevelBarSegment[], t: number) {
  let rest = t - BAR_START_DELAY_MS;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const last = i === segments.length - 1;
    if (rest < BAR_FILL_MS) {
      const p = rest <= 0 ? 0 : easeOutCubic(rest / BAR_FILL_MS);
      return { index: i, pct: Math.round(s.fromPct + (s.toPct - s.fromPct) * p), flash: false, done: false };
    }
    rest -= BAR_FILL_MS;
    if (last) return { index: i, pct: s.toPct, flash: false, done: true };
    if (rest < BAR_LEVEL_UP_PAUSE_MS) return { index: i, pct: 100, flash: true, done: false };
    rest -= BAR_LEVEL_UP_PAUSE_MS;
  }
  const end = segments[segments.length - 1];
  return { index: segments.length - 1, pct: end.toPct, flash: false, done: true };
}

/** リザルト用：獲得前→獲得後へ伸び、満了したらレベルの数字が上がって余りを次のバーへ持ち越す */
export function AnimatedLevelBar({ expBefore, expGained, onLevelUp }: {
  expBefore: number; expGained: number; onLevelUp?: () => void;
}) {
  const [segments] = useState(() => levelBarSegments(expBefore, expGained));
  const [state, setState] = useState(() => barStateAt(segments, 0));
  const lastIndex = useRef(0);
  const onLevelUpRef = useRef(onLevelUp);
  onLevelUpRef.current = onLevelUp;

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setState(barStateAt(segments, Number.POSITIVE_INFINITY));
      if (segments.length > 1) onLevelUpRef.current?.();
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const next = barStateAt(segments, now - start);
      if (next.index > lastIndex.current) { lastIndex.current = next.index; onLevelUpRef.current?.(); }
      setState(next);
      if (!next.done) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [segments]);

  const seg = segments[state.index];
  return <LevelBarView level={seg.level} pct={state.pct} tone="dark" size="lg" flash={state.flash}
    rollKey={state.index > 0 ? state.index : undefined} />;
}
