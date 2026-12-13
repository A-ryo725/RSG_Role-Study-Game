'use client';

import React from 'react';
import { Circle, X } from 'lucide-react';
import type { PlayerState } from '@/types';
import type { SideCardsLayout } from './enemyStageLayout';
import { RpgRoleAvatarIcon } from '@/components/RpgIcons';

/**
 * バトルステージの左右に置くプレイヤー表示（アバター・名前・状態・〇✕・スタンプ吹き出し）。
 * 位置と大きさは computeEnemyStageLayout の cards で決める。
 * スマホでは名前だけ（状態はアバターの緑の点）、幅が狭いときはアバターと〇✕だけにする。
 */
export function PlayerCard({
  player: p,
  cards,
  side,
  row = 0,
  phase,
  isRevealed,
  isCorrect,
  isReady,
  className = '',
}: {
  player: PlayerState;
  /** ステージの左右に置くときの位置と大きさ。省略するとステージの外の帯に並べる（親の大きさいっぱい） */
  cards?: SideCardsLayout;
  side?: 'left' | 'right';
  /** 上から何枚目か（0 始まり） */
  row?: number;
  phase: 'answering' | 'reveal' | 'finalReveal' | 'result';
  isRevealed: boolean;
  isCorrect: boolean;
  isReady: boolean;
  className?: string;
}) {
  const hasAnswered = p.answeredIndex !== null;
  const showName = cards ? cards.showName : true;
  const status =
    phase === 'reveal'
      ? isReady
        ? '準備OK'
        : '解説を確認中…'
      : hasAnswered
      ? p.answerTimeSec === null ? '回答済み' : `回答 ${p.answerTimeSec.toFixed(1)}s`
      : '思考中…';

  const isBareCrest = !p.avatarImage && (p.avatarEmoji === 'crest' || !p.avatarEmoji);

  return (
    <div
      data-player-card={side ?? 'row'}
      className={`pointer-events-none z-10 flex items-center rounded-lg border-2 shadow-[0_2px_0_rgb(0_0_0/45%)] sm:rounded-xl ${
        cards ? 'absolute' : 'relative h-full min-w-0'
      } ${showName ? 'gap-1 px-0.5 sm:gap-2 sm:px-2' : 'justify-center'} ${
        p.isSelf
          ? 'border-[#f0c96d] bg-[#fbf1d8]/95 text-[#2d1807]'
          : 'border-[#9e7738] bg-[#1f130a]/90 text-amber-50'
      } ${className}`}
      style={
        cards
          ? {
              top: cards.top + row * (cards.height + cards.gap),
              ...(side === 'left' ? { left: cards.inset } : { right: cards.inset }),
              width: cards.width,
              height: cards.height,
            }
          : undefined
      }
      title={`${p.name}：${status}`}
    >
      {/* スタンプ吹き出し（カードの上に重ね、隣の敵にはかけない） */}
      {p.lastStamp && (
        <div className="absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg border-2 border-[#4a2c14] bg-[#fffaf0] px-1.5 py-0.5 text-[10px] font-black text-[#2d1807] shadow-[0_2px_0_#1c0f05] sm:px-2 sm:text-[11px]">
          {showName ? p.lastStamp : p.lastStamp.split(' ')[0]}
        </div>
      )}

      {/* 一斉公開時の〇/✕バッジ（カードの内側の右端） */}
      {isRevealed && (
        <div
          className={`absolute right-0.5 top-1/2 z-10 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#2d1807] text-[10px] font-black shadow-[0_2px_0_#1c0f05] sm:right-2 sm:h-7 sm:w-7 sm:text-sm pl:right-1 pl:h-5 pl:w-5 pl:text-[10px] ${
            isCorrect ? 'bg-emerald-400 text-slate-900' : 'bg-rose-500 text-white'
          }`}
        >
          {isCorrect ? (
            <Circle className="h-3 w-3 text-slate-900 sm:h-4 sm:w-4" strokeWidth={3.5} aria-label="正解" />
          ) : (
            // 赤い背景に埋もれないよう、不正解の×は白で描く
            <X className="h-3 w-3 text-white sm:h-4 sm:w-4" strokeWidth={3.5} aria-label="不正解" />
          )}
        </div>
      )}

      <div
        className={`relative flex h-[18px] w-[18px] shrink-0 items-center justify-center overflow-hidden sm:h-9 sm:w-9 pl:h-6 pl:w-6 ${
          isBareCrest
            ? ''
            : 'rounded-md border-2 border-[#2d1807] p-0.5 sm:rounded-lg'
        }`}
        style={isBareCrest ? undefined : { backgroundColor: p.avatarColor }}
      >
        <RpgRoleAvatarIcon roleId={p.avatarEmoji} customImage={p.avatarImage} className="h-full w-full" />
        {/* スマホ用：状態の文字を省く代わりに回答済み／準備OKの点 */}
        {((hasAnswered && phase === 'answering') || (phase === 'reveal' && isReady)) && (
          <span className="absolute -bottom-1 -right-1 h-2.5 w-2.5 rounded-full border-2 border-[#2d1807] bg-emerald-400 sm:hidden" />
        )}
      </div>

      {showName && (
        <div className={`min-w-0 flex-1 ${isRevealed ? 'pr-5 sm:pr-8 pl:hidden' : ''}`}>
          <div className="truncate text-[10px] font-black leading-tight sm:text-xs">
            {p.name}
            {p.isSelf && <span className="hidden sm:inline"> (自分)</span>}
          </div>
          <div
            className={`hidden truncate text-[10px] font-extrabold leading-tight sm:block pl:hidden ${
              p.isSelf ? 'text-[#694322]' : 'text-amber-200/80'
            }`}
          >
            {status}
          </div>
        </div>
      )}
    </div>
  );
}
