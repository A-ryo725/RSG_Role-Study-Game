'use client';

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Box,
  CheckCircle2,
  Flame,
  Lightbulb,
  Scissors,
  RotateCw,
  ScrollText,
  Shield,
  Smartphone,
  Swords,
} from 'lucide-react';
import { INITIAL_PARTY_BOTS } from '@/data/mockData';
import { useAppStore } from '@/lib/appStore';
import { BOSS_THEMES, getBossAssetUrls } from '@/lib/bossAssets';
import { playBossWarningSiren, playSfx, preloadBattleSfx } from '@/lib/sound';
import { useTimerTick } from '@/lib/useTimerTick';
import { TEAM_MAX_HP, isFastAnswer, resolveTurn } from '@/lib/battle/rules';
import {
  BATTLE_PLANS,
  type EnemyState,
  applyHitToEnemy,
  createInitialEnemy,
} from '@/lib/battle/progress';
import { resolveMobForFloor } from '@/lib/battle/enemyRoster';
import { pickNextQuestion, updateMissedQueue } from '@/lib/battle/questionQueue';
import {
  isSoloRefillPending,
  waitForSoloRefillStep,
} from '@/lib/battle/soloRefillRegistry';
import {
  COMBO_BONUS_PER,
  computeAccuracy,
  computeEarnedPoints,
  computeRank,
} from '@/lib/battle/result';
import { BattleMotion, Difficulty, PlayerState, QuizQuestion, RaidRoom } from '@/types';
import { DelayedHpBar } from '@/components/battle/DelayedHpBar';
import { TeamHpGauge } from '@/components/battle/TeamHpGauge';
import { PlayerCard } from '@/components/battle/PlayerCard';
import { OnlineBattleRoom } from '@/components/battle/OnlineBattleRoom';
import { setLeaveWarning, useNavGuard } from '@/lib/leaveGuard';
import {
  DEFEAT_TITLE_SWITCH_MS,
  VictoryTitleOverlay,
  VICTORY_TITLE_SWITCH_MS,
} from '@/components/battle/VictoryTitleOverlay';
import { SlashEffect } from '@/components/battle/SlashEffect';
import { RaidStartOverlay } from '@/components/battle/RaidStartOverlay';
import { computeEnemyStageLayout, estimateTextEm } from '@/components/battle/enemyStageLayout';
import { computeRevealSpace } from '@/components/battle/revealSpace';
import { BattleBgm, ResultBgm } from '@/components/HomeBgm';
import { AnimatedEarnedPoints } from '@/components/battle/AnimatedEarnedPoints';
import {
  BOSS_WARNING_DELAY_MS,
  BOSS_WARNING_DURATION_MS,
  FloorTransitionOverlay,
  type FloorTransitionState,
  MOB_SLIDE_DURATION_MS,
} from '@/components/battle/FloorTransitionOverlay';

/** 右の列の文字を小さくして収める画面（PC。スマホ横画面は元から小さい文字なので対象外。globals.css と同じ条件） */
/** 残り時間がこの秒数を切ったらタイマー音を鳴らす */
const TIMER_TICK_FROM_SEC = 5;

const ANSWER_FIT_MEDIA = '(min-width: 1024px) and (min-height: 541px)';
/** 文字を小さくする段階の上限（それでも収まらないときだけ列の中でスクロールする） */
const ANSWER_FIT_MAX_LEVEL = 4;
import {
  DEFEAT_CHIBI_2D_AT_MS,
  DEFEAT_CHIBI_AT_MS,
  DEFEAT_CRUMBLE_AT_MS,
} from '@/components/three/defeatTiming';
import { pickMobModel } from '@/components/three/bossModels';
import { Mob2DImage } from '@/components/battle/Mob2DImage';
import { HELPER_ITEM_IMAGES, helperItemText } from '@/lib/itemImages';
import { resolveAvatar, resolveAvatarImage } from '@/lib/avatar';

const BattleDungeonScene = dynamic(
  () =>
    import('@/components/three/BattleDungeonScene').then(
      (mod) => mod.BattleDungeonScene
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#121423] text-xs font-black text-slate-300">
        3Dダンジョンを読み込み中...
      </div>
    ),
  }
);

const ELEMENT_STYLES = [
  { bg: 'bg-rose-500', hover: 'hover:bg-rose-400', label: 'A' },
  { bg: 'bg-sky-500', hover: 'hover:bg-sky-400', label: 'B' },
  { bg: 'bg-emerald-500', hover: 'hover:bg-emerald-400', label: 'C' },
  { bg: 'bg-amber-400 text-slate-900', hover: 'hover:bg-amber-300', label: 'D' },
];

// 1画面レイアウト用：固定ホームボタンの横に配置するため上部バー高さの初期値は 0
const DEFAULT_NAV_HEIGHT_PX = 0;

// バトル途中でホームへ戻るときの警告文
const LEAVE_WARNING_MESSAGE =
  '途中でやめると、このバトルの記録（獲得Pt・討伐数・復習用の問題）は残りません。ホームへ戻りますか？';
// 1人モードは解答解説の表示後、自分が「次へ」を押す（または何かキー）まで待つ（自動では進まない）
// 解説が出てすぐのキー入力（回答時の押しっぱなし等）は無視する時間
const REVEAL_READY_GUARD_MS = 800;
// ダメージ表示を消すまでの時間
const DAMAGE_POPUP_MS = 1700;
// ボス撃破から最後の問題の解説を出すまでの時間
// 3D表示はボクセル崩壊→ゆるキャラ登場の演出（約3.5秒）を見せるため長めに待つ
const DEFEAT_TO_RESULT_MS = 1900;
const DEFEAT_TO_RESULT_3D_MS = 3800;

// NPC仲間が正解する確率（難易度ごと）。hard は全問不正解だと落単まで届く強さ
const NPC_ACCURACY: Record<Difficulty, number> = { easy: 0.7, normal: 0.6, hard: 0.5 };
// NPC仲間の回答時間は制限時間のこの割合の範囲に散らす
const NPC_ANSWER_MIN_RATIO = 0.2;
const NPC_ANSWER_MAX_RATIO = 0.8;

// NPCの回答時間（秒）を範囲内からランダムに決める。minSec より早くはしない
function pickNpcAnswerSec(timeLimitSec: number, minSec = 0): number {
  const lo = Math.min(timeLimitSec, Math.max(timeLimitSec * NPC_ANSWER_MIN_RATIO, minSec));
  const hi = Math.max(lo, timeLimitSec * NPC_ANSWER_MAX_RATIO);
  return Number((lo + Math.random() * (hi - lo)).toFixed(1));
}

// NPCが不正解にするときの選択肢（何人目でも正解と重ならないようにずらす）
function pickWrongChoice(correctIndex: number, choiceCount: number, offset: number): number {
  return (correctIndex + 1 + (offset % (choiceCount - 1))) % choiceCount;
}

