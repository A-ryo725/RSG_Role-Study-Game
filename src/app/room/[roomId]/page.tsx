'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Box,
  Flame,
  Heart,
  Lightbulb,
  Scissors,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { INITIAL_PARTY_BOTS } from '@/data/mockData';
import { useAppStore } from '@/lib/appStore';
import { BOSS_THEMES, getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { BattleMotion, PlayerState, QuizQuestion, RaidRoom } from '@/types';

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
  { bg: 'bg-rose-500', hover: 'hover:bg-rose-400', label: 'A', badge: '🔥' },
  { bg: 'bg-sky-500', hover: 'hover:bg-sky-400', label: 'B', badge: '💧' },
  { bg: 'bg-emerald-500', hover: 'hover:bg-emerald-400', label: 'C', badge: '🌿' },
  { bg: 'bg-amber-400 text-slate-900', hover: 'hover:bg-amber-300', label: 'D', badge: '⚡' },
];

const QUICK_STAMPS = ['👍 ナイス!', '🔥 いくぞ!', '🙏 どんまい!'];

// 1画面レイアウト用：ナビバー高さの初期値（実測できない間のフォールバック）
const DEFAULT_NAV_HEIGHT_PX = 58;

// 味方チームの最大HP
const TEAM_MAX_HP = 1000;

