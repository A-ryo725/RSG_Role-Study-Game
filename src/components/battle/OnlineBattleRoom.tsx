'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { setNavHidden } from '@/lib/leaveGuard';
import { useRouter } from 'next/navigation';
import { Box, CheckCircle2, Flame, Lightbulb, RotateCw, Scissors, Shield, Smartphone } from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { useOnlineRoom } from '@/lib/firebase/useOnlineRoom';
import { useOnlineTurn } from '@/lib/firebase/useOnlineTurn';
import { gameRequest, rematchOnlineRoom } from '@/lib/firebase/rooms';
import { useOnlineWallet } from '@/lib/firebase/useOnlineWallet';
import { BATTLE_INTRO_MS, type LobbyMember, type LobbyRoom, type OnlineBattle } from '@/lib/roomContracts';
import type { BattleMotion, PlayerState } from '@/types';
import { buildRaidRosterFromSeed } from '@/data/mockData';
import { resolveMobForFloor } from '@/lib/battle/enemyRoster';
import { TEAM_MAX_HP } from '@/lib/battle/rules';
import { BOSS_THEMES, getBossAssetUrls } from '@/lib/bossAssets';
import { resolveAvatarImage } from '@/lib/avatar';
import { COMBO_BONUS_PER, computeAccuracy, computeRank } from '@/lib/battle/result';
import { ONLINE_ITEMS, type OnlineItemId } from '@/lib/onlineItems';
import { HELPER_ITEM_IMAGES } from '@/lib/itemImages';
import { useTimerTick } from '@/lib/useTimerTick';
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
import { OnlineBattleSkeleton } from './OnlineBattleSkeleton';
import { SlashEffect } from './SlashEffect';
import { TeamHpGauge } from './TeamHpGauge';
import { computeEnemyStageLayout, estimateTextEm } from './enemyStageLayout';

/** 被ダメージ・回復の数字を出しておく時間（ソロと同じ） */
const DAMAGE_POPUP_MS = 1700;
/** 残り時間がこの秒数を切ったらタイマー音を鳴らす */
const TIMER_TICK_FROM_SEC = 5;
/** タイマーバーの更新間隔 */
const TIMER_REFRESH_MS = 100;
/** 右の列の文字を小さくして収める画面（ソロ・globals.css と同じ条件） */
const ANSWER_FIT_MEDIA = '(min-width: 1024px) and (min-height: 541px)';
/** 文字を小さくする段階の上限 */
const ANSWER_FIT_MAX_LEVEL = 4;
/** 敵の斬る音・被ダメージ音を正解／不正解の音のあとにずらす時間 */
const HIT_SFX_DELAY_MS = 140;
const DAMAGE_AFTER_HIT_SFX_DELAY_MS = 420;
/** リザルトの復習リストに出す問題数 */
const REVIEW_COUNT = 3;

const ELEMENT_STYLES = [
  { bg: 'bg-rose-500', hover: 'hover:bg-rose-400' },
  { bg: 'bg-sky-500', hover: 'hover:bg-sky-400' },
  { bg: 'bg-emerald-500', hover: 'hover:bg-emerald-400' },
  { bg: 'bg-amber-400 text-slate-900', hover: 'hover:bg-amber-300' },
];

const BattleDungeonScene = dynamic(() => import('@/components/three/BattleDungeonScene').then(module => module.BattleDungeonScene), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#121423] text-xs font-black text-slate-300">
      3Dダンジョンを読み込み中...
    </div>
  ),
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
  if (error) return <div className="mx-auto max-w-3xl space-y-5 p-6 text-amber-50">
    <Link href={back} className="rpg-btn-gold inline-block px-4 py-2">レイド準備へ戻る</Link>
    <p role="alert" className="rounded-xl bg-[#2c1a0d] p-6">{error}</p>
  </div>;
  // 接続中は何も重ねない（黒い画面を出さず、背景のまま待つ）
  // 接続中は白い画面にせず、バトル画面の枠を出しておく
  if (!room) return <OnlineBattleSkeleton />;
  if (!room.battle) return <div className="mx-auto max-w-3xl space-y-5 p-6">
    <Link href={back} className="rpg-btn-gold inline-block px-4 py-2">集合画面へ戻る</Link>
    <RoomTurnPanel room={room} members={members} uid={profile.uid} />
  </div>;
  return <OnlineBattleView key={`${roomId}:${profile.uid}`} room={room} battle={room.battle} members={members} uid={profile.uid} selfAvatarImage={resolveAvatarImage(profile.avatarImage) ?? undefined} />;
}

