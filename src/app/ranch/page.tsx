'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Flame,
  Footprints,
  Ghost,
  Hourglass,
  MessageCircle,
  RotateCcw,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { RanchMotion, RanchWordItem } from '@/types';

interface StoredExamSchedule {
  id: string;
  subject: string;
  date: string; // YYYY-MM-DD
}

const EXAM_STORAGE_PREFIX = 'slide_raid_exams_v1_';

function getDaysUntil(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 5;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(y, m - 1, d);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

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
    profile,
    monsters,
    updateMonsterState,
    reviewMonsterSuccess,
    soundEnabled,
  } = useAppStore();

  const [selectedId, setSelectedId] = useState<string>(
    () => monsterParam || monsters[0]?.id || 'mon-dragon-1'
  );

  // ホーム画面と共通の localStorage から最直近の試験カウントダウンを取得
  const [examCountdown, setExamCountdown] = useState<{
    subject: string;
    daysLeft: number;
  }>({ subject: '試験', daysLeft: 5 });

  useEffect(() => {
    if (!profile.uid) return;
    try {
      const raw = localStorage.getItem(`${EXAM_STORAGE_PREFIX}${profile.uid}`);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StoredExamSchedule[];
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      const upcoming = parsed
        .map((e) => ({ subject: e.subject, daysLeft: getDaysUntil(e.date) }))
        .filter((e) => e.daysLeft >= 0)
        .sort((a, b) => a.daysLeft - b.daysLeft);
      if (upcoming[0]) {
        setExamCountdown(upcoming[0]);
      }
    } catch {
      // ignore parse error and keep default 5 days
    }
  }, [profile.uid]);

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

    if (selectedMonster.ranchWords && selectedMonster.ranchWords.length > 0) {
      for (const rw of selectedMonster.ranchWords) {
        const trimmedLine = rw.line.trim();
        const trimmedWord = rw.word.trim();
        if (trimmedWord && trimmedLine && !seen.has(trimmedLine)) {
          seen.add(trimmedLine);
          lines.push({ tag: `💡 ${trimmedWord}`, text: trimmedLine });
        }
      }
    }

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
  const [speechIndex, setSpeechIndex] = useState(0);

  const monsterWords = useMemo<RanchWordItem[]>(() => {
    if (!selectedMonster) return [];
    if (selectedMonster.ranchWords && selectedMonster.ranchWords.length > 0) {
      return selectedMonster.ranchWords;
    }
    return (selectedMonster.keyPoints || []).map((kp, idx) => ({
      word: `要点${idx + 1}`,
      line: kp,
    }));
  }, [selectedMonster]);

  useEffect(() => {
    setSpeechIndex(0);
  }, [selectedMonster?.id]);

  useEffect(() => {
    if (monsterWords.length <= 1 || reviewOpen) return;
    const timer = window.setInterval(() => {
      setSpeechIndex((prev) => (prev + 1) % monsterWords.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [monsterWords.length, reviewOpen]);

  const handleNextSpeech = () => {
    playSfx('click', soundEnabled);
    if (monsterWords.length === 0) return;
    setSpeechIndex((prev) => (prev + 1) % monsterWords.length);
  };

  const activeWordIndex =
    monsterWords.length > 0 ? speechIndex % monsterWords.length : 0;

  const activeSpeech = useMemo<RanchWordItem | null>(() => {
    if (!selectedMonster || monsterWords.length === 0) return null;
    const currentWord = monsterWords[activeWordIndex];
    if (selectedMonster.state === 'rampage') {
      return {
        word: currentWord.word,
        line: `「${currentWord.word}」を忘れかけてるぞ！早く3問復習して！`,
      };
    }
    if (selectedMonster.state === 'gone') {
      return {
        word: currentWord.word,
        line: `「${currentWord.word}」の記憶が薄れて家出中…復習で呼び戻して！`,
      };
    }
    return currentWord;
  }, [selectedMonster, monsterWords, activeWordIndex]);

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
  const retentionPercent = Math.max(
    0,
    Math.min(100, selectedMonster.leitnerBox * 20)
  );

  return (
    <div className="relative flex min-h-[calc(100vh-58px)] flex-col overflow-hidden bg-gradient-to-b from-sky-400 via-sky-200 to-emerald-100 lg:h-[calc(100vh-58px)] lg:overflow-hidden">
      {/* CSS装飾：青空にふんわり浮かぶ白い雲 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <div className="animate-float-slow absolute left-[7%] top-[9%] h-10 w-32 rounded-full bg-white/80 blur-[1px]">
          <span className="absolute -top-4 left-5 h-12 w-12 rounded-full bg-white/90" />
          <span className="absolute -top-6 left-14 h-14 w-14 rounded-full bg-white/85" />
        </div>
        <div
          className="animate-float-slow absolute right-[10%] top-[13%] h-9 w-28 rounded-full bg-white/75 blur-[1px]"
          style={{ animationDelay: '1.2s' }}
        >
          <span className="absolute -top-4 left-4 h-10 w-10 rounded-full bg-white/85" />
          <span className="absolute -top-5 left-11 h-12 w-12 rounded-full bg-white/80" />
        </div>
        <div
          className="animate-float-slow absolute left-[28%] top-[5%] h-8 w-24 rounded-full bg-white/65 blur-[1px]"
          style={{ animationDelay: '2.1s' }}
        >
          <span className="absolute -top-3 left-4 h-9 w-9 rounded-full bg-white/75" />
          <span className="absolute -top-4 left-10 h-10 w-10 rounded-full bg-white/70" />
        </div>
        <div
          className="animate-float-slow absolute bottom-[22%] left-[12%] h-8 w-28 rounded-full bg-white/55 blur-[2px]"
          style={{ animationDelay: '0.7s' }}
        />
        <div
          className="animate-float-slow absolute bottom-[26%] right-[24%] h-7 w-24 rounded-full bg-white/50 blur-[2px]"
          style={{ animationDelay: '1.7s' }}
        />
      </div>

      {/* 全面 3D 浮遊島ジオラマキャンバス */}
      <div className="relative z-10 h-[56vh] min-h-[380px] w-full lg:absolute lg:inset-0 lg:h-full">
        <RanchDioramaScene
          monsters={monsters}
          selectedId={selectedMonster.id}
          activeSpeech={activeSpeech}
          onNextSpeech={handleNextSpeech}
          onSelectMonster={handleSelectMonster}
        />
      </div>

      {/* ======================================================= */}
      {/* フローティングUI 1：左端 縦並びモンスター切り替えアイコン列 */}
      {/* ======================================================= */}
      <aside className="pointer-events-none absolute left-3 top-3 z-20 flex flex-col gap-2">
        {monsters.map((m) => {
          const isSelected = m.id === selectedMonster.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelectMonster(m.id)}
              title={m.name}
              className={`pointer-events-auto group relative flex w-16 flex-col items-center rounded-2xl border-[3px] px-1 py-1.5 transition-all ${
                isSelected
                  ? 'scale-105 border-[#f0c96d] bg-gradient-to-b from-[#b97b42] via-[#8f5626] to-[#653813] text-amber-50 shadow-[0_4px_0_#2a170a,0_0_14px_rgba(240,201,109,0.75)]'
                  : 'border-[#8f6532] bg-[#3a2211]/90 text-amber-100/90 shadow-[0_3px_0_#1e1006] hover:scale-105 hover:border-[#f0c96d]'
              }`}
            >
              {/* 暴走・脱走バッジ（右上重ね） */}
              {m.state === 'rampage' && (
                <span className="absolute -right-1.5 -top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#2d1807] bg-rose-600 text-[11px] shadow">
                  🔥
                </span>
              )}
              {m.state === 'gone' && (
                <span className="absolute -right-1.5 -top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#2d1807] bg-slate-700 text-[11px] shadow">
                  👻
                </span>
              )}

              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl border-2 bg-[#fffaf0] p-0.5 ${
                  isSelected ? 'border-[#f0c96d]' : 'border-[#694322]'
                } ${m.state === 'gone' ? 'opacity-45 grayscale' : ''}`}
              >
                <Image
                  src={getBossAssetUrls(m.style).chibi}
                  alt={m.name}
                  width={36}
                  height={36}
                  className="h-9 w-9 object-contain"
                />
              </div>
              <span className="mt-1 w-full truncate text-center text-[10px] font-black leading-tight drop-shadow-[0_1px_1px_rgba(0,0,0,0.7)]">
                {m.name}
              </span>
            </button>
          );
        })}
      </aside>

      {/* ======================================================= */}
      {/* フローティングUI 2：上部中央 試験カウントダウン＆暴走アラート */}
      {/* ======================================================= */}
      <div className="pointer-events-none absolute left-1/2 top-3 z-20 flex w-[min(62vw,440px)] -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="pointer-events-auto rpg-parchment flex w-full flex-col items-center px-4 py-1.5 text-center shadow-[0_4px_0_#2d1909]">
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-xs font-black text-[#2d1807] sm:text-sm">
            <span className="inline-flex items-center gap-1 text-[#8f1d1d]">
              <CalendarDays className="h-4 w-4" />
              {examCountdown.subject}
            </span>
            {examCountdown.daysLeft > 0 ? (
              <span>
                まで あと{' '}
                <span className="text-base font-black text-rose-700 sm:text-lg">
                  {examCountdown.daysLeft}
                </span>{' '}
                日！
              </span>
            ) : (
              <span className="text-rose-700">🔥 本日 試験当日！</span>
            )}
          </div>

          {rampageMonster && (
            <button
              type="button"
              onClick={() => handleEmergencyReview(rampageMonster.id)}
              className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border-2 border-rose-700 bg-rose-100/95 px-2.5 py-1 text-[11px] font-black text-rose-800 transition-colors hover:bg-rose-200"
            >
              <span className="animate-pulse">🚨</span>
              <span className="truncate">
                牧場の柵ピンチ！『{rampageMonster.name}』暴走中
              </span>
              <span className="shrink-0 rounded bg-rose-700 px-1.5 py-0.5 text-[10px] text-white">
                3問復習 →
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ======================================================= */}
      {/* フローティングUI 5：右上 折りたたみ式「🎬 状態デモ」ボタン */}
      {/* ======================================================= */}
      <div className="pointer-events-auto absolute right-3 top-3 z-30">
        <button
          type="button"
          onClick={() => {
            playSfx('click', soundEnabled);
            setDemoOpen((prev) => !prev);
          }}
          className={`flex items-center gap-1 rounded-xl border-2 px-3 py-1.5 text-xs font-black shadow-[0_3px_0_rgba(15,8,3,0.75)] transition-all ${
            demoOpen
              ? 'border-[#fff2c2] bg-amber-400 text-[#2d1807]'
              : 'border-[#f0c96d] bg-[#2a170a]/85 text-amber-100 hover:bg-[#422510]'
          }`}
        >
          🎬 状態デモ
        </button>

        {demoOpen && (
          <div className="rpg-wood-panel absolute right-0 top-full z-30 mt-2 w-60 p-2.5 text-amber-50">
            <div className="mb-2 flex items-center justify-between border-b border-[#7c5c2d] pb-1.5">
              <span className="truncate text-[11px] font-black text-amber-200">
                🎬 {selectedMonster.name} の状態デモ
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
                喜び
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

      {/* ======================================================= */}
      {/* 下部フローティングUI：中央（記憶定着率＆吹き出し）＋ 右下（飼育カルテ） */}
      {/* ======================================================= */}
      {/* フローティングUI 4：下部中央 記憶定着率メーター＆重要ワード吹き出し */}
      <div className="relative z-20 mx-auto w-full px-3 pb-2 pt-2 lg:pointer-events-none lg:absolute lg:bottom-3 lg:left-24 lg:right-[348px] lg:mx-auto lg:w-auto lg:max-w-[540px] lg:p-0">
        <div className="space-y-1.5">
          {/* 記憶定着率プログレスバー（砂時計アイコン付き） */}
          <div className="pointer-events-auto rpg-wood-panel px-3.5 py-2 text-amber-50">
            <div className="flex items-center justify-between gap-2 text-[11px] font-black">
              <span className="inline-flex items-center gap-1 text-amber-200">
                <Hourglass className="h-3.5 w-3.5 text-amber-300" />
                ⏳ 記憶定着率：{retentionPercent}%
              </span>
              <span className="text-[10px] font-bold text-amber-200/80">
                Leitner Box {selectedMonster.leitnerBox} / 5
              </span>
            </div>
            <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full border border-[#d4a64a] bg-[#1e1209]">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  selectedMonster.state === 'rampage'
                    ? 'bg-gradient-to-r from-rose-600 to-orange-400'
                    : selectedMonster.state === 'gone'
                    ? 'bg-gradient-to-r from-slate-500 to-slate-400'
                    : 'bg-gradient-to-r from-emerald-500 via-lime-400 to-amber-300'
                }`}
                style={{ width: `${retentionPercent}%` }}
              />
            </div>
          </div>

          {/* 重要ワード吹き出しウィンドウ（ちびキャラ顔アイコン付き・タップで切替） */}
          {activeDialogue && (
            <button
              type="button"
              onClick={handleAdvanceDialogue}
              className="pointer-events-auto group relative w-full rounded-2xl border-[3px] border-[#5c3a21] bg-[#3a2211] p-1.5 text-left shadow-[0_5px_0_#1e1006] transition-transform hover:-translate-y-0.5 active:translate-y-0.5"
            >
              <div
                className={`rounded-xl border-2 px-3 py-2 ${
                  selectedMonster.state === 'rampage'
                    ? 'border-rose-700 bg-rose-50 text-rose-950'
                    : selectedMonster.state === 'gone'
                    ? 'border-slate-500 bg-slate-100 text-slate-800'
                    : 'border-[#c5a467] bg-[#fbf1d8] text-[#2d1807]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 bg-[#fffaf0] p-1 shadow-[0_2px_0_#4a2c14] ${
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
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5">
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

                      <span className="rounded bg-[#4a2c14]/10 px-1.5 py-0.5 text-[10px] font-black">
                        {(dialogueIndex % dialogueLines.length) + 1} /{' '}
                        {dialogueLines.length} ▶
                      </span>
                    </div>

                    <p className="mt-1 text-xs font-black leading-snug">
                      「{activeDialogue.text}」
                    </p>
                  </div>
                </div>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* フローティングUI 3：右下 コンパクトな「飼育カルテ・お世話」カード */}
      <aside className="relative z-20 mx-auto w-[300px] pb-3 sm:w-[320px] lg:pointer-events-auto lg:absolute lg:bottom-3 lg:right-3 lg:mx-0 lg:w-[300px] xl:w-[320px] lg:p-0">
        <div className="rpg-wood-panel p-2">
          <div className="rpg-parchment space-y-2 p-3">
            {/* ヘッダー：飼育カルテ・お世話 ＋ キャラ名 */}
            <div className="flex items-center justify-between gap-2 border-b-2 border-[#c5a467] pb-2">
              <div className="min-w-0">
                <div className="text-[10px] font-black text-[#8f1d1d]">
                  📋 飼育カルテ・お世話
                </div>
                <h2 className="truncate text-base font-black leading-tight text-[#2d1807]">
                  {selectedMonster.name}
                </h2>
              </div>
              <span
                className={`shrink-0 rounded-lg border-2 px-2 py-0.5 text-[10px] font-black ${badge.badgeClass}`}
              >
                {badge.label}
              </span>
            </div>

            {/* なつき度ハート＆最終おせわ */}
            <div className="flex flex-wrap items-center justify-between gap-1 rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-2.5 py-1.5">
              <span className="text-[11px] font-black text-[#3a210d]">
                なつき度：
                <span className="tracking-wider">{affectionHearts}</span>
              </span>
              {selectedMonster.daysNeglected === 0 ? (
                <span className="rounded-full border border-emerald-700 bg-emerald-100 px-2 py-0.5 text-[9px] font-black text-emerald-900">
                  🌿 今日おせわ済
                </span>
              ) : (
                <span className="rounded-full border border-rose-700 bg-rose-100 px-2 py-0.5 text-[9px] font-black text-rose-800">
                  ⏰ {selectedMonster.daysNeglected}日放置中
                </span>
              )}
            </div>

            {/* 飼育メモ（記憶のコツ）最大3行 */}
            <div>
              <h3 className="flex items-center gap-1 text-[11px] font-black text-[#2d1807]">
                <BookOpen className="h-3.5 w-3.5 text-[#8f1d1d]" />
                📖 飼育メモ（記憶のコツ）
              </h3>
              <ul className="mt-1 space-y-1">
                {selectedMonster.keyPoints.slice(0, 3).map((kp, i) => (
                  <li
                    key={i}
                    className="rounded-lg border border-[#8c6b3f] bg-[#fffaf0] px-2 py-1 text-[10px] font-bold leading-snug text-[#2d1807]"
                  >
                    {i + 1}. {kp}
                  </li>
                ))}
              </ul>
            </div>

            {/* アクションボタン：なでなでする ＋ 3問ミニ復習 */}
            <div className="space-y-1.5 border-t-2 border-[#c5a467] pt-2">
              <button
                type="button"
                onClick={handlePetMonster}
                className="rpg-btn-gold flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-black"
              >
                🍎 なでなでする
              </button>

              <button
                type="button"
                onClick={openReviewModal}
                className={`flex w-full items-center justify-center gap-1.5 py-2 text-xs font-black ${
                  selectedMonster.state === 'rampage' ||
                  selectedMonster.state === 'gone'
                    ? 'rpg-btn-crimson'
                    : 'rpg-btn-forest'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                {selectedMonster.state === 'rampage'
                  ? '🔥 3問復習で暴走鎮静化 (+80 Pt)'
                  : selectedMonster.state === 'gone'
                  ? '👻 3問テストで呼び戻す (+80 Pt)'
                  : '✨ 3問ミニ復習 (+80 Pt)'}
              </button>
            </div>
          </div>
        </div>
      </aside>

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