// 解答解説の表示後、全員が「次へ」を押すまで進まない
// 解説が出てすぐのキー入力（回答時の押しっぱなし等）は無視する時間
const REVEAL_READY_GUARD_MS = 800;
// NPC仲間が「次へ」を押すまでの時間（最短＋人数ごとの間隔＋ランダム幅）
const NPC_READY_BASE_MS = 1500;
const NPC_READY_STEP_MS = 600;
const NPC_READY_JITTER_MS = 1200;
// ダメージ表示を消すまでの時間
const DAMAGE_POPUP_MS = 1700;
// ボス撃破からリザルトへ移るまでの時間
// 3D表示はボクセル崩壊→ゆるキャラ登場の演出（約3.5秒）を見せるため長めに待つ
const DEFEAT_TO_RESULT_MS = 1900;
const DEFEAT_TO_RESULT_3D_MS = 3800;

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
  hideRowOnMobile = false,
  children,
}: {
  durationSec: number;
  resetKey: number;
  active: boolean;
  onTimeout: () => void;
  // スマホで解説を出している間は、使えないアイテム行と残り時間を隠して選択肢を画面内に収める
  hideRowOnMobile?: boolean;
  children?: React.ReactNode;
}) {
  const [timeLeft, setTimeLeft] = useState<number>(durationSec);
  const firedRef = useRef(false);
  const onTimeoutRef = useRef(onTimeout);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    firedRef.current = false;
    setTimeLeft(durationSec);
    if (!active) return;

    const startTime = performance.now();
    const interval = setInterval(() => {
      const elapsedSec = (performance.now() - startTime) / 1000;
      const remaining = Math.max(0, Number((durationSec - elapsedSec).toFixed(1)));
      setTimeLeft(remaining);
      if (remaining <= 0 && !firedRef.current) {
        firedRef.current = true;
        clearInterval(interval);
        onTimeoutRef.current();
      }
    }, 100);

    return () => clearInterval(interval);
  }, [durationSec, resetKey, active]);

  const ratio = Math.max(0, Math.min(1, timeLeft / durationSec));
  const barColor =
    ratio > 0.5 ? 'bg-emerald-400' : ratio > 0.25 ? 'bg-amber-400' : 'bg-rose-500';

  return (
    <>
      <div className="h-3 w-full overflow-hidden border-b-2 border-slate-900 bg-slate-900">
        <div
          className={`h-full w-full transition-transform duration-100 ease-linear ${barColor}`}
          style={{ transform: `scaleX(${ratio})`, transformOrigin: 'left center' }}
        />
      </div>

      <div
        className={`items-center justify-between gap-1.5 px-2 pt-2 sm:flex sm:gap-2 sm:px-5 sm:pt-2.5 ${
          hideRowOnMobile ? 'hidden' : 'flex'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1 sm:gap-2">{children}</div>
        <div className="shrink-0 rounded-lg border-2 border-slate-900 bg-white px-1.5 py-1 font-mono text-xs font-black text-slate-900 sm:px-3">
          <span className="hidden sm:inline">残り </span>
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

  if (!room || room.questions.length === 0) {
    return (
      <div className="relative flex min-h-[calc(100vh-58px)] items-center justify-center overflow-hidden px-4 py-10">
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
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#5c3a21] bg-amber-100 text-3xl">
              📜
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

  const questions = room.questions;

  const [qIndex, setQIndex] = useState(0);
  const [phase, setPhase] = useState<'answering' | 'reveal' | 'result'>('answering');
  const [bossHp, setBossHp] = useState<number>(room.boss.maxHp);
  const [trailHp, setTrailHp] = useState<number>(room.boss.maxHp);
  const [teamHp, setTeamHp] = useState<number>(TEAM_MAX_HP);
  const [combo, setCombo] = useState<number>(0);
  const [motion, setMotion] = useState<BattleMotion>('idle');
  const [renderMode, setRenderMode] = useState<'ui' | '3d'>('ui');
  const [purifiedUi, setPurifiedUi] = useState(false);
  const [cutInText, setCutInText] = useState<string | null>('⚔️ レイドバトル開始！');
  const [damagePopup, setDamagePopup] = useState<{ text: string; isBossHit: boolean; teamDamage?: number } | null>(
    null
  );

  const [wrongQuestions, setWrongQuestions] = useState<QuizQuestion[]>([]);
  const [correctCount, setCorrectCount] = useState(0);

  // 解答解説後の「次へ」待ち：押した人のID、次の問題へ進む処理、解説を出した時刻
  const [readyIds, setReadyIds] = useState<string[]>([]);
  const advanceRef = useRef<(() => void) | null>(null);
  const revealStartRef = useRef<number>(0);
  const revealTokenRef = useRef<number>(0);

  // お助けアイテム使用状態
  const [eliminatedChoices, setEliminatedChoices] = useState<number[]>([]);
  const [activeHint, setActiveHint] = useState<string | null>(null);
  const [shieldActive, setShieldActive] = useState<boolean>(false);

  const [players, setPlayers] = useState<PlayerState[]>(() => [
    {
      id: profile.uid,
      name: profile.nickname,
      avatarEmoji: '🧑‍🎓',
      avatarColor: '#facc15',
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
  const playersRef = useRef<PlayerState[]>(players);
  const currentQuestion = questions[qIndex] || questions[0];

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  // ナビバーの実高さ（スマホでは折り返して高くなる）を測り、バトル画面を残りの高さに収める
  const [navHeight, setNavHeight] = useState<number>(DEFAULT_NAV_HEIGHT_PX);
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const update = () => setNavHeight(header.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  // プロフィール名変更の反映
  useEffect(() => {
    setPlayers((prev) =>
      prev.map((p) => (p.isSelf ? { ...p, name: profile.nickname } : p))
    );
  }, [profile.nickname]);

  useEffect(() => {
    if (motion === 'defeat') {
      const t = setTimeout(() => setPurifiedUi(true), 600);
      return () => clearTimeout(t);
    }
    setPurifiedUi(false);
  }, [motion]);

  // 初回カットイン消し
  useEffect(() => {
    const t = setTimeout(() => setCutInText(null), 1500);
    return () => clearTimeout(t);
  }, []);

  // 白/黄ゲージ遅延追従アニメーション
  useEffect(() => {
    const t = setTimeout(() => setTrailHp(bossHp), 380);
    return () => clearTimeout(t);
  }, [bossHp]);

  // 回答フェーズのNPCボット回答シミュレーション
  useEffect(() => {
    if (phase !== 'answering') return;

    questionStartRef.current = Date.now();
    setEliminatedChoices([]);
    setActiveHint(null);

    // NPC仲間が順番に回答するシミュレーション
    const botTimers = INITIAL_PARTY_BOTS.map((bot, idx) => {
      const delayMs = 1500 + idx * 1400 + Math.random() * 1400;
      return setTimeout(() => {
        setPlayers((prev) =>
          prev.map((p) => {
            if (p.id !== bot.id || p.answeredIndex !== null) return p;
            const willBeCorrect = Math.random() < 0.78;
            const choiceCount = currentQuestion.choices.length;
            let picked = currentQuestion.correctIndex;
            if (!willBeCorrect) {
              picked = (currentQuestion.correctIndex + 1 + idx) % choiceCount;
            }
            const elapsed = Number(((Date.now() - questionStartRef.current) / 1000).toFixed(1));
            return {
              ...p,
              answeredIndex: picked,
              answerTimeSec: Math.min(room.timeLimitSec, Math.max(0.8, elapsed)),
            };
          })
        );
      }, delayMs);
    });

    return () => {
      botTimers.forEach(clearTimeout);
    };
  }, [phase, qIndex, room.timeLimitSec, currentQuestion]);

  // 回答公開処理（全員揃うか時間切れで自動発動）
  const triggerReveal = useCallback(
    (snapshotPlayers: PlayerState[]) => {
      if (phase !== 'answering') return;
      setPhase('reveal');

      const selfPlayer = snapshotPlayers.find((p) => p.isSelf);
      const selfCorrect = selfPlayer?.answeredIndex === currentQuestion.correctIndex;
      const totalCorrectInTeam = snapshotPlayers.filter(
        (p) => p.answeredIndex === currentQuestion.correctIndex
      ).length;

      let nextCombo = combo;
      if (selfCorrect) {
        nextCombo = combo + 1;
        setCorrectCount((c) => c + 1);
      } else {
        nextCombo = 0;
        setWrongQuestions((prev) =>
          prev.some((q) => q.id === currentQuestion.id) ? prev : [...prev, currentQuestion]
        );
      }
      setCombo(nextCombo);

      // チーム攻撃ダメージ計算
      const basePerCorrect = Math.round(room.boss.maxHp / (questions.length * 2.4));
      const comboBonus = 1 + nextCombo * 0.15;
      const totalDamage =
        totalCorrectInTeam > 0
          ? Math.round(totalCorrectInTeam * basePerCorrect * comboBonus)
          : 0;

      const updatedHp = Math.max(0, bossHp - totalDamage);

      if (totalDamage > 0 && selfCorrect) {
        playSfx('correct', soundEnabled);
        setTimeout(() => playSfx('hit', soundEnabled), 140);
        setMotion('hit');
        setDamagePopup({ text: `-${totalDamage}!`, isBossHit: true });
      } else if (totalDamage > 0) {
        // 自分は誤答だが仲間が当てた
        playSfx('wrong', soundEnabled);
        setMotion('hit');
        const selfDmg = shieldActive ? 90 : 180;
        setDamagePopup({ text: `-${totalDamage}`, isBossHit: true, teamDamage: selfDmg });
        setTeamHp((hp) => Math.max(100, hp - selfDmg));
        setShieldActive(false);
      } else {
        // 全員不正解/タイムアウト → ボス反撃
        playSfx('wrong', soundEnabled);
        setMotion('attack');
        const enemyDmg = shieldActive ? 140 : 280;
        setDamagePopup({ text: `反撃 -${enemyDmg}!`, isBossHit: false });
        setTeamHp((hp) => Math.max(50, hp - enemyDmg));
        setShieldActive(false);
      }

      setBossHp(updatedHp);

      setPlayers((prev) =>
        prev.map((p) => {
          const ok = p.answeredIndex === currentQuestion.correctIndex;
          return {
            ...p,
            combo: ok ? p.combo + 1 : 0,
            score: ok ? p.score + 250 : p.score,
          };
        })
      );

      // 最後の問題、またはボスHPが0になったら撃破演出 → リザルト
      const isLastQuestion = qIndex >= questions.length - 1;

      // 解説を出したら自動では進まず、全員が「次へ」を押すのを待つ
      const token = revealTokenRef.current + 1;
      revealTokenRef.current = token;
      revealStartRef.current = Date.now();
      setReadyIds([]);
      setTimeout(() => setDamagePopup(null), DAMAGE_POPUP_MS);

      // NPC仲間は少し時間をおいて自動で「次へ」を押す
      snapshotPlayers
        .filter((p) => !p.isSelf)
        .forEach((p, idx) => {
          const delay =
            NPC_READY_BASE_MS + idx * NPC_READY_STEP_MS + Math.random() * NPC_READY_JITTER_MS;
          setTimeout(() => {
            if (revealTokenRef.current !== token) return;
            setReadyIds((prev) => (prev.includes(p.id) ? prev : [...prev, p.id]));
          }, delay);
        });

      advanceRef.current = () => {
        setDamagePopup(null);
        if (updatedHp <= 0 || (isLastQuestion && updatedHp <= room.boss.maxHp * 0.45)) {
          setMotion('defeat');
          setCutInText('✨ 単位ボス撃破・浄化成功！！');
          playSfx('defeat', soundEnabled);
          setTimeout(() => {
            setCutInText(null);
            setPhase('result');
          }, renderMode === '3d' ? DEFEAT_TO_RESULT_3D_MS : DEFEAT_TO_RESULT_MS);
        } else if (isLastQuestion) {
          setMotion('idle');
          setPhase('result');
        } else {
          setMotion('idle');
          const nextIdx = qIndex + 1;
          const nextQ = questions[nextIdx];
          if (currentQuestion.stage === 'mob' && nextQ.stage === 'boss') {
            setCutInText(`⚠️ WARNING! ${room.boss.name} 出現！`);
            setTimeout(() => setCutInText(null), 1600);
          }
          setPlayers((prev) =>
            prev.map((p) => ({ ...p, answeredIndex: null, answerTimeSec: null }))
          );
          setQIndex(nextIdx);
          setPhase('answering');
        }
      };
    },
    [
      phase,
      currentQuestion,
      combo,
      room.boss.maxHp,
      room.boss.name,
      questions,
      bossHp,
      soundEnabled,
      shieldActive,
      qIndex,
      renderMode,
    ]
  );

  const handleTimeout = useCallback(() => {
    triggerReveal(playersRef.current);
  }, [triggerReveal]);

  // 自分の回答ハンドラ
  const handleSelectChoice = useCallback(
    (choiceIdx: number) => {
      if (phase !== 'answering') return;
      const self = players.find((p) => p.isSelf);
      if (self?.answeredIndex !== null) return;
      if (eliminatedChoices.includes(choiceIdx)) return;

      playSfx('click', soundEnabled);
      const elapsed = Number(((Date.now() - questionStartRef.current) / 1000).toFixed(1));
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
            const willOk = Math.random() < 0.78;
            const picked = willOk
              ? currentQuestion.correctIndex
              : (currentQuestion.correctIndex + idx + 1) % currentQuestion.choices.length;
            return {
              ...p,
              answeredIndex: picked,
              answerTimeSec: Number((elapsed + 0.3 + idx * 0.2).toFixed(1)),
            };
          });
          setTimeout(() => triggerReveal(filled), 260);
          return filled;
        });
      }, 650);
    },
    [
      phase,
      players,
      eliminatedChoices,
      soundEnabled,
      room.timeLimitSec,
      currentQuestion,
      triggerReveal,
    ]
  );

  // 自分が「次へ」を押す（解説が出た直後の入力は無視）
  const handleSelfReady = useCallback(() => {
    if (phase !== 'reveal' || !advanceRef.current) return;
    if (Date.now() - revealStartRef.current < REVEAL_READY_GUARD_MS) return;
    const selfId = playersRef.current.find((p) => p.isSelf)?.id;
    if (!selfId) return;
    setReadyIds((prev) => {
      if (prev.includes(selfId)) return prev;
      playSfx('click', soundEnabled);
      return [...prev, selfId];
    });
  }, [phase, soundEnabled]);

  // 全員が「次へ」を押したら次の問題（またはリザルト）へ
  useEffect(() => {
    if (phase !== 'reveal' || !advanceRef.current) return;
    if (!players.every((p) => readyIds.includes(p.id))) return;
    const advance = advanceRef.current;
    advanceRef.current = null;
    advance();
  }, [phase, readyIds, players]);

  // キーボード：回答中は 1〜4 で回答、解説中は何かキーで「次へ」
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase === 'reveal') {
        if (!e.repeat) handleSelfReady();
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
  }, [phase, currentQuestion.choices.length, handleSelectChoice, handleSelfReady]);

  // スタンプ送信
  const handleSendStamp = (stamp: string) => {
    playSfx('stamp', soundEnabled);
    setPlayers((prev) =>
      prev.map((p, idx) => {
        if (p.isSelf) return { ...p, lastStamp: stamp };
        if (idx === 1 && Math.random() > 0.4) return { ...p, lastStamp: '🔥 いくぞ!' };
        return p;
      })
    );
    setTimeout(() => {
      setPlayers((prev) => prev.map((p) => ({ ...p, lastStamp: null })));
    }, 2100);
  };

  // お助けアイテム使用
  const handleUseHelper = (itemId: string) => {
    if (phase !== 'answering') return;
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
  const accuracy = Math.round((correctCount / questions.length) * 100);
  const victory = bossHp <= room.boss.maxHp * 0.45 || accuracy >= 50;
  const rank = !victory
    ? '落単'
    : accuracy >= 90
    ? 'S'
    : accuracy >= 75
    ? 'A'
    : accuracy >= 55
    ? 'B'
    : 'C';
  const earnedPt = victory ? 150 + correctCount * 35 : 40;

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
        : questions.slice(0, 3);
    const resultAssets = getBossAssetUrls(room.boss.style);

    return (
      <div className="relative min-h-[calc(100vh-58px)] overflow-hidden px-4 py-6">
        <Image
          src={resultAssets.bgDungeon}
          alt=""
          fill
          sizes="100vw"
          quality={70}
          className="pointer-events-none select-none object-cover opacity-35 blur-sm"
        />
        <div className="pointer-events-none absolute inset-0 bg-slate-950/65" />

        <div className="relative z-10 mx-auto max-w-4xl space-y-5">
          <div className="rpg-wood-panel overflow-hidden text-amber-50">
            <div
              className={`border-b-[3px] border-[#d4a64a] px-6 py-5 ${
                victory
                  ? 'bg-gradient-to-r from-[#8f1d1d] via-[#b4302b] to-[#8f1d1d] text-amber-50'
                  : 'bg-slate-900 text-rose-100'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-black uppercase tracking-wider text-amber-200">
                    {room.lectureTitle}
                  </p>
                  <h1 className="text-2xl font-black sm:text-3xl">
                    {victory
                      ? '⚔️ 単位防衛成功！ボス浄化完了！'
                      : '💀 惜敗…再履修の危機！'}
                  </h1>
                </div>
                <div className="flex h-20 w-20 flex-col items-center justify-center rounded-2xl border-[3px] border-[#f0c96d] bg-[#fbf1d8] text-[#2d1807] shadow-[0_4px_0_#1c0f05]">
                  <span className="text-[10px] font-black">RANK</span>
                  <span className="text-3xl font-black text-[#8f1d1d]">{rank}</span>
                </div>
              </div>
            </div>

            <div className="grid gap-4 p-5 sm:grid-cols-3">
              <div className="rounded-xl border-2 border-[#a88240] bg-[#241409] p-4">
                <div className="text-xs font-bold text-amber-200/80">
                  あなたの正答数
                </div>
                <div className="mt-1 text-2xl font-black text-amber-300">
                  {correctCount} / {questions.length} 問 ({accuracy}%)
                </div>
              </div>
              <div className="rounded-xl border-2 border-[#a88240] bg-[#241409] p-4">
                <div className="text-xs font-bold text-amber-200/80">
                  獲得 単位Pt
                </div>
                <div className="mt-1 text-2xl font-black text-emerald-400">
                  +{earnedPt} Pt
                </div>
              </div>
              <div className="flex items-center gap-3 rounded-xl border-2 border-[#a88240] bg-[#241409] p-3">
                <Image
                  src={resultAssets.chibi}
                  alt="報酬キャラ"
                  width={52}
                  height={52}
                  className="h-12 w-12 shrink-0 object-contain"
                />
                <div>
                  <div className="text-xs font-bold text-amber-200/80">
                    牧場加入
                  </div>
                  <div className="text-sm font-black text-sky-300">
                    {victory ? '仲間としてお迎え！' : 'リベンジで仲間入り'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3行弱点チートシート（羊皮紙カード） */}
          <div className="rpg-wood-panel p-3">
            <section className="rpg-parchment p-6">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-700" />
                <h2 className="text-lg font-black text-[#2d1807]">
                  {wrongQuestions.length > 0
                    ? 'あなた専用の3行弱点チートシート（間違えた問題のみ抽出）'
                    : '全問パーフェクト！試験直前の重要ポイント3選'}
                </h2>
              </div>

              <div className="mt-4 space-y-3">
                {reviewList.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-md border border-[#5c3a21] bg-amber-100 px-2 py-0.5 text-xs font-black text-[#2d1807]">
                        該当スライド p.{q.pageNumber}
                      </span>
                      <span className="text-xs font-black text-emerald-800">
                        正解: {q.choices[q.correctIndex]}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-black text-[#2d1807]">
                      {q.prompt}
                    </p>
                    <p className="mt-1 text-xs font-bold text-[#5c3a21]">
                      💡 根拠: {q.evidence}
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/ranch"
                  onClick={() => playSfx('click', soundEnabled)}
                  className="rpg-btn-forest flex items-center gap-2 px-5 py-3 text-sm font-black"
                >
                  <Sparkles className="h-4 w-4" />
                  ボス牧場で様子を見る →
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    outcomeSavedRef.current = false;
                    advanceRef.current = null;
                    setReadyIds([]);
                    setQIndex(0);
                    setPhase('answering');
                    setBossHp(room.boss.maxHp);
                    setTrailHp(room.boss.maxHp);
                    setTeamHp(TEAM_MAX_HP);
                    setCombo(0);
                    setCorrectCount(0);
                    setWrongQuestions([]);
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
                  }}
                  className="rpg-btn-gold flex items-center gap-2 px-5 py-3 text-sm font-black"
                >
                  <Swords className="h-4 w-4" />
                  同じレイドに再挑戦
                </button>
                <Link
                  href="/"
                  className="arcade-btn flex items-center gap-2 bg-white px-4 py-3 text-sm font-black text-slate-900"
                >
                  <ArrowLeft className="h-4 w-4" />
                  ホームへ
                </Link>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  }

  const hpPct = Math.max(0, Math.round((bossHp / room.boss.maxHp) * 100));
  const trailPct = Math.max(0, Math.round((trailHp / room.boss.maxHp) * 100));
  const selfAnswered = players.find((p) => p.isSelf)?.answeredIndex !== null;
  const theme = BOSS_THEMES[room.boss.style];
  const assets = getBossAssetUrls(room.boss.style);
  const showChibi = motion === 'defeat' && purifiedUi;

  return (
    <div
      className="relative flex flex-col overflow-y-auto overflow-x-hidden p-2 sm:p-3"
      style={{ height: `calc(100dvh - ${navHeight}px)` }}
    >
      <Image
        src={assets.bgDungeon}
        alt=""
        fill
        sizes="100vw"
        quality={65}
        className="pointer-events-none select-none object-cover opacity-35 blur-sm"
      />
      <div className="pointer-events-none absolute inset-0 bg-slate-950/65" />

      <div className="rpg-wood-panel relative z-10 mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-y-auto overflow-x-hidden bg-[#1b120b]">
        {/* ============================= */}
        {/* 上層：軽量2.5Dバトルステージ（3Dへ切替可）＋パズドラ風HUD */}
        {/* ============================= */}
        <div
          className={`relative min-h-[64px] w-full flex-1 overflow-hidden sm:min-h-[80px] ${
            motion === 'hit' && renderMode === 'ui' ? 'animate-shake-hit' : ''
          }`}
        >
          {renderMode === '3d' ? (
            <BattleDungeonScene
              stage={currentQuestion.stage}
              bossStyle={room.boss.style}
              bossColor={room.boss.color}
              accentColor={room.boss.accentColor}
              motion={motion}
            />
          ) : (
            <>
              <Image
                src={assets.bgDungeon}
                alt=""
                fill
                priority
                sizes="100vw"
                quality={78}
                className="pointer-events-none select-none object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/45 via-transparent to-slate-950/70" />

              {/* 中央モンスター表示 */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-4 pt-16">
                <div
                  className={`relative flex h-full items-center justify-center transition-all duration-200 ${
                    motion === 'hit'
                      ? 'translate-x-3 -translate-y-2 scale-90 brightness-150'
                      : motion === 'attack'
                      ? 'translate-y-3 scale-125'
                      : motion === 'defeat'
                      ? 'scale-110'
                      : 'animate-float-slow'
                  }`}
                >
                  <Image
                    src={showChibi ? assets.chibi : assets.boss}
                    alt={showChibi ? theme.chibiName : room.boss.name}
                    width={240}
                    height={240}
                    priority
                    className={`h-full w-auto object-contain ${theme.glowShadow} ${
                      currentQuestion.stage === 'mob' && !showChibi
                        ? 'max-h-32 sm:max-h-36'
                        : 'max-h-44 sm:max-h-52'
                    }`}
                  />
                </div>
              </div>
            </>
          )}

          {/* 上部HUD：左タグ・敵HPバー・右タグを1行に並べ、縦位置をそろえる */}
          <div className="absolute inset-x-2 top-2 flex items-center gap-2 sm:inset-x-3 sm:top-3 sm:gap-3">
            {/* 左：BATTLE 進行タグ */}
            <div className="pointer-events-none flex shrink-0 flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <div className="hud-skew rounded-md border-2 border-slate-900 bg-rose-500 px-3 py-1 text-xs font-black text-white shadow-arcadeSm">
                <span className="hud-unskew block">
                  BATTLE {qIndex + 1}/{questions.length}
                  {currentQuestion.stage === 'boss' && ' • BOSS'}
                </span>
              </div>
            </div>

            {/* 中央：敵名 & 2層追従HPゲージ */}
            <div className="pointer-events-none min-w-0 flex-1">
              <div className="mx-auto w-full max-w-xl rounded-xl border-2 border-slate-700 bg-slate-900/85 px-2 py-1.5 text-white sm:px-3">
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-black sm:text-xs">
                  <span className="truncate">
                    {showChibi
                      ? `浄化完了：${theme.chibiName}`
                      : currentQuestion.stage === 'mob'
                      ? room.mobName
                      : `${room.boss.title}：${room.boss.name}`}
                  </span>
                  {/* スマホは幅が狭いので数値を省き、敵名とゲージだけ出す */}
                  <span className="hidden shrink-0 font-mono text-white sm:inline">
                    {bossHp.toLocaleString()} / {room.boss.maxHp.toLocaleString()}
                  </span>
                </div>
                <div className="relative h-4 w-full overflow-hidden rounded-full border-2 border-slate-950 bg-slate-800">
                  {/* 減った分を白く残してから縮む残像バー */}
                  <div
                    className="absolute inset-y-0 left-0 bg-white transition-all duration-500 ease-out"
                    style={{ width: `${trailPct}%` }}
                  />
                  {/* 実HPバー（敵HPは赤） */}
                  <div
                    className="absolute inset-y-0 left-0 bg-gradient-to-r from-red-700 to-red-500 transition-all duration-200"
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* 右：表示切替ボタン ＋ コンボバッジ */}
            <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  playSfx('click', soundEnabled);
                  setRenderMode((m) => (m === 'ui' ? '3d' : 'ui'));
                }}
                className="flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-slate-900/85 px-2.5 py-1 text-[11px] font-black text-amber-200 shadow-arcadeSm hover:bg-slate-800"
                title="軽量2.5D表示と3Dダンジョン表示を切り替え"
              >
                <Box className="h-3.5 w-3.5" />
                {renderMode === 'ui' ? '🎨 軽量UI' : '🧊 3D表示'}
              </button>
              <div className="hud-skew pointer-events-none rounded-md border-2 border-slate-900 bg-amber-400 px-3 py-1 text-xs font-black text-slate-900 shadow-arcadeSm">
                <span className="hud-unskew block">
                  <Flame className="mr-0.5 inline h-3.5 w-3.5 text-rose-600" />
                  {combo} COMBO
                </span>
              </div>
            </div>
          </div>

          {/* カットインバナー */}
          {cutInText && (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-y-[3px] border-slate-900 bg-amber-300/95 py-2.5 text-center text-base font-black text-slate-900 shadow-arcade">
              {cutInText}
            </div>
          )}

          {/* ダメージフロート（背景なし。敵へのダメージは白、チームが受けたダメージは赤） */}
          {damagePopup && (
            <div
              className={`pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 whitespace-nowrap text-2xl font-black [text-shadow:0_2px_0_#000,0_0_6px_rgb(0_0_0/90%),1px_0_0_#000,-1px_0_0_#000] sm:text-3xl ${
                damagePopup.isBossHit ? 'text-white' : 'text-red-500'
              }`}
            >
              {damagePopup.text}
            </div>
          )}

        </div>

        {/* ============================= */}
        {/* 中層：濃茶ウッドの4人パーティ枠＋一斉公開＋スタンプ */}
        {/* ============================= */}
        <div className="shrink-0 border-y-[3px] border-[#d4a64a] bg-gradient-to-b from-[#432815] to-[#2b180b] px-2 py-2 sm:px-4">
          {/* 味方チームHP：ハート＋横長ゲージ＋ゲージに重ねた数値（パーティの上に置く） */}
          <div className="relative mb-2 flex items-center gap-1.5 sm:mb-2.5">
            {/* 味方援護時にチームが受けたダメージ（赤文字・ゲージの上辺にまたがせる） */}
            {damagePopup?.teamDamage && (
              <span className="pointer-events-none absolute -top-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap text-lg font-black leading-none text-red-500 [text-shadow:0_2px_0_#000,0_0_4px_#000,1px_0_0_#000,-1px_0_0_#000,0_-1px_0_#000]">
                -{damagePopup.teamDamage}
              </span>
            )}
            <Heart
              className="h-5 w-5 shrink-0 fill-pink-400 text-pink-200 drop-shadow-[0_1px_0_rgb(0_0_0/80%)]"
              aria-hidden="true"
            />
            <div className="relative h-4 flex-1 overflow-hidden rounded-full border border-black/70 bg-[#3a1030]">
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-b from-pink-300 via-fuchsia-500 to-fuchsia-700 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.round((teamHp / TEAM_MAX_HP) * 100))}%` }}
              />
              <span
                className="absolute inset-y-0 right-2 flex items-center font-mono text-[11px] font-black leading-none text-white [text-shadow:0_0_2px_#000,0_1px_0_#000,1px_0_0_#000,-1px_0_0_#000]"
                aria-label={`味方HP ${teamHp} / ${TEAM_MAX_HP}`}
              >
                {teamHp}/{TEAM_MAX_HP}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 md:gap-3">
            <div className="grid flex-1 grid-cols-4 gap-1.5 sm:gap-2.5">
              {players.map((p) => {
                const hasAnswered = p.answeredIndex !== null;
                const isCorrect = p.answeredIndex === currentQuestion.correctIndex;
                return (
                  <div
                    key={p.id}
                    className={`relative flex min-w-0 items-center justify-center gap-1.5 rounded-xl border-2 p-1 sm:justify-start sm:gap-2 sm:p-2 ${
                      p.isSelf
                        ? 'border-[#f0c96d] bg-[#fbf1d8] text-[#2d1807]'
                        : 'border-[#9e7738] bg-[#1f130a] text-amber-50'
                    }`}
                  >
                    {/* スタンプ吹き出し */}
                    {p.lastStamp && (
                      <div className="absolute -top-6 left-1 z-20 whitespace-nowrap rounded-lg border-2 border-[#4a2c14] bg-[#fffaf0] px-2 py-0.5 text-[11px] font-black text-[#2d1807] shadow-[0_2px_0_#1c0f05]">
                        {p.lastStamp}
                      </div>
                    )}

                    {/* 一斉公開時の〇/✕バッジ */}
                    {phase === 'reveal' && (
                      <div
                        className={`absolute -right-1.5 -top-2 z-20 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#2d1807] text-sm font-black shadow-[0_2px_0_#1c0f05] ${
                          isCorrect
                            ? 'bg-emerald-400 text-slate-900'
                            : 'bg-rose-500 text-white'
                        }`}
                      >
                        {isCorrect ? (
                          '⭕'
                        ) : (
                          // 赤い背景に埋もれないよう、不正解の×は白で描く
                          <X className="h-4 w-4 text-white" strokeWidth={3.5} aria-label="不正解" />
                        )}
                      </div>
                    )}

                    <div
                      className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 border-[#2d1807] text-sm sm:h-9 sm:w-9 sm:text-lg"
                      style={{ backgroundColor: p.avatarColor }}
                      title={`${p.name}：${hasAnswered ? '回答済' : '思考中'}`}
                    >
                      {p.avatarEmoji}
                      {/* スマホ用：名前欄を省く代わりに回答済みドット */}
                      {((hasAnswered && phase === 'answering') ||
                        (phase === 'reveal' && readyIds.includes(p.id))) && (
                        <span className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-[#2d1807] bg-emerald-400 sm:hidden" />
                      )}
                    </div>
                    <div className="hidden min-w-0 flex-1 sm:block">
                      <div className="truncate text-[10px] font-black sm:text-xs">
                        {p.name}
                        {p.isSelf && <span className="hidden sm:inline"> (自分)</span>}
                      </div>
                      <div
                        className={`truncate text-[10px] font-extrabold ${
                          p.isSelf ? 'text-[#694322]' : 'text-amber-200/80'
                        }`}
                      >
                        {phase === 'reveal'
                          ? readyIds.includes(p.id)
                            ? '準備OK'
                            : '解説を確認中…'
                          : hasAnswered
                          ? `回答 ${p.answerTimeSec?.toFixed(1)}s`
                          : '思考中…'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ============================= */}
        {/* 下層：タイムバー・問題板・石板チェック選択肢 */}
        {/* ============================= */}
        <div className="stone-checker relative shrink-0">
          <BattleTimerBar
            durationSec={room.timeLimitSec}
            resetKey={qIndex}
            active={phase === 'answering'}
            onTimeout={handleTimeout}
            hideRowOnMobile={phase === 'reveal'}
          >
            {helperItems.map((item) => {
              const Icon =
                item.id === 'item-cut2'
                  ? Scissors
                  : item.id === 'item-hint'
                  ? Lightbulb
                  : Shield;
              const disabled =
                phase !== 'answering' ||
                item.owned <= 0 ||
                (item.id === 'item-cut2' && currentQuestion.choices.length <= 2) ||
                (item.id === 'item-shield' && shieldActive);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleUseHelper(item.id)}
                  title={item.name}
                  className="flex items-center gap-1 rounded-lg border-2 border-slate-900 bg-slate-100 px-1 py-1 text-[11px] font-black text-slate-900 hover:bg-amber-200 disabled:opacity-45 sm:px-2.5"
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden lg:inline">{item.name}</span>
                  <span className="rounded bg-slate-900 px-1 text-[10px] text-white">
                    ×{item.owned}
                  </span>
                </button>
              );
            })}
            {shieldActive && (
              <span className="rounded-lg border-2 border-slate-900 bg-sky-300 px-2 py-0.5 text-[11px] font-black text-slate-900">
                🛡️<span className="hidden sm:inline"> バリア展開中</span>
              </span>
            )}
            {/* クイックスタンプ3種（アイテムの右） */}
            <div className="flex items-center gap-1 sm:ml-1 sm:gap-1.5">
              {QUICK_STAMPS.map((stamp) => (
                <button
                  key={stamp}
                  type="button"
                  onClick={() => handleSendStamp(stamp)}
                  title={stamp}
                  className="rpg-btn-gold px-1 py-0.5 text-[11px] font-black sm:px-2.5"
                >
                  <span className="sm:hidden">{stamp.split(' ')[0]}</span>
                  <span className="hidden sm:inline">{stamp}</span>
                </button>
              ))}
            </div>
          </BattleTimerBar>

          <div className="space-y-1.5 p-2 pt-2 sm:space-y-2.5 sm:p-4 sm:pt-2.5">

            {/* ヒント表示 */}
            {activeHint && (
              <div className="rounded-xl border-2 border-slate-900 bg-amber-200 px-3 py-1.5 text-xs font-black text-slate-900">
                🔍 {activeHint}
              </div>
            )}

            {/* 羊皮紙の問題文プレート */}
            <div className="rpg-parchment px-3 py-2 sm:px-4 sm:py-2.5">
              <div className="mb-1 flex items-center justify-between text-[11px] font-black text-[#78350f]">
                <span>
                  Q{qIndex + 1} / スライド p.{currentQuestion.pageNumber}
                </span>
                <span className="hidden sm:inline">
                  キー「1〜{currentQuestion.choices.length}」でも回答可
                </span>
              </div>
              <p className="text-sm font-black leading-snug text-[#2d1807] sm:text-base lg:text-lg">
                <HighlightedPrompt text={currentQuestion.prompt} />
              </p>

              {/* 公開フェーズ：正解の解説と「次へ」を1行に並べる（選択肢が見切れないよう高さを抑える） */}
              {phase === 'reveal' && (
                <div className="mt-1 flex items-center gap-2 sm:mt-1.5">
                  <div className="min-w-0 flex-1 rounded-xl border-2 border-[#2d6a36] bg-emerald-100 px-2 py-1 text-[11px] font-bold leading-snug text-[#14532d] sm:px-3 sm:py-1.5 sm:text-xs">
                    ✅ 正解：{currentQuestion.choices[currentQuestion.correctIndex]}
                    <span className="ml-2 text-[#1e3a24]">
                      （{currentQuestion.evidence}）
                    </span>
                  </div>

                  {/* 全員が「次へ」を押すまで待つ */}
                  {readyIds.length < players.length && (
                    <div className="flex shrink-0 flex-col items-center gap-0.5">
                      {readyIds.includes(players.find((p) => p.isSelf)?.id ?? '') ? (
                        <span className="text-xs font-black text-[#2d6a36]">準備OK</span>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSelfReady}
                          title="何かキーを押しても次へ進めます"
                          className="rpg-btn-gold px-4 py-1.5 text-xs font-black"
                        >
                          次へ
                        </button>
                      )}
                      <span className="whitespace-nowrap text-[10px] font-bold text-[#78350f]">
                        全員で次へ {readyIds.length}/{players.length}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 選択肢グリッド */}
            <div className="grid grid-cols-2 gap-1.5 sm:gap-2.5">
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
                } else if (phase === 'reveal') {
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
                    disabled={phase !== 'answering' || selfAnswered || isEliminated}
                    onClick={() => handleSelectChoice(idx)}
                    className={`arcade-btn flex items-center gap-1.5 px-2 py-1.5 text-left text-xs font-black sm:gap-3 sm:px-4 sm:py-2.5 sm:text-sm ${stateClass}`}
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 border-slate-900 bg-white text-sm font-black text-slate-900 sm:h-7 sm:w-7">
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
          </div>
        </div>
      </div>
    </div>
  );
}
