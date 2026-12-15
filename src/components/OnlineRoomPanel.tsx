'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Crown, Play, Users, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { RpgRoleAvatarIcon } from '@/components/RpgIcons';
import { DIFFICULTY_META } from '@/data/mockData';
import { useAppStore } from '@/lib/appStore';
import { resolveAvatarImage } from '@/lib/avatar';
import { gameRequest } from '@/lib/firebase/rooms';
import { useOnlineRoom } from '@/lib/firebase/useOnlineRoom';
import type { GameAction } from '@/lib/roomContracts';
import type { AnswerFormat, Difficulty } from '@/types';
import { useRouter } from 'next/navigation';
import { RoomTurnPanel } from '@/components/RoomTurnPanel';
import { RaidStartOverlay } from '@/components/battle/RaidStartOverlay';
import { raidIntroPlayedKey, toOnlinePlayers } from '@/components/battle/onlinePlayers';

const QR_CODE_SIZE = 140;
const LOBBY_PANEL_MIN_HEIGHT_CLASS = 'min-h-[348px]';
const MEMBER_ROLE_ICONS = ['sword', 'magic', 'shield', 'bow'] as const;
const MEMBER_AVATAR_COLORS = ['#fde68a', '#bae6fd', '#bbf7d0', '#fecdd3'] as const;

const CLOSE_BUTTON_CLASS =
  'inline-flex items-center gap-1.5 px-1 py-2 text-sm font-black text-[#5c3a21] transition-colors hover:text-[#2d1807]';

