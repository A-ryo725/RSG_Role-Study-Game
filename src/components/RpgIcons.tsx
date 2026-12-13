import React from 'react';
import type { BossStyle } from '@/types';

/** RSG 初期紋章：立体メタリックゴールドの「R」× シールド 3D アイコン */
export function RpgCrestIcon({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/icons/icon-crest-r.png"
      alt=""
      draggable={false}
      className={`${className} pointer-events-none select-none object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)]`}
    />
  );
}

/** レイド出撃用：銀の剣を前・騎士の盾を後ろに配した 3D アイコン */
export function RpgSwordShieldIcon({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/icons/icon-raid.png"
      alt=""
      draggable={false}
      className={`${className} pointer-events-none select-none object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]`}
    />
  );
}

/** ボス牧場用：浮遊島と牧場小屋・ちびドラゴンの 3D アイコン */
export function RpgRanchIcon({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/icons/icon-ranch.png"
      alt=""
      draggable={false}
      className={`${className} pointer-events-none select-none object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]`}
    />
  );
}

/** ボス図鑑用：金金具の開いた魔導書 3D アイコン */
export function RpgGrimoireIcon({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/icons/icon-dex.png"
      alt=""
      draggable={false}
      className={`${className} pointer-events-none select-none object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]`}
    />
  );
}

/** 交換所用：青いクリスタルと金貨の 3D アイコン */
export function RpgCrystalShopIcon({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/images/icons/icon-shop.png"
      alt=""
      draggable={false}
      className={`${className} pointer-events-none select-none object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]`}
    />
  );
}

/** 属性別エンブレム SVG（絵文字の代わり） */
export function RpgAttributeIcon({
  style,
  className = 'h-4 w-4',
}: {
  style: BossStyle;
  className?: string;
}) {
  if (style === 'dragon') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="14" fill="#dc2626" stroke="#fde047" strokeWidth="2.4" />
        <path
          d="M16 6 C20 11 23 15 21 21 C19.5 24 12.5 24 11 21 C9 16 12 11 16 6 Z"
          fill="#fef08a"
          stroke="#7c2d12"
          strokeWidth="1.6"
        />
      </svg>
    );
  }
  if (style === 'golem') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="14" fill="#334155" stroke="#22d3ee" strokeWidth="2.4" />
        <polygon points="16,5 24,14 21,25 11,25 8,14" fill="#22d3ee" stroke="#083344" strokeWidth="1.8" />
      </svg>
    );
  }
  if (style === 'ghost') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <circle cx="16" cy="16" r="14" fill="#6d28d9" stroke="#f472b6" strokeWidth="2.4" />
        <path
          d="M10 22 V14 A6 6 0 0 1 22 14 V22 L19 19.5 L16 22 L13 19.5 Z"
          fill="#f5d0fe"
          stroke="#3b0764"
          strokeWidth="1.6"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="#0284c7" stroke="#bae6fd" strokeWidth="2.4" />
      <path
        d="M16 7 C21 13 22 18 20 22 C18 25 14 25 12 22 C10 18 11 13 16 7 Z"
        fill="#7dd3fc"
        stroke="#0c4a6e"
        strokeWidth="1.6"
      />
    </svg>
  );
}

/** プレイヤーカード用：カスタム画像、または初期 R 紋章／ロール別 RPG SVG アイコン */
export function RpgRoleAvatarIcon({
  roleId,
  customImage,
  className = 'h-full w-full',
}: {
  roleId?: string;
  customImage?: string | null;
  className?: string;
}) {
  if (customImage && /^data:image\/(png|jpeg|webp);base64,/i.test(customImage)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={customImage} alt="" className={`${className} rounded-[inherit] object-cover`} />
    );
  }

  if (roleId === 'sword') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <polygon points="7,21 21,7 25,7 25,11 11,25" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
        <rect x="6" y="18" width="9" height="3.5" rx="1" transform="rotate(45 10.5 19.7)" fill="#facc15" stroke="#0f172a" strokeWidth="1.8" />
      </svg>
    );
  }
  if (roleId === 'magic') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <polygon points="16,4 19,13 28,16 19,19 16,28 13,19 4,16 13,13" fill="#fde047" stroke="#0f172a" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (roleId === 'shield') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <path d="M16 4 L26 8 V16 C26 22 21 26 16 28 C11 26 6 22 6 16 V8 Z" fill="#34d399" stroke="#0f172a" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M16 9 L21 11 V16 C21 19.5 18.5 22 16 23.2 C13.5 22 11 19.5 11 16 V11 Z" fill="#a7f3d0" />
      </svg>
    );
  }
  if (roleId === 'bow') {
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
        <path d="M9 6 Q25 16 9 26" fill="none" stroke="#f59e0b" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="9" y1="6" x2="9" y2="26" stroke="#e2e8f0" strokeWidth="1.5" />
        <line x1="7" y1="16" x2="25" y2="16" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
        <polygon points="26,16 21,13 21,19" fill="#38bdf8" stroke="#0f172a" strokeWidth="1.2" />
      </svg>
    );
  }

  return <RpgCrestIcon className={className} />;
}
