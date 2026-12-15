'use client';

import React, { useState } from 'react';

/**
 * 2D表示の雑魚の画像。3D表示と同じ敵（pickMobModel の結果）の絵を出す。
 * 画像がまだ置かれていない・読み込めないときは「？」のシルエットを出す。
 */
export function Mob2DImage({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) {
    return (
      <svg role="img" aria-label={alt} viewBox="0 0 100 100" className={`aspect-square h-full w-auto ${className}`}>
        <ellipse cx="50" cy="56" rx="40" ry="38" fill="rgb(2 6 23 / 0.75)" />
        <text x="50" y="72" textAnchor="middle" fontSize="48" fontWeight="900" fill="#94a3b8">?</text>
      </svg>
    );
  }
  return (
    // 画像が無いときに onError で切り替えるため、next/image ではなく img を使う
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} draggable={false} onError={() => setFailedSrc(src)} className={`h-full w-auto object-contain ${className}`} />
  );
}
