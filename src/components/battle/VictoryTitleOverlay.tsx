'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// ===== 勝利／敗北タイトル演出（画面全体に重ねるキャンバス） =====
// 描画は「開始からの経過秒 t の純粋な関数」。startAt（performance.now() 基準）を渡すので、
// 解説画面 → リザルト画面へ切り替わってコンポーネントが付け直されても、途中から続けて再生できる。

/** 演出全体の長さ（秒） */
export const VICTORY_TITLE_DURATION_S = 2.4;
/** 演出開始からリザルト画面へ切り替えるまで（ms）。字がまとまり下線が引かれたあと */
export const VICTORY_TITLE_SWITCH_MS = 1250;
/** 敗北演出全体の長さ（秒） */
export const DEFEAT_TITLE_DURATION_S = 2.25;
/** 敗北演出開始からリザルト画面へ切り替えるまで（ms）。文字が崩れはじめたところ */
export const DEFEAT_TITLE_SWITCH_MS = 1150;

const W = 320;
const H = 200;
/** 大画面で文字が大きくなりすぎないよう拡大率に上限 */
const MAX_SCALE = 3.4;
const TITLE = 'VICTORY';
const SUBTITLE = 'THE BATTLE IS WON';
const COLOR = { title: '#f0c96d', glow: 'rgba(251,191,36,0.55)', sub: '#fde7b0', star1: '#fbbf24', star2: '#f87171' };
const DEFEAT_TITLE = 'DEFEAT';
const DEFEAT_COLOR = { title: '#e7e0d6', dust: '#d6cfc4' };
const FONT = 'Inter,"Noto Sans JP","Hiragino Sans",sans-serif';
const MONO = '"JetBrains Mono",ui-monospace,SFMono-Regular,Menlo,monospace';

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const fract = (x: number) => x - Math.floor(x);
const hash = (n: number) => fract(Math.sin(n * 127.1 + 311.7) * 43758.5453);
const outCubic = (x: number) => 1 - (1 - x) ** 3;
const inCubic = (x: number) => x ** 3;
const inQuad = (x: number) => x * x;
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
const seg = (t: number, a: number, b: number, e: (x: number) => number = outCubic) =>
  e(clamp((t - a) / (b - a)));

function star(g: CanvasRenderingContext2D, x: number, y: number, r1: number, r2: number, fill: string, rot: number) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

