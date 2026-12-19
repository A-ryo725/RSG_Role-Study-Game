'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  gameRequest,
  RoomRequestError,
  requestOnlineItemUse,
  subscribeOnlineItemEffects,
  subscribeOnlineWallet,
  subscribeToTurn,
} from '@/lib/firebase/rooms';
import { BATTLE_INTRO_MS, type GameAction, type LobbyRoom, type PublicTurn } from '@/lib/roomContracts';
import type { OnlineItemEffects, OnlineItemId } from '@/lib/onlineItems';

/** 締切・次問の時刻を過ぎていないか確かめる間隔 */
const ADVANCE_CHECK_INTERVAL_MS = 2000;
/** 表示用の現在時刻を更新する間隔 */
const NOW_TICK_MS = 500;

interface UseOnlineTurnOptions {
  /** 現在時刻の定期更新間隔（ms）。null のときは開始・締切などの境界時刻のみ更新する */
  tickMs?: number | null;
  /** オンラインPtをこのフック側で購読するか（呼び出し元で useOnlineWallet を使う場合は false で重複購読を避ける） */
  subscribeWallet?: boolean;
}

/**
 * オンラインバトルの1ターン分の状態（問題・自分の回答・アイテム効果・獲得Pt）と操作をまとめたフック。
 * 表示（RoomTurnPanel／OnlineBattleRoom）と通信を分けるために使う。
 */
export function useOnlineTurn(room: LobbyRoom, uid: string, options: UseOnlineTurnOptions = {}) {
  const { tickMs = NOW_TICK_MS, subscribeWallet = true } = options;
  const [turnState, setTurn] = useState<PublicTurn | null>(null);
  const [ownChoice, setOwnChoice] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [onlinePoints, setOnlinePoints] = useState<number | null>(null);
  const [itemState, setItemState] = useState<{ index: number; effects: OnlineItemEffects }>({ index: -1, effects: {} });
  const advancing = useRef(false);
  const effects = itemState.index === room.currentTurn ? itemState.effects : {};
  const hasBattle = !!room.battle;
  // 前の問題の購読結果が残っていても、現在の問題のものだけを返す
  const turn = turnState && turnState.index === room.currentTurn ? turnState : null;

  useEffect(() => {
    setItemState({ index: -1, effects: {} });
    if (!hasBattle || room.currentTurn < 0) return;
    return subscribeOnlineItemEffects(room.roomId, room.currentTurn, uid,
      value => setItemState({ index: room.currentTurn, effects: value }),
      () => setError('アイテムの使用状態を読み取れません。Firestoreルールと接続を確認してください。'));
  }, [room.roomId, room.currentTurn, uid, hasBattle]);

  useEffect(() => {
    if (!hasBattle || !subscribeWallet) return;
    return subscribeOnlineWallet(uid, setOnlinePoints, () => setError('オンライン獲得Ptを読み取れません。'));
  }, [uid, hasBattle, subscribeWallet]);

  useEffect(() => {
    if (tickMs === null) return;
    const timer = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(timer);
  }, [tickMs]);

  // 境界時刻のみ更新するモード：回答中・待機中の毎500ms全体再描画を避け、状態が変わる瞬間だけ1回更新する
  useEffect(() => {
    if (tickMs !== null || !turn) return;
    const current = Date.now();
    const candidates: number[] = [];
    if (turn.waitingForLoad) candidates.push(turn.startedAtMs - BATTLE_INTRO_MS);
    candidates.push(turn.startedAtMs, turn.deadlineAtMs);
    if (turn.advanceAtMs !== null) candidates.push(turn.advanceAtMs);
    const nextBoundary = candidates.filter((t) => t > current).sort((a, b) => a - b)[0];
    if (nextBoundary === undefined) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, nextBoundary - current) + 16);
    return () => clearTimeout(timer);
  }, [tickMs, turn, now]);

  useEffect(() => {
    let active = true;
    setTurn(null); setOwnChoice(null); setError('');
    if (room.currentTurn < 0) return;
    const stop = subscribeToTurn(room.roomId, room.currentTurn, uid,
      (value) => { if (active) { setTurn(value); if (tickMs === null) setNow(Date.now()); } },
      (value) => { if (active) setOwnChoice(value); },
      () => { if (active) setError('問題を読み取れません。参加権限やFirestoreルールを確認してください。'); });
    return () => { active = false; stop(); };
  }, [room.roomId, room.currentTurn, uid, tickMs]);

  const advance = useCallback(async () => {
    if (advancing.current || room.status === 'finished' || room.currentTurn < 0) return;
    advancing.current = true;
    try { await gameRequest(room.roomId, 'advance', { turnIndex: room.currentTurn }); }
    catch (err) {
      // 表示用の端末時計とサーバー時刻の差があっても、サーバーの締切を優先する。
      if (!(err instanceof RoomRequestError && err.status === 409)) setError('進行を確認できません。接続を確認して再試行してください。');
    } finally { advancing.current = false; }
  }, [room.roomId, room.currentTurn, room.status]);

  useEffect(() => {
    if (!turn || room.status === 'waiting' || room.status === 'finished') return;
    const target = turn.status === 'answering' ? turn.deadlineAtMs : turn.advanceAtMs;
    if (target === null) return;
    const check = () => { if (Date.now() >= target) void advance(); };
    check();
    const timer = setInterval(check, ADVANCE_CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [turn, room.status, advance]);

  const act = useCallback(async (action: GameAction, input: unknown) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await gameRequest(room.roomId, action, input); }
    catch (err) { setError(err instanceof Error ? err.message : '操作に失敗しました。'); }
    finally { setBusy(false); }
  }, [busy, room.roomId]);

  const applyItem = useCallback(async (id: OnlineItemId) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await requestOnlineItemUse(room.roomId, room.currentTurn, id); }
    catch (err) { setError(err instanceof Error ? err.message : '使用を確認できませんでした。'); }
    finally { setBusy(false); }
  }, [busy, room.roomId, room.currentTurn]);

  return { turn, ownChoice, busy, error, now, effects, onlinePoints, act, advance, applyItem };
}
