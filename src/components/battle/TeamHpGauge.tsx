'use client';

import React, { useId } from 'react';
import { DelayedHpBar } from './DelayedHpBar';

/** ネオンの色 */
const NEON = '#ff5ee0';
const NEON_GLOW = 'drop-shadow(0 0 2px #ff2fd0) drop-shadow(0 0 4px rgb(255 47 208 / 60%))';
/** 金属フレームの色 */
const METAL = '#4a4a57';
const METAL_LIGHT = '#7b7b8b';
const METAL_DARK = '#16161d';

/** 全体の高さ（px）。両端の飾りはこの高さに合わせて描く */
const H = 34;
/** 上下レールの太さ（px）。ゲージの高さは H - RAIL * 2 */
const RAIL = 9;
/** 左右の飾りの幅（px） */
const CAP_W = 44;
/** ゲージ区切りの目盛り位置 */
const TICKS = [20, 40, 60, 80];

/** 中央の上下レール（金属＋ネオン線＋目盛り） */
function Rail({ side }: { side: 'top' | 'bottom' }) {
  const top = side === 'top';
  return (
    <div
      className="absolute inset-x-0"
      style={{
        [top ? 'top' : 'bottom']: 0,
        height: RAIL,
        background: METAL,
        borderTop: `1px solid ${top ? METAL_LIGHT : METAL_DARK}`,
        borderBottom: `1px solid ${top ? METAL_DARK : METAL_LIGHT}`,
      }}
    >
      <div
        className="absolute inset-x-0"
        style={{ top: top ? 2.8 : 3.4, height: 1.6, background: NEON, filter: NEON_GLOW }}
      />
      {TICKS.map((t) => (
        <div
          key={t}
          className="absolute"
          style={{
            left: `${t}%`,
            [top ? 'top' : 'bottom']: 3.5,
            width: 2,
            height: 4,
            background: NEON,
            filter: NEON_GLOW,
          }}
        />
      ))}
    </div>
  );
}

/** 左端：斜めにカットした金属の端（ネオン線入り） */
function LeftCap() {
  return (
    <svg width={CAP_W} height={H} viewBox={`0 0 ${CAP_W} ${H}`} className="block shrink-0" aria-hidden="true">
      <path
        d="M10,0 H44 V9 H21 L16.3,25 H44 V34 H0 Z"
        fill={METAL}
        stroke={METAL_DARK}
        strokeWidth={1}
      />
      <path d="M44,4.5 H12.7 L5.3,29.5 H44" fill="none" stroke={NEON} strokeWidth={1.6} style={{ filter: NEON_GLOW }} />
    </svg>
  );
}

/** 右端：斜めにカットした金属の端（ネオン線入り） */
function RightCap() {
  return (
    <svg width={CAP_W} height={H} viewBox={`0 0 ${CAP_W} ${H}`} className="block shrink-0" aria-hidden="true">
      <path
        d="M0,0 H44 L34,34 H0 V25 H23.3 L28,9 H0 Z"
        fill={METAL}
        stroke={METAL_DARK}
        strokeWidth={1}
      />
      <path d="M0,4.5 H39 L31.6,29.5 H0" fill="none" stroke={NEON} strokeWidth={1.6} style={{ filter: NEON_GLOW }} />
    </svg>
  );
}