/** 時刻 t（秒）の1コマを描く。座標は 320×200 の論理座標 */
export function drawVictoryTitle(g: CanvasRenderingContext2D, t: number) {
  const p = seg(t, 0.2, 0.85, outExpo);
  const out = seg(t, 2.05, 2.35, inCubic);
  const rl = seg(t, 0.75, 1.1, outExpo);
  const cy = 96;
  const fade = 1 - out;

  g.save();
  g.globalAlpha = fade;

  // 文字ごとの幅をはかり、広い字間から中央へ寄せる
  g.font = `900 42px ${FONT}`;
  const chars = [...TITLE];
  const widths = chars.map((c) => g.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let x = -total / 2;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.shadowColor = COLOR.glow;
  g.shadowBlur = 14;
  g.fillStyle = COLOR.title;
  chars.forEach((c, i) => {
    const cx = x + widths[i] / 2;
    x += widths[i];
    g.globalAlpha = fade * clamp(p * 1.6);
    g.fillText(c, W / 2 + cx * (1 + (1 - p) * 1.6), cy + 15);
  });
  g.shadowBlur = 0;
  g.globalAlpha = fade;

  // 下線
  if (rl > 0) {
    g.beginPath();
    g.moveTo(W / 2 - 110 * rl, cy + 30);
    g.lineTo(W / 2 + 110 * rl, cy + 30);
    g.strokeStyle = COLOR.title;
    g.lineWidth = 2;
    g.stroke();
  }

  // サブタイトル
  g.globalAlpha = fade * seg(t, 1.0, 1.3);
  g.font = `600 10px ${MONO}`;
  g.textBaseline = 'middle';
  g.fillStyle = COLOR.sub;
  g.fillText(SUBTITLE, W / 2, cy + 46);

  // 下線から舞い上がる光の粒
  for (let i = 0; i < 16; i++) {
    const t0 = 0.85 + hash(i) * 0.25;
    const q = clamp((t - t0) / (0.9 + hash(i + 2) * 0.4));
    if (q <= 0 || q >= 1) continue;
    const sx = W / 2 + (hash(i + 5) - 0.5) * 230;
    const sy = cy + 26 - outCubic(q) * (40 + hash(i + 8) * 50);
    g.globalAlpha = fade * (1 - q);
    star(g, sx, sy, 3 + 3 * (1 - q), 1.2, i % 3 ? COLOR.star1 : COLOR.star2, q * 2);
  }
  g.restore();
}

/** 敗北タイトルの1コマ：文字ごとに重さを失い、粒になって上へ消える */
export function drawDefeatTitle(g: CanvasRenderingContext2D, t: number) {
  const inn = seg(t, 0.05, 0.35);
  // 元デモは下に TRY AGAIN があったため上寄り。ボタンを無くしたので画面中央へ下げる
  const cy = 100;
  g.save();
  g.font = `900 40px ${FONT}`;
  const chars = [...DEFEAT_TITLE];
  const widths = chars.map((c) => g.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0);
  let x = -total / 2;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  chars.forEach((c, i) => {
    const cx = x + widths[i] / 2;
    x += widths[i];
    const t0 = 1.0 + i * 0.09;
    const q = seg(t, t0, t0 + 0.55, inQuad);
    if (q < 1) {
      g.save();
      g.globalAlpha = inn * (1 - q);
      g.translate(W / 2 + cx, cy + 14 - q * 20 - (1 - inn) * 6);
      g.scale(1 - q * 0.15, 1 - q * 0.35);
      g.fillStyle = DEFEAT_COLOR.title;
      g.fillText(c, 0, 0);
      g.restore();
    }
    // 崩れた文字から上へ散る粒
    for (let k = 0; k < 6; k++) {
      const qk = seg(t, t0 + k * 0.03, t0 + 0.7 + k * 0.03);
      if (qk <= 0 || qk >= 1) continue;
      const px = W / 2 + cx + (hash(i * 7 + k) - 0.5) * 22 + (hash(i * 3 + k + 1) - 0.5) * 16 * qk;
      const py = cy - hash(i * 11 + k) * 26 - qk * (24 + hash(i + k * 5) * 20);
      g.globalAlpha = (1 - qk) * 0.8;
      g.fillStyle = DEFEAT_COLOR.dust;
      g.fillRect(px - 1.5, py - 1.5, 3, 3);
    }
  });
  g.restore();
}

type TitleVariant = 'victory' | 'defeat';
const VARIANTS: Record<
  TitleVariant,
  {
    draw: (g: CanvasRenderingContext2D, t: number) => void;
    durationS: number;
    /** 動きを減らす設定で出す1枚の時刻 */
    stillT: number;
    /** 背景の暗幕を消しはじめる・消し終える時刻（秒） */
    bgFade: [number, number];
  }
> = {
  victory: { draw: drawVictoryTitle, durationS: VICTORY_TITLE_DURATION_S, stillT: 1.6, bgFade: [2.05, 2.35] },
  defeat: { draw: drawDefeatTitle, durationS: DEFEAT_TITLE_DURATION_S, stillT: 0.6, bgFade: [1.7, 2.2] },
};

/**
 * 画面全体に重ねる勝利／敗北タイトル。document.body へポータルで出すので、
 * 親の画面（バトル → リザルト）が切り替わっても同じ位置に表示され続ける。
 */
export function VictoryTitleOverlay({
  startAt,
  variant = 'victory',
  onDone,
}: {
  /** victory：VICTORY がまとまる／defeat：DEFEAT が崩れて消える */
  variant?: TitleVariant;
  /** 演出の開始時刻（performance.now() の値） */
  startAt: number;
  onDone?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let done = false;
    const cfg = VARIANTS[variant];

    const frame = (now: number) => {
      const elapsed = (now - startAt) / 1000;
      // 動きを減らす設定では、文字が読める状態の1枚を出してから終わる
      const t = reduce ? cfg.stillT : elapsed;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const s = Math.min(w / W, h / H, MAX_SCALE * dpr);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, h);
      g.setTransform(s, 0, 0, s, (w - W * s) / 2, (h - H * s) / 2);
      cfg.draw(g, t);
      if (backdropRef.current) {
        const bg = reduce ? 1 - clamp((elapsed - 1.2) / 0.3) : 1 - seg(elapsed, cfg.bgFade[0], cfg.bgFade[1], inCubic);
        backdropRef.current.style.opacity = String(bg);
      }
      if (elapsed >= cfg.durationS) {
        if (!done) {
          done = true;
          onDoneRef.current?.();
        }
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [startAt, variant]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[100]" aria-hidden="true">
      <div
        ref={backdropRef}
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(15,8,3,0.55)_0%,rgba(15,8,3,0.82)_70%)]"
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>,
    document.body
  );
}