export function OnlineRoomPanel({
  roomId,
  inviteToken,
  fallbackSettings,
  onResumeGeneration,
  generationBusy = false,
  generationError = '',
  canRetryGeneration = false,
  onRetryGeneration,
  onClose,
}: {
  roomId: string;
  inviteToken?: string;
  fallbackSettings?: {
    difficulty: Difficulty;
    format: AnswerFormat;
    timeLimitSec: number;
  };
  onResumeGeneration?: () => void;
  generationBusy?: boolean;
  generationError?: string;
  canRetryGeneration?: boolean;
  onRetryGeneration?: () => void;
  onClose?: (invalidateCachedRoom?: boolean) => void;
}) {
  const { profile } = useAppStore();
  const { room, members, error, inviteUrl } = useOnlineRoom(roomId, inviteToken);
  const [copied, setCopied] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [demoLimit, setDemoLimit] = useState(10);
  const router = useRouter();
  const hasBattle = Boolean(room?.battle);
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true';

  useEffect(() => {
    if (room?.quizReady) void import('@/components/three/BattleDungeonScene').catch(() => {});
  }, [room?.quizReady]);

  // 管理画面（#manage=1）として開いたか。開始後もバトル画面へは移らず、進行パネルを出す
  const readManage = () =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.hash.slice(1)).get('manage') === '1';
  const [manageMode, setManageMode] = useState(readManage);
  useEffect(() => {
    const update = () => setManageMode(readManage());
    update();
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, [roomId]);
  // 「全員で開始」でこの画面のまま開始を見届けたときは、レイド開始演出を流してからバトル画面へ移る
  const [introKey, setIntroKey] = useState<number | null>(null);
  const prevStatusRef = useRef(room?.status);
  const goBattle = () => router.replace('/room/' + roomId);
  useEffect(() => {
    router.prefetch('/room/' + roomId);
  }, [router, roomId]);
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = room?.status;
    if (!hasBattle || !room || room.status === 'waiting' || error || manageMode) return;
    if (prev === 'waiting') {
      try { sessionStorage.setItem(raidIntroPlayedKey(roomId), '1'); } catch {}
      setIntroKey(Date.now());
      return;
    }
    if (introKey === null) goBattle();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasBattle, room?.status, roomId, error, manageMode]);

  async function runLobbyAction(action: GameAction, input: unknown) {
    if (!room || actionBusy) return;
    setActionBusy(true);
    setActionError('');
    try {
      await gameRequest(room.roomId, action, input);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : '操作に失敗しました。');
    } finally {
      setActionBusy(false);
    }
  }

  if (error) {
    return (
      <div className="flex flex-col gap-3">
        <div className={`flex ${LOBBY_PANEL_MIN_HEIGHT_CLASS} items-center justify-center border-2 border-rose-600 bg-rose-50 p-6 text-center`}>
          <p role="alert" className="text-sm font-bold text-rose-900">
            {error}
          </p>
        </div>
        {onClose && (
          <div className="flex min-h-[42px] items-center justify-start pt-0.5">
            <button type="button" onClick={() => onClose(true)} className={CLOSE_BUTTON_CLASS}>
              <X className="h-4 w-4" />
              募集をやめる
            </button>
          </div>
        )}
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex flex-col gap-3">
        <div className={`flex ${LOBBY_PANEL_MIN_HEIGHT_CLASS} items-center justify-center border-2 border-[#a88240] bg-[#fffaf0]/95 p-6 text-center text-[#2d1807]`}>
          <p role="status" className="text-sm font-bold">
            ルームに接続しています…
          </p>
        </div>
        {onClose && (
          <div className="flex min-h-[42px] items-center justify-start pt-0.5">
            <button type="button" onClick={() => onClose(false)} className={CLOSE_BUTTON_CLASS}>
              <X className="h-4 w-4" />
              募集をやめる
            </button>
          </div>
        )}
      </div>
    );
  }

  const isHost = room.hostUid === profile.uid;
  const selfAvatarImage = resolveAvatarImage(profile.avatarImage) ?? undefined;
  const inviteCode = inviteUrl
    ? `${roomId}.${new URLSearchParams(new URL(inviteUrl).hash.slice(1)).get('invite')}`
    : '';

  const resolvedDifficulty = room.difficulty ?? room.battle?.difficulty ?? fallbackSettings?.difficulty;
  const resolvedFormat = room.format ?? fallbackSettings?.format;
  const resolvedTimeLimit = room.timeLimitSec ?? fallbackSettings?.timeLimitSec;
  const settingsMetaParts = [
    resolvedDifficulty ? DIFFICULTY_META[resolvedDifficulty].label : null,
    resolvedFormat ? (resolvedFormat === 'ox' ? '〇×' : '4択') : null,
    resolvedTimeLimit ? `${resolvedTimeLimit}秒` : null,
  ].filter((part): part is string => Boolean(part));

  // 開始後（管理画面以外）は進行パネルを出さず、開始演出かバトル画面への移動だけにする
  if (room.status !== 'waiting' && hasBattle && !manageMode) {
    return createPortal(
      <div className="fixed inset-0 z-[70] bg-[#0d0f1a]" role="status" aria-label="レイド開始">
        {introKey !== null && (
          <RaidStartOverlay
            key={introKey}
            members={toOnlinePlayers(members, profile.uid, selfAvatarImage)}
            onDone={goBattle}
          />
        )}
      </div>,
      document.body
    );
  }

  if (room.status !== 'waiting') {
    return (
      <div className="space-y-3">
        <RoomTurnPanel key={`${room.roomId}:${profile.uid}`} room={room} members={members} uid={profile.uid} />
        {onClose && (
          <div className="flex justify-start">
            <button type="button" onClick={() => onClose(true)} className={CLOSE_BUTTON_CLASS}>
              <X className="h-4 w-4" />
              募集をやめる
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* 統合パネル：1つの大きな枠内に左（ルーム情報・出撃パーティ）と右（仲間を招待）を配置 */}
      <div className={`grid ${LOBBY_PANEL_MIN_HEIGHT_CLASS} gap-5 border-2 border-[#a88240] bg-[#fffaf0]/95 p-4 text-[#2d1807] sm:p-5 lg:grid-cols-12`}>
        {/* 左側：ファイル名・難易度/形式/時間・集合人数・有効期限・出撃パーティ */}
        <section
          aria-label="出撃パーティ情報"
          className="flex flex-col gap-3 lg:col-span-7"
        >
          <div>
            <h2 className="truncate text-xl font-black text-[#2d1807] sm:text-2xl">
              {room.lectureTitle}
            </h2>
            {settingsMetaParts.length > 0 && (
              <p className="mt-0.5 text-xs font-bold text-[#694322]">
                {settingsMetaParts.join(' / ')}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold">
              <span className="inline-flex items-center gap-1.5 font-black text-[#3a210d]">
                <Users className="h-3.5 w-3.5 text-[#8f6a3b]" />
                集合中 · {members.length} / {room.capacity}人
              </span>
              <span className="text-[#694322]">
                有効期限：{new Date(room.expiresAtMs).toLocaleString('ja-JP')}
              </span>
            </div>
          </div>

          <div className="flex flex-1 flex-col">
            <h3 className="text-sm font-black text-[#3a210d]">出撃パーティ</h3>
            <ul className="mt-2 grid flex-1 grid-cols-2 grid-rows-2 gap-2.5" aria-label="参加者一覧">
              {members.map((member, index) => {
                const isSelf = member.uid === profile.uid;
                const avatarEmoji = isSelf ? 'crest' : MEMBER_ROLE_ICONS[index % MEMBER_ROLE_ICONS.length];
                const avatarColor = MEMBER_AVATAR_COLORS[index % MEMBER_AVATAR_COLORS.length];
                const avatarImage = isSelf ? selfAvatarImage : undefined;
                const isBareCrest = !avatarImage && avatarEmoji === 'crest';

                return (
                  <li
                    key={member.uid}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-sm font-black ${
                      member.uid === room.hostUid
                        ? 'border-2 border-[#c59337] bg-amber-100/90 text-[#2d1807]'
                        : 'border-[#c5a467] bg-white text-[#2d1807]'
                    }`}
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden ${
                        isBareCrest ? '' : 'rounded-lg border-2 border-[#694322] p-0.5'
                      }`}
                      style={isBareCrest ? undefined : { backgroundColor: avatarColor }}
                    >
                      <RpgRoleAvatarIcon
                        roleId={avatarEmoji}
                        customImage={avatarImage}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <span className="truncate">
                        {member.nickname}
                        {isSelf && '（自分）'}
                      </span>
                      {member.uid === room.hostUid && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-300/70 px-1.5 py-0.5 text-[11px] font-black text-[#3a210d]">
                          <Crown className="h-3 w-3 text-amber-700" />
                          ホスト
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
              {Array.from({ length: Math.max(0, room.capacity - members.length) }, (_, i) => (
                <li
                  key={`empty-${i}`}
                  className="flex items-center rounded-xl border border-dashed border-[#bfa173] bg-[#faf3e0]/60 px-3.5 py-3 text-sm font-bold text-[#8a6a43]"
                >
                  仲間を待っています
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-bold text-[#7c5c2d]">
              ブラウザを閉じても参加枠は期限まで維持されます。
            </p>
            {generationBusy && (
              <p role="status" className="text-xs font-bold text-amber-800">
                残りの問題を生成しています。準備済みの問題から開始できます。
              </p>
            )}
            {generationError && (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-xs font-bold text-rose-700">
                <span>{generationError}</span>
                {canRetryGeneration && onRetryGeneration && (
                  <button
                    type="button"
                    className="rpg-btn-gold px-2.5 py-1 text-xs font-black"
                    onClick={onRetryGeneration}
                  >
                    追加生成を再試行
                  </button>
                )}
              </div>
            )}
            {room.generationComplete === false && isHost && onResumeGeneration && !generationBusy && (
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#5c3a21]">
                <span>追加生成が止まった場合は再開できます。</span>
                <button
                  type="button"
                  disabled={generationBusy}
                  className="rpg-btn-gold px-2.5 py-1 text-xs font-black disabled:opacity-50"
                  onClick={onResumeGeneration}
                >
                  追加生成を再開
                </button>
              </div>
            )}
          </div>
        </section>

        {/* 右側：仲間を招待・参加コード・QRコード・リンクコピー */}
        <section
          aria-label="仲間を招待"
          className="flex flex-col items-center justify-between gap-2.5 border-t border-[#d6be96] pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0"
        >
          <h2 className="w-full text-center text-base font-black text-[#2d1807]">仲間を招待</h2>

          {inviteUrl ? (
            <>
              <label className="block w-full text-xs font-black text-[#5c3a21]">
                参加コード
                <input
                  readOnly
                  aria-label="参加コード"
                  value={inviteCode}
                  onFocus={(e) => e.target.select()}
                  className="mt-1 w-full rounded-lg border-2 border-[#8f6a3b] bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-[#2d1807] outline-none"
                />
              </label>

              <div className="rounded-xl border border-[#d6be96] bg-white p-2.5 shadow-sm">
                <QRCodeSVG value={inviteUrl} size={QR_CODE_SIZE} />
              </div>

              <button
                type="button"
                className="rpg-btn-gold flex w-full !shadow-[inset_0_1px_0_rgba(255,248,215,0.7)] active:!translate-y-0 items-center justify-center gap-1.5 px-4 py-2 text-sm font-black"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(inviteUrl);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'コピーしました' : 'リンクをコピー'}
              </button>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center py-6 text-center text-xs font-bold text-[#5c3a21]">
              招待コード・QRはホストの画面に表示されます。
            </div>
          )}
        </section>
      </div>

      {/* 下段：募集をやめる ＆ 全員で開始（茶色背景なし） */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5 text-[#2d1807]">
        {onClose ? (
          <button type="button" onClick={() => onClose(false)} className={CLOSE_BUTTON_CLASS}>
            <X className="h-4 w-4" />
            募集をやめる
          </button>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          {actionError && (
            <span role="alert" className="text-xs font-bold text-rose-700">
              {actionError}
            </span>
          )}

          {isHost ? (
            <>
              <span className="text-xs font-bold text-[#5c3a21]">
                {room.quizReady
                  ? `${room.questionCount}問を準備済み（開始後は途中参加不可）`
                  : emulator
                  ? 'サンプル問題を準備してください'
                  : '問題データを準備中です…'}
              </span>

              {emulator && !room.quizReady && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="制限時間"
                    value={demoLimit}
                    disabled={actionBusy}
                    onChange={(event) => setDemoLimit(Number(event.target.value))}
                    className="rounded-lg border-2 border-[#8f6a3b] bg-[#fffaf0] px-2 py-1.5 text-xs font-bold text-[#2d1807]"
                  >
                    {[10, 15, 20].map((value) => (
                      <option key={value} value={value}>
                        {value}秒
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="rounded-xl border-2 border-[#8f6a3b] bg-amber-300 px-3 py-2 text-xs font-black text-[#2d1807] disabled:opacity-40"
                    disabled={actionBusy}
                    onClick={() => void runLobbyAction('prepare-demo', { timeLimitSec: demoLimit })}
                  >
                    サンプル3問を準備
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={actionBusy || !room.quizReady}
                onClick={() => void runLobbyAction('start', {})}
                className="rpg-btn-gold inline-flex items-center gap-1.5 px-6 py-2 text-sm font-black disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                全員で開始
              </button>
            </>
          ) : (
            <p className="text-sm font-bold text-[#5c3a21]">
              ホストが準備・開始するのを待っています。
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
