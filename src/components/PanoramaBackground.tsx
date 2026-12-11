'use client';

import Image from 'next/image';

// 横長のループ用画像（右端と左端がつながるように作ったもの）
const PANORAMA_SRC = '/images/bg-home-panorama.jpg';
const PANORAMA_WIDTH = 3736;
const PANORAMA_HEIGHT = 1024;
// 1周（画像1枚分）流れるのにかかる秒数。大きいほどゆっくり
export const PANORAMA_LOOP_SEC = 180;

/**
 * 右から左へゆっくり流れ続ける背景。
 * 同じ画像を2枚並べて帯にし、帯の半分（画像1枚分）動いたら最初に戻す。
 * 「視差効果を減らす」設定の端末では止めて表示する。
 */
export function PanoramaBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none overflow-hidden">
      <div
        className="animate-panorama-scroll flex h-full w-max"
        style={{ animationDuration: `${PANORAMA_LOOP_SEC}s` }}
      >
        {[0, 1].map((i) => (
          <Image
            key={i}
            src={PANORAMA_SRC}
            alt=""
            width={PANORAMA_WIDTH}
            height={PANORAMA_HEIGHT}
            // 2枚目も同じURLなので、遅延読み込みにせずすぐ読む（流れてきたときに空白を出さない）
            {...(i === 0 ? { priority: true } : { loading: 'eager' as const })}
            // 画面の高さに合わせて表示するので、縦長の画面ほど横幅に対して大きく表示される
            sizes="(orientation: portrait) 700vw, 400vw"
            quality={78}
            className="h-full w-auto max-w-none"
            draggable={false}
          />
        ))}
      </div>
    </div>
  );
}
