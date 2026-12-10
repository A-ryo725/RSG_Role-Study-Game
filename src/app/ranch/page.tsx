'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Flame,
  Footprints,
  Ghost,
  MessageCircle,
  RotateCcw,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { RanchMotion } from '@/types';

const RanchDioramaScene = dynamic(
  () =>
    import('@/components/three/RanchDioramaScene').then(
      (mod) => mod.RanchDioramaScene
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-sky-200 text-xs font-black text-slate-800">
        3Dボス牧場を読み込み中...
      </div>
    ),
  }
);

const STATE_BADGE: Record<
  RanchMotion,
  { label: string; badgeClass: string; desc: string }
> = {
  walk: {
    label: '🌿 お散歩中',
    badgeClass: 'bg-emerald-600 text-white border-emerald-200',
    desc: '牧場の草原でのんびり過ごしています（忘却曲線も安定）',
  },
  happy: {
    label: '✨ ごきげん',
    badgeClass: 'bg-amber-400 text-[#2d1807] border-[#4a2c14]',
    desc: '復習バッチリ！嬉しそうに飛び跳ねて喜んでいます',
  },
  rampage: {
    label: '🔥 3日放置・暴走中',
    badgeClass: 'bg-rose-600 text-white border-amber-300',
    desc: '記憶が薄れて暴れています！下の3問ミニ復習で鎮静化しよう',
  },
  gone: {
    label: '👻 7日放置・脱走中',
    badgeClass: 'bg-slate-700 text-slate-100 border-slate-300',
    desc: '完全に忘れて脱走してしまいました…3問テストで呼び戻そう！',
  },
};