// 問題文中の否定語・注意語を赤下線で自動強調するコンポーネント
function HighlightedPrompt({ text }: { text: string }) {
  const parts = text.split(/(正しくないもの|含まれない|誤り|起きない|共有されない|適していない|ないもの|ない)/g);
  return (
    <span>
      {parts.map((part, idx) =>
        /^(正しくないもの|含まれない|誤り|起きない|共有されない|適していない|ないもの|ない)$/.test(part) ? (
          <span
            key={idx}
            className="mx-0.5 rounded bg-rose-100 px-1 font-black text-rose-700 underline decoration-rose-600 decoration-2 underline-offset-2"
          >
            {part}
          </span>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </span>
  );
}

// 親コンポーネントを再レンダリングさせずに滑らかに縮む独立タイマーバー
const BattleTimerBar = React.memo(function BattleTimerBar({
  durationSec,
  resetKey,
  active,
  onTimeout,
  tickSound = false,
  hideRowOnMobile = false,
  paused = false,
  children,
}: {
  durationSec: number;
  resetKey: number;
  active: boolean;
  onTimeout: () => void;
  /** 残り時間が少ないときにタイマー音を鳴らすか（音OFF・自分が回答済みなら false） */
  tickSound?: boolean;
  // スマホで解説を出している間は、止まっているタイマーバー・使えないアイテム行・残り時間を隠して解説と選択肢を画面内に収める
  hideRowOnMobile?: boolean;
  /** true の間は残り時間を減らさない（「途中でやめますか？」の確認画面を出している間） */
  paused?: boolean;
  children?: React.ReactNode;
}) {
  const [timeLeft, setTimeLeft] = useState<number>(durationSec);
  const firedRef = useRef(false);
  // この問題で経過した秒数（止めていた時間は数えない）
  const elapsedSecRef = useRef(0);
  const onTimeoutRef = useRef(onTimeout);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  // 新しい問題（または回答開始）で残り時間を戻す
  useEffect(() => {
    firedRef.current = false;
    elapsedSecRef.current = 0;
    setTimeLeft(durationSec);
  }, [durationSec, resetKey, active]);

  useEffect(() => {
    if (!active || paused) return;

    let last = performance.now();
    const interval = setInterval(() => {
      const now = performance.now();
      elapsedSecRef.current += (now - last) / 1000;
      last = now;
      const remaining = Math.max(0, Number((durationSec - elapsedSecRef.current).toFixed(1)));
      setTimeLeft(remaining);
      if (remaining <= 0 && !firedRef.current) {
        firedRef.current = true;
        clearInterval(interval);
        onTimeoutRef.current();
      }
    }, 100);

    return () => clearInterval(interval);
  }, [durationSec, resetKey, active, paused]);

  // 残り5秒を切ったらタイマー音をループで鳴らす（回答・時間切れ・解説で止まる）
  useTimerTick(tickSound && active && !paused && timeLeft > 0 && timeLeft < TIMER_TICK_FROM_SEC);

  const ratio = Math.max(0, Math.min(1, timeLeft / durationSec));
  const barColor =
    ratio > 0.5 ? 'bg-emerald-400' : ratio > 0.25 ? 'bg-amber-400' : 'bg-rose-500';

  return (
    <>
      <div
        className={`h-3 w-full overflow-hidden border-b-2 border-slate-900 bg-slate-900 ${
          hideRowOnMobile ? 'hidden sm:block' : ''
        }`}
      >
        <div
          className={`h-full w-full transition-transform duration-100 ease-linear ${barColor}`}
          style={{ transform: `scaleX(${ratio})`, transformOrigin: 'left center' }}
        />
      </div>

      <div
        className={`items-center justify-between gap-1.5 px-2 pt-2 sm:flex sm:gap-2 sm:px-5 sm:pt-2.5 pl:px-2 pl:pt-1 ${
          hideRowOnMobile ? 'hidden' : 'flex'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2 pl:flex-nowrap pl:gap-1">{children}</div>
        <div className="shrink-0 rounded-lg border-2 border-slate-900 bg-white px-1.5 py-1 font-mono text-xs font-black text-slate-900 sm:px-3">
          <span className="hidden sm:inline pl:hidden">残り </span>
          {timeLeft.toFixed(1)} 秒
        </div>
      </div>
    </>
  );
});

export default function BattleRoomPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params?.roomId || '';
  const { getRoomById } = useAppStore();

  const room = useMemo(
    () => (roomId ? getRoomById(roomId) : null),
    [getRoomById, roomId]
  );

  if (/^[a-f0-9]{32}$/.test(roomId)) return <OnlineBattleRoom roomId={roomId} />;

  if (!room || room.questions.length === 0) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 pb-10 pt-14">
        <Image
          src="/images/bg-raid-gate.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          quality={78}
          className="pointer-events-none select-none object-cover"
        />
        <div className="pointer-events-none absolute inset-0 bg-slate-950/65" />
        <div className="rpg-wood-panel relative z-10 w-full max-w-lg p-5">
          <div className="rpg-parchment space-y-4 p-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#5c3a21] bg-amber-100 text-[#5c3a21]">
              <ScrollText className="h-8 w-8" />
            </div>
            <h1 className="text-xl font-black text-[#2d1807]">
              レイドルームが見つかりません
            </h1>
            <p className="text-xs font-bold leading-relaxed text-[#5c3a21]">
              まだクイズが作成されていないか、別タブ／再読み込みでセッションが終了しています。レイド準備画面から資料を添付してボスを召喚してください。
            </p>
            <Link
              href="/raid"
              className="rpg-btn-crimson inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-black"
            >
              <Swords className="h-4 w-4 text-amber-200" />
              レイド準備へ戻る
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <BattleRoomArena room={room} />;
}

function BattleRoomArena({ room }: { room: RaidRoom }) {
  const {
    profile,
    helperItems,
    consumeHelperItem,
    recordBattleOutcome,
    soundEnabled,
  } = useAppStore();

  // バトルの階層設定（難易度ごとの雑魚の数・体力）
  const plan = BATTLE_PLANS[room.difficulty];
  const npcAccuracy = NPC_ACCURACY[room.difficulty] ?? NPC_ACCURACY.normal;

  // room.questions はバトル中に増えることがあるので、次の問題を選ぶときは常に最新を参照する
  const questionPoolRef = useRef<QuizQuestion[]>(room.questions);
  questionPoolRef.current = room.questions;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [phase, setPhase] = useState<'answering' | 'reveal' | 'finalReveal' | 'result'>(
    'answering'
  );
  const [enemy, setEnemy] = useState<EnemyState>(() => createInitialEnemy(plan));
  const [currentQuestion, setCurrentQuestion] = useState<QuizQuestion>(
    () =>
      pickNextQuestion({
        pool: room.questions,
        askedIds: new Set<string>(),
        missedQueue: [],
        wantStage: 'mob',
        turn: 0,
      }).question
  );
  // 今の問題が「間違えた問題の再出題」かどうか
  const [currentFromMissed, setCurrentFromMissed] = useState(false);
  const [askedIds, setAskedIds] = useState<Set<string>>(
    () => new Set<string>([currentQuestion.id])
  );
  const [missedQueue, setMissedQueue] = useState<string[]>([]);
  // 何問目か（0始まり）。タイマーのリセットキーにも使う
  const [turn, setTurn] = useState(0);
  // 実際に答え合わせまで進んだ問題数（正答率の分母）
  const [askedCount, setAskedCount] = useState(0);
  const [teamHp, setTeamHp] = useState<number>(TEAM_MAX_HP);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [outcome, setOutcome] = useState<'victory' | 'defeat' | null>(null);
  // ボス撃破演出中（解説前）。この間のキー入力は何もしない
  const [bossDefeatPending, setBossDefeatPending] = useState(false);
  // 勝利／敗北タイトル演出（開始時刻は performance.now()）。バトル画面→リザルト画面をまたいで表示する
  const [titleFx, setTitleFx] = useState<{ variant: 'victory' | 'defeat'; startAt: number } | null>(
    null
  );
  const [motion, setMotion] = useState<BattleMotion>('idle');
  const [renderMode, setRenderMode] = useState<'ui' | '3d'>('3d');
  const [purifiedUi, setPurifiedUi] = useState(false);
  // レイド開始演出（メンバー集合 → RAID START）の再生キー。null で非表示。再生中はタイマー・回答を止める
  const [raidIntroKey, setRaidIntroKey] = useState<number | null>(0);
  const raidIntro = raidIntroKey !== null;
  // ボス出現時の WARNING 演出（値は再生のたびに変わるキー。null で非表示）
  const [bossWarningKey, setBossWarningKey] = useState<number | null>(null);
  // ボス出現演出（NEXT FLOOR › BOSS → WARNING）の再生中か。再生中はタイマー・回答・アイテムを止める
  const [bossIntro, setBossIntro] = useState(false);
  // 開始演出・ボス出現演出の再生中は操作を受け付けない
  const inputLocked = raidIntro || bossIntro;
  // 階層移動演出（雑魚→雑魚はスライド、雑魚→ボスはボス扉）
  const [floorTransition, setFloorTransition] = useState<FloorTransitionState | null>(null);
  // 攻撃が当たった（白い斬撃）・味方の被ダメージ（中央に赤い -N）・回復（緑の +N）
  const [damagePopup, setDamagePopup] = useState<{
    enemyHit: boolean;
    teamDamage: number;
    heal: number;
  } | null>(null);

  const [wrongQuestions, setWrongQuestions] = useState<QuizQuestion[]>([]);
  const [correctCount, setCorrectCount] = useState(0);

  // 解答解説後の「次へ」待ち：押した人のID、次の問題へ進む処理
  const [readyIds, setReadyIds] = useState<string[]>([]);
  const advanceRef = useRef<(() => void) | null>(null);
  const revealStartRef = useRef<number>(0);
  const revealTokenRef = useRef<number>(0);
  // 同じ問題で答え合わせを2回しないための印（時間切れと回答が重なったとき用）
  const revealedTurnRef = useRef<number>(-1);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // 鳴っている警報サイレンを止める関数（やり直し・画面を離れるときに止める）
  const stopSirenRef = useRef<() => void>(() => {});

  // お助けアイテム使用状態
  const [eliminatedChoices, setEliminatedChoices] = useState<number[]>([]);
  const [activeHint, setActiveHint] = useState<string | null>(null);
  const [shieldActive, setShieldActive] = useState<boolean>(false);

  // 自分の札はホームの設定で選んだアイコンを使う
  const selfAvatar = resolveAvatar(profile.avatarEmoji, profile.avatarColor);
  const selfAvatarImage = resolveAvatarImage(profile.avatarImage) ?? undefined;
  const [players, setPlayers] = useState<PlayerState[]>(() => [
    {
      id: profile.uid,
      name: profile.nickname,
      avatarEmoji: 'crest',
      avatarColor: selfAvatar.color.to,
      avatarImage: selfAvatarImage,
      isSelf: true,
      answeredIndex: null,
      answerTimeSec: null,
      lastStamp: null,
      score: 0,
      combo: 0,
    },
    ...INITIAL_PARTY_BOTS.map((bot) => ({ ...bot, isSelf: false })),
  ]);

  const outcomeSavedRef = useRef(false);
  const questionStartRef = useRef<number>(Date.now());
  // 確認画面で止めていた合計時間と、止めはじめた時刻（回答秒数・NPCの回答時刻から除く）
  const pausedMsRef = useRef(0);
  const pauseStartRef = useRef<number | null>(null);
  // NPC仲間の回答予定（何問目の、何秒後に答えるか）。止めて再開しても同じ予定のまま続ける
  const npcPlanRef = useRef<{ turn: number; answerSecs: number[] } | null>(null);
  // 左上「ホーム」の確認画面を出している間はタイマー・NPCの回答を止める
  const { leaveDialogOpen: battlePaused } = useNavGuard();
  const playersRef = useRef<PlayerState[]>(players);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  // 画面を離れたら撃破演出などのタイマーを止める
  useEffect(() => {
    const timers = timersRef.current;
    const stopSiren = stopSirenRef;
    return () => {
      timers.forEach(clearTimeout);
      stopSiren.current();
    };
  }, []);

  // ナビバーの実高さ（存在しない場合は 0）を測り、バトル画面を残りの高さに収める
  const [navHeight, setNavHeight] = useState<number>(DEFAULT_NAV_HEIGHT_PX);
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) {
      setNavHeight(0);
      return;
    }
    const update = () => setNavHeight(header.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // バトルステージ（敵が映るエリア）の大きさと、上部の左右のタグが占める範囲を測る。
  // 敵の名前・体力バー・斬撃・2Dの画像の位置と、名前をタグにかからない幅にするのに使う
  const [stageSize, setStageSize] = useState<{
    height: number;
    width: number;
    isSm: boolean;
    hudSide: number;
    hudBottom: number;
  } | null>(null);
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
        hudSide: Math.ceil(
          Math.max(left ? left.right - st.left : 0, right ? st.right - right.left : 0)
        ),
        hudBottom: Math.ceil(
          Math.max(left ? left.bottom - st.top : 0, right ? right.bottom - st.top : 0)
        ),
      };
      setStageSize((prev) =>
        prev &&
        prev.height === next.height &&
        prev.width === next.width &&
        prev.isSm === next.isSm &&
        prev.hudSide === next.hudSide &&
        prev.hudBottom === next.hudBottom
          ? prev
          : next
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    // タグの幅はコンボ数や表示切替の文言で変わる
    el.querySelectorAll('[data-hud-left], [data-hud-right]').forEach((hud) =>
      observer.observe(hud)
    );
    stageObserverRef.current = observer;
  }, []);

  // 回答中と解説中で問題パネルの高さをそろえ、ステージ（敵が映るエリア）の高さを変えない。
  // 解説の枠（回答中は見えない形でレイアウトの外に置く）と、スマホで解説中に隠すタイマー行を測る
  const [revealSlotHeight, setRevealSlotHeight] = useState(0);
  const [answeringOnlyHeight, setAnsweringOnlyHeight] = useState(0);
  const revealSlotElRef = useRef<HTMLDivElement | null>(null);
  const timerRowsElRef = useRef<HTMLDivElement | null>(null);
  const phaseRef = useRef(phase);
  const measureRevealSpace = useCallback(() => {
    const slot = revealSlotElRef.current;
    if (slot) {
      const h = slot.getBoundingClientRect().height;
      setRevealSlotHeight((prev) => (prev === h ? prev : h));
    }
    const rows = timerRowsElRef.current;
    if (!rows) return;
    // PC はタイマー行を解説中も出すので 0。スマホは回答中（行が見えているとき）に測る
    if (window.matchMedia('(min-width: 640px)').matches) {
      setAnsweringOnlyHeight(0);
    } else if (phaseRef.current === 'answering') {
      const h = rows.getBoundingClientRect().height;
      setAnsweringOnlyHeight((prev) => (prev === h ? prev : h));
    }
  }, []);
  const revealSpaceObserverRef = useRef<ResizeObserver | null>(null);
  const observeRevealSpace = useCallback(
    (ref: React.MutableRefObject<HTMLDivElement | null>) => (el: HTMLDivElement | null) => {
      if (ref.current) revealSpaceObserverRef.current?.unobserve(ref.current);
      ref.current = el;
      if (!el) return;
      if (!revealSpaceObserverRef.current) {
        revealSpaceObserverRef.current = new ResizeObserver(measureRevealSpace);
      }
      revealSpaceObserverRef.current.observe(el);
    },
    [measureRevealSpace]
  );
  const revealSlotRef = useMemo(() => observeRevealSpace(revealSlotElRef), [observeRevealSpace]);
  const timerRowsRef = useMemo(() => observeRevealSpace(timerRowsElRef), [observeRevealSpace]);
  useEffect(() => () => revealSpaceObserverRef.current?.disconnect(), []);
  // 問題・段階が変わったら描画の前に測り直す（1フレームでも高さがずれないように）
  useLayoutEffect(() => {
    phaseRef.current = phase;
    measureRevealSpace();
  });

  // PC：問題文・解説・選択肢が長くて右の列に収まらないときは、文字を段階的に小さくしてスクロールを出さない。
  // 問題が変わるか画面の大きさが変わったら、いちばん大きい文字から測り直す
  const answerColRef = useRef<HTMLDivElement | null>(null);
  const [fitResizeTick, setFitResizeTick] = useState(0);
  const [fitState, setFitState] = useState({ key: '', level: 0 });
  const fitKey = `${turn}-${fitResizeTick}`;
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
    if (el.scrollHeight > el.clientHeight + 1) {
      setFitState({ key: fitKey, level: fitLevel + 1 });
    }
  }, [fitKey, fitLevel, phase, activeHint, revealSlotHeight, answeringOnlyHeight]);

  // 敵に攻撃したときの効果音を先に読み込んでおく
  useEffect(() => {
    preloadBattleSfx();
  }, []);

  // プロフィール名変更の反映
  useEffect(() => {
    setPlayers((prev) =>
      prev.map((p) => (p.isSelf ? { ...p, name: profile.nickname } : p))
    );
  }, [profile.nickname]);

  // ゆるキャラが出てくる時刻に「浄化後」の表示へ切り替える（隠していたUIもここで戻る）
  // 3D は崩壊演出のあと（GlbOrFallback と同じ時刻）、2D は画像を切り替える時刻
  useEffect(() => {
    if (motion === 'defeat') {
      const t = setTimeout(
        () => setPurifiedUi(true),
        renderMode === '3d' ? DEFEAT_CHIBI_AT_MS : DEFEAT_CHIBI_2D_AT_MS
      );
      return () => clearTimeout(t);
    }
    setPurifiedUi(false);
  }, [motion, renderMode]);

  // 確認画面で止めていた時間を数える
  useEffect(() => {
    if (battlePaused) {
      pauseStartRef.current = Date.now();
      return;
    }
    if (pauseStartRef.current !== null) {
      pausedMsRef.current += Date.now() - pauseStartRef.current;
      pauseStartRef.current = null;
    }
  }, [battlePaused]);

  // 回答フェーズのNPCボット回答シミュレーション
  useEffect(() => {
    if (phase !== 'answering' || inputLocked || battlePaused) return;

    // 問題が変わったときだけ、時計・アイテム表示・NPCの回答予定を作り直す（再開時は続きから）
    if (npcPlanRef.current?.turn !== turn) {
      questionStartRef.current = Date.now();
      pausedMsRef.current = 0;
      setEliminatedChoices([]);
      setActiveHint(null);
      npcPlanRef.current = {
        turn,
        answerSecs: INITIAL_PARTY_BOTS.map(() => pickNpcAnswerSec(room.timeLimitSec)),
      };
    }
    const plan = npcPlanRef.current;
    const elapsedSec = (Date.now() - questionStartRef.current - pausedMsRef.current) / 1000;

    // NPC仲間が順番に回答するシミュレーション
    const botTimers = INITIAL_PARTY_BOTS.map((bot, idx) => {
      const answerSec = plan.answerSecs[idx];
      return setTimeout(() => {
        setPlayers((prev) =>
          prev.map((p) => {
            if (p.id !== bot.id || p.answeredIndex !== null) return p;
            const willBeCorrect = Math.random() < npcAccuracy;
            const choiceCount = currentQuestion.choices.length;
            let picked = currentQuestion.correctIndex;
            if (!willBeCorrect) {
              picked = pickWrongChoice(currentQuestion.correctIndex, choiceCount, idx);
            }
            return {
              ...p,
              answeredIndex: picked,
              answerTimeSec: answerSec,
            };
          })
        );
      }, Math.max(0, answerSec - elapsedSec) * 1000);
    });

    return () => {
      botTimers.forEach(clearTimeout);
    };
  }, [phase, turn, room.timeLimitSec, currentQuestion, npcAccuracy, inputLocked, battlePaused]);

  // 「次へ」を押した人を記録する
  const markReady = useCallback((playerId: string) => {
    setReadyIds((prev) => (prev.includes(playerId) ? prev : [...prev, playerId]));
  }, []);

  // 回答公開処理（全員揃うか時間切れで自動発動）
  const triggerReveal = useCallback(
    (snapshotPlayers: PlayerState[]) => {
      if (phase !== 'answering') return;
      if (revealedTurnRef.current === turn) return;
      revealedTurnRef.current = turn;
      setPhase('reveal');

      const isCorrect = (p: PlayerState) => p.answeredIndex === currentQuestion.correctIndex;
      const selfPlayer = snapshotPlayers.find((p) => p.isSelf);
      const selfCorrect = !!selfPlayer && isCorrect(selfPlayer);
      const correctPlayers = snapshotPlayers.filter(isCorrect);
      const anyFastCorrect = correctPlayers.some(
        (p) => p.answerTimeSec !== null && isFastAnswer(p.answerTimeSec, room.timeLimitSec)
      );

      const turnResult = resolveTurn({
        playerCount: snapshotPlayers.length,
        correctCount: correctPlayers.length,
        anyFastCorrect,
        shieldActive,
        teamHp,
      });

      // 攻撃成立なら敵の体力を1減らす（ボス撃破後は二度と減らさない）
      const bossAlreadyDefeated = enemy.kind === 'boss' && enemy.hp <= 0;
      const hitResult =
        turnResult.attackHit && !bossAlreadyDefeated ? applyHitToEnemy(enemy, plan) : null;
      const mobDefeated = !!hitResult?.mobDefeated;
      const bossDefeated = !!hitResult?.bossDefeated;
      // 撃破したターンは倒れた敵を表示したまま、次へ進むときに入れ替える
      const nextEnemy = hitResult ? hitResult.enemy : enemy;
      if (hitResult) {
        setEnemy(mobDefeated ? { ...enemy, hp: 0 } : hitResult.enemy);
      }

      setAskedCount((c) => c + 1);
      const nextCombo = selfCorrect ? combo + 1 : 0;
      setCombo(nextCombo);
      setMaxCombo((m) => Math.max(m, nextCombo));
      if (selfCorrect) {
        setCorrectCount((c) => c + 1);
      } else {
        setWrongQuestions((prev) =>
          prev.some((q) => q.id === currentQuestion.id) ? prev : [...prev, currentQuestion]
        );
      }

      // 自分が不正解、または攻撃が通らなかった問題は、あとで再出題する候補にする
      const nextMissedQueue = updateMissedQueue(missedQueue, currentQuestion.id, {
        missed: !selfCorrect || !turnResult.attackHit,
        fromMissed: currentFromMissed,
      });
      setMissedQueue(nextMissedQueue);

      setTeamHp(turnResult.nextTeamHp);
      // シールドは被ダメージを受けたターンで消費する
      if (shieldActive && turnResult.teamDamage > 0) setShieldActive(false);

      playSfx(selfCorrect ? 'quizCorrect' : 'quizWrong', soundEnabled);
      if (turnResult.attackHit) {
        setTimeout(() => playSfx('hit', soundEnabled), 140);
      }
      if (turnResult.teamDamage > 0) {
        // 敵への攻撃と同じ問題で受けたときは、斬る音のあとに鳴らす
        setTimeout(() => playSfx('damage', soundEnabled), turnResult.attackHit ? 420 : 140);
      }
      if (turnResult.heal > 0) {
        setTimeout(() => playSfx('heal', soundEnabled), 320);
      }
      setMotion(
        mobDefeated || bossDefeated ? 'defeat' : turnResult.attackHit ? 'hit' : 'attack'
      );
      setDamagePopup({
        enemyHit: turnResult.attackHit,
        teamDamage: turnResult.teamDamage,
        heal: turnResult.heal,
      });
      setTimeout(() => setDamagePopup(null), DAMAGE_POPUP_MS);

      setPlayers((prev) =>
        prev.map((p) => {
          const ok = isCorrect(p);
          return {
            ...p,
            combo: ok ? p.combo + 1 : 0,
            score: ok ? p.score + 250 : p.score,
          };
        })
      );

      revealTokenRef.current += 1;
      revealStartRef.current = Date.now();
      setReadyIds([]);

      // ボス撃破：次へ待ちをせず、撃破演出 → 最後の問題の解説（何かキーでリザルト）
      if (bossDefeated) {
        advanceRef.current = null;
        setBossDefeatPending(true);
        playSfx('defeat', soundEnabled);
        // ボスが崩壊する瞬間に崩壊効果音を鳴らす（3D は DEFEAT_CRUMBLE_AT_MS 後）
        const crumbleTimer = setTimeout(
          () => playSfx('bossCrumble', soundEnabled),
          renderMode === '3d' ? DEFEAT_CRUMBLE_AT_MS : DEFEAT_CHIBI_2D_AT_MS
        );
        timersRef.current.push(crumbleTimer);
        const t = setTimeout(
          () => {
            setBossDefeatPending(false);
            revealStartRef.current = Date.now();
            setPhase('finalReveal');
          },
          renderMode === '3d' ? DEFEAT_TO_RESULT_3D_MS : DEFEAT_TO_RESULT_MS
        );
        timersRef.current.push(t);
        return;
      }

      advanceRef.current = () => {
        setDamagePopup(null);
        // 味方HPが0になったら敗北
        if (turnResult.teamDefeated) {
          // 敗北タイトルを全画面に重ね、文字が崩れはじめたところでリザルト画面へ切り替える
          setTitleFx({ variant: 'defeat', startAt: performance.now() });
          timersRef.current.push(
            setTimeout(() => {
              setOutcome('defeat');
              setPhase('result');
            }, DEFEAT_TITLE_SWITCH_MS)
          );
          return;
        }

        const proceedNextQuestion = () => {
          setMotion('idle');
          const nextTurn = turn + 1;
          if (mobDefeated) {
            setEnemy(nextEnemy);
            // 階層移動は「NEXT FLOOR › B2F」のスライド演出。次がボスのときは「NEXT FLOOR › BOSS」を出し、
            // 同時に WARNING 演出と警報サイレンを出す（サイレンは WARNING の終わりでフェードして消える）
            const toBoss = nextEnemy.kind === 'boss';
            playSfx('floorSlide', soundEnabled);
            setFloorTransition({
              key: nextTurn,
              kind: 'mob-slide',
              floorLabel: toBoss ? 'BOSS' : `B${nextEnemy.floor}F`,
            });
            timersRef.current.push(
              setTimeout(() => setFloorTransition(null), MOB_SLIDE_DURATION_MS)
            );
            if (toBoss) {
              setBossIntro(true);
              timersRef.current.push(
                setTimeout(() => {
                  stopSirenRef.current();
                  stopSirenRef.current = playBossWarningSiren(
                    soundEnabled,
                    BOSS_WARNING_DURATION_MS
                  );
                  setBossWarningKey(nextTurn);
                }, BOSS_WARNING_DELAY_MS),
                setTimeout(() => {
                  setBossWarningKey(null);
                  setBossIntro(false);
                }, BOSS_WARNING_DELAY_MS + BOSS_WARNING_DURATION_MS)
              );
            }
          }

          const picked = pickNextQuestion({
            pool: questionPoolRef.current,
            askedIds,
            missedQueue: nextMissedQueue,
            wantStage: nextEnemy.kind,
            turn: nextTurn,
          });
          setAskedIds((prev) => new Set(prev).add(picked.question.id));
          setCurrentQuestion(picked.question);
          setCurrentFromMissed(picked.fromMissed);
          setPlayers((prev) =>
            prev.map((p) => ({ ...p, answeredIndex: null, answerTimeSec: null }))
          );
          setTurn(nextTurn);
          setPhase('answering');
        };

        const hasReadyQuestion = () =>
          questionPoolRef.current.some(
            (q) => !askedIds.has(q.id) && q.stage === nextEnemy.kind
          );

        if (hasReadyQuestion() || !isSoloRefillPending(room.roomId)) {
          proceedNextQuestion();
          return;
        }

        // 先頭バッチを最速で解き切った直後に裏生成が未到着だった場合だけ短く待ってから次問へ進む
        const waitToken = revealTokenRef.current;
        void (async () => {
          while (
            mountedRef.current &&
            revealTokenRef.current === waitToken &&
            !hasReadyQuestion() &&
            isSoloRefillPending(room.roomId)
          ) {
            await waitForSoloRefillStep(room.roomId);
          }
          if (!mountedRef.current || revealTokenRef.current !== waitToken) return;
          proceedNextQuestion();
        })();
      };
    },
    [
      phase,
      turn,
      currentQuestion,
      currentFromMissed,
      combo,
      enemy,
      plan,
      teamHp,
      missedQueue,
      askedIds,
      room.roomId,
      room.boss.name,
      room.timeLimitSec,
      soundEnabled,
      shieldActive,
      renderMode,
      markReady,
    ]
  );

  const handleTimeout = useCallback(() => {
    triggerReveal(playersRef.current);
  }, [triggerReveal]);

  // 自分の回答ハンドラ
  const handleSelectChoice = useCallback(
    (choiceIdx: number) => {
      if (phase !== 'answering' || inputLocked) return;
      const self = players.find((p) => p.isSelf);
      if (self?.answeredIndex !== null) return;
      if (eliminatedChoices.includes(choiceIdx)) return;

      playSfx('click', soundEnabled);
      const elapsed = Number(
        ((Date.now() - questionStartRef.current - pausedMsRef.current) / 1000).toFixed(1)
      );
      const updated = players.map((p) =>
        p.isSelf
          ? {
              ...p,
              answeredIndex: choiceIdx,
              answerTimeSec: Math.min(room.timeLimitSec, Math.max(0.3, elapsed)),
            }
          : p
      );
      setPlayers(updated);

      // デモをテンポよくするため、自分が答えたら0.75秒後に未回答NPCも即回答揃えて一斉公開へ
      setTimeout(() => {
        setPlayers((latest) => {
          const filled = latest.map((p, idx) => {
            if (p.answeredIndex !== null) return p;
            const willOk = Math.random() < npcAccuracy;
            const picked = willOk
              ? currentQuestion.correctIndex
              : pickWrongChoice(currentQuestion.correctIndex, currentQuestion.choices.length, idx);
            return {
              ...p,
              answeredIndex: picked,
              // 一斉公開のため即回答させるが、記録する時間は自分より早くしない
              answerTimeSec: pickNpcAnswerSec(room.timeLimitSec, elapsed),
            };
          });
          setTimeout(() => triggerReveal(filled), 260);
          return filled;
        });
      }, 650);
    },
    [
      phase,
      inputLocked,
      players,
      eliminatedChoices,
      soundEnabled,
      room.timeLimitSec,
      currentQuestion,
      triggerReveal,
      npcAccuracy,
    ]
  );

  // 自分が「次へ」を押す（解説が出た直後の入力は無視）
  const handleSelfReady = useCallback(() => {
    if (phase !== 'reveal' || !advanceRef.current) return;
    if (Date.now() - revealStartRef.current < REVEAL_READY_GUARD_MS) return;
    const self = playersRef.current.find((p) => p.isSelf);
    if (!self || readyIds.includes(self.id)) return;
    playSfx('click', soundEnabled);
    markReady(self.id);
  }, [phase, soundEnabled, readyIds, markReady]);

  // ボス撃破後、最後の問題の解説を見てから何かキー（タップ）でリザルトへ
  const handleFinishBattle = useCallback(() => {
    if (phase !== 'finalReveal' || titleFx !== null) return;
    if (Date.now() - revealStartRef.current < REVEAL_READY_GUARD_MS) return;
    playSfx('click', soundEnabled);
    // 勝利タイトルを全画面に重ね、字がまとまったところでリザルト画面へ切り替える
    setTitleFx({ variant: 'victory', startAt: performance.now() });
    timersRef.current.push(
      setTimeout(() => {
        setOutcome('victory');
        setPhase('result');
      }, VICTORY_TITLE_SWITCH_MS)
    );
  }, [phase, soundEnabled, titleFx]);

  // 1人モード：自分が「次へ」を押したら（何かキーでも）すぐ次へ進む。時間では進まない
  useEffect(() => {
    if (phase !== 'reveal' || !advanceRef.current) return;
    const self = players.find((p) => p.isSelf);
    if (!self || !readyIds.includes(self.id)) return;
    const advance = advanceRef.current;
    advanceRef.current = null;
    advance();
  }, [phase, readyIds, players]);

  // キーボード：回答中は 1〜4 で回答、解説中は何かキーで「次へ」、撃破後の解説では何かキーでリザルト
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (phase === 'reveal') {
        // ボス撃破演出中は何もしない（handleSelfReady 側で advanceRef が無いので弾かれる）
        handleSelfReady();
        return;
      }
      if (phase === 'finalReveal') {
        handleFinishBattle();
        return;
      }
      if (phase !== 'answering') return;
      const num = Number(e.key);
      if (num >= 1 && num <= currentQuestion.choices.length) {
        handleSelectChoice(num - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    currentQuestion.choices.length,
    handleSelectChoice,
    handleSelfReady,
    handleFinishBattle,
  ]);

  // 最初からやり直す（再挑戦ボタン）
  const resetBattle = () => {
    const first = pickNextQuestion({
      pool: questionPoolRef.current,
      askedIds: new Set<string>(),
      missedQueue: [],
      wantStage: 'mob',
      turn: 0,
    });
    outcomeSavedRef.current = false;
    advanceRef.current = null;
    revealedTurnRef.current = -1;
    revealTokenRef.current += 1;
    npcPlanRef.current = null;
    setReadyIds([]);
    setEnemy(createInitialEnemy(plan));
    setCurrentQuestion(first.question);
    setCurrentFromMissed(first.fromMissed);
    setAskedIds(new Set<string>([first.question.id]));
    setMissedQueue([]);
    setTurn(0);
    setAskedCount(0);
    setOutcome(null);
    setBossDefeatPending(false);
    setTitleFx(null);
    setRaidIntroKey(Date.now());
    setPhase('answering');
    setTeamHp(TEAM_MAX_HP);
    setCombo(0);
    setMaxCombo(0);
    setCorrectCount(0);
    setWrongQuestions([]);
    setDamagePopup(null);
    setFloorTransition(null);
    setBossWarningKey(null);
    setBossIntro(false);
    stopSirenRef.current();
    setMotion('idle');
    setPlayers((prev) =>
      prev.map((p) => ({
        ...p,
        answeredIndex: null,
        answerTimeSec: null,
        score: 0,
        combo: 0,
      }))
    );
  };

  // お助けアイテム使用
  const handleUseHelper = (itemId: string) => {
    if (phase !== 'answering' || inputLocked) return;
    if (itemId === 'item-cut2') {
      if (currentQuestion.choices.length <= 2) return;
      if (!consumeHelperItem(itemId)) return;
      const wrongIndices = currentQuestion.choices
        .map((_, idx) => idx)
        .filter((idx) => idx !== currentQuestion.correctIndex);
      setEliminatedChoices(wrongIndices.slice(0, 2));
      playSfx('heal', soundEnabled);
    } else if (itemId === 'item-hint') {
      if (!consumeHelperItem(itemId)) return;
      setActiveHint(`p.${currentQuestion.pageNumber}: ${currentQuestion.shortHint}`);
      playSfx('heal', soundEnabled);
    } else if (itemId === 'item-shield') {
      if (shieldActive || !consumeHelperItem(itemId)) return;
      setShieldActive(true);
      playSfx('heal', soundEnabled);
    }
  };

  // リザルト確定計算 & ストア反映（1回のみ）
  const accuracy = computeAccuracy(correctCount, askedCount);
  const victory = outcome === 'victory';
  const rank = computeRank(victory, accuracy);
  const earnedPt = computeEarnedPoints(victory, correctCount, maxCombo);
  const comboPt = victory ? maxCombo * COMBO_BONUS_PER : 0;
  const basePt = Math.max(0, earnedPt - comboPt);

  // 1人モードのバトル中に左上の「ホーム」を押したら、記録が残らないことを警告する（リザルト画面では出さない）
  useEffect(() => {
    if (phase === 'result') {
      setLeaveWarning(null);
      return;
    }
    setLeaveWarning(LEAVE_WARNING_MESSAGE);
    return () => setLeaveWarning(null);
  }, [phase]);

  useEffect(() => {
    if (phase === 'result' && !outcomeSavedRef.current) {
      outcomeSavedRef.current = true;
      recordBattleOutcome({
        room,
        victory,
        earnedPt,
        wrongQuestions,
      });
    }
  }, [phase, recordBattleOutcome, room, victory, earnedPt, wrongQuestions]);

  // リザルト画面（RPGウッド×羊皮紙デザイン）
  if (phase === 'result') {
    const reviewList =
      wrongQuestions.length > 0
        ? wrongQuestions.slice(0, 3)
        : room.questions.slice(0, 3);
    const resultAssets = getBossAssetUrls(room.boss.style);

    return (
      <div
        data-hide-navbar="true"
        className="relative flex min-h-screen items-center overflow-hidden px-4 py-3 sm:py-4"
      >
        <ResultBgm enabled={soundEnabled} />
        {titleFx && (
          <VictoryTitleOverlay
            key={titleFx.startAt}
            variant={titleFx.variant}
            startAt={titleFx.startAt}
            onDone={() => setTitleFx(null)}
          />
        )}
        <Image
          src={resultAssets.bgDungeon}
          alt=""
          fill
          sizes="100vw"
          quality={70}
          className="pointer-events-none select-none object-cover opacity-35 blur-sm"
        />
        <div className="pointer-events-none absolute inset-0 bg-slate-950/65" />

        <div className="relative z-10 mx-auto w-full max-w-6xl">
          <div className="rpg-wood-panel overflow-hidden text-amber-50 !shadow-[inset_0_1px_0_rgba(255,240,198,0.42)]" style={{ background: '#EEDAAE' }}>
            <div
              className={`border-b-[3px] border-[#d4a64a] px-5 py-3 ${
                victory
                  ? 'bg-gradient-to-r from-[#8f1d1d] via-[#b4302b] to-[#8f1d1d] text-amber-50'
                  : 'bg-slate-900 text-rose-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-amber-200">
                    {room.lectureTitle}
                  </p>
                  <h1 className="text-xl font-black sm:text-2xl">
                    {victory
                      ? 'RAID CLEAR！'
                      : '惜敗…再履修の危機！'}
                  </h1>
                </div>
                <div className="flex h-14 w-14 flex-col items-center justify-center rounded-2xl border-[3px] border-[#f0c96d] bg-[#fbf1d8] text-[#2d1807]">
                  <span className="text-[9px] font-black leading-none">RANK</span>
                  <span className="text-2xl font-black leading-tight text-[#8f1d1d]">{rank}</span>
                </div>
              </div>
            </div>

            {/* 左：正答数・獲得Pt・牧場加入を1つの枠にまとめ、均等な高さで縦に並べて罫線で区切る／右：重要ポイント3選を横に置く */}
            <div className="grid gap-3.5 p-3.5 sm:p-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
              <div className="grid grid-rows-3 divide-y-2 divide-[#a88240]/60 border-2 border-[#a88240] bg-[#241409] px-3">
                <div className="flex flex-col justify-center px-0.5 py-3.5">
                  <div className="text-xs font-bold text-amber-200/80">
                    あなたの正答数
                  </div>
                  <div className="mt-1 text-2xl font-black text-amber-300">
                    {correctCount} / {askedCount} 問 ({accuracy}%)
                  </div>
                  <div className="mt-1 text-xs font-bold text-amber-200/80">
                    最大コンボ {maxCombo}
                  </div>
                </div>
                <div className="flex flex-col justify-center px-0.5 py-3.5">
                  <div className="text-xs font-bold text-amber-200/80">
                    獲得 単位Pt
                  </div>
                  <AnimatedEarnedPoints
                    basePt={basePt}
                    maxCombo={maxCombo}
                    bonusPt={comboPt}
                  />
                  {/* EXP・レベルはオンライン対戦だけの仕様。1人モードでは入らないことを案内する */}
                  <p className="mt-1.5 text-[11px] font-bold leading-snug text-amber-200/70">
                    ※EXP・レベルは、オンライン対戦でステージクリアすると獲得できます
                  </p>
                </div>
                <div className="flex items-center gap-3 py-3">
                  <Image
                    src={resultAssets.chibi}
                    alt="報酬キャラ"
                    width={72}
                    height={72}
                    className="h-[68px] w-[68px] shrink-0 object-contain"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-amber-200/80">
                      {victory ? '牧場加入' : '牧場加入ならず...'}
                    </div>
                    <div className="mt-0.5 text-[17px] font-black leading-snug text-sky-300">
                      {victory ? '仲間としてお迎え！' : 'リベンジで仲間入り'}
                    </div>
                  </div>
                </div>
              </div>

              {/* 3行弱点チートシート（外枠なし） */}
              <section className="flex min-w-0 flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-black text-[#2d1807]">
                      {wrongQuestions.length > 0
                        ? '弱点克服シート（間違えた問題のみ抽出）'
                        : '全問パーフェクト！試験直前の重要ポイント3選'}
                    </h2>
                  </div>

                  <div className="mt-2.5 space-y-2">
                    {reviewList.map((q) => (
                      <div
                        key={q.id}
                        className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3.5 py-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-md border border-[#5c3a21] bg-amber-100 px-2 py-0.5 text-xs font-black text-[#2d1807]">
                            該当スライド p.{q.pageNumber}
                          </span>
                          <span className="text-xs font-black text-emerald-800">
                            正解: {q.choices[q.correctIndex]}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-black text-[#2d1807]">
                          {q.prompt}
                        </p>
                        <p className="mt-0.5 text-xs font-bold text-[#5c3a21]">
                          根拠: {q.evidence}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_1.5fr_1fr]">
                  <button
                    type="button"
                    onClick={resetBattle}
                    className="flex items-center justify-center rounded-xl bg-[#d4962a] px-4 py-2.5 text-sm font-black text-[#2d1807] transition-colors hover:bg-[#c2861f]"
                  >
                    同じレイドに再挑戦
                  </button>
                  <Link
                    href="/"
                    onClick={() => playSfx('click', soundEnabled)}
                    className="flex items-center justify-center rounded-xl border border-[#a88240] bg-white px-6 py-2.5 text-sm font-black text-slate-900 transition-colors hover:bg-amber-50"
                  >
                    ホームに戻る
                  </Link>
                  <Link
                    href="/ranch"
                    onClick={() => playSfx('click', soundEnabled)}
                    className="flex items-center justify-center rounded-xl bg-[#246334] px-4 py-2.5 text-sm font-black text-white transition-colors hover:bg-[#1d5229]"
                  >
                    ボス牧場へ行く
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const selfAnswered = players.find((p) => p.isSelf)?.answeredIndex !== null;
  const theme = BOSS_THEMES[room.boss.style];
  const assets = getBossAssetUrls(room.boss.style);
  const currentMob = resolveMobForFloor(room.mobs, enemy.floor, {
    name: room.mobName,
    style: room.boss.style,
    color: room.boss.color,
    accentColor: room.boss.accentColor,
  });
  // ゆるキャラはボス撃破のときだけ（雑魚撃破では出さない）
  const showChibi = motion === 'defeat' && purifiedUi && enemy.kind === 'boss';
  const mobFading = motion === 'defeat' && enemy.kind === 'mob';
  // ボス撃破演出中や雑魚撃破後は、敵の名前と空の体力バーを消す（チームメンバーや味方体力は残す）
  const hideEnemyHud = (motion === 'defeat' && enemy.kind === 'boss' && !purifiedUi) || mobFading;
  const enemyHudHideClass = hideEnemyHud
    ? 'invisible opacity-0 transition-[opacity,visibility] duration-500 delay-200'
    : 'transition-[opacity,visibility] duration-300';
  // 雑魚は階ごとに出るモデルの名前を出す（3D・2Dとも同じ敵。2Dはモデルと同じ見た目の絵を出す）
  const mobModel = pickMobModel(room.roomId, enemy.floor);
  // ボス撃破後のゆるキャラには名前を出さない
  const enemyLabel = showChibi ? '' : enemy.kind === 'mob' ? mobModel.name : room.boss.name;
  // 敵の名前（すぐ上）・体力バー（すぐ下）・斬撃（中心）・2Dの画像の位置。ステージの高さを測れてから出す
  const stageLayout = stageSize
    ? computeEnemyStageLayout({
        stageHeight: stageSize.height,
        stageWidth: stageSize.width,
        hud: { sideWidth: stageSize.hudSide, bottom: stageSize.hudBottom },
        nameEm: estimateTextEm(enemyLabel),
        isSm: stageSize.isSm,
        mode: renderMode,
        kind: enemy.kind,
        bossStyle: room.boss.style,
        showChibi,
        // プレイヤーはステージの下の帯に並べる
        sideCards: false,
      })
    : null;
  // 答え合わせの表示（〇✕・正解の色）を出す段階か
  const isRevealed = phase === 'reveal' || phase === 'finalReveal';
  const selfId = players.find((p) => p.isSelf)?.id ?? '';
  // 正解・解説を出すか（ボス撃破のときも演出を待たずにすぐ出す。「次へ」は演出のあと）
  const showRevealPanel = isRevealed;
  // 回答中と解説中で問題パネル（＝ステージ）の高さをそろえる余白
  const revealSpace = computeRevealSpace({ revealSlotHeight, answeringOnlyHeight });
  // 「次へ」ボタン（自分が押すか何かキーで次へ。時間では進まない）。最後の問題はリザルトへ
  const advanceControls = bossDefeatPending ? null : phase === 'finalReveal' ? (
      <div className="flex items-center gap-2 sm:flex-col sm:gap-0.5">
        <button
          type="button"
          onClick={handleFinishBattle}
          title="何かキーを押してもリザルトへ進めます"
          className="rpg-btn-gold px-4 py-1 text-xs font-black sm:py-1.5 !shadow-none !transform-none"
        >
          次へ
        </button>
        <span className="whitespace-nowrap text-[10px] font-bold text-[#78350f]">
          又はキーを押す
        </span>
      </div>
    ) : !readyIds.includes(selfId) ? (
      <div className="flex items-center gap-2 sm:flex-col sm:gap-0.5">
        <button
          type="button"
          onClick={handleSelfReady}
          title="何かキーを押しても次へ進めます"
          className="rpg-btn-gold px-4 py-1 text-xs font-black sm:py-1.5 !shadow-none !transform-none"
        >
          次へ
        </button>
        <span className="whitespace-nowrap text-[10px] font-bold text-[#78350f]">
          又はキーを押す
        </span>
      </div>
    ) : null;

  // アイテムボタン。compact：タイマー行の小さいボタン（スマホ〜タブレット）、
  // wide：PC の問題パネル下に3列で並べる大きいボタン（アイコン＋名前の下に残数）
  const renderHelperItem = (item: (typeof helperItems)[number], variant: 'compact' | 'wide') => {
    const Icon =
      item.id === 'item-cut2' ? Scissors : item.id === 'item-hint' ? Lightbulb : Shield;
    const disabled =
      phase !== 'answering' ||
      inputLocked ||
      item.owned <= 0 ||
      (item.id === 'item-cut2' && currentQuestion.choices.length <= 2) ||
      (item.id === 'item-shield' && shieldActive);
    const { name } = helperItemText(item);
    // アイテムの絵（交換所と同じ鋏・虫眼鏡・盾）。絵が無いアイテムは線のアイコン
    const imageSrc = HELPER_ITEM_IMAGES[item.id];
    const icon = (sizeClass: string) =>
      imageSrc ? (
        <Image
          src={imageSrc}
          alt=""
          width={48}
          height={48}
          className={`${sizeClass} shrink-0 object-contain drop-shadow-[0_1px_1px_rgb(0_0_0/30%)]`}
        />
      ) : (
        <Icon className={`${sizeClass} shrink-0`} />
      );
    if (variant === 'wide') {
      return (
        <button
          key={item.id}
          type="button"
          disabled={disabled}
          onClick={() => handleUseHelper(item.id)}
          title={name}
          // 名前（最長「スライド索引ルーペ」）が入りきるよう、絵は小さめ・文字は幅に合わせて段階的に大きくする
          className="flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-slate-900 bg-slate-100 px-1 py-1.5 text-[11px] font-black text-slate-900 shadow-[0_3px_0_#0f172a] hover:bg-amber-200 disabled:opacity-45 pl:flex-row pl:gap-1 pl:rounded-lg pl:py-0.5 pl:text-[10px] pl:shadow-[0_2px_0_#0f172a] xl:px-1.5 xl:text-[13px] 2xl:text-sm"
        >
          <span className="flex min-w-0 max-w-full items-center gap-1">
            {icon('h-5 w-5 pl:h-4 pl:w-4 xl:h-6 xl:w-6')}
            <span className="truncate">{name}</span>
          </span>
          <span className="shrink-0 rounded bg-slate-900 px-2 text-xs text-white pl:px-1 pl:text-[10px]">
            残 {item.owned}
          </span>
        </button>
      );
    }
    return (
      <button
        key={item.id}
        type="button"
        disabled={disabled}
        onClick={() => handleUseHelper(item.id)}
        title={name}
        className="flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-slate-100 px-1 py-1 text-[11px] font-black text-slate-900 hover:bg-amber-200 disabled:opacity-45 max-sm:gap-0.5 max-sm:px-0.5 sm:px-2.5 pl:gap-0.5 pl:px-1 pl:py-0"
      >
        {icon('h-4 w-4 sm:h-5 sm:w-5 pl:h-4 pl:w-4')}
        <span className="rounded bg-slate-900 px-1 text-[10px] text-white">×{item.owned}</span>
      </button>
    );
  };

  return (
    <div
      className="relative flex flex-col overflow-y-auto overflow-x-hidden p-2 sm:p-3 pl:p-1"
      style={{ height: `calc(100dvh - ${navHeight}px)` }}
    >
      {titleFx && (
        <VictoryTitleOverlay
          key={titleFx.startAt}
          variant={titleFx.variant}
          startAt={titleFx.startAt}
          onDone={() => setTitleFx(null)}
        />
      )}
      {/* レイド開始：メンバーが上下交互に集まり、敵ステージとクイズ欄にまたがる画面中央に RAID START */}
      {raidIntroKey !== null && (
        <RaidStartOverlay
          key={raidIntroKey}
          members={players}
          topPx={navHeight}
          onDone={() => setRaidIntroKey(null)}
        />
      )}
      {/* クイズ中はバトルBGMをループで流す（解説中は小さくし、ボス撃破の発光開始で止める） */}
      <BattleBgm
        enabled={soundEnabled && !(enemy.kind === 'boss' && (motion === 'defeat' || enemy.hp <= 0))}
        quiet={isRevealed}
      />
      {/* スマホの縦画面ではバトル画面を出さず、横向きにしてもらう（縦画面用のUIは作らない） */}
      <div
        className="fixed inset-0 z-[60] hidden flex-col items-center justify-center gap-4 bg-[#140c06] px-8 text-center text-amber-50 pp:flex"
        role="alert"
      >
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
      <Image
        src={assets.bgDungeon}
        alt=""
        fill
        sizes="100vw"
        quality={65}
        className="pointer-events-none select-none object-cover opacity-35 blur-sm"
      />
      <div className="pointer-events-none absolute inset-0 bg-slate-950/65" />

      {/* スマホ・タブレットは縦積み（ステージ→味方HP→問題）。PC（lg 以上）は左にステージ＋味方HP、右に問題パネルの2カラム */}
      <div className="rpg-wood-panel relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[#1b120b] two:max-w-7xl two:flex-row two:overflow-hidden">
        {/* 左カラム（PC）：ステージと味方HP */}
        <div className="flex min-h-0 flex-1 flex-col two:min-w-0">
        {/* ============================= */}
        {/* 上層：軽量2.5Dバトルステージ（3Dへ切替可）＋パズドラ風HUD */}
        {/* ============================= */}
        <div
          ref={stageRef}
          className={`relative min-h-[64px] w-full flex-1 overflow-hidden sm:min-h-[80px] ${
            motion === 'hit' && renderMode === 'ui' ? 'animate-shake-hit' : ''
          }`}
          // 左右のプレイヤー表示がタグの下に収まる高さは残す（足りなければパネルごとスクロール）
          style={stageLayout ? { minHeight: stageLayout.minStageHeight } : undefined}
        >
          {renderMode === '3d' ? (
            <BattleDungeonScene
              enemyKey={`${enemy.kind}-${enemy.floor}`}
              stage={enemy.kind}
              mobModel={mobModel}
              bossStyle={room.boss.style}
              bossColor={room.boss.color}
              accentColor={room.boss.accentColor}
              mobColor={currentMob.color}
              mobAccentColor={currentMob.accentColor}
              motion={motion}
            />
          ) : (
            <>
              {/* 3D表示と同じ床と壁だけの背景（柱・小物なし） */}
              <Image
                src={enemy.kind === 'mob' ? assets.bg2dMob : assets.bg2dBoss}
                alt=""
                fill
                priority
                sizes="100vw"
                quality={78}
                className="pointer-events-none select-none object-cover"
              />

              {/* 中央モンスター表示（名前とバーの間に入る大きさ・位置は stageLayout で決める） */}
              {stageLayout?.image && (
                <div
                  className="pointer-events-none absolute inset-x-0"
                  style={{ top: stageLayout.image.top, height: stageLayout.image.height }}
                >
                  <div
                    className={`relative flex h-full items-center justify-center transition-all duration-200 ${
                      motion === 'hit'
                        ? 'translate-x-3 -translate-y-2 scale-90 brightness-150'
                        : motion === 'attack'
                        ? 'translate-y-3 scale-125'
                        : mobFading
                        ? 'scale-75 opacity-0'
                        : motion === 'defeat'
                        ? 'scale-110'
                        : 'animate-float-slow'
                    }`}
                  >
                    {/* 雑魚・ボス・ゆるキャラとも3D表示と同じ見た目の絵（public/sprites）。雑魚は pickMobModel で選ぶ */}
                    {enemy.kind === 'mob' && !showChibi ? (
                      <Mob2DImage src={mobModel.image2d} alt={mobModel.name} />
                    ) : (
                      <Image
                        src={showChibi ? assets.sprite2dChibi : assets.sprite2dBoss}
                        alt={showChibi ? theme.chibiName : room.boss.name}
                        width={240}
                        height={240}
                        priority
                        className={`h-full w-auto object-contain ${theme.glowShadow}`}
                      />
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* 敵の名前（敵のすぐ上）と体力バー（敵のすぐ下）を中央ぞろえで重ねる。
              名前は左右のタグにかからない幅に収め、ステージが低いときは文字とバーを小さくする */}
          {stageLayout && (
            <div className={`pointer-events-none absolute inset-0 ${enemyHudHideClass}`}>
              {enemyLabel && (
                <div
                  className="absolute inset-x-0 flex justify-center"
                  style={{ top: stageLayout.name.top, height: stageLayout.name.height }}
                >
                  <span
                    className="truncate font-black text-white [text-shadow:0_2px_0_#000,0_0_4px_#000,1px_0_0_#000,-1px_0_0_#000]"
                    style={{
                      maxWidth: stageLayout.name.maxWidth,
                      fontSize: stageLayout.name.fontSize,
                      lineHeight: `${stageLayout.name.height}px`,
                    }}
                    data-enemy-name
                  >
                    {enemyLabel}
                  </span>
                </div>
              )}
              {/* ボス撃破後のゆるキャラには体力バーを出さない */}
              {!showChibi && (
              <DelayedHpBar
                value={enemy.hp}
                max={enemy.maxHp}
                ariaLabel={`敵の体力 ${enemy.hp} / ${enemy.maxHp}`}
                fillClassName="bg-gradient-to-b from-red-400 via-red-500 to-red-700"
                trackClassName="bg-slate-900/90"
                className={`rounded-full shadow-[0_2px_0_rgb(0_0_0/60%)] ${
                  stageLayout.compact ? 'border border-slate-950' : 'border-2 border-slate-950'
                }`}
                style={{
                  position: 'absolute',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  top: stageLayout.bar.top,
                  height: stageLayout.bar.height,
                  width: stageLayout.bar.width,
                }}
              />
              )}
            </div>
          )}

          {/* 攻撃が当たったら敵の中心に白い斬撃を重ねる */}
          {stageLayout && (
            <SlashEffect
              active={!!damagePopup?.enemyHit}
              playKey={turn}
              className="left-1/2 -translate-x-1/2 -translate-y-1/2"
              style={{
                top: stageLayout.slash.centerY,
                width: stageLayout.slash.size,
                height: stageLayout.slash.size,
              }}
            />
          )}

          {/* 上部HUD：左タグ・右タグを1行に並べ、縦位置をそろえる（左上の固定ホームボタンを避ける） */}
          <div className="absolute inset-x-2 top-2 flex items-center gap-2 pl-[6.25rem] sm:inset-x-3 sm:top-3 sm:gap-3 sm:pl-24">
            {/* 左：BATTLE 進行タグ */}
            <div
              data-hud-left
              className="pointer-events-none flex shrink-0 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2"
            >
              <div className="hud-skew rounded-md border-2 border-slate-900 bg-rose-500 px-3 py-1 text-xs font-black text-white shadow-arcadeSm">
                <span className="hud-unskew block">
                  Q{turn + 1} • {enemy.kind === 'boss' ? 'BOSS' : `B${enemy.floor}F`}
                </span>
              </div>
            </div>

            {/* 中央はあける（敵名と体力バーは敵の上下に出す） */}
            <div className="min-w-0 flex-1" />

            {/* 右：表示切替ボタン（コンボは味方HPの上に出す） */}
            <div
              data-hud-right
              className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-2"
            >
              <button
                type="button"
                onClick={(e) => {
                  playSfx('click', soundEnabled);
                  setRenderMode((m) => (m === 'ui' ? '3d' : 'ui'));
                  // フォーカスを残すと「何かキーで次へ」の Enter で表示が切り替わってしまう
                  e.currentTarget.blur();
                }}
                className="flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-slate-900/85 px-2.5 py-1 text-[11px] font-black text-amber-200 shadow-arcadeSm hover:bg-slate-800"
                title="軽量2.5D表示と3Dダンジョン表示を切り替え"
              >
                <Box className="h-3.5 w-3.5" />
                {renderMode === 'ui' ? '軽量2D' : '3D表示'}
              </button>
            </div>
          </div>

          {/* 階層移動演出（NEXT FLOOR › B2F / BOSS） */}
          <FloorTransitionOverlay transition={floorTransition} />

          {/* ボス出現：上下のしま模様の帯が反対方向から入って画面全体を囲み、中央に WARNING を出す。
              バトル枠の外まで出すため body 直下に描く（端末を縦にしたときの案内 z-[60] よりは下） */}
          {bossWarningKey !== null &&
            createPortal(
            <div
              key={bossWarningKey}
              className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
              role="alert"
              aria-label="WARNING BOSS APPROACHING"
            >
              {/* 画面全体をうすく赤くする */}
              <div className="boss-warn-tint absolute inset-0 bg-[#ff725e]/10" />
              {/* 上下の帯は画面の中心から測って置き、中央の文字との間を約16〜20pxにする
                  （文字のかたまりの高さの半分：36／54／66px ＋ すき間） */}
              {/* 上の帯（左から入って右へ抜ける） */}
              <div className="boss-warn-band-top absolute inset-x-0 bottom-[calc(50%+52px)] sm:bottom-[calc(50%+70px)] lg:bottom-[calc(50%+86px)]">
                <div className="boss-warn-stripes h-8 sm:h-10" />
                <div className="mt-1.5 h-0.5 bg-[#ff725e]" />
              </div>
              {/* 下の帯（右から入って左へ抜ける） */}
              <div className="boss-warn-band-bottom absolute inset-x-0 top-[calc(50%+52px)] sm:top-[calc(50%+70px)] lg:top-[calc(50%+86px)]">
                <div className="mb-1.5 h-0.5 bg-[#ff725e]" />
                <div className="boss-warn-stripes h-8 sm:h-10" />
              </div>
              {/* 中央の文字（中心から左右へ開く） */}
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

          {/* チームが受けたダメージ（背景なし・赤文字の数値だけ） */}
          {damagePopup && damagePopup.teamDamage > 0 && (
            <div className="pointer-events-none absolute left-1/2 top-1/3 z-20 -translate-x-1/2 whitespace-nowrap text-3xl font-black text-red-500 [text-shadow:0_2px_0_#000,0_0_6px_rgb(0_0_0/90%),1px_0_0_#000,-1px_0_0_#000] sm:text-4xl">
              -{damagePopup.teamDamage}
            </div>
          )}

        </div>

        {/* ============================= */}
        {/* プレイヤー表示：ステージの下に横一列（敵にかからないようステージの外に置く） */}
        {/* ============================= */}
        <div
          className="grid shrink-0 gap-1.5 bg-[#0d0f1a] px-2 py-1.5 sm:gap-3 sm:px-3 sm:py-2 pl:gap-1.5 pl:py-1"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, players.length)}, minmax(0, 1fr))` }}
        >
          {players.map((p) => (
            <div key={p.id} className="h-9 sm:h-14 pl:h-9">
              <PlayerCard
                player={p}
                phase={phase}
                isRevealed={isRevealed}
                isCorrect={p.answeredIndex === currentQuestion.correctIndex}
                isReady={readyIds.includes(p.id)}
              />
            </div>
          ))}
        </div>

        {/* ============================= */}
        {/* 中層：濃茶ウッドの帯に味方チームHP（上の段にコンボ） */}
        {/* ============================= */}
        <div className="shrink-0 border-y-[3px] border-[#d4a64a] bg-gradient-to-b from-[#432815] to-[#2b180b] px-2 py-1.5 sm:px-4 sm:py-2 pl:py-1">
          <div className="mb-1 flex justify-end sm:mb-1.5 pl:mb-0.5">
            <div className="hud-skew pointer-events-none rounded-md border-2 border-slate-900 bg-amber-400 px-3 py-0.5 text-xs font-black text-slate-900 shadow-arcadeSm">
              <span className="hud-unskew block">
                <Flame className="mr-0.5 inline h-3.5 w-3.5 text-rose-600" />
                {combo} COMBO
              </span>
            </div>
          </div>
          {/* 味方チームHP：ハート＋横長ゲージ＋ゲージに重ねた数値 */}
          <div className="relative flex items-center gap-1.5">
            {/* 回復（緑）はゲージに被らないよう上の段（コンボ行の空き）に出す。被ダメージはステージ中央に出すのでここには出さない */}
            {damagePopup && damagePopup.heal > 0 && (
              <span className="pointer-events-none absolute bottom-full left-1/2 mb-0.5 z-10 -translate-x-1/2 whitespace-nowrap text-lg font-black leading-none text-emerald-400 [text-shadow:0_2px_0_#000,0_0_4px_#000,1px_0_0_#000,-1px_0_0_#000,0_-1px_0_#000]">
                +{damagePopup.heal}
              </span>
            )}
            <TeamHpGauge value={Math.max(0, teamHp)} max={TEAM_MAX_HP} className="flex-1" />
          </div>
        </div>
        </div>

        {/* ============================= */}
        {/* 下層（PC は右カラム）：タイムバー・問題板・石板チェック選択肢・アイテム */}
        {/* ============================= */}
        <div
          ref={answerColRef}
          data-answer-fit={fitLevel}
          className={`stone-checker relative shrink-0 two:flex two:w-[46%] pl:w-[57%] two:flex-col two:overflow-y-auto two:border-l-[3px] two:border-[#d4a64a]`}
        >
          {/* スマホで解説中に隠すタイマーバー・アイテム行の高さを測る（回答中との高さの差をうめる） */}
          <div ref={timerRowsRef}>
            <BattleTimerBar
              durationSec={room.timeLimitSec}
              resetKey={turn}
              active={phase === 'answering' && !inputLocked}
              onTimeout={handleTimeout}
              tickSound={soundEnabled && !selfAnswered}
              hideRowOnMobile={isRevealed}
              paused={battlePaused}
            >
              {/* アイテム（PC・スマホ横画面は選択肢の下に3列で出すので、この行では隠す） */}
              <div className="flex items-center gap-1 sm:gap-2 two:hidden">
                {helperItems.map((item) => renderHelperItem(item, 'compact'))}
              </div>
              {shieldActive && (
                <span className="inline-flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-sky-300 px-2 py-0.5 text-[11px] font-black text-slate-900">
                  <Shield className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">バリア展開中</span>
                </span>
              )}
            </BattleTimerBar>
          </div>

          <div className="space-y-1.5 p-2 pt-2 sm:space-y-2.5 sm:p-4 sm:pt-2.5 two:flex two:flex-1 two:flex-col pl:space-y-1 pl:p-1.5 pl:pt-1">

            {/* ヒント表示 */}
            {activeHint && (
              <div className="flex items-center gap-1.5 rounded-xl border-2 border-slate-900 bg-amber-200 px-3 py-1.5 text-xs font-black text-slate-900">
                <Lightbulb className="h-3.5 w-3.5 shrink-0 text-amber-800" />
                <span>{activeHint}</span>
              </div>
            )}

            {/* 羊皮紙の問題文プレート */}
            <div className="rpg-parchment px-3 py-2 sm:px-4 sm:py-2.5 pl:px-2 pl:py-1 !shadow-none">
              {/* スマホは解説中にこの行へ「次へ」を置くので、回答中もボタンの高さをあけておく */}
              <div className="mb-1 flex min-h-[30px] items-center justify-between gap-2 text-[11px] font-black text-[#78350f] sm:min-h-[1rem]">
                <span className="min-w-0 truncate">
                  Q{turn + 1} / スライド p.{currentQuestion.pageNumber}
                  {currentFromMissed && ' （再出題）'}
                </span>
                {/* スマホの解説中は「次へ」をこの行に置き、解説の幅と高さを空ける */}
                {showRevealPanel && advanceControls ? (
                  <div className="shrink-0 sm:hidden">{advanceControls}</div>
                ) : null}
                <span className="hidden shrink-0 sm:inline pl:hidden">
                  キー「1〜{currentQuestion.choices.length}」でも回答可
                </span>
              </div>
              <p className="fit-prompt text-sm font-black leading-snug text-[#2d1807] sm:text-base lg:text-lg pl:text-xs">
                <HighlightedPrompt text={currentQuestion.prompt} />
              </p>

              {/* 公開フェーズ：正解と解説文（長い解説は折り返す）と「次へ」 */}
              {/* 回答中・ボス撃破演出中は見えない形で置いて高さだけ測り、回答中と解説中で問題パネルの高さをそろえる */}
              <div className="relative">
                <div
                  ref={revealSlotRef}
                  className={`pt-1.5 sm:pt-2 ${
                    isRevealed ? '' : 'pointer-events-none absolute inset-x-0 top-0'
                  } ${showRevealPanel ? '' : 'invisible'}`}
                  aria-hidden={showRevealPanel ? undefined : true}
                >
                  <div className="flex items-start gap-3">
                    <div
                      // スマホ横画面は解説の枠の高さに上限をつけ（長いときは枠の中でスクロール）、問題の枠を低くする
                      className="min-w-0 flex-1 rounded-xl border-2 border-[#2d6a36] bg-emerald-100 px-2.5 py-1.5 text-[#14532d] sm:px-3 sm:py-2 pl:max-h-[3.5rem] pl:overflow-y-auto pl:px-2 pl:py-1"
                      {...(showRevealPanel ? { 'data-reveal-explanation': true } : {})}
                    >
                      <p className="fit-answer flex items-center gap-1 text-xs font-black leading-snug sm:text-sm pl:text-[11px] pl:leading-tight">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700 pl:h-3.5 pl:w-3.5" />
                        <span>正解：{currentQuestion.choices[currentQuestion.correctIndex]}</span>
                      </p>
                      {currentQuestion.evidence.trim() && (
                        <p className="fit-expl mt-0.5 whitespace-pre-line break-words text-[11px] font-bold leading-snug text-[#1e3a24] sm:mt-1 sm:text-[13px] sm:leading-relaxed pl:mt-0 pl:text-[10px] pl:leading-tight">
                          <span className="font-black text-[#14532d]">
                            解説（p.{currentQuestion.pageNumber}）
                          </span>{' '}
                          {currentQuestion.evidence.trim()}
                        </p>
                      )}
                    </div>
                    {/* PC の「次へ」の列。幅を決めておき、押したあとや全員そろったあとも解説の折り返しを変えない */}
                    <div className="hidden w-[7.75rem] shrink-0 self-center text-center sm:flex sm:justify-center pl:w-[6.5rem]">
                      {showRevealPanel ? advanceControls : null}
                    </div>
                  </div>
                </div>
                {/* 回答中も解説ぶんの場所をとり、問題の枠の大きさを変えない（PC は残りの高さを選択肢が使う） */}
                <div
                  aria-hidden="true"
                  style={{ height: isRevealed ? revealSpace.reveal : revealSpace.answering }}
                />
              </div>
            </div>

            {/* 選択肢グリッド（PC は縦1列） */}
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5 two:min-h-0 two:flex-1 two:auto-rows-fr two:grid-cols-1 two:gap-2 pl:gap-1 xl:gap-3">
              {currentQuestion.choices.map((choice, idx) => {
                const style = ELEMENT_STYLES[idx % ELEMENT_STYLES.length];
                const isEliminated = eliminatedChoices.includes(idx);
                const selfPicked =
                  players.find((p) => p.isSelf)?.answeredIndex === idx;
                const isCorrect = idx === currentQuestion.correctIndex;

                let stateClass = `${style.bg} ${style.hover} text-white`;
                if (idx === 3) stateClass = `${style.bg} ${style.hover}`;

                if (isEliminated) {
                  stateClass = 'bg-slate-600 text-slate-400 opacity-45';
                } else if (isRevealed) {
                  stateClass = isCorrect
                    ? 'bg-emerald-400 text-slate-900 ring-4 ring-white'
                    : selfPicked
                    ? 'bg-rose-700 text-rose-100 opacity-85'
                    : 'bg-slate-700 text-slate-300 opacity-65';
                } else if (selfPicked) {
                  stateClass += ' ring-4 ring-white scale-[1.01]';
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={phase !== 'answering' || inputLocked || selfAnswered || isEliminated}
                    onClick={() => handleSelectChoice(idx)}
                    // スマホは解説を読めるよう選択肢を低めにする。回答中も同じ高さ（ステージの高さを変えない）
                    className={`fit-choice arcade-btn flex items-center gap-1.5 px-2 py-1 text-left text-xs font-black sm:gap-3 sm:px-4 sm:py-2.5 sm:text-sm two:min-h-[2.5rem] two:py-1.5 pl:min-h-0 pl:gap-2 pl:px-2 pl:py-0.5 pl:text-xs pl:leading-tight xl:min-h-[3rem] xl:py-2.5 xl:text-lg ${stateClass}`}
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-lg border-2 border-slate-900 bg-white text-xs font-black text-slate-900 sm:h-7 sm:w-7 sm:text-sm pl:h-5 pl:w-5 pl:text-xs">
                      {idx + 1}
                    </span>
                    <span className="flex-1 leading-snug">{choice}</span>
                    {selfPicked && phase === 'answering' && (
                      <span className="rounded bg-slate-900 px-2 py-0.5 text-[10px] text-white">
                        選択中
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* PC：アイテムを選択肢の下に3列で並べる（パネルの下端にそろえる） */}
            <div
              className="hidden shrink-0 grid-cols-3 gap-2 pt-1 two:grid pl:gap-1.5 pl:pt-0 xl:gap-3"
            >
              {helperItems.map((item) => renderHelperItem(item, 'wide'))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
