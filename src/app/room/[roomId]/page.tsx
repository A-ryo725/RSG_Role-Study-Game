'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Lightbulb,
  Menu,
  Scissors,
  Shield,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import { BattleMenu } from '@/components/battle/BattleMenu';
import { PartyIcon } from '@/components/battle/PartyIcon';
import { INITIAL_PARTY_BOTS } from '@/data/mockData';
import { useAppStore } from '@/lib/appStore';
import { BOSS_THEMES, getBossAssetUrls, getMobAsset } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { BattleMotion, PlayerState, QuizQuestion } from '@/types';

const BattleDungeonScene = dynamic(
  () =>
    import('@/components/three/BattleDungeonScene').then(
      (mod) => mod.BattleDungeonScene
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#121423] text-xs text-slate-300">
        3Dダンジョンを読み込み中...
      </div>
    ),
  }
);

// リアクションは文字だけで送る
const QUICK_STAMPS = ['ナイス', 'いくぞ', 'どんまい'];

// 時間がこの割合を切ったらタイマーを危険色（赤）にする
const TIMER_DANGER_RATIO = 0.25;

// 問題文中の否定語・注意語を赤下線で強調するコンポーネント
const NEGATIVE_WORDS = /(正しくないもの|含まれない|誤り|起きない|共有されない|適していない|ないもの|ない)/g;
function HighlightedPrompt({ text }: { text: string }) {
  const parts = text.split(NEGATIVE_WORDS);
  return (
    <span>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? (
          <span
            key={idx}
            className="text-[#a3271b] underline decoration-[#c8402f] decoration-2 underline-offset-4"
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

// 親コンポーネントを再レンダリングさせずに滑らかに縮む独立タイマーバー（秒数はバーに重ねて表示）
const BattleTimerBar = React.memo(function BattleTimerBar({
  durationSec,
  resetKey,
  active,
  onTimeout,
}: {
  durationSec: number;
  resetKey: number;
  active: boolean;
  onTimeout: () => void;
}) {
  const [timeLeft, setTimeLeft] = useState<number>(durationSec);
  const firedRef = useRef(false);
  const onTimeoutRef = useRef(onTimeout);

  useEffect(() => {
    onTimeoutRef.current = onTimeout;
  }, [onTimeout]);

  useEffect(() => {
    // 回答公開中は残り時間をそのまま止めて見せる（満タンに戻さない）
    if (!active) return;
    firedRef.current = false;
    setTimeLeft(durationSec);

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
  const danger = ratio <= TIMER_DANGER_RATIO;

  return (
    <div
      className="relative h-6 w-full overflow-hidden rounded border border-[var(--battle-line)] bg-[#160d06]"
      role="timer"
      aria-label={`残り${Math.ceil(timeLeft)}秒`}
    >
      <div
        className="h-full w-full transition-transform duration-100 ease-linear"
        style={{
          transform: `scaleX(${ratio})`,
          transformOrigin: 'left center',
          backgroundColor: danger ? 'var(--battle-red)' : 'var(--battle-gold)',
        }}
      />
      <span
        className={`absolute inset-y-0 left-2 flex items-baseline gap-0.5 self-center pt-0.5 text-sm font-bold tabular-nums ${
          danger ? 'text-[var(--battle-text)]' : 'text-[var(--battle-base)]'
        }`}
      >
        {timeLeft.toFixed(1)}
        <span className="text-[10px] font-medium">秒</span>
      </span>
    </div>
  );
});

export default function BattleRoomPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params?.roomId || 'demo-db01';

  const {
    profile,
    getRoomById,
    helperItems,
    consumeHelperItem,
    recordBattleOutcome,
    soundEnabled,
    toggleSound,
  } = useAppStore();

  const room = useMemo(() => getRoomById(roomId), [getRoomById, roomId]);
  const questions = room.questions;

  const [qIndex, setQIndex] = useState(0);
  const [phase, setPhase] = useState<'answering' | 'reveal' | 'result'>('answering');
  const [bossHp, setBossHp] = useState<number>(room.boss.maxHp);
  const [trailHp, setTrailHp] = useState<number>(room.boss.maxHp);
  const [teamHp, setTeamHp] = useState<number>(1000);
  const [combo, setCombo] = useState<number>(0);
  const [motion, setMotion] = useState<BattleMotion>('idle');
  const [renderMode, setRenderMode] = useState<'ui' | '3d'>('ui');
  const [purifiedUi, setPurifiedUi] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cutInText, setCutInText] = useState<string | null>('レイドバトル開始');
  const [damagePopup, setDamagePopup] = useState<{ text: string; isBossHit: boolean } | null>(
    null
  );

  const [wrongQuestions, setWrongQuestions] = useState<QuizQuestion[]>([]);
  const [correctCount, setCorrectCount] = useState(0);
  // 回答公開時に仲間カードへ出す「正誤・与ダメージ・連続正解数」
  const [revealStats, setRevealStats] = useState<
    Record<string, { ok: boolean; damage: number; streak: number }>
  >({});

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

  // バトル中はヘッダーの上に全画面で重ねるので、裏のページはスクロールさせない
  useEffect(() => {
    if (phase === 'result') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [phase]);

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

      const damagePerCorrect = Math.round(basePerCorrect * comboBonus);
      setRevealStats(
        Object.fromEntries(
          snapshotPlayers.map((p) => {
            const ok = p.answeredIndex === currentQuestion.correctIndex;
            return [p.id, { ok, damage: ok ? damagePerCorrect : 0, streak: ok ? p.combo + 1 : 0 }];
          })
        )
      );

      if (totalDamage > 0 && selfCorrect) {
        playSfx('correct', soundEnabled);
        setTimeout(() => playSfx('hit', soundEnabled), 140);
        setMotion('hit');
        setDamagePopup({ text: `${totalDamage}`, isBossHit: true });
      } else if (totalDamage > 0) {
        // 自分は誤答だが仲間が当てた
        playSfx('wrong', soundEnabled);
        setMotion('hit');
        setDamagePopup({ text: `${totalDamage}`, isBossHit: true });
        const selfDmg = shieldActive ? 90 : 180;
        setTeamHp((hp) => Math.max(100, hp - selfDmg));
        setShieldActive(false);
      } else {
        // 全員不正解/タイムアウト → ボス反撃
        playSfx('wrong', soundEnabled);
        setMotion('attack');
        const enemyDmg = shieldActive ? 140 : 280;
        setDamagePopup({ text: `反撃 ${enemyDmg}`, isBossHit: false });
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
      const isDefeated = updatedHp <= 0 || isLastQuestion;

      setTimeout(() => {
        setDamagePopup(null);
        if (updatedHp <= 0 || (isLastQuestion && updatedHp <= room.boss.maxHp * 0.45)) {
          setMotion('defeat');
          setCutInText(`${room.boss.name} を撃破`);
          playSfx('defeat', soundEnabled);
          setTimeout(() => {
            setCutInText(null);
            setPhase('result');
          }, 1900);
        } else if (isLastQuestion) {
          setMotion('idle');
          setPhase('result');
        } else {
          setMotion('idle');
          const nextIdx = qIndex + 1;
          const nextQ = questions[nextIdx];
          if (currentQuestion.stage === 'mob' && nextQ.stage === 'boss') {
            setCutInText(`${room.boss.name} が現れた`);
            setTimeout(() => setCutInText(null), 1600);
          }
          setPlayers((prev) =>
            prev.map((p) => ({ ...p, answeredIndex: null, answerTimeSec: null }))
          );
          setQIndex(nextIdx);
          setPhase('answering');
        }
      }, 1700);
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

  // キーボード 1〜4 ショートカット
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase !== 'answering' || menuOpen) return;
      const num = Number(e.key);
      if (num >= 1 && num <= currentQuestion.choices.length) {
        handleSelectChoice(num - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, menuOpen, currentQuestion.choices.length, handleSelectChoice]);

  // スタンプ送信
  const handleSendStamp = (stamp: string) => {
    playSfx('stamp', soundEnabled);
    setPlayers((prev) =>
      prev.map((p, idx) => {
        if (p.isSelf) return { ...p, lastStamp: stamp };
        if (idx === 1 && Math.random() > 0.4) return { ...p, lastStamp: 'いくぞ' };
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
                      ? '単位防衛成功 ボス浄化完了'
                      : '惜敗 再履修の危機'}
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
                      根拠：{q.evidence}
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
                    setQIndex(0);
                    setPhase('answering');
                    setBossHp(room.boss.maxHp);
                    setTrailHp(room.boss.maxHp);
                    setTeamHp(1000);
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
  const mobAsset = getMobAsset(room.mobName, room.boss.style);
  const showChibi = motion === 'defeat' && purifiedUi;
  const isMob = currentQuestion.stage === 'mob' && !showChibi;
  const enemyName = showChibi
    ? theme.chibiName
    : isMob
    ? room.mobName
    : `${room.boss.title} ${room.boss.name}`;
  const enemyImage = showChibi ? assets.chibi : isMob ? mobAsset.src : assets.boss;

  return (
    <div className="fixed inset-0 z-50 flex h-dvh flex-col overflow-hidden bg-[var(--battle-base)] text-[var(--battle-text)]">
      {/* ============================= */}
      {/* 上：バトルステージ（問題文を主役にするため高さは最大46%に抑える） */}
      {/* ============================= */}
      <div
        className={`relative min-h-[150px] flex-1 overflow-hidden sm:max-h-[46%] ${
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
            {/* 背景は暗く沈め、モンスターを主役にする */}
            <Image
              src={assets.bgDungeon}
              alt=""
              fill
              priority
              sizes="100vw"
              quality={70}
              className="pointer-events-none select-none object-cover brightness-[0.45] saturate-[0.7]"
            />
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgb(0_0_0/60%)_100%)]" />

            <div className="pointer-events-none absolute inset-0 flex items-end justify-center">
              <div
                className={`relative flex h-full items-end justify-center transition-transform duration-200 ${
                  motion === 'hit'
                    ? 'translate-x-3 scale-95 brightness-150'
                    : motion === 'attack'
                    ? 'translate-y-2 scale-110'
                    : motion === 'defeat'
                    ? 'scale-105'
                    : 'animate-float-slow'
                }`}
              >
                <Image
                  src={enemyImage}
                  alt={enemyName}
                  width={512}
                  height={512}
                  priority
                  style={isMob ? { filter: mobAsset.filter } : undefined}
                  className={`w-auto object-contain object-bottom ${
                    isMob ? 'h-[80%] translate-y-[4%]' : 'h-[130%] translate-y-[9%]'
                  }`}
                />
              </div>
            </div>
          </>
        )}

        {/* 上端：敵の名前とHP（赤＋減った分を白く残す） */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/70 to-transparent px-12 pb-4 pt-2 sm:px-16">
          <div className="mx-auto max-w-xl">
            <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
              <span className="truncate">{enemyName}</span>
              <span className="shrink-0 font-bold tabular-nums">
                {bossHp.toLocaleString()}
                <span className="font-medium opacity-60"> / {room.boss.maxHp.toLocaleString()}</span>
              </span>
            </div>
            <div className="relative h-2.5 w-full overflow-hidden rounded-sm bg-black/70">
              <div
                className="battle-hp-trail absolute inset-y-0 left-0 bg-white"
                style={{ width: `${trailPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-[var(--battle-red)] transition-[width] duration-200"
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 左上の隅：進行状況（小さく） */}
        <div className="pointer-events-none absolute left-2 top-2 text-[11px] leading-tight opacity-80 sm:left-3">
          <div className="tabular-nums">
            {qIndex + 1}/{questions.length}
          </div>
          <div>{currentQuestion.stage === 'mob' ? '雑魚戦' : 'ボス戦'}</div>
        </div>

        {/* 右上の隅：メニュー（表示切替・効果音・退出をここにまとめる） */}
        <button
          type="button"
          onClick={() => {
            playSfx('click', soundEnabled);
            setMenuOpen(true);
          }}
          className="battle-btn absolute right-2 top-2 p-1.5 sm:right-3"
          aria-label="メニュー"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* 下端：チームHPとコンボ（枠なし・ラベル小／数字大） */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/70 to-transparent px-3 pb-1.5 pt-6 sm:px-5">
          <div>
            <div className="text-[10px] opacity-75">チームHP</div>
            <div className="text-xl font-bold leading-none tabular-nums sm:text-2xl">{teamHp}</div>
          </div>
          {shieldActive && (
            <div className="flex items-center gap-1 text-xs text-[var(--battle-gold)]">
              <Shield className="h-3.5 w-3.5" />
              バリア中
            </div>
          )}
          <div className="text-right">
            <div className="text-[10px] opacity-75">コンボ</div>
            <div
              className={`text-xl font-bold leading-none tabular-nums sm:text-2xl ${
                combo >= 2 ? 'text-[var(--battle-gold)]' : ''
              }`}
            >
              {combo}
            </div>
          </div>
        </div>

        {/* カットイン */}
        {cutInText && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-y border-[var(--battle-gold)] bg-black/75 py-2.5 text-center text-lg font-bold tracking-wide text-[var(--battle-gold)]">
            {cutInText}
          </div>
        )}

        {/* ダメージ数値（枠なしの大きな数字） */}
        {damagePopup && (
          <div
            className={`pointer-events-none absolute left-1/2 top-[38%] -translate-x-1/2 text-4xl font-bold tabular-nums [text-shadow:0_2px_0_#000,0_0_12px_rgb(0_0_0/80%)] sm:text-5xl ${
              damagePopup.isBossHit ? 'text-white' : 'text-[var(--battle-red)]'
            }`}
          >
            {damagePopup.text}
          </div>
        )}
      </div>

      {/* ============================= */}
      {/* 下：パーティ・タイマー・問題文・コマンド */}
      {/* ============================= */}
      <div className="mx-auto flex w-full max-w-4xl shrink-0 flex-col gap-2 p-2 sm:flex-1 sm:justify-center sm:gap-3 sm:p-4">
        {/* パーティ ＋ リアクション */}
        <div className="flex items-stretch gap-2">
          <ul className="grid flex-1 grid-cols-4 gap-1.5 sm:gap-2">
            {players.map((p) => {
              const hasAnswered = p.answeredIndex !== null;
              const stat = revealStats[p.id];
              const revealed = phase === 'reveal' && stat;
              return (
                <li
                  key={p.id}
                  className={`relative flex min-w-0 items-center gap-1.5 rounded-md border px-1.5 py-1 sm:gap-2 sm:px-2 ${
                    revealed
                      ? stat.ok
                        ? 'border-[var(--battle-gold)]'
                        : 'border-[var(--battle-red)]'
                      : p.isSelf
                      ? 'border-[var(--battle-text)]/60'
                      : 'border-[var(--battle-line)]'
                  }`}
                >
                  {p.lastStamp && (
                    <div className="absolute -top-6 left-1 z-20 whitespace-nowrap rounded bg-[var(--battle-text)] px-1.5 py-0.5 text-[11px] text-[var(--battle-base)]">
                      {p.lastStamp}
                    </div>
                  )}

                  <div
                    className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full sm:h-8 sm:w-8 ${
                      hasAnswered ? 'bg-[var(--battle-line)]' : 'bg-black/40'
                    }`}
                  >
                    <PartyIcon emoji={p.avatarEmoji} className="h-4 w-4" />
                    {hasAnswered && phase === 'answering' && (
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border border-[var(--battle-base)] bg-[var(--battle-gold)] sm:hidden" />
                    )}
                  </div>

                  <div className="hidden min-w-0 flex-1 sm:block">
                    <div className="truncate text-xs">
                      {p.name}
                      {p.isSelf && <span className="opacity-60">（自分）</span>}
                    </div>
                    <div className="truncate text-[11px] tabular-nums opacity-80">
                      {revealed ? (
                        stat.ok ? (
                          <span className="text-[var(--battle-gold)]">
                            正解 {stat.damage}ダメ{stat.streak >= 2 && ` / ${stat.streak}連続`}
                          </span>
                        ) : (
                          <span className="text-[#e88a7d]">不正解</span>
                        )
                      ) : hasAnswered ? (
                        `回答済み ${p.answerTimeSec?.toFixed(1)}秒`
                      ) : (
                        '考え中'
                      )}
                    </div>
                  </div>

                  {/* スマホ：名前欄の代わりに正誤だけ小さく出す */}
                  {revealed && (
                    <span
                      className={`absolute -right-1 -top-1.5 rounded-sm px-1 text-[10px] font-bold sm:hidden ${
                        stat.ok
                          ? 'bg-[var(--battle-gold)] text-[var(--battle-base)]'
                          : 'bg-[var(--battle-red)] text-[var(--battle-text)]'
                      }`}
                    >
                      {stat.ok ? `+${stat.damage}` : '×'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="flex shrink-0 items-stretch gap-1">
            {QUICK_STAMPS.map((stamp) => (
              <button
                key={stamp}
                type="button"
                onClick={() => handleSendStamp(stamp)}
                className="battle-btn px-1.5 py-1 text-[11px] sm:px-3 sm:text-xs"
              >
                {stamp}
              </button>
            ))}
          </div>
        </div>

        <BattleTimerBar
          durationSec={room.timeLimitSec}
          resetKey={qIndex}
          active={phase === 'answering'}
          onTimeout={handleTimeout}
        />

        {/* 問題文（画面の主役） */}
        <section className="rounded-md bg-[#f6ead0] px-3 py-2.5 text-[#2a1a0e] sm:px-5 sm:py-4">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[#6b4a2a]">
            <span className="tabular-nums">
              Q{qIndex + 1}・スライド p.{currentQuestion.pageNumber}
            </span>
            <div className="flex items-center gap-1.5">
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
                    aria-label={`${item.name}（残り${item.owned}）`}
                    className="battle-btn flex items-center gap-1 px-1.5 py-0.5 text-[11px] sm:px-2"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{item.name}</span>
                    <span className="tabular-nums opacity-70">{item.owned}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-base font-bold leading-snug sm:text-xl lg:text-2xl">
            <HighlightedPrompt text={currentQuestion.prompt} />
          </p>

          {activeHint && (
            <p className="mt-1.5 border-l-2 border-[#6b4a2a] pl-2 text-xs text-[#4a3220]">
              ヒント {activeHint}
            </p>
          )}

          {phase === 'reveal' && (
            <p className="mt-1.5 text-xs text-[#4a3220] sm:text-sm">
              <span className="font-bold text-[#2a1a0e]">
                正解：{currentQuestion.choices[currentQuestion.correctIndex]}
              </span>
              <span className="ml-1">（{currentQuestion.evidence}）</span>
            </p>
          )}
        </section>

        {/* 回答コマンド */}
        <div>
          {qIndex === 0 && phase === 'answering' && (
            <p className="mb-1 hidden text-[11px] opacity-60 sm:block">
              数字キー 1〜{currentQuestion.choices.length} でも選べます
            </p>
          )}
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2">
            {currentQuestion.choices.map((choice, idx) => {
              const isEliminated = eliminatedChoices.includes(idx);
              const selfPicked = players.find((p) => p.isSelf)?.answeredIndex === idx;
              const isCorrect = idx === currentQuestion.correctIndex;

              let stateClass = '';
              if (isEliminated) stateClass = 'is-dim line-through';
              else if (phase === 'reveal')
                stateClass = isCorrect ? 'is-correct' : selfPicked ? 'is-wrong' : 'is-dim';
              else if (selfPicked) stateClass = 'is-selected';

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={phase !== 'answering' || selfAnswered || isEliminated}
                  onClick={() => handleSelectChoice(idx)}
                  className={`battle-cmd flex items-center gap-2 px-2 py-2 text-left text-sm sm:gap-3 sm:px-3 sm:py-3 sm:text-base ${stateClass}`}
                >
                  <span className="battle-cmd-cursor hidden w-3 text-xs sm:inline" aria-hidden="true">
                    ▶
                  </span>
                  <span className="w-4 shrink-0 text-base font-bold tabular-nums opacity-80 sm:text-lg">
                    {idx + 1}
                  </span>
                  <span className="flex-1 leading-snug">{choice}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <BattleMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        renderMode={renderMode}
        onChangeRenderMode={(mode) => {
          playSfx('click', soundEnabled);
          setRenderMode(mode);
        }}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
      />
    </div>
  );
}