function RanchPageContent() {
  const searchParams = useSearchParams();
  const monsterParam = searchParams.get('monster');

  const {
    monsters,
    updateMonsterState,
    reviewMonsterSuccess,
    soundEnabled,
  } = useAppStore();

  const [selectedId, setSelectedId] = useState<string>(
    () => monsterParam || monsters[0]?.id || 'mon-dragon-1'
  );

  useEffect(() => {
    if (monsterParam) {
      setSelectedId(monsterParam);
    }
  }, [monsterParam]);
  const selectedMonster = useMemo(
    () => monsters.find((m) => m.id === selectedId) || monsters[0],
    [monsters, selectedId]
  );

  // 吹き出しセリフ・UI表示切替ステート
  const [dialogueIndex, setDialogueIndex] = useState(0);
  const [isWideView, setIsWideView] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [isAvatarBouncing, setIsAvatarBouncing] = useState(false);
  const bounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerAvatarBounce = () => {
    setIsAvatarBouncing(false);
    if (bounceTimerRef.current) {
      clearTimeout(bounceTimerRef.current);
    }
    requestAnimationFrame(() => {
      setIsAvatarBouncing(true);
      bounceTimerRef.current = setTimeout(() => {
        setIsAvatarBouncing(false);
      }, 520);
    });
  };

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current) {
        clearTimeout(bounceTimerRef.current);
      }
    };
  }, []);

  const rampageMonster = useMemo(() => {
    if (selectedMonster?.state === 'rampage') return selectedMonster;
    return monsters.find((m) => m.state === 'rampage') ?? null;
  }, [monsters, selectedMonster]);

  const dialogueMode =
    selectedMonster?.state === 'rampage'
      ? 'rampage'
      : selectedMonster?.state === 'gone'
      ? 'gone'
      : 'normal';

  useEffect(() => {
    setDialogueIndex(0);
  }, [selectedMonster?.id, dialogueMode]);

  const dialogueLines = useMemo(() => {
    if (!selectedMonster) return [];

    if (selectedMonster.state === 'rampage') {
      const lines: { tag: string; text: string }[] = [
        {
          tag: '🔥 暴走警告',
          text: '3日放置されて記憶が暴走中！3問復習で鎮めてくれ！',
        },
      ];
      if (selectedMonster.keyPoints[0]) {
        lines.push({
          tag: '🔥 忘却アラート',
          text: `このままじゃ「${selectedMonster.keyPoints[0]}」も忘れちゃうぞ！早く3問復習しよう！`,
        });
      }
      if (selectedMonster.weakQuestions[0]?.evidence) {
        lines.push({
          tag: `🔥 弱点SOS (p.${selectedMonster.weakQuestions[0].pageNumber})`,
          text: selectedMonster.weakQuestions[0].evidence,
        });
      }
      return lines;
    }

    if (selectedMonster.state === 'gone') {
      return [
        {
          tag: '👻 脱走中',
          text: '記憶の彼方へ脱走中…3問テストで呼び戻そう！',
        },
        {
          tag: '👻 遠くからの声',
          text: `……「${selectedMonster.lectureTitle}」の要点を思い出してくれたら、また牧場に戻るよ…`,
        },
      ];
    }

    const lines: { tag: string; text: string }[] = [];
    const seen = new Set<string>();

    for (const kp of selectedMonster.keyPoints) {
      const trimmed = kp.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        lines.push({ tag: '💡 重要キーワード', text: trimmed });
      }
    }

    for (const wq of selectedMonster.weakQuestions) {
      const trimmed = wq.evidence.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        lines.push({
          tag: `📝 弱点解説 (p.${wq.pageNumber})`,
          text: trimmed,
        });
      }
    }

    if (lines.length === 0) {
      lines.push({
        tag: '✨ ひとこと',
        text: `${selectedMonster.lectureTitle}の復習、いつでも付き合うよ！`,
      });
    }

    return lines;
  }, [selectedMonster]);

  const activeDialogue =
    dialogueLines[dialogueIndex % Math.max(1, dialogueLines.length)] ?? null;

  const handleSelectMonster = (id: string) => {
    if (selectedMonster && id === selectedMonster.id) {
      setDialogueIndex((prev) =>
        dialogueLines.length > 0 ? (prev + 1) % dialogueLines.length : 0
      );
      triggerAvatarBounce();
      playSfx('stamp', soundEnabled);
    } else {
      setSelectedId(id);
      setDialogueIndex(0);
      triggerAvatarBounce();
      playSfx('click', soundEnabled);
    }
  };

  const handleAdvanceDialogue = () => {
    triggerAvatarBounce();
    if (dialogueLines.length <= 1) {
      playSfx('click', soundEnabled);
      return;
    }
    setDialogueIndex((prev) => (prev + 1) % dialogueLines.length);
    playSfx('stamp', soundEnabled);
  };

  const handlePetMonster = () => {
    if (!selectedMonster) return;
    const wasNormal =
      selectedMonster.state === 'walk' || selectedMonster.state === 'happy';
    updateMonsterState(selectedMonster.id, 'happy');
    playSfx('heal', soundEnabled);
    triggerAvatarBounce();
    if (wasNormal && dialogueLines.length > 0) {
      setDialogueIndex((prev) => (prev + 1) % dialogueLines.length);
    } else {
      setDialogueIndex(0);
    }
  };

  // 3問ミニ復習モーダル用ステート
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewStep, setReviewStep] = useState(0);
  const [reviewCorrect, setReviewCorrect] = useState(0);
  const [pickedAnswer, setPickedAnswer] = useState<number | null>(null);
  const [reviewFinished, setReviewFinished] = useState(false);

  const openReviewModal = () => {
    playSfx('click', soundEnabled);
    setReviewStep(0);
    setReviewCorrect(0);
    setPickedAnswer(null);
    setReviewFinished(false);
    setReviewOpen(true);
  };

  const handleEmergencyReview = (monsterId: string) => {
    setSelectedId(monsterId);
    setDialogueIndex(0);
    openReviewModal();
  };

  const reviewQuestions = selectedMonster?.weakQuestions || [];
  const activeQuestion = reviewQuestions[reviewStep];

  const handleAnswerReview = (choiceIdx: number) => {
    if (pickedAnswer !== null || !activeQuestion) return;
    setPickedAnswer(choiceIdx);
    const ok = choiceIdx === activeQuestion.correctIndex;
    if (ok) {
      setReviewCorrect((c) => c + 1);
      playSfx('correct', soundEnabled);
    } else {
      playSfx('wrong', soundEnabled);
    }
  };

  const handleNextReview = () => {
    if (reviewStep < reviewQuestions.length - 1) {
      setReviewStep((s) => s + 1);
      setPickedAnswer(null);
    } else {
      setReviewFinished(true);
      const passed = reviewCorrect >= 2 || reviewCorrect === reviewQuestions.length;
      if (passed && selectedMonster) {
        reviewMonsterSuccess(selectedMonster.id, 80);
        playSfx('heal', soundEnabled);
      }
    }
  };

  if (!selectedMonster) {
    return (
      <div className="relative flex min-h-[calc(100vh-58px)] items-center justify-center overflow-hidden px-4 py-10">
        <Image
          src="/images/bg-home-fantasy.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          quality={78}
          className="pointer-events-none select-none object-cover"
        />
        <div className="pointer-events-none absolute inset-0 bg-slate-950/45" />
        <div className="rpg-wood-panel relative z-10 w-full max-w-lg p-5">
          <div className="rpg-parchment space-y-4 p-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#5c3a21] bg-emerald-100 text-3xl shadow-[0_2px_0_#5c3a21]">
              🌿
            </div>
            <h1 className="text-xl font-black text-[#2d1807]">
              ボス牧場（まだ仲間がいません）
            </h1>
            <p className="text-xs font-bold leading-relaxed text-[#5c3a21]">
              講義資料（PDF / PPTX / PNG）からレイドバトルに勝利して単位ボスを浄化すると、ちびモンスターになってこの3D牧場で暮らし始めます！
            </p>
            <Link
              href="/raid"
              onClick={() => playSfx('click', soundEnabled)}
              className="rpg-btn-crimson inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-black"
            >
              <Swords className="h-4 w-4 text-amber-200" />
              レイド準備へ出撃する
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const badge = STATE_BADGE[selectedMonster.state];
  const affectionLevel = Math.max(1, Math.min(5, selectedMonster.leitnerBox));
  const affectionHearts = `${'❤️'.repeat(affectionLevel)}${'🤍'.repeat(
    5 - affectionLevel
  )}`;

  return (
    <div className="relative flex min-h-[calc(100vh-58px)] flex-col overflow-hidden px-3 py-2.5 lg:h-[calc(100vh-58px)] lg:overflow-hidden">
      <Image
        src="/images/bg-home-fantasy.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        quality={78}
        className="pointer-events-none select-none object-cover"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/45 via-slate-950/20 to-slate-950/65" />

      <div className="relative z-10 mx-auto h-full min-h-0 w-full max-w-7xl flex-1">
        <div className="grid h-full min-h-0 grid-cols-1 gap-3 lg:grid-cols-12">
          {/* 左：ワイド 3D 箱庭牧場キャンバス（青空グラデ＆木柵＆木の立て札＆看板トーク） */}
          <section
            className={`rpg-wood-panel relative flex h-full min-h-[420px] flex-col overflow-hidden ${
              isWideView ? 'lg:col-span-12' : 'lg:col-span-8'
            }`}
          >
            <div className="relative h-full min-h-[420px] w-full flex-1 overflow-hidden bg-gradient-to-b from-sky-400 via-sky-200 to-emerald-100">
              {/* CSS装飾：ふんわり浮かぶ白い雲 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
              >
                <div className="animate-float-slow absolute left-[6%] top-[10%] h-9 w-28 rounded-full bg-white/75 blur-[1px]">
                  <span className="absolute -top-4 left-4 h-10 w-10 rounded-full bg-white/85" />
                  <span className="absolute -top-5 left-11 h-12 w-12 rounded-full bg-white/80" />
                </div>
                <div
                  className="animate-float-slow absolute right-[12%] top-[14%] h-8 w-24 rounded-full bg-white/70 blur-[1px]"
                  style={{ animationDelay: '1.1s' }}
                >
                  <span className="absolute -top-3.5 left-4 h-9 w-9 rounded-full bg-white/80" />
                  <span className="absolute -top-4 left-10 h-10 w-10 rounded-full bg-white/75" />
                </div>
                <div
                  className="animate-float-slow absolute left-[42%] top-[6%] h-7 w-20 rounded-full bg-white/60 blur-[1px]"
                  style={{ animationDelay: '2.0s' }}
                >
                  <span className="absolute -top-3 left-3 h-8 w-8 rounded-full bg-white/70" />
                  <span className="absolute -top-3.5 left-8 h-9 w-9 rounded-full bg-white/65" />
                </div>
              </div>

              {/* 透過背景 3D ジオラマ牧場 */}
              <div className="relative z-10 h-full w-full">
                <RanchDioramaScene
                  monsters={monsters}
                  selectedId={selectedMonster.id}
                  onSelectMonster={handleSelectMonster}
                />
              </div>

              {/* 下端装飾：牧場の木柵（ウッドフェンス）＆草原ライン */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-24 overflow-hidden"
              >
                {/* 柔らかな草原ベース */}
                <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-emerald-600/70 via-emerald-400/35 to-transparent" />
                {/* 横木（上段・下段） */}
                <div className="absolute inset-x-0 bottom-11 h-2.5 border-y-2 border-[#4a2c14] bg-gradient-to-b from-[#b87b44] to-[#7c4d21] shadow-[0_2px_0_rgba(30,16,6,0.45)]" />
                <div className="absolute inset-x-0 bottom-4 h-2.5 border-y-2 border-[#4a2c14] bg-gradient-to-b from-[#a86e3b] to-[#693e18] shadow-[0_2px_0_rgba(30,16,6,0.45)]" />
                {/* 木の杭（均等配置） */}
                <div className="absolute inset-x-2 bottom-0 flex items-end justify-between">
                  {Array.from({ length: 11 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="h-16 w-3.5 rounded-t-md border-2 border-b-0 border-[#4a2c14] bg-gradient-to-r from-[#8d5a2b] via-[#c2874e] to-[#6e4219] shadow-[1px_0_0_rgba(255,232,179,0.35)_inset]"
                    />
                  ))}
                </div>
              </div>

              {/* 上部フローティングUI：木の立て札タブ ＋ 状態デモ＆拡大 ＋ 暴走緊急サイン */}
              <div className="pointer-events-none absolute inset-x-3 top-2.5 z-20 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  {/* 左上：ちびキャラ顔アイコン付き「木の立て札」タブ */}
                  <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                    {monsters.map((m) => {
                      const isSelected = m.id === selectedMonster.id;
                      const moodEmoji =
                        m.state === 'rampage'
                          ? '🔥'
                          : m.state === 'gone'
                          ? '👻'
                          : '😊';
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSelectMonster(m.id)}
                          className={`group relative flex items-center gap-1.5 rounded-xl border-2 px-2 py-1 text-left transition-all ${
                            isSelected
                              ? '-translate-y-0.5 border-[#f0c96d] bg-gradient-to-b from-[#b97b42] via-[#925928] to-[#6e3f18] text-amber-50 shadow-[0_4px_0_#2a170a,0_0_12px_rgba(240,201,109,0.55)]'
                              : 'border-[#8f6532] bg-gradient-to-b from-[#5a371d]/95 to-[#371f0e]/95 text-amber-100/90 shadow-[0_2px_0_#1e1006] hover:-translate-y-0.5 hover:border-[#d4a64a]'
                          }`}
                        >
                          <span
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border bg-[#fffaf0] p-0.5 ${
                              isSelected ? 'border-[#f0c96d]' : 'border-[#694322]'
                            } ${m.state === 'gone' ? 'opacity-45 grayscale' : ''}`}
                          >
                            <Image
                              src={getBossAssetUrls(m.style).chibi}
                              alt={m.name}
                              width={24}
                              height={24}
                              className="h-6 w-6 object-contain"
                            />
                          </span>
                          <span className="text-xs font-black tracking-tight drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]">
                            {m.name}
                          </span>
                          <span className="text-xs leading-none" aria-hidden="true">
                            {moodEmoji}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* 右上：状態デモポップオーバー＆牧場拡大ボタン */}
                  <div className="pointer-events-auto relative flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click', soundEnabled);
                        setDemoOpen((prev) => !prev);
                      }}
                      className={`flex items-center gap-1 rounded-xl border-2 px-3 py-1.5 text-xs font-black shadow-[0_3px_0_rgba(15,8,3,0.75)] transition-all ${
                        demoOpen
                          ? 'border-[#fff2c2] bg-amber-400 text-[#2d1807]'
                          : 'border-[#f0c96d] bg-[#2a170a]/90 text-amber-100 hover:bg-[#422510]'
                      }`}
                    >
                      🎬 状態デモ
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        playSfx('click', soundEnabled);
                        setIsWideView((prev) => !prev);
                      }}
                      className="hidden items-center gap-1 rounded-xl border-2 border-[#f0c96d] bg-[#2a170a]/90 px-3 py-1.5 text-xs font-black text-amber-100 shadow-[0_3px_0_rgba(15,8,3,0.75)] transition-all hover:bg-[#422510] lg:inline-flex"
                    >
                      {isWideView ? '◫ 詳細パネルを表示' : '⛶ 牧場を広く見る'}
                    </button>

                    {/* 状態デモ用コンパクトポップオーバー */}
                    {demoOpen && (
                      <div className="rpg-wood-panel absolute right-0 top-full z-30 mt-2 w-64 p-2.5 text-amber-50">
                        <div className="mb-2 flex items-center justify-between border-b border-[#7c5c2d] pb-1.5">
                          <div className="text-[11px] font-black text-amber-200">
                            🎬 {selectedMonster.name} の状態デモ
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span className="rounded border border-[#a88240] bg-[#3a2211] px-1.5 py-0.5 text-[10px] font-black text-amber-200">
                              Box {selectedMonster.leitnerBox}
                            </span>
                            <button
                              type="button"
                              onClick={() => setDemoOpen(false)}
                              className="rounded border border-[#a88240] bg-[#3a2211] p-0.5 text-amber-200 hover:bg-[#523118]"
                              aria-label="状態デモを閉じる"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              updateMonsterState(selectedMonster.id, 'walk');
                              playSfx('click', soundEnabled);
                            }}
                            className={`flex items-center justify-center gap-1 rounded-xl border-2 py-1.5 text-[11px] font-black transition-all ${
                              selectedMonster.state === 'walk'
                                ? 'border-[#3a210d] bg-emerald-300 text-[#14532d]'
                                : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
                            }`}
                          >
                            <Footprints className="h-3.5 w-3.5" />
                            お散歩
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateMonsterState(selectedMonster.id, 'happy');
                              playSfx('heal', soundEnabled);
                            }}
                            className={`flex items-center justify-center gap-1 rounded-xl border-2 py-1.5 text-[11px] font-black transition-all ${
                              selectedMonster.state === 'happy'
                                ? 'border-[#3a210d] bg-amber-300 text-[#2d1807]'
                                : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
                            }`}
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            喜びジャンプ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateMonsterState(selectedMonster.id, 'rampage');
                              playSfx('wrong', soundEnabled);
                            }}
                            className={`flex items-center justify-center gap-1 rounded-xl border-2 py-1.5 text-[11px] font-black transition-all ${
                              selectedMonster.state === 'rampage'
                                ? 'border-amber-200 bg-rose-600 text-white'
                                : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
                            }`}
                          >
                            <Flame className="h-3.5 w-3.5" />
                            3日放置(暴走)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              updateMonsterState(selectedMonster.id, 'gone');
                              playSfx('wrong', soundEnabled);
                            }}
                            className={`flex items-center justify-center gap-1 rounded-xl border-2 py-1.5 text-[11px] font-black transition-all ${
                              selectedMonster.state === 'gone'
                                ? 'border-slate-200 bg-slate-500 text-white'
                                : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
                            }`}
                          >
                            <Ghost className="h-3.5 w-3.5" />
                            7日放置(脱走)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 暴走時の「牧場の柵ピンチ！」緊急サインバナー（クリックで即3問復習） */}
                {rampageMonster ? (
                  <button
                    type="button"
                    onClick={() => handleEmergencyReview(rampageMonster.id)}
                    className="pointer-events-auto flex w-full items-center justify-between gap-2 rounded-xl border-2 border-amber-300 bg-gradient-to-r from-rose-700/95 via-red-600/95 to-rose-700/95 px-3.5 py-1.5 text-left text-xs font-black text-white shadow-[0_3px_0_#450a0a] transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <span className="animate-pulse">🚨</span>
                      <span className="truncate">
                        牧場の柵がピンチ！『{rampageMonster.name}』が記憶の風化で暴れています！
                      </span>
                    </span>
                    <span className="shrink-0 rounded-lg border border-amber-200 bg-amber-300 px-2 py-0.5 text-[10px] font-black text-[#450a0a]">
                      今すぐ3問復習 →
                    </span>
                  </button>
                ) : (
                  <div className="hidden sm:inline-block rounded-full border border-[#f0c96d]/70 bg-[#2a170a]/70 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                    🖱️ ドラッグで360°回転 / キャラをタップでセリフ切替
                  </div>
                )}
              </div>

              {/* 下部オーバーレイ：木の看板風トークウィンドウ */}
              {activeDialogue && (
                <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20">
                  <button
                    type="button"
                    onClick={handleAdvanceDialogue}
                    className="pointer-events-auto group relative w-full rounded-2xl border-[3px] border-[#5c3a21] bg-[#3a2211] p-1.5 text-left shadow-[0_5px_0_#1e1006,inset_0_1px_0_rgba(255,228,175,0.25)] transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
                  >
                    {/* 草花のワンポイント装飾 */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-1.5 -top-3 select-none text-base drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
                    >
                      🌿🌼
                    </span>
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -bottom-2 right-3 select-none text-sm drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
                    >
                      🍀🌸
                    </span>

                    {/* 内側の羊皮紙案内ボード */}
                    <div
                      className={`rounded-xl border-2 px-3 py-2 ${
                        selectedMonster.state === 'rampage'
                          ? 'border-rose-700 bg-rose-50 text-rose-950'
                          : selectedMonster.state === 'gone'
                          ? 'border-slate-500 bg-slate-100 text-slate-800'
                          : 'border-[#c5a467] bg-[#fbf1d8] text-[#2d1807]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 bg-[#fffaf0] p-1 shadow-[0_2px_0_#4a2c14] ${
                            selectedMonster.state === 'rampage'
                              ? 'border-rose-600'
                              : selectedMonster.state === 'gone'
                              ? 'border-slate-500 opacity-50 grayscale'
                              : 'border-[#7c4d21]'
                          }`}
                        >
                          <Image
                            src={getBossAssetUrls(selectedMonster.style).chibi}
                            alt={selectedMonster.name}
                            width={40}
                            height={40}
                            className={`h-9 w-9 object-contain transition-transform ${
                              isAvatarBouncing ? 'animate-bounce scale-110' : ''
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 text-xs font-black">
                                <MessageCircle className="h-3.5 w-3.5 text-[#7c4d21]" />
                                {selectedMonster.name}
                              </span>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                                  selectedMonster.state === 'rampage'
                                    ? 'border-rose-800 bg-rose-600 text-white'
                                    : selectedMonster.state === 'gone'
                                    ? 'border-slate-600 bg-slate-700 text-slate-100'
                                    : 'border-[#7c4d21] bg-amber-200 text-[#2d1807]'
                                }`}
                              >
                                {activeDialogue.tag}
                              </span>
                            </div>

                            <span className="rounded-md border border-[#7c4d21]/40 bg-[#4a2c14]/10 px-2 py-0.5 text-[10px] font-black">
                              {(dialogueIndex % dialogueLines.length) + 1} /{' '}
                              {dialogueLines.length} ▶ タップで次へ
                            </span>
                          </div>

                          <p className="mt-1 text-xs font-black leading-snug sm:text-sm">
                            「{activeDialogue.text}」
                          </p>
                        </div>
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* 右：モンスター飼育カルテ & なでなで / 3問復習 */}
          {!isWideView && (
            <section className="rpg-wood-panel flex h-full min-h-0 flex-col p-2.5 lg:col-span-4">
              <div className="rpg-parchment flex h-full min-h-0 flex-col justify-between p-4">
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                  {/* カルテ見出し＆キャラプロフィール */}
                  <div className="border-b-2 border-[#c5a467] pb-2.5">
                    <div className="mb-1.5 flex items-center justify-between gap-1.5">
                      <span className="rounded-md border border-[#7c4d21] bg-[#4a2c14] px-2 py-0.5 text-[10px] font-black text-amber-100">
                        📋 モンスター飼育カルテ
                      </span>
                      <span
                        className={`rounded-lg border-2 px-2 py-0.5 text-[10px] font-black ${badge.badgeClass}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#4a2c14] bg-[#fffaf0] p-1 ${
                          selectedMonster.state === 'gone'
                            ? 'opacity-45 grayscale'
                            : ''
                        }`}
                      >
                        <Image
                          src={getBossAssetUrls(selectedMonster.style).chibi}
                          alt={selectedMonster.name}
                          width={48}
                          height={48}
                          className="h-10 w-10 object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="block truncate text-[10px] font-black text-[#78350f]">
                          {selectedMonster.title}
                        </span>
                        <h2 className="truncate text-xl font-black leading-tight text-[#2d1807]">
                          {selectedMonster.name}
                        </h2>
                        <p className="mt-0.5 truncate text-[11px] font-bold text-[#694322]">
                          📚 {selectedMonster.lectureTitle}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 飼育ステータス：なつき度ハート＆最終おせわ表示 */}
                  <div className="space-y-1.5 rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-2.5 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-black text-[#3a210d]">
                        なつき度：
                        <span className="ml-0.5 tracking-wider">
                          {affectionHearts}
                        </span>
                      </span>
                      {selectedMonster.daysNeglected === 0 ? (
                        <span className="rounded-full border border-emerald-700 bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-900">
                          🌿 今日おせわ済！
                        </span>
                      ) : (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                            selectedMonster.daysNeglected >= 3
                              ? 'border-rose-700 bg-rose-100 text-rose-800'
                              : 'border-amber-700 bg-amber-100 text-amber-900'
                          }`}
                        >
                          ⏰ {selectedMonster.daysNeglected}日放置中！
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-bold leading-snug text-[#5c3a21]">
                      {badge.desc}
                    </p>
                  </div>

                  {/* 飼育メモ（記憶のコツ） */}
                  <div>
                    <h3 className="flex items-center gap-1.5 text-xs font-black text-[#2d1807]">
                      <BookOpen className="h-3.5 w-3.5 text-[#8f1d1d]" />
                      📖 飼育メモ（記憶のコツ）
                    </h3>
                    <ul className="mt-1.5 space-y-1.5">
                      {selectedMonster.keyPoints.map((kp, i) => (
                        <li
                          key={i}
                          className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-2.5 py-1.5 text-[11px] font-bold leading-snug text-[#2d1807]"
                        >
                          {i + 1}. {kp}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* 下部アクション：なでなでする ＋ 3問ミニ復習 */}
                <div className="mt-2.5 shrink-0 space-y-2 border-t-2 border-[#c5a467] pt-2.5">
                  {selectedMonster.state === 'rampage' && (
                    <div className="flex items-center gap-1.5 text-[11px] font-black text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>放置ペナルティ中！3問ミニ復習で鎮静化しよう</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handlePetMonster}
                    className="rpg-btn-gold flex w-full items-center justify-center gap-1.5 py-2 text-xs font-black"
                  >
                    🍎 なでなでする（喜び＆重要ワード切替）
                  </button>

                  <button
                    type="button"
                    onClick={openReviewModal}
                    className={`flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-black sm:text-sm ${
                      selectedMonster.state === 'rampage' ||
                      selectedMonster.state === 'gone'
                        ? 'rpg-btn-crimson'
                        : 'rpg-btn-forest'
                    }`}
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" />
                    {selectedMonster.state === 'rampage'
                      ? '🔥 3問復習で暴走を鎮静化 (+80 Pt)'
                      : selectedMonster.state === 'gone'
                      ? '👻 3問テストで呼び戻す (+80 Pt)'
                      : '✨ 3問ミニ復習に挑戦 (+80 Pt)'}
                  </button>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* 3問ミニ復習モーダル（羊皮紙RPGデザイン） */}
      {reviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="rpg-wood-panel w-full max-w-xl p-3">
            <div className="rpg-parchment p-6">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-3">
                <div>
                  <span className="text-xs font-black text-[#8f1d1d]">
                    {selectedMonster.name} の弱点ミニ復習
                  </span>
                  <h3 className="text-lg font-black text-[#2d1807]">
                    {reviewFinished
                      ? '復習結果発表'
                      : `第 ${reviewStep + 1} 問 / ${reviewQuestions.length} 問`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewOpen(false)}
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1.5 text-[#2d1807]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {reviewFinished ? (
                <div className="space-y-4 py-4 text-center">
                  <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
                  <p className="text-2xl font-black text-[#2d1807]">
                    {reviewCorrect} / {reviewQuestions.length} 問 正解！
                  </p>
                  {reviewCorrect >= 2 || reviewCorrect === reviewQuestions.length ? (
                    <p className="rounded-xl border-2 border-[#2d6a36] bg-emerald-100 p-3 text-sm font-black text-emerald-900">
                      ✨ お見事！{selectedMonster.name} はすっかり落ち着いて「ごきげん」になりました！（+80 単位Pt 獲得）
                    </p>
                  ) : (
                    <p className="rounded-xl border-2 border-rose-700 bg-rose-100 p-3 text-sm font-black text-rose-900">
                      惜しい！2問以上正解すると鎮静化できます。要点を見直してもう一回チャレンジ！
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setReviewOpen(false)}
                    className="rpg-btn-gold w-full py-3 text-sm font-black"
                  >
                    牧場に戻る
                  </button>
                </div>
              ) : activeQuestion ? (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3.5">
                    <span className="text-[11px] font-black text-[#78350f]">
                      出典スライド p.{activeQuestion.pageNumber}
                    </span>
                    <p className="mt-1 text-sm font-black text-[#2d1807]">
                      {activeQuestion.prompt}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {activeQuestion.choices.map((ch, idx) => {
                      const isPicked = pickedAnswer === idx;
                      const isCorrect = idx === activeQuestion.correctIndex;
                      let cls =
                        'border-[#5c3a21] bg-[#fffaf0] hover:bg-amber-100 text-[#2d1807]';
                      if (pickedAnswer !== null) {
                        if (isCorrect)
                          cls =
                            'border-[#14532d] bg-emerald-300 text-[#14532d]';
                        else if (isPicked)
                          cls = 'border-rose-900 bg-rose-500 text-white';
                        else
                          cls =
                            'border-slate-400 bg-slate-200 text-slate-500';
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={pickedAnswer !== null}
                          onClick={() => handleAnswerReview(idx)}
                          className={`w-full rounded-xl border-2 px-4 py-2.5 text-left text-xs font-black shadow-[0_2px_0_#2d1807] transition-colors ${cls}`}
                        >
                          {idx + 1}. {ch}
                        </button>
                      );
                    })}
                  </div>

                  {pickedAnswer !== null && (
                    <div className="space-y-3">
                      <div className="rounded-xl border-2 border-[#7c4d21] bg-amber-100 p-3 text-xs font-bold text-[#2d1807]">
                        💡 根拠: {activeQuestion.evidence}
                      </div>
                      <button
                        type="button"
                        onClick={handleNextReview}
                        className="rpg-btn-gold w-full py-2.5 text-sm font-black"
                      >
                        {reviewStep < reviewQuestions.length - 1
                          ? '次の問題へ →'
                          : '結果を見る →'}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RanchPage() {
  return (
    <Suspense fallback={null}>
      <RanchPageContent />
    </Suspense>
  );
}
