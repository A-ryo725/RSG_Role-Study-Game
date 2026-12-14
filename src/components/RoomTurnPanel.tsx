'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { gameRequest, RoomRequestError, subscribeToTurn, subscribeOnlineWallet } from '@/lib/firebase/rooms';
import type { GameAction, LobbyMember, LobbyRoom, PublicTurn } from '@/lib/roomContracts';
import { subscribeOnlineItemEffects, requestOnlineItemUse } from '@/lib/firebase/rooms';
import { useOnlineWallet } from '@/lib/firebase/useOnlineWallet';
import { ONLINE_ITEMS, type OnlineItemEffects, type OnlineItemId } from '@/lib/onlineItems';
import { useAppStore } from '@/lib/appStore';
import { useTimerTick } from '@/lib/useTimerTick';

export function RoomTurnPanel({ room, members, uid, onTurnUpdate }: {
  room: LobbyRoom; members: LobbyMember[]; uid: string;
  onTurnUpdate?: (turn: PublicTurn | null, ownChoice: number | null) => void;
}) {
  const [turn, setTurn] = useState<PublicTurn | null>(null);
  const [ownChoice, setOwnChoice] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now());
  const [limit, setLimit] = useState(10);
  const [onlinePoints, setOnlinePoints] = useState<number | null>(null);
  const advancing = useRef(false);
  const { wallet } = useOnlineWallet();
  const [itemState, setItemState] = useState<{ index: number; effects: OnlineItemEffects }>({ index: -1, effects: {} });
  const effects = itemState.index === room.currentTurn ? itemState.effects : {};
  const host = room.hostUid === uid;
  const emulator = process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true';

  useEffect(() => { onTurnUpdate?.(turn, ownChoice); }, [turn, ownChoice, onTurnUpdate]);

  // 自分が未回答のまま残り5秒を切ったら、タイマー音をループで鳴らす（回答・締切・結果表示で止まる）
  const { soundEnabled } = useAppStore();
  const remainingMs = turn && turn.index === room.currentTurn && turn.status === 'answering' ? turn.deadlineAtMs - now : null;
  useTimerTick(soundEnabled && ownChoice === null && remainingMs !== null && remainingMs > 0 && remainingMs < 5000);

  useEffect(() => {
    setItemState({ index: -1, effects: {} });
    if (!room.battle || room.currentTurn < 0) return;
    return subscribeOnlineItemEffects(room.roomId, room.currentTurn, uid,
      value => setItemState({ index: room.currentTurn, effects: value }),
      () => setError('アイテムの使用状態を読み取れません。Firestoreルールと接続を確認してください。'));
  }, [room.roomId, room.currentTurn, uid, !!room.battle]);

  async function useItem(id: OnlineItemId) {
    if (busy) return;
    setBusy(true); setError('');
    try { await requestOnlineItemUse(room.roomId, room.currentTurn, id); }
    catch (err) { setError(err instanceof Error ? err.message : '使用を確認できませんでした。'); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!room.battle) return;
    return subscribeOnlineWallet(uid, setOnlinePoints, () => setError('オンライン獲得Ptを読み取れません。'));
  }, [uid, !!room.battle]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    setTurn(null); setOwnChoice(null); setError('');
    if (room.currentTurn < 0) return;
    const stop = subscribeToTurn(room.roomId, room.currentTurn, uid,
      (value) => { if (active) setTurn(value); },
      (value) => { if (active) setOwnChoice(value); },
      () => { if (active) setError('問題を読み取れません。参加権限やFirestoreルールを確認してください。'); });
    return () => { active = false; stop(); };
  }, [room.roomId, room.currentTurn, uid]);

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
    if (!turn || turn.index !== room.currentTurn || room.status === 'waiting' || room.status === 'finished') return;
    const target = turn.status === 'answering' ? turn.deadlineAtMs : turn.advanceAtMs;
    if (target === null) return;
    const check = () => { if (Date.now() >= target) void advance(); };
    check();
    const timer = setInterval(check, 2000);
    return () => clearInterval(timer);
  }, [turn, room.currentTurn, room.status, advance]);

  async function act(action: GameAction, input: unknown) {
    if (busy) return;
    setBusy(true); setError('');
    try { await gameRequest(room.roomId, action, input); }
    catch (err) { setError(err instanceof Error ? err.message : '操作に失敗しました。'); }
    finally { setBusy(false); }
  }

  const button = 'rounded-lg bg-amber-400 px-4 py-3 font-bold text-slate-950 disabled:opacity-40';
  return <section className="space-y-4 rounded-2xl border border-amber-700 bg-slate-900/95 p-6 text-amber-50" aria-label="ターン同期">
    <h2 className="text-lg font-black">{room.status === 'finished' ? 'バトルが終了しました' : 'クイズ'}</h2>
    {room.battle && <div className="space-y-2 rounded-lg bg-slate-800 p-4">
      <p>味方HP {room.battle.teamHp} / 1000</p>
      <p>{room.battle.enemy.kind === 'mob' ? `第${room.battle.enemy.floor}階の雑魚` : 'ボス'} · 体力 {room.battle.enemy.hp} / {room.battle.enemy.maxHp}</p>
      <p>自分の最大連続正解 {room.battle.players[uid]?.maxCombo ?? 0}回 · オンライン獲得Pt {onlinePoints ?? '読込中'}</p>
      {turn?.shieldActive && <p className="font-bold text-sky-200">チームバリア有効 · このターンの被ダメージを半減</p>}
      {room.battle.outcome && <p role="status">{room.battle.outcome === 'victory' ? 'ステージクリア！' : '敗北'} · 今回の報酬 {room.battle.players[uid]?.earnedPoints ?? 0}Pt</p>}
    </div>}
    {room.status === 'waiting' ? <>
      {host ? <div className="flex flex-wrap items-center gap-3">
        {emulator && !room.quizReady && <>
          <label>制限時間 <select aria-label="制限時間" value={limit} disabled={busy} onChange={(event) => setLimit(Number(event.target.value))} className="rounded bg-slate-800 p-2">
            {[10, 15, 20].map((value) => <option key={value} value={value}>{value}秒</option>)}
          </select></label>
          <button className={button} disabled={busy} onClick={() => void act('prepare-demo', { timeLimitSec: limit })}>サンプル3問を準備</button>
        </>}
        <button className={button} disabled={busy || !room.quizReady} onClick={() => void act('start', {})}>全員で開始</button>
        <p className="w-full text-sm">{room.quizReady ? `${room.questionCount}問を準備済みです。開始後は途中参加できません。` : emulator ? 'ホストがサンプル問題を準備してください。' : 'オンライン問題生成との接続待ちです。サンプル問題はEmulatorでのみ使えます。'}</p>
      </div> : <p>ホストが準備・開始するのを待っています。</p>}
    </> : !turn || turn.index !== room.currentTurn ? <p role="status">現在の問題を読み込んでいます…</p> : <>
      <p className="font-bold">第{turn.index + 1}問 · {room.questionCount}問を準備済み · {turn.question.stage === 'mob' ? '雑魚戦' : 'ボス戦'}</p>
      <h3 className="text-xl font-bold">{turn.question.prompt}</h3>
      {turn.status === 'answering' ? <>
        <p role="timer">残り約{Math.max(0, Math.ceil((turn.deadlineAtMs - now) / 1000))}秒 · 回答済み{turn.answeredUids.length}/{members.length}人</p>
        <div className="grid gap-3 sm:grid-cols-2">{turn.question.choices.map((choice, index) => <button key={index}
          className={`${button} ${ownChoice === index ? 'ring-4 ring-sky-300' : ''}`}
          disabled={busy || ownChoice !== null || room.status !== 'answering' || now >= turn.deadlineAtMs || effects.cutIndices?.includes(index)}
          onClick={() => void act('answer', { turnIndex: turn.index, choiceIndex: index })}>{index + 1}. {choice}</button>)}</div>
        <p className="text-sm">{ownChoice !== null ? '回答を受け付けました。ほかの参加者を待っています。' : turn.question.shortHint}</p>
        {room.battle && <div className="space-y-3 rounded-xl border border-amber-600 p-3" aria-label="オンラインお助けアイテム">
          <p className="text-sm font-bold">オンライン用の道具 · 各1回／ターン</p>
          <div className="flex flex-wrap gap-2">{(Object.keys(ONLINE_ITEMS) as OnlineItemId[]).map(id => {
            const used = id === 'item-cut2' ? !!effects.cutIndices : id === 'item-hint' ? effects.hint !== undefined : !!turn.shieldActive;
            return <button key={id} className="rounded-lg border border-amber-400 p-2 text-sm disabled:opacity-40"
              disabled={busy || !wallet || !(wallet.items[id]! > 0) || used || ownChoice !== null || now >= turn.deadlineAtMs || (id === 'item-cut2' && turn.question.choices.length <= 2)}
              onClick={() => void useItem(id)}>{ONLINE_ITEMS[id].name}（{wallet?.items[id] ?? '—'}）{used ? ' 使用済み' : ''}</button>;
          })}</div>
          {effects.hint !== undefined && <p className="text-amber-200" role="status">{effects.hint}</p>}
        </div>}
        <p className="text-xs text-amber-100/70">残り時間は目安です。受付期限と回答時間はサーバーが判定します。</p>
      </> : turn.result && <div className="space-y-3 rounded-xl bg-slate-800 p-4" role="status">
        <p className="font-bold text-emerald-200">正解：{turn.question.choices[turn.result.correctIndex]}</p>
        <p>{turn.result.evidence}</p>
        <p>チーム正解：{turn.result.correctCount}/{turn.result.totalCount}人</p>
        <ul>{turn.result.answers.map((answer) => <li key={answer.uid}>{members.find((member) => member.uid === answer.uid)?.nickname ?? '参加者'}：
          {answer.choiceIndex === null ? '時間切れ' : answer.correct ? '正解' : '不正解'}
          {answer.elapsedMs !== null && `（${(answer.elapsedMs / 1000).toFixed(1)}秒）`}</li>)}</ul>
        {room.status !== 'finished' && (room.battle ? <>
          <button className={button} disabled={busy} onClick={() => void act('ready', { turnIndex: turn.index })}>次へ</button>
          <p>次の問題まで約{Math.max(0, Math.ceil(((turn.advanceAtMs ?? now) - now) / 1000))}秒</p>
          {!room.generationComplete && <p>追加問題を生成中です。</p>}
        </> : <p>結果を3秒表示してから次の問題へ進みます。</p>)}
      </div>}
      {room.status !== 'finished' && <button className="text-sm text-amber-300 underline" disabled={busy} onClick={() => void advance()}>進行を確認</button>}
    </>}
    {error && <p role="alert" className="rounded-lg border border-rose-500 p-3 text-rose-200">{error}</p>}
  </section>;
}
