'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useAppStore } from '@/lib/appStore';
import { useOnlineRoom } from '@/lib/firebase/useOnlineRoom';
import type { LobbyMember, LobbyRoom, OnlineBattle, PublicTurn } from '@/lib/roomContracts';
import type { BattleMotion, PlayerState } from '@/types';
import { buildRaidRosterFromSeed } from '@/data/mockData';
import { resolveMobForFloor } from '@/lib/battle/enemyRoster';
import { BOSS_THEMES, getBossAssetUrls } from '@/lib/bossAssets';
import { resolveAvatarImage } from '@/lib/avatar';
import { COMBO_BONUS_PER, computeAccuracy, computeRank } from '@/lib/battle/result';
import { RoomTurnPanel } from '@/components/RoomTurnPanel';
import { playBossWarningSiren, playSfx, preloadBattleSfx } from '@/lib/sound';
import { BattleBgm, ResultBgm } from '@/components/HomeBgm';
import { DEFEAT_CHIBI_2D_AT_MS, DEFEAT_CHIBI_AT_MS, DEFEAT_CRUMBLE_AT_MS } from '@/components/three/defeatTiming';
import { pickMobModel } from '@/components/three/bossModels';
import { AnimatedEarnedPoints } from './AnimatedEarnedPoints';
import { ResultLevelPanel } from './ResultLevelPanel';
import {
  BOSS_WARNING_DELAY_MS,
  BOSS_WARNING_DURATION_MS,
  FloorTransitionOverlay,
  type FloorTransitionState,
  MOB_SLIDE_DURATION_MS,
} from './FloorTransitionOverlay';
import { PlayerCard } from './PlayerCard';
import { RaidStartOverlay } from './RaidStartOverlay';
import { DEFEAT_TITLE_SWITCH_MS, VictoryTitleOverlay, VICTORY_TITLE_SWITCH_MS } from './VictoryTitleOverlay';
import { Mob2DImage } from './Mob2DImage';
import { DelayedHpBar } from './DelayedHpBar';
import { computeEnemyStageLayout, estimateTextEm } from './enemyStageLayout';

const BattleDungeonScene = dynamic(() => import('@/components/three/BattleDungeonScene').then(module => module.BattleDungeonScene), {
  ssr: false,
  loading: () => <p className="p-8 text-center text-amber-100">3Dダンジョンを読み込み中…</p>,
});