/** 左端に重ねる、金属の台座にはまったハートの宝石 */
function HeartGem() {
  const id = useId().replace(/:/g, '');
  return (
    <svg
      width={40}
      height={40}
      viewBox="0 0 40 40"
      className="pointer-events-none absolute z-20"
      style={{ left: -8, top: (H - 40) / 2 }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${id}-gem`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#ffd2f6" />
          <stop offset="0.45" stopColor="#ff5ee0" />
          <stop offset="1" stopColor="#a3128f" />
        </linearGradient>
        <linearGradient id={`${id}-bezel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={METAL_LIGHT} />
          <stop offset="1" stopColor="#2c2c36" />
        </linearGradient>
      </defs>
      {/* 台座 */}
      <path d="M20,1 L33,6 L39,19 L33,33 L20,39 L7,33 L1,19 L7,6 Z" fill={`url(#${id}-bezel)`} stroke={METAL_DARK} strokeWidth={1.2} />
      <path
        d="M20,5 L30.5,9 L35,19 L30.5,30 L20,35 L9.5,30 L5,19 L9.5,9 Z"
        fill="#24242d"
        stroke={NEON}
        strokeWidth={1.2}
        style={{ filter: NEON_GLOW }}
      />
      {/* ハート */}
      <g style={{ filter: 'drop-shadow(0 0 3px #ff2fd0)' }}>
        <path
          d="M20,31 L10,20.5 C6.8,17.2 7.8,11.8 12,10.9 C15.2,10.2 18,11.8 20,14.6 C22,11.8 24.8,10.2 28,10.9 C32.2,11.8 33.2,17.2 30,20.5 Z"
          fill={`url(#${id}-gem)`}
          stroke="#ffe3fa"
          strokeWidth={0.8}
        />
        {/* カット面 */}
        <path
          d="M20,14.6 L20,31 M12,10.9 L15.5,18 L20,31 M28,10.9 L24.5,18 L20,31 M8.6,17 L15.5,18 L20,14.6 L24.5,18 L31.4,17"
          fill="none"
          stroke="#fff"
          strokeOpacity={0.45}
          strokeWidth={0.6}
        />
        <path d="M12.4,12.4 L15.2,17.2 L10,16.4 Z" fill="#fff" fillOpacity={0.6} />
      </g>
    </svg>
  );
}

/**
 * 味方チームの体力ゲージ。メタルフレーム＋ピンクのネオン＋左端にハートの宝石、右端に数値プレート。
 * 中身は DelayedHpBar なので、減ったときの白い残像の演出はそのまま。
 */
export function TeamHpGauge({
  value,
  max,
  className = '',
}: {
  value: number;
  max: number;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`} style={{ height: H }}>
      {/* ゲージ本体（左右の飾りの下にもぐらせて、斜めの切り口で見切る） */}
      <div className="absolute" style={{ top: RAIL, bottom: RAIL, left: CAP_W - 30, right: CAP_W - 24 }}>
        <DelayedHpBar
          value={value}
          max={max}
          fillClassName="bg-gradient-to-b from-pink-300 via-fuchsia-500 to-fuchsia-700"
          trackClassName="bg-[#3a0f2c]"
          ghostClassName="bg-white"
          className="h-full w-full"
        />
        {/* ゲージ上辺の影 */}
        <div className="pointer-events-none absolute inset-0 shadow-[inset_0_2px_3px_rgb(0_0_0/65%)]" />
      </div>
      {/* 金属フレーム */}
      <div className="pointer-events-none absolute inset-0 z-10 flex">
        <LeftCap />
        <div className="relative flex-1">
          <Rail side="top" />
          <Rail side="bottom" />
        </div>
        <RightCap />
      </div>
      <HeartGem />
      {/* 右端の数値プレート */}
      <div
        className="pointer-events-none absolute z-20 flex items-center justify-center"
        style={{
          right: -2,
          top: (H - 20) / 2,
          height: 20,
          minWidth: 72,
          padding: '0 8px',
          transform: 'skewX(-16deg)',
          background: 'linear-gradient(#2c2c36, #18181f)',
          border: `1.5px solid ${NEON}`,
          boxShadow: `0 0 4px #ff2fd0, inset 0 0 3px rgb(255 47 208 / 50%), 0 0 0 1.5px ${METAL_DARK}`,
        }}
      >
        <span
          className="block font-mono text-[11px] font-black leading-none text-white [text-shadow:0_0_3px_#ff2fd0,0_1px_0_#000]"
          style={{ transform: 'skewX(16deg)' }}
          aria-label={`味方HP ${value} / ${max}`}
        >
          {value}/{max}
        </span>
      </div>
    </div>
  );
}