/** サーバーの締切（deadlineAtMs）まで縮むタイマーバー。見た目はソロの BattleTimerBar と同じ */
const OnlineTimerBar = React.memo(function OnlineTimerBar({ startedAtMs, deadlineAtMs, active, tickSound, hideRowOnMobile, children }: {
  startedAtMs: number; deadlineAtMs: number; active: boolean; tickSound: boolean; hideRowOnMobile: boolean; children?: React.ReactNode;
}) {
  const totalSec = Math.max(1, (deadlineAtMs - startedAtMs) / 1000);
  const [timeLeft, setTimeLeft] = useState(() => Math.min(totalSec, Math.max(0, (deadlineAtMs - Date.now()) / 1000)));
  useEffect(() => {
    if (!active) return;
    const update = () => setTimeLeft(Math.min(totalSec, Math.max(0, (deadlineAtMs - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, TIMER_REFRESH_MS);
    return () => clearInterval(timer);
  }, [active, deadlineAtMs, totalSec]);
  // 止まっている間（開始前・結果表示中・終了後）は最後の残り時間のまま止める。
  // 親の再描画で計算し直すと、ボス撃破後などにも残り時間が減り続けて見えるため
  const shown = timeLeft;
  useTimerTick(tickSound && active && shown > 0 && shown < TIMER_TICK_FROM_SEC);
  const ratio = Math.max(0, Math.min(1, shown / totalSec));
  const barColor = ratio > 0.5 ? 'bg-emerald-400' : ratio > 0.25 ? 'bg-amber-400' : 'bg-rose-500';
  return <>
    <div className={`h-3 w-full overflow-hidden border-b-2 border-slate-900 bg-slate-900 ${hideRowOnMobile ? 'hidden sm:block' : ''}`}>
      <div className={`h-full w-full transition-transform duration-100 ease-linear ${barColor}`}
        style={{ transform: `scaleX(${ratio})`, transformOrigin: 'left center' }} />
    </div>
    <div className={`items-center justify-between gap-1.5 px-2 pt-2 sm:flex sm:gap-2 sm:px-5 sm:pt-2.5 pl:px-2 pl:pt-1 ${hideRowOnMobile ? 'hidden' : 'flex'}`}>
      <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2 pl:flex-nowrap pl:gap-1">{children}</div>
      <div role="timer" className="shrink-0 rounded-lg border-2 border-slate-900 bg-white px-1.5 py-1 font-mono text-xs font-black text-slate-900 sm:px-3">
        <span className="hidden sm:inline pl:hidden">残り </span>
        {shown.toFixed(1)} 秒
      </div>
    </div>
  </>;
});

/** 解説中の「あと○秒」だけを局所更新し、バトル画面全体の定期再描画を防ぐ */
const AdvanceCountdown = React.memo(function AdvanceCountdown({ advanceAtMs }: { advanceAtMs: number | null }) {
  const [sec, setSec] = useState(() => Math.max(0, Math.ceil(((advanceAtMs ?? Date.now()) - Date.now()) / 1000)));
  useEffect(() => {
    if (advanceAtMs === null) { setSec(0); return; }
    const update = () => setSec(Math.max(0, Math.ceil((advanceAtMs - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [advanceAtMs]);
  return <>{sec}</>;
});

/** 復習用に記録する、結果の出た問題 */
interface AnsweredQuestion { index: number; prompt: string; answer: string; evidence: string; ownCorrect: boolean }

function OnlineBattleView({ room, battle, members, uid, selfAvatarImage }: {
  room: LobbyRoom; battle: OnlineBattle; members: LobbyMember[]; uid: string; selfAvatarImage?: string;
}) {
  const { soundEnabled, profile } = useAppStore();
  const router = useRouter();
  // 「レイド準備へ」：同じ問題・設定の新しい集合ルームを作って（または先に作られたものに入って）集合画面へ戻る
  const [rematchBusy, setRematchBusy] = useState(false);
  const [rematchError, setRematchError] = useState('');
  const backToLobby = async () => {
    if (rematchBusy) return;
    playSfx('click', soundEnabled);
    setRematchBusy(true);
    setRematchError('');
    try {
      const next = await rematchOnlineRoom(room.roomId, profile.nickname);
      router.push(`/raid#room=${next.roomId}&invite=${next.inviteToken}`);
    } catch (err) {
      setRematchError(err instanceof Error ? err.message : '集合画面へ戻れませんでした。');
      setRematchBusy(false);
    }
  };
  const { turn, ownChoice, busy, error, now, effects, act, applyItem } = useOnlineTurn(room, uid, {
    tickMs: null,
    subscribeWallet: false,
  });
  const { wallet } = useOnlineWallet();
  const [mode, setMode] = useState<'3d' | 'ui'>('3d');
  const [showResult, setShowResult] = useState(false);
  // クイズ中は左上の「ホーム」ボタンを出さない（リザルト画面では出す）
  useEffect(() => {
    if (showResult) {
      setNavHidden(false);
      return;
    }
    setNavHidden(true);
    return () => setNavHidden(false);
  }, [showResult]);
  // 勝利／敗北タイトル演出（開始時刻は performance.now()）。バトル画面→リザルト画面をまたいで表示する
  const [titleFx, setTitleFx] = useState<{ variant: 'victory' | 'defeat'; startAt: number } | null>(null);
  const resultTimerRef = useRef<number | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  useEffect(() => () => {
    if (resultTimerRef.current !== null) window.clearTimeout(resultTimerRef.current);
  }, []);
  // 「次へ」（最後の問題）：勝利／敗北タイトルを全画面に重ね、少ししてからリザルトへ切り替える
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
  const [bossWarningKey, setBossWarningKey] = useState<number | null>(null);
  const [floorTransition, setFloorTransition] = useState<FloorTransitionState | null>(null);
  const warningTimersRef = useRef<number[]>([]);
  // 鳴っている警報サイレンを止める関数（画面を離れるときに止める）
  const stopSirenRef = useRef<() => void>(() => {});

  // ナビバーの実高さ（無ければ 0）を測り、バトル画面を残りの高さに収める（ソロと同じ）
  const [navHeight, setNavHeight] = useState(0);
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const update = () => setNavHeight(header.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // 3D表示の部品（BattleDungeonScene）を読み込み終えたか。レイド開始演出は背景が出てから始める
  const [sceneLoaded, setSceneLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    import('@/components/three/BattleDungeonScene')
      .catch(() => {})
      .then(() => { if (alive) setSceneLoaded(true); });
    return () => { alive = false; };
  }, []);
  // レイド開始演出：1問目は全員のバトル画面の読み込みが終わるのを待ち（サーバーが回答開始を遅らせている）、
  // そろったら全員同時に1回出す
  const [raidIntroKey, setRaidIntroKey] = useState<number | null>(null);
  const raidIntroPlayedRef = useRef(false);
  const loadedSentRef = useRef(false);
  const sawLoadWaitRef = useRef(false);
  const stageReady = sceneLoaded || mode === 'ui';
  // 全員の読み込み待ち（最大の待ち時間を過ぎたら、そろっていなくても待ちを終える）
  const waitingForLoad = !!turn && turn.index === 0 && turn.status === 'answering' && turn.waitingForLoad === true
    && now < turn.startedAtMs - BATTLE_INTRO_MS;
  // 敵・問題を描けたら、読み込み完了をサーバーへ知らせる（1回だけ。失敗しても最大の待ち時間で始まる）
  useEffect(() => {
    if (loadedSentRef.current || !turn || turn.index !== 0 || turn.status !== 'answering' || !turn.waitingForLoad) return;
    if (!turn.question || !stageReady) return;
    loadedSentRef.current = true;
    void gameRequest(room.roomId, 'loaded', { turnIndex: 0 }).catch(() => {});
  }, [turn, stageReady, room.roomId]);
  useEffect(() => {
    if (raidIntroPlayedRef.current || !turn || turn.index !== 0 || turn.status !== 'answering') return;
    if (!turn.question || !stageReady) return;
    if (waitingForLoad) { sawLoadWaitRef.current = true; return; }
    raidIntroPlayedRef.current = true;
    // 待ちが終わるのを見届けたときは、端末の時計が多少ずれていても演出を流す
    if (!sawLoadWaitRef.current && Date.now() >= turn.startedAtMs) return;
    // 敵・問題を描いた次のコマで演出を始める（turn の更新で取り消さないよう後片付けはしない）
    const startedAtMs = turn.startedAtMs;
    requestAnimationFrame(() => requestAnimationFrame(() => setRaidIntroKey(startedAtMs)));
  }, [turn, stageReady, waitingForLoad]);
  const revealed = turn?.status === 'result';
  const settling = revealed || room.status === 'result' || room.status === 'finished';
  // 結果表示中は、その問で戦った敵を残す。次の敵はサーバーの次問開始で表示する。
  const enemy = settling && turn?.battleAtStart ? turn.battleAtStart.enemy : battle.enemy;
  const prevEnemyRef = useRef<{ kind: 'mob' | 'boss'; floor: number }>({ kind: enemy.kind, floor: enemy.floor });
  useEffect(() => {
    const prev = prevEnemyRef.current;
    prevEnemyRef.current = { kind: enemy.kind, floor: enemy.floor };
    if (prev.kind === 'mob' && enemy.kind === 'mob' && enemy.floor > prev.floor) {
      playSfx('floorSlide', soundEnabledRef.current);
      setFloorTransition({ key: room.currentTurn, kind: 'mob-slide', floorLabel: `B${enemy.floor}F` });
      warningTimersRef.current.forEach((id) => window.clearTimeout(id));
      warningTimersRef.current = [window.setTimeout(() => setFloorTransition(null), MOB_SLIDE_DURATION_MS)];
    } else if (prev.kind === 'mob' && enemy.kind === 'boss') {
      // 次がボス：「NEXT FLOOR › BOSS」と同時に WARNING 演出と警報サイレン
      playSfx('floorSlide', soundEnabledRef.current);
      setFloorTransition({ key: room.currentTurn, kind: 'mob-slide', floorLabel: 'BOSS' });
      warningTimersRef.current.forEach((id) => window.clearTimeout(id));
      warningTimersRef.current = [
        window.setTimeout(() => setFloorTransition(null), MOB_SLIDE_DURATION_MS),
        window.setTimeout(() => {
          stopSirenRef.current();
          stopSirenRef.current = playBossWarningSiren(soundEnabledRef.current, BOSS_WARNING_DURATION_MS);
          setBossWarningKey(room.currentTurn);
        }, BOSS_WARNING_DELAY_MS),
        window.setTimeout(() => setBossWarningKey(null), BOSS_WARNING_DELAY_MS + BOSS_WARNING_DURATION_MS),
      ];
    }
  }, [enemy.kind, enemy.floor, room.currentTurn]);
  useEffect(() => {
    const stopSiren = stopSirenRef;
    const timers = warningTimersRef;
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id));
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
    window.setTimeout(() => playSfx('hit', soundEnabled), HIT_SFX_DELAY_MS);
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
  // 味方HPの増減（結果表示中のみ）。被ダメージはステージ中央、回復は味方HPの上に少しのあいだ出す
  const teamHpAtStart = turn?.battleAtStart?.teamHp ?? battle.teamHp;
  const teamDamage = settling ? Math.max(0, teamHpAtStart - battle.teamHp) : 0;
  const teamHeal = settling ? Math.max(0, battle.teamHp - teamHpAtStart) : 0;
  const teamDamagedTurn = teamDamage > 0 && turn ? turn.index : null;
  const playedDamageTurnRef = useRef<number | null>(null);
  useEffect(() => {
    if (teamDamagedTurn === null || playedDamageTurnRef.current === teamDamagedTurn) return;
    playedDamageTurnRef.current = teamDamagedTurn;
    // 敵への攻撃と同じ問題で受けたときは、斬る音のあとに鳴らす
    window.setTimeout(() => playSfx('damage', soundEnabled), enemyHitTurn === teamDamagedTurn ? DAMAGE_AFTER_HIT_SFX_DELAY_MS : HIT_SFX_DELAY_MS);
  }, [teamDamagedTurn, enemyHitTurn, soundEnabled]);
  const [popupTurn, setPopupTurn] = useState<number | null>(null);
  const popupSourceTurn = settling && turn && (teamDamage > 0 || teamHeal > 0) ? turn.index : null;
  useEffect(() => {
    if (popupSourceTurn === null) return;
    setPopupTurn(popupSourceTurn);
    const timer = window.setTimeout(() => setPopupTurn(null), DAMAGE_POPUP_MS);
    return () => window.clearTimeout(timer);
  }, [popupSourceTurn]);
  const showPopup = popupTurn !== null && popupTurn === turn?.index;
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

  // 結果の出た問題を記録して、リザルトの復習リストに使う（この画面を開いてからの分だけ）
  const [history, setHistory] = useState<Record<number, AnsweredQuestion>>({});
  const resultTurn = turn?.result ? turn : null;
  useEffect(() => {
    if (!resultTurn?.result) return;
    const { index, question, result } = resultTurn;
    setHistory((prev) => prev[index] ? prev : {
      ...prev,
      [index]: {
        index,
        prompt: question.prompt,
        answer: question.choices[result.correctIndex] ?? '',
        evidence: result.evidence,
        ownCorrect: result.answers.find((answer) => answer.uid === uid)?.correct ?? false,
      },
    });
  }, [resultTurn, uid]);

  const roster = buildRaidRosterFromSeed(room.roomId, undefined, room.lectureTitle);
  const boss = roster.boss;
  const theme = BOSS_THEMES[boss.style];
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
  const mobFading = enemy.kind === 'mob' && motion === 'defeat';
  const enemyLabel = showChibi ? '' : enemy.kind === 'mob' ? mobModel.name : boss.name;
  const hideEnemyHud = showChibi || mobFading || (enemy.kind === 'boss' && motion === 'defeat');
  const enemyHudHideClass = hideEnemyHud ? 'invisible opacity-0 transition-[opacity,visibility] duration-500 delay-200' : 'transition-[opacity,visibility] duration-300';

  // バトルステージの大きさと、上部の左右のタグが占める範囲を測る（ソロと同じ）
  const [stageSize, setStageSize] = useState<{ height: number; width: number; isSm: boolean; hudSide: number; hudBottom: number } | null>(null);
  const stageObserverRef = useRef<ResizeObserver | null>(null);
  const stageRef = useCallback((el: HTMLDivElement | null) => {
    stageObserverRef.current?.disconnect();
    stageObserverRef.current = null;
    if (!el) return;
    const update = () => {
      const st = el.getBoundingClientRect();
      const left = el.querySelector('[data-hud-left]')?.getBoundingClientRect();
      const right = el.querySelector('[data-hud-right]')?.getBoundingClientRect();
      const next = {
        height: el.clientHeight,
        width: el.clientWidth,
        isSm: window.matchMedia('(min-width: 640px)').matches,
        hudSide: Math.ceil(Math.max(left ? left.right - st.left : 0, right ? st.right - right.left : 0)),
        hudBottom: Math.ceil(Math.max(left ? left.bottom - st.top : 0, right ? right.bottom - st.top : 0)),
      };
      setStageSize((prev) => prev && prev.height === next.height && prev.width === next.width && prev.isSm === next.isSm &&
        prev.hudSide === next.hudSide && prev.hudBottom === next.hudBottom ? prev : next);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.querySelectorAll('[data-hud-left], [data-hud-right]').forEach((hud) => observer.observe(hud));
    stageObserverRef.current = observer;
  }, []);
  const stageLayout = stageSize ? computeEnemyStageLayout({
    stageHeight: stageSize.height,
    stageWidth: stageSize.width,
    hud: { sideWidth: stageSize.hudSide, bottom: stageSize.hudBottom },
    nameEm: estimateTextEm(enemyLabel),
    isSm: stageSize.isSm,
    mode,
    kind: enemy.kind,
    bossStyle: boss.style,
    showChibi,
    // プレイヤーはステージの下の帯に並べる
    sideCards: false,
  }) : null;

  // PC：問題文・解説・選択肢が右の列に収まらないときは、文字を段階的に小さくする（ソロと同じ）
  const answerColRef = useRef<HTMLDivElement | null>(null);
  const [fitResizeTick, setFitResizeTick] = useState(0);
  const [fitState, setFitState] = useState({ key: '', level: 0 });
  const fitKey = `${room.currentTurn}-${fitResizeTick}`;
  const fitLevel = fitState.key === fitKey ? fitState.level : 0;
  useEffect(() => {
    const onResize = () => setFitResizeTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  useLayoutEffect(() => {
    const el = answerColRef.current;
    if (!el || fitLevel >= ANSWER_FIT_MAX_LEVEL) return;
    if (!window.matchMedia(ANSWER_FIT_MEDIA).matches) return;
    if (el.scrollHeight > el.clientHeight + 1) setFitState({ key: fitKey, level: fitLevel + 1 });
  }, [fitKey, fitLevel, revealed, effects.hint, turn?.question.id]);

  const players: PlayerState[] = members.map((member, index) => {
    const answer = revealed ? turn.result?.answers.find(row => row.uid === member.uid) : undefined;
    const answered = turn?.answeredUids.includes(member.uid) ?? false;
    const isSelf = member.uid === uid;
    return { id: member.uid, name: member.nickname, avatarEmoji: isSelf ? 'crest' : ['sword', 'magic', 'shield', 'bow'][index % 4],
      avatarColor: ['#fde68a', '#bae6fd', '#bbf7d0', '#fecdd3'][index % 4],
      avatarImage: isSelf ? selfAvatarImage : undefined,
      isSelf,
      // 回答中、他人の選択内容・回答時間は配信されない。カードには受付済みだけを示す。
      answeredIndex: answer ? answer.choiceIndex : isSelf ? ownChoice : answered ? 0 : null,
      answerTimeSec: answer?.elapsedMs == null ? null : answer.elapsedMs / 1000,
      lastStamp: null, combo: battle.players[member.uid]?.combo ?? 0, score: battle.players[member.uid]?.earnedPoints ?? 0 };
  });

  const question = turn?.question ?? null;
  const answering = !!turn && turn.status === 'answering' && room.status === 'answering';
  const introRunning = !!turn && now < turn.startedAtMs;
  // 開始演出・ボス出現演出（NEXT FLOOR › BOSS → WARNING）の再生中は回答・アイテムを押せない
  const bossIntroRunning = bossWarningKey !== null || floorTransition?.floorLabel === 'BOSS';
  const inputLocked = introRunning || raidIntroKey !== null || bossIntroRunning;
  const canAnswer = answering && !inputLocked && ownChoice === null && !busy && now < (turn?.deadlineAtMs ?? 0);
  const finished = room.status === 'finished';
  const phase = revealed ? (finished ? 'finalReveal' : 'reveal') : 'answering';
  const readyUids = turn?.readyUids ?? [];
  const selfReady = readyUids.includes(uid);
  const selfPickedIndex = revealed ? turn?.result?.answers.find((answer) => answer.uid === uid)?.choiceIndex ?? null : ownChoice;

  const answer = useCallback((index: number) => {
    if (!turn || !canAnswer || effects.cutIndices?.includes(index)) return;
    playSfx('click', soundEnabledRef.current);
    void act('answer', { turnIndex: turn.index, choiceIndex: index });
  }, [turn, canAnswer, effects.cutIndices, act]);
  const ready = useCallback(() => {
    if (!turn || !revealed || finished || selfReady || busy) return;
    playSfx('click', soundEnabledRef.current);
    void act('ready', { turnIndex: turn.index });
  }, [turn, revealed, finished, selfReady, busy, act]);

  // キー操作（ソロと同じ）：回答中は「1〜4」で回答、解説中は何かキーで次へ
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (showResult || titleFx) return;
      if (answering && question) {
        const index = Number(event.key) - 1;
        if (Number.isInteger(index) && index >= 0 && index < question.choices.length) answer(index);
        return;
      }
      if (!revealed) return;
      if (finished) { if (turn?.result) goToResult(); return; }
      ready();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answering, question, revealed, finished, turn, answer, ready, goToResult, showResult, titleFx]);

  if (showResult && battle.outcome) {
    const victory = battle.outcome === 'victory';
    const own = battle.players[uid];
    const correctCount = own?.correctCount ?? 0;
    const accuracy = computeAccuracy(correctCount, battle.askedCount);
    const totalPt = own?.earnedPoints ?? 0;
    const maxCombo = own?.maxCombo ?? 0;
    const bonusPt = victory ? maxCombo * COMBO_BONUS_PER : 0;
    const basePt = Math.max(0, totalPt - bonusPt);
    const answered = Object.values(history).sort((a, b) => a.index - b.index);
    const wrong = answered.filter((row) => !row.ownCorrect);
    const reviewList = (wrong.length > 0 ? wrong : answered).slice(0, REVIEW_COUNT);
    return (
      <div data-hide-navbar="true" className="relative flex min-h-screen items-center overflow-hidden px-4 py-3 sm:py-4" aria-label="オンラインリザルト">
        <ResultBgm enabled={soundEnabled} />
        {titleOverlay}
        <Image src={assets.bgDungeon} alt="" fill sizes="100vw" quality={70} className="pointer-events-none select-none object-cover opacity-35 blur-sm" />
        <div className="pointer-events-none absolute inset-0 bg-slate-950/65" />

        <div className="relative z-10 mx-auto w-full max-w-6xl">
          <div className="rpg-wood-panel overflow-hidden text-amber-50 !shadow-[inset_0_1px_0_rgba(255,240,198,0.42)]" style={{ background: '#EEDAAE' }}>
            <div className={`border-b-[3px] border-[#d4a64a] px-5 py-3 ${victory ? 'bg-gradient-to-r from-[#8f1d1d] via-[#b4302b] to-[#8f1d1d] text-amber-50' : 'bg-slate-900 text-rose-100'}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-amber-200">{room.lectureTitle} · オンライン {members.length}人</p>
                  <h1 className="text-xl font-black sm:text-2xl">{victory ? 'RAID CLEAR！' : '惜敗…再履修の危機！'}</h1>
                </div>
                <div className="flex h-14 w-14 flex-col items-center justify-center rounded-2xl border-[3px] border-[#f0c96d] bg-[#fbf1d8] text-[#2d1807]">
                  <span className="text-[9px] font-black leading-none">RANK</span>
                  <span className="text-2xl font-black leading-tight text-[#8f1d1d]">{computeRank(victory, accuracy)}</span>
                </div>
              </div>
            </div>

            {/* 左：正答数・獲得Pt・EXP・牧場加入／右：復習リストとチーム成績 */}
            <div className="grid gap-3.5 p-3.5 sm:p-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
              {/* 正答数・獲得Pt・EXP・牧場加入を1つの枠にまとめ、項目の間を罫線で区切る */}
              <div className="flex flex-col divide-y-2 divide-[#a88240]/60 border-2 border-[#a88240] bg-[#241409] px-3">
                <div className="px-0.5 py-3.5">
                  <div className="text-xs font-bold text-amber-200/80">あなたの正答数</div>
                  <div className="mt-1 text-2xl font-black text-amber-300">{correctCount} / {battle.askedCount} 問 ({accuracy}%)</div>
                  <div className="mt-1 text-xs font-bold text-amber-200/80">最大コンボ {maxCombo}</div>
                </div>
                <div className="px-0.5 py-3.5">
                  <div className="text-xs font-bold text-amber-200/80">獲得 単位Pt（オンライン）</div>
                  <AnimatedEarnedPoints basePt={basePt} maxCombo={maxCombo} bonusPt={bonusPt} />
                </div>
                <div className="px-0.5 py-3.5">
                  <ResultLevelPanel uid={uid} roomId={room.roomId} victory={victory} />
                </div>
                <div className="flex items-center gap-3 py-3">
                  <Image src={assets.chibi} alt="報酬キャラ" width={72} height={72} className="h-[68px] w-[68px] shrink-0 object-contain" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-amber-200/80">{victory ? '牧場加入' : '牧場加入ならず...'}</div>
                    <div className="mt-0.5 text-[17px] font-black leading-snug text-sky-300">{victory ? '仲間としてお迎え！' : 'リベンジで仲間入り'}</div>
                  </div>
                </div>
              </div>

              <section className="flex min-w-0 flex-col justify-between">
                <div>
                  {reviewList.length > 0 && <>
                    <h2 className="text-base font-black text-[#2d1807]">
                      {wrong.length > 0 ? '弱点克服シート（間違えた問題のみ抽出）' : '全問パーフェクト！試験直前の重要ポイント3選'}
                    </h2>
                    <div className="mt-2.5 space-y-2">
                      {reviewList.map((row) => (
                        <div key={row.index} className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3.5 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="rounded-md border border-[#5c3a21] bg-amber-100 px-2 py-0.5 text-xs font-black text-[#2d1807]">第{row.index + 1}問</span>
                            <span className="text-xs font-black text-emerald-800">正解: {row.answer}</span>
                          </div>
                          <p className="mt-1.5 text-sm font-black text-[#2d1807]">{row.prompt}</p>
                          {row.evidence.trim() && <p className="mt-0.5 text-xs font-bold text-[#5c3a21]">根拠: {row.evidence}</p>}
                        </div>
                      ))}
                    </div>
                  </>}
                  <h2 className={`text-base font-black text-[#2d1807] ${reviewList.length > 0 ? 'mt-3.5' : ''}`}>チーム成績</h2>
                  {/* 最大4人を横1列に並べ、名前・正解数・最大コンボの3行で出す */}
                  <ul className="mt-2 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.max(1, members.length)}, minmax(0, 1fr))` }} aria-label="チーム成績">
                    {members.map((member) => (
                      <li key={member.uid} className={`min-w-0 rounded-xl border-2 px-2.5 py-2 text-[#2d1807] sm:px-3.5 ${member.uid === uid ? 'border-[#d4a64a] bg-[#fbf1d8]' : 'border-[#7c4d21] bg-[#fffaf0]'}`}>
                        <span className="block truncate text-sm font-black" title={member.nickname}>
                          {member.nickname}{member.uid === uid ? '（自分）' : ''}
                        </span>
                        <span className="mt-0.5 block text-xs font-bold text-[#5c3a21]">正解数：{battle.players[member.uid]?.correctCount ?? 0}問</span>
                        <span className="block text-xs font-bold text-[#5c3a21]">最大コンボ：{battle.players[member.uid]?.maxCombo ?? 0}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1.5fr_1fr]">
                  <button type="button" onClick={() => void backToLobby()} disabled={rematchBusy}
                    className="flex items-center justify-center rounded-xl bg-[#d4962a] px-4 py-2.5 text-sm font-black text-[#2d1807] transition-colors hover:bg-[#c2861f] disabled:opacity-60">
                    {rematchBusy ? '集合画面を準備中…' : 'レイド準備へ'}
                  </button>
                  <Link href="/" onClick={() => playSfx('click', soundEnabled)}
                    className="flex items-center justify-center rounded-xl border border-[#a88240] bg-white px-6 py-2.5 text-sm font-black text-slate-900 transition-colors hover:bg-amber-50">
                    ホームに戻る
                  </Link>
                  <Link href="/ranch" onClick={() => playSfx('click', soundEnabled)}
                    className="flex items-center justify-center rounded-xl bg-[#246334] px-4 py-2.5 text-sm font-black text-white transition-colors hover:bg-[#1d5229]">
                    ボス牧場へ行く
                  </Link>
                </div>
                {rematchError && <p role="alert" className="mt-2 text-xs font-bold text-rose-700">{rematchError}</p>}
              </section>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 「次へ」（全員が押す／締切で次へ）。最後の問題はリザルトへ
  const advanceControls = !revealed ? null : finished ? (
    turn?.result && battle.outcome ? (
      <button type="button" onClick={goToResult} title="何かキーを押してもリザルトへ進めます" className="rpg-btn-gold px-4 py-1 text-xs font-black sm:py-1.5 !shadow-none !transform-none">次へ</button>
    ) : null
  ) : (
    <div className="flex items-center gap-2 sm:flex-col sm:gap-0.5">
      {selfReady ? (
        <span className="text-xs font-black text-[#2d6a36]">準備OK</span>
      ) : (
        <button type="button" onClick={ready} disabled={busy} title="何かキーを押しても次へ進めます" className="rpg-btn-gold px-4 py-1 text-xs font-black sm:py-1.5 !shadow-none !transform-none">次へ</button>
      )}
      <span className="whitespace-nowrap text-[10px] font-bold text-[#78350f]">
        全員で次へ {readyUids.length}/{members.length}・あと<AdvanceCountdown advanceAtMs={turn?.advanceAtMs ?? null} />秒
      </span>
    </div>
  );

  // アイテムボタン。compact：タイマー行の小さいボタン（スマホ〜タブレット）、wide：PC の選択肢の下の大きいボタン
  const itemIds = Object.keys(ONLINE_ITEMS) as OnlineItemId[];
  const renderItem = (id: OnlineItemId, variant: 'compact' | 'wide') => {
    const Icon = id === 'item-cut2' ? Scissors : id === 'item-hint' ? Lightbulb : Shield;
    const owned = wallet?.items[id] ?? 0;
    const used = id === 'item-cut2' ? !!effects.cutIndices : id === 'item-hint' ? effects.hint !== undefined : !!turn?.shieldActive;
    const disabled = !canAnswer || owned <= 0 || used || (id === 'item-cut2' && (question?.choices.length ?? 0) <= 2);
    const name = ONLINE_ITEMS[id].name;
    const imageSrc = HELPER_ITEM_IMAGES[id];
    const icon = (sizeClass: string) => imageSrc
      ? <Image src={imageSrc} alt="" width={48} height={48} className={`${sizeClass} shrink-0 object-contain drop-shadow-[0_1px_1px_rgb(0_0_0/30%)]`} />
      : <Icon className={`${sizeClass} shrink-0`} />;
    const onClick = () => { playSfx('click', soundEnabled); void applyItem(id); };
    if (variant === 'wide') {
      return (
        <button key={id} type="button" disabled={disabled} onClick={onClick} title={name}
          className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-slate-900 bg-slate-100 px-1 py-1.5 text-[11px] font-black text-slate-900 shadow-[0_3px_0_#0f172a] hover:bg-amber-200 disabled:opacity-45 pl:flex-row pl:gap-1 pl:rounded-lg pl:py-0.5 pl:text-[10px] pl:shadow-[0_2px_0_#0f172a] xl:px-1.5 xl:text-[13px] 2xl:text-sm">
          <span className="flex min-w-0 max-w-full items-center gap-1">
            {icon('h-5 w-5 pl:h-4 pl:w-4 xl:h-6 xl:w-6')}
            <span className="truncate">{name}</span>
          </span>
          <span className="shrink-0 rounded bg-slate-900 px-2 text-xs text-white pl:px-1 pl:text-[10px]">{used ? '使用済み' : `残 ${wallet ? owned : '—'}`}</span>
        </button>
      );
    }
    return (
      <button key={id} type="button" disabled={disabled} onClick={onClick} title={name}
        className="flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-slate-100 px-1 py-1 text-[11px] font-black text-slate-900 hover:bg-amber-200 disabled:opacity-45 max-sm:gap-0.5 max-sm:px-0.5 sm:px-2.5 pl:gap-0.5 pl:px-1 pl:py-0">
        {icon('h-4 w-4 sm:h-5 sm:w-5 pl:h-4 pl:w-4')}
        <span className="rounded bg-slate-900 px-1 text-[10px] text-white">×{wallet ? owned : '—'}</span>
      </button>
    );
  };

  return (
    <div className="relative flex flex-col overflow-y-auto overflow-x-hidden p-2 sm:p-3 pl:p-1" style={{ height: `calc(100dvh - ${navHeight}px)` }} aria-label="オンラインバトル">
      {titleOverlay}
      {/* レイド開始：メンバーが上下交互に集まり、ステージとクイズ欄にまたがる画面中央に RAID START */}
      {raidIntroKey !== null && (
        <RaidStartOverlay key={raidIntroKey} members={players} topPx={navHeight} onDone={() => setRaidIntroKey(null)} />
      )}
      {/* クイズ中はバトルBGMをループで流す（解説中は小さくし、ボス撃破の発光開始で止める） */}
      <BattleBgm enabled={soundEnabled && !isBossDefeated} quiet={revealed} />
      {/* スマホの縦画面ではバトル画面を出さず、横向きにしてもらう（ソロと同じ） */}
      <div className="fixed inset-0 z-[60] hidden flex-col items-center justify-center gap-4 bg-[#140c06] px-8 text-center text-amber-50 pp:flex" role="alert">
        <div className="relative">
          <Smartphone className="h-16 w-16 rotate-90 text-amber-300" strokeWidth={1.6} />
          <RotateCw className="absolute -right-5 -top-3 h-7 w-7 text-amber-200" strokeWidth={2.5} />
        </div>
        <p className="text-lg font-black">画面を横向きにしてください</p>
        <p className="text-xs font-bold text-amber-200/80">
          バトルはスマホを横向きにして遊べます。
          <br />
          画面の向きのロックがかかっている場合は解除してください。
        </p>
      </div>
      <Image src={assets.bgDungeon} alt="" fill sizes="100vw" quality={65} className="pointer-events-none select-none object-cover opacity-35 blur-sm" />
      <div className="pointer-events-none absolute inset-0 bg-slate-950/65" />

      {/* スマホ・タブレットは縦積み（ステージ→味方HP→問題）。PC は左にステージ＋味方HP、右に問題パネルの2カラム */}
      <div className="rpg-wood-panel relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[#1b120b] two:max-w-7xl two:flex-row two:overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col two:min-w-0">
          {/* バトルステージ（3D／2D 切替） */}
          <div
            ref={stageRef}
            className={`relative min-h-[64px] w-full flex-1 overflow-hidden sm:min-h-[80px] ${motion === 'hit' && mode === 'ui' ? 'animate-shake-hit' : ''}`}
            style={stageLayout ? { minHeight: stageLayout.minStageHeight } : undefined}
            aria-label="オンラインバトルステージ"
          >
            {mode === '3d' ? (
              <SceneFallback onFallback={() => setMode('ui')}>
                <BattleDungeonScene stage={enemy.kind} enemyKey={`${enemy.kind}-${enemy.floor}`} bossStyle={boss.style} bossColor={boss.color} accentColor={boss.accentColor}
                  mobColor={currentMob.color} mobAccentColor={currentMob.accentColor} mobModel={mobModel} motion={motion} />
              </SceneFallback>
            ) : (
              <>
                {/* 3D表示と同じ床と壁だけの背景（柱・小物なし） */}
                <Image src={enemy.kind === 'mob' ? assets.bg2dMob : assets.bg2dBoss} alt="" fill priority sizes="100vw" quality={78} className="pointer-events-none select-none object-cover" />
                {stageLayout?.image && (
                  <div className="pointer-events-none absolute inset-x-0" style={{ top: stageLayout.image.top, height: stageLayout.image.height }}>
                    <div className={`relative flex h-full items-center justify-center transition-all duration-200 ${
                      motion === 'hit' ? 'translate-x-3 -translate-y-2 scale-90 brightness-150'
                        : motion === 'attack' ? 'translate-y-3 scale-125'
                        : mobFading ? 'scale-75 opacity-0'
                        : motion === 'defeat' ? 'scale-110'
                        : 'animate-float-slow'}`}>
                      {enemy.kind === 'mob' && !showChibi ? (
                        <Mob2DImage src={mobModel.image2d} alt={mobModel.name} />
                      ) : (
                        <Image src={showChibi ? assets.sprite2dChibi : assets.sprite2dBoss} alt={showChibi ? theme.chibiName : boss.name}
                          width={240} height={240} priority className={`h-full w-auto object-contain ${theme.glowShadow}`} />
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* 敵の名前（敵のすぐ上）と体力バー（敵のすぐ下） */}
            {stageLayout && (
              <div className={`pointer-events-none absolute inset-0 ${enemyHudHideClass}`}>
                {enemyLabel && (
                  <div className="absolute inset-x-0 flex justify-center" style={{ top: stageLayout.name.top, height: stageLayout.name.height }}>
                    <span className="truncate font-black text-white [text-shadow:0_2px_0_#000,0_0_4px_#000,1px_0_0_#000,-1px_0_0_#000]"
                      style={{ maxWidth: stageLayout.name.maxWidth, fontSize: stageLayout.name.fontSize, lineHeight: `${stageLayout.name.height}px` }} data-enemy-name>
                      {enemyLabel}
                    </span>
                  </div>
                )}
                {!showChibi && (
                  <DelayedHpBar key={`${enemy.kind}-${enemy.floor}`} value={hp} max={enemy.maxHp} ariaLabel={`敵の体力 ${hp} / ${enemy.maxHp}`}
                    fillClassName="bg-gradient-to-b from-red-400 via-red-500 to-red-700" trackClassName="bg-slate-900/90"
                    className={`rounded-full shadow-[0_2px_0_rgb(0_0_0/60%)] ${stageLayout.compact ? 'border border-slate-950' : 'border-2 border-slate-950'}`}
                    style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', top: stageLayout.bar.top, height: stageLayout.bar.height, width: stageLayout.bar.width }} />
                )}
              </div>
            )}

            {/* 攻撃が当たったら敵の中心に白い斬撃を重ねる */}
            {stageLayout && (
              <SlashEffect active={enemyHitTurn !== null} playKey={turn?.index} className="left-1/2 -translate-x-1/2 -translate-y-1/2"
                style={{ top: stageLayout.slash.centerY, width: stageLayout.slash.size, height: stageLayout.slash.size }} />
            )}

            {/* 上部HUD：左に進行タグ、右に表示切替（左上の固定ホームボタンを避ける） */}
            <div className="absolute inset-x-2 top-2 flex items-center gap-2 pl-[6.25rem] sm:inset-x-3 sm:top-3 sm:gap-3 sm:pl-24">
              <div data-hud-left className="pointer-events-none flex shrink-0 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                <div className="hud-skew rounded-md border-2 border-slate-900 bg-rose-500 px-3 py-1 text-xs font-black text-white shadow-arcadeSm">
                  <span className="hud-unskew block">Q{room.currentTurn + 1} • {enemy.kind === 'boss' ? 'BOSS' : `B${enemy.floor}F`}</span>
                </div>
              </div>
              <div className="min-w-0 flex-1" />
              <div data-hud-right className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2">
                <button type="button"
                  onClick={(e) => {
                    playSfx('click', soundEnabled);
                    setMode((m) => (m === 'ui' ? '3d' : 'ui'));
                    // フォーカスを残すと「何かキーで次へ」の Enter で表示が切り替わってしまう
                    e.currentTarget.blur();
                  }}
                  className="flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-slate-900/85 px-2.5 py-1 text-[11px] font-black text-amber-200 shadow-arcadeSm hover:bg-slate-800"
                  title="軽量2.5D表示と3Dダンジョン表示を切り替え">
                  <Box className="h-3.5 w-3.5" />
                  {mode === 'ui' ? '軽量2D' : '3D表示'}
                </button>
              </div>
            </div>

            {/* 階層移動演出（NEXT FLOOR › B2F / BOSS） */}
            <FloorTransitionOverlay transition={floorTransition} />

            {/* ボス出現の WARNING 演出（バトル枠の外まで出すため body 直下に描く） */}
            {bossWarningKey !== null && createPortal(
              <div key={bossWarningKey} className="pointer-events-none fixed inset-0 z-50 overflow-hidden" role="alert" aria-label="WARNING BOSS APPROACHING">
                <div className="boss-warn-tint absolute inset-0 bg-[#ff725e]/10" />
                <div className="boss-warn-band-top absolute inset-x-0 bottom-[calc(50%+52px)] sm:bottom-[calc(50%+70px)] lg:bottom-[calc(50%+86px)]">
                  <div className="boss-warn-stripes h-8 sm:h-10" />
                  <div className="mt-1.5 h-0.5 bg-[#ff725e]" />
                </div>
                <div className="boss-warn-band-bottom absolute inset-x-0 top-[calc(50%+52px)] sm:top-[calc(50%+70px)] lg:top-[calc(50%+86px)]">
                  <div className="mb-1.5 h-0.5 bg-[#ff725e]" />
                  <div className="boss-warn-stripes h-8 sm:h-10" />
                </div>
                <div className="boss-warn-text absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1 sm:gap-2" aria-hidden="true">
                  <span className="text-5xl font-black tracking-wider text-[#ff725e] [-webkit-text-stroke:3px_#0d1320] [paint-order:stroke_fill] sm:text-7xl lg:text-8xl">WARNING</span>
                  <span className="font-mono text-sm font-bold tracking-[0.3em] text-white [-webkit-text-stroke:3px_#0d1320] [paint-order:stroke_fill] sm:text-lg lg:text-xl">BOSS APPROACHING</span>
                </div>
              </div>,
              document.body
            )}

            {/* チームが受けたダメージ（背景なし・赤文字の数値だけ） */}
            {showPopup && teamDamage > 0 && (
              <div className="pointer-events-none absolute left-1/2 top-1/3 z-20 -translate-x-1/2 whitespace-nowrap text-3xl font-black text-red-500 [text-shadow:0_2px_0_#000,0_0_6px_rgb(0_0_0/90%),1px_0_0_#000,-1px_0_0_#000] sm:text-4xl">
                -{teamDamage}
              </div>
            )}
          </div>

          {/* プレイヤー表示：ステージの下に横一列 */}
          <div className="grid shrink-0 gap-1.5 bg-[#0d0f1a] px-2 py-1.5 sm:gap-3 sm:px-3 sm:py-2 pl:gap-1.5 pl:py-1"
            style={{ gridTemplateColumns: `repeat(${Math.max(1, players.length)}, minmax(0, 1fr))` }}>
            {players.map((player) => (
              <div key={player.id} className="h-9 sm:h-14 pl:h-9">
                <PlayerCard player={player} phase={phase} isRevealed={revealed}
                  isCorrect={turn?.result?.answers.find(row => row.uid === player.id)?.correct ?? false}
                  isReady={readyUids.includes(player.id)} />
              </div>
            ))}
          </div>

          {/* 味方チームHP（上の段にコンボ） */}
          <div className="shrink-0 border-y-[3px] border-[#d4a64a] bg-gradient-to-b from-[#432815] to-[#2b180b] px-2 py-1.5 sm:px-4 sm:py-2 pl:py-1">
            <div className="mb-1 flex justify-end sm:mb-1.5 pl:mb-0.5">
              <div className="hud-skew pointer-events-none rounded-md border-2 border-slate-900 bg-amber-400 px-3 py-0.5 text-xs font-black text-slate-900 shadow-arcadeSm">
                <span className="hud-unskew block">
                  <Flame className="mr-0.5 inline h-3.5 w-3.5 text-rose-600" />
                  {battle.players[uid]?.combo ?? 0} COMBO
                </span>
              </div>
            </div>
            <div className="relative flex items-center gap-1.5">
              {showPopup && teamHeal > 0 && (
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-0.5 -translate-x-1/2 whitespace-nowrap text-lg font-black leading-none text-emerald-400 [text-shadow:0_2px_0_#000,0_0_4px_#000,1px_0_0_#000,-1px_0_0_#000,0_-1px_0_#000]">
                  +{teamHeal}
                </span>
              )}
              <TeamHpGauge value={Math.max(0, battle.teamHp)} max={TEAM_MAX_HP} className="flex-1" />
            </div>
          </div>
        </div>

        {/* 右カラム（PC）：タイムバー・問題板・選択肢・アイテム */}
        <div ref={answerColRef} data-answer-fit={fitLevel}
          className="stone-checker relative shrink-0 two:flex two:w-[46%] two:flex-col two:overflow-y-auto two:border-l-[3px] two:border-[#d4a64a] pl:w-[57%]">
          {!turn || !question ? (
            <p role="status" className="p-6 text-center text-sm font-black text-amber-50">現在の問題を読み込んでいます…</p>
          ) : <>
            <OnlineTimerBar key={turn.index} startedAtMs={turn.startedAtMs} deadlineAtMs={turn.deadlineAtMs} active={answering && !inputLocked}
              tickSound={soundEnabled && ownChoice === null} hideRowOnMobile={revealed}>
              {/* アイテム（PC・スマホ横画面は選択肢の下に3列で出すので、この行では隠す） */}
              <div className="flex items-center gap-1 sm:gap-2 two:hidden">{itemIds.map((id) => renderItem(id, 'compact'))}</div>
              {turn.shieldActive && (
                <span className="inline-flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-sky-300 px-2 py-0.5 text-[11px] font-black text-slate-900">
                  <Shield className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">バリア展開中</span>
                </span>
              )}
            </OnlineTimerBar>

            <div className="space-y-1.5 p-2 pt-2 sm:space-y-2.5 sm:p-4 sm:pt-2.5 two:flex two:flex-1 two:flex-col pl:space-y-1 pl:p-1.5 pl:pt-1">
              {/* ヒント表示 */}
              {effects.hint !== undefined && (
                <div className="flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-amber-200 px-3 py-1.5 text-xs font-black text-slate-900" role="status">
                  <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-800" />
                  <span>{effects.hint}</span>
                </div>
              )}

              {/* 羊皮紙の問題文プレート */}
              <div className="rpg-parchment px-3 py-2 sm:px-4 sm:py-2.5 pl:px-2 pl:py-1 !shadow-none">
                <div className="mb-1 flex min-h-[30px] items-center justify-between gap-2 text-[11px] font-black text-[#78350f] sm:min-h-[1rem]">
                  <span className="min-w-0 truncate">
                    Q{turn.index + 1} / 回答済み {turn.answeredUids.length}/{members.length}人
                    {!room.generationComplete && ' · 追加問題を生成中'}
                  </span>
                  {revealed && advanceControls ? <div className="shrink-0 sm:hidden">{advanceControls}</div> : null}
                  <span className="hidden shrink-0 sm:inline pl:hidden">キー「1〜{question.choices.length}」でも回答可</span>
                </div>
                <p className="fit-prompt text-sm font-black leading-snug text-[#2d1807] sm:text-base lg:text-lg pl:text-xs">{question.prompt}</p>

                {/* 公開フェーズ：正解と解説文と「次へ」 */}
                {revealed && turn.result && (
                  <div className="pt-1.5 sm:pt-2">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1 rounded-xl border-2 border-[#2d6a36] bg-emerald-100 px-2.5 py-1.5 text-[#14532d] sm:px-3 sm:py-2 pl:max-h-[3.5rem] pl:overflow-y-auto pl:px-2 pl:py-1" data-reveal-explanation role="status">
                        <p className="fit-answer flex items-center gap-1 text-xs font-black leading-snug sm:text-sm pl:text-[11px] pl:leading-tight">
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 pl:h-3.5 pl:w-3.5" />
                          <span>正解：{question.choices[turn.result.correctIndex]}</span>
                          <span className="ml-auto shrink-0 text-[11px] font-black text-[#14532d]">チーム正解 {turn.result.correctCount}/{turn.result.totalCount}人</span>
                        </p>
                        {turn.result.evidence.trim() && (
                          <p className="fit-expl mt-0.5 whitespace-pre-line break-words text-[11px] font-bold leading-snug text-[#1e3a24] sm:mt-1 sm:text-[13px] sm:leading-relaxed pl:mt-0 pl:text-[10px] pl:leading-tight">
                            <span className="font-black text-[#14532d]">解説</span>{' '}
                            {turn.result.evidence.trim()}
                          </p>
                        )}
                      </div>
                      <div className="hidden w-[7.75rem] shrink-0 self-center text-center sm:flex sm:justify-center pl:w-[6.5rem]">{advanceControls}</div>
                    </div>
                  </div>
                )}
                {waitingForLoad && (
                  <p role="status" className="pt-1.5 text-[11px] font-black text-[#78350f]">
                    仲間の準備を待っています…（{turn.loadedUids?.length ?? 0}/{members.length}人）
                  </p>
                )}
                {!revealed && ownChoice !== null && (
                  <p className="pt-1.5 text-[11px] font-black text-[#78350f]">回答を受け付けました。ほかの参加者を待っています。</p>
                )}
              </div>

              {/* 選択肢グリッド（PC は縦1列） */}
              <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5 two:min-h-0 two:flex-1 two:auto-rows-fr two:grid-cols-1 two:gap-2 pl:gap-1 xl:gap-3">
                {question.choices.map((choice, idx) => {
                  const style = ELEMENT_STYLES[idx % ELEMENT_STYLES.length];
                  const isEliminated = effects.cutIndices?.includes(idx) ?? false;
                  const selfPicked = selfPickedIndex === idx;
                  const isCorrect = idx === turn.result?.correctIndex;
                  let stateClass = idx === 3 ? `${style.bg} ${style.hover}` : `${style.bg} ${style.hover} text-white`;
                  if (isEliminated) {
                    stateClass = 'bg-slate-600 text-slate-400 opacity-45';
                  } else if (revealed) {
                    stateClass = isCorrect ? 'bg-emerald-400 text-slate-900 ring-4 ring-white'
                      : selfPicked ? 'bg-rose-700 text-rose-100 opacity-85'
                      : 'bg-slate-700 text-slate-300 opacity-65';
                  } else if (selfPicked) {
                    stateClass += ' ring-4 ring-white scale-[1.01]';
                  }
                  return (
                    <button key={idx} type="button" disabled={!canAnswer || isEliminated} onClick={() => answer(idx)}
                      className={`fit-choice arcade-btn flex items-center gap-1.5 px-2 py-1 text-left text-xs font-black sm:gap-3 sm:px-4 sm:py-2.5 sm:text-sm two:min-h-[2.5rem] two:py-1.5 pl:min-h-0 pl:gap-2 pl:px-2 pl:py-0.5 pl:text-xs pl:leading-tight xl:min-h-[3rem] xl:py-2.5 xl:text-lg ${stateClass}`}>
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg border-2 border-slate-900 bg-white text-xs font-black text-slate-900 sm:h-7 sm:w-7 sm:text-sm pl:h-5 pl:w-5 pl:text-xs">{idx + 1}</span>
                      <span className="flex-1 leading-snug">{choice}</span>
                      {selfPicked && !revealed && <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] text-white">選択中</span>}
                    </button>
                  );
                })}
              </div>

              {/* PC：アイテムを選択肢の下に3列で並べる */}
              <div className="hidden shrink-0 grid-cols-3 gap-2 pt-1 two:grid pl:gap-1.5 pl:pt-0 xl:gap-3">
                {itemIds.map((id) => renderItem(id, 'wide'))}
              </div>

              {error && <p role="alert" className="rounded-lg border-2 border-rose-500 bg-rose-950/80 px-3 py-1.5 text-xs font-bold text-rose-100">{error}</p>}
            </div>
          </>}
        </div>
      </div>
    </div>
  );
}