class SceneFallback extends React.Component<{ children: React.ReactNode; onFallback: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFallback(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function OnlineBattleRoom({ roomId }: { roomId: string }) {
  const { profile } = useAppStore();
  const { room, members, error } = useOnlineRoom(roomId);
  const back = `/raid#room=${roomId}&manage=1`;
  if (error || !room) return <div className="mx-auto max-w-3xl space-y-5 p-6 text-amber-50">
    <Link href={back} className="rpg-btn-gold inline-block px-4 py-2">レイド準備へ戻る</Link>
    <p role={error ? 'alert' : 'status'} className="rounded-xl bg-[#2c1a0d] p-6">{error || 'バトルに接続しています…'}</p>
  </div>;
  if (!room.battle) return <div className="mx-auto max-w-3xl space-y-5 p-6">
    <Link href={back} className="rpg-btn-gold inline-block px-4 py-2">集合画面へ戻る</Link>
    <RoomTurnPanel room={room} members={members} uid={profile.uid} />
  </div>;
  return <OnlineBattleView key={`${roomId}:${profile.uid}`} room={room} battle={room.battle} members={members} uid={profile.uid} selfAvatarImage={resolveAvatarImage(profile.avatarImage) ?? undefined} />;
}

function OnlineBattleView({ room, battle, members, uid, selfAvatarImage }: {
  room: LobbyRoom; battle: OnlineBattle; members: LobbyMember[]; uid: string; selfAvatarImage?: string;
}) {
  const { soundEnabled } = useAppStore();
  const [view, setView] = useState<{ turn: PublicTurn | null; ownChoice: number | null }>({ turn: null, ownChoice: null });
  const [mode, setMode] = useState<'3d' | 'ui'>('3d');
  const [showResult, setShowResult] = useState(false);
  // 勝利／敗北タイトル演出（開始時刻は performance.now()）。バトル画面→リザルト画面をまたいで表示する
  const [titleFx, setTitleFx] = useState<{ variant: 'victory' | 'defeat'; startAt: number } | null>(null);
  const resultTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (resultTimerRef.current !== null) window.clearTimeout(resultTimerRef.current);
  }, []);
  // 「リザルトへ」：勝利／敗北タイトルを全画面に重ね、少ししてからリザルトへ切り替える
  const goToResult = useCallback(() => {
    if (!battle.outcome || titleFx !== null) return;
    const variant = battle.outcome === 'victory' ? 'victory' : 'defeat';
    playSfx('click', soundEnabledRef.current);
    setTitleFx({ variant, startAt: performance.now() });
    resultTimerRef.current = window.setTimeout(
      () => setShowResult(true),
      variant === 'victory' ? VICTORY_TITLE_SWITCH_MS : DEFEAT_TITLE_SWITCH_MS
    );
  }, [battle.outcome, titleFx]);
  const titleOverlay = titleFx && (
    <VictoryTitleOverlay key={titleFx.startAt} variant={titleFx.variant} startAt={titleFx.startAt} onDone={() => setTitleFx(null)} />
  );
  const [size, setSize] = useState({ width: 760, height: 440, isSm: true });
  const [bossWarningKey, setBossWarningKey] = useState<number | null>(null);
  const [floorTransition, setFloorTransition] = useState<FloorTransitionState | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const warningTimersRef = useRef<number[]>([]);
  // 鳴っている警報サイレンを止める関数（画面を離れるときに止める）
  const stopSirenRef = useRef<() => void>(() => {});
  const updateTurn = useCallback((turn: PublicTurn | null, ownChoice: number | null) => setView({ turn, ownChoice }), []);
  const turn = view.turn?.index === room.currentTurn ? view.turn : null;
  // レイド開始演出：1問目の回答開始（サーバーが演出の分だけ遅らせた startedAt）より前に画面を開いたときだけ1回出す
  const [raidIntroKey, setRaidIntroKey] = useState<number | null>(null);
  const raidIntroPlayedRef = useRef(false);
  useEffect(() => {
    if (raidIntroPlayedRef.current || !turn || turn.index !== 0 || turn.status !== 'answering') return;
    raidIntroPlayedRef.current = true;
    if (Date.now() < turn.startedAtMs) setRaidIntroKey(turn.startedAtMs);
  }, [turn]);
  const revealed = turn?.status === 'result';
  const settling = revealed || room.status === 'result' || room.status === 'finished';
  // 結果表示中は、その問で戦った敵を残す。次の敵はサーバーの次問開始で表示する。
  const enemy = settling && turn?.battleAtStart ? turn.battleAtStart.enemy : battle.enemy;
  const prevEnemyRef = useRef<{ kind: 'mob' | 'boss'; floor: number }>({
    kind: enemy.kind,
    floor: enemy.floor,
  });
  useEffect(() => {
    const prev = prevEnemyRef.current;
    prevEnemyRef.current = { kind: enemy.kind, floor: enemy.floor };
    if (prev.kind === 'mob' && enemy.kind === 'mob' && enemy.floor > prev.floor) {
      playSfx('floorSlide', soundEnabledRef.current);
      setFloorTransition({
        key: room.currentTurn,
        kind: 'mob-slide',
        floorLabel: `B${enemy.floor}F`,
      });
      warningTimersRef.current.forEach((id) => window.clearTimeout(id));
      warningTimersRef.current = [
        window.setTimeout(() => setFloorTransition(null), MOB_SLIDE_DURATION_MS),
      ];
    } else if (prev.kind === 'mob' && enemy.kind === 'boss') {
      // 次がボス：「NEXT FLOOR › BOSS」を出し、少しあとに WARNING 演出と警報サイレン
      playSfx('floorSlide', soundEnabledRef.current);
      setFloorTransition({
        key: room.currentTurn,
        kind: 'mob-slide',
        floorLabel: 'BOSS',
      });
      warningTimersRef.current.forEach((id) => window.clearTimeout(id));
      warningTimersRef.current = [
        window.setTimeout(() => setFloorTransition(null), MOB_SLIDE_DURATION_MS),
        window.setTimeout(() => {
          stopSirenRef.current();
          stopSirenRef.current = playBossWarningSiren(
            soundEnabledRef.current,
            BOSS_WARNING_DURATION_MS
          );
          setBossWarningKey(room.currentTurn);
        }, BOSS_WARNING_DELAY_MS),
        window.setTimeout(
          () => setBossWarningKey(null),
          BOSS_WARNING_DELAY_MS + BOSS_WARNING_DURATION_MS
        ),
      ];
    }
  }, [enemy.kind, enemy.floor, room.currentTurn]);
  useEffect(() => {
    const stopSiren = stopSirenRef;
    return () => {
      warningTimersRef.current.forEach((id) => window.clearTimeout(id));
      stopSiren.current();
    };
  }, []);
  const sameEnemy = enemy.kind === battle.enemy.kind && enemy.floor === battle.enemy.floor;
  const hp = sameEnemy ? battle.enemy.hp : 0;
  let motion: BattleMotion = 'idle';
  if (settling && turn) {
    if (!sameEnemy || battle.outcome === 'victory') motion = 'defeat';
    else if (hp < enemy.hp) motion = 'hit';
    else if (turn.battleAtStart && battle.teamHp < turn.battleAtStart.teamHp) motion = 'attack';
  }
  // 敵に攻撃が当たった問題の結果が出たら、斬る音を1回だけ鳴らす
  const enemyHitTurn = settling && turn && (motion === 'hit' || motion === 'defeat') ? turn.index : null;
  const playedHitTurnRef = useRef<number | null>(null);
  useEffect(() => {
    preloadBattleSfx();
  }, []);
  useEffect(() => {
    if (enemyHitTurn === null || playedHitTurnRef.current === enemyHitTurn) return;
    playedHitTurnRef.current = enemyHitTurn;
    // ソロと同じく、正解・不正解の音のすぐあとに鳴らす
    window.setTimeout(() => playSfx('hit', soundEnabled), 140);
  }, [enemyHitTurn, soundEnabled]);
  // 問題の結果が出たら、自分の正解・不正解の音を1回だけ鳴らす（未回答は不正解の音）
  const ownResultTurn = revealed && turn?.result ? turn.index : null;
  const ownCorrect = turn?.result?.answers.find((answer) => answer.uid === uid)?.correct ?? false;
  const playedResultTurnRef = useRef<number | null>(null);
  useEffect(() => {
    if (ownResultTurn === null || playedResultTurnRef.current === ownResultTurn) return;
    playedResultTurnRef.current = ownResultTurn;
    playSfx(ownCorrect ? 'quizCorrect' : 'quizWrong', soundEnabled);
  }, [ownResultTurn, ownCorrect, soundEnabled]);
  // 味方が攻撃を受けた問題の結果が出たら、打撃音を1回だけ鳴らす
  const teamDamagedTurn =
    settling && turn?.battleAtStart && battle.teamHp < turn.battleAtStart.teamHp ? turn.index : null;
  const playedDamageTurnRef = useRef<number | null>(null);
  useEffect(() => {
    if (teamDamagedTurn === null || playedDamageTurnRef.current === teamDamagedTurn) return;
    playedDamageTurnRef.current = teamDamagedTurn;
    // 敵への攻撃と同じ問題で受けたときは、斬る音のあとに鳴らす
    window.setTimeout(() => playSfx('damage', soundEnabled), enemyHitTurn === teamDamagedTurn ? 420 : 140);
  }, [teamDamagedTurn, enemyHitTurn, soundEnabled]);
  // ボス撃破時は発光開始でBGMを止め、崩壊の瞬間に崩壊効果音を1回だけ鳴らす
  const isBossDefeated = enemy.kind === 'boss' && (motion === 'defeat' || battle.outcome === 'victory');
  const bossDefeatTurn = enemy.kind === 'boss' && motion === 'defeat' && turn ? turn.index : null;
  const playedBossCrumbleTurnRef = useRef<number | null>(null);
  useEffect(() => {
    if (bossDefeatTurn === null || playedBossCrumbleTurnRef.current === bossDefeatTurn) return;
    playedBossCrumbleTurnRef.current = bossDefeatTurn;
    const timer = window.setTimeout(
      () => playSfx('bossCrumble', soundEnabled),
      mode === '3d' ? DEFEAT_CRUMBLE_AT_MS : DEFEAT_CHIBI_2D_AT_MS
    );
    return () => window.clearTimeout(timer);
  }, [bossDefeatTurn, mode, soundEnabled]);
  const roster = buildRaidRosterFromSeed(room.roomId, undefined, room.lectureTitle);
  const boss = roster.boss;
  const currentMob = resolveMobForFloor(roster.mobs, enemy.floor, {
    name: roster.mobName,
    style: boss.style,
    color: boss.color,
    accentColor: boss.accentColor,
  });
  const assets = getBossAssetUrls(boss.style);
  // 雑魚はソロと同じく、6体のモデルから階ごとに選ぶ（同じルームなら全員同じ敵が見える。3D・2Dとも同じ敵）
  const mobModel = pickMobModel(room.roomId, enemy.floor);
  // ボス撃破後、ゆるキャラが出る時刻から名前と体力バーを消す（ソロと同じ）
  const [chibiTurn, setChibiTurn] = useState<number | null>(null);
  useEffect(() => {
    if (bossDefeatTurn === null) return;
    const timer = window.setTimeout(() => setChibiTurn(bossDefeatTurn), mode === '3d' ? DEFEAT_CHIBI_AT_MS : DEFEAT_CHIBI_2D_AT_MS);
    return () => window.clearTimeout(timer);
  }, [bossDefeatTurn, mode]);
  const showChibi = enemy.kind === 'boss' && bossDefeatTurn !== null && chibiTurn === bossDefeatTurn;
  const label = showChibi ? '' : enemy.kind === 'mob' ? `B${enemy.floor}F ${mobModel.name}` : boss.name;
  const hideEnemyHud = showChibi || (enemy.kind === 'mob' && motion === 'defeat');
  const enemyHudClass = hideEnemyHud ? 'invisible opacity-0 transition-[opacity,visibility] duration-500 delay-200' : 'transition-[opacity,visibility] duration-300';
  const layout = computeEnemyStageLayout({ stageWidth: size.width, stageHeight: size.height,
    hud: { sideWidth: 112, bottom: 40 }, nameEm: estimateTextEm(label), isSm: size.isSm,
    mode, kind: enemy.kind, bossStyle: boss.style, showChibi });
  const back = `/raid#room=${room.roomId}&manage=1`;

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight, isSm: window.innerWidth >= 640 });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [showResult]);

  const players: PlayerState[] = members.map((member, index) => {
    const answer = revealed ? turn.result?.answers.find(row => row.uid === member.uid) : undefined;
    const answered = turn?.answeredUids.includes(member.uid) ?? false;
    const isSelf = member.uid === uid;
    return { id: member.uid, name: member.nickname, avatarEmoji: isSelf ? 'crest' : ['sword', 'magic', 'shield', 'bow'][index % 4],
      avatarColor: ['#fde68a', '#bae6fd', '#bbf7d0', '#fecdd3'][index % 4],
      avatarImage: isSelf ? selfAvatarImage : undefined,
      isSelf,
      // 回答中、他人の選択内容・回答時間は配信されない。カードには受付済みだけを示す。
      answeredIndex: answer ? answer.choiceIndex : isSelf ? view.ownChoice : answered ? 0 : null,
      answerTimeSec: answer?.elapsedMs == null ? null : answer.elapsedMs / 1000,
      lastStamp: null, combo: battle.players[member.uid]?.combo ?? 0, score: battle.players[member.uid]?.earnedPoints ?? 0 };
  });

  if (showResult && battle.outcome) {
    const own = battle.players[uid];
    const accuracy = computeAccuracy(own?.correctCount ?? 0, battle.askedCount);
    const totalPt = own?.earnedPoints ?? 0;
    const maxCombo = own?.maxCombo ?? 0;
    const bonusPt = battle.outcome === 'victory' ? maxCombo * COMBO_BONUS_PER : 0;
    const basePt = Math.max(0, totalPt - bonusPt);
    return <main className="mx-auto max-w-3xl space-y-5 p-5" aria-label="オンラインリザルト">
      <ResultBgm enabled={soundEnabled} />
      {titleOverlay}
      <section className="rpg-wood-panel space-y-5 p-6 text-amber-50">
        <h1 className="text-3xl font-black">{battle.outcome === 'victory' ? 'ステージクリア！' : '再挑戦しよう'}</h1>
        <p>{room.lectureTitle} · ランク {computeRank(battle.outcome === 'victory', accuracy)} · 正答率 {accuracy}%</p>
        <div>
          <p className="text-xs font-bold text-amber-200/80">今回のオンライン獲得 単位Pt</p>
          <AnimatedEarnedPoints
            basePt={basePt}
            maxCombo={maxCombo}
            bonusPt={bonusPt}
            valueClassName="mt-1 text-2xl font-black text-emerald-400"
            bonusClassName="mt-1 text-sm font-bold text-amber-200/85"
          />
        </div>
        <ResultLevelPanel uid={uid} roomId={room.roomId} victory={battle.outcome === 'victory'} />
        <p>オンライン獲得Pt・EXPへ反映済みです。</p>
        <ul className="space-y-2" aria-label="チーム成績">{members.map(member => <li key={member.uid}>
          {member.nickname} · 正解 {battle.players[member.uid]?.correctCount ?? 0}問 · 最大コンボ {battle.players[member.uid]?.maxCombo ?? 0}
        </li>)}</ul>
        <Link href={back} className="rpg-btn-gold inline-block px-5 py-3">レイド準備へ</Link>
        {battle.outcome === 'victory' && <Link href="/ranch" className="rpg-btn-gold ml-3 inline-block px-5 py-3">仲間を牧場で見る</Link>}
      </section>
    </main>;
  }

  return <main className="mx-auto max-w-7xl space-y-4 px-4 pb-4 pt-14" aria-label="オンラインバトル">
    {/* クイズ中はバトルBGMをループで流す（解説中は小さくし、ボス撃破の発光開始で止める） */}
    <BattleBgm enabled={soundEnabled && !isBossDefeated} quiet={revealed} />
    {titleOverlay}
    {/* レイド開始：メンバーが上下交互に集まり、ステージとクイズ欄にまたがる画面中央に RAID START */}
    {raidIntroKey !== null && (
      <RaidStartOverlay key={raidIntroKey} members={players} onDone={() => setRaidIntroKey(null)} />
    )}
    <header className="rpg-wood-panel flex flex-wrap items-center justify-between gap-3 p-4 text-amber-50">
      <div><h1 className="text-lg font-black">{room.lectureTitle}</h1><p className="text-sm">オンライン · {members.length}人 · 第{room.currentTurn + 1}問</p></div>
      <Link href={back} className="text-sm text-amber-200 underline">資料・グループ管理</Link>
    </header>
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <section className="space-y-3 lg:col-span-7" aria-label="オンラインバトルステージ">
        <div ref={stage} className="relative h-[52vh] min-h-[360px] overflow-hidden rounded-2xl border-2 border-[#a88240] bg-[#121423]" style={{ minHeight: Math.max(360, layout.minStageHeight) }}>
          {mode === '3d' ? <SceneFallback onFallback={() => setMode('ui')}>
            <BattleDungeonScene stage={enemy.kind} enemyKey={`${enemy.kind}-${enemy.floor}`} bossStyle={boss.style} bossColor={boss.color} accentColor={boss.accentColor} mobColor={currentMob.color} mobAccentColor={currentMob.accentColor} mobModel={mobModel} motion={motion} />
          </SceneFallback> : <>
            {/* 3D表示と同じ床と壁だけの背景（柱・小物なし） */}
            <Image src={enemy.kind === 'mob' ? assets.bg2dMob : assets.bg2dBoss} alt="" fill sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover" />
            {layout.image && <div className={`absolute inset-x-0 flex justify-center transition-all duration-500 ${enemy.kind === 'mob' && motion === 'defeat' ? 'scale-75 opacity-0' : ''}`} style={{ top: layout.image.top, height: layout.image.height }}>
              {enemy.kind === 'mob'
                ? <Mob2DImage src={mobModel.image2d} alt={mobModel.name} />
                : <Image src={showChibi ? assets.sprite2dChibi : assets.sprite2dBoss} alt={showChibi ? BOSS_THEMES[boss.style].chibiName : boss.name} width={280} height={280} className="h-full w-auto object-contain" />}
            </div>}
          </>}
          <div className="absolute inset-x-2 top-2 flex justify-between gap-2 text-xs font-black text-amber-50">
            <span className="rounded-lg bg-[#2c1a0d]/95 p-2">{enemy.kind === 'mob' ? `B${enemy.floor}F` : 'BOSS'}</span>
            <button type="button" className="rounded-lg bg-[#2c1a0d]/95 p-2" onClick={() => setMode(mode === '3d' ? 'ui' : '3d')}>{mode === '3d' ? '2D表示へ' : '3D表示へ'}</button>
          </div>
          <p className={`pointer-events-none absolute left-1/2 -translate-x-1/2 truncate text-center font-black text-amber-100 ${enemyHudClass}`} style={{ top: layout.name.top, height: layout.name.height, maxWidth: layout.name.maxWidth, fontSize: layout.name.fontSize }}>{label}</p>
          <DelayedHpBar key={`${enemy.kind}-${enemy.floor}`} value={hp} max={enemy.maxHp} fillClassName="bg-gradient-to-r from-rose-600 to-orange-400"
            className={`absolute left-1/2 -translate-x-1/2 rounded-full border-2 border-slate-950 ${enemyHudClass}`} ariaLabel={`敵の体力 ${hp}/${enemy.maxHp}`}
            style={{ top: layout.bar.top, height: layout.bar.height, width: layout.bar.width }} />
          {players.map((player, index) => <PlayerCard key={player.id} player={player} cards={layout.cards} side={index % 2 ? 'right' : 'left'} row={Math.floor(index / 2)}
            phase={revealed ? room.status === 'finished' ? 'finalReveal' : 'reveal' : 'answering'} isRevealed={revealed}
            isCorrect={turn?.result?.answers.find(row => row.uid === player.id)?.correct ?? false} isReady={turn?.readyUids?.includes(player.id) ?? false} />)}
          <FloorTransitionOverlay transition={floorTransition} />
          {bossWarningKey !== null &&
            createPortal(
              <div
                key={bossWarningKey}
                className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
                role="alert"
                aria-label="WARNING BOSS APPROACHING"
              >
                <div className="boss-warn-tint absolute inset-0 bg-[#ff725e]/10" />
                <div className="boss-warn-band-top absolute inset-x-0 bottom-[calc(50%+52px)] sm:bottom-[calc(50%+70px)] lg:bottom-[calc(50%+86px)]">
                  <div className="boss-warn-stripes h-8 sm:h-10" />
                  <div className="mt-1.5 h-0.5 bg-[#ff725e]" />
                </div>
                <div className="boss-warn-band-bottom absolute inset-x-0 top-[calc(50%+52px)] sm:top-[calc(50%+70px)] lg:top-[calc(50%+86px)]">
                  <div className="mb-1.5 h-0.5 bg-[#ff725e]" />
                  <div className="boss-warn-stripes h-8 sm:h-10" />
                </div>
                <div
                  className="boss-warn-text absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 sm:gap-2"
                  aria-hidden="true"
                >
                  <span className="text-5xl font-black tracking-wider text-[#ff725e] [-webkit-text-stroke:3px_#0d1320] [paint-order:stroke_fill] sm:text-7xl lg:text-8xl">
                    WARNING
                  </span>
                  <span className="font-mono text-sm font-bold tracking-[0.3em] text-white [-webkit-text-stroke:3px_#0d1320] [paint-order:stroke_fill] sm:text-lg lg:text-xl">
                    BOSS APPROACHING
                  </span>
                </div>
              </div>,
              document.body
            )}
        </div>
        <div className="rpg-wood-panel space-y-2 p-4 text-amber-50">
          <p className="font-bold">味方HP {battle.teamHp} / 1000</p>
          <DelayedHpBar value={battle.teamHp} max={1000} fillClassName="bg-emerald-400" className="h-4 rounded-full" ariaLabel={`味方の体力 ${battle.teamHp}/1000`} />
          <p>自分の最大連続正解 {battle.players[uid]?.maxCombo ?? 0}回</p>
        </div>
      </section>
      <div className="space-y-4 lg:col-span-5">
        <RoomTurnPanel room={room} members={members} uid={uid} onTurnUpdate={updateTurn} />
        {room.status === 'finished' && turn?.result && <button type="button" className="rpg-btn-gold w-full px-5 py-4 text-lg font-black" onClick={goToResult}>リザルトへ</button>}
        {!room.generationComplete && <Link href={back} className="block text-sm text-amber-300 underline">追加生成の再開・資料の管理</Link>}
      </div>
    </div>
  </main>;
}
